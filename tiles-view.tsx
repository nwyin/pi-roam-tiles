// The tiles: Pi Roam's own pane grid over the person's desk, a bar above it, and the ways a chat gets in: the bar's
// "+", a click on the sidebar, a drop. The grid keeps a tile mounted wherever it moves, so laying out anew costs a
// chat nothing.
import { Button, EmptyState } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AddIcon,
	ChatBubbleIcon,
	ErrorLine,
	slotOf,
	type ThingViewProps,
	useCommand,
	useHost,
	useLocate,
	useMessages,
	useNarrowViewport,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useOpenCommandMenu } from "@earendil-works/pi-roam/v1/web/commands";
import { type Pane, type PaneId, PaneLayout } from "@earendil-works/pi-roam/v1/web/layout";
import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { AddPage, SavedPage } from "./add-page.tsx";
import { AskingChats } from "./asking.tsx";
import { Boundary, TileBoundary } from "./boundary.tsx";
import { CloseGone } from "./close-gone.tsx";
import { AddTile, FlipLayout, FullTile, NewChatTile, NextLayout, SavedTiles, Swap, ToFront } from "./commands.ts";
import {
	atPiece,
	close,
	type Desk,
	edit,
	flip,
	focus,
	isFull,
	nextLayout,
	open,
	paneOf,
	refit,
	seenFrom,
	swap,
	type Tile,
	toFront,
	toggleFull,
	usedOf,
	type Where,
	withLayout,
} from "./desk.ts";
import { AreaSlot, DeskSlot, SavedRefusedSlot } from "./desk-slot.ts";
import { DropOnTiles } from "./drop.tsx";
import { useFocusOfThePerson } from "./focus-guard.ts";
import type { Area } from "./layouts.ts";
import { messages } from "./messages.ts";
import type { TilesKind } from "./own.ts";
import { SidebarOpens } from "./sidebar.tsx";
import { type TileActions, TileContent } from "./tile-content.tsx";
import { iconOf, NoName, TileName, useNamesOfTiles } from "./tile-names.tsx";
import styles from "./tiles.module.css";
import { TilesBar } from "./tiles-bar.tsx";

const LAYOUT: Where = { at: "layout" };
const NO_TILES: readonly [PaneId, Tile][] = [];

type ScreenProps = ThingViewProps<typeof TilesKind, readonly ["ready"]>;

export const TilesScreen = (props: ScreenProps) => (
	<AskingChats>
		<Screen {...props} />
	</AskingChats>
);

