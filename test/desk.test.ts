// The tiles without a page: what opening, dropping, closing and the layouts do to the tree.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { SessionId, ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	groupOf,
	groupsOf,
	type PaneId,
	type PaneNode,
	panesOf,
	paneTree,
} from "@earendil-works/pi-roam/v1/web/layout";
import {
	close,
	type Desk,
	EMPTY,
	edit,
	flip,
	focus,
	isFull,
	MOST_TILES,
	open,
	paneOf,
	panesIn,
	parseDesk,
	parseSaved,
	refit,
	saveable,
	swap,
	type Tile,
	toFront,
	toggleFull,
	usedOf,
	withLayout,
	withSaved,
} from "../desk.ts";
import { type Area, gridColumns, LAYOUTS, sizesOf } from "../layouts.ts";

const ULTRAWIDE: Area = { width: 3200, height: 1300 };
const chat = (name: string): Tile => ({ kind: "session", session: name as SessionId });
const at = (name: string) => paneOf(chat(name));
const LAYOUT = { at: "layout" } as const;

const opened = (names: string, area = ULTRAWIDE, from: Desk = EMPTY) =>
	[...names].reduce((desk, name) => open(desk, chat(name), LAYOUT, area), from);

/** The tree in letters: a row in brackets, a column in braces, stacked tabs with a plus. */
function drawn(node: PaneNode | null): string {
	if (node === null) return "-";
	if (node.kind === "group") return node.tabs.map((pane) => pane.replace("session:", "")).join("+");
	const inside = node.children.map(drawn).join(" ");
	return node.direction === "row" ? `[${inside}]` : `{${inside}}`;
}

const groupOfTile = (desk: Desk, name: string) => groupOf(desk.tree!, at(name))!.paneGroup;

it("opens chats side by side, the newest last and in use", () => {
	const desk = opened("abc");
	assert.equal(drawn(desk.tree), "[a b c]");
	assert.equal(desk.focused, at("c"));
	assert.deepEqual(new Set(sizesOf(desk.tree!, ULTRAWIDE).map(({ area }) => Math.round(area.width))), new Set([1067]));
});

it("never opens a chat twice: it goes to the tile", () => {
	const desk = open(opened("abc"), chat("a"), LAYOUT, ULTRAWIDE);
	assert.equal(drawn(desk.tree), "[a b c]");
	assert.equal(desk.focused, at("a"));
});

it("lays the same tiles out in each layout", () => {
	const five = opened("abcde");
	const look = (layout: (typeof LAYOUTS)[number]) => drawn(withLayout(five, layout, ULTRAWIDE).tree);
	assert.equal(look("columns"), "[a b c d e]");
	assert.equal(look("grid"), "{[a b c] [d e]}");
	assert.equal(look("main"), "[a {b c d e}]");
	assert.equal(look("spiral"), "[a b {c [d e]}]");
	assert.equal(gridColumns(4, { width: 1600, height: 1000 }), 2);
});

it("turns a layout, and turns it back", () => {
	const main = withLayout(opened("abc"), "main", ULTRAWIDE);
	assert.equal(drawn(flip(main, ULTRAWIDE).tree), "{a [b c]}");
	assert.equal(drawn(flip(flip(main, ULTRAWIDE), ULTRAWIDE).tree), drawn(main.tree));
});

it("wraps columns that have no room, and spreads them out again", () => {
	const laptop = { width: 1000, height: 900 };
	const desk = refit(opened("abcd"), laptop);
	assert.equal(drawn(desk.tree), "{[a b c] d}");
	assert.equal(drawn(refit(desk, ULTRAWIDE).tree), "[a b c d]");
});

it("gives a closed tile's room to the others and goes to a neighbour", () => {
	const desk = close(opened("abc"), [at("c")], ULTRAWIDE);
	assert.equal(drawn(desk.tree), "[a b]");
	assert.equal(desk.focused, at("b"));
	const none = close(desk, [at("a"), at("b")], ULTRAWIDE);
	assert.deepEqual([none.tree, none.tiles, none.focused], [null, {}, null]);
});

