import { constant, defineFacet } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { TilesKind } from "./contract.ts";

export default defineFacet((host) => {
	thingServer(host, TilesKind, { implement: () => ({ ready: () => constant(true) }) });
});
