// A tile dragged by its tab. Dropped on another tile, its tabs too, it takes that tile's place and those between move up,
// as in a list; in the band around one, it goes to that side. It joins another's tabs only with Shift held: Pi Roam's own
// drag, which this replaces on the tiles' grid (never on a session's own grid inside one), stacks on most of a tile, so a
// tile dragged along the row of tabs always ended up in another. In a stack, tabs are dragged into order as ever.
import { Chip } from "@earendil-works/elanor-react";
import { createPortal, slotOf, useHost, useMessages } from "@earendil-works/pi-roam/v1/web";
import { groupOf, type Pane, type PaneGroupId, type PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { type RefObject, useEffect, useEffectEvent, useState } from "react";
import { type Desk, move, type Onto } from "./desk.ts";
import { AreaSlot, DeskSlot } from "./desk-slot.ts";
import { HALVES } from "./drop.tsx";
import type { Area } from "./layouts.ts";
import { messages } from "./messages.ts";
import styles from "./tiles.module.css";
import { edgeAt } from "./zones.ts";

/** How far a pointer moves before it drags: Pi Roam's own. */
const STARTS = 6;
/** This far below a tile's tabs is still them, about a chat's own row of tabs: a drag along the row strays. */
const STRAY = 36;

type Point = { readonly x: number; readonly y: number; readonly shift: boolean };
type Box = Readonly<Record<"left" | "top" | "width" | "height", number>>;
type Drag = {
	readonly pane: PaneId;
	readonly to: Point;
	readonly from: Box | undefined;
	/** What a drop does now; left out where it does nothing. */
	readonly drop: { readonly onto: Onto; readonly box: Box } | undefined;
};

export function MoveTiles({
	root,
	panes,
	change,
}: {
	readonly root: RefObject<HTMLDivElement | null>;
	readonly panes: readonly Pane[];
	readonly change: (next: (desk: Desk, area: Area) => Desk) => void;
}) {
	const { t } = useMessages(messages);
	const host = useHost();
	const [drag, setDrag] = useState<Drag>();
	const at = (pane: PaneId, to: Point): Drag => {
		const desk = slotOf(host, DeskSlot).read();
		const tiles = tilesIn(root.current!);
		const own = desk.tree === null ? undefined : groupOf(desk.tree, pane)?.paneGroup;
		const from = tiles.find(({ group }) => group === own)?.box;
		const tile = tiles.find(({ left, right, top, bottom }) => {
			// The line between two tiles is the first one's.
			return to.x >= left && to.x <= right + 2 && to.y >= top && to.y <= bottom + 2;
		});
		const onto = tile && ontoAt(tile, tile.group === own, to);
		const does = onto !== undefined && move(desk, pane, onto, slotOf(host, AreaSlot).read()) !== desk;
		return { pane, to, from, drop: does ? { onto, box: boxOf(tile!, onto, tile!.group === own) } : undefined };
	};
	const moved = useEffectEvent((pane: PaneId, to: Point) => setDrag(at(pane, to)));
	const ended = useEffectEvent((pane: PaneId, to: Point | undefined) => {
		setDrag(undefined);
		const drop = to && at(pane, to).drop;
		if (drop !== undefined) change((desk, area) => move(desk, pane, drop.onto, area));
	});
	useEffect(() => {
		const element = root.current!;
		let stop = () => {};
		const press = (event: PointerEvent) => {
			const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[role="tab"]') : null;
			const pane = button?.closest<HTMLElement>("[data-pane-tab]")?.dataset.paneTab as PaneId | undefined;
			const grid = button?.closest<HTMLElement>("[data-pane-layout]");
			if (event.button !== 0 || !button || pane === undefined) return;
			if (grid !== gridOf(element) || grid?.dataset.form !== "split") return;
			// Pi Roam's own drag begins at the tab, which this doesn't reach. The click that follows does.
			event.stopPropagation();
			stop();
			stop = follow(
				event,
				button,
				(to) => moved(pane, to),
				(to) => ended(pane, to),
			);
		};
		element.addEventListener("pointerdown", press, { capture: true });
		return () => {
			element.removeEventListener("pointerdown", press, { capture: true });
			stop();
		};
	}, [root]);
	if (drag === undefined) return null;
	const { to, from, drop } = drag;
	const dragged = panes.find((each) => each.pane === drag.pane);
	const Icon = dragged?.icon;
	const inOrder = drop?.onto.at === "tabs" && drop.box.width <= LINE;
	return (
		<>
			{from === undefined ? null : <div className={styles.moving} data-tiles-moving={drag.pane} style={from} />}
			{drop === undefined ? null : (
				<div
					className={inOrder ? styles.dropLine : styles.drop}
					data-tiles-drop={inOrder ? "order" : drop.onto.at}
					style={drop.box}
				>
					{drop.onto.at === "place" ? (
						<span className={styles.dropLabel}>
							{t("moveHere")}
							<small>{t("orStack")}</small>
						</span>
					) : drop.onto.at === "tabs" && !inOrder ? (
						<span className={styles.dropLabel}>{t("stackHere")}</span>
					) : null}
				</div>
			)}
			{createPortal(
				<Chip.Root className={styles.ghost} style={{ left: to.x + 12, top: to.y + 12 }} variant="soft">
					{Icon === undefined ? null : (
						<Chip.Icon>
							<Icon />
						</Chip.Icon>
					)}
					<Chip.Label>{dragged?.title}</Chip.Label>
				</Chip.Root>,
				document.body,
			)}
		</>
	);
}

const gridOf = (root: Element) => root.querySelector<HTMLElement>("[data-pane-layout]");

type TileAt = {
	readonly group: PaneGroupId;
	/** Its tabs too, also where they are up in the window's top row. */
	readonly left: number;
	readonly right: number;
	readonly top: number;
	readonly bottom: number;
	/** What is below its tabs. */
	readonly body: DOMRect;
	/** Its tabs, from the left. */
	readonly tabs: readonly { readonly pane: PaneId; readonly rect: DOMRect }[];
	/** The tile in the root's own measure, and where the root is. */
	readonly box: Box;
	readonly origin: DOMRect;
};

/** The tiles that show, where they are. */
function tilesIn(root: HTMLElement): readonly TileAt[] {
	const grid = gridOf(root);
	const origin = root.getBoundingClientRect();
	return [...root.querySelectorAll<HTMLElement>("[data-pane-group]")].flatMap((element): TileAt[] => {
		const body = element.querySelector(":scope > [data-pane-body]")?.getBoundingClientRect();
		if (element.closest("[data-pane-layout]") !== grid || body === undefined || body.width === 0) return [];
		const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
		// The first is the tile's own: a session's in it come later.
		const bar = element.querySelector("[data-pane-tabs]");
		return [
			{
				group: element.dataset.paneGroup as PaneGroupId,
				left,
				right,
				top: Math.min(top, bar?.getBoundingClientRect().top ?? top),
				bottom,
				body,
				tabs: [...(bar?.querySelectorAll<HTMLElement>("[data-pane-tab]") ?? [])].map((tab) => ({
					pane: tab.dataset.paneTab as PaneId,
					rect: tab.getBoundingClientRect(),
				})),
				box: { left: left - origin.left, top: top - origin.top, width, height },
				origin,
			},
		];
	});
}

function ontoAt({ group, body, tabs }: TileAt, own: boolean, { x, y, shift }: Point): Onto {
	const onTabs = y < body.top;
	if (own ? onTabs : shift) {
		const next = onTabs ? tabs.find(({ rect }) => x < rect.left + rect.width / 2) : undefined;
		return { at: "tabs", group, before: next?.pane ?? null };
	}
	return { at: (y < body.top + STRAY ? undefined : edgeAt(body, undefined, undefined, x, y)) ?? "place", group };
}

/** The width of the line between two tabs. */
const LINE = 2;

/** What of `tile` a drop there is shown on: a half, all of it, or a line between its own tabs. */
function boxOf({ box, tabs, origin }: TileAt, onto: Onto, own: boolean): Box {
	if (onto.at === "place" || (onto.at === "tabs" && !own)) return box;
	if (onto.at === "tabs") {
		const next = tabs.find(({ pane }) => pane === onto.before)?.rect;
		const { left, top, height } = next ?? tabs.at(-1)!.rect;
		const x = next === undefined ? tabs.at(-1)!.rect.right - LINE : left;
		return { left: x - origin.left, top: top - origin.top, width: LINE, height };
	}
	const half = HALVES[onto.at];
	return {
		left: box.left + box.width * half.left,
		top: box.top + box.height * half.top,
		width: box.width * half.width,
		height: box.height * half.height,
	};
}

/**
 * Follows a drag begun by `press` on `tab`: `moved` with each place, and as Shift is pressed or let go; then `ended` with
 * the last, or `undefined` once it was called off (Escape, the browser taking the pointer). A press that never moves far
 * enough is neither. Answers how to stop it.
 */
function follow(
	press: PointerEvent,
	tab: HTMLElement,
	moved: (to: Point) => void,
	ended: (to: Point | undefined) => void,
): () => void {
	const { pointerId } = press;
	// Or a widget's frame under the pointer would take its moves and its release.
	tab.setPointerCapture(pointerId);
	const over = new AbortController();
	let last: Point | undefined;
	const on = <K extends keyof WindowEventMap>(name: K, told: (event: WindowEventMap[K]) => void) =>
		window.addEventListener(name, told, { capture: true, signal: over.signal });
	const end = (to: Point | undefined) => {
		over.abort();
		if (last === undefined) return;
		noClick(tab);
		ended(to);
	};
	const pointOf = ({ clientX: x, clientY: y, shiftKey: shift }: PointerEvent): Point => ({ x, y, shift });
	on("pointermove", (event) => {
		if (event.pointerId !== pointerId) return;
		if (last === undefined && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < STARTS)
			return;
		last = pointOf(event);
		moved(last);
	});
	on("pointerup", (event) => {
		if (event.pointerId === pointerId) end(pointOf(event));
	});
	on("pointercancel", (event) => {
		if (event.pointerId === pointerId) end(undefined);
	});
	const key = (event: KeyboardEvent) => {
		if (last === undefined) return;
		if (event.key === "Escape") {
			// It calls off the drag, not what the chat is doing.
			event.preventDefault();
			event.stopPropagation();
			end(undefined);
		} else if (event.key === "Shift") {
			last = { ...last, shift: event.type === "keydown" };
			moved(last);
		}
	};
	on("keydown", key);
	on("keyup", key);
	return () => end(undefined);
}

/** Keeps the click that ends a drag on its own tab from showing it: until that one, or the next press. */
function noClick(tab: HTMLElement): void {
	const over = new AbortController();
	const once = { capture: true, signal: over.signal };
	tab.addEventListener(
		"click",
		(event) => {
			// A key's has none.
			if (event.detail === 0) return;
			event.preventDefault();
			event.stopPropagation();
			over.abort();
		},
		once,
	);
	tab.addEventListener("pointerdown", () => over.abort(), once);
}
