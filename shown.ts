// What the coding app's main area shows, as a tile: a chat, a document's or a widget's page, the start screen; and the
// way to a tile's own page. One tile alone is Pi Roam's own page for it, so the tiles begin and end there.
import { PI_WORKSPACE, type SessionId, type ThingId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type Links, type Target, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import type { Tile } from "./desk.ts";
import { TilesKind } from "./own.ts";

const INFO = ["info"] as const;
/** The coding app's own segments in an address: the start screen for a place, and what is no chat. */
const START = "~new";
const NO_CHAT = ["~settings", "~inbox"];

/** Pi's welcome page is no app's: a way from there names the one it leads to. */
export const IN_CODING = { kind: "app", app: CodingApp } as const;

/** The page of the tiles, and Pi's own id. */
export function useTilesTarget(): Extract<Target, { kind: "thing" }> | undefined {
	const listed = useThings(PI_WORKSPACE, { kind: TilesKind });
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const row = listed.kind === "ready" ? listed.rows[0] : undefined;
	if (row === undefined || pi.kind !== "ready") return undefined;
	return { kind: "thing", workspace: pi.held.data.info.workspace, thing: row.thing };
}

export type Shown = {
	/** Whether it is the tiles' page. */
	readonly tiles: boolean;
	/** What it shows, as a tile; none for the tiles, a project, settings, the Inbox. */
	readonly tile: Tile | undefined;
	/** A chat at its plain address: one that names a message or a side view asks for more than a tile can show. */
	readonly plain: boolean;
};

export function useShown(self: ThingId | undefined, pi: WorkspaceId | undefined): Shown {
	const route = useRoute();
	const target = route.kind === "target" ? route.target : undefined;
	const place = target?.kind === "workspace" ? target.workspace : undefined;
	const held = useWorkspace(place, INFO);
	const isSession = held.kind === "ready" && held.held.data.info.kind === SessionWorkspace.name;
	if (route.kind !== "target" && route.kind !== "home") return { tiles: false, tile: undefined, plain: false };
	const [first, second] = route.piece;
	const nothing = { tiles: false, tile: undefined, plain: false };
	if (route.kind === "target" && route.face.kind === "settings") return nothing;
	if (first === START || (route.kind === "home" && first === undefined)) {
		const at = first === START ? (second as WorkspaceId | undefined) : pi;
		return at === undefined ? nothing : { ...nothing, tile: { kind: "new", place: at } };
	}
	if (target === undefined || NO_CHAT.includes(first ?? "")) return nothing;
	if (target.kind === "thing") {
		if (target.thing === self) return { ...nothing, tiles: true };
		return { ...nothing, tile: { kind: "thing", workspace: target.workspace, thing: target.thing, piece: [] } };
	}
	if (place === undefined || !isSession) return nothing;
	const session = place as unknown as SessionId;
	return { tiles: false, tile: { kind: "session", session }, plain: route.piece.length === 0 };
}

/** Where `tile` goes on a page of its own: a side view to its chat, an unsent chat to the start screen, as New there. */
export function pageOf(tile: Tile | undefined, pi: WorkspaceId): Parameters<Links["open"]> {
	switch (tile?.kind) {
		case "session":
		case "part":
			return [{ kind: "workspace", workspace: tile.session as unknown as WorkspaceId }];
		case "thing":
			return [{ kind: "thing", workspace: tile.workspace, thing: tile.thing }];
		default: {
			const place = tile === undefined || tile.place === PI_WORKSPACE ? pi : tile.place;
			return [
				{ kind: "workspace", workspace: place },
				{ ...IN_CODING, piece: [START, place] },
			];
		}
	}
}
