// What keeps one tile's trouble its own: a view that throws, or waits for ever, leaves the other tiles and the bar as
// they are. Views come from any plugin, and what is open is open again after a reload, so without it one broken view
// would close the page for good.
import { Button, EmptyState } from "@earendil-works/elanor-react";
import { reportError } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { Component, type ReactNode, Suspense } from "react";
import { messages } from "./messages.ts";
import styles from "./tiles.module.css";

type Props = {
	/** What stands in its place once it threw. */
	readonly failed: (again: () => void) => ReactNode;
	/** What stands in its place while it loads. */
	readonly waiting: ReactNode;
	/** What it is, in the report. */
	readonly what: string;
	readonly children: ReactNode;
};

export class Boundary extends Component<Props, { readonly failed: boolean }> {
	override state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	override componentDidCatch(error: unknown) {
		reportError(`tiles: ${this.props.what} failed`, error);
	}

	override render() {
		if (this.state.failed) return this.props.failed(() => this.setState({ failed: false }));
		return <Suspense fallback={this.props.waiting}>{this.props.children}</Suspense>;
	}
}

/** A tile's content. Its tab, with the ×, is outside. */
export function TileBoundary({ children }: { readonly children: ReactNode }) {
	const { t } = useMessages(messages);
	return (
		<Boundary
			failed={(again) => (
				<EmptyState.Root className={styles.notice} data-tile-failed="" role="alert">
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={2}>{t("tileFailed")}</EmptyState.Title>
							<EmptyState.Description>{t("tileFailedText")}</EmptyState.Description>
						</EmptyState.Copy>
						<EmptyState.Actions>
							<Button hierarchy="secondary" onClick={again}>
								{t("retry")}
							</Button>
						</EmptyState.Actions>
					</EmptyState.Body>
				</EmptyState.Root>
			)}
			waiting={<output className={styles.notice}>{t("loading")}</output>}
			what="a tile"
		>
			{children}
		</Boundary>
	);
}
