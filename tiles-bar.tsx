// The bar above the tiles: the layouts, turning them, one tile alone, and what to add.
import { IconButton, Tooltip } from "@earendil-works/elanor-react";
import {
	AddIcon,
	ChatBubbleIcon,
	type Command,
	OpenInFullIcon,
	useCommandKeys,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { AddTile, FlipLayout, FullTile, NewChatTile, SavedTiles } from "./commands.ts";
import { FlipIcon, LAYOUT_ICONS, SavedIcon } from "./icons.tsx";
import { LAYOUTS, type Layout } from "./layouts.ts";
import { messages } from "./messages.ts";
import styles from "./tiles.module.css";

export function TilesBar(props: {
	readonly narrow: boolean;
	/** Whether there is more than one tile to lay out. */
	readonly many: boolean;
	readonly layout: Layout | null;
	readonly flipped: boolean;
	readonly full: boolean;
	readonly pick: (layout: Layout) => void;
	readonly flip: () => void;
	readonly toggleFull: () => void;
	readonly newChat: () => void;
	/** Left out while the command menu is off. */
	readonly add: (() => void) | undefined;
	readonly saved: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const { many, narrow, layout } = props;
	return (
		<div className={styles.bar} data-tiles-bar="">
			{narrow ? null : (
				// biome-ignore lint/a11y/useSemanticElements: a row of buttons, no form's fieldset.
				<div aria-label={t("layouts")} className={styles.group} role="group">
					{LAYOUTS.map((each) => {
						const Icon = LAYOUT_ICONS[each];
						return (
							<BarButton
								data-tiles-layout={each}
								disabled={!many}
								key={each}
								label={t(each)}
								onClick={() => props.pick(each)}
								on={layout === each}
							>
								<Icon />
							</BarButton>
						);
					})}
					<BarButton
						command={FlipLayout}
						disabled={!many}
						label={t("flip")}
						on={props.flipped}
						onClick={props.flip}
					>
						<FlipIcon />
					</BarButton>
					<BarButton
						command={FullTile}
						disabled={!many}
						label={t(props.full ? "notFull" : "full")}
						on={props.full}
						onClick={props.toggleFull}
					>
						<OpenInFullIcon />
					</BarButton>
				</div>
			)}
			<div className={styles.group}>
				{props.saved === undefined ? null : (
					<BarButton command={SavedTiles} label={t("saved")} onClick={props.saved}>
						<SavedIcon />
					</BarButton>
				)}
				<BarButton command={NewChatTile} label={t("newChat")} onClick={props.newChat}>
					<ChatBubbleIcon />
				</BarButton>
				{props.add === undefined ? null : (
					<BarButton command={AddTile} label={t("add")} onClick={props.add}>
						<AddIcon />
					</BarButton>
				)}
			</div>
		</div>
	);
}

const NO_COMMAND: Command = { id: "nwyin.tiles.none", title: messages.message("title") };

function BarButton({
	label,
	command = NO_COMMAND,
	on,
	children,
	...props
}: {
	readonly label: string;
	/** Its keys show in the tooltip. */
	readonly command?: Command;
	/** Pressed or not; left out: no switch. */
	readonly on?: boolean;
	readonly disabled?: boolean;
	readonly onClick: () => void;
	readonly children: ReactNode;
	readonly "data-tiles-layout"?: Layout;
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
						{...props}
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
