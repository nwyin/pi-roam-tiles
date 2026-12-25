import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { command, pageHold, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions, CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { ChatArea, OPEN_BESIDE } from "./chat-area.tsx";
import { COMMANDS } from "./commands.ts";
import { TilesKindIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { TilesKind, TilesView } from "./own.ts";
import { tilesPlugin } from "./plugin.ts";
import { SavedSection } from "./saved-section.tsx";
import { TilesScreen } from "./tiles-view.tsx";

export default defineFacet((_host, self) => {
	thingPage(self, TilesKind, {
		title: messages.message("title"),
		icon: TilesKindIcon,
		views: [{ id: TilesView, title: messages.message("title"), area: "main", component: TilesScreen, read: [] }],
	});
	for (const each of COMMANDS) command(self, each);
	pageHold(self, ChatArea);
	self.contribute(CodingRailSections, [
		{ slot: "body", part: tilesPlugin.id("saved-section"), order: 12, component: SavedSection },
	]);
	self.contribute(CodingRailActions, [OPEN_BESIDE]);
	self.contribute(Translations, messages.translations);
});
