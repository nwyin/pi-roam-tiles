// Closes a tile once what it shows is gone for this person: archived, deleted, no longer shared, or in a project that
// is. The server says so in one answer for all of these, live and from its own records; while it restarts or can't be
// reached, a tile is only loading.
import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useLocate, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { useEffect, useEffectEvent } from "react";
import type { Tile } from "./desk.ts";

const NOTHING = [] as const;
const INFO = ["info"] as const;
/** Signing out takes everything away, one after another: long enough for the Pi itself to go too. */
const SETTLED_MS = 150;

type Props<T extends Tile> = {
	readonly pane: PaneId;
	readonly tile: T;
	readonly close: (panes: readonly PaneId[]) => void;
	/** Shows the thing of a tile from another workspace. */
	readonly seeFrom: (pane: PaneId, workspace: WorkspaceId) => void;
};

export function CloseGone({ tile, ...rest }: Props<Tile>) {
	return tile.kind === "thing" ? <ThingGone {...rest} tile={tile} /> : <PlaceGone {...rest} tile={tile} />;
}

/** A session's chat or side view; or a chat not started yet, whose words Pi Roam keeps for its project. */
function PlaceGone({ pane, tile, close }: Props<Exclude<Tile, { kind: "thing" }>>) {
	const place = tile.kind === "new" ? tile.place : (tile.session as unknown as WorkspaceId);
	const gone = useWorkspace(place, NOTHING).kind === "unavailable";
	useOnceGone(gone, () => close([pane]));
	return null;
}

function ThingGone({ pane, tile, close, seeFrom }: Props<Extract<Tile, { kind: "thing" }>>) {
	const { thing, workspace } = tile;
	const gone = useLocate({ kind: "thing", workspace, thing }).kind === "unavailable";
	// One that lives at the top of the Pi is still there when the project it was seen from is gone.
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const top = gone && pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
	const atTop = useLocate(top === undefined ? undefined : { kind: "thing", workspace: top, thing }).kind;
	useOnceGone(gone && atTop !== "loading", () => {
		if (atTop === "ready" && top !== undefined) seeFrom(pane, top);
		else if (atTop === "unavailable") close([pane]);
	});
	return null;
}

/** Runs `then` when `gone` holds for a moment while the Pi itself can still be seen. */
function useOnceGone(gone: boolean, then: () => void): void {
	const signedIn = useWorkspace(PI_WORKSPACE, NOTHING).kind === "ready";
	const settled = gone && signedIn;
	const act = useEffectEvent(then);
	useEffect(() => {
		if (!settled) return;
		const timer = setTimeout(act, SETTLED_MS);
		return () => clearTimeout(timer);
	}, [settled]);
}
