// The sets of tiles saved by name, the same in every browser tab. A page slot is read once per tab, so a tab that saved
// from what it read earlier would undo what another did since: each tells the others at once.
import { slotOf, useHost, useMe, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect } from "react";
import { parseSaved, type SavedDesk } from "./desk.ts";
import { SavedRefusedSlot, SavedSlot } from "./desk-slot.ts";

/** The person's own channel; `undefined` until the page knows them. */
function useChannel(): string | undefined {
	const me = useMe();
	return me?.kind === "person" ? `nwyin.tiles.saved.${me.person}` : undefined;
}

export function useSaved(): readonly [
	readonly SavedDesk[],
	(change: (saved: readonly SavedDesk[]) => readonly SavedDesk[]) => void,
] {
	const host = useHost();
	const channel = useChannel();
	const [saved] = usePageSlot(SavedSlot);
	const [, setRefused] = usePageSlot(SavedRefusedSlot);
	const change = useCallback(
		(next: (saved: readonly SavedDesk[]) => readonly SavedDesk[]) => {
			const slot = slotOf(host, SavedSlot);
			const kept = slot.set(next);
			setRefused(!kept);
			if (!kept || channel === undefined) return;
			const others = new BroadcastChannel(channel);
			others.postMessage(slot.read());
			others.close();
		},
		[host, channel, setRefused],
	);
	return [saved, change];
}

/** For the page's life: takes over what another tab saved. */
export function useSavedElsewhere(): void {
	const host = useHost();
	const channel = useChannel();
	useEffect(() => {
		if (channel === undefined) return;
		const others = new BroadcastChannel(channel);
		others.onmessage = ({ data }: MessageEvent<unknown>) => {
			const saved = parseSaved(data);
			if (saved === undefined) return;
			const slot = slotOf(host, SavedSlot);
			if (JSON.stringify(saved) !== JSON.stringify(slot.read())) slot.set(saved);
		};
		return () => others.close();
	}, [host, channel]);
}
