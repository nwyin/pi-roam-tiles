// The tiles: Pi Roam's own pane grid over the person's desk, a bar above it, and the ways a chat gets in: the bar's
// "+", a click on the sidebar, a drop. The grid keeps a tile mounted wherever it moves, so laying out anew costs a
// chat nothing.
import { Button, EmptyState } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AddIcon,
	ChatBubbleIcon,
	type ThingViewProps,
	useCommand,
	useLocate,
	useMessages,
	useNarrowViewport,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useOpenCommandMenu } from "@earendil-works/pi-roam/v1/web/commands";
import { type Pane, type PaneId, PaneLayout } from "@earendil-works/pi-roam/v1/web/layout";
import { type FocusEvent, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { AddPage, SavedPage } from "./add-page.tsx";
import { AddTile, FlipLayout, FullTile, NewChatTile, NextLayout, SavedTiles, Swap, ToFront } from "./commands.ts";
import type { TilesKind } from "./contract.ts";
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
	swap,
	type Tile,
	toFront,
	toggleFull,
	usedOf,
	type Where,
	withLayout,
} from "./desk.ts";
import { AreaSlot, DeskSlot } from "./desk-slot.ts";
import { DropOnTiles } from "./drop.tsx";
import type { Area } from "./layouts.ts";
import { messages } from "./messages.ts";
import { SidebarOpens } from "./sidebar.tsx";
import { type TileActions, TileContent } from "./tile-content.tsx";
import { iconOf, TileName, useNamesOfTiles } from "./tile-names.tsx";
import styles from "./tiles.module.css";
import { TilesBar } from "./tiles-bar.tsx";

const LAYOUT: Where = { at: "layout" };
const NO_TILES: readonly [PaneId, Tile][] = [];

export function TilesScreen({ thing }: ThingViewProps<typeof TilesKind, readonly ["ready"]>) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const [desk, setDesk] = usePageSlot(DeskSlot);
	const [area, setArea] = usePageSlot(AreaSlot);
	const latest = useRef({ desk, area });
	useLayoutEffect(() => {
		latest.current = { desk, area };
	});
	const change = useCallback(
		(next: (desk: Desk, area: Area) => Desk) => setDesk((now) => next(now, latest.current.area)),
		[setDesk],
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
	const place = usePlaceOf(used === undefined ? undefined : desk.tiles[used]);
	const newChat = () => openTile({ kind: "new", key: String(Date.now()), place });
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
	// The keys are the desk's own pane ids.
	const tiles = desk.tree === null ? NO_TILES : (Object.entries(desk.tiles) as [PaneId, Tile][]);
	const panes = useMemo(
		() =>
			tiles.map(
				([pane, tile]): Pane => ({
					pane,
					title: names.get(pane) ?? t(tile.kind === "new" ? "newChatName" : "loading"),
					icon: iconOf(pane, tile),
					closable: true,
					keepMounted: tile.kind !== "session",
					content: <TileContent act={act} pane={pane} tile={tile} />,
				}),
			),
		[tiles, names, t, act],
	);
	return (
		<div className={styles.screen} data-tiles={desk.layout ?? "own"}>
			{tiles.map(([pane, tile]) => (
				<TileName key={pane} pane={pane} report={report} tile={tile} />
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
						onClose={(which) => change((now, room) => close(now, which, room))}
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
	if (located.kind !== "ready") return tile?.kind === "new" ? tile.place : PI_WORKSPACE;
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

/** The tile of the grid at `root` holding `element` (never a pane of a session's own grid inside it). */
function tileAt(root: HTMLElement | null, element: Element): PaneId | undefined {
	const grid = root?.querySelector("[data-pane-layout]");
	for (let body = element.closest<HTMLElement>("[data-pane-body]"); body; ) {
		if (body.closest("[data-pane-layout]") === grid) return body.dataset.pane as PaneId | undefined;
		body = body.parentElement?.closest<HTMLElement>("[data-pane-body]") ?? null;
	}
	return undefined;
}

/** How long after a press or Tab a move of the focus is still the person's. */
const PERSON_MS = 600;

/**
 * The tile in use follows the keyboard's focus where the person moved it. A message field takes the focus by itself
 * once its chat has loaded: with several loading, or one loading late, that would take the words someone types
 * elsewhere, so it is given back.
 */
function useFocusOfThePerson(
	root: RefObject<HTMLDivElement | null>,
	used: PaneId | undefined,
	use: (pane: PaneId) => void,
) {
	const moved = useRef<{ readonly at: number; readonly pane: PaneId | undefined }>({
		at: Number.NEGATIVE_INFINITY,
		pane: undefined,
	});
	const pressed = (target: EventTarget) => {
		moved.current = { at: performance.now(), pane: tileAt(root.current, target as Element) };
	};
	return {
		onPointerDownCapture: (event: { readonly target: EventTarget }) => pressed(event.target),
		onKeyDownCapture: (event: { readonly key: string }) => {
			if (event.key === "Tab") moved.current = { at: performance.now(), pane: undefined };
		},
		onFocusCapture: (event: FocusEvent) => {
			const pane = tileAt(root.current, event.target);
			if (pane === undefined || pane === used) return;
			const { at, pane: where } = moved.current;
			if (performance.now() - at < PERSON_MS && (where === undefined || where === pane)) return use(pane);
			const from = event.relatedTarget;
			if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
			else (event.target as HTMLElement).blur();
		},
	};
}
