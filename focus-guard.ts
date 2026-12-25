// Whose the keyboard's focus is. A message field takes the focus by itself once its chat has loaded: with several
// loading, or one loading late, that would take the words someone types elsewhere, so it is given back. Everything else
// the focus goes to is the person's doing (a press, Tab, a screen reader's jump), and the tile there is the one in use.
import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { type FocusEvent, type RefObject, useEffect, useLayoutEffect, useRef } from "react";

/** The tile of the grid at `root` holding `element` (never a pane of a session's own grid inside it). */
function tileAt(root: HTMLElement | null, element: Element): PaneId | undefined {
	const grid = root?.querySelector("[data-pane-layout]");
	for (let body = element.closest<HTMLElement>("[data-pane-body]"); body; ) {
		if (body.closest("[data-pane-layout]") === grid) return body.dataset.pane as PaneId | undefined;
		body = body.parentElement?.closest<HTMLElement>("[data-pane-body]") ?? null;
	}
	return undefined;
}

/** What words can be typed in: the only elements worth refusing the focus. */
const FIELD = "textarea, input, [contenteditable=true], [role=textbox]";

/** How long after a press or Tab the next move of the focus is still its doing. */
const PRESS_MS = 600;
const TAB_MS = 100;

/** How long a field is still loading once it first took the focus: later it is the person, whatever moved it. */
const LOADING_MS = 3000;

export function useFocusOfThePerson(
	root: RefObject<HTMLDivElement | null>,
	used: PaneId | undefined,
	use: (pane: PaneId) => void,
) {
	const latest = useRef({ used, use });
	useLayoutEffect(() => {
		latest.current = { used, use };
	});
	/** The press or Tab whose move of the focus is still to come: good for one move, in its own tile. */
	const moved = useRef<{ readonly until: number; readonly pane: PaneId | undefined }>(undefined);
	/** When each field was first given the focus: as it loaded, since a message field takes it then, some twice. */
	const loaded = useRef(new WeakMap<Element, number>());
	const returning = useRef(false);
	useEffect(() => {
		// On the document: Tab may come from outside the tiles.
		const tab = (event: KeyboardEvent) => {
			if (event.key === "Tab") moved.current = { until: performance.now() + TAB_MS, pane: undefined };
		};
		// A press inside a widget's frame reaches this page only as the window losing the focus to it.
		const intoFrame = () => {
			const frame = document.activeElement;
			const pane = frame instanceof HTMLIFrameElement ? tileAt(root.current, frame) : undefined;
			if (pane !== undefined && pane !== latest.current.used) latest.current.use(pane);
		};
		document.addEventListener("keydown", tab, { capture: true });
		window.addEventListener("blur", intoFrame);
		return () => {
			document.removeEventListener("keydown", tab, { capture: true });
			window.removeEventListener("blur", intoFrame);
		};
	}, [root]);
	return {
		onPointerDownCapture: (event: { readonly target: EventTarget }) => {
			moved.current = { until: performance.now() + PRESS_MS, pane: tileAt(root.current, event.target as Element) };
		},
		onFocusCapture: (event: FocusEvent) => {
			if (returning.current) return;
			const target = event.target as HTMLElement;
			const pane = tileAt(root.current, target);
			const by = moved.current;
			moved.current = undefined;
			const field = target.matches(FIELD);
			const since = loaded.current.get(target) ?? performance.now();
			if (field) loaded.current.set(target, since);
			if (pane === undefined || pane === used) return;
			const person = by !== undefined && performance.now() < by.until && (by.pane === undefined || by.pane === pane);
			if (person || !field || performance.now() - since > LOADING_MS) return use(pane);
			const from = event.relatedTarget;
			const back = from instanceof HTMLElement && from.isConnected ? tileAt(root.current, from) : undefined;
			returning.current = true;
			// Back only to where the person was: another tile's field that took it by itself is no better.
			if (from instanceof HTMLElement && from.isConnected && (back === undefined || back === used))
				from.focus({ preventScroll: true });
			if (document.activeElement === target) target.blur();
			returning.current = false;
		},
	};
}
