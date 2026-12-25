// The sidebar and the tiles. While the tiles show, a click on a chat, a document or a widget there opens it as a tile;
// Alt+click opens it alone, as a click does everywhere else, and a click for a new browser tab stays one. Any time, a
// row's menu has "Open in tiles", and a button above the projects leads here.
import { Button } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type SessionId, type ThingId, ThingPlace, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type Links,
	type Target,
	useCommand,
	useHeld,
	useLinks,
	useMessages,
	usePageSlot,
	useRegistry,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { RailAction, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { ThingPages, useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useEffect, useState } from "react";
import { OpenTiles } from "./commands.ts";
import { open, type Tile } from "./desk.ts";
import { AreaSlot, DeskSlot } from "./desk-slot.ts";
import { TilesIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { TilesKind } from "./own.ts";
import { tilesPlugin } from "./plugin.ts";
import { useSavedElsewhere } from "./saved.ts";
import styles from "./tiles.module.css";

type Asked = { readonly id: string; readonly kind: "place" | "thing"; readonly alone: boolean };

export function SidebarOpens({
	self,
	open: openTile,
}: {
	readonly self: ThingId;
	readonly open: (tile: Tile) => void;
}) {
	const [asked, setAsked] = useState<Asked>();
	useEffect(() => {
		// Anywhere on the page: another plugin's rows with the same mark open as tiles too.
		const click = (event: MouseEvent) => {
			if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.defaultPrevented) return;
			if (!(event.target instanceof Element)) return;
			const link = event.target.closest<HTMLElement>("a[data-coding-row], a[data-coding-thing]");
			if (link === null) return;
			const { codingRow, codingThing } = link.dataset;
			if (codingThing === self) return;
			event.preventDefault();
			event.stopPropagation();
			setAsked({
				id: (codingRow ?? codingThing)!,
				kind: codingRow === undefined ? "thing" : "place",
				alone: event.altKey,
			});
		};
		document.addEventListener("click", click, { capture: true });
		return () => document.removeEventListener("click", click, { capture: true });
	}, [self]);
	if (asked === undefined) return null;
	const props = { alone: asked.alone, done: () => setAsked(undefined), open: openTile };
	return asked.kind === "place" ? (
		<OpenPlace key={asked.id} {...props} workspace={asked.id as WorkspaceId} />
	) : (
		<OpenThing key={asked.id} {...props} thing={asked.id as ThingId} />
	);
}

type Opening = { readonly alone: boolean; readonly done: () => void; readonly open: (tile: Tile) => void };

/** Opens `tile` as a tile, or goes to `target` as the click would have. */
function useOpening(
	ready: boolean,
	tile: Tile | undefined,
	target: Target,
	{ alone, done, open: openTile }: Opening,
): void {
	const links = useLinks();
	useEffect(() => {
		if (!ready) return;
		if (tile === undefined || alone) links.open(target);
		else openTile(tile);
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

/** What the row menus need of the page, as they run outside any component: opening a tile, and which kinds show. */
const page: { open: ((tile: Tile, links: Pick<Links, "open">) => void) | undefined; shows: (kind: string) => boolean } =
	{
		open: undefined,
		shows: () => false,
	};

function useTilesTarget(): Extract<Target, { kind: "thing" }> | undefined {
	const listed = useThings(PI_WORKSPACE, { kind: TilesKind });
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const row = listed.kind === "ready" ? listed.rows[0] : undefined;
	if (row === undefined || pi.kind !== "ready") return undefined;
	return { kind: "thing", workspace: pi.held.data.info.workspace, thing: row.thing };
}

/** For the page's life: the command that opens the tiles, and what the row menus need. */
export function TilesHold() {
	const tiles = useTilesTarget();
	const pages = useRegistry(ThingPages);
	const links = useLinks();
	const [, setDesk] = usePageSlot(DeskSlot);
	const [area] = usePageSlot(AreaSlot);
	useSavedElsewhere();
	useEffect(() => {
		page.open =
			tiles &&
			((tile, from) => {
				setDesk((desk) => open(desk, tile, { at: "layout" }, area));
				from.open(tiles);
			});
		page.shows = (kind) => (pages?.get(kind as never)?.value.views.length ?? 0) > 0;
	});
	useCommand(OpenTiles, tiles === undefined ? undefined : () => links.open(tiles));
	return null;
}

export function TilesButton() {
	const { t } = useMessages(messages);
	const tiles = useTilesTarget();
	const links = useLinks();
	const route = useRoute();
	if (tiles === undefined) return null;
	const here = route.kind === "target" && route.target.kind === "thing" && route.target.thing === tiles.thing;
	return (
		<Button
			aria-current={here ? "page" : undefined}
			className={styles.open}
			data-tiles-open=""
			hierarchy="tertiary"
			iconStart={<TilesIcon />}
			onClick={() => links.open(tiles)}
		>
			{t("title")}
		</Button>
	);
}

function tileOfRow(row: RailRow): Tile | undefined {
	if (row.kind === "workspace")
		return row.workspaceKind === SessionWorkspace.name && row.presence.kind === "present"
			? { kind: "session", session: row.workspace as unknown as SessionId }
			: undefined;
	if (!row.letIn || row.hidden || row.thingKind === TilesKind.name || !page.shows(row.thingKind)) return undefined;
	return { kind: "thing", workspace: row.workspace, thing: row.thing, piece: [] };
}

export const OPEN_IN_TILES: RailAction = {
	id: tilesPlugin.id("open-in"),
	title: messages.message("openIn"),
	order: 12,
	icon: TilesIcon,
	appliesTo: (row) => page.open !== undefined && tileOfRow(row) !== undefined,
	run: async (row, _ctx, links) => {
		const tile = tileOfRow(row);
		if (tile !== undefined) page.open?.(tile, links);
	},
};
