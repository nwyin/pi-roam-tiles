// A chat, a document or a widget dragged from the sidebar to the band around the chat that shows alone: it opens on that
// side (`zones.ts`). In the middle it stays Pi Roam's own, a mention.
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { createPortal } from "@earendil-works/pi-roam/v1/web";
import type { PaneEdge } from "@earendil-works/pi-roam/v1/web/layout";
import { carriesMentions } from "@earendil-works/pi-roam/v1/web/mentions";
import { useEffect, useEffectEvent, useState } from "react";
import { paneOf, type Tile, type Where } from "./desk.ts";
import { endMention, HALVES, tileOf } from "./drop.tsx";
import styles from "./tiles.module.css";
import { edgeUnder } from "./zones.ts";

export function DropBeside({
	session,
	open,
}: {
	readonly session: SessionId;
	readonly open: (tile: Tile, where: Where) => void;
}) {
	const [edge, setEdge] = useState<PaneEdge>();
	const frame = () => document.querySelector(`[data-coding-session="${CSS.escape(session)}"]`);
	const over = (event: DragEvent): PaneEdge | undefined => {
		const target = event.target as Element;
		if (event.dataTransfer === null || !carriesMentions(event.dataTransfer)) return undefined;
		const at = frame();
		if (at === null || !at.contains(target)) return undefined;
		return edgeUnder(at, target, event.clientX, event.clientY);
	};
	const dragged = useEffectEvent((event: DragEvent) => {
		const near = over(event);
		setEdge(near);
		if (near === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		if (edge === undefined) endMention(event.target as Element);
		event.dataTransfer!.dropEffect = "copy";
	});
	const dropped = useEffectEvent((event: DragEvent) => {
		const near = over(event);
		setEdge(undefined);
		const tile = near && tileOf(event.dataTransfer!);
		if (near === undefined || tile === undefined) return;
		event.preventDefault();
		event.stopPropagation();
		open(tile, { at: near, beside: paneOf({ kind: "session", session }) });
	});
	useEffect(() => {
		const over = (event: DragEvent) => dragged(event);
		const drop = (event: DragEvent) => dropped(event);
		const end = () => setEdge(undefined);
		document.addEventListener("dragover", over, { capture: true });
		document.addEventListener("drop", drop, { capture: true });
		document.addEventListener("dragend", end, { capture: true });
		return () => {
			document.removeEventListener("dragover", over, { capture: true });
			document.removeEventListener("drop", drop, { capture: true });
			document.removeEventListener("dragend", end, { capture: true });
		};
	}, []);
	const at = edge === undefined ? undefined : frame()?.getBoundingClientRect();
	if (edge === undefined || at === undefined) return null;
	const half = HALVES[edge];
	const box = {
		left: at.x + at.width * half.left,
		top: at.y + at.height * half.top,
		width: at.width * half.width,
		height: at.height * half.height,
	};
	return createPortal(
		<div className={`${styles.drop} ${styles.dropBeside}`} data-tiles-drop={edge} style={box} />,
		document.body,
	);
}
