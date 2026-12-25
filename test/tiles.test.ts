// The tiles as a person uses them: a real mouse on a real page of an ultrawide screen. `TILES_WITH` names other
// plugins' folders to load beside.
import assert from "node:assert/strict";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	type KindName,
	PAGE_SIGN_IN_STORAGE,
	SIGN_OUT_PATH,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	callAnswer,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";

/** The plugin without its `node_modules`: Pi Roam's own plugins lie in there, and none may lie inside another. */
const ROOT = join(await mkdtemp(join(tmpdir(), "tiles-")), "tiles");
await cp(fileURLToPath(new URL("../", import.meta.url)), ROOT, {
	recursive: true,
	filter: (path) => !["node_modules", ".git"].includes(basename(path)),
});
after(() => rm(join(ROOT, ".."), { recursive: true }));
const WITH = (process.env.TILES_WITH ?? "").split(",").filter((folder) => folder !== "");
const ULTRAWIDE = { ...DESKTOP, width: 3440, height: 1440 };

type Browser = Awaited<ReturnType<typeof openPage>>["browser"];
type Row = { readonly name: string; readonly left: number; readonly top: number; readonly width: number };

/** The page's own grid, never one inside a session. */
const GRID = `document.querySelector("[data-tiles] [data-pane-layout]")`;
const GROUPS = `[...(${GRID}?.querySelectorAll("[data-pane-group]") ?? [])].filter((one) => one.closest("[data-pane-layout]") === ${GRID})`;
const NAMES = `${GROUPS}.map((one) => [...one.querySelector("[data-pane-tabs]").querySelectorAll("[data-pane-title]")].map((each) => each.textContent).join("+")).join()`;
const USED = `${GROUPS}.find((one) => one.dataset.focused === "")?.querySelector("[data-pane-title]").textContent`;
const FIELDS = `[...document.querySelectorAll("[data-tiles] [data-message]")]`;

const LONG = Array.from(
	{ length: 90 },
	(_, n) => `## Part ${n}\n\nSome **words** and \`code\`.\n\n\`\`\`ts\nconst x = ${n};\n\`\`\``,
).join("\n\n");

async function onTiles(
	viewport: typeof DESKTOP,
	run: (at: {
		readonly b: Browser;
		readonly ids: Readonly<Record<string, WorkspaceId>>;
		readonly tiles: () => Promise<readonly Row[]>;
		readonly key: (key: string, code: string, modifiers?: number) => Promise<void>;
		readonly shot: (name: string) => Promise<unknown>;
		readonly open: (path: string) => Promise<unknown>;
		readonly store: Awaited<ReturnType<typeof thingsStore>>;
		readonly by: { readonly kind: "person"; readonly person: string };
	}) => Promise<void>,
	{
		long = false,
		beside = [],
		errors = [],
		first = [],
	}: {
		readonly long?: boolean;
		/** Folders of plugins to load too. */
		readonly beside?: readonly string[];
		/** What the page is to report, in part; anything else fails the test. */
		readonly errors?: readonly string[];
		/** What the agents do first, before their plain answers. */
		readonly first?: readonly string[];
	} = {},
) {
	const plugins = [ROOT, ...WITH, ...beside, TEST_MODEL_PROVIDER];
	const page = await openPage({ plugins, as: owner, viewport, allowWarnings: "the test model" }, context);
	try {
		const store = await thingsStore(page.server.host, context);
		const by = { kind: "person", person: page.as.person } as const;
		const script = [...first, ...Array.from({ length: 12 }, (_, at) => `${long ? LONG : ""}\n\nAnswer ${at}.`)];
		const provider = await testModelProvider(page.server, { workspace: store.pi, by: page.as, script }, context);
		const project = await store.makeWorkspace(
			{ kind: Project.name, workspace: store.pi, name: "Webshop", input: { folder: tmpdir() }, by },
			context,
		);
		const ids: Record<string, WorkspaceId> = { pi: store.pi, project };
		for (const name of ["Alpha", "Beta", "Gamma", "Delta"])
			ids[name] = await store.makeWorkspace(
				{
					kind: SessionWorkspace.name,
					workspace: project,
					name,
					input: { model: { provider, model: "faux-1", thinking: "off" }, location: null },
					by,
				},
				context,
			);
		const thing = (kind: KindName, name: string, input: Record<string, string>) =>
			store.make({ kind, workspace: project, name, input, by }, context);
		ids.plan = (await thing(DocumentKind.name, "Plan", { markdown: "# Plan\n\nShip the webshop" })) as never;
		ids.clock = (await thing(WidgetKind.name, "Clock", {
			html: "<!doctype html><h1>12:00</h1><button>Set</button>",
		})) as never;
		const top = {
			kind: DocumentKind.name,
			workspace: store.pi,
			name: "Roadmap",
			input: { markdown: "# Roadmap" },
			by,
		};
		ids.roadmap = (await store.make(top, context)) as never;
		const b = page.browser;
		await page.open("/?app=pi.coding.app");
		if (viewport !== PHONE) {
			const projects = `[...document.querySelectorAll('[role="tab"]')].find((one) => one.textContent === "Projects")`;
			await b.wait(`document.querySelector("[data-coding-row], [data-coding-fold]") !== null`);
			await b.evaluate(`${projects}?.click()`);
			await b.wait(`document.querySelector('[data-coding-fold="${project}"]') !== null`);
			await b.evaluate(`document.querySelector('[data-coding-fold="${project}"][aria-expanded="false"]')?.click()`);
			await b.wait(`document.querySelector('[data-coding-row="${ids.Alpha}"]') !== null`);
		}
		await run({
			b,
			ids,
			tiles: () =>
				b.evaluate(
					`${GROUPS}.map((one) => { const r = one.getBoundingClientRect(); return { name: one.querySelector("[data-pane-title]").textContent, left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width) }; })`,
				),
			key: async (key, code, modifiers = 0) => {
				for (const type of ["keyDown", "keyUp"])
					await b.call("Input.dispatchKeyEvent", {
						type,
						key,
						code,
						modifiers,
						windowsVirtualKeyCode: KEYS[code] ?? key.toUpperCase().charCodeAt(0),
					});
			},
			shot: (name) => b.screenshot(join(SHOTS, `tiles-${name}.png`)),
			open: (path) => page.open(path),
			store,
			by,
		});
		// The page's too: what looks right may have thrown on the way.
		assert.deepEqual(
			b.errors.filter((told) => !errors.some((each) => told.includes(each))),
			[],
		);
		assert.deepEqual(page.server.errors, []);
	} finally {
		await page.close(context);
	}
}

const KEYS: Readonly<Record<string, number>> = {
	Semicolon: 186,
	Space: 32,
	ArrowLeft: 37,
	ArrowRight: 39,
	Enter: 13,
	Tab: 9,
};
const CTRL = 2;
const ALT = 1;
const SHIFT = 8;

const rowOf = (id: WorkspaceId | undefined) => `[data-coding-row="${id}"]`;
const names = (b: Browser, wanted: string) => b.wait(`${NAMES} === "${wanted}"`);

