// The tiles' own page in the sidebar: one per Pi, holding nothing. What a person has open is theirs, on their device
// (`desk-slot.ts`).
import { bool, obj, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { tilesPlugin } from "./plugin.ts";

export const TilesView = tilesPlugin.view("tiles");

export const TilesKind = tilesPlugin.thing("tiles", {
	version: 1,
	state: { ready: bool() },
	methods: {},
	ticks: { read: { label: messages.message("tickRead"), gives: ["ready"], atLeast: viewer } },
	input: obj({}),
	seed: { name: "Tiles", input: {} },
});
