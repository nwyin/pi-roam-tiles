// The layouts drawn small, as Pi Roam's own icons are: the text's colour, the size of their box.
import type { ComponentType, ReactNode } from "react";
import type { Layout } from "./layouts.ts";

const icon = (paths: ReactNode) =>
	function Icon() {
		return (
			<svg
				aria-hidden="true"
				fill="none"
				height="1em"
				stroke="currentColor"
				strokeLinejoin="round"
				strokeWidth="1.8"
				viewBox="0 0 24 24"
				width="1em"
			>
				<rect height="16" rx="2" width="18" x="3" y="4" />
				{paths}
			</svg>
		);
	};

export const LAYOUT_ICONS: Readonly<Record<Layout, ComponentType>> = {
	columns: icon(<path d="M9 4v16M15 4v16" />),
	grid: icon(<path d="M12 4v16M3 12h18" />),
	main: icon(<path d="M14 4v16M14 12h7" />),
	spiral: icon(<path d="M12 4v16M12 12h9M16.5 12v8" />),
};

/** One tile, by itself. */
export const OneIcon = icon(null);

/** A tile, and room for another beside it. */
export const SplitIcon = icon(<path d="M12 4v16M16.5 9.5v5M14 12h5" />);

export const TilesIcon = LAYOUT_ICONS.main;

/** The kind's own icon, marked: the sidebar's tree leaves its row out (`tiles.module.css`). */
export const TilesKindIcon = () => (
	<span data-tiles-kind="" style={{ display: "contents" }}>
		<TilesIcon />
	</span>
);

export const FlipIcon = () => (
	<svg
		aria-hidden="true"
		fill="none"
		height="1em"
		stroke="currentColor"
		strokeLinecap="round"
		strokeLinejoin="round"
		strokeWidth="1.8"
		viewBox="0 0 24 24"
		width="1em"
	>
		<path d="M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4" />
	</svg>
);

export const SavedIcon = () => (
	<svg
		aria-hidden="true"
		fill="none"
		height="1em"
		stroke="currentColor"
		strokeLinejoin="round"
		strokeWidth="1.8"
		viewBox="0 0 24 24"
		width="1em"
	>
		<path d="M7 4h10v16l-5-4-5 4z" />
	</svg>
);
