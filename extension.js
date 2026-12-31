import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {MODES} from './core/parse.js';
import {groupResults, rankResults} from './core/search.js';
import {ActionsCatalog} from './providers/actions.js';
import {AppsProvider} from './providers/apps.js';
import {CommandsProvider} from './providers/commands.js';
import {DrivesProvider} from './providers/drives.js';
import {FilesProvider} from './providers/files.js';
import {FavoritesProvider} from './providers/favorites.js';
import {helpEntry, helpResults} from './providers/help.js';
import {LearningStore} from './providers/learning.js';
import {SettingsPanelsProvider} from './providers/settingsPanels.js';
import {WebProvider} from './providers/web.js';
import {WindowsProvider} from './providers/windows.js';
import {AskBar} from './ui/bar.js';

export default class AskBarExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._actions = new ActionsCatalog(this.path);
        this._learning = new LearningStore();
        this._apps = new AppsProvider(this._actions);
        this._windows = new WindowsProvider();
        this._drives = new DrivesProvider(this._settings);
        this._files = new FilesProvider(this._settings, this._actions, this._drives);
        this._web = new WebProvider(this._settings, this.path);
        this._panels = new SettingsPanelsProvider();
        this._commands = new CommandsProvider({
            settings: this._settings,
            openPreferences: () => this.openPreferences(),
        });
        this._favorites = new FavoritesProvider(this._settings, item => {
            if (item.id.startsWith('app:'))
                return this._apps.resolveFavorite(item.id);
            if (item.id.startsWith('cmd:'))
                return this._commands.resolveFavorite(item.id);
            if (item.id.startsWith('settings:'))
                return this._panels.resolveFavorite(item.id);
            return this._files.resolveFavorite(item);
        });

        this._bar = new AskBar({
            settings: this._settings,
            search: (parsed, cancellable) => this._search(parsed, cancellable),
            onOpen: () => {
                this._files.prefetch();
                this._drives.refresh();
            },
            onActivated: (parsed, result) => {
                if (this._settings.get_boolean('learn-choices'))
                    this._learning.record(learningKey(parsed), result.id);
            },
        });
        // "Forget learned choices" in the settings bumps this counter.
        this._settings.connectObject('changed::clear-learning', () => this._learning.clear(), this);
        Main.uiGroup.add_child(this._bar);

        Main.wm.addKeybinding('toggle-shortcut', this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this._bar.toggle());
        Main.overview.connectObject('showing', () => this._bar.close(), this);
    }

    disable() {
        Main.wm.removeKeybinding('toggle-shortcut');
        Main.overview.disconnectObject(this);
        this._settings.disconnectObject(this);
        this._bar.close();
        this._bar.destroy();
        this._bar = null;
        for (const provider of this._providers())
            provider.destroy();
        this._apps = this._windows = this._files = this._web = this._commands = null;
        this._actions = this._learning = this._drives = null;
        this._favorites = this._panels = null;
        this._settings = null;
    }

    _providers() {
        return [this._apps, this._windows, this._files, this._web, this._commands,
            this._actions, this._learning, this._drives, this._favorites,
            this._panels];
    }

    /**
     * @returns {Result[] | Promise<Result[]> | {results: Result[], more: Promise<Result[]>}}
     *     sync for instant sources, a Promise for file search, or both for
     *     the default mode (instant results, then with files added)
     */
    _search(parsed, cancellable) {
        const {mode, query} = parsed;
        const limit = this._settings.get_int('max-results');
        // Boosts results you've picked before for this query (see core/learning.js).
        const learn = results => {
            results = results.map(r => ({...r}));
            if (query && this._settings.get_boolean('learn-choices')) {
                const key = learningKey(parsed);
                for (const r of results)
                    r.score += this._learning.bonus(key, r.id);
            }
            return results;
        };
        const top = results => this._favorites.decorate(learn(results).sort((a, b) => b.score - a.score).slice(0, limit));

        switch (mode) {
        case MODES.APPS:
            return query ? top(this._apps.search(query)) : this._favorites.decorate(this._apps.browse());
        case MODES.HELP:
            return helpResults(query);
        case MODES.FILES:
            // Unmounted drives go last: one Enter mounts them.
            return this._files.search(query, cancellable)
                .then(results => [...top(results), ...this._drives.unmounted()]);
        case MODES.COMMANDS: {
            // Scores only order matches; keep the provider's order when empty.
            const results = this._commands.search(query);
            return query ? top(results) : this._favorites.decorate(results);
        }
        case MODES.WEB:
            return this._web.search(query).slice(0, limit);
        }

        // Default mode: every enabled source ranked together; the web search
        // fallback always stays last.
        if (!query) {
            // Pins first, then every app: the bar shows them as a grid.
            const apps = this._settings.get_boolean('search-apps') ? this._apps.browse() : [];
            const home = this._favorites.home(apps);
            return home.length ? home : [helpEntry()];
        }
        const {instant, pending, fallback} = this._candidates(query, cancellable);
        const rankWithFallback = results => this._favorites.decorate(
            groupResults(rankResults(learn(results), fallback, limit)));

        if (pending.length === 0)
            return rankWithFallback(instant);

        // Files are slower: show the instant results first, then re-rank with
        // the rest when they arrive.
        const more = Promise.all(pending).then(lists => rankWithFallback([...instant, ...lists.flat()]));
        return {results: rankWithFallback(instant), more};
    }

    /**
     * Every enabled default-mode source for a query.
     *
     * @returns {{instant: Result[], pending: Promise<Result[]>[], fallback: Result[]}}
     *     fallback rows go last, in slots the matches leave free
     */
    _candidates(query, cancellable) {
        const on = key => this._settings.get_boolean(key);
        const web = this._web.fallback(query);
        const instant = [
            ...(on('search-apps') ? this._apps.search(query) : []),
            ...(on('search-windows') ? this._windows.search(query) : []),
            ...(on('search-settings') ? this._panels.search(query) : []),
            ...(on('search-commands') ? this._commands.searchQuick(query) : []),
            ...web.filter(r => r.score > 0),
        ];
        const pending = [];
        if (on('search-files'))
            pending.push(this._files.searchTop(query, cancellable, this._settings.get_int('default-file-results')));
        return {instant, pending, fallback: web.filter(r => r.score <= 0)};
    }
}

// What was typed, including the mode prefix, so "@te" and "te" learn separately.
function learningKey({prefix, query}) {
    return `${prefix}${query}`;
}