const BAR = (label: string) => `[data-tiles-controls] [aria-label="${label}"]`;
const ADD = "Open another beside…";
const SAVED = "Saved tiles…";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Picks what `title` is part of in the menu behind `button`, found by typing `query`. */
async function pick(b: Browser, button: string, query: string, title: string, seen = async () => {}) {
	if (button === SAVED) {
		await b.click("[data-tiles-layouts]");
		await b.wait(`document.querySelector("[data-tiles-saved]") !== null`);
		await b.wait(`getComputedStyle(document.querySelector('[role="menu"]')).opacity === "1"`);
		await b.click("[data-tiles-saved]");
	} else await b.click(BAR(button));
	await b.wait(`document.activeElement.matches('input[role="combobox"], [role="dialog"] input')`);
	await b.call("Input.insertText", { text: query });
	const found = `[...document.querySelectorAll('[role="option"]')].find((one) => one.textContent.includes("${title}"))`;
	await b.wait(`${found} !== undefined`);
	await seen();
	await b.evaluate(`${found}.click()`);
	await b.wait(`document.querySelector('[role="option"]') === null`);
}

const newBeside = (b: Browser) => pick(b, ADD, "New chat", "New chat beside");

async function layOut(b: Browser, layout: string) {
	await b.click("[data-tiles-layouts]");
	await b.wait(`document.querySelector('[data-tiles-layout="${layout}"]') !== null`);
	await b.click(`[data-tiles-layout="${layout}"]`);
	await b.wait(`document.querySelector("[data-tiles=${layout}]") !== null`);
}

const here = (b: Browser) => b.evaluate<string>("location.pathname + location.search");
/** The tile the keyboard is in. */
const TYPING_IN = `document.activeElement.closest("[data-tile]")?.dataset.tile`;

/** As a message field does once its chat has loaded: one the page has not seen yet takes the focus. */
const loadsLate = (b: Browser, id: WorkspaceId | undefined) =>
	b.evaluate(
		`{ const field = document.createElement("textarea"); document.querySelector('[data-tile="${id}"]').append(field); field.focus(); field.remove(); }`,
	);

/** Alt+click: opens a row of the sidebar beside what shows. */
async function beside(b: Browser, row: string) {
	const { x, y, width, height } = await b.box(row);
	for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
		await b.call("Input.dispatchMouseEvent", {
			type,
			x: x + Math.min(width / 2, 60),
			y: y + height / 2,
			button: type === "mouseMoved" ? "none" : "left",
			clickCount: type === "mouseMoved" ? 0 : 1,
			modifiers: ALT,
		});
}

const alone = (b: Browser, id: WorkspaceId | undefined) =>
	b.wait(
		`document.querySelector("[data-tiles]") === null && document.querySelector('[data-coding-session="${id}"]') !== null`,
	);

async function threeOpen(b: Browser, ids: Readonly<Record<string, WorkspaceId>>) {
	await b.click(rowOf(ids.Alpha));
	await alone(b, ids.Alpha);
	for (const name of ["Beta", "Gamma"]) {
		await beside(b, rowOf(ids[name]));
		await b.wait(`${NAMES}.includes("${name}")`);
	}
	await names(b, "Alpha,Beta,Gamma");
	await b.wait(`${FIELDS}.length === 3`);
	const [used, room] = await b.evaluate<number[]>(
		`[${GROUPS}.reduce((sum, one) => sum + one.getBoundingClientRect().width, 0), document.querySelector("[data-tiles]").clientWidth]`,
	);
	assert.ok(Math.abs(used! - room!) < 6, `the tiles fill the page: ${used} of ${room}`);
}

it("shows three chats side by side, each answering for itself", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, tiles, shot, open }) => {
		await threeOpen(b, ids);
		const [first, second, third] = await tiles();
		assert.deepEqual([first!.top, second!.top], [third!.top, third!.top]);
		assert.ok(Math.abs(first!.width - third!.width) <= 2, `${first!.width} and ${third!.width}`);
		assert.equal(await b.evaluate(USED), "Gamma");

		for (const [at, words] of [
			[0, "to alpha"],
			[2, "to gamma"],
		] as const) {
			await b.evaluate(`${FIELDS}[${at}].setAttribute("data-press", "${at}")`);
			await b.click(`[data-press="${at}"]`);
			await b.call("Input.insertText", { text: words });
			await b.enter();
			await b.wait(`${GROUPS}[${at}].textContent.includes("Answer")`);
		}
		assert.equal(await b.evaluate(USED), "Gamma");
		assert.equal(await b.evaluate(`${GROUPS}[0].textContent.includes("to alpha")`), true);
		assert.equal(await b.evaluate(`${GROUPS}[1].textContent.includes("Answer")`), false);
		await shot("three");

		// A chat already there is gone to, not opened twice.
		await b.click(rowOf(ids.Alpha));
		await b.wait(`${USED} === "Alpha"`);
		assert.equal(await b.evaluate(NAMES), "Alpha,Beta,Gamma");

		// They are there after a reload, the same one in use, wherever the message fields load last.
		const address = await b.evaluate<string>("location.pathname + location.search");
		await open(address);
		await names(b, "Alpha,Beta,Gamma");
		await b.wait(`${FIELDS}.length === 3`);
		await new Promise((resolve) => setTimeout(resolve, 800));
		assert.equal(await b.evaluate(USED), "Alpha");
	});
});

it("lays them out by button and key, swaps, fills, closes", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, tiles, key, shot }) => {
		await threeOpen(b, ids);
		await b.evaluate(`${FIELDS}[0].dataset.mine = "kept"`);
		const chord = async (name: string, code: string, modifiers = 0) => {
			await key(";", "Semicolon", CTRL);
			await key(name, code, modifiers);
		};
		await layOut(b, "main");
		const main = await tiles();
		assert.equal(main[1]!.left, main[2]!.left);
		assert.ok(main[0]!.width > main[1]!.width);
		await shot("main");
		await layOut(b, "columns");
		await chord("ArrowLeft", "ArrowLeft", ALT);
		await names(b, "Alpha,Gamma,Beta");
		await chord("m", "KeyM");
		await names(b, "Gamma,Alpha,Beta");
		await chord("ArrowRight", "ArrowRight");
		await b.wait(`${USED} === "Alpha"`);
		await chord(" ", "Space");
		await b.wait(`document.querySelector("[data-tiles=grid]") !== null`);
		await chord("f", "KeyF");
		await b.wait(`${GROUPS}.some((one) => one.dataset.zoomed === "")`);
		await shot("full");
		await chord("f", "KeyF");
		await b.wait(`${GROUPS}.every((one) => one.dataset.zoomed === undefined)`);
		// Through all of it the chats stayed as they were, never drawn anew.
		assert.equal(await b.evaluate(`document.querySelectorAll('[data-mine="kept"]').length`), 1);
		await b.click(`[data-pane-close="session:${ids.Alpha}"]`);
		await names(b, "Gamma,Beta");
	});
});

const drops = (edge: string) => `document.querySelector('[data-tiles-drop="${edge}"]') !== null`;
const MENTIONS = `document.querySelector("[data-attach-drop-scrim][data-shown]") !== null`;
const NO_SIGN = `document.querySelector("[data-tiles-drop], [data-attach-drop-scrim][data-shown]") === null`;

/** Drags a row of the sidebar to a point, resting there until `sign` alone says what a drop does, and drops it. */
async function dragRow(
	b: Browser,
	id: WorkspaceId | undefined,
	{ x, y }: { readonly x: number; readonly y: number },
	sign: string,
	seen = async () => {},
) {
	await b.drag(`${rowOf(id)} [data-coding-row-name]`, x, y, async () => {
		// The browser tells the page of a drag's last move with the next one.
		for (const by of [1, 0, 1, 0])
			await b.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + by, y, button: "left", buttons: 1 });
		await b.wait(sign);
		await b.wait(`(${MENTIONS}) !== (document.querySelector("[data-tiles-drop]") !== null)`);
		await seen();
	});
	await b.wait(NO_SIGN);
}

