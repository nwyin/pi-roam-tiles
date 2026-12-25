// Closes the tiles of a session once it is archived, here or anywhere else. The session's own hold only says that it
// can't be reached, as for one deleted or no longer shared; the list of the archived ones says which it is.
import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useArchived } from "@earendil-works/pi-roam/v1/web";
import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { useEffect } from "react";
import { type Desk, panesIn } from "./desk.ts";

/** One list for the page, whichever way it was come to. */
const SCREEN = { screen: "nwyin.tiles" };

export function CloseArchived({
	tiles,
	close,
}: {
	readonly tiles: Desk["tiles"];
	readonly close: (panes: readonly PaneId[]) => void;
}) {
	// The newest archived first, a page of them: what was archived long ago stays as "Not available".
	const archived = useArchived(PI_WORKSPACE, SCREEN);
	const rows = archived.kind === "ready" ? archived.rows : undefined;
	useEffect(() => {
		if (rows === undefined) return;
		const panes = panesIn(tiles, new Set<WorkspaceId>(rows.map(({ workspace }) => workspace)));
		if (panes.length > 0) close(panes);
	}, [rows, tiles, close]);
	return null;
}
