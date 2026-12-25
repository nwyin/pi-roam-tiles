// The tiles' controls, in the window's title bar as any page's: how they are laid out, one filling the page, another
// beside. Beside a chat alone, the last of them.
import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import {
	AddIcon,
	CheckIcon,
	type Command,
	Menu,
	OpenInFullIcon,
	useCommandKeys,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import type { MouseEvent, ReactNode } from "react";
import { AddTile, FullTile } from "./commands.ts";
import { type Desk, flip, isFull, toggleFull, withLayout } from "./desk.ts";
import { FlipIcon, LAYOUT_ICONS, SavedIcon, SplitIcon } from "./icons.tsx";
import { type Area, LAYOUTS } from "./layouts.ts";
import { messages } from "./messages.ts";
import { tilesPlugin } from "./plugin.ts";
import styles from "./tiles.module.css";

/** The message field of the tile in use, so that the keys for tiles work after a press up here. */
const inUse = () =>
	document.querySelector<HTMLElement>("[data-tiles] [data-pane-group][data-focused] [data-tile] [data-message]");

type Change = (next: (desk: Desk, area: Area) => Desk) => void;

export function Controls(props: {
	/** Whether the tiles show, and whether a chat alone does. */
	readonly on: boolean;
	readonly one: boolean;
	readonly many: boolean;
	readonly narrow: boolean;
	readonly desk: Desk;
	readonly change: Change;
	/** Left out while the command menu is off. */
	readonly add: (() => void) | undefined;
	readonly openSaved: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const { on, one, many, narrow, desk, change, add } = props;
	if (!on && (!one || narrow)) return null;
	const full = isFull(desk);
	return (
		<TitleBarItem id={tilesPlugin.id("controls")}>
			<div className={styles.controls} data-tiles-controls="">
				{on && !narrow ? <LayoutMenu change={change} desk={desk} many={many} openSaved={props.openSaved} /> : null}
				{many && !narrow ? (
					<Control
						command={FullTile}
						label={t(full ? "notFull" : "full")}
						on={full}
						onClick={(event) => {
							change(toggleFull);
							// By a press, not a key: what is typed next goes to the tile.
							if (event.detail > 0) inUse()?.focus();
						}}
					>
						<OpenInFullIcon />
					</Control>
				) : null}
				{add === undefined ? null : (
					<Control command={AddTile} label={t("add")} onClick={add}>
						{on ? <AddIcon /> : <SplitIcon />}
					</Control>
				)}
			</div>
		</TitleBarItem>
	);
}

function LayoutMenu({
	desk,
	many,
	change,
	openSaved,
}: {
	readonly desk: Desk;
	readonly many: boolean;
	readonly change: Change;
	readonly openSaved: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const Now = LAYOUT_ICONS[desk.layout ?? "columns"];
	return (
		<Menu.Root>
			<Menu.Trigger
				render={
					<IconButton
						aria-label={t("layouts")}
						data-tiles-layouts=""
						density="compact"
						hierarchy="tertiary"
						title={t("layouts")}
					/>
				}
			>
				<Now />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup
						finalFocus={(how) => {
							// The saved tiles, picked here, may have the keyboard before this is gone: a name typed is for them.
							if (document.activeElement?.closest('[role="dialog"]')) return false;
							return how === "keyboard" ? true : (inUse() ?? true);
						}}
					>
						{LAYOUTS.map((each) => {
							const Icon = LAYOUT_ICONS[each];
							return (
								<Menu.Item
									aria-current={desk.layout === each ? "true" : undefined}
									closeOnClick
									data-tiles-layout={each}
									disabled={!many}
									endAdornment={desk.layout === each ? <CheckIcon /> : undefined}
									icon={<Icon />}
									key={each}
									onClick={() => change((now, area) => withLayout(now, each, area))}
								>
									{t(each)}
								</Menu.Item>
							);
						})}
						<Menu.Item
							closeOnClick
							data-tiles-flip=""
							disabled={!many}
							icon={<FlipIcon />}
							onClick={() => change(flip)}
						>
							{t("flip")}
						</Menu.Item>
						{openSaved === undefined ? null : (
							<>
								<Menu.Separator />
								<Menu.Item closeOnClick data-tiles-saved="" icon={<SavedIcon />} onClick={openSaved}>
									{t("saved")}
								</Menu.Item>
							</>
						)}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

function Control({
	label,
	command,
	on,
	onClick,
	children,
}: {
	readonly label: string;
	/** Its keys show in the tooltip. */
	readonly command: Command;
	/** Pressed or not; left out: no switch. */
	readonly on?: boolean;
	readonly onClick: (event: MouseEvent) => void;
	readonly children: ReactNode;
}) {
	const keys = useCommandKeys(command);
	return (
		<Tooltip.Root>
			<Tooltip.Trigger
				render={
					<IconButton
						aria-label={label}
						aria-pressed={on}
						className={styles.button}
						density="compact"
						hierarchy="tertiary"
						onClick={onClick}
					/>
				}
			>
				{children}
			</Tooltip.Trigger>
			<Tooltip.Portal>
				<Tooltip.Positioner side="bottom">
					<Tooltip.Popup>{keys === null ? label : `${label} (${keys})`}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}