const mentioned = (b: Browser, inside: string, name: string, times: number) =>
	b.wait(`document.querySelector('${inside} [data-message]').textContent.split("${name}").length - 1 === ${times}`);

it("opens a chat dragged to the band around a tile, and mentions it in the chat", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, tiles, shot }) => {
		await threeOpen(b, ids);
		await pause(500);
		const box = async (id: WorkspaceId | undefined) => b.box(`[data-tile="${id}"]`);
		const beta = await box(ids.Beta);
		const field = await b.box(`[data-tile="${ids.Beta}"] [data-composer-field]`);
		const middle = beta.x + beta.width / 2;
		// In the conversation, and all over the message box: a mention, and every tile stays.
		const inside = [
			{ x: middle, y: 600 },
			{ x: beta.x + 200, y: 600 },
			{ x: middle, y: beta.y + 300 },
			{ x: field.x + 8, y: field.y + 8 },
			{ x: field.x + field.width - 8, y: field.y + field.height - 8 },
		];
		for (const [at, point] of inside.entries()) {
			await dragRow(b, ids.Delta, point, MENTIONS, async () => void (at === 0 && (await shot("mention"))));
			await mentioned(b, `[data-tile="${ids.Beta}"]`, "Delta", at + 1);
			assert.equal(await b.evaluate(NAMES), "Alpha,Beta,Gamma");
		}
		// Around it: on that side.
		await dragRow(b, ids.Delta, { x: beta.x + 40, y: 600 }, drops("left"), async () => void (await shot("drop")));
		await names(b, "Alpha,Delta,Beta,Gamma");
		const gamma = await box(ids.Gamma);
		await dragRow(b, ids.Delta, { x: gamma.x + gamma.width - 40, y: 600 }, drops("right"));
		await names(b, "Alpha,Beta,Gamma,Delta");
		const alpha = await box(ids.Alpha);
		await dragRow(b, ids.Delta, { x: alpha.x + alpha.width / 2, y: alpha.y + alpha.height - 12 }, drops("bottom"));
		await names(b, "Alpha,Delta,Beta,Gamma");
		const [first, second] = await tiles();
		assert.ok(second!.left === first!.left && second!.top > first!.top, "below it");
	});
});

it("puts what is dropped in the middle of a document in its place", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await threeOpen(b, ids);
		await beside(b, `[data-coding-thing="${ids.plan}"]`);
		await names(b, "Alpha,Beta,Gamma,Plan");
		const plan = await b.box(`[data-tile="${ids.plan}"]`);
		await dragRow(b, ids.Delta, { x: plan.x + plan.width / 2, y: plan.y + plan.height / 2 }, drops("place"));
		await names(b, "Alpha,Beta,Gamma,Delta");
	});
});

const tabOf = (id: WorkspaceId | undefined, kind = "session") => `[data-pane-tab="${kind}:${id}"]`;

/** Drags a tile by its tab to a point, where what a drop does is `sign` (`undefined`: nothing), and drops it. */
async function dragTab(
	b: Browser,
	id: WorkspaceId | undefined,
	{ x, y }: { readonly x: number; readonly y: number },
	sign: string | undefined,
	{
		kind = "session",
		modifiers = 0,
		seen = async () => {},
	}: { readonly kind?: string; readonly modifiers?: number; readonly seen?: () => Promise<void> } = {},
) {
	const from = await b.box(`${tabOf(id, kind)} [data-pane-title]`);
	const mouse = (type: string, x: number, y: number, buttons = 1) =>
		b.call("Input.dispatchMouseEvent", {
			type,
			x,
			y,
			button: type === "mouseMoved" && buttons === 0 ? "none" : "left",
			buttons,
			clickCount: type === "mouseMoved" ? 0 : 1,
			modifiers,
		});
	const [startX, startY] = [from.x + from.width / 2, from.y + from.height / 2];
	await mouse("mouseMoved", startX, startY, 0);
	await mouse("mousePressed", startX, startY);
	for (const part of [0.1, 0.5, 1])
		await mouse("mouseMoved", startX + (x - startX) * part, startY + (y - startY) * part);
	await b.wait(`document.querySelector("[data-tiles-moving]") !== null`);
	await b.wait(`document.querySelector("[data-tiles-drop]")?.dataset.tilesDrop === ${JSON.stringify(sign)}`);
	await seen();
	await mouse("mouseReleased", x, y, 0);
	await b.wait(`document.querySelector("[data-tiles-moving], [data-tiles-drop], [data-pane-ghost]") === null`);
}

it("moves a tile dragged by its tab, and stacks it only with Shift", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, tiles, key, shot }) => {
		await threeOpen(b, ids);
		await b.evaluate(`${FIELDS}[0].dataset.mine = "kept"`);
		const middle = async (id: WorkspaceId | undefined) => {
			const { x, y, width, height } = await b.box(`[data-tile="${id}"]`);
			return { x: x + width / 2, y: y + height / 2 };
		};
		const tab = async (id: WorkspaceId | undefined) => {
			const { x, y, width, height } = await b.box(tabOf(id));
			return { x: x + width - 4, y: y + height / 2 };
		};
		// Along the row of tabs, and into the middle of a chat: its place.
		await dragTab(b, ids.Alpha, await tab(ids.Beta), "place", { seen: async () => void (await shot("move")) });
		await names(b, "Beta,Alpha,Gamma");
		await dragTab(b, ids.Gamma, await middle(ids.Beta), "place");
		await names(b, "Gamma,Beta,Alpha");
		// The row past its last tab is the tile's as well, and so is a little below it.
		const far = await b.box(`[data-tile="${ids.Alpha}"]`);
		await dragTab(b, ids.Gamma, { x: far.x + far.width - 30, y: (await tab(ids.Alpha)).y }, "place");
		await names(b, "Beta,Alpha,Gamma");
		const alpha = await b.box(`[data-tile="${ids.Alpha}"]`);
		await dragTab(b, ids.Gamma, { x: alpha.x + 60, y: alpha.y + 12 }, "place");
		await names(b, "Beta,Gamma,Alpha");
		assert.equal(await b.evaluate(USED), "Gamma", "the one in use stays it");
		assert.equal(await b.evaluate(`document.querySelector("[data-tiles]").dataset.tiles`), "columns");
		// On itself, and beside the one it is beside already: nothing.
		await dragTab(b, ids.Beta, await middle(ids.Beta), undefined);
		const next = await b.box(`[data-tile="${ids.Gamma}"]`);
		await dragTab(b, ids.Beta, { x: next.x + 20, y: 600 }, undefined);
		await names(b, "Beta,Gamma,Alpha");
		// Around a tile: that side.
		await dragTab(b, ids.Beta, { x: next.x + next.width - 20, y: 600 }, "right");
		await names(b, "Gamma,Beta,Alpha");
		// Escape calls it off, and the release after it shows nothing.
		const onto = await middle(ids.Gamma);
		await dragTab(b, ids.Alpha, onto, "place", {
			seen: async () => {
				await key("Escape", "Escape");
				await b.wait(`document.querySelector("[data-tiles-moving]") === null`);
			},
		});
		await names(b, "Gamma,Beta,Alpha");

		// Shift, also pressed on the way: among its tabs. There, tabs are put in order without it.
		await dragTab(b, ids.Alpha, await middle(ids.Beta), "place", {
			seen: async () => {
				await b.call("Input.dispatchKeyEvent", {
					type: "keyDown",
					key: "Shift",
					code: "ShiftLeft",
					modifiers: SHIFT,
				});
				await b.wait(drops("tabs"));
				await shot("stack");
				await b.call("Input.dispatchKeyEvent", { type: "keyUp", key: "Shift", code: "ShiftLeft" });
				await b.wait(drops("place"));
			},
		});
		await names(b, "Gamma,Alpha,Beta");
		await dragTab(b, ids.Alpha, await middle(ids.Beta), "tabs", { modifiers: SHIFT });
		await names(b, "Gamma,Beta+Alpha");
		const beta = await b.box(tabOf(ids.Beta));
		await dragTab(b, ids.Alpha, { x: beta.x + 4, y: beta.y + 10 }, "order", {
			seen: async () => void (await shot("order")),
		});
		await names(b, "Gamma,Alpha+Beta");
		// Out again.
		await dragTab(b, ids.Alpha, await middle(ids.Gamma), "place");
		await names(b, "Alpha,Gamma,Beta");
		const widths = (await tiles()).map((one) => one.width);
		assert.ok(Math.max(...widths) - Math.min(...widths) <= 2, `${widths}`);
		assert.equal(await b.evaluate(`document.querySelectorAll('[data-mine="kept"]').length`), 1, "never drawn anew");

		// A press that doesn't move is a click, also right after a drag.
		await b.click(`${tabOf(ids.Beta)} [data-pane-title]`);
		await b.wait(`${USED} === "Beta"`);
	});
});

