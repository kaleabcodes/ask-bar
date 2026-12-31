# Changelog

## 1.5

- New look: app, settings and command matches as big icons, files and windows
  as single-line rows.
- Dark and light themes in GNOME's neutral grays (Settings → General).
- Simpler settings: three pages, theme previews, and a shortcut you set by
  pressing it. Removed 12 rarely needed options (result counts, monitor,
  remember last search, project scan, dimming, key hints, animations…), which
  now use their defaults.
- Larger by default: a 760 px panel, bigger text, rows and app icons.
- The bar opens on a grid of your pins, the apps you use most and all others;
  typing searches everything. `/apps` or Ctrl+1 searches only apps.
- Filters for All, Apps, Files and Actions (click, or Ctrl+0 to Ctrl+3).
- Preview text files, images and file details with Ctrl+Space.
- Better ranking: exact and leading app-name matches come first, dependency
  folders stay out of the default search, letters scattered across keywords no
  longer count as a match, and a web search only takes a free slot.
- GNOME Settings panels can be pinned, and an exact app name no longer hides
  that app's open windows.
- Web shortcuts use a generic icon: extensions.gnome.org doesn't allow bundled
  brand logos.
- Cancelled file searches now end their background process.
- Removed, to keep Ask Bar focused on search: the calculator and conversions
  (`=`), developer tools (`/json`, `/uuid`…), emoji search (`:`), clipboard
  history (`/clip`), "Ask Claude" / "Ask ChatGPT" and `/rank`.

## 1.4

- Calculator: percentages (`20% of 80`, `80 + 20%`), hex, binary and octal
  literals, unit conversion (`10 km in mi`, `72 f to c`, `1 gib in mb`),
  currency conversion with live rates (`$20 in eur`; rates by
  exchangerate-api.com, cached for 12 hours, can be turned off) and number
  bases (`255 to hex`). All work without the `=` prefix too.
- Emoji and symbol search with `:` (`:fire`, `:shrug`, `:right arrow`);
  Enter copies the character.
- Clipboard history: `/clip` searches recent copies; Alt+Enter removes one or
  clears all. Kept in memory only, never written to disk; `/password` output
  is excluded.
- Window actions on Alt+Enter: close, minimize, maximize, always on top, move
  to another workspace or monitor.
- GNOME Settings panels in the default search (`wifi`, `bluetooth`,
  `displays`).
- `/rank <query>` explains the ranking of the default search.
- Footer shows "Enter Copy" where Enter copies, and "Enter Run" in action lists.
- CI runs tests, schema and syntax checks on every push and pull request.
- Refreshed look: icons sit in rounded tiles, symbolic icons are sized and
  tinted to match app icons, a larger search field, and a single-line footer
  that drops hints that would repeat each other.
- Code cleanup following the extensions.gnome.org best-practices guide.

## 1.3

- If a search fails, the bar opens and shows the error. Before, Alt+Space could
  seem to do nothing while the hidden bar kept the keyboard.
- Restore the "Ask anything, @ files, / commands, = math" placeholder.

## 1.2

- Pin apps, files, projects and commands from their Alt+Enter actions. Favorites
  appear first in an empty search, stay in pin order and survive restarts.
- Unpin from the same menu without closing the bar. Removed apps and commands
  remain available to unpin, and all favorites stay reachable by scrolling.
- Type `/help` to browse instructions or `/help files` to search a topic. Enter
  or Tab fills an example into the bar so you can try it.
- Pinned developer tools reopen with fresh input. Favorites store references,
  never clipboard contents or generated output.
- Keep late search results from replacing an open actions menu.
