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
			await b.wait(`document.querySelector("[data-tiles-open]") !== null`);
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

const BAR = (label: string) => `[data-tiles-bar] [aria-label="${label}"]`;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Picks what `title` is part of in the menu behind `button`, found by typing `query`. */
async function pick(b: Browser, button: string, query: string, title: string, seen = async () => {}) {
	await b.click(BAR(button));
	await b.wait(`document.activeElement.matches('input[role="combobox"], [role="dialog"] input')`);
	await b.call("Input.insertText", { text: query });
	const found = `[...document.querySelectorAll('[role="option"]')].find((one) => one.textContent.includes("${title}"))`;
	await b.wait(`${found} !== undefined`);
	await seen();
	await b.evaluate(`${found}.click()`);
	await b.wait(`document.querySelector('[role="option"]') === null`);
}

const here = (b: Browser) => b.evaluate<string>("location.pathname + location.search");
/** The tile the keyboard is in. */
const TYPING_IN = `document.activeElement.closest("[data-tile]")?.dataset.tile`;

/** As a message field does once its chat has loaded: one the page has not seen yet takes the focus. */
const loadsLate = (b: Browser, id: WorkspaceId | undefined) =>
	b.evaluate(
		`{ const field = document.createElement("textarea"); document.querySelector('[data-tile="${id}"]').append(field); field.focus(); field.remove(); }`,
	);

async function threeOpen(b: Browser, ids: Readonly<Record<string, WorkspaceId>>) {
	await b.click("[data-tiles-open]");
	await b.wait(`document.querySelector("[data-tiles]") !== null`);
	for (const name of ["Alpha", "Beta", "Gamma"]) {
		await b.click(rowOf(ids[name]));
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
		await b.click("[data-tiles-open]");
		await b.wait(`document.querySelector("[data-tiles]") !== null`);
		await shot("empty");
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
		await b.click('[data-tiles-layout="main"]');
		await b.wait(`document.querySelector("[data-tiles=main]") !== null`);
		const main = await tiles();
		assert.equal(main[1]!.left, main[2]!.left);
		assert.ok(main[0]!.width > main[1]!.width);
		await shot("main");
		await b.click('[data-tiles-layout="columns"]');
		await b.wait(`document.querySelector("[data-tiles=columns]") !== null`);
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

it("takes a chat dragged from the sidebar beside a tile, or in its place", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, tiles, shot }) => {
		await threeOpen(b, ids);
		const [, beta] = await tiles();
		const name = `${rowOf(ids.Delta)} [data-coding-row-name]`;
		await b.drag(name, beta!.left + 40, 600, async () => {
			// The browser tells the page of a drag's last move with the next one.
			for (const x of [41, 40])
				await b.call("Input.dispatchMouseEvent", {
					type: "mouseMoved",
					x: beta!.left + x,
					y: 600,
					button: "left",
					buttons: 1,
				});
			await b.wait(`document.querySelector('[data-tiles-drop="left"]') !== null`);
			await shot("drop");
		});
		await names(b, "Alpha,Delta,Beta,Gamma");
		const gamma = (await tiles())[3]!;
		await b.drag(`${rowOf(ids.Delta)} [data-coding-row-name]`, gamma.left + gamma.width / 2, 600);
		await names(b, "Alpha,Beta,Delta");
		// On a message it is the mention it always was.
		const field = await b.box(`[data-tile="${ids.Alpha}"] [data-message]`);
		await b.drag(`${rowOf(ids.Gamma)} [data-coding-row-name]`, field.x + field.width / 2, field.y + field.height / 2);
		await b.wait(`${FIELDS}[0].textContent.includes("Gamma")`);
		await shot("dropped");
		assert.equal(await b.evaluate(NAMES), "Alpha,Beta,Delta");
		assert.equal(await b.evaluate(`document.querySelector("[data-tiles-drop]")`), null);
	});
});

