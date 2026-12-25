// The commands, behind the same first key as Pi Roam's own for panes (`mod+;`, then arrows to move between tiles, `w`
// to close one).

import { AddIcon, ChatBubbleIcon, type Command, OpenInFullIcon } from "@earendil-works/pi-roam/v1/web";
import type { PaneDirection } from "@earendil-works/pi-roam/v1/web/layout";
import { TilesIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { tilesPlugin } from "./plugin.ts";

type Text = Parameters<typeof messages.message>[0];

const tileCommand = (short: string, title: Text, key: string, icon?: Command["icon"]): Command => ({
	id: tilesPlugin.id(short),
	title: messages.message(title as "title"),
	keys: [`mod+; ${key}`],
	...(icon === undefined ? {} : { icon }),
});

export const OpenTiles = tileCommand("open", "openTiles", "t", TilesIcon);
export const AddTile = tileCommand("add", "add", "a", AddIcon);
export const NewChatTile = tileCommand("new-chat", "newChat", "enter", ChatBubbleIcon);
export const SavedTiles = tileCommand("saved", "saved", "s");
export const FullTile = tileCommand("full", "full", "f", OpenInFullIcon);
export const NextLayout = tileCommand("next-layout", "nextLayout", "space");
export const FlipLayout = tileCommand("flip", "flip", "/");
export const ToFront = tileCommand("to-front", "toFront", "m");
export const Swap: Readonly<Record<PaneDirection, Command>> = {
	left: tileCommand("swap-left", "swapLeft", "alt+left"),
	right: tileCommand("swap-right", "swapRight", "alt+right"),
	up: tileCommand("swap-up", "swapUp", "alt+up"),
	down: tileCommand("swap-down", "swapDown", "alt+down"),
};

export const COMMANDS = [
	OpenTiles,
	AddTile,
	NewChatTile,
	SavedTiles,
	FullTile,
	NextLayout,
	FlipLayout,
	ToFront,
	...Object.values(Swap),
];
