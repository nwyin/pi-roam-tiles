// The layouts: which split holds which tile. Ported from the engine of Tiled Sessions, a plugin for Hermes Desktop by
// Christopher Strnad (MIT, see LICENSE), onto Pi Roam's pane trees. Pure functions: groups in, a tree of them out.
import type { PaneGroup, PaneNode } from "@earendil-works/pi-roam/v1/web/layout";

/**
 * `columns` side by side; `grid` equal tiles in rows; `main` one large tile and the rest stacked beside it; `spiral`
 * each tile half of what the one before left.
 */
export const LAYOUTS = ["columns", "grid", "main", "spiral"] as const;
export type Layout = (typeof LAYOUTS)[number];

export type Area = { readonly width: number; readonly height: number };

/** The smallest tile a chat can be used in: below it the tabs and the message field leave no room for the messages. */
const LEAST: Area = { width: 320, height: 320 };

export const MAIN_SHARE = 0.55;

export type Look = {
	readonly layout: Layout;
	/** Every split turned: columns become rows, the main tile stands on top. */
	readonly flipped: boolean;
	readonly mainShare: number;
};

/** `groups` in `look`, or in the nearest layout whose tiles all have room in `area`. */
export function arrange(groups: readonly PaneGroup[], look: Look, area: Area): PaneNode {
	const wanted = plain(groups, look, area);
	if (groups.length < 2 || fits(wanted, area)) return wanted;
	const others = [
		...(look.flipped ? [plain(groups, { ...look, flipped: false }, area)] : []),
		...(look.layout === "columns" || look.layout === "grid" ? [wrapped(groups, area)] : []),
		plain(groups, { ...look, layout: "grid", flipped: false }, area),
	];
	const roomy = others.find((each) => fits(each, area));
	if (roomy !== undefined) return roomy;
	return [wanted, ...others].reduce((best, each) => (tighter(best, each, area) ? each : best));
}

function plain(groups: readonly PaneGroup[], look: Look, area: Area): PaneNode {
	if (look.flipped) return turn(plain(groups, { ...look, flipped: false }, area));
	const [first, ...rest] = groups;
	if (first === undefined) throw new Error("tiles: no groups to arrange");
	if (rest.length === 0) return first;
	switch (look.layout) {
		case "columns":
			return line("row", groups);
		case "main": {
			const tall = area.height > area.width;
			const share = clampShare(look.mainShare);
			return {
				kind: "split",
				direction: tall ? "column" : "row",
				children: [first, line(tall ? "row" : "column", rest)],
				sizes: [share, 1 - share],
			};
		}
		case "spiral": {
			const wide = area.width >= area.height;
			const left = wide ? { ...area, width: area.width / 2 } : { ...area, height: area.height / 2 };
			return line(wide ? "row" : "column", [first, plain(rest, look, left)]);
		}
		case "grid": {
			const columns = gridColumns(groups.length, area);
			return rows(groups, columns);
		}
	}
}

export const clampShare = (share: number): number => Math.min(0.85, Math.max(0.15, share));

/**
 * How many columns make `count` equal tiles nearest to square, with few empty cells. From four tiles on there are two
 * rows at least: on an ultrawide screen one row would be nearer to square, but that is what `columns` is for.
 */
export function gridColumns(count: number, area: Area): number {
	const most = count < 4 ? count : Math.ceil(count / 2);
	let best = { columns: 1, cost: Number.POSITIVE_INFINITY };
	for (let columns = 1; columns <= most; columns++) {
		const lines = Math.ceil(count / columns);
		const empty = lines * columns - count;
		if (empty >= columns) continue;
		const shape = area.width / columns / (area.height / lines);
		const cost = Math.abs(Math.log(shape)) + 0.35 * empty;
		if (cost < best.cost - 1e-9) best = { columns, cost };
	}
	return best.columns;
}

/** As many side by side as have room, then a new row. */
const wrapped = (groups: readonly PaneGroup[], area: Area) =>
	rows(groups, Math.max(1, Math.min(groups.length, Math.floor(area.width / LEAST.width))));

function rows(groups: readonly PaneGroup[], columns: number): PaneNode {
	const lines: PaneNode[] = [];
	for (let at = 0; at < groups.length; at += columns) lines.push(line("row", groups.slice(at, at + columns)));
	return line("column", lines);
}

/** `nodes` in a line, equal shares; a line along the same direction among them joins it, as Pi Roam's trees are kept. */
function line(direction: "row" | "column", nodes: readonly PaneNode[]): PaneNode {
	if (nodes.length === 1) return nodes[0]!;
	const parts = nodes.flatMap((node) => {
		const share = 1 / nodes.length;
		return node.kind === "split" && node.direction === direction
			? node.children.map((child, at) => ({ child, size: node.sizes[at]! * share }))
			: [{ child: node, size: share }];
	});
	return {
		kind: "split",
		direction,
		children: parts.map(({ child }) => child),
		sizes: parts.map(({ size }) => size),
	};
}

function turn(node: PaneNode): PaneNode {
	if (node.kind === "group") return node;
	return { ...node, direction: node.direction === "row" ? "column" : "row", children: node.children.map(turn) };
}

/** Each group of `node` with its size, laid out in `area`. */
export function sizesOf(node: PaneNode, area: Area): { readonly group: PaneGroup; readonly area: Area }[] {
	if (node.kind === "group") return [{ group: node, area }];
	return node.children.flatMap((child, at) => {
		const share = node.sizes[at]!;
		return sizesOf(
			child,
			node.direction === "row" ? { ...area, width: area.width * share } : { ...area, height: area.height * share },
		);
	});
}

/** Whether every tile of `node` has room enough in `area`. */
export const fits = (node: PaneNode, area: Area) =>
	sizesOf(node, area).every((each) => each.area.width >= LEAST.width - 0.5 && each.area.height >= LEAST.height - 0.5);

/** Whether `one` squeezes its tiles more than `other`: by width first, which a chat needs most. */
function tighter(one: PaneNode, other: PaneNode, area: Area): boolean {
	const lack = (node: PaneNode, side: keyof Area) =>
		Math.max(...sizesOf(node, area).map((each) => 1 - each.area[side] / LEAST[side]), 0);
	const width = lack(one, "width") - lack(other, "width");
	return Math.abs(width) > 1e-9 ? width > 0 : lack(one, "height") - lack(other, "height") > 1e-9;
}