it("adds a chat's diff, a new chat and a saved set from the command menu", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, shot }) => {
		await threeOpen(b, ids);
		const choose = (button: string, query: string, title: string) =>
			pick(b, button, query, title, async () => void (await shot(`menu-${query}`)));
		await choose("Saved tiles…", "three", "Save these tiles as");
		await choose("Add a tile…", "Changes", "Changes");
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma");
		// What is at the top of the Pi is listed from any project.
		await choose("Add a tile…", "Roadmap", "Roadmap");
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma,Roadmap");
		await b.click(`[data-pane-close="thing:${ids.roadmap}"]`);
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma");
		await choose("Add a tile…", "Terminals", "Terminals");
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma,Terminals · Gamma");
		await shot("parts");
		await choose("Saved tiles…", "three", "three");
		await names(b, "Alpha,Beta,Gamma");

		await b.evaluate(
			`[...document.querySelectorAll("[data-tiles-bar] button")].find((one) => one.getAttribute("aria-label") === "New chat in a tile").click()`,
		);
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
			await b.click(`[data-coding-thing="${id}"]`);
			await b.wait(`document.querySelector('[data-tile="${id}"]') !== null`);
		}
		await names(b, "Alpha,Beta,Gamma,Plan,Clock");
		await b.wait(`document.querySelector('[data-tile="${ids.plan}"]').textContent.includes("Ship the webshop")`);
		await b.wait(`document.querySelector('[data-tile="${ids.clock}"] iframe') !== null`);
		await b.evaluate(`document.querySelector('[data-tile="${ids.clock}"] iframe').dataset.mine = "kept"`);
		await shot("things");
		// Another tile comes and one goes: the widget's page goes on. (Another layout moves it, and it loads again.)
		await b.click(rowOf(ids.Delta));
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
			await b.click('[data-tiles-layout="main"]');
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
		await b.click(drawer);
		await b.click("[data-tiles-open]");
		await b.wait(`document.querySelector("[data-tiles]") !== null`);
		await b.wait(`document.querySelector("[data-coding-drawer]") === null`);
		for (const name of ["Alpha", "Beta"]) {
			await b.click('[data-tiles-bar] [aria-label="Add a tile…"]');
			const found = `[...document.querySelectorAll('[role="option"]')].find((one) => one.textContent.includes("${name}"))`;
			await b.wait(`${found} !== undefined`);
			await b.evaluate(`${found}.click()`);
			await b.wait(`document.querySelector('[data-tile="${ids[name]}"]') !== null`);
		}
		await b.wait(`document.querySelectorAll("[data-tiles] [data-tile]").length === 1`);
		await shot("phone");
	});
});

it("opens a chat alone as ever: from elsewhere, or with Alt", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await b.click(rowOf(ids.Beta));
		await b.wait(`document.querySelector('[data-coding-session="${ids.Beta}"]') !== null`);
		assert.equal(await b.evaluate(`document.querySelector("[data-tiles]")`), null);
		await b.evaluate(
			`document.querySelector('${rowOf(ids.Delta)}').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 80, clientY: 300 }))`,
		);
		const item = `[...document.querySelectorAll('[role="menuitem"]')].find((one) => one.textContent === "Open in tiles")`;
		await b.wait(`${item} !== undefined`);
		await b.evaluate(`${item}.click()`);
		await names(b, "Delta");
		await b.evaluate(
			`document.querySelector('${rowOf(ids.Alpha)}').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, altKey: true }))`,
		);
		await b.wait(`document.querySelector('[data-coding-session="${ids.Alpha}"]') !== null`);
		assert.equal(await b.evaluate(`document.querySelector("[data-tiles]")`), null);
	});
});

it("keeps the keyboard where it was over a reload, in any tile", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, open }) => {
		await threeOpen(b, ids);
		// A tile without a message field is in use: every chat's field takes the focus as it loads.
		await b.click(`[data-coding-thing="${ids.plan}"]`);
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
		await b.click(`[data-coding-thing="${ids.clock}"]`);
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
		const tab = (name: string) => `[data-pane-tab="session:${ids[name]}"]`;
		const onto = await b.box(tab("Gamma"));
		await b.drag(tab("Alpha"), onto.x + onto.width - 4, onto.y + onto.height / 2);
		await names(b, "Beta,Gamma+Alpha");
		await key(";", "Semicolon", CTRL);
		await key("w", "KeyW");
		await names(b, "Beta,Gamma");
	});
});

