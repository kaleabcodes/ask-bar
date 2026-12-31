// The Ask Bar overlay: a full-screen transparent backdrop (click outside to
// close) holding a centered panel with the input, results and key hints.
//
// While open it holds a modal grab, so all keyboard input comes here.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

import {bestScore} from '../core/fuzzy.js';
import {MODES, parse} from '../core/parse.js';
import {isTile} from '../core/search.js';
import {isCancelled} from '../lib/async.js';
import {ResultRow} from './resultRow.js';
import {FilePreview} from './preview.js';

const ANIMATION_MS = 120;
const MAX_LIST_HEIGHT = 500;
const HINT = 'Search for apps and commands…';

const MODE_INFO = {
    [MODES.APPS]: {icon: 'view-app-grid-symbolic', chip: null},
    [MODES.ALL]: {icon: 'system-search-symbolic', chip: null},
    [MODES.FILES]: {icon: 'folder-symbolic', chip: null},
    [MODES.COMMANDS]: {icon: 'utilities-terminal-symbolic', chip: null},
    [MODES.WEB]: {icon: 'web-browser-symbolic', chip: 'Web'},
    [MODES.HELP]: {icon: 'help-browser-symbolic', chip: 'Help'},
};

export const AskBar = GObject.registerClass(
class AskBar extends St.Widget {
    /**
     * @param {object} params
     * @param {Gio.Settings} params.settings
     * @param {(parsed: ReturnType<typeof parse>, cancellable: Gio.Cancellable) =>
     *     Result[] | Promise<Result[]> | {results: Result[], more: Promise<Result[]>}} params.search
     *     Sync for instant sources, a Promise for slow ones (files), or
     *     both: `results` now, then `more` replaces them when ready. The
     *     cancellable is cancelled as soon as the query changes.
     * @param {() => void} [params.onOpen]  e.g. to warm caches
     * @param {(parsed: ReturnType<typeof parse>, result: Result) => void} [params.onActivated]
     *     called when a result is chosen (e.g. to learn from it)
     */
    constructor({settings, search, onOpen = () => {}, onActivated = () => {}}) {
        super({
            style_class: 'ab-backdrop',
            reactive: true,
            visible: false,
        });
        this.add_constraint(new Clutter.BindConstraint({
            source: global.stage,
            coordinate: Clutter.BindCoordinate.ALL,
        }));
        this._settings = settings;
        this._search = search;
        this._onOpen = onOpen;
        this._onActivated = onActivated;
        this._lastQuery = '';
        this._filter = MODES.ALL;
        this._lines = [];           // row indices per visual line, for the arrow keys
        this._loading = false;
        this._preserveSelection = false;
        // While the Alt+Enter action list is shown: {result, actions, savedText}.
        this._actionsFor = null;
        this._grab = null;
        this._cancellable = null;   // for the in-flight async search
        this._generation = 0;       // ignores results of superseded searches
        this._userSelected = false; // true once you move the selection yourself
        this._resultsMode = null;
        this._results = [];
        this._rows = [];
        this._selected = 0;

        this._panel = new St.BoxLayout({
            style_class: 'ab-panel',
            orientation: Clutter.Orientation.VERTICAL,
            reactive: true,
        });
        this.add_child(this._panel);

        const inputRow = new St.BoxLayout({style_class: 'ab-input-row'});
        this._chip = new St.Label({style_class: 'ab-chip', visible: false, y_align: Clutter.ActorAlign.CENTER});
        this._entry = new St.Entry({
            style_class: 'ab-entry',
            accessible_name: 'Ask Bar search. Type /help for tips and keyboard shortcuts.',
            hint_text: HINT,
            can_focus: true,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        inputRow.add_child(this._chip);
        inputRow.add_child(this._entry);
        // Click or Ctrl+0…3. Hidden in the action list.
        this._filters = new St.BoxLayout({style_class: 'ab-filters', y_align: Clutter.ActorAlign.CENTER});
        this._filterButtons = new Map();
        for (const [mode, label] of [[MODES.ALL, 'All'], [MODES.APPS, 'Apps'], [MODES.FILES, 'Files'], [MODES.COMMANDS, 'Actions']]) {
            const button = new St.Button({label, style_class: 'ab-filter', can_focus: false,
                accessible_name: `Search ${label}`});
            button.connect('clicked', () => this._setFilter(mode));
            this._filterButtons.set(mode, button);
            this._filters.add_child(button);
        }
        inputRow.add_child(this._filters);
        this._panel.add_child(inputRow);
        this._status = new St.Label({style_class: 'ab-status', visible: false});
        this._panel.add_child(this._status);

        this._list = new St.BoxLayout({style_class: 'ab-results', orientation: Clutter.Orientation.VERTICAL});
        this._scroll = new St.ScrollView({
            style_class: 'ab-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
        });
        this._scroll.set_child(this._list);
        this._panel.add_child(this._scroll);

        const footer = new St.BoxLayout({style_class: 'ab-footer-primary'});
        this._enterHint = new St.BoxLayout();
        this._enterHintLabel = addHint(this._enterHint, 'Enter', 'Open');
        footer.add_child(this._enterHint);
        this._escapeHintLabel = addHint(footer, 'Esc', 'Close');
        const contextHints = new St.BoxLayout({
            style_class: 'ab-context-hints', x_expand: true, x_align: Clutter.ActorAlign.END,
        });
        // Shown when the selected result has an Alt+Enter action list.
        this._actionsHint = new St.Button({visible: false, label: 'Actions  ·  Alt+↵',
            style_class: 'ab-footer-button', can_focus: false, accessible_name: 'Actions for selected result'});
        this._actionsHint.connect('clicked', () => this._openActions(this._selected));
        contextHints.add_child(this._actionsHint);
        // Shown when the selected result is a file.
        this._previewButton = new St.Button({label: 'Preview', style_class: 'ab-footer-button',
            visible: false, can_focus: false, accessible_name: 'Preview file (Ctrl+Space)'});
        this._previewButton.connect('clicked', () => this._togglePreview());
        contextHints.insert_child_at_index(this._previewButton, 0);
        this._preview = new FilePreview();
        this._panel.add_child(this._preview);
        this._contextHints = contextHints;
        this._footer = new St.BoxLayout({style_class: 'ab-footer'});
        this._footer.add_child(footer);
        this._footer.add_child(contextHints);
        this._panel.add_child(this._footer);

        this._entry.clutter_text.connect('text-changed', () => this._update());
        this._entry.clutter_text.connect('key-press-event', (_, event) => this._onKeyPress(event));
    }

    get isOpen() {
        return this._grab !== null;
    }

    toggle() {
        if (this.isOpen)
            this.close();
        else
            this.open();
    }

    open() {
        if (this.isOpen)
            return;

        this._grab = Main.pushModal(this, {actionMode: Shell.ActionMode.POPUP});

        this.get_parent().set_child_above_sibling(this, null);
        this._applyAppearance();
        this._placePanel();
        this._onOpen();
        this._filter = MODES.ALL;
        const remember = this._settings.get_boolean('remember-query');
        this._entry.text = remember ? this._lastQuery : '';
        this._update();
        this.show();
        this._entry.grab_key_focus();
        if (remember)
            this._entry.clutter_text.set_selection(0, -1); // typing replaces it

        this._panel.remove_all_transitions();
        if (!this._settings.get_boolean('animations')) {
            this._panel.opacity = 255;
            this._panel.scale_x = this._panel.scale_y = 1;
            return;
        }
        this._panel.opacity = 0;
        this._panel.scale_x = this._panel.scale_y = 0.97;
        this._panel.ease({
            opacity: 255,
            scale_x: 1,
            scale_y: 1,
            duration: ANIMATION_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    _applyAppearance() {
        const toggle = (actor, name, on) => (on ? actor.add_style_class_name(name) : actor.remove_style_class_name(name));
        toggle(this, 'ab-backdrop-dim', this._settings.get_boolean('dim-background'));
        // Light colors follow the shell's style, checked on every open (see
        // the note at the top of stylesheet.css).
        const light = Main.getStyleVariant() === 'light';
        toggle(this, 'ab-light', light);
        toggle(this._panel, 'ab-light', light);
        toggle(this._panel, 'ab-compact', this._settings.get_boolean('compact-mode'));
        this._footer.visible = false;
    }

    close() {
        if (!this.isOpen)
            return;
        Main.popModal(this._grab);
        this._grab = null;
        this._lastQuery = this._actionsFor?.savedText ?? this._entry.text;
        this._actionsFor = null;
        this._entry.hint_text = HINT;
        this._cancelSearch();
        this._preview.close();
        this.hide();
        this._setResults([], null);
    }

    // Centered horizontally, `panel-position` percent from the top of the
    // monitor with the pointer (or the primary one).
    _placePanel() {
        const monitor = this._settings.get_string('open-on-monitor') === 'primary'
            ? Main.layoutManager.primaryMonitor
            : Main.layoutManager.currentMonitor;
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor.index);
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const width = Math.min(this._settings.get_int('panel-width') * scale, area.width * 0.9);
        const y = Math.round(area.y + area.height * this._settings.get_int('panel-position') / 100);
        // Leave room for the input, footer and panel padding.
        const chrome = 124 * scale;
        const maxHeight = Math.max(0, Math.min(MAX_LIST_HEIGHT * scale, area.y + area.height - y - 24 * scale - chrome));
        this._scroll.set_style(`max-height: ${Math.floor(maxHeight / scale)}px;`);
        this._panel.width = width;
        this._gridColumns = Math.max(3, Math.min(6, Math.floor(width / scale / 120)));
        this._preview.setMaxHeight(Math.max(80, Math.floor((area.y + area.height - y) / scale) - 170));
        this._panel.set_pivot_point(0.5, 0);
        this._panel.set_position(
            Math.round(area.x + (area.width - width) / 2), y);
    }

    _update() {
        this._userSelected = false;
        this._preserveSelection = false;
        this._closePreview();
        if (this._actionsFor) {
            this._showActions();
            return;
        }
        const parsed = this._parsed();
        const info = MODE_INFO[parsed.mode];
        this._chip.visible = info.chip !== null;
        this._chip.text = info.chip ?? '';
        this._enterHintLabel.text = info.enter ?? 'Open';

        this._cancelSearch();
        const generation = this._generation;
        this._cancellable = new Gio.Cancellable();
        let results;
        try {
            results = this._search(parsed, this._cancellable);
        } catch (e) {
            // Show the error rather than leave an invisible bar holding the grab.
            console.error(e);
            this._setResults([errorRow(e.message)], parsed.mode);
            return;
        }
        if (results?.more instanceof Promise) {
            // Instant results now; the complete list replaces them when ready.
            this._setResults(results.results, parsed.mode);
            this._preserveSelection = true;
            results.more.then(full => {
                if (generation === this._generation)
                    this._setResults(full, parsed.mode);
            }).catch(e => {
                if (!isCancelled(e))
                    console.warn(`[ask-bar] search failed: ${e.message}`);
            });
            return;
        }
        if (!(results instanceof Promise)) {
            this._setResults(results, parsed.mode);
            return;
        }

        // Keep the layout stable while loading, but disable stale results.
        if (this._resultsMode !== parsed.mode || this._results.length === 0)
            this._setResults([searchingRow(info.icon)], parsed.mode);
        this._loading = true;
        this._status.text = 'Searching…';
        this._status.show();
        this._enterHint.visible = this._contextHints.visible = false;
        for (const row of this._rows)
            row.reactive = false;
        results.then(found => {
            if (generation === this._generation)
                this._setResults(found, parsed.mode);
        }).catch(e => {
            if (!isCancelled(e) && generation === this._generation)
                this._setResults([errorRow(e.message)], parsed.mode);
        });
    }

    _cancelSearch() {
        this._loading = false;
        ++this._generation;
        this._cancellable?.cancel();
        this._cancellable = null;
    }

    _parsed() {
        const parsed = parse(this._entry.text);
        return parsed.mode === MODES.ALL && this._filter !== MODES.ALL
            ? {...parsed, mode: this._filter, prefix: `${this._filter}:`} : parsed;
    }

    _setFilter(mode) {
        // In the action list the entry holds the action filter, not the search.
        const {query} = parse(this._actionsFor?.savedText ?? this._entry.text);
        this._actionsFor = null;
        this._filter = mode;
        this._entry.hint_text = HINT;
        if (this._entry.text === query)
            this._update();
        else
            this._entry.text = query; // runs _update
        this._entry.grab_key_focus();
        this._entry.clutter_text.set_cursor_position(-1);
    }

    _setResults(results, mode) {
        this._loading = false;
        if (mode !== null && results.length === 0)
            results = [emptyRow(mode)];
        // Late files keep the match you see selected, but they win over the
        // web search row, which only led because nothing else had arrived.
        const current = this._results[this._selected]?.id;
        const selectedId = this._userSelected || (this._preserveSelection && !current?.startsWith('web:'))
            ? current : null;
        this._resultsMode = mode;
        this._results = results;
        this._list.destroy_all_children();
        this._filters.visible = mode !== 'actions';
        this._footer.visible = mode !== null && this._settings.get_boolean('show-footer');
        this._status.hide();
        for (const [filter, button] of this._filterButtons) {
            if (filter === mode)
                button.add_style_pseudo_class('checked');
            else
                button.remove_style_pseudo_class('checked');
        }
        const query = parse(this._entry.text).query;
        // Browsing (no query) shows everything as tiles, pinned files included.
        const tiled = result => (mode === MODES.ALL || mode === MODES.APPS) &&
            !result.id.startsWith('status:') && (!query || isTile(result));
        this._lines = [];
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const columns = this._gridColumns;
        const names = new Map();
        for (const result of results)
            names.set(result.title, (names.get(result.title) ?? 0) + 1);
        let gridRow;
        let section;
        this._rows = results.map((result, index) => {
            const app = result.id.startsWith('app:');
            const compact = app ? names.get(result.title) === 1
                : mode !== MODES.HELP && this._settings.get_boolean('compact-mode');
            const tile = tiled(result);
            const row = new ResultRow(result, {
                compact: compact && !result.id.startsWith('status:'),
                wrapSubtitle: mode === MODES.HELP || result.id.startsWith('status:'),
                query, grid: tile,
                topHit: index === 0 && Boolean(query) && mode === MODES.ALL &&
                    Boolean(result.activate) && !result.id.startsWith('web:'),
            });
            // Pointer entry alone can fire when rows are replaced under a
            // stationary cursor. Only actual motion changes keyboard selection.
            row.connect('motion-event', () => {
                if (!this._loading) {
                    this._userSelected = true;
                    this._select(index, false);
                }
                return Clutter.EVENT_PROPAGATE;
            });
            row.connect('clicked', () => this._activate(index));
            if (result.section !== section) {
                section = result.section;
                gridRow = null;
                if (section)
                    this._list.add_child(new St.Label({text: section, style_class: 'ab-section'}));
            }
            if (tile) {
                if (!gridRow || this._lines.at(-1).length === columns) {
                    gridRow = new St.BoxLayout({style_class: 'ab-grid-row'});
                    this._list.add_child(gridRow);
                    this._lines.push([]);
                }
                this._lines.at(-1).push(index);
                row.width = Math.floor((this._panel.width - 40 * scale) / columns);
                row.x_expand = false;
                gridRow.add_child(row);
            } else {
                gridRow = null;
                this._lines.push([index]);
                this._list.add_child(row);
            }
            return row;
        });
        this._scroll.visible = results.length > 0 && !this._preview.visible;
        const keep = results.findIndex(r => r.id === selectedId);
        this._select(keep >= 0 ? keep : 0);
    }

    // Up and Down: the same column on the next line, or its last tile.
    _moveLine(step) {
        const current = this._lines.findIndex(line => line.includes(this._selected));
        const line = this._lines[current + step];
        if (line)
            this._select(line[Math.min(this._lines[current].indexOf(this._selected), line.length - 1)]);
    }

    _togglePreview() {
        if (this._preview.visible) {
            this._closePreview();
            return;
        }
        const result = this._results[this._selected];
        if (this._loading || !isFile(result))
            return;
        this._scroll.hide();
        this._escapeHintLabel.text = 'Back';
        this._preview.showResult(result);
    }

    _closePreview() {
        if (!this._preview.visible)
            return;
        this._preview.close();
        this._scroll.visible = this._results.length > 0;
        this._escapeHintLabel.text = this._actionsFor ? 'Back' : 'Close';
    }

    // The arrow keys and late results can change the selection while a
    // preview is open: follow it, or close when it isn't a file.
    _syncPreview(result) {
        if (!this._preview.visible || this._preview.resultId === result.id)
            return;
        if (isFile(result))
            this._preview.showResult(result);
        else
            this._closePreview();
    }

    _select(index, scroll = true) {
        if (this._rows.length === 0) {
            this._selected = 0;
            this._actionsHint.visible = false;
            this._enterHint.visible = this._contextHints.visible = false;
            return;
        }
        this._rows[this._selected]?.setSelected(false);
        this._selected = Math.max(0, Math.min(index, this._rows.length - 1));
        const row = this._rows[this._selected];
        this._previewButton.visible = isFile(this._results[this._selected]);
        row.setSelected(true);
        if (scroll) {
            // New rows have no allocation yet. Reset the first selection
            // directly so a previous scroll offset cannot clip its top edge.
            if (this._selected === 0)
                this._scroll.vadjustment.ease(0, {duration: 0});
            else
                ensureActorVisibleInScrollView(this._scroll, row);
        }

        const result = this._results[this._selected];
        this._enterHint.visible = Boolean(result?.activate || result?.fill);
        this._enterHintLabel.text = result?.fill ? 'Complete'
            : result?.activateLabel ?? (this._actionsFor ? 'Run' : MODE_INFO[this._resultsMode]?.enter ?? 'Open');
        this._syncPreview(result);
        this._escapeHintLabel.text = this._actionsFor || this._preview.visible ? 'Back' : 'Close';
        this._actionsHint.visible = Boolean(result?.actions) && !this._actionsFor;
        this._contextHints.visible = this._actionsHint.visible || this._previewButton.visible;
    }

    _activate(index, alternate = false) {
        if (this._loading)
            return;
        const result = this._results[index];
        if (result?.fill && !alternate) {
            this._fill(result.fill);
            return;
        }
        const action = alternate ? result?.altActivate : result?.activate;
        if (!action)
            return;
        if (result.keepOpen) {
            try {
                action();
                if (this._actionsFor)
                    this._closeActions();
                else
                    this._update();
            } catch (e) {
                Main.notifyError('Could not update favorites', e.message);
            }
            return;
        }
        // In the action list, the choice to learn is the item it was opened for.
        if (this._actionsFor)
            this._onActivated(parse(this._actionsFor.savedText), this._actionsFor.result);
        else
            this._onActivated(this._parsed(), result);
        // Release the grab first so the launched app or window gets focus.
        this.close();
        try {
            const pending = action();
            if (pending instanceof Promise)
                pending.catch(e => Main.notifyError('Could not run action', e.message));
        } catch (e) {
            Main.notifyError('Could not run action', e.message);
        }
    }

    // ── Alt+Enter action list ─────────────────────────────────────────

    _openActions(index) {
        const result = this._results[index];
        if (this._loading || !result?.actions || this._actionsFor)
            return;
        // Late file results must not replace the action list while it is open.
        this._cancelSearch();
        this._actionsFor = {result, actions: result.actions(), savedText: this._entry.text};
        this._chip.text = 'Actions';
        this._enterHintLabel.text = 'Run';
        this._chip.visible = true;
        this._entry.hint_text = `Actions for ${result.title}`;
        this._entry.text = ''; // runs _update, which shows the actions
        this._update();
    }

    // Typing filters the actions.
    _showActions() {
        const query = this._entry.text.trim();
        const actions = this._actionsFor.actions
            .map(a => ({a, score: query ? bestScore(query, [a.title, a.subtitle]) : 0}))
            .filter(({score}) => score !== null)
            .sort((x, y) => (query ? y.score - x.score : 0))
            .map(({a}) => a);
        this._setResults(actions, 'actions');
    }

    // Back to the results the action list was opened from.
    _closeActions() {
        const {savedText} = this._actionsFor;
        this._actionsFor = null;
        this._entry.hint_text = HINT;
        this._entry.text = savedText;
        this._entry.clutter_text.set_cursor_position(-1);
        this._update();
    }

    // Puts text in the bar and keeps it open, e.g. "!gh " from a shortcut.
    _fill(text) {
        this._entry.text = text;
        this._entry.clutter_text.set_cursor_position(-1);
    }

    _onKeyPress(event) {
        const key = event.get_key_symbol();
        if (event.get_state() & Clutter.ModifierType.CONTROL_MASK) {
            const filters = new Map([[Clutter.KEY_0, MODES.ALL], [Clutter.KEY_1, MODES.APPS],
                [Clutter.KEY_2, MODES.FILES], [Clutter.KEY_3, MODES.COMMANDS]]);
            if (filters.has(key)) {
                this._setFilter(filters.get(key));
                return Clutter.EVENT_STOP;
            }
            if (key === Clutter.KEY_space) {
                this._togglePreview();
                return Clutter.EVENT_STOP;
            }
        }
        switch (event.get_key_symbol()) {
        case Clutter.KEY_Tab: {
            const fill = this._results[this._selected]?.fill;
            if (fill)
                this._fill(fill);
            return Clutter.EVENT_STOP; // never move focus out of the entry
        }
        case Clutter.KEY_Escape:
            if (this._preview.visible)
                this._togglePreview();
            else if (this._actionsFor)
                this._closeActions();
            else
                this.close();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Down:
            this._userSelected = true;
            this._moveLine(1);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Up:
            this._userSelected = true;
            this._moveLine(-1);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Left:
        case Clutter.KEY_Right:
            // In a list, they move the text cursor.
            if (!this._lines.some(line => line.length > 1 && line.includes(this._selected)))
                return Clutter.EVENT_PROPAGATE;
            this._userSelected = true;
            this._select(this._selected + (key === Clutter.KEY_Right ? 1 : -1));
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Return:
        case Clutter.KEY_KP_Enter:
            if (event.get_state() & Clutter.ModifierType.MOD1_MASK)
                this._openActions(this._selected);
            else
                this._activate(this._selected, (event.get_state() & Clutter.ModifierType.CONTROL_MASK) !== 0);
            return Clutter.EVENT_STOP;
        default:
            return Clutter.EVENT_PROPAGATE;
        }
    }

    vfunc_button_press_event(event) {
        // A click outside the panel closes the bar.
        const [x, y] = event.get_coords();
        const [px, py] = this._panel.get_transformed_position();
        const [pw, ph] = this._panel.get_transformed_size();
        if (x >= px && x <= px + pw && y >= py && y <= py + ph) {
            // Stopping the press here would cancel the click gesture of the
            // button under the pointer (GNOME 50), so nothing could be clicked.
            return Clutter.EVENT_PROPAGATE;
        }
        this.close();
        return Clutter.EVENT_STOP;
    }
});

function isFile(result) {
    return Boolean(result?.id.startsWith('file:'));
}

function addHint(box, key, action) {
    const hint = new St.BoxLayout({style_class: 'ab-hint', y_align: Clutter.ActorAlign.CENTER});
    hint.add_child(new St.Label({text: key, style_class: 'ab-key', y_align: Clutter.ActorAlign.CENTER}));
    const label = new St.Label({text: action, style_class: 'ab-key-label', y_align: Clutter.ActorAlign.CENTER});
    hint.add_child(label);
    box.add_child(hint);
    return label;
}

function searchingRow(iconName) {
    return {
        id: 'status:searching',
        title: 'Searching…',
        subtitle: '',
        kind: '',
        score: 0,
        createIcon: () => new St.Icon({icon_name: iconName, icon_size: 32, style_class: 'ab-dim'}),
        activate: null,
    };
}

function emptyRow(mode) {
    const [title, subtitle] = mode === MODES.FILES
        ? ['No files found', 'Try another name, or check file search settings with /askbar']
        : mode === 'actions'
            ? ['No matching actions', 'Try another word, or press Esc to return']
            : ['No results', 'Try a different search or choose another filter'];
    return {...searchingRow('system-search-symbolic'), id: 'status:empty', title, subtitle};
}

function errorRow(message) {
    return {
        id: 'status:error',
        title: 'Search failed',
        subtitle: message,
        kind: '',
        score: 0,
        createIcon: () => new St.Icon({icon_name: 'dialog-warning-symbolic', icon_size: 32}),
        activate: null,
    };
}
