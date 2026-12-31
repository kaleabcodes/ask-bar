// System actions and user-defined commands. No clipboard reads or developer tools.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {bestScore} from '../core/fuzzy.js';
import {run} from '../lib/async.js';

const ICON_SIZE = 24;

export class CommandsProvider {
    constructor({settings, openPreferences}) {
        this._settings = settings;
        this._builtins = [...systemCommands(openPreferences), {
            name: 'help', title: 'Ask Bar Help', keywords: 'help tips guide shortcuts',
            icon: 'help-browser-symbolic', kind: 'Help',
            description: 'Search tips and keyboard shortcuts', fill: '/help ',
        }];
    }

    search(query) {
        const results = this._commands().map(command => ({command,
            score: query ? bestScore(query, [command.name, command.title, command.keywords]) : 0,
        })).filter(r => r.score !== null).sort((a, b) => b.score - a.score);
        const best = results[0]?.score ?? 0;
        return results.filter(r => r.score >= best * 0.5).map(({command, score}) => this._result(command, score));
    }

    searchQuick(query) {
        return query ? this.search(query).map(r => ({...r, score: r.score * 0.85})) : [];
    }

    _commands() {
        return [...this._builtins, ...customCommands(this._settings)];
    }

    resolveFavorite(id) {
        const command = this._commands().find(c => `cmd:${c.name}` === id);
        return command ? this._result(command, 0) : null;
    }

    _result(command, score) {
        return {
            id: `cmd:${command.name}`,
            favorite: command.fill ? undefined : {id: `cmd:${command.name}`, title: command.title},
            title: command.title, subtitle: command.description ??
                (command.state ? `Currently ${command.state.toLowerCase()}` : `/${command.name}`),
            state: command.state,
            kind: command.kind, score, fill: command.fill,
            createIcon: () => commandIcon(command.icon),
            activateLabel: 'Run', activate: command.run ?? null,
        };
    }

    destroy() {}
}

function systemCommands(openPreferences) {
    const interfaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    const notifications = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
    const color = new Gio.Settings({schema_id: 'org.gnome.settings-daemon.plugins.color'});

    return [
        {
            name: 'lock', title: 'Lock Screen', keywords: 'lock away', icon: 'system-lock-screen-symbolic',
            kind: 'System', run: () => Main.screenShield.lock(true),
        },
        {
            name: 'suspend', title: 'Suspend', keywords: 'sleep suspend', icon: 'weather-clear-night-symbolic',
            kind: 'System', run: () => callLogind('Suspend'),
        },
        {
            name: 'logout', title: 'Log Out…', keywords: 'log out sign out session', icon: 'system-log-out-symbolic',
            kind: 'System', description: 'Asks for confirmation',
            run: () => callSessionManager('Logout', new GLib.Variant('(u)', [0])),
        },
        {
            name: 'restart', title: 'Restart…', keywords: 'restart reboot', icon: 'system-reboot-symbolic',
            kind: 'System', description: 'Asks for confirmation', run: () => callSessionManager('Reboot'),
        },
        {
            name: 'shutdown', title: 'Power Off…', keywords: 'power off shut down shutdown', icon: 'system-shutdown-symbolic',
            kind: 'System', description: 'Asks for confirmation', run: () => callSessionManager('Shutdown'),
        },
        {
            name: 'dark', title: 'Toggle Dark Mode', keywords: 'dark light theme appearance', icon: 'dark-mode-symbolic',
            kind: 'System',
            get state() {
                return interfaceSettings.get_string('color-scheme') === 'prefer-dark' ? 'On' : 'Off';
            },
            run: () => {
                const dark = interfaceSettings.get_string('color-scheme') === 'prefer-dark';
                interfaceSettings.set_string('color-scheme', dark ? 'default' : 'prefer-dark');
            },
        },
        {
            name: 'nightlight', title: 'Toggle Night Light', keywords: 'night light blue warm', icon: 'night-light-symbolic',
            kind: 'System',
            get state() {
                return color.get_boolean('night-light-enabled') ? 'On' : 'Off';
            },
            run: () => color.set_boolean('night-light-enabled', !color.get_boolean('night-light-enabled')),
        },
        {
            name: 'dnd', title: 'Toggle Do Not Disturb', keywords: 'do not disturb notifications quiet focus',
            icon: 'notifications-disabled-symbolic', kind: 'System',
            get state() {
                return notifications.get_boolean('show-banners') ? 'Off' : 'On';
            },
            run: () => notifications.set_boolean('show-banners', !notifications.get_boolean('show-banners')),
        },
        {
            name: 'screenshot', title: 'Take Screenshot', keywords: 'screenshot capture screen record',
            icon: 'screenshot-recorded-symbolic', kind: 'System', run: () => Main.screenshotUI.open(),
        },
        {
            name: 'settings', title: 'Open Settings', keywords: 'settings control center preferences',
            icon: 'preferences-system-symbolic', kind: 'System',
            run: () => Shell.AppSystem.get_default().lookup_app('org.gnome.Settings.desktop')?.activate(),
        },
        {
            name: 'askbar', title: 'Ask Bar Settings', keywords: 'ask bar preferences shortcut custom commands',
            icon: 'preferences-other-symbolic', kind: 'System', run: openPreferences,
        },
    ];
}

// Your own commands from the settings: [{"name": "...", "command": "..."}].
function customCommands(settings) {
    let list = [];
    try {
        list = JSON.parse(settings.get_string('custom-commands'));
    } catch {
        return [];
    }
    return (Array.isArray(list) ? list : []).filter(c => typeof c?.name === 'string' && typeof c?.command === 'string' && c.name && c.command).map(c => ({
        name: c.name.toLowerCase().replace(/\s+/g, '-'),
        title: c.name,
        keywords: c.command,
        icon: 'utilities-terminal-symbolic',
        kind: 'Custom',
        description: c.command,
        run: () => runCustom(c),
    }));
}

async function runCustom({name, command}) {
    try {
        await run(['sh', '-c', command]);
    } catch (e) {
        Main.notifyError(`Ask Bar: “${name}” failed`, e.message);
    }
}

// ── Helpers ──────────────────────────────────────────────────────────

// Falls back to a generic icon when the theme lacks the named one.
function commandIcon(name) {
    return new St.Icon({
        gicon: Gio.ThemedIcon.new_from_names([name, 'application-x-executable-symbolic']),
        icon_size: ICON_SIZE,
    });
}

function callLogind(method) {
    Gio.DBus.system.call('org.freedesktop.login1', '/org/freedesktop/login1',
        'org.freedesktop.login1.Manager', method, new GLib.Variant('(b)', [true]),
        null, Gio.DBusCallFlags.NONE, -1, null, null);
}

// These open GNOME's own confirmation dialog.
function callSessionManager(method, params = null) {
    Gio.DBus.session.call('org.gnome.SessionManager', '/org/gnome/SessionManager',
        'org.gnome.SessionManager', method, params,
        null, Gio.DBusCallFlags.NONE, -1, null, null);
}
