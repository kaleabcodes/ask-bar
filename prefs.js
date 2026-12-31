import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {mergeBangs} from './core/web.js';

export default class AskBarPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings;
        window.set_default_size(640, 720);

        window.add(generalPage(settings));
        window.add(searchPage(settings));
        window.add(customPage(settings));
    }
}

// ── Pages ────────────────────────────────────────────────────────────

function generalPage(settings) {
    const page = new Adw.PreferencesPage({title: 'General', icon_name: 'preferences-system-symbolic'});

    const open = new Adw.PreferencesGroup();
    open.add(shortcutRow(settings));
    page.add(open);

    const theme = new Adw.PreferencesGroup({title: 'Theme'});
    theme.add(themePicker(settings));
    page.add(theme);

    const layout = new Adw.PreferencesGroup({title: 'Size and position'});
    layout.add(spinRow(settings, 'panel-width', 'Width', 'In pixels', 480, 1200, 20));
    layout.add(spinRow(settings, 'panel-position', 'Distance from the top', 'In percent of the screen height', 5, 50, 1));
    layout.add(switchRow(settings, 'compact-mode', 'Small icons', 'Fits more results, without descriptions'));
    page.add(layout);

    const reset = new Adw.PreferencesGroup();
    const resetRow = new Adw.ButtonRow({title: 'Reset Settings'});
    resetRow.add_css_class('destructive-action');
    resetRow.connect('activated', () => confirm(page, 'Reset settings?',
        'Your favorites, commands, web shortcuts and learned choices are kept.', 'Reset', () => {
            for (const key of settings.settings_schema.list_keys()) {
                // Resetting clear-learning would count as "forget".
                if (!key.startsWith('custom-') && key !== 'clear-learning' && key !== 'pinned-favorites')
                    settings.reset(key);
            }
        }));
    reset.add(resetRow);
    page.add(reset);
    return page;
}

function searchPage(settings) {
    const page = new Adw.PreferencesPage({title: 'Search', icon_name: 'system-search-symbolic'});

    const sources = new Adw.PreferencesGroup({
        title: 'Show in results',
        description: 'Apps always show. Prefixes like @ and / work even when a source is off.',
    });
    sources.add(switchRow(settings, 'search-files', 'Files and projects', null));
    sources.add(switchRow(settings, 'search-windows', 'Open windows', null));
    sources.add(switchRow(settings, 'search-settings', 'Settings and actions', 'Like “wifi”, “lock” or your own commands'));
    page.add(sources);

    const files = new Adw.PreferencesGroup({title: 'Files'});
    files.add(switchRow(settings, 'search-drives', 'Search other drives', 'Mounted drives and USB sticks'));
    page.add(files);

    const web = new Adw.PreferencesGroup({title: 'Web'});
    web.add(switchRow(settings, 'web-fallback', 'Offer a web search', 'Also opens web addresses you type'));
    const engine = engineRow(settings);
    settings.bind('web-fallback', engine, 'sensitive', Gio.SettingsBindFlags.GET);
    web.add(engine);
    page.add(web);

    const learning = new Adw.PreferencesGroup({title: 'Learning'});
    learning.add(switchRow(settings, 'learn-choices', 'Learn from your choices',
        'Results you pick often come first. Stored only on this computer.'));
    const forget = new Adw.ButtonRow({title: 'Forget Learned Choices'});
    forget.connect('activated', () => confirm(page, 'Forget learned choices?',
        'Results go back to their normal order.', 'Forget', () =>
            settings.set_int('clear-learning', settings.get_int('clear-learning') + 1)));
    learning.add(forget);
    page.add(learning);
    return page;
}

function customPage(settings) {
    const page = new Adw.PreferencesPage({title: 'Commands', icon_name: 'utilities-terminal-symbolic'});
    page.add(new JsonListGroup({
        settings,
        key: 'custom-commands',
        title: 'Custom commands',
        description: 'Run with / followed by the name. Commands run with sh -c.',
        fields: [['name', 'Name'], ['command', 'Shell command']],
        rowTitle: item => item.name || 'New command',
        rowSubtitle: item => item.command,
    }));
    page.add(new JsonListGroup({
        settings,
        key: 'custom-web-shortcuts',
        title: 'Web shortcuts',
        description: 'Search with ! followed by the key, e.g. !gh gnome. Use %s in the URL for the search text. ' +
            'Built in: g, ddg, gh, yt, so, w, mdn, npm, pypi, maps (a custom key replaces a built-in one).',
        fields: [['key', 'Key (e.g. gl)'], ['name', 'Name'], ['url', 'URL with %s']],
        rowTitle: item => (item.key ? `!${item.key}  ${item.name ?? ''}` : 'New shortcut'),
        rowSubtitle: item => item.url,
    }));
    return page;
}

