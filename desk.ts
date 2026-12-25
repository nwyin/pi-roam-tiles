// The tiles a person has open, and what a move does to them. A desk is plain JSON: a pane tree, what each pane shows,
// and the layout that keeps the tree in shape. The layout lets go (`layout: null`) once the person builds an arrangement
// it can't make, and takes over again when they pick one. Pure functions; nothing here knows the page.
import type { SessionId, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	activatePane,
	applyPaneEdit,
	closePanes,
	groupOf,
	groupsOf,
	keepPanes,
	neighbourOf,
	type PaneDirection,
	type PaneEdge,
	type PaneEdit,
	type PaneGroup,
	type PaneGroupId,
	type PaneId,
	type PaneNode,
	panesOf,
	paneTree,
	parsePaneTree,
	replacePane,
	splitPane,
	zoomedGroup,
	zoomPane,
} from "@earendil-works/pi-roam/v1/web/layout";
import { type Area, arrange, clampShare, fits, LAYOUTS, type Layout, MAIN_SHARE, sizesOf } from "./layouts.ts";

export type Tile =
	| { readonly kind: "session"; readonly session: SessionId }
	/** A document, a widget, a board: seen from `workspace`, at its own `piece`. */
	| {
			readonly kind: "thing";
			readonly workspace: WorkspaceId;
			readonly thing: ThingId;
			readonly piece: readonly string[];
	  }
	/** One of a session's side views (its diff, its terminals) without its chat. */
	| { readonly kind: "part"; readonly session: SessionId; readonly part: string; readonly piece: readonly string[] }
	/** A chat not started yet, to be made in `place`: one per place, as Pi Roam keeps one unsent message for each. */
	| { readonly kind: "new"; readonly place: WorkspaceId };

export type Desk = {
	/** `null`: nothing open. */
	readonly tree: PaneNode | null;
	readonly tiles: Readonly<Record<PaneId, Tile>>;
	readonly focused: PaneId | null;
	/** The layout keeping the tree in shape; `null`: the person's own arrangement. */
	readonly layout: Layout | null;
	readonly flipped: boolean;
	readonly mainShare: number;
	/** Whether a divider was moved since the layout was last laid out. */
	readonly resized: boolean;
};

export const EMPTY: Desk = {
	tree: null,
	tiles: {},
	focused: null,
	layout: "columns",
	flipped: false,
	mainShare: MAIN_SHARE,
	resized: false,
};

/** Past it, a new tile takes the place of the one in use. */
export const MOST_TILES = 12;

export function paneOf(tile: Tile): PaneId {
	switch (tile.kind) {
		case "session":
			return `session:${tile.session}` as PaneId;
		case "thing":
			return `thing:${tile.thing}` as PaneId;
		case "part":
			return `part:${tile.session}:${tile.part}` as PaneId;
		case "new":
			return `new:${tile.place}` as PaneId;
	}
}

/** Where a tile opens: where the layout puts it, on a side of a tile, or in a tile's place. */
export type Where =
	| { readonly at: "layout" }
	| { readonly at: PaneEdge; readonly group: PaneGroupId }
	| { readonly at: PaneEdge; readonly beside: PaneId }
	| { readonly at: "place"; readonly pane: PaneId };

/** `desk` with `tile` open and in use; one open already is only gone to, or moved where a drop says. */
export function open(desk: Desk, tile: Tile, where: Where, area: Area): Desk {
	const pane = paneOf(tile);
	const { tree } = desk;
	const known = desk.tiles[pane];
	const tiles = { ...desk.tiles, [pane]: known ?? tile };
	if (tree === null) return { ...desk, tree: paneTree([pane]), tiles, focused: pane, resized: false };
	if (known !== undefined && where.at === "layout") return focus(desk, pane);
	const full = known === undefined && panesOf(tree).length >= MOST_TILES;
	const target: Where = full && where.at !== "place" ? { at: "place", pane: usedOf(desk)! } : where;
	if (target.at === "place") {
		if (target.pane === pane || groupOf(tree, target.pane) === undefined) return focus(desk, pane);
		const next = replacePane(tree, target.pane, pane);
		const placed = { ...without(desk, [target.pane]), tree: next, tiles: omit(tiles, [target.pane]) };
		const kept = groupsOf(next).length === groupsOf(tree).length;
		return focus(kept ? placed : laidOut(placed, area), pane);
	}
	if (target.at !== "layout") {
		const group = "group" in target ? target.group : groupOf(tree, target.beside)?.paneGroup;
		if (group === undefined) return open(desk, tile, { at: "layout" }, area);
		const next = splitOff(tree, pane, group, target.at);
		return focus(shaped({ ...desk, tree: unzoomed(next), tiles }, area), pane);
	}
	if (desk.layout !== null) {
		const last = groupsOf(tree).at(-1)!.paneGroup;
		const laid = laidOut({ ...desk, tree: unzoomed(splitOff(tree, pane, last, "right")), tiles }, area);
		return focus(fits(laid.tree!, area) ? laid : stacked(desk, pane, tiles), pane);
	}
	// The person's own arrangement: only the largest tile gives room.
	const largest = sizesOf(tree, area).reduce((best, each) => (room(each.area) > room(best.area) ? each : best));
	const edge = largest.area.width >= largest.area.height ? "right" : "bottom";
	const split = splitOff(tree, pane, largest.group.paneGroup, edge);
	return focus(fits(split, area) ? { ...desk, tree: unzoomed(split), tiles } : stacked(desk, pane, tiles), pane);
}

