// Which chats wait for an answer of the person: a question, an approval. A session itself only says that it works
// meanwhile, so this reads the person's own requests, once for all tiles, and anew whenever the server says they changed.
import { RequestInbox, type SessionId } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, useMe } from "@earendil-works/pi-roam/v1/web";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

const REVISION = ["revision"] as const;
/** The most the server gives at once; more than that waiting, the newest count. */
const LIMIT = 100;

const Asking = createContext<ReadonlySet<SessionId>>(new Set());

export const useIsAsking = (session: SessionId): boolean => useContext(Asking).has(session);

export function AskingChats({ children }: { readonly children: ReactNode }) {
	const me = useMe();
	const hold = useHeld(RequestInbox, me?.kind === "person" ? {} : undefined, REVISION);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const { overlap } = useAction(held);
	const [asking, setAsking] = useState<ReadonlySet<SessionId>>(new Set());
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision` says that they are to be read again.
	useEffect(() => {
		if (held === undefined) return;
		let current = true;
		void overlap((ctx) => held.plain.actionablePage({ limit: LIMIT }, ctx)).then((reply) => {
			// One that failed leaves what was known: the next change asks again.
			if (!current || reply.kind !== "done") return;
			setAsking(new Set(reply.value.rows.flatMap(({ conversation }) => conversation?.session ?? [])));
		});
		return () => {
			current = false;
		};
	}, [held, overlap, revision]);
	return <Asking value={asking}>{children}</Asking>;
}