it("keeps one unsent chat per project", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await b.click("[data-tiles-open]");
		await b.wait(`document.querySelector("[data-tiles]") !== null`);
		await b.click(rowOf(ids.Alpha));
		await names(b, "Alpha");
		await pause(500);
		await b.click(BAR("New chat in a tile"));
		await names(b, "Alpha,New chat");
		await b.click('[data-tile="new"] [data-message]');
		await b.call("Input.insertText", { text: "half a thought" });
		await b.click(BAR("New chat in a tile"));
		await b.click(rowOf(ids.Alpha));
		await b.click(BAR("New chat in a tile"));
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
			await pick(b, "Add a tile…", "Throwing", "Throwing view");
			await b.wait(`document.querySelector("[data-tile-failed]") !== null`);
			await b.click(rowOf(ids.Alpha));
			await pick(b, "Add a tile…", "Waiting", "Waiting view");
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

it("shares saved tiles between browser tabs, and says when they weren't stored", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids, tiles, open }) => {
		await threeOpen(b, ids);
		const save = (name: string) => pick(b, "Saved tiles…", name, "Save these tiles as");
		const stored = (slot: string) =>
			`JSON.parse(Object.entries(localStorage).find(([key]) => key.includes("nwyin.tiles.${slot}"))[1]).value`;
		const saved = `${stored("saved")}.map((one) => one.name).join()`;
		await save("first");
		await b.evaluate(`void (window.two = window.open(location.href, "two"))`);
		await b.wait(`two.document.querySelectorAll("[data-tiles] [data-message]").length === 3`);
		await b.click(rowOf(ids.Delta));
		await names(b, "Alpha,Beta,Gamma,Delta");
		await save("later");
		// The other tab forgets one: it knows of the newer one, and leaves it.
		await b.evaluate(`two.document.querySelector('${BAR("Saved tiles…")}').click()`);
		const options = `[...two.document.querySelectorAll('[role="option"]')]`;
		await b.wait(`${options}.filter((one) => one.textContent.startsWith("later")).length === 2`);
		await b.evaluate(`${options}.findLast((one) => one.textContent === "first").click()`);
		await b.wait(`${saved} === "later"`);
		// Its window changing size writes nothing over what is open here.
		await b.evaluate(`two.document.querySelector("[data-tiles]").style.width = "85%"`);
		await pause(300);
		assert.equal(await b.evaluate(`Object.keys(${stored("desk")}.tiles).length`), 4);
		await b.evaluate("two.close()");

		await b.size({ ...ULTRAWIDE, width: 1500, height: 1000 });
		await b.click(`[data-pane-close="session:${ids.Delta}"]`);
		await pick(b, "Saved tiles…", "later", "later");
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
		await pick(b, "Add a tile…", "Plan", "Plan");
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
		await pick(b, "Add a tile…", "Plan", "Plan");
		// Listed in the project, as it comes down to it.
		await pick(b, "Add a tile…", "Roadmap", "Roadmap");
		await b.click(`[data-pane-tab="session:${ids.Alpha}"]`);
		await b.click(BAR("New chat in a tile"));
		await names(b, "Alpha,Beta,Gamma,Plan,Roadmap,New chat");
		await b.click('[data-tile="new"] [data-message]');
		await b.call("Input.insertText", { text: "half a thought" });
		const archive = (archived: boolean) =>
			store.setArchived({ workspace: ids.project!, parent: ids.pi!, archived }, context);
		await archive(true);
		await names(b, "Roadmap");
		await b.wait(`document.querySelector('[data-tile="${ids.roadmap}"]').textContent.includes("Roadmap")`);
		await pause(500);
		assert.equal(await b.evaluate(NAMES), "Roadmap");

		// The unsent words were kept for the project.
		await archive(false);
		await b.wait(`document.querySelector('${rowOf(ids.Alpha)}') !== null`);
		await b.click(rowOf(ids.Alpha));
		await names(b, "Roadmap,Alpha");
		await b.wait(`document.querySelector('${BAR("New chat in a tile")}') !== null`);
		await pause(500);
		await b.click(BAR("New chat in a tile"));
		await names(b, "Roadmap,Alpha,New chat");
		await b.wait(`document.querySelector('[data-tile="new"] [data-message]')?.innerText === "half a thought"`);
	});
});

it("starts a chat in a tile that stays", { skip: BROWSER_SKIP }, async () => {
	await onTiles(ULTRAWIDE, async ({ b, ids }) => {
		await threeOpen(b, ids);
		await b.click(BAR("New chat in a tile"));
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
		await pick(b, "Saved tiles…", "three", "Save these tiles as");
		await pick(b, "Add a tile…", "Changes", "Changes");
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

		// By an agent, or on another device; and while the tiles are away.
		const archive = (name: string, archived: boolean) =>
			store.setArchived({ workspace: ids[name]!, parent: ids.project!, archived }, context);
		await archive("Beta", true);
		await names(b, "Alpha");
		await b.click(rowOf(ids.Delta));
		await names(b, "Alpha,Delta");
		const tiles = await here(b);
		await open("/?app=pi.coding.app");
		await b.wait(`document.querySelector("[data-tiles]") === null`);
		await archive("Delta", true);
		await open(tiles);
		await names(b, "Alpha");

		// One brought back stays closed until it is opened; a saved set has it again.
		await archive("Beta", false);
		await b.wait(`document.querySelector('${rowOf(ids.Beta)}') !== null`);
		assert.equal(await b.evaluate(NAMES), "Alpha");
		await b.click(rowOf(ids.Beta));
		await names(b, "Alpha,Beta");
		await pick(b, "Saved tiles…", "three", "three");
		await names(b, "Alpha,Beta");
		await archive("Alpha", true);
		await archive("Beta", true);
		await b.wait(`document.querySelector("[data-tiles]").textContent.includes("Several chats at once")`);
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
		await names(b, "Alpha,Beta,Gamma,Delta");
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
