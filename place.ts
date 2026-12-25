// Where a new chat beside a tile starts: in its project.
import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { useLocate, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { Tile } from "./desk.ts";

const INFO = ["info"] as const;

export function usePlaceOf(tile: Tile | undefined): WorkspaceId {
	const at =
		tile === undefined
			? undefined
			: tile.kind === "new"
				? tile.place
				: tile.kind === "thing"
					? tile.workspace
					: (tile.session as unknown as WorkspaceId);
	const located = useLocate(at === undefined ? undefined : { kind: "workspace", workspace: at });
	// By its own id: Pi Roam keeps an unsent message under it, and the start screen looks there.
	const pi = useWorkspace(PI_WORKSPACE, INFO);
	const top = pi.kind === "ready" ? pi.held.data.info.workspace : PI_WORKSPACE;
	// As it says, so that another new chat there finds this one.
	if (tile?.kind === "new") return tile.place;
	if (located.kind !== "ready") return top;
	return located.path.findLast(({ kind, present }) => present && kind !== SessionWorkspace.name)?.workspace ?? top;
}
