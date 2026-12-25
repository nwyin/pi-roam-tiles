# Changelog

## [0.2.2]

- A tile closes whenever what it shows is gone, however long ago: also a chat that was deleted or whose project was
  archived or deleted, and a deleted document or widget. Before, these stayed as "Not available".
- A document at the top of the Pi stays open when the project it was opened from is archived.

## [0.2.1]

- Archiving a chat closes its tile, with the side views and documents of that chat that are open in tiles.

## [0.2.0]

- **+** also lists the documents, widgets and pages at the top of your Pi, not only those of the project in use.

- One view that throws or never loads no longer takes the page down, for good: it says so in its own tile.
- The keyboard: a reload with a document in use no longer ends in an error and a stolen focus; words typed right after
  Tab stay where they were typed; Shift+Tab from behind the tiles, a screen reader's jump and a press inside a widget
  make that tile the one in use.
- **New chat in a tile** goes to the one not started yet in that project: two showed, and mixed, one unsent message.
- Closing by key closes the tab that shows, not the one it was dropped on.
- Saved tiles are the same in every browser tab, are laid out for the window they are opened in, and say so when the
  browser didn't store them.
- Where one more tile would be too small to use, it opens as a tab on the one in use.
- The way to a session's own documents and widgets shows in its tile.
- A tab marks a chat that waits for your answer, as the README said it did: 0.1.0 never showed that dot. It says so in
  words too, and when the chat failed.
- For contributors: the browser tests run after a plain `npm install`; before, Pi Roam refused the folder.
- Stored tiles that are damaged or too large are left out, not tripped over.

## [0.1.0]

- Chats, documents, widgets and single side views in tiles on one page, beside the sidebar.
- Four layouts, turned or not, and arrangements of your own; ported from Tiled Sessions 0.6.1 (`e14bfeb`).
- Opening by a click, a drop, the "+" and a row's menu; tiles saved by name.