it("keeps the layout as tiles are dragged in it, a chat not started too", { skip: BROWSER_SKIP }, async () => {
	await onTiles({ ...DESKTOP, width: 1440, height: 860 }, async ({ b, ids, shot }) => {
		await threeOpen(b, ids);
		await newBeside(b);
		await names(b, "Alpha,Beta,Gamma,New chat");
		await layOut(b, "grid");
		const alpha = await b.box(`[data-tile="${ids.Alpha}"]`);
		const onto = { x: alpha.x + alpha.width / 2, y: alpha.y + alpha.height / 2 };
		await dragTab(b, ids.project, onto, "place", { kind: "new", seen: async () => void (await shot("grid-move")) });
		await names(b, "New chat,Alpha,Beta,Gamma");
		await b.wait(`document.querySelector("[data-tiles=grid]") !== null`);
	});
});

it("adds a chat's diff, a new chat and a saved set from the command menu", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, shot }) => {
		await threeOpen(b, ids);
		const choose = (button: string, query: string, title: string) =>
			pick(b, button, query, title, async () => void (await shot(`menu-${query}`)));
		await choose(SAVED, "three", "Save these tiles as");
		await choose(ADD, "Changes", "Changes");
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma");
		// What is at the top of the Pi is listed from any project.
		await choose(ADD, "Roadmap", "Roadmap");
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma,Roadmap");
		await b.click(`[data-pane-close="thing:${ids.roadmap}"]`);
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma");
		await choose(ADD, "Terminals", "Terminals");
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma,Terminals · Gamma");
		await shot("parts");
		await choose(SAVED, "three", "three");
		await names(b, "Alpha,Beta,Gamma");

		await newBeside(b);
		await names(b, "Alpha,Beta,Gamma,New chat");
		await b.wait(`document.querySelector('[data-tile="new"] [data-message]') !== null`);
		await shot("new-chat");
		assert.equal(
			await b.evaluate(`document.querySelector('[data-tile="new"]').textContent.includes("Webshop")`),
			true,
		);
	});
});

it("holds a document and a widget between the chats", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, shot }) => {
		await threeOpen(b, ids);
		for (const id of [ids.plan, ids.clock]) {
			await b.wait(`document.querySelector('[data-coding-thing="${id}"]') !== null`);
			await beside(b, `[data-coding-thing="${id}"]`);
			await b.wait(`document.querySelector('[data-tile="${id}"]') !== null`);
		}
		await names(b, "Alpha,Beta,Gamma,Plan,Clock");
		await b.wait(`document.querySelector('[data-tile="${ids.plan}"]').textContent.includes("Ship the webshop")`);
		await b.wait(`document.querySelector('[data-tile="${ids.clock}"] iframe') !== null`);
		await b.evaluate(`document.querySelector('[data-tile="${ids.clock}"] iframe').dataset.mine = "kept"`);
		await shot("things");
		// Another tile comes and one goes: the widget's page goes on. (Another layout moves it, and it loads again.)
		await beside(b, rowOf(ids.Delta));
		await names(b, "Alpha,Beta,Gamma,Plan,Clock,Delta");
		await b.click(`[data-pane-close="session:${ids.Alpha}"]`);
		await names(b, "Beta,Gamma,Plan,Clock,Delta");
		assert.equal(await b.evaluate(`document.querySelectorAll('iframe[data-mine="kept"]').length`), 1);
	});
});

it("lets no message field that loads late take the words", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await threeOpen(b, ids);
		await b.click(`[data-tile="${ids.Gamma}"] [data-message]`);
		await pause(700);
		await loadsLate(b, ids.Alpha);
		assert.equal(await b.evaluate(TYPING_IN), ids.Gamma);
		assert.equal(await b.evaluate(USED), "Gamma");
		await b.click(`[data-tile="${ids.Beta}"] [data-message]`);
		assert.equal(await b.evaluate(TYPING_IN), ids.Beta);
		await b.wait(`${USED} === "Beta"`);
	});
});

it("keeps long chats at their newest message, and the place where someone reads", { skip: BROWSER_SKIP }, async () => {
	await onTiles(
		ULTRAWIDE,
		async ({ b, ids, shot, open }) => {
			await threeOpen(b, ids);
			for (const name of ["Alpha", "Beta", "Gamma"]) {
				await b.click(`[data-tile="${ids[name]}"] [data-message]`);
				await b.call("Input.insertText", { text: "go" });
				await b.enter();
				await b.wait(`/Answer \\d+\\.$/m.test(document.querySelector('[data-tile="${ids[name]}"]').innerText)`);
			}
			const below = () =>
				b.evaluate<number[]>(
					`[...document.querySelectorAll("[data-tiles] [data-transcript-scroller]")].map((one) => Math.round(one.scrollHeight - one.scrollTop - one.clientHeight))`,
				);
			const atEnd = async (when: string) => {
				await new Promise((resolve) => setTimeout(resolve, 1200));
				const left = await below();
				assert.equal(left.length, 3, when);
				assert.ok(
					left.every((each) => Math.abs(each) <= 2),
					`${when}: ${left} px below`,
				);
			};
			await atEnd("answered");
			await layOut(b, "main");
			await atEnd("another layout");
			await shot("long");
			await open(await b.evaluate<string>("location.pathname + location.search"));
			await b.wait(`${FIELDS}.length === 3`);
			await atEnd("loaded again");
			// Reading back up, the place read stays where it is.
			const first = `document.querySelector("[data-tiles] [data-transcript-scroller]")`;
			for (let step = 0; step < 12; step++) {
				await b.evaluate(`${first}.scrollBy(0, -700)`);
				await new Promise((resolve) => setTimeout(resolve, 60));
			}
			const heading = `[...${first}.querySelectorAll("[data-transcript-markdown] > * > *")].find((one) => one.getBoundingClientRect().top > 300)`;
			const at = await b.evaluate<string>(
				`${heading}.textContent + "@" + Math.round(${heading}.getBoundingClientRect().top)`,
			);
			await new Promise((resolve) => setTimeout(resolve, 600));
			assert.equal(
				await b.evaluate(`${heading}.textContent + "@" + Math.round(${heading}.getBoundingClientRect().top)`),
				at,
			);
		},
		{ long: true },
	);
});