// ── Rows ─────────────────────────────────────────────────────────────

function switchRow(settings, key, title, subtitle) {
    const row = new Adw.SwitchRow({title});
    if (subtitle)
        row.set_subtitle(subtitle);
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function spinRow(settings, key, title, subtitle, min, max, step) {
    const row = Adw.SpinRow.new_with_range(min, max, step);
    row.set_title(title);
    if (subtitle)
        row.set_subtitle(subtitle);
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

// A dropdown for a string setting; `options` is [[value, label], ...].
function comboRow(settings, key, title, options) {
    const row = new Adw.ComboRow({title, model: Gtk.StringList.new(options.map(([, label]) => label))});
    const sync = () => {
        const index = options.findIndex(([value]) => value === settings.get_string(key));
        row.selected = Math.max(0, index);
    };
    sync();
    row.connect('notify::selected', () => settings.set_string(key, options[row.selected][0]));
    settings.connect(`changed::${key}`, sync);
    return row;
}

// Default search engine, from the built-in and custom web shortcuts.
function engineRow(settings) {
    const engines = () => {
        let custom = [];
        try {
            custom = JSON.parse(settings.get_string('custom-web-shortcuts'));
        } catch {
            // Invalid JSON: offer the built-in shortcuts only.
        }
        return mergeBangs(Array.isArray(custom) ? custom : []);
    };
    return comboRow(settings, 'default-search-engine', 'Search engine',
        engines().map(b => [b.key, `${b.name}  (!${b.key})`]));
}

// Click the row, then press the keys.
function shortcutRow(settings) {
    const row = new Adw.ActionRow({title: 'Keyboard shortcut', subtitle: 'Opens and closes Ask Bar', activatable: true});
    const label = new Gtk.Label({css_classes: ['dim-label']});
    const sync = () => {
        const [, keyval, mods] = Gtk.accelerator_parse(settings.get_strv('toggle-shortcut')[0] ?? '');
        label.label = keyval ? Gtk.accelerator_get_label(keyval, mods) : 'Not set';
    };
    sync();
    settings.connect('changed::toggle-shortcut', sync);
    row.add_suffix(label);
    row.connect('activated', () => captureShortcut(row, settings));
    return row;
}

function captureShortcut(parent, settings) {
    const dialog = new Adw.AlertDialog({
        heading: 'Press the new shortcut',
        body: 'Use Ctrl, Alt or Super with another key. Esc cancels.\nIf nothing happens, GNOME already uses that shortcut.',
    });
    dialog.add_response('cancel', 'Cancel');
    dialog.add_response('default', 'Use Alt+Space');
    dialog.connect('response', (_dialog, response) => {
        if (response === 'default')
            settings.reset('toggle-shortcut');
    });
    const keys = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
    keys.connect('key-pressed', (_keys, keyval, _keycode, state) => {
        const mods = state & Gtk.accelerator_get_default_mod_mask();
        const key = Gdk.keyval_to_lower(keyval);
        // Shift alone would take over normal typing.
        if (!(mods & ~Gdk.ModifierType.SHIFT_MASK) || !Gtk.accelerator_valid(key, mods))
            return Gdk.EVENT_PROPAGATE;
        settings.set_strv('toggle-shortcut', [Gtk.accelerator_name(key, mods)]);
        dialog.close();
        return Gdk.EVENT_STOP;
    });
    dialog.add_controller(keys);
    dialog.present(parent);
}

// [id, name, background, text, selection], as in stylesheet.css.
const THEMES = [
    ['dark', 'Dark', '#222226', '#f5f5f7', '#3a3a3e'],
    ['light', 'Light', '#fafafb', '#222226', '#e6e6e7'],
];

// One small preview of the bar per theme.
function themePicker(settings) {
    const css = new Gtk.CssProvider();
    css.load_from_string(`
        .ab-swatch { border-radius: 10px; border: 1px solid alpha(currentColor, 0.15); padding: 14px 16px; }
        .ab-swatch-bar { border-radius: 3px; min-height: 5px; min-width: 70px; }
        .ab-swatch-tile { border-radius: 7px; min-width: 34px; min-height: 34px; }
        .ab-swatch-icon { border-radius: 4px; min-width: 16px; min-height: 16px; }
        .ab-theme-button { padding: 8px; }
        ${THEMES.map(([id, , background, text, selection]) => `
        .ab-swatch-${id} { background: ${background}; }
        .ab-swatch-${id} .ab-swatch-bar { background: alpha(${text}, 0.55); }
        .ab-swatch-${id} .ab-swatch-icon { background: alpha(${text}, 0.35); }
        .ab-swatch-${id} .ab-swatch-tile.selected { background: ${selection}; }`).join('')}`);
    Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

    const box = new Gtk.Box({spacing: 8, homogeneous: true});
    const buttons = new Map();
    for (const [id, name] of THEMES) {
        const tiles = new Gtk.Box({spacing: 8});
        for (let i = 0; i < 5; i++) {
            const tile = new Gtk.CenterBox({css_classes: i ? ['ab-swatch-tile'] : ['ab-swatch-tile', 'selected']});
            tile.set_center_widget(new Gtk.Box({css_classes: ['ab-swatch-icon'], valign: Gtk.Align.CENTER}));
            tiles.append(tile);
        }
        const swatch = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 12,
            css_classes: ['ab-swatch', `ab-swatch-${id}`]});
        swatch.append(new Gtk.Box({css_classes: ['ab-swatch-bar'], halign: Gtk.Align.START}));
        swatch.append(tiles);
        const content = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6});
        content.append(swatch);
        content.append(new Gtk.Label({label: name}));
        const button = new Gtk.ToggleButton({child: content, css_classes: ['flat', 'ab-theme-button'],
            group: buttons.values().next().value ?? null});
        button.connect('toggled', () => {
            if (button.active && settings.get_string('theme') !== id)
                settings.set_string('theme', id);
        });
        buttons.set(id, button);
        box.append(button);
    }
    const sync = () => buttons.get(settings.get_string('theme'))?.set_active(true);
    sync();
    settings.connect('changed::theme', sync);
    return box;
}

