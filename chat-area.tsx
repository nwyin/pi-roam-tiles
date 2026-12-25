// The chat area as tiles. One chat is Pi Roam's own page for it, untouched. A second one beside it (Alt+click in the
// sidebar, a drop at the chat's edge, the title bar's "+") makes them tiles, on a page that looks as the chat's did;
// back at one, that one's own page shows again. While there are tiles they are where this tab's chats show: a click on
// a chat goes to its tile, or puts it in the place of the one in use.
import { type SessionId, type ThingId, ThingPlace, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	slotOf,
	type Target,
	useCommand,
	useHeld,
	useHost,
	useLinks,
	useLocate,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	useRegistry,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { RailAction, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useOpenCommandMenu } from "@earendil-works/pi-roam/v1/web/commands";
import { ThingPages } from "@earendil-works/pi-roam/v1/web/kit";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { AddPage, SavedPage } from "./add-page.tsx";
import {
	AddTile,
	FlipLayout,
	FullTile,
	NewChatTile,
	NextLayout,
	OnlyTile,
	SavedTiles,
	ShowTiles,
	Swap,
	ToFront,
} from "./commands.ts";
import { Controls } from "./controls.tsx";
import {
	countOf,
	type Desk,
	flip,
	nextLayout,
	onlyUsed,
	open,
	refit,
	startedFrom,
	swap,
	type Tile,
	toFront,
	toggleFull,
	usedOf,
	visit,
	type Where,
	withLayout,
} from "./desk.ts";
import { AreaSlot, DeskSlot, LiveSlot } from "./desk-slot.ts";
import { DropBeside } from "./drop-beside.tsx";
import { TilesIcon } from "./icons.tsx";
import type { Area } from "./layouts.ts";
import { messages } from "./messages.ts";
import { OpenMarks } from "./open-marks.ts";
import { TilesKind } from "./own.ts";
import { usePlaceOf } from "./place.ts";
import { tilesPlugin } from "./plugin.ts";
import { useSaved, useSavedElsewhere } from "./saved.ts";
import { IN_CODING, pageOf, useShown, useTilesTarget } from "./shown.ts";

/** What the sidebar's own parts need of the page, as they are drawn or run elsewhere. */
export const page: {
	beside: ((tile: Tile) => void) | undefined;
	restore: ((desk: Desk) => void) | undefined;
	shows: (kind: string) => boolean;
} = { beside: undefined, restore: undefined, shows: () => false };

const LIVE = "nwyin.tiles.live";

/** Whether the tiles are this tab's chat area, also after a reload; never another tab's doing. */
function useLive(): readonly [boolean, (live: boolean) => void] {
	const [live, set] = usePageSlot(LiveSlot);
	useEffect(() => {
		try {
			if (sessionStorage.getItem(LIVE) !== null) set(true);
		} catch {}
	}, [set]);
	return [
		live,
		(next) => {
			set(next);
			try {
				if (next) sessionStorage.setItem(LIVE, "");
				else sessionStorage.removeItem(LIVE);
			} catch {}
		},
	];
}

/** Whether the last step was one forward: Back, Forward and a load show what was there, whatever is open. */
function useWentForward(): () => boolean {
	const forward = useRef(false);
	useLayoutEffect(() => {
		const { navigation } = window as unknown as { readonly navigation: EventTarget };
		const went = (event: Event) => {
			const { navigationType } = event as Event & { readonly navigationType: string };
			if (navigationType !== "replace") forward.current = navigationType === "push";
		};
		navigation.addEventListener("navigate", went);
		return () => navigation.removeEventListener("navigate", went);
	}, []);
	return () => forward.current;
}

export function ChatArea() {
	const tiles = useTilesTarget();
	return tiles === undefined ? null : <Tiled tiles={tiles} />;
}

function Tiled({ tiles }: { readonly tiles: Extract<Target, { kind: "thing" }> }) {
	const { t } = useMessages(messages);
	const host = useHost();
	const links = useLinks();
	const narrow = useNarrowViewport();
	const pages = useRegistry(ThingPages);
	const [desk] = usePageSlot(DeskSlot);
	const [live, setLive] = useLive();
	const [saved] = useSaved();
	useSavedElsewhere();
	const shown = useShown(tiles.thing, tiles.workspace);
	const on = shown.tiles;
	const count = countOf(desk);
	/** Whether chats show among the tiles, now or once gone back to. */
	const tiled = on || (live && count > 1);

	const change = (next: (desk: Desk, area: Area) => Desk) => {
		const slot = slotOf(host, DeskSlot);
		const now = slot.read();
		const then = next(now, slotOf(host, AreaSlot).read());
		if (then !== now) slot.set(then);
	};
	const show = () => {
		// On a phone also when they show already: it closes the drawer the chat was picked in.
		if (!on || narrow) links.open(tiles, IN_CODING);
	};
	const go = (tile: Tile) => {
		change((now, area) => visit(now, tile, area));
		show();
	};
	const beside = (tile: Tile, where: Where = { at: "layout" }) => {
		const from = shown.tile;
		if (!tiled && from === undefined) {
			links.open(...pageOf(tile, tiles.workspace));
			return;
		}
		change((now, area) => {
			const base =
				on || from === undefined
					? now
					: tiled
						? open(now, from, { at: "layout" }, area)
						: startedFrom(now, from, area);
			return open(base, tile, where, area);
		});
		// Beside itself it is still one.
		if (countOf(slotOf(host, DeskSlot).read()) > 1) show();
	};
	const restore = (kept: Desk) => {
		change((_, area) => refit(kept, area));
		show();
	};

	useEffect(() => {
		if (on && count > 1 && !live) setLive(true);
	});
	// Down to one: its own page. One side view alone stays, as it has none.
	const before = useRef(0);
	const only = on && count === 1 ? Object.values(desk.tiles)[0] : undefined;
	// Not to one that is going as well (`close-gone.tsx`), or whose place is.
	const there = useLocate(only && pageOf(only, tiles.workspace)[0]).kind === "ready";
	const leave = useEffectEvent(() => {
		if (count > 1 || only?.kind === "part" || (count === 1 ? !there : before.current === 0)) return;
		setLive(false);
		links.replace(...pageOf(only, tiles.workspace));
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: what `leave` reads.
	useEffect(() => {
		if (on) leave();
		before.current = on ? count : 0;
	}, [on, count, there]);
	// A chat gone to by a link, a command or a message sent from the start screen joins them.
	const wentForward = useWentForward();
	const join = useEffectEvent((tile: Tile) => {
		if (!live || count < 2 || !wentForward()) return;
		change((now, area) => visit(now, tile, area));
		links.replace(tiles, IN_CODING);
	});
	const arrived = shown.plain && shown.tile?.kind === "session" ? shown.tile.session : undefined;
	useEffect(() => {
		if (arrived !== undefined) join({ kind: "session", session: arrived });
	}, [arrived]);

	const used = usedOf(desk);
	const here = on ? (used === undefined ? undefined : desk.tiles[used]) : shown.tile;
	const place = usePlaceOf(here);
	const newBeside = () => beside({ kind: "new", place });
	const openMenu = useOpenCommandMenu();
	const session = here?.kind === "session" || here?.kind === "part" ? here.session : undefined;
	const add = () =>
		openMenu?.({
			title: t("add"),
			page: <AddPage newChat={newBeside} open={beside} place={place} session={session} self={tiles.thing} />,
		});
	const openSaved = () => openMenu?.({ title: t("saved"), page: <SavedPage show={restore} /> });

	const can = on || here !== undefined;
	const many = on && count > 1;
	useCommand(ShowTiles, !on && count > 1 ? show : undefined);
	useCommand(AddTile, can && openMenu !== undefined ? add : undefined);
	useCommand(NewChatTile, can ? newBeside : undefined);
	useCommand(SavedTiles, openMenu !== undefined && (on || saved.length > 0) ? openSaved : undefined);
	useCommand(FullTile, many ? () => change(toggleFull) : undefined);
	useCommand(OnlyTile, many ? () => change(onlyUsed) : undefined);
	useCommand(
		NextLayout,
		many ? () => change((now, area) => withLayout(now, nextLayout(now.layout), area)) : undefined,
	);
	useCommand(FlipLayout, many ? () => change(flip) : undefined);
	useCommand(ToFront, many ? () => change(toFront) : undefined);
	useCommand(Swap.left, many ? () => change((now) => swap(now, "left")) : undefined);
	useCommand(Swap.right, many ? () => change((now) => swap(now, "right")) : undefined);
	useCommand(Swap.up, many ? () => change((now) => swap(now, "up")) : undefined);
	useCommand(Swap.down, many ? () => change((now) => swap(now, "down")) : undefined);

	useEffect(() => {
		page.beside = beside;
		page.restore = restore;
		page.shows = (kind) => (pages?.get(kind as never)?.value.views.length ?? 0) > 0;
	});
	return (
		<>
			<SidebarClicks
				beside={beside}
				canBeside={tiled || shown.tile !== undefined}
				go={go}
				newBeside={newBeside}
				on={on}
				self={tiles.thing}
				tiled={tiled}
			/>
			<OpenMarks desk={desk} on={on} tiled={tiled && count > 1} />
			{!on && !narrow && shown.tile?.kind === "session" ? (
				<DropBeside open={beside} session={shown.tile.session} />
			) : null}
			<Controls
				add={openMenu === undefined ? undefined : add}
				change={change}
				desk={desk}
				many={many}
				narrow={narrow}
				on={on}
				one={shown.tile?.kind === "session"}
				openSaved={openMenu === undefined ? undefined : openSaved}
			/>
		</>
	);
}

type Click = { readonly id: string; readonly kind: "place" | "thing"; readonly beside: boolean };

function SidebarClicks({
	self,
	on,
	tiled,
	canBeside,
	go,
	beside,
	newBeside,
}: {
	readonly self: ThingId;
	readonly on: boolean;
	readonly tiled: boolean;
	readonly canBeside: boolean;
	readonly go: (tile: Tile) => void;
	readonly beside: (tile: Tile) => void;
	readonly newBeside: () => void;
}) {
	const [asked, setAsked] = useState<Click>();
	const clicked = useEffectEvent((event: MouseEvent) => {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.defaultPrevented) return;
		if (!(event.target instanceof Element)) return;
		const alt = event.altKey;
		// Anywhere on the page: another plugin's rows with the same marks go there too.
		const link = event.target.closest<HTMLElement>("a[data-coding-row], a[data-coding-thing], [data-coding-new]");
		if (link === null || link.dataset.codingThing === self) return;
		const { codingRow, codingThing } = link.dataset;
		// A plain click elsewhere than on the tiles is Pi Roam's, but for a chat, while there are tiles to show it in.
		const isNew = codingRow === undefined && codingThing === undefined;
		if (!alt && (isNew || !(on || (tiled && codingRow !== undefined)))) return;
		if (isNew && !canBeside) return;
		event.preventDefault();
		event.stopPropagation();
		if (isNew) newBeside();
		else
			setAsked({
				id: (codingRow ?? codingThing)!,
				kind: codingRow === undefined ? "thing" : "place",
				beside: alt && canBeside,
			});
	});
	useEffect(() => {
		const click = (event: MouseEvent) => clicked(event);
		document.addEventListener("click", click, { capture: true });
		return () => document.removeEventListener("click", click, { capture: true });
	}, []);
	if (asked === undefined) return null;
	const done = () => setAsked(undefined);
	// Alt+click where there is nothing to be beside opens it as any click does.
	const show = asked.beside ? beside : tiled ? go : undefined;
	return asked.kind === "place" ? (
		<OpenPlace done={done} key={asked.id} show={show} workspace={asked.id as WorkspaceId} />
	) : (
		<OpenThing done={done} key={asked.id} show={show} thing={asked.id as ThingId} />
	);
}

type Opening = { readonly done: () => void; readonly show: ((tile: Tile) => void) | undefined };

/** Shows `tile`, or goes to `target` as the click would have. */
function useOpening(ready: boolean, tile: Tile | undefined, target: Target, { done, show }: Opening): void {
	const links = useLinks();
	useEffect(() => {
		if (!ready) return;
		if (tile === undefined || show === undefined) links.open(target);
		else show(tile);
		done();
	});
}

const INFO = ["info"] as const;
const WORKSPACE = ["workspace"] as const;

function OpenPlace({ workspace, ...opening }: Opening & { readonly workspace: WorkspaceId }) {
	const held = useWorkspace(workspace, INFO);
	const isSession = held.kind === "ready" && held.held.data.info.kind === SessionWorkspace.name;
	const tile = isSession ? ({ kind: "session", session: workspace as unknown as SessionId } as const) : undefined;
	useOpening(held.kind !== "loading", tile, { kind: "workspace", workspace }, opening);
	return null;
}

function OpenThing({ thing, ...opening }: Opening & { readonly thing: ThingId }) {
	const held = useHeld(ThingPlace, { thing }, WORKSPACE);
	const at = held.kind === "ready" ? held.held.data.workspace : ("" as WorkspaceId);
	const tile = at === "" ? undefined : ({ kind: "thing", workspace: at, thing, piece: [] } as const);
	useOpening(held.kind !== "loading", tile, { kind: "thing", workspace: at, thing }, opening);
	return null;
}

function tileOfRow(row: RailRow): Tile | undefined {
	if (row.kind === "workspace")
		return row.workspaceKind === SessionWorkspace.name && row.presence.kind === "present"
			? { kind: "session", session: row.workspace as unknown as SessionId }
			: undefined;
	if (!row.letIn || row.hidden || row.thingKind === TilesKind.name || !page.shows(row.thingKind)) return undefined;
	return { kind: "thing", workspace: row.workspace, thing: row.thing, piece: [] };
}

export const OPEN_BESIDE: RailAction = {
	id: tilesPlugin.id("open-in"),
	title: messages.message("openBeside"),
	order: 12,
	icon: TilesIcon,
	appliesTo: (row) => page.beside !== undefined && tileOfRow(row) !== undefined,
	run: async (row) => {
		const tile = tileOfRow(row);
		if (tile !== undefined) page.beside?.(tile);
	},
};
