// What the command menu lists for the tiles: everything that can be one, and the desks saved by name.
import {
	type MessageData,
	PI_WORKSPACE,
	type RolePlaceRow,
	RolePlaces,
	type SessionId,
	type ThingId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	AddIcon,
	ChatBubbleIcon,
	CheckIcon,
	DeleteIcon,
	useHeld,
	useKindIcon,
	useMessages,
	useMessageText,
	usePageSlot,
	useRegistry,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { CommandGroup, CommandItem, useCommandMenuQuery } from "@earendil-works/pi-roam/v1/web/commands";
import { ThingPages } from "@earendil-works/pi-roam/v1/web/kit";
import { panesOf } from "@earendil-works/pi-roam/v1/web/layout";
import { SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { useMemo } from "react";
import { type Desk, paneOf, saveable, type Tile, withSaved } from "./desk.ts";
import { AreaSlot, DeskSlot } from "./desk-slot.ts";
import { SavedIcon, TilesIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { TilesKind } from "./own.ts";
import { useSaved } from "./saved.ts";

const SESSIONS = {
	under: PI_WORKSPACE,
	kind: SessionWorkspace.name,
	containers: false,
	makes: "",
	activity: true,
} as const;
const LIST = ["list"] as const;
const INFO = ["info"] as const;
const MOST_CHATS = 30;

/** `rows` a typed query finds, the best first; all of them, as they are, while none is typed. */
function found<R>(rows: readonly R[], query: string, name: (row: R) => string): readonly R[] {
	if (query.trim() === "") return rows;
	return rows
		.map((row) => ({ row, score: rankLabel(query, name(row)) }))
		.filter(({ score }) => score > 0)
		.sort((a, b) => b.score - a.score)
		.map(({ row }) => row);
}

const touchedAt = (row: RolePlaceRow) => row.activity?.touchedAt ?? 0;

export function AddPage({
	place,
	session,
	self,
	open,
	newChat,
}: {
	/** The project of the tile in use: its documents and widgets are offered. */
	readonly place: WorkspaceId;
	/** The chat of the tile in use: its side views are offered. */
	readonly session: SessionId | undefined;
	readonly self: ThingId;
	readonly open: (tile: Tile) => void;
	readonly newChat: () => void;
}) {
	const { t } = useMessages(messages);
	const query = useCommandMenuQuery();
	const [{ tiles }] = usePageSlot(DeskSlot);
	const shown = (tile: Tile) => tiles[paneOf(tile)] !== undefined;
	const places = useHeld(RolePlaces, SESSIONS, LIST);
	const rows = places.kind === "ready" ? places.held.data.list.rows : undefined;
	const chats = useMemo(() => [...(rows ?? [])].sort((a, b) => touchedAt(b) - touchedAt(a)), [rows]);
	const top = useWorkspace(PI_WORKSPACE, INFO);
	const atTop = top.kind === "ready" ? top.held.data.info.workspace : undefined;
	const matching = found(chats, query, (row) => row.name).slice(0, MOST_CHATS);
	return (
		<>
			{found([t("newChat")], query, (name) => name).map((name) => (
				<CommandGroup key={name} title={messages.message("title")}>
					<CommandItem icon={AddIcon} onPick={newChat} title={name} />
				</CommandGroup>
			))}
			{matching.length === 0 ? null : (
				<CommandGroup title={messages.message("chats")}>
					{matching.map((row) => {
						const tile = { kind: "session", session: row.workspace as unknown as SessionId } as const;
						return (
							<CommandItem
								hint={shown(tile) ? t("open") : row.path.at(-2)?.name}
								icon={shown(tile) ? CheckIcon : ChatBubbleIcon}
								key={row.workspace}
								onPick={() => open(tile)}
								title={row.name}
							/>
						);
					})}
				</CommandGroup>
			)}
			{session === undefined ? null : <SideViews open={open} query={query} session={session} />}
			<Things open={open} place={place} query={query} self={self} title={messages.message("things")} />
			{atTop === undefined || place === atTop || place === PI_WORKSPACE ? null : (
				<Things open={open} place={atTop} query={query} self={self} title={messages.message("topThings")} />
			)}
		</>
	);
}

function SideViews({
	session,
	query,
	open,
}: {
	readonly session: SessionId;
	readonly query: string;
	readonly open: (tile: Tile) => void;
}) {
	const text = useMessageText();
	const parts = useRegistry(SessionParts);
	const held = useWorkspace(session, INFO);
	if (parts === undefined || held.kind !== "ready") return null;
	const all = parts.flatMap((part) => (part.slot === "side" && part.opens === "menu" ? [part] : []));
	const offered = found(all, query, (part) => text(part.title));
	if (offered.length === 0) return null;
	return (
		<CommandGroup title={messages.message("fromChat", held.held.data.info.name)}>
			{offered.map((part) => (
				<CommandItem
					icon={part.icon}
					key={part.part}
					onPick={() => open({ kind: "part", session, part: part.part, piece: [] })}
					title={text(part.title)}
				/>
			))}
		</CommandGroup>
	);
}

function Things({
	place,
	query,
	self,
	open,
	title,
}: {
	readonly place: WorkspaceId;
	readonly query: string;
	readonly self: ThingId;
	readonly title: MessageData;
	readonly open: (tile: Tile) => void;
}) {
	const listed = useThings(place);
	const at = useWorkspace(place, INFO);
	const pages = useRegistry(ThingPages);
	const kindIcon = useKindIcon();
	if (listed.kind !== "ready" || at.kind !== "ready" || pages === undefined) return null;
	const { workspace } = at.held.data.info;
	const all = listed.rows.filter(
		({ kind, thing, hidden, letIn }) =>
			thing !== self &&
			kind !== TilesKind.name &&
			letIn &&
			!hidden &&
			(pages.get(kind)?.value.views.length ?? 0) > 0,
	);
	const shown = found(all, query, (row) => row.name);
	if (shown.length === 0) return null;
	return (
		<CommandGroup title={title}>
			{shown.map(({ thing, kind, name }) => (
				<CommandItem
					icon={kindIcon(kind)}
					key={thing}
					onPick={() => open({ kind: "thing", workspace, thing, piece: [] })}
					title={name}
				/>
			))}
		</CommandGroup>
	);
}

/** Shows what was saved (first: Enter on a known name opens it), saves what is open under the name typed, forgets. */
export function SavedPage({ show }: { readonly show: (desk: Desk) => void }) {
	const { t } = useMessages(messages);
	const query = useCommandMenuQuery();
	const name = query.trim();
	const [desk] = usePageSlot(DeskSlot);
	const [area] = usePageSlot(AreaSlot);
	const [saved, setSaved] = useSaved();
	const now = saveable(desk, area);
	const matching = found(saved, query, (each) => each.name);
	const count = (one: typeof desk) => t("tiles", one.tree === null ? 0 : panesOf(one.tree).length);
	return (
		<>
			{matching.length === 0 ? null : (
				<CommandGroup title={messages.message("restore")}>
					{matching.map((each) => (
						<CommandItem
							hint={count(each.desk)}
							icon={TilesIcon}
							key={each.name}
							onPick={() => show(each.desk)}
							title={each.name}
						/>
					))}
				</CommandGroup>
			)}
			{now === null ? null : (
				<CommandGroup title={messages.message("open")}>
					<CommandItem
						disabled={name === ""}
						hint={count(now)}
						icon={SavedIcon}
						onPick={() => setSaved((all) => withSaved(all, name, now))}
						title={
							name === ""
								? t("saveHint")
								: t(saved.some((each) => each.name === name) ? "replace" : "saveAs", name)
						}
					/>
				</CommandGroup>
			)}
			{matching.length === 0 ? null : (
				<CommandGroup title={messages.message("forget")}>
					{matching.map((each) => (
						<CommandItem
							icon={DeleteIcon}
							key={each.name}
							onPick={() => setSaved((all) => all.filter((one) => one.name !== each.name))}
							title={each.name}
						/>
					))}
				</CommandGroup>
			)}
		</>
	);
}