it("shows one tile at a time on a phone", { skip: BROWSER_SKIP }, async () => {
	await onTiles(PHONE, async ({ b, ids, shot }) => {
		const drawer = '[aria-label="Projects and sessions"]';
		const closed = () => b.wait(`document.querySelector("[data-coding-drawer]") === null`);
		const row = async (name: string) => {
			await b.click(drawer);
			await b.wait(`document.querySelector("[data-coding-drawer]") !== null`);
			await b.wait(`document.querySelector('[data-coding-fold="${ids.project}"]') !== null`);
			await b.evaluate(
				`document.querySelector('[data-coding-fold="${ids.project}"][aria-expanded="false"]')?.click()`,
			);
			await b.wait(`document.querySelector('${rowOf(ids[name])}') !== null`);
			await pause(400);
		};
		await row("Alpha");
		await b.click(rowOf(ids.Alpha));
		await alone(b, ids.Alpha);
		await closed();
		await row("Beta");
		await b.evaluate(
			`document.querySelector('${rowOf(ids.Beta)}').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, altKey: true }))`,
		);
		await b.wait(`document.querySelector('[data-tiles] [data-tile="${ids.Beta}"]') !== null`);
		await closed();
		await b.wait(`document.querySelectorAll("[data-tiles] [data-tile]").length === 1`);
		await shot("phone");
		// A chat picked in the drawer takes its place, and the drawer closes.
		await row("Gamma");
		await b.click(rowOf(ids.Gamma));
		await b.wait(`document.querySelector('[data-tiles] [data-tile="${ids.Gamma}"]') !== null`);
		await closed();
	});
});

const BOXES = `${GROUPS}.map((one) => { const { left, top, width, height } = one.getBoundingClientRect(); return [left, top, width, height].map(Math.round).join(); }).join(" ")`;
const markOf = (id: WorkspaceId | undefined) =>
	`getComputedStyle(document.querySelector('${rowOf(id)}'), "::before").content`;

it("goes to a chat in the place of the one in use, and nothing else moves", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, key, shot }) => {
		await threeOpen(b, ids);
		await b.click(`[data-tile="${ids.Beta}"] [data-message]`);
		await b.wait(`${USED} === "Beta"`);
		const boxes = await b.evaluate(BOXES);
		await b.click(rowOf(ids.Delta));
		await names(b, "Alpha,Delta,Gamma");
		assert.equal(await b.evaluate(USED), "Delta");
		assert.equal(await b.evaluate(BOXES), boxes);
		// One that is open is only gone to.
		await b.click(rowOf(ids.Gamma));
		await b.wait(`${USED} === "Gamma"`);
		assert.equal(await b.evaluate(NAMES), "Alpha,Delta,Gamma");
		assert.equal(await b.evaluate(BOXES), boxes);

		// The sidebar says which are open, and which is in use.
		assert.match(await b.evaluate(markOf(ids.Alpha)), /open in a tile/);
		assert.match(await b.evaluate(markOf(ids.Gamma)), /in use/);
		assert.equal(await b.evaluate(markOf(ids.Beta)), "none");
		await shot("marks");

		// Filling the page it is a single chat's view: another one shows as large, open or not.
		const full = `${GROUPS}.find((one) => one.dataset.zoomed === "")?.querySelector('[data-pane-tab][aria-selected="true"], [data-pane-title]').textContent`;
		await key(";", "Semicolon", CTRL);
		await key("f", "KeyF");
		await b.wait(`${full} === "Gamma"`);
		await b.click(rowOf(ids.Alpha));
		await b.wait(`${full} === "Alpha"`);
		await b.click(rowOf(ids.Beta));
		await b.wait(`${full} === "Beta"`);
		await shot("full-other");
		await b.click(BAR("Show all tiles"));
		await names(b, "Beta,Delta,Gamma");
		assert.equal(await b.evaluate(BOXES), boxes);
	});
});

it("is Pi Roam's own page while one chat is open", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, key, open }) => {
		const chord = async (name: string, code: string) => {
			await key(";", "Semicolon", CTRL);
			await key(name, code);
		};
		// One after another, as ever; beside itself it is still one.
		await b.click(rowOf(ids.Alpha));
		await alone(b, ids.Alpha);
		await b.click(rowOf(ids.Beta));
		await alone(b, ids.Beta);
		await beside(b, rowOf(ids.Beta));
		await pause(400);
		await alone(b, ids.Beta);
		assert.match(await here(b), new RegExp(ids.Beta!));

		// Words not sent yet come along, there and back.
		await b.click("[data-message]");
		await b.call("Input.insertText", { text: "half a thought" });
		await pause(600);
		await beside(b, rowOf(ids.Gamma));
		await names(b, "Beta,Gamma");
		await b.wait(
			`document.querySelector('[data-tile="${ids.Beta}"] [data-message]')?.innerText === "half a thought"`,
		);
		await b.click(`[data-pane-close="session:${ids.Gamma}"]`);
		await alone(b, ids.Beta);
		await b.wait(`document.querySelector("[data-message]")?.innerText === "half a thought"`);
		assert.equal(await b.evaluate(markOf(ids.Beta)), "none");
		// A plain click is one chat's again.
		await b.click(rowOf(ids.Alpha));
		await alone(b, ids.Alpha);

		// All but one closed by key.
		await beside(b, rowOf(ids.Gamma));
		await beside(b, rowOf(ids.Delta));
		await names(b, "Alpha,Gamma,Delta");
		await chord("o", "KeyO");
		await alone(b, ids.Delta);

		// Gone elsewhere, the tiles are kept: a chat leads back to them, and the key does.
		await beside(b, rowOf(ids.Gamma));
		await names(b, "Delta,Gamma");
		const away = async (to: string) => {
			await b.click(to);
			await b.wait(`document.querySelector("[data-tiles]") === null`);
			await pause(300);
		};
		await away("a[data-coding-pi-mark]");
		await chord("t", "KeyT");
		await names(b, "Delta,Gamma");
		await away(rowOf(ids.project));
		assert.match(await b.evaluate(markOf(ids.Gamma)), /open in a tile/);
		await b.click(rowOf(ids.Alpha));
		await names(b, "Delta,Alpha");
		assert.equal(await b.evaluate(USED), "Alpha");

		// A chat one is led to by a link joins them too; Back shows the page that was there.
		await away(rowOf(ids.project));
		await b.evaluate(
			`{ const link = Object.assign(document.createElement("a"), { href: "/at/w/${ids.Beta}", textContent: "to Beta" }); document.querySelector("[data-coding-browse], [data-coding-rail]").append(link); link.click(); }`,
		);
		await names(b, "Delta,Beta");
		await open(await here(b));
		await names(b, "Delta,Beta");
	});
});

it("leaves a chat opened in another browser tab alone", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await threeOpen(b, ids);
		// As a Ctrl+click does: without what this tab keeps to itself.
		await b.evaluate(`void (window.two = window.open("/at/w/${ids.Delta}", "two", "noopener=no"))`);
		await b.wait(`two.document.querySelector('[data-coding-session="${ids.Delta}"]') !== null`);
		await b.evaluate(`two.sessionStorage.removeItem("nwyin.tiles.live")`);
		await b.evaluate("two.location.reload()");
		await pause(1500);
		await b.wait(`two.document.querySelector('[data-coding-session="${ids.Delta}"]') !== null`);
		assert.equal(await b.evaluate(`two.document.querySelector("[data-tiles]")`), null);
		await b.wait(`two.document.querySelector('${rowOf(ids.Beta)}') !== null`);
		await b.evaluate(`two.document.querySelector('${rowOf(ids.Beta)}').click()`);
		await b.wait(`two.document.querySelector('[data-coding-session="${ids.Beta}"]') !== null`);
		await pause(300);
		assert.equal(await b.evaluate(`two.document.querySelector("[data-tiles]")`), null);
		assert.equal(await b.evaluate(NAMES), "Alpha,Beta,Gamma");
		await b.evaluate("two.close()");
	});
});

