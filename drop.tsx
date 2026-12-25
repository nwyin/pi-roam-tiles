// A chat, a document or a widget dragged from the sidebar onto the tiles: in the band around a tile it opens on that side
// (`zones.ts`). In a chat it stays Pi Roam's own, a mention; in the middle of anything else it takes that tile's place.
import type { SessionId, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionMention } from "@earendil-works/pi-roam/v1/sessions";
import type { PaneGroupId, PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { carriesMentions, droppedMentions } from "@earendil-works/pi-roam/v1/web/mentions";
import { type ComponentProps, type DragEvent, type RefObject, useState } from "react";
import type { Tile, Where } from "./desk.ts";
import styles from "./tiles.module.css";
import { edgeUnder } from "./zones.ts";

type At = { readonly where: Where; readonly box: Readonly<Record<"left" | "top" | "width" | "height", number>> };

export function DropOnTiles({
	root,
	open,
	children,
	...props
}: ComponentProps<"div"> & {
	readonly root: RefObject<HTMLDivElement | null>;
	readonly open: (tile: Tile, where: Where) => void;
}) {
	const [at, setAt] = useState<At>();
	const over = (event: DragEvent): At | undefined => {
		const target = event.target as Element;
		if (!carriesMentions(event.dataTransfer)) return undefined;
		return placeAt(root.current!, target, event.clientX, event.clientY);
	};
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: it only takes what is dropped on the tiles inside.
		<div
			{...props}
			onDragLeave={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setAt(undefined);
			}}
			onDragOverCapture={(event) => {
				const next = over(event);
				// First: this leaves the tiles as well.
				if (next !== undefined && at === undefined) endMention(event.target as Element);
				setAt((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
				if (next === undefined) return;
				event.preventDefault();
				event.stopPropagation();
				event.dataTransfer.dropEffect = "copy";
			}}
			onDropCapture={(event) => {
				const place = over(event);
				setAt(undefined);
				const tile = place && tileOf(event.dataTransfer);
				if (place === undefined || tile === undefined) return;
				event.preventDefault();
				event.stopPropagation();
				open(tile, place.where);
			}}
			ref={root}
		>
			{children}
			{at === undefined ? null : <div className={styles.drop} data-tiles-drop={at.where.at} style={at.box} />}
		</div>
	);
}

/** Tells the chat under a drag that it left: come from its middle to the band around, its "mention" sign would stay. */
export function endMention(target: Element): void {
	target.closest("[data-attach-drop]")?.dispatchEvent(new DragEvent("dragleave", { bubbles: true }));
}

function placeAt(root: HTMLElement, target: Element, x: number, y: number): At | undefined {
	const all = root.getBoundingClientRect();
	const boxOf = (rect: Omit<DOMRect, "toJSON">, part = { left: 0, top: 0, width: 1, height: 1 }) => ({
		left: rect.x - all.x + rect.width * part.left,
		top: rect.y - all.y + rect.height * part.top,
		width: rect.width * part.width,
		height: rect.height * part.height,
	});
	const grid = root.querySelector("[data-pane-layout]");
	if (grid === null) return { where: { at: "layout" }, box: boxOf(all) };
	let group = target.closest<HTMLElement>("[data-pane-group]");
	while (group !== null && group.closest("[data-pane-layout]") !== grid)
		group = group.parentElement?.closest<HTMLElement>("[data-pane-group]") ?? null;
	const body = [...(group?.querySelectorAll<HTMLElement>("[data-pane-body]") ?? [])].find(
		(each) => each.closest("[data-pane-layout]") === grid,
	);
	if (group === null || body?.dataset.pane === undefined) return undefined;
	const rect = group.getBoundingClientRect();
	const edge = edgeUnder(group, target, x, y);
	if (edge === undefined) {
		// A chat is never pushed out by a drop, wherever in it: a click does that.
		if (body.querySelector("[data-attach-drop], [data-coding-session]") !== null) return undefined;
		return { where: { at: "place", pane: body.dataset.pane as PaneId }, box: boxOf(rect) };
	}
	return {
		where: { at: edge, group: group.dataset.paneGroup as PaneGroupId },
		box: boxOf(rect, HALVES[edge]),
	};
}

export const HALVES = {
	left: { left: 0, top: 0, width: 0.5, height: 1 },
	right: { left: 0.5, top: 0, width: 0.5, height: 1 },
	top: { left: 0, top: 0, width: 1, height: 0.5 },
	bottom: { left: 0, top: 0.5, width: 1, height: 0.5 },
} as const;

/** What a drag from the sidebar names: a session, or a thing seen from a workspace; nothing else is a tile. */
export function tileOf(data: DataTransfer): Tile | undefined {
	const mention = droppedMentions(data)?.mentions[0];
	if (mention === undefined) return undefined;
	const { session, thing, workspace } = mention.subject as Record<string, unknown>;
	if (mention.type === SessionMention.name && typeof session === "string")
		return { kind: "session", session: session as SessionId };
	if (typeof thing === "string" && typeof workspace === "string")
		return { kind: "thing", workspace: workspace as WorkspaceId, thing: thing as ThingId, piece: [] };
	return undefined;
}
