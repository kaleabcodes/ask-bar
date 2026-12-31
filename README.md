<div align="center">

<img src="assets/icon.svg" alt="" width="128" height="128">

# Ask Bar

**One shortcut to search everything on GNOME.**

Apps, windows, files, projects, system actions and the web, from a single
bar. Press **Alt+Space** and start typing.

[![License: GPL-2.0-or-later](https://img.shields.io/badge/license-GPL--2.0--or--later-blue.svg)](LICENSE)
[![GNOME Shell 48–50](https://img.shields.io/badge/GNOME%20Shell-48%20%7C%2049%20%7C%2050-4a86cf.svg?logo=gnome&logoColor=white)](https://www.gnome.org)
[![Release](https://github.com/kaleabcodes/ask-bar/actions/workflows/release.yml/badge.svg)](https://github.com/kaleabcodes/ask-bar/actions/workflows/release.yml)

![Ask Bar open on the app grid](screenshots/apps.png)

</div>

## Features

- **Pinned favorites**: pin apps, files, projects and commands with
  **Alt+Enter**. They come first when the bar opens, in the order you
  pinned them. Use the same menu to unpin
- **Built-in help**: type `/help` to browse tips and examples, or
  `/help files` to find a topic. Enter or Tab fills in an example to try
- **Apps and windows**: the bar opens on a grid with the apps you use most,
  then all others. Start typing to search everything; the closest name comes
  first
- **Filters**: narrow a search to Apps, Files or Actions with a click or
  **Ctrl+1/2/3** (**Ctrl+0** for everything)
- **Previews**: **Ctrl+Space** shows a text file or image without opening it
- **Files and projects**: your home folder (GNOME's file index), your
  **git repositories** (which GNOME doesn't index), **other drives and USB
  sticks** while they're mounted, with the best matches in every search.
  Drives that aren't mounted are listed so one Enter mounts them
- **Dark and light themes** in GNOME's neutral grays (Settings → General)
- **Commands**: lock, suspend, dark mode, Night Light, Do Not Disturb,
  screenshot, and your own shell commands
- **GNOME Settings panels**: type `wifi`, `bluetooth` or `displays` to open
  the panel directly
- **Web**: `!gh`, `!yt`, `!so` and other shortcuts, typed URLs, and a web
  search at the end of the results
- **Actions** (Alt+Enter): open a file or project in your code editor
  (VS Code, Cursor, JetBrains IDEs, Zed…) or terminal, open it on GitHub or
  GitLab, copy its path; run an app's own actions like "New Window"; close,
  minimize, maximize, keep on top or move a window to another workspace
- **Learns what you pick**: results you choose often rank first for what
  you typed (stored only on your computer)
- **Keyboard first**: everything works without the mouse, and you can change
  the shortcut

## Usage

Press **Alt+Space**, type, then press **Enter**.

| Type | To |
| --- | --- |
| *(anything)* | Search apps, windows, files, commands and the web |
| `@` | Search files and folders (a bare `@` lists recent files) |
| `/` | Run a system action or your own command |
| `/apps` | Browse every app in a grid |
| `/help` | Browse searchable help (`/help keyboard`, `/help files`) |
| `!` | Search a website: `!gh ask-bar`, `!yt lofi` |

| Key | Does |
| --- | --- |
| ↑ ↓ | Move the selection |
| Ctrl+0 / 1 / 2 / 3 | Filter: All, Apps, Files, Actions |
| Ctrl+Space | Preview a file |
| Enter | Open or run |
| Ctrl+Enter | Show a file in Files |
| Alt+Enter | Actions: open in editor or terminal, on GitHub, copy path, window close/minimize/move… (Esc to go back) |
| Tab | Complete a web shortcut or fill a help example |
| Esc | Close |

Favorites are saved on your computer and kept when you reset the settings. If
an app or command is removed, its pin stays so you can unpin it. File pins
point to the original path, so pin a file again after moving it.

## Screenshots

<table>
<tr>
<td><img src="screenshots/search.png" alt="Searching apps, settings and actions"><br>Search everything</td>
<td><img src="screenshots/files.png" alt="Finding a project with @"><br>Files and projects</td>
</tr>
<tr>
<td><img src="screenshots/commands.png" alt="System actions"><br>System actions</td>
<td><img src="screenshots/actions.png" alt="Actions for a project"><br>Alt+Enter actions</td>
</tr>
<tr>
<td><img src="screenshots/web.png" alt="Web shortcuts"><br>Web shortcuts</td>
<td><img src="screenshots/light.png" alt="Light theme"><br>Light theme</td>
</tr>
</table>

<details>
<summary>All commands</summary>

| Command | Does |
| --- | --- |
| `/help` | Search tips, keyboard shortcuts and examples; select an example to fill the bar |
| `/lock` `/suspend` `/logout` `/restart` `/shutdown` | Session actions (log out, restart and power off ask for confirmation) |
| `/dark` `/nightlight` `/dnd` | Toggle dark mode, Night Light, Do Not Disturb |
| `/screenshot` `/settings` `/askbar` | Screenshot tool, GNOME Settings, Ask Bar settings |

</details>

<details>
<summary>All web shortcuts</summary>

`!g` Google · `!ddg` DuckDuckGo · `!gh` GitHub · `!yt` YouTube ·
`!so` Stack Overflow · `!w` Wikipedia · `!mdn` MDN · `!npm` npm ·
`!pypi` PyPI · `!maps` Google Maps

Add your own, or replace these, in the settings.

</details>

## Installation

Requires **GNOME Shell 48, 49 or 50**. File search uses `localsearch`,
GNOME's file indexer, which is installed by default on GNOME desktops.

```bash
curl -fsSL https://raw.githubusercontent.com/kaleabcodes/ask-bar/main/install.sh | bash
```

Then **log out and back in**: on Wayland, GNOME loads new extensions at
login. Run the same command again to update.

<details>
<summary>Install from source</summary>

```bash
git clone https://github.com/kaleabcodes/ask-bar.git
cd ask-bar
./install.sh
```

</details>

<details>
<summary>Uninstall</summary>

```bash
curl -fsSL https://raw.githubusercontent.com/kaleabcodes/ask-bar/main/install.sh | bash -s -- --uninstall
```

</details>

> [!NOTE]
> New versions are also submitted to
> [extensions.gnome.org](https://extensions.gnome.org), where they appear once
> reviewed.

## Privacy

Ask Bar has no telemetry. What you type stays on your computer until you
choose a web search or open a page. It writes to the clipboard only when you
choose **Copy Path**, and never reads it.

## Configuration

Open **Extensions → Ask Bar → Settings**, type `/askbar` in the bar, or run
`gnome-extensions prefs ask-bar@kaleabcodes.dev`.

| Page | Settings |
| --- | --- |
| **General** | Keyboard shortcut, theme, width, position, small icons |
| **Search** | Turn files, open windows, settings and actions, other drives, the web search and learning on or off; search engine |
| **Commands** | Your own commands (`/name`) and web shortcuts (`!key`) |

## Contributing

Bug reports, ideas and pull requests are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

Released under the [GNU General Public License v2.0 or later](LICENSE).

Made by [Kaleab Tesfaye](https://github.com/kaleabcodes).