it("keeps the layout for a drop it can make, and lets go for one it can't", () => {
	const desk = opened("abc");
	const between = open(desk, chat("d"), { at: "left", group: groupOfTile(desk, "b") }, ULTRAWIDE);
	assert.equal(drawn(between.tree), "[a d b c]");
	assert.equal(between.layout, "columns");
	const under = open(desk, chat("d"), { at: "bottom", group: groupOfTile(desk, "b") }, ULTRAWIDE);
	assert.equal(drawn(under.tree), "[a {b d} c]");
	assert.equal(under.layout, null);
	// The person's own arrangement stays: a new tile halves the largest one.
	assert.equal(drawn(open(under, chat("e"), LAYOUT, ULTRAWIDE).tree), "[{a e} {b d} c]");
	assert.equal(drawn(close(under, [at("a")], ULTRAWIDE).tree), "[{b d} c]");
	assert.equal(drawn(withLayout(under, "columns", ULTRAWIDE).tree), "[a b d c]");
});

it("puts a chat dropped on the middle in that tile's place", () => {
	const desk = open(opened("abc"), chat("d"), { at: "place", pane: at("b") }, ULTRAWIDE);
	assert.equal(drawn(desk.tree), "[a d c]");
	assert.equal(desk.tiles[at("b")], undefined);
	assert.equal(desk.focused, at("d"));
	// One already open moves there.
	const moved = open(opened("abc"), chat("c"), { at: "place", pane: at("a") }, ULTRAWIDE);
	assert.equal(drawn(moved.tree), "[c b]");
	assert.deepEqual(Object.keys(moved.tiles).sort(), [at("b"), at("c")].sort());
	const same = open(opened("abc"), chat("a"), { at: "place", pane: at("a") }, ULTRAWIDE);
	assert.equal(drawn(same.tree), "[a b c]");
});

it("moves a tile dragged by its tab, and stacks one dropped on another's tabs", () => {
	const desk = opened("abc");
	const c = groupOfTile(desk, "c");
	const moved = edit(desk, { kind: "split", pane: at("a"), paneGroup: c, edge: "right" }, ULTRAWIDE);
	assert.equal(drawn(moved.tree), "[b c a]");
	assert.equal(moved.layout, "columns");
	const stacked = edit(desk, { kind: "move", pane: at("a"), paneGroup: c, before: null }, ULTRAWIDE);
	assert.equal(drawn(stacked.tree), "[b c+a]");
	const [b, both] = groupsOf(stacked.tree!);
	assert.equal(sizesOf(stacked.tree!, ULTRAWIDE)[0]!.area.width, ULTRAWIDE.width / 2);
	assert.deepEqual([b!.tabs.length, both!.active], [1, at("a")]);
});

it("remembers how large the main tile was made", () => {
	const main = withLayout(opened("abc"), "main", ULTRAWIDE);
	const [first, second] = groupsOf(main.tree!);
	const wide = edit(
		main,
		{ kind: "resize", direction: "row", first: first!.paneGroup, second: second!.paneGroup, share: 0.7 },
		ULTRAWIDE,
	);
	assert.equal(wide.mainShare.toFixed(2), "0.70");
	assert.equal(refit(wide, { width: 900, height: 700 }), wide, "a divider moved by hand is left alone");
	const more = open(wide, chat("d"), LAYOUT, ULTRAWIDE);
	assert.equal(Math.round(sizesOf(more.tree!, ULTRAWIDE)[0]!.area.width), 2240);
});

it("changes places with a neighbour and with the first", () => {
	const desk = opened("abc");
	assert.equal(drawn(swap(desk, "left").tree), "[a c b]");
	assert.equal(swap(desk, "right"), desk);
	assert.equal(drawn(toFront(desk).tree), "[c b a]");
	assert.equal(toFront(desk).focused, at("c"));
});

it("fills the desk with one tile until another is gone to", () => {
	const full = toggleFull(opened("abc"));
	assert.equal(isFull(full), true);
	assert.equal(isFull(toggleFull(full)), false);
	assert.equal(isFull(focus(full, at("a"))), false);
	assert.equal(isFull(open(full, chat("d"), LAYOUT, ULTRAWIDE)), false);
});