function Screen({ thing }: ScreenProps) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const host = useHost();
	const [desk] = usePageSlot(DeskSlot);
	const [savedRefused] = usePageSlot(SavedRefusedSlot);
	const [area, setArea] = usePageSlot(AreaSlot);
	const latest = useRef({ desk, area });
	useLayoutEffect(() => {
		latest.current = { desk, area };
	});
	const change = useCallback(
		(next: (desk: Desk, area: Area) => Desk) => {
			const slot = slotOf(host, DeskSlot);
			const now = slot.read();
			const then = next(now, latest.current.area);
			// Setting what is there already would still write it, over what another browser tab has open.
			if (then !== now) slot.set(then);
		},
		[host],
	);
	const root = useRef<HTMLDivElement>(null);
	useRoomFor(root, narrow, (room) => {
		latest.current.area = room;
		setArea(room);
		change(refit);
	});
	const used = usedOf(desk);
	const focusGuard = useFocusOfThePerson(root, used, (pane) => change((now) => focus(now, pane)));

	const openTile = useCallback(
		(tile: Tile, where: Where = LAYOUT) =>
			change((now, room) => {
				const next = open(now, tile, where, room);
				return "piece" in tile && tile.piece.length > 0 ? atPiece(next, paneOf(tile), tile.piece) : next;
			}),
		[change],
	);
	const act = useMemo<TileActions>(
		() => ({
			piece: (pane, piece) => change((now) => atPiece(now, pane, piece)),
			open: openTile,
			started: (pane, session) => openTile({ kind: "session", session }, { at: "place", pane }),
		}),
		[change, openTile],
	);
	const closePanes = useCallback(
		(panes: readonly PaneId[]) => change((now, room) => close(now, panes, room)),
		[change],
	);
	const seeFrom = useCallback(
		(pane: PaneId, workspace: WorkspaceId) => change((now) => seenFrom(now, pane, workspace)),
		[change],
	);
	const place = usePlaceOf(used === undefined ? undefined : desk.tiles[used]);
	const newChat = () => openTile({ kind: "new", place });
	const openMenu = useOpenCommandMenu();
	const usedSession = sessionOfTile(used === undefined ? undefined : desk.tiles[used]);
	const add = () =>
		openMenu?.({
			title: t("add"),
			page: <AddPage newChat={newChat} open={openTile} place={place} session={usedSession} self={thing} />,
		});
	const saved = () => openMenu?.({ title: t("saved"), page: <SavedPage /> });

	const many = desk.tree?.kind === "split";
	useCommand(AddTile, openMenu === undefined ? undefined : add);
	useCommand(NewChatTile, newChat);
	useCommand(SavedTiles, openMenu === undefined ? undefined : saved);
	useCommand(FullTile, many ? () => change(toggleFull) : undefined);
	useCommand(
		NextLayout,
		many ? () => change((now, room) => withLayout(now, nextLayout(now.layout), room)) : undefined,
	);
	useCommand(FlipLayout, many ? () => change(flip) : undefined);
	useCommand(ToFront, many ? () => change(toFront) : undefined);
	useCommand(Swap.left, many ? () => change((now) => swap(now, "left")) : undefined);
	useCommand(Swap.right, many ? () => change((now) => swap(now, "right")) : undefined);
	useCommand(Swap.up, many ? () => change((now) => swap(now, "up")) : undefined);
	useCommand(Swap.down, many ? () => change((now) => swap(now, "down")) : undefined);

	const [names, report] = useNamesOfTiles();
	const tiles = useMemo(
		// The keys are the desk's own pane ids.
		() => (desk.tree === null ? NO_TILES : (Object.entries(desk.tiles) as [PaneId, Tile][])),
		[desk.tree, desk.tiles],
	);
	const panes = useMemo(
		() =>
			tiles.map(
				([pane, tile]): Pane => ({
					pane,
					title: names.get(pane) ?? t(tile.kind === "new" ? "newChatName" : "loading"),
					icon: iconOf(pane, tile),
					closable: true,
					keepMounted: tile.kind !== "session",
					content: (
						<TileBoundary>
							<TileContent act={act} pane={pane} tile={tile} />
						</TileBoundary>
					),
				}),
			),
		[tiles, names, t, act],
	);
	return (
		<div className={styles.screen} data-tiles={desk.layout ?? "own"}>
			{tiles.map(([pane, tile]) => (
				<Boundary
					failed={() => <NoName pane={pane} report={report} />}
					key={pane}
					waiting={null}
					what="a tile's name"
				>
					<TileName pane={pane} report={report} tile={tile} />
				</Boundary>
			))}
			{tiles.map(([pane, tile]) => (
				<Boundary failed={() => null} key={pane} waiting={null} what="closing a tile whose chat is gone">
					<CloseGone close={closePanes} pane={pane} seeFrom={seeFrom} tile={tile} />
				</Boundary>
			))}
			{narrow ? null : <SidebarOpens open={openTile} self={thing} />}
			<TilesBar
				add={openMenu === undefined ? undefined : add}
				flip={() => change(flip)}
				flipped={desk.flipped}
				full={isFull(desk)}
				layout={desk.layout}
				many={many}
				narrow={narrow}
				newChat={newChat}
				pick={(layout) => change((now, room) => withLayout(now, layout, room))}
				saved={openMenu === undefined ? undefined : saved}
				toggleFull={() => change(toggleFull)}
			/>
			{savedRefused ? <ErrorLine text={t("savedRefused")} /> : null}
			<DropOnTiles className={styles.desk} open={openTile} root={root} {...focusGuard}>
				{desk.tree === null ? (
					<EmptyState.Root className={styles.empty}>
						<EmptyState.Body>
							<EmptyState.Copy>
								<EmptyState.Title level={2}>{t("emptyTitle")}</EmptyState.Title>
								<EmptyState.Description>{t("emptyText")}</EmptyState.Description>
							</EmptyState.Copy>
							<EmptyState.Actions>
								{openMenu === undefined ? null : (
									<Button iconStart={<AddIcon />} onClick={add}>
										{t("add")}
									</Button>
								)}
								<Button hierarchy="secondary" iconStart={<ChatBubbleIcon />} onClick={newChat}>
									{t("newChat")}
								</Button>
							</EmptyState.Actions>
						</EmptyState.Body>
					</EmptyState.Root>
				) : (
					<PaneLayout
						focused={used}
						onChange={(what) => change((now, room) => edit(now, what, room))}
						onClose={closePanes}
						onFocus={(pane) => change((now) => focus(now, pane))}
						panes={panes}
						tree={desk.tree}
					/>
				)}
			</DropOnTiles>
		</div>
	);
}

const sessionOfTile = (tile: Tile | undefined): SessionId | undefined =>
	tile?.kind === "session" || tile?.kind === "part" ? tile.session : undefined;

/** Where a new chat beside `tile` starts: in its project. */
function usePlaceOf(tile: Tile | undefined): WorkspaceId {
	const at =
		tile === undefined
			? undefined
			: tile.kind === "new"
				? tile.place
				: tile.kind === "thing"
					? tile.workspace
					: (tile.session as unknown as WorkspaceId);
	const located = useLocate(at === undefined ? undefined : { kind: "workspace", workspace: at });
	// As it says, so that another new chat there finds this one.
	if (tile?.kind === "new") return tile.place;
	if (located.kind !== "ready") return PI_WORKSPACE;
	return (
		located.path.findLast(({ kind, present }) => present && kind !== SessionWorkspace.name)?.workspace ?? PI_WORKSPACE
	);
}

/** Tells `changed` the room of the tiles, now and as it changes; not on a phone, where one shows at a time. */
function useRoomFor(root: RefObject<HTMLElement | null>, narrow: boolean, changed: (area: Area) => void): void {
	const told = useRef(changed);
	useLayoutEffect(() => {
		told.current = changed;
	});
	useEffect(() => {
		const element = root.current;
		if (element === null || narrow) return;
		const observer = new ResizeObserver(() => {
			const { clientWidth: width, clientHeight: height } = element;
			if (width > 0 && height > 0) told.current({ width, height });
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, [root, narrow]);
}
