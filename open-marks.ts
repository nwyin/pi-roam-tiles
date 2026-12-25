// Which chats, documents and widgets of the sidebar are open as tiles: a small mark before each, and the one in use as
// Pi Roam shows the page one is on. The rows are Pi Roam's (or another plugin's), so this is a style sheet over their
// marks, not a change to them; its words are read out with the row's name.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useMemo } from "react";
import { type Desk, type Tile, usedOf } from "./desk.ts";
import { messages } from "./messages.ts";

const rowOf = (tile: Tile): string | undefined =>
	tile.kind === "session"
		? `a[data-coding-row="${CSS.escape(tile.session)}"]`
		: tile.kind === "thing"
			? `a[data-coding-thing="${CSS.escape(tile.thing)}"]`
			: undefined;

const words = (text: string) => JSON.stringify(` (${text})`);

function rulesOf(desk: Desk, on: boolean, text: { readonly open: string; readonly used: string }): string {
	const used = usedOf(desk);
	const rules = Object.entries(desk.tiles).flatMap(([pane, tile]) => {
		const row = rowOf(tile);
		if (row === undefined) return [];
		const inUse = on && pane === used;
		return [
			// A chat leaves the room before its name empty (its fold shows there under the pointer); a thing has its icon
			// there, and room at its end.
			`${row}::before { content: "" / ${words(inUse ? text.used : text.open)}; position: absolute; ${tile.kind === "session" ? "margin-inline-start: -21px" : "inset-inline-end: 14px"}; box-sizing: border-box; inline-size: 11px; block-size: 9px; border: 1.5px solid currentColor; border-radius: 2px; background: linear-gradient(currentColor 0 0) center / 1.5px 100% no-repeat; opacity: ${inUse ? 0.9 : 0.55}; }`,
			`${row}:hover::before { opacity: 0; }`,
			...(inUse
				? [
						`${row} { color: var(--semantic-color-text-primary); font-weight: var(--semantic-font-weight-ui-selected); }`,
						`:has(> ${row}) { background: var(--semantic-color-background-fill-ghost-neutral-active); }`,
					]
				: []),
		];
	});
	return rules.join("\n");
}

export function OpenMarks({ desk, on, tiled }: { readonly desk: Desk; readonly on: boolean; readonly tiled: boolean }) {
	const { t } = useMessages(messages);
	const rules = tiled ? rulesOf(desk, on, { open: t("openMark"), used: t("usedMark") }) : "";
	const sheet = useMemo(() => new CSSStyleSheet(), []);
	useEffect(() => {
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
		return () => {
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((one) => one !== sheet);
		};
	}, [sheet]);
	useEffect(() => sheet.replaceSync(rules), [sheet, rules]);
	return null;
}