function confirm(parent, heading, body, action, onConfirm) {
    const dialog = new Adw.AlertDialog({heading, body, default_response: 'cancel', close_response: 'cancel'});
    dialog.add_response('cancel', 'Cancel');
    dialog.add_response('ok', action);
    dialog.set_response_appearance('ok', Adw.ResponseAppearance.DESTRUCTIVE);
    dialog.connect('response', (_dialog, response) => {
        if (response === 'ok')
            onConfirm();
    });
    dialog.present(parent);
}

// ── Editable JSON list ───────────────────────────────────────────────

// Edits a JSON-array string setting: one expandable row per item with a
// text field per property, plus Add and Remove buttons. Saves on every edit.
const JsonListGroup = GObject.registerClass(
class JsonListGroup extends Adw.PreferencesGroup {
    constructor({settings, key, title, description, fields, rowTitle, rowSubtitle}) {
        super({title, description});
        this._settings = settings;
        this._key = key;
        this._fields = fields;
        this._rowTitle = rowTitle;
        this._rowSubtitle = rowSubtitle;
        this._rows = [];

        const add = new Gtk.Button({icon_name: 'list-add-symbolic', valign: Gtk.Align.CENTER});
        add.add_css_class('flat');
        add.set_tooltip_text('Add');
        add.connect('clicked', () => {
            this._addRow({});
            this._save();
        });
        this.set_header_suffix(add);

        for (const item of this._load())
            this._addRow(item);
    }

    _load() {
        try {
            const list = JSON.parse(this._settings.get_string(this._key));
            return Array.isArray(list) ? list : [];
        } catch {
            return [];
        }
    }

    _addRow(item) {
        const row = new Adw.ExpanderRow({title: this._rowTitle(item), subtitle: this._rowSubtitle(item) ?? ''});
        const entries = this._fields.map(([field, label]) => {
            const entry = new Adw.EntryRow({title: label, text: item[field] ?? ''});
            entry.connect('changed', () => {
                const current = this._itemOf(entries);
                row.title = this._rowTitle(current);
                row.subtitle = this._rowSubtitle(current) ?? '';
                this._save();
            });
            row.add_row(entry);
            return entry;
        });

        const remove = new Gtk.Button({icon_name: 'user-trash-symbolic', valign: Gtk.Align.CENTER});
        remove.add_css_class('flat');
        remove.set_tooltip_text('Remove');
        remove.connect('clicked', () => {
            this.remove(row);
            this._rows = this._rows.filter(r => r.row !== row);
            this._save();
        });
        row.add_suffix(remove);
        row.set_expanded(Object.keys(item).length === 0);

        this._rows.push({row, entries});
        this.add(row);
    }

    _itemOf(entries) {
        return Object.fromEntries(this._fields.map(([field], i) => [field, entries[i].text.trim()]));
    }

    _save() {
        const list = this._rows.map(({entries}) => this._itemOf(entries));
        this._settings.set_string(this._key, JSON.stringify(list));
    }
});
