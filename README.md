# Tiles

Several chats side by side in [Pi Roam](https://pi.dev/roam), with documents, widgets, diffs and terminals in tiles
between them. Made for wide screens.

![Three chats side by side, with a document above a widget beside them](docs/tiles.png)

A port of [Tiled Sessions](https://github.com/strnadchristopher/tiled-sessions), Christopher Strnad's tiling plugin for
Hermes Desktop, onto Pi Roam's own pane grid.

## For people

**Tiles** in the sidebar opens your tiles. The sidebar stays where it is.

- **Add a tile:** click a chat, a document or a widget in the sidebar while the tiles show. **+** in the bar lists them
  too, with the side views of the chat in use (its changes, files or terminals without the chat). From anywhere, a row's
  menu has **Open in tiles**.
- **Drag from the sidebar:** near a tile's edge it opens on that side, in the middle it takes the tile's place. On a
  message field it is a mention, as ever.
- **Alt+click** in the sidebar opens a chat alone, as a click does everywhere else.
- **New chat in a tile** starts one beside the others, in the project of the tile in use.
- **Layouts:** columns, grid, one main tile with the rest stacked, or a spiral, and each of them turned. Tiles too narrow
  for a chat wrap into rows.
- **Your own arrangement:** drag a tab to a tile's edge, or onto another's tabs to stack them; drag the lines between
  tiles. Once you build something no layout makes, it is left as you made it, until you pick a layout again.
- **Saved tiles** keeps what is open under a name, and brings it back.
- A tab says what its chat does: a yellow dot when it needs you, a mark while it works or when it failed.

Tiles, layout and saved sets are yours, on this device, and there again after a reload. On a phone one tile shows at a
time.

| Keys (`mod` is Ctrl, or Cmd on a Mac) | |
| --- | --- |
| `mod+;` `t` | Open the tiles, from anywhere |
| `mod+;` `a` | Add a tile |
| `mod+;` `Enter` | New chat in a tile |
| `mod+;` arrow | Go to the tile there (Pi Roam's own) |
| `mod+;` `Alt`+arrow | Swap with the tile there |
| `mod+;` `m` | Make this the main tile |
| `mod+;` `f` | Fill the page with this tile, and back |
| `mod+;` `Space` | Next layout |
| `mod+;` `/` | Turn the layout |
| `mod+;` `s` | Saved tiles |
| `mod+;` `w` | Close the tile (Pi Roam's own) |

All can be changed in Pi's keyboard settings.

## Good to know

- **A chat in a tile counts as read** as its answers come, also while you look at another tile.
- **A widget loads again when a layout moves it:** browsers reload a frame that changes its place in the page. What it
  saved with `pi.state` stays. Opening or closing another tile in the same row leaves it alone.
- Twelve tiles at most; past that a new one takes the place of the one in use.
- Closing a tile closes nothing else: the chat goes on.

## Install

Needs Pi Roam 1.10 or newer. In **Plugins → Add plugin**, paste `git:github.com/nwyin/pi-roam-tiles`, or run:

```sh
pi-roam plugin install git:github.com/nwyin/pi-roam-tiles
```

Turning the plugin off puts everything back as it was.

It has no agent tools, makes no network calls and reads no files. Its server part is one empty page called Tiles.

## How it works

- `layouts.ts` is the layout engine: groups of tabs in, a pane tree out. `desk.ts` is what a person has open and what
  each move does to it. Both are pure, with their tests in `test/desk.test.ts`.
- `tiles-view.tsx` hands the tree to Pi Roam's `PaneLayout` and draws each chat with its `SessionFrame`, so a chat in a
  tile is the whole session, side views included. The grid keeps a tile mounted wherever it moves.
- **The keyboard's focus stays put.** A message field takes the focus once its chat has loaded, so with several loading
  one could take the words typed in another. A focus that no press or Tab led to is given back.
- **Long chats side by side stay fast.** The browser weighs Pi Roam's styles anew for the whole page at each key, and
  every long chat adds to that. What is scrolled out of sight is left out (`content-visibility`).
- The tree's own row for the page is hidden with CSS, as the button above it leads to the same place.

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