it("goes Back to the chat that was there", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await b.click(rowOf(ids.Alpha));
		await alone(b, ids.Alpha);
		await b.click(rowOf(ids.Beta));
		await alone(b, ids.Beta);
		await beside(b, rowOf(ids.Gamma));
		await names(b, "Beta,Gamma");
		await b.evaluate("history.back()");
		await alone(b, ids.Beta);
		await pause(400);
		await alone(b, ids.Beta);
		await b.evaluate("history.back()");
		await alone(b, ids.Alpha);
		await b.evaluate("history.go(2)");
		await names(b, "Beta,Gamma");
	});
});

it("starts new chats beside, or in the place of the one in use", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, shot }) => {
		await b.click(rowOf(ids.Alpha));
		await alone(b, ids.Alpha);
		// Alt+click on New.
		await beside(b, "[data-coding-new]");
		await names(b, "Alpha,New chat");
		assert.equal(
			await b.evaluate(`document.querySelector('[data-tile="new"]').textContent.includes("Webshop")`),
			true,
		);
		// The sidebar's saved tiles: there once some are, and a press shows them.
		await b.click(rowOf(ids.Beta));
		await names(b, "Alpha,Beta");
		assert.equal(await b.evaluate(`document.querySelector("[data-tiles-saved-list]")`), null);
		await pick(b, SAVED, "pair", "Save these tiles as");
		await b.wait(`document.querySelector('[data-tiles-saved-set="pair"]') !== null`);
		await shot("saved");
		await b.click(`[data-pane-close="session:${ids.Alpha}"]`);
		await alone(b, ids.Beta);
		await b.click('[data-tiles-saved-set="pair"]');
		await names(b, "Alpha,Beta");
	});
});

it("opens a chat dragged to the band around one alone, and mentions it inside", { skip: BROWSER_SKIP }, async () => {
	await onTiles({ ...DESKTOP, width: 1280, height: 800 }, async ({ b, ids, shot }) => {
		await b.click(rowOf(ids.Alpha));
		await alone(b, ids.Alpha);
		await b.wait(`document.querySelector("[data-composer-field]") !== null`);
		await pause(500);
		const frame = `[data-coding-session="${ids.Alpha}"]`;
		const chat = await b.box(frame);
		const field = await b.box("[data-composer-field]");
		const middle = { x: chat.x + chat.width / 2, y: chat.y + chat.height / 2 };
		const inside = [middle, { ...middle, x: chat.x + 180 }, { x: field.x + 6, y: field.y + 6 }];
		for (const [at, point] of inside.entries()) {
			await dragRow(b, ids.Gamma, point, MENTIONS, async () => void (at === 0 && (await shot("mention-alone"))));
			await mentioned(b, frame, "Gamma", at + 1);
			await alone(b, ids.Alpha);
		}
		for (const [edge, x, order] of [
			["left", chat.x + 40, "Beta,Alpha"],
			["right", chat.x + chat.width - 40, "Alpha,Beta"],
		] as const) {
			await dragRow(b, ids.Beta, { ...middle, x }, drops(edge), async () => void (await shot(`drop-${edge}`)));
			await names(b, order);
			await b.click(`[data-pane-close="session:${ids.Beta}"]`);
			await alone(b, ids.Alpha);
			await b.wait(`document.querySelector("[data-composer-field]") !== null`);
		}
	});
});

it("fits a collapsed sidebar and a narrow window", { skip: BROWSER_SKIP }, async () => {
	await onTiles({ ...DESKTOP, width: 1280, height: 800 }, async ({ b, ids, shot }) => {
		await threeOpen(b, ids);
		await pause(400);
		await shot("laptop");
		await b.click("[data-coding-rail-collapse]");
		await b.wait(`document.querySelector("[data-coding-compact-top]") !== null`);
		await pause(400);
		await shot("collapsed");
		const covered = await b.evaluate<boolean>(
			`(() => { const boxes = [...document.querySelectorAll("[data-tiles-controls] button, [data-pane-tab]")].filter((one) => one.checkVisibility()).map((one) => one.getBoundingClientRect()); return boxes.some((a, i) => boxes.some((z, j) => i < j && a.left < z.right - 1 && z.left < a.right - 1 && a.top < z.bottom - 1 && z.top < a.bottom - 1)); })()`,
		);
		assert.equal(covered, false, "no control lies over a tab");
	});
});

it("keeps the keyboard where it was over a reload, in any tile", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, open }) => {
		await threeOpen(b, ids);
		// A tile without a message field is in use: every chat's field takes the focus as it loads.
		await beside(b, `[data-coding-thing="${ids.plan}"]`);
		await names(b, "Alpha,Beta,Gamma,Plan");
		const address = await here(b);
		for (let load = 0; load < 3; load++) {
			await open(address);
			await b.wait(`${FIELDS}.length === 3`);
			await pause(700);
			assert.equal(await b.evaluate(USED), "Plan");
			assert.ok([undefined, null, ids.plan].includes(await b.evaluate(TYPING_IN)), "no chat took the keyboard");
		}
	});
});

it("follows Tab, a jump of a screen reader and a press inside a widget", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, key }) => {
		await threeOpen(b, ids);
		await beside(b, `[data-coding-thing="${ids.clock}"]`);
		await b.wait(`document.querySelector('[data-tile="${ids.clock}"] iframe') !== null`);
		await b.click(`[data-tile="${ids.Alpha}"] [data-message]`);
		await b.wait(`${USED} === "Alpha"`);
		await pause(700);

		// A field that loads late right after a Tab: the Tab was for the move it made, not for this one.
		await key("Tab", "Tab", SHIFT);
		await key("Tab", "Tab");
		assert.equal(await b.evaluate(TYPING_IN), ids.Alpha);
		await loadsLate(b, ids.Beta);
		assert.equal(await b.evaluate(TYPING_IN), ids.Alpha);

		// Shift+Tab from behind the tiles goes into the last one: its widget has a button, else Chrome passes it by.
		await b.evaluate(
			`document.body.append(Object.assign(document.createElement("button"), { id: "behind" })); document.getElementById("behind").focus()`,
		);
		await key("Tab", "Tab", SHIFT);
		await b.evaluate(`document.getElementById("behind").remove()`);
		await b.wait(`${USED} === "Clock"`);

		// A screen reader moves the focus without a key or a press the page sees.
		await b.evaluate(`document.querySelector('[data-tile="${ids.Gamma}"] button').focus()`);
		await b.wait(`${USED} === "Gamma"`);
		await pause(3100);
		await b.evaluate(`document.querySelector('[data-tile="${ids.Beta}"] [data-message]').focus()`);
		await b.wait(`${USED} === "Beta"`);

		await b.click(`[data-tile="${ids.clock}"] iframe`);
		await b.wait(`${USED} === "Clock"`);
	});
});

it("closes the tab that shows, not the one it was dropped on", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, key }) => {
		await threeOpen(b, ids);
		const onto = await b.box(tabOf(ids.Gamma));
		const end = { x: onto.x + onto.width - 4, y: onto.y + onto.height / 2 };
		await dragTab(b, ids.Alpha, end, "tabs", { modifiers: SHIFT });
		await names(b, "Beta,Gamma+Alpha");
		await key(";", "Semicolon", CTRL);
		await key("w", "KeyW");
		await names(b, "Beta,Gamma");
	});
});

