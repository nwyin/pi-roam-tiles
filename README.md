# Tiles

Several chats side by side in [Pi Roam](https://pi.dev/roam), with documents, widgets, diffs and terminals in tiles
between them. Made for wide screens.

[![Tiles for Pi Roam — northern lights over a fjord][cover]][trailer]

**[Watch the 32-second trailer][trailer]** · MP4 · 720p · 6.6 MB. It shows 0.2, where tiles had a page of their own and a
click added one; from 0.3 on they open where the chat is, by Alt+click.

[cover]: docs/cover.png
[trailer]: https://github.com/nwyin/pi-roam-tiles/raw/refs/heads/main/docs/tiles-share.mp4

![Three chats side by side, with a document above a widget beside them](docs/tiles.png)

A port of [Tiled Sessions](https://github.com/strnadchristopher/tiled-sessions), Christopher Strnad's tiling plugin for
Hermes Desktop, onto Pi Roam's own pane grid.

## For people

There is no page to go to: one chat looks as it always did, and a second one opens beside it.

- **Beside:** **Alt+click** a chat, a document or a widget in the sidebar. Or drag it to the border around the chat that
  shows, pick **Open beside** in its row's menu, or press the button in the title bar, which lists the side views of the
  chat in use too (its changes, files or terminals without the chat). Alt+click **New** starts a new chat beside.
- **A plain click** in the sidebar shows a chat in the place of the one in use, so looking at one moves nothing else. One
  that is open is only gone to.
- **In the sidebar,** a small mark says which are open, and the one in use is highlighted.
- **Back to one:** close the others, or `mod+;` `o` closes them all at once. To see one large for a while, fill the page
  with it (`mod+;` `f`): the sidebar then goes from chat to chat as ever, and the others are there when you are done.
- **Layouts,** in the title bar: columns, grid, one main tile with the rest stacked, or a spiral, and each of them turned.
  Tiles too narrow for a chat wrap into rows, and where one more would leave too little of each, it opens as a tab on the
  one in use.
- **Move a tile:** drag it by its tab onto another tile, or onto that one's tabs. It takes that place and those between
  move up, as in a list; the layout and the sizes stay. A chat not started yet moves the same way. Escape calls it off.
- **Tiles as tabs of one tile:** hold **Shift** while you drop one on another. Without Shift a drag never does this. In
  such a tile, drag its tabs into order; drag one onto another tile to have it on its own again.
- **Your own arrangement:** drag a tab to a tile's edge to put it on that side; drag the lines between tiles; drag from
  the sidebar to the border around a tile. Dropped in the chat itself, on its messages or its message box, it is a
  mention, as ever; the middle of a document or a widget gives its place. Once you build something no layout makes, it is
  left as you made it, until you pick a layout again.
- **Saved tiles** keeps what is open under a name. The sidebar lists them: a press brings one back.
- A tab says what its chat does: “(needs you)” and a yellow dot, a mark while it works, “(failed)” when it did.

Tiles, layout and saved sets are yours, on this device, and there again after a reload.

| Keys (`mod` is Ctrl, or Cmd on a Mac) | |
| --- | --- |
| `mod+;` `a` | Open another beside |
| `mod+;` `Enter` | New chat beside |
| `mod+;` arrow | Go to the tile there (Pi Roam's own) |
| `mod+;` `Alt`+arrow | Swap with the tile there |
| `mod+;` `m` | Make this the main tile |
| `mod+;` `f` | Fill the page with this tile, and back |
| `mod+;` `o` | Keep only this tile |
| `mod+;` `w` | Close the tile (Pi Roam's own) |
| `mod+;` `Space` | Next layout |
| `mod+;` `/` | Turn the layout |
| `mod+;` `s` | Saved tiles |
| `mod+;` `t` | Show the tiles again, from another page |

All can be changed in Pi's keyboard settings.

## Good to know

- **While there are tiles, chats show among them,** also one you come to by a link, a command or a first message: in the
  place of the one in use. A link to one message of a chat still opens that chat alone, and so does Back.
- **A chat opened in another browser tab** is alone there, whatever is open in this one.
- **A chat in a tile counts as read** as its answers come, also while you look at another tile.
- **A widget loads again when a layout moves it:** browsers reload a frame that changes its place in the page. What it
  saved with `pi.state` stays. Opening or closing another tile in the same row leaves it alone.
- Twelve tiles at most; past that a new one takes the place of the one in use.
- Closing a tile closes nothing else: the chat goes on.
- **A tile closes once what it shows is gone:** archived or deleted, by itself or with its project, or no longer shared
  with you. Bringing a chat back doesn't open its tile again; a saved set that had it still has it.
- **On a Pi shared with others,** someone invited to a single project only has no Tiles: the page stands at the top of
  the Pi, which they can't see. Everyone else sees in a tile what they may see elsewhere, and no more.
- **In two browser tabs,** saved tiles are the same in both. What is open is each tab's own; after a reload it is what
  the last change in either left.
- A tile whose view stops with an error says so in its place. The others go on.
- Alt+click and dragging need a keyboard and a mouse. On a touch screen use a row's menu. On a phone one tile shows at a
  time.
- Tested in Chromium on Linux, with Pi Roam 1.10 and 1.11. Not tested: Firefox, Safari, macOS and Windows.

## Install

Needs Pi Roam 1.10 or newer. In **Plugins → Add plugin**, paste `git:github.com/nwyin/pi-roam-tiles`, or run:

```sh
pi-roam plugin install git:github.com/nwyin/pi-roam-tiles
```

Turning the plugin off puts the sidebar and the chats back as they were. An empty page called Tiles stays in the Pi's own
list, without anything in it.

It has no agent tools, makes no network calls and reads no files. Its server part is one empty page called Tiles.

## How it works

- `layouts.ts` is the layout engine: groups of tabs in, a pane tree out. `desk.ts` is what a person has open and what
  each move does to it. Both are pure, with their tests in `test/desk.test.ts`.
- `tiles-view.tsx` hands the tree to Pi Roam's `PaneLayout` and draws each chat with its `SessionFrame`, so a chat in a
  tile is the whole session, side views included. The grid keeps a tile mounted wherever it moves.
- **The keyboard's focus stays put.** A message field takes the focus once its chat has loaded, so with several loading
  one could take the words typed in another. A field still loading that takes it without a press or Tab gives it back
  (`focus-guard.ts`).
- **One chat is Pi Roam's own page,** at its own address, with none of this in it. From two on they are on a page of the
  plugin's, drawn as the chat's is; back at one, that one's page takes its place. `chat-area.tsx` decides which.
- **Clicks** are taken on any link marked `data-coding-row` (a session) or `data-coding-thing` (a document, a widget) with
  its id, also one another plugin draws. The marks in the sidebar are a style sheet over the same links
  (`open-marks.ts`).
- **What it takes from Pi Roam's own page** beyond its API are those two marks, the grid's `data-pane-…` ones, the address
  of the start screen (`~new`), and the few in `tiles.module.css`. The browser tests run weekly against the newest Pi
  Roam, to notice when one changes.
- **Long chats side by side stay fast.** The browser weighs Pi Roam's styles anew for the whole page at each key, and
  every long chat adds to that. What is scrolled out of sight is left out (`content-visibility`).
- The tree's own row for the page is hidden with CSS, as it is no place to go.

## Work on it

```sh
npm install --ignore-scripts
npm run check
npm test                                                      # the layouts
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=/path/to/chrome npm test  # and the page, in a real browser
```

`TILES_WITH=/path/to/plugin,/path/to/another` loads other plugins beside it in the browser tests.

## License

[MIT](LICENSE).
