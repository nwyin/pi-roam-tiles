// What a tile shows: a whole session as the coding app draws it, a thing's own view, one of a session's side views, or
// the composer of a chat not started yet.
import { EmptyState } from "@earendil-works/elanor-react";
import type { SessionId, ThingId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	HostedView,
	NotAvailable,
	type OnPiece,
	type SidePartToken,
	useMessages,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { SessionFrame, StartComposer } from "@earendil-works/pi-roam/v1/web/coding";
import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import {
	OpenConversationProvider,
	SessionParts,
	type SessionSide,
	SessionSideProvider,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { memo, useCallback, useId, useMemo } from "react";
import type { Tile } from "./desk.ts";
import { messages } from "./messages.ts";
import styles from "./tiles.module.css";

export type TileActions = {
	/** The tile moved inside itself. */
	readonly piece: (pane: PaneId, piece: readonly string[]) => void;
	/** Opens `tile`, or goes to it, at its own piece. */
	readonly open: (tile: Tile) => void;
	/** The chat a new tile started takes its place. */
	readonly started: (pane: PaneId, session: SessionId) => void;
};

export const TileContent = memo(function TileContent({
	pane,
	tile,
	act,
}: {
	readonly pane: PaneId;
	readonly tile: Tile;
	readonly act: TileActions;
}) {
	const onPiece = useCallback<OnPiece>((piece) => act.piece(pane, piece), [act, pane]);
	switch (tile.kind) {
		case "session":
			return (
				<div className={styles.session} data-tile={tile.session}>
					<SessionFrame session={tile.session} />
				</div>
			);
		case "thing":
			return (
				<div className={styles.view} data-tile={tile.thing}>
					<HostedView
						onPiece={onPiece}
						piece={tile.piece}
						target={{ kind: "thing", workspace: tile.workspace, thing: tile.thing }}
					/>
				</div>
			);
		case "part":
			return (
				<div className={styles.view} data-tile={pane}>
					<Part act={act} onPiece={onPiece} part={tile.part} piece={tile.piece} session={tile.session} />
				</div>
			);
		case "new":
			return (
				<div className={styles.start} data-tile="new">
					<StartComposer onStarted={(session) => act.started(pane, session)} place={tile.place} />
				</div>
			);
	}
});

function Part({
	session,
	part,
	piece,
	onPiece,
	act,
}: {
	readonly session: SessionId;
	readonly part: string;
	readonly piece: readonly string[];
	readonly onPiece: OnPiece;
	readonly act: TileActions;
}) {
	const { t } = useMessages(messages);
	const parts = useRegistry(SessionParts);
	const main = useMainConversation(session);
	const area = useId();
	// What a side view opens beside itself in a session's area (a file of the Files pane) is a tile here.
	const side = useMemo<SessionSide>(
		() => ({
			area,
			open: (target: SidePartToken<unknown> | ThingId, value?: unknown) => {
				if (typeof target === "string")
					return act.open({ kind: "thing", workspace: session as never, thing: target, piece: [] });
				const entry = parts?.find((each) => each.slot === "side" && each.part === target.part);
				if (entry?.slot === "side")
					act.open({
						kind: "part",
						session,
						part: target.part,
						piece: value === undefined ? [] : entry.pieceOf(value),
					});
			},
		}),
		[area, act, parts, session],
	);
	const openChat = useCallback(() => act.open({ kind: "session", session }), [act, session]);
	const entry = parts?.find((each) => each.slot === "side" && each.part === part);
	if (parts === undefined || main.kind === "loading") return null;
	if (main.kind === "failed") return <ErrorLine text={main.error} />;
	if (main.kind === "unavailable") return <NotAvailable />;
	if (entry?.slot !== "side")
		return (
			<EmptyState.Root>
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Description>{t("partGone")}</EmptyState.Description>
					</EmptyState.Copy>
				</EmptyState.Body>
			</EmptyState.Root>
		);
	return (
		<OpenConversationProvider value={openChat}>
			<SessionSideProvider value={side}>
				<entry.component conversation={main.main} onPiece={onPiece} piece={piece} session={session} />
			</SessionSideProvider>
		</OpenConversationProvider>
	);
}
