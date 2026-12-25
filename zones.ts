// Where a drag from the sidebar means what. In a chat it is Pi Roam's own, a mention: the middle of the conversation and
// the message box. The band around it is for tiles: dropped there, it opens on that side. `tiles.module.css` draws Pi
// Roam's "mention" sign within the same bounds, so that both can be seen.
import type { PaneEdge } from "@earendil-works/pi-roam/v1/web/layout";

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

/** How deep the band is: a part of the tile's side, and no more than this many pixels. */
const PART = 0.2;
const MOST = 160;
/** Below the message box there is little room: all of it, and at least this. */
const LEAST = 24;

const band = (side: number) => Math.min(side * PART, MOST);

/** The side of `tile` a drop at a point is for; `undefined` in the middle, and on the message box (`field`). */
export function edgeAt(
	tile: Box,
	/** The conversation in it, below its tabs, and its message box, where the drag is over a chat. */
	chat: Box | undefined,
	field: Box | undefined,
	x: number,
	y: number,
): PaneEdge | undefined {
	if (field && x >= field.left && x <= field.right && y >= field.top && y <= field.bottom) return undefined;
	const top = chat?.top ?? tile.top;
	const across = band(tile.right - tile.left);
	const down = band(tile.bottom - top);
	const near: readonly (readonly [PaneEdge, number])[] = [
		["left", (x - tile.left) / across],
		["right", (tile.right - x) / across],
		["top", (y - top) / down],
		["bottom", (tile.bottom - y) / (field ? Math.max(tile.bottom - field.bottom, LEAST) : down)],
	];
	const [edge, depth] = near.reduce((best, each) => (each[1] < best[1] ? each : best));
	return depth <= 1 ? edge : undefined;
}

/** The side of the tile at `box` that a drag over `target` in it is for. */
export function edgeUnder(box: Element, target: Element, x: number, y: number): PaneEdge | undefined {
	const chat = target.closest("[data-attach-drop]");
	const field = chat?.querySelector("[data-composer-field]");
	return edgeAt(box.getBoundingClientRect(), chat?.getBoundingClientRect(), field?.getBoundingClientRect(), x, y);
}