it("past the most tiles, takes the place of the one in use", () => {
	const names = "abcdefghijkl";
	assert.equal(names.length, MOST_TILES);
	const desk = open(focus(opened(names), at("b")), chat("z"), LAYOUT, ULTRAWIDE);
	assert.equal(panesOf(desk.tree!).length, MOST_TILES);
	assert.equal(desk.tiles[at("b")], undefined);
	assert.equal(desk.focused, at("z"));
});

it("reads back what it stored, and drops what it can't read", () => {
	const draft: Tile = { kind: "new", place: "pi" as WorkspaceId };
	const desk = open(opened("ab"), draft, LAYOUT, ULTRAWIDE);
	assert.deepEqual(parseDesk(JSON.parse(JSON.stringify(desk))), desk);
	for (const bad of [undefined, null, 3, "x"]) assert.equal(parseDesk(bad), undefined);
	const { [at("a")]: _gone, ...tiles } = desk.tiles;
	const damaged = parseDesk({ ...desk, tiles, layout: "no such", mainShare: "wide" })!;
	assert.deepEqual(panesOf(damaged.tree!), [at("b"), paneOf(draft)]);
	assert.deepEqual([damaged.layout, damaged.mainShare], [EMPTY.layout, EMPTY.mainShare]);
	assert.equal(parseDesk({ tree: { kind: "nonsense" } })!.tree, null);
});

it("saves a desk under a name, without the chats not started", () => {
	const draft: Tile = { kind: "new", place: "pi" as WorkspaceId };
	const desk = saveable(open(opened("ab"), draft, LAYOUT, ULTRAWIDE), ULTRAWIDE)!;
	assert.equal(drawn(desk.tree), "[a b]");
	assert.equal(saveable(open(EMPTY, draft, LAYOUT, ULTRAWIDE), ULTRAWIDE), null);
	const saved = withSaved(withSaved(withSaved([], "one", desk), "two", desk), "one", opened("c"));
	assert.deepEqual(
		saved.map(({ name, desk }) => `${name} ${drawn(desk.tree)}`),
		["one c", "two [a b]"],
	);
	assert.deepEqual(parseSaved(JSON.parse(JSON.stringify(saved))), saved);
	assert.deepEqual(parseSaved([{ name: "", desk }, null, { name: "x", desk: 1 }]), []);
});

it("knows a pane by what it shows", () => {
	const part: Tile = { kind: "part", session: "a" as SessionId, part: "acme.notes.pane", piece: ["x"] };
	assert.notEqual(paneOf(part), at("a"));
	assert.equal(paneOf({ ...part, piece: [] }), "part:a:acme.notes.pane" as PaneId);
});

it("keeps one unsent chat per project", () => {
	const draft = (place: string): Tile => ({ kind: "new", place: place as WorkspaceId });
	const first = open(opened("a"), draft("shop"), LAYOUT, ULTRAWIDE);
	const again = open(focus(first, at("a")), draft("shop"), LAYOUT, ULTRAWIDE);
	assert.equal(panesOf(again.tree!).length, 2);
	assert.equal(again.focused, paneOf(draft("shop")));
	assert.equal(panesOf(open(again, draft("other"), LAYOUT, ULTRAWIDE).tree!).length, 3);
});

it("knows what shows a session: its chat, its side views, its documents", () => {
	const a = "a" as SessionId;
	const tiles: readonly Tile[] = [
		chat("a"),
		chat("b"),
		{ kind: "part", session: a, part: "acme.notes.pane", piece: [] },
		{ kind: "thing", workspace: a as unknown as WorkspaceId, thing: "note" as ThingId, piece: [] },
		{ kind: "thing", workspace: "shop" as WorkspaceId, thing: "plan" as ThingId, piece: [] },
		{ kind: "new", place: a as unknown as WorkspaceId },
	];
	const desk = Object.fromEntries(tiles.map((tile) => [paneOf(tile), tile]));
	assert.deepEqual(panesIn(desk, new Set([a as unknown as WorkspaceId])), [
		at("a"),
		"part:a:acme.notes.pane",
		"thing:note",
	]);
	assert.deepEqual(panesIn(desk, new Set()), []);
});

