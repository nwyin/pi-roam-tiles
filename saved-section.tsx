// The tiles saved by name, in the sidebar: a press shows them. Nothing at all while none are saved.
import { IconButton, SideNavigation } from "@earendil-works/elanor-react";
import { DeleteIcon, Menu, MoreHorizIcon, useLinks, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useId } from "react";
import { page } from "./chat-area.tsx";
import { countOf, type SavedDesk, saveable, withSaved } from "./desk.ts";
import { AreaSlot, DeskSlot } from "./desk-slot.ts";
import { SavedIcon, TilesIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { useSaved } from "./saved.ts";
import { useTilesTarget } from "./shown.ts";
import styles from "./tiles.module.css";

export function SavedSection() {
	const { t } = useMessages(messages);
	const [saved, setSaved] = useSaved();
	const tiles = useTilesTarget();
	const links = useLinks();
	const label = useId();
	if (saved.length === 0 || tiles === undefined) return null;
	const rows = saved.toSorted((a, b) => a.name.localeCompare(b.name));
	return (
		<SideNavigation.Root aria-labelledby={label} data-tiles-saved-list="">
			<SideNavigation.Group aria-labelledby={label} role="group">
				<SideNavigation.GroupLabel className={styles.savedLabel} id={label}>
					{t("savedTiles")}
				</SideNavigation.GroupLabel>
				<SideNavigation.List className={styles.savedList}>
					{rows.map((each) => (
						<SideNavigation.Item className={styles.savedRow} key={each.name}>
							<SideNavigation.Link
								data-tiles-saved-set={each.name}
								href={links.href(tiles)}
								iconStart={<TilesIcon />}
								onClick={(event) => {
									if (event.metaKey || event.ctrlKey || event.shiftKey) return;
									event.preventDefault();
									page.restore?.(each.desk);
								}}
							>
								{each.name}
							</SideNavigation.Link>
							<span className={styles.savedCount}>{countOf(each.desk)}</span>
							<SavedMenu each={each} setSaved={setSaved} />
						</SideNavigation.Item>
					))}
				</SideNavigation.List>
			</SideNavigation.Group>
		</SideNavigation.Root>
	);
}

function SavedMenu({
	each: { name },
	setSaved,
}: {
	readonly each: SavedDesk;
	readonly setSaved: ReturnType<typeof useSaved>[1];
}) {
	const { t } = useMessages(messages);
	const [desk] = usePageSlot(DeskSlot);
	const [area] = usePageSlot(AreaSlot);
	const now = countOf(desk) > 1 ? saveable(desk, area) : null;
	return (
		<Menu.Root>
			<Menu.Trigger
				render={
					<IconButton
						aria-label={t("savedMore", name)}
						className={styles.savedMore}
						density="compact"
						hierarchy="tertiary"
					/>
				}
			>
				<MoreHorizIcon />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup>
						<Menu.Item
							closeOnClick
							disabled={now === null}
							icon={<SavedIcon />}
							onClick={() => now !== null && setSaved((all) => withSaved(all, name, now))}
						>
							{t("replaceSaved")}
						</Menu.Item>
						<Menu.Item
							closeOnClick
							icon={<DeleteIcon />}
							onClick={() => setSaved((all) => all.filter((one) => one.name !== name))}
						>
							{t("forget")}
						</Menu.Item>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
