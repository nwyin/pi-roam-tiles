// The person's tiles on this device, and the names they saved some under.
import { plugin } from "@earendil-works/pi-roam/v1/web";
import { type Desk, EMPTY, parseDesk, parseSaved, type SavedDesk } from "./desk.ts";
import type { Area } from "./layouts.ts";

const web = plugin("nwyin.tiles");

export const DeskSlot = web.pageSlot<Desk>("desk", { initial: EMPTY, stored: { version: 1, parse: parseDesk } });

export const SavedSlot = web.pageSlot<readonly SavedDesk[]>("saved", {
	initial: [],
	stored: { version: 1, parse: parseSaved, evict: "last" },
});

/** Whether the browser refused to store the last save (its storage is full or off): it is gone with the page then. */
export const SavedRefusedSlot = web.pageSlot<boolean>("saved-refused", { initial: false });

/** Whether the tiles are this tab's chat area: a chat gone to from anywhere shows among them (`chat-area.tsx`). */
export const LiveSlot = web.pageSlot<boolean>("live", { initial: false });

/** The room the tiles last had: a chat sent there from elsewhere is laid out for it. */
export const AreaSlot = web.pageSlot<Area>("area", { initial: { width: 1600, height: 900 } });