it("uses the tab that shows once another is dropped on it", () => {
	const desk = opened("abc");
	const dropped = edit(
		desk,
		{ kind: "move", pane: at("a"), paneGroup: groupOfTile(desk, "c"), before: null },
		ULTRAWIDE,
	);
	assert.equal(usedOf(dropped), at("a"));
	assert.equal(usedOf(parseDesk({ ...dropped, focused: at("c") })!), at("a"));
});

it("opens a chat as a tab where one more tile would be too small to use", () => {
	const laptop = { width: 1140, height: 780 };
	const desk = opened("abcdefghi", laptop);
	assert.equal(panesOf(desk.tree!).length, 9);
	assert.equal(usedOf(desk), at("i"));
	for (const { area } of sizesOf(desk.tree!, laptop))
		assert.ok(area.width >= 320 && area.height >= 320, `${area.width} × ${area.height}`);
	assert.equal(drawn(opened("ab", { width: 500, height: 500 }).tree), "a+b");
});

it("reads no desk larger or deeper than one it wrote", () => {
	const names = Array.from({ length: 15 }, (_, n) => `s${n}`);
	const many = parseDesk({
		...EMPTY,
		tree: paneTree(names.map(at)),
		tiles: Object.fromEntries(names.map((name) => [at(name), chat(name)])),
	})!;
	assert.equal(panesOf(many.tree!).length, MOST_TILES);
	assert.equal(Object.keys(many.tiles).length, MOST_TILES);
	const deep = `${'{"kind":"split","direction":"row","sizes":[1],"children":['.repeat(5000)}null${"]}".repeat(5000)}`;
	const good = { name: "good", desk: opened("ab") };
	const bad = { name: "bad", desk: { ...EMPTY, tree: JSON.parse(deep) } };
	assert.deepEqual(parseSaved([bad, good, good]), [good]);
});

/** As text, its shares to nine places: reading a tree back adds them up anew. */
const rounded = (desk: Desk | undefined) =>
	JSON.stringify(desk, (_key, value) => (typeof value === "number" ? Number(value.toFixed(9)) : value));

it("stays whole whatever is done to it, in any order", () => {
	let seed = 7;
	const random = () => {
		seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
		return seed / 2 ** 32;
	};
	const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]!;
	let desk = opened("abc");
	for (let step = 0; step < 5000; step++) {
		const area = { width: 400 + Math.floor(random() * 3400), height: 400 + Math.floor(random() * 1800) };
		const tile = () => chat(pick([..."abcdefghijklmnopqr"]));
		if (desk.tree === null) desk = open(desk, tile(), LAYOUT, area);
		const tree = desk.tree!;
		const pane = () => pick(panesOf(tree));
		const paneGroup = () => pick(groupsOf(tree)).paneGroup;
		const edge = () => pick(["left", "right", "top", "bottom"] as const);
		desk = pick<() => Desk>([
			() => open(desk, tile(), LAYOUT, area),
			() => open(desk, tile(), { at: edge(), group: paneGroup() }, area),
			() => open(desk, tile(), { at: "place", pane: pane() }, area),
			() => close(desk, [pane(), pane()], area),
			() => focus(desk, pane()),
			() => toFront(desk),
			() => swap(desk, pick(["left", "right", "up", "down"] as const)),
			() => withLayout(desk, pick(LAYOUTS), area),
			() => flip(desk, area),
			() => refit(desk, area),
			() => toggleFull(desk),
			() => edit(desk, { kind: "split", pane: pane(), paneGroup: paneGroup(), edge: edge() }, area),
			() => edit(desk, { kind: "move", pane: pane(), paneGroup: paneGroup(), before: null }, area),
		])();
		const panes = desk.tree === null ? [] : panesOf(desk.tree);
		const told = `step ${step}`;
		assert.ok(panes.length <= MOST_TILES, told);
		assert.deepEqual([...panes].sort(), Object.keys(desk.tiles).sort(), told);
		assert.equal(rounded(parseDesk(JSON.parse(JSON.stringify(desk)))), rounded(desk), told);
		if (desk.tree === null) continue;
		assert.equal(groupOf(desk.tree, usedOf(desk)!)?.active, usedOf(desk), told);
		assert.ok(
			sizesOf(desk.tree, area).every((each) => each.area.width > 0 && each.area.height > 0),
			told,
		);
	}
});