it("keeps one unsent chat per project", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await b.click(rowOf(ids.Alpha));
		await alone(b, ids.Alpha);
		await newBeside(b);
		await names(b, "Alpha,New chat");
		await b.click('[data-tile="new"] [data-message]');
		await b.call("Input.insertText", { text: "half a thought" });
		await newBeside(b);
		await b.click(rowOf(ids.Alpha));
		await newBeside(b);
		await pause(300);
		assert.equal(await b.evaluate(NAMES), "Alpha,New chat");
		assert.equal(
			await b.evaluate(`document.querySelector('[data-tile="new"] [data-message]').innerText`),
			"half a thought",
		);
	});
});

/** A plugin with a side view that throws and one that never loads. Written out, as no plugin may lie inside another. */
const BROKEN = "nwyin.tiles-test-broken";
const BROKEN_WEB = `import { defineFacet, plugin, Translations } from "@earendil-works/pi-roam/v1";
import { TerminalIcon, plugin as webPlugin } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
const messages = plugin("${BROKEN}").messages({ en: { throws: "Throwing view", waits: "Waiting view" } });
const web = webPlugin("${BROKEN}");
const never = new Promise(() => {});
const views = { throws: () => { throw new Error("the throwing view threw"); }, waits: () => { throw never; } };
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(SessionParts, ["throws", "waits"].map((name) =>
		sidePart({ token: web.sidePart(name), title: messages.message(name), icon: TerminalIcon, component: views[name] })));
});
`;

async function brokenPlugin(): Promise<string> {
	const folder = await mkdtemp(join(tmpdir(), "tiles-broken-"));
	const manifest = {
		name: BROKEN,
		version: "0.1.0",
		title: "Broken",
		description: "Broken.",
		requires: ["pi.transcript"],
	};
	await writeFile(join(folder, "plugin.json"), JSON.stringify(manifest));
	await writeFile(join(folder, "web.js"), BROKEN_WEB);
	return folder;
}

it("goes on beside a view that throws and one that never loads", { skip: BROWSER_SKIP }, async () => {
	const broken = await brokenPlugin();
	after(() => rm(broken, { recursive: true }));
	await onTiles(
		ULTRAWIDE,
		async ({ b, ids, open, shot }) => {
			await threeOpen(b, ids);
			await pick(b, ADD, "Throwing", "Throwing view");
			await b.wait(`document.querySelector("[data-tile-failed]") !== null`);
			await b.click(rowOf(ids.Alpha));
			await pick(b, ADD, "Waiting", "Waiting view");
			const all = "Alpha,Beta,Gamma,Throwing view · Gamma,Waiting view · Alpha";
			await names(b, all);
			await shot("broken");
			await open(await here(b));
			await names(b, all);
			await b.wait(`${FIELDS}.length === 3`);
			for (const [part, session] of [
				["throws", ids.Gamma],
				["waits", ids.Alpha],
			])
				await b.click(`[data-pane-close="part:${session}:${BROKEN}.${part}"]`);
			await names(b, "Alpha,Beta,Gamma");
			await b.click(`[data-tile="${ids.Alpha}"] [data-message]`);
			await b.call("Input.insertText", { text: "still here" });
			await b.wait(`document.querySelector('[data-tile="${ids.Alpha}"] [data-message]').innerText === "still here"`);
		},
		{ beside: [broken], errors: ["the throwing view threw"] },
	);
});

it(
	"types a name into the saved tiles, not into the chat, once the menu that led there is gone",
	{ skip: BROWSER_SKIP },
	async () => {
		await onTiles(ULTRAWIDE, async ({ b, ids }) => {
			await threeOpen(b, ids);
			await b.click("[data-tiles-layouts]");
			// As a hand is: the menu is all there, so it fades out while the names already have the keyboard.
			await b.wait(`document.querySelector('[role="menu"]') !== null`);
			await b.wait(`getComputedStyle(document.querySelector('[role="menu"]')).opacity === "1"`);
			await b.click("[data-tiles-saved]");
			const typing = `document.activeElement.closest('[role="dialog"]') !== null`;
			await b.wait(typing);
			await b.wait(`document.querySelector('[role="menu"]') === null`);
			await pause(100);
			assert.ok(await b.evaluate(typing));
			await b.call("Input.insertText", { text: "pair" });
			await b.wait(`document.querySelector('[role="dialog"]').textContent.includes("Save these tiles as")`);
			assert.equal(await b.evaluate(`${FIELDS}.map((one) => one.textContent).join("")`), "");
		});
	},
);

it("shares saved tiles between browser tabs, and says when they weren't stored", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, tiles, open }) => {
		await threeOpen(b, ids);
		const save = (name: string) => pick(b, SAVED, name, "Save these tiles as");
		const stored = (slot: string) =>
			`JSON.parse(Object.entries(localStorage).find(([key]) => key.includes("nwyin.tiles.${slot}"))[1]).value`;
		const saved = `${stored("saved")}.map((one) => one.name).join()`;
		await save("first");
		await b.evaluate(`void (window.two = window.open(location.href, "two"))`);
		await b.wait(`two.document.querySelectorAll("[data-tiles] [data-message]").length === 3`);
		await beside(b, rowOf(ids.Delta));
		await names(b, "Alpha,Beta,Gamma,Delta");
		await save("later");
		// The other tab forgets one: it knows of the newer one, and leaves it.
		await b.evaluate(`two.document.querySelector("[data-tiles-saved-list] button").click()`);
		const forget = `[...two.document.querySelectorAll('[role="menuitem"]')].find((one) => one.textContent === "Forget")`;
		await b.wait(`${forget} !== undefined`);
		await b.wait(`two.document.querySelectorAll("[data-tiles-saved-set]").length === 2`);
		await b.evaluate(`${forget}.click()`);
		await b.wait(`${saved} === "later"`);
		// Its window changing size writes nothing over what is open here.
		await b.evaluate(`two.document.querySelector("[data-tiles]").style.width = "85%"`);
		await pause(300);
		assert.equal(await b.evaluate(`Object.keys(${stored("desk")}.tiles).length`), 4);
		await b.evaluate("two.close()");

		await b.size({ ...ULTRAWIDE, width: 1500, height: 1000 });
		await b.click(`[data-pane-close="session:${ids.Delta}"]`);
		await pick(b, SAVED, "later", "later");
		await b.wait(`${GROUPS}.length === 4`);
		await pause(300);
		assert.ok(
			(await tiles()).every(({ width }) => width >= 319),
			"laid out for this window",
		);

		await b.evaluate(
			`{ const write = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key.includes("nwyin.tiles.saved")) throw new DOMException("full", "QuotaExceededError"); write.call(this, key, value); }; }`,
		);
		await save("lost");
		await b.wait(`document.querySelector("[data-tiles]").textContent.includes("didn't store your saved tiles")`);
		await open(await here(b));
		await b.wait(`${GROUPS}.length === 4`);
		assert.equal(await b.evaluate(saved), "later");
	});
});

it("leads to a session's own documents, and closes what is deleted", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, store, by }) => {
		const document = {
			kind: DocumentKind.name,
			workspace: ids.Alpha!,
			name: "Note",
			input: { markdown: "# Note" },
			by,
		};
		await store.make(document as never, context);
		await threeOpen(b, ids);
		await b.wait(
			`document.querySelector('[data-tile="${ids.Alpha}"] [data-coding-things]')?.checkVisibility() === true`,
		);
		await pick(b, ADD, "Plan", "Plan");
		await names(b, "Alpha,Beta,Gamma,Plan");
		await store.removeWorkspace({ workspace: ids.Beta! }, context);
		await names(b, "Alpha,Gamma,Plan");
		await store.remove({ workspace: ids.project!, thing: ids.plan as never }, context);
		await names(b, "Alpha,Gamma");
	});
});

