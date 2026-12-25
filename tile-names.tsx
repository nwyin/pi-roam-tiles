// A tile's tab: its name, followed as it changes, and its icon, which for a chat says what goes on there.
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ChatBubbleIcon,
	DraftIcon,
	useKindIcon,
	useLocate,
	useMessages,
	useMessageText,
	useRegistry,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { PaneId } from "@earendil-works/pi-roam/v1/web/layout";
import { SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { SessionParts, WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { type ComponentType, useCallback, useEffect, useState } from "react";
import { useIsAsking } from "./asking.tsx";
import { Boundary } from "./boundary.tsx";
import type { Tile } from "./desk.ts";
import { messages } from "./messages.ts";
import styles from "./tiles.module.css";

type Report = (pane: PaneId, name: string | undefined) => void;

/** The names the open tiles reported, and where they report them. */
export function useNamesOfTiles(): readonly [ReadonlyMap<PaneId, string>, Report] {
	const [names, setNames] = useState<ReadonlyMap<PaneId, string>>(new Map());
	const report = useCallback<Report>(
		(pane, name) =>
			setNames((known) => {
				if (known.get(pane) === name) return known;
				const next = new Map(known);
				if (name === undefined) next.delete(pane);
				else next.set(pane, name);
				return next;
			}),
		[],
	);
	return [names, report];
}

export function TileName({
	pane,
	tile,
	report,
}: {
	readonly pane: PaneId;
	readonly tile: Tile;
	readonly report: Report;
}) {
	useEffect(
		() => () => {
			report(pane, undefined);
			icons.delete(pane);
		},
		[pane, report],
	);
	switch (tile.kind) {
		case "session":
			return <SessionName onName={(name) => report(pane, name)} session={tile.session} />;
		case "part":
			return <PartName onName={(name) => report(pane, name)} tile={tile} />;
		case "thing":
			return <ThingName onName={(name) => report(pane, name)} tile={tile} />;
		case "new":
			return null;
	}
}

/** The name of a tile whose own can't be told. */
export function NoName({ pane, report }: { readonly pane: PaneId; readonly report: Report }) {
	const { t } = useMessages(messages);
	const name = t("gone");
	useEffect(() => report(pane, name), [pane, report, name]);
	return null;
}

const INFO = ["info"] as const;

function useSessionName(session: SessionId): string | undefined {
	const { t } = useMessages(messages);
	const held = useWorkspace(session, INFO);
	return held.kind === "ready" ? held.held.data.info.name : held.kind === "loading" ? undefined : t("gone");
}

function SessionName({
	session,
	onName,
}: {
	readonly session: SessionId;
	readonly onName: (name: string | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const name = useSessionName(session);
	const attention = useAttention(session);
	// In words too: a screen reader isn't told of a tab's icon, and a dot's colour alone says little.
	const told = attention === "needs-you" ? "nameNeedsYou" : attention === "failed" ? "nameFailed" : undefined;
	const full = name === undefined || told === undefined ? name : t(told, name);
	useEffect(() => onName(full));
	return null;
}

function PartName({
	tile,
	onName,
}: {
	readonly tile: Extract<Tile, { kind: "part" }>;
	readonly onName: (name: string | undefined) => void;
}) {
	const text = useMessageText();
	const session = useSessionName(tile.session);
	const entry = useRegistry(SessionParts)?.find((each) => each.slot === "side" && each.part === tile.part);
	const own = entry?.slot === "side" ? (entry.tabTitle(tile.piece) ?? text(entry.title)) : undefined;
	useEffect(() => onName([own, session].filter((each) => each !== undefined).join(" · ") || undefined));
	return null;
}

function ThingName({
	tile,
	onName,
}: {
	readonly tile: Extract<Tile, { kind: "thing" }>;
	readonly onName: (name: string | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const at = useLocate({ kind: "thing", workspace: tile.workspace, thing: tile.thing });
	const name =
		at.kind === "loading"
			? undefined
			: at.kind !== "ready"
				? t("gone")
				: at.placement === "workspace"
					? at.path.at(-1)?.name
					: at.row.name;
	useEffect(() => onName(name));
	return null;
}

/** One component per tile for as long as the page lives: a tab whose icon changed its component would mount it anew. */
const icons = new Map<PaneId, ComponentType>();

export function iconOf(pane: PaneId, tile: Tile): ComponentType {
	if (tile.kind === "new") return ChatBubbleIcon;
	const known = icons.get(pane);
	if (known !== undefined) return known;
	const made =
		tile.kind === "session"
			? () => <SessionIcon session={tile.session} />
			: tile.kind === "part"
				? () => <PartIcon part={tile.part} />
				: () => <ThingIcon tile={tile} />;
	const safe = () => (
		<Boundary failed={() => <DraftIcon />} waiting={null} what="a tile's icon">
			{made()}
		</Boundary>
	);
	icons.set(pane, safe);
	return safe;
}

const ACTIVITY = ["activity"] as const;

function useAttention(session: SessionId) {
	const asking = useIsAsking(session);
	const held = useWorkspace(session as unknown as WorkspaceId, ACTIVITY);
	if (asking) return "needs-you";
	return held.kind === "ready" ? held.held.data.activity.attention : "none";
}

function SessionIcon({ session }: { readonly session: SessionId }) {
	const { t } = useMessages(messages);
	const attention = useAttention(session);
	switch (attention) {
		case "needs-you":
			return <span className={styles.needsYou} data-tile-needs-you="" title={t("needsYou")} />;
		case "working":
			return <WorkingMark working />;
		case "failed":
			return <SessionMark status="failed" />;
		default:
			return <ChatBubbleIcon />;
	}
}

function PartIcon({ part }: { readonly part: string }) {
	const entry = useRegistry(SessionParts)?.find((each) => each.slot === "side" && each.part === part);
	return entry?.slot === "side" ? <entry.icon /> : <DraftIcon />;
}

function ThingIcon({ tile }: { readonly tile: Extract<Tile, { kind: "thing" }> }) {
	const at = useLocate({ kind: "thing", workspace: tile.workspace, thing: tile.thing });
	const kindIcon = useKindIcon();
	const Icon =
		at.kind === "ready" && at.placement !== "workspace" && "kind" in at.row
			? kindIcon(at.row.kind as never)
			: undefined;
	return Icon === undefined ? <DraftIcon /> : <Icon />;
}
