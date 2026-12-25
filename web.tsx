import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { command, pageHold, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { COMMANDS } from "./commands.ts";
import { TilesKind, TilesView } from "./contract.ts";
import { TilesKindIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { tilesPlugin } from "./plugin.ts";
import { OPEN_IN_TILES, TilesButton, TilesHold } from "./sidebar.tsx";
import { TilesScreen } from "./tiles-view.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, TilesKind, {
		title: messages.message("title"),
		icon: TilesKindIcon,
		views: [
			{ id: TilesView, title: messages.message("title"), area: "main", component: TilesScreen, read: ["ready"] },
		],
	});
	for (const each of COMMANDS) command(self, each);
	pageHold(self, TilesHold);
	self.contribute(CodingRailSections, [
		{ slot: "header", part: tilesPlugin.id("button"), order: 3, component: TilesButton },
	]);
	self.contribute(CodingRailActions, [OPEN_IN_TILES]);
	self.contribute(Translations, messages.translations);
});