/** `desk` at `tile`: gone to where it is open, else in the place of the one in use, so that nothing else moves. */
export function visit(desk: Desk, tile: Tile, area: Area): Desk {
	const used = usedOf(desk);
	const known = desk.tiles[paneOf(tile)] !== undefined;
	return open(desk, tile, known || used === undefined ? { at: "layout" } : { at: "place", pane: used }, area);
}

/** `tile` alone, laid out as `desk` is once others come. */
export const startedFrom = (desk: Desk, tile: Tile, area: Area): Desk =>
	open({ ...desk, tree: null, tiles: {}, focused: null, resized: false }, tile, { at: "layout" }, area);

/** How many tiles are open; from two on they are a grid. */
export const countOf = (desk: Desk): number => (desk.tree === null ? 0 : panesOf(desk.tree).length);

/** `desk` with the tile in use alone. */
export function onlyUsed(desk: Desk, area: Area): Desk {
	const used = usedOf(desk);
	return desk.tree === null
		? desk
		: close(
				desk,
				panesOf(desk.tree).filter((pane) => pane !== used),
				area,
			);
}

/** Where one more tile would leave too little of each to use, it opens as a tab on the one in use. */
const stacked = (desk: Desk, pane: PaneId, tiles: Desk["tiles"]): Desk => ({
	...desk,
	tree: withTab(desk.tree!, groupOf(desk.tree!, usedOf(desk)!)!.paneGroup, pane),
	tiles,
});

const room = ({ width, height }: Area) => width * height;

/** `tree` with `pane`, new to it or not, in a group of its own on the `edge` side of `group`. */
function splitOff(tree: PaneNode, pane: PaneId, group: PaneGroupId, edge: PaneEdge): PaneNode {
	const held = groupOf(tree, pane) !== undefined;
	return splitPane(held ? tree : withTab(tree, group, pane), pane, group, edge);
}

function withTab(node: PaneNode, group: PaneGroupId, pane: PaneId): PaneNode {
	if (node.kind === "split") return { ...node, children: node.children.map((each) => withTab(each, group, pane)) };
	return node.paneGroup === group ? { ...node, tabs: [...node.tabs, pane] } : node;
}

/** `desk` with `pane` in use, in front of its group; where a tile fills the page, that one does now. */
export function focus(desk: Desk, pane: PaneId): Desk {
	if (desk.tree === null || groupOf(desk.tree, pane) === undefined) return desk;
	const zoomed = zoomedGroup(desk.tree);
	const shown = zoomed === undefined || zoomed.tabs.includes(pane) ? desk.tree : zoomPane(desk.tree, pane);
	const front = groupOf(shown, pane)!.active === pane;
	if (front && shown === desk.tree && desk.focused === pane) return desk;
	return { ...desk, tree: front ? shown : activatePane(shown, pane), focused: pane };
}

export function close(desk: Desk, panes: readonly PaneId[], area: Area): Desk {
	if (desk.tree === null) return desk;
	const used = usedOf(desk);
	const { tree, focus: next } = closePanes(desk.tree, [...panes], used);
	const left = without(desk, panes);
	if (panesOf(tree).length === 0) return { ...left, tree: null, focused: null, resized: false };
	const focused = next ?? groupsOf(tree)[0]!.active;
	const closed = { ...left, tree, focused };
	const whole = groupsOf(tree).length === groupsOf(desk.tree).length;
	return whole ? closed : laidOut(closed, area);
}

