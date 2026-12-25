// The tiles as a person uses them: a real mouse on a real page of an ultrawide screen. `TILES_WITH` names other
// plugins' folders to load beside.
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, type KindName, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { WidgetKind } from "@earendil-works/pi-roam/v1/html-widgets";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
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
	}) => Promise<void>,
	long = false,
) {
	const plugins = [ROOT, ...WITH, TEST_MODEL_PROVIDER];
	const page = await openPage({ plugins, as: owner, viewport, allowWarnings: "the test model" }, context);
	try {
		const store = await thingsStore(page.server.host, context);
		const by = { kind: "person", person: page.as.person } as const;
		const script = Array.from({ length: 12 }, (_, at) => `${long ? LONG : ""}\n\nAnswer ${at}.`);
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
		ids.clock = (await thing(WidgetKind.name, "Clock", { html: "<!doctype html><h1>12:00</h1>" })) as never;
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
		});
		assert.deepEqual(page.server.errors, []);
	} finally {
		await page.close(context);
	}
}

const KEYS: Readonly<Record<string, number>> = { Semicolon: 186, Space: 32, ArrowLeft: 37, ArrowRight: 39, Enter: 13 };
const CTRL = 2;
const ALT = 1;

const rowOf = (id: WorkspaceId | undefined) => `[data-coding-row="${id}"]`;
const names = (b: Browser, wanted: string) => b.wait(`${NAMES} === "${wanted}"`);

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
		const pick = async (button: string, query: string, title: string) => {
			await b.evaluate(
				`[...document.querySelectorAll("[data-tiles-bar] button")].find((one) => one.getAttribute("aria-label") === "${button}").click()`,
			);
			await b.wait(`document.activeElement.matches('input[role="combobox"], [role="dialog"] input')`);
			await b.call("Input.insertText", { text: query });
			const found = `[...document.querySelectorAll('[role="option"]')].find((one) => one.textContent.includes("${title}"))`;
			await b.wait(`${found} !== undefined`);
			await shot(`menu-${query}`);
			await b.evaluate(`${found}.click()`);
			await b.wait(`document.querySelector('[role="option"]') === null`);
		};
		await pick("Saved tiles…", "three", "Save these tiles as");
		await pick("Add a tile…", "Changes", "Changes");
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma");
		await pick("Add a tile…", "Terminals", "Terminals");
		await names(b, "Alpha,Beta,Gamma,Changes · Gamma,Terminals · Gamma");
		await shot("parts");
		await pick("Saved tiles…", "three", "three");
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
		await new Promise((resolve) => setTimeout(resolve, 700));
		const at = `document.activeElement.closest("[data-tile]")?.dataset.tile`;
		await b.evaluate(`${FIELDS}[0].focus()`);
		assert.equal(await b.evaluate(at), ids.Gamma);
		assert.equal(await b.evaluate(USED), "Gamma");
		await b.click(`[data-tile="${ids.Beta}"] [data-message]`);
		assert.equal(await b.evaluate(at), ids.Beta);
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
		true,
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