it("closes the chats of an archived project, not what lives above it", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, store }) => {
		await threeOpen(b, ids);
		await pick(b, ADD, "Plan", "Plan");
		// Listed in the project, as it comes down to it.
		await pick(b, ADD, "Roadmap", "Roadmap");
		await b.click(`[data-pane-tab="session:${ids.Alpha}"]`);
		await newBeside(b);
		await names(b, "Alpha,Beta,Gamma,Plan,Roadmap,New chat");
		await b.click('[data-tile="new"] [data-message]');
		await b.call("Input.insertText", { text: "half a thought" });
		const archive = (archived: boolean) =>
			store.setArchived({ workspace: ids.project!, parent: ids.pi!, archived }, context);
		await archive(true);
		// One is left: its own page.
		await b.wait(`document.querySelector("[data-tiles]") === null`);
		await b.wait(`document.querySelector("[data-coding-hosted-view]")?.textContent.includes("Roadmap")`);

		// The unsent words were kept for the project.
		await archive(false);
		await b.wait(`document.querySelector('${rowOf(ids.Alpha)}') !== null`);
		await beside(b, rowOf(ids.Alpha));
		await names(b, "Roadmap,Alpha");
		await b.wait(`document.querySelector('${BAR(ADD)}') !== null`);
		await pause(500);
		await newBeside(b);
		await names(b, "Roadmap,Alpha,New chat");
		await b.wait(`document.querySelector('[data-tile="new"] [data-message]')?.innerText === "half a thought"`);
	});
});

it("starts a chat in a tile that stays", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await threeOpen(b, ids);
		await newBeside(b);
		await names(b, "Alpha,Beta,Gamma,New chat");
		await b.click('[data-tile="new"] [data-message]');
		await b.call("Input.insertText", { text: "hello" });
		await b.enter();
		await b.wait(`document.querySelector('[data-tile="new"]') === null`);
		await pause(1000);
		assert.equal(await b.evaluate(`${GROUPS}.length`), 4);
	});
});

it("keeps the tiles when the sign-in ends", { skip: BROWSER_SKIP }, async () => {
	const stored = `Object.entries(localStorage).find(([key]) => key.includes("nwyin.tiles.desk"))?.[1]`;
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await threeOpen(b, ids);
		await b.wait(`${stored}.includes("${ids.Gamma}")`);
		// As from another device: this page isn't told, everything it holds is refused.
		const status = await b.evaluate<number>(
			`fetch("${SIGN_OUT_PATH}", { method: "POST", headers: { Authorization: "Bearer " + sessionStorage.getItem("${PAGE_SIGN_IN_STORAGE}") } }).then((reply) => reply.status)`,
		);
		assert.equal(status, 204);
		await pause(3000);
		for (const name of ["Alpha", "Beta", "Gamma"])
			assert.equal(await b.evaluate(`${stored}.includes("session:${ids[name]}")`), true, name);
	});
});

it("closes a chat's tiles once it is archived, here or elsewhere", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, store, open }) => {
		await threeOpen(b, ids);
		await pick(b, SAVED, "three", "Save these tiles as");
		await pick(b, ADD, "Changes", "Changes");
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma");
		await b.click(`[data-tile="${ids.Alpha}"] [data-message]`);
		await b.call("Input.insertText", { text: "half a" });

		// From the sidebar's own menu: its chat and its side view go, and the keyboard stays where it was.
		await b.evaluate(
			`document.querySelector('${rowOf(ids.Gamma)}').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 80, clientY: 300 }))`,
		);
		const item = `[...document.querySelectorAll('[role="menuitem"]')].find((one) => one.textContent === "Archive")`;
		await b.wait(`${item} !== undefined`);
		await b.evaluate(`${item}.click()`);
		await names(b, "Alpha,Beta");
		assert.equal(await b.evaluate(USED), "Alpha");
		assert.equal(
			await b.evaluate(`document.querySelector('[data-tile="${ids.Alpha}"] [data-message]').textContent`),
			"half a",
		);

		// By an agent, or on another device: one is left, on its own page with its words.
		const archive = (name: string, archived: boolean) =>
			store.setArchived({ workspace: ids[name]!, parent: ids.project!, archived }, context);
		await archive("Beta", true);
		await alone(b, ids.Alpha);
		await b.wait(`document.querySelector("[data-message]")?.textContent === "half a"`);

		// While the tiles are away.
		await beside(b, rowOf(ids.Delta));
		await names(b, "Alpha,Delta");
		const tiles = await here(b);
		await open("/?app=pi.coding.app");
		await b.wait(`document.querySelector("[data-coding-start-composer]") !== null`);
		await archive("Delta", true);
		await open(tiles);
		await alone(b, ids.Alpha);

		// One brought back stays closed until it is opened; a saved set has it again.
		await archive("Beta", false);
		await b.wait(`document.querySelector('${rowOf(ids.Beta)}') !== null`);
		await b.click('[data-tiles-saved-set="three"]');
		await names(b, "Alpha,Beta");
	});
});

it("opens another plugin's rows as tiles, and leaves clicks for a new tab alone", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await threeOpen(b, ids);
		// Marked as Pi Roam marks its own.
		await b.evaluate(
			`document.body.insertAdjacentHTML("beforeend", '<a id="row" href="#" data-coding-row="${ids.Delta}">Delta</a>')`,
		);
		const click = (init: string) =>
			b.evaluate<boolean>(
				`document.getElementById("row").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ${init} }))`,
			);
		await b.evaluate(
			`document.getElementById("row").addEventListener("click", (event) => { window.reached = (window.reached ?? 0) + 1; event.preventDefault(); })`,
		);
		await click("ctrlKey: true");
		await click("metaKey: true");
		await click("shiftKey: true");
		assert.equal(await b.evaluate("window.reached"), 3);
		assert.equal(await b.evaluate(NAMES), "Alpha,Beta,Gamma");
		await click("");
		await names(b, "Alpha,Beta,Delta");
		await b.evaluate(`document.getElementById("row").dataset.codingRow = "${ids.Gamma}"`);
		await click("altKey: true");
		await names(b, "Alpha,Beta,Delta,Gamma");
		assert.equal(await b.evaluate("window.reached"), 3);
	});
});

it("says on a tab, in words too, that its chat needs an answer", { skip: BROWSER_SKIP }, async () => {
	const code = 'await tools.pi__things__workspace__ask({ question: "Which colour?", choices: ["Red", "Blue"] });';
	await onTiles(
		ULTRAWIDE,
		async ({ b, ids, shot }) => {
			await threeOpen(b, ids);
			await b.click(`[data-tile="${ids.Alpha}"] [data-message]`);
			await b.call("Input.insertText", { text: "ask me" });
			await b.enter();
			await names(b, "Alpha (needs you),Beta,Gamma");
			await b.wait(`document.querySelectorAll("[data-tile-needs-you]").length === 1`);
			await shot("needs-you");
			const button = (text: string) =>
				`[...document.querySelectorAll('[data-tile="${ids.Alpha}"] button, [data-tile="${ids.Alpha}"] label')].find((one) => one.textContent.trim() === "${text}")`;
			await b.evaluate(`${button("Blue")}.click()`);
			await b.evaluate(`${button("Submit")}?.click()`);
			await names(b, "Alpha,Beta,Gamma");
		},
		{ first: [callAnswer("codemode", { code })] },
	);
});