const without = (desk: Desk, panes: readonly PaneId[]): Desk => ({ ...desk, tiles: omit(desk.tiles, panes) });

const omit = (tiles: Desk["tiles"], panes: readonly PaneId[]): Desk["tiles"] =>
	Object.fromEntries(Object.entries(tiles).filter(([pane]) => !panes.includes(pane as PaneId)));

/**
 * The tile in use, always one that shows: the one filling the page, else the front one of the focused tile's group (a
 * tab dropped on it is in front now), else the first.
 */
export function usedOf(desk: Desk): PaneId | undefined {
	if (desk.tree === null) return undefined;
	const focused = desk.focused === null ? undefined : groupOf(desk.tree, desk.focused);
	return (zoomedGroup(desk.tree) ?? focused ?? groupsOf(desk.tree)[0])?.active ?? undefined;
}

/** What the person did to the grid itself: a tab shown, a drag, a divider. */
export function edit(desk: Desk, change: PaneEdit, area: Area): Desk {
	if (desk.tree === null) return desk;
	const tree = applyPaneEdit(desk.tree, change);
	if (tree === desk.tree) return desk;
	const next = { ...desk, tree };
	switch (change.kind) {
		case "resize": {
			const share = desk.layout === "main" && tree.kind === "split" ? tree.sizes[0]! : desk.mainShare;
			return { ...next, resized: true, mainShare: clampShare(share) };
		}
		case "split":
			return shaped(next, area);
		case "move":
			return groupsOf(tree).length === groupsOf(desk.tree).length ? next : laidOut(next, area);
		default:
			return next;
	}
}

/** `desk` laid out again by its layout (the person's own arrangement: as it is). */
export function laidOut(desk: Desk, area: Area): Desk {
	const { tree, layout, flipped, mainShare } = desk;
	if (tree === null || layout === null) return desk;
	return { ...desk, tree: arrange(groupsOf(tree), { layout, flipped, mainShare }, area), resized: false };
}

/** After a tile was dropped somewhere: still the layout's where the layout makes the same splits, else the person's own. */
function shaped(desk: Desk, area: Area): Desk {
	const again = laidOut(desk, area);
	return shapeOf(again.tree) === shapeOf(desk.tree) ? again : { ...desk, layout: null, resized: true };
}

function shapeOf(node: PaneNode | null): string {
	if (node === null) return "";
	return node.kind === "group" ? node.paneGroup : `${node.direction}(${node.children.map(shapeOf).join()})`;
}

/** `desk` in another room: laid out anew where the layout answers otherwise there and no divider was moved. */
export function refit(desk: Desk, area: Area): Desk {
	if (desk.resized) return desk;
	const again = laidOut(desk, area);
	return shapeOf(again.tree) === shapeOf(desk.tree) ? desk : again;
}

export const withLayout = (desk: Desk, layout: Layout, area: Area): Desk =>
	laidOut({ ...desk, layout, tree: unzoomed(desk.tree) }, area);

export const nextLayout = (layout: Layout | null): Layout =>
	LAYOUTS[layout === null ? 0 : (LAYOUTS.indexOf(layout) + 1) % LAYOUTS.length]!;

export function flip(desk: Desk, area: Area): Desk {
	const turned = { ...desk, flipped: !desk.flipped, tree: unzoomed(desk.tree) };
	return desk.layout === null ? { ...desk, tree: turned.tree && turnTree(turned.tree) } : laidOut(turned, area);
}

function turnTree(node: PaneNode): PaneNode {
	if (node.kind === "group") return node;
	return { ...node, direction: node.direction === "row" ? "column" : "row", children: node.children.map(turnTree) };
}

const unzoomed = (tree: PaneNode | null) => (tree === null ? null : zoomPane(tree, null));

/** The group of the tile in use changes places with its neighbour. */
export function swap(desk: Desk, direction: PaneDirection): Desk {
	const used = usedOf(desk);
	if (desk.tree === null || used === undefined) return desk;
	const other = neighbourOf(desk.tree, used, direction);
	return other === undefined ? desk : swapGroups(desk, groupOf(desk.tree, used)!.paneGroup, other.paneGroup);
}

/** The group of the tile in use changes places with the first: the large one of `main`. */
export function toFront(desk: Desk): Desk {
	const used = usedOf(desk);
	if (desk.tree === null || used === undefined) return desk;
	return swapGroups(desk, groupOf(desk.tree, used)!.paneGroup, groupsOf(desk.tree)[0]!.paneGroup);
}

function swapGroups(desk: Desk, one: PaneGroupId, other: PaneGroupId): Desk {
	if (one === other || desk.tree === null) return desk;
	const groups = groupsOf(desk.tree);
	const named = (id: PaneGroupId) => groups.find((group) => group.paneGroup === id)!;
	const swapped = groups.map((group) =>
		group.paneGroup === one ? named(other) : group.paneGroup === other ? named(one) : group,
	);
	return { ...desk, tree: refilled(desk.tree, swapped) };
}

/** `tree` with `groups` where its own are, in their order: the splits and their sizes stay. */
function refilled(tree: PaneNode, groups: readonly PaneGroup[]): PaneNode {
	const left = [...groups];
	const fill = (node: PaneNode): PaneNode =>
		node.kind === "split" ? { ...node, children: node.children.map(fill) } : left.shift()!;
	return fill(tree);
}

/** Where a tile dragged by its tab goes: to a side of a tile, to its place, or among its tabs. */
export type Onto =
	| { readonly at: PaneEdge | "place"; readonly group: PaneGroupId }
	/** Before the tab `before`; `null`: last. */
	| { readonly at: "tabs"; readonly group: PaneGroupId; readonly before: PaneId | null };

/** `desk` with the tile `pane` dragged there; `desk` itself where that leaves every tile as it is. */
export function move(desk: Desk, pane: PaneId, onto: Onto, area: Area): Desk {
	if (desk.tree === null) return desk;
	const { group: paneGroup } = onto;
	const next =
		onto.at === "tabs"
			? edit(desk, { kind: "move", pane, paneGroup, before: onto.before }, area)
			: onto.at === "place"
				? toPlaceOf(desk, pane, paneGroup, area)
				: edit(desk, { kind: "split", pane, paneGroup, edge: onto.at }, area);
	return tabsOf(next.tree) === tabsOf(desk.tree) ? desk : next;
}

/** The tile `pane` in the place of `group`, those between moving up by one, as in a list: no tile changes its size. */
function toPlaceOf(desk: Desk, pane: PaneId, group: PaneGroupId, area: Area): Desk {
	const tree = desk.tree!;
	const groups = groupsOf(tree);
	const from = groupOf(tree, pane);
	const to = groups.findIndex((each) => each.paneGroup === group);
	if (from === undefined || to === -1 || from.paneGroup === group) return desk;
	if (from.tabs.length === 1) {
		const others = groups.filter((each) => each !== from);
		return { ...desk, tree: refilled(tree, others.toSpliced(to, 0, from)) };
	}
	// Out of a stack, which stays: one more tile, before the one there.
	if (desk.layout !== null) return laidOut({ ...desk, tree: unzoomed(splitOff(tree, pane, group, "left")) }, area);
	const { width, height } = sizesOf(tree, area)[to]!.area;
	return { ...desk, tree: unzoomed(splitOff(tree, pane, group, width >= height ? "left" : "top")) };
}

/** Which tabs are where, whatever their groups are called. */
function tabsOf(node: PaneNode | null): string {
	if (node === null) return "";
	return node.kind === "group" ? node.tabs.join("+") : `${node.direction}(${node.children.map(tabsOf).join()})`;
}

export function toggleFull(desk: Desk): Desk {
	const used = usedOf(desk);
	if (desk.tree === null || used === undefined) return desk;
	return { ...desk, tree: zoomPane(desk.tree, zoomedGroup(desk.tree) === undefined ? used : null) };
}

export const isFull = (desk: Desk): boolean => desk.tree !== null && zoomedGroup(desk.tree) !== undefined;

/** `desk` with the tile `pane` moved inside itself: a document at another heading, a diff at another file. */
export function atPiece(desk: Desk, pane: PaneId, piece: readonly string[]): Desk {
	const tile = desk.tiles[pane];
	if (tile === undefined || !("piece" in tile) || tile.piece.join("/") === piece.join("/")) return desk;
	return { ...desk, tiles: { ...desk.tiles, [pane]: { ...tile, piece } } };
}

/** `desk` with the thing of the tile `pane` seen from `workspace`. */
export function seenFrom(desk: Desk, pane: PaneId, workspace: WorkspaceId): Desk {
	const tile = desk.tiles[pane];
	if (tile?.kind !== "thing" || tile.workspace === workspace) return desk;
	return { ...desk, tiles: { ...desk.tiles, [pane]: { ...tile, workspace } } };
}

/** `desk` as it is saved under a name: without the chats not started yet; `null` when nothing is left. */
export function saveable(desk: Desk, area: Area): Desk | null {
	const drafts = Object.entries(desk.tiles).flatMap(([pane, { kind }]) => (kind === "new" ? [pane as PaneId] : []));
	const kept = drafts.length === 0 ? desk : close(desk, drafts, area);
	return kept.tree === null ? null : { ...kept, tree: unzoomed(kept.tree) };
}

/** More than any desk has: what is larger was not written here, and reading it could exhaust the stack. */
const MOST_NODES = 100;
const DEEPEST = 30;

function readable(tree: unknown): boolean {
	const left: { readonly node: unknown; readonly depth: number }[] = [{ node: tree, depth: 1 }];
	for (let seen = 1; left.length > 0; seen++) {
		const { node, depth } = left.pop()!;
		if (seen > MOST_NODES || depth > DEEPEST) return false;
		const { children, tabs } = (node ?? {}) as Record<string, unknown>;
		if (Array.isArray(tabs) && tabs.length > MOST_NODES) return false;
		if (!Array.isArray(children)) continue;
		if (children.length > MOST_NODES) return false;
		for (const child of children) left.push({ node: child, depth: depth + 1 });
	}
	return true;
}

/** A desk read back from the browser's storage, whatever wrote it: only panes whose tile reads back are kept. */
export function parseDesk(value: unknown): Desk | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { tree, tiles, focused, layout, flipped, mainShare, resized } = value as Record<string, unknown>;
	const read: Record<PaneId, Tile> = {};
	if (typeof tiles === "object" && tiles !== null)
		for (const [pane, stored] of Object.entries(tiles)) {
			const tile = parseTile(stored);
			if (tile !== undefined && paneOf(tile) === pane) read[pane as PaneId] = tile;
		}
	const parsed = readable(tree) ? parsePaneTree(tree) : undefined;
	const known = new Set(
		parsed === undefined
			? []
			: panesOf(parsed)
					.filter((pane) => Object.hasOwn(read, pane))
					.slice(0, MOST_TILES),
	);
	const kept = parsed === undefined ? null : keepPanes(parsed, (pane) => known.has(pane));
	const panes = new Set(kept === null ? [] : panesOf(kept));
	return {
		tree: panes.size === 0 ? null : kept,
		tiles: Object.fromEntries(Object.entries(read).filter(([pane]) => panes.has(pane as PaneId))),
		focused: typeof focused === "string" && panes.has(focused as PaneId) ? (focused as PaneId) : null,
		layout: layout === null ? null : (LAYOUTS.find((each) => each === layout) ?? EMPTY.layout),
		flipped: flipped === true,
		mainShare: typeof mainShare === "number" && Number.isFinite(mainShare) ? clampShare(mainShare) : MAIN_SHARE,
		resized: resized === true,
	};
}

function parseTile(value: unknown): Tile | undefined {
	if (typeof value !== "object" || value === null) return undefined;
	const { kind, session, workspace, thing, part, piece, place } = value as Record<string, unknown>;
	const id = (one: unknown): one is string => typeof one === "string" && one !== "";
	const segments = Array.isArray(piece) && piece.every((each) => typeof each === "string") ? piece : [];
	if (kind === "session" && id(session)) return { kind, session: session as SessionId };
	if (kind === "thing" && id(workspace) && id(thing))
		return { kind, workspace: workspace as WorkspaceId, thing: thing as ThingId, piece: segments };
	if (kind === "part" && id(session) && id(part))
		return { kind, session: session as SessionId, part, piece: segments };
	// The place may be the Pi itself, whose id is empty.
	if (kind === "new" && typeof place === "string") return { kind, place: place as WorkspaceId };
	return undefined;
}

/** Desks kept by name, the newest first. */
export type SavedDesk = { readonly name: string; readonly desk: Desk };

export const withSaved = (saved: readonly SavedDesk[], name: string, desk: Desk): readonly SavedDesk[] => [
	{ name, desk },
	...saved.filter((each) => each.name !== name),
];

export function parseSaved(value: unknown): readonly SavedDesk[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const names = new Set<unknown>();
	return value.flatMap((each) => {
		const { name, desk } = (each ?? {}) as Record<string, unknown>;
		const read = parseDesk(desk);
		if (typeof name !== "string" || name === "" || names.has(name) || !read?.tree) return [];
		names.add(name);
		return [{ name, desk: read }];
	});
}
