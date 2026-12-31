import {bestScore} from './fuzzy.js';

// Examples fill the bar; they never execute an action just by being selected.
export const HELP_TOPICS = [
    ['browse-apps', '/apps — Browse applications', 'Browse installed apps; type to filter, arrows to select, Enter to open', '/apps ', 'grid applications launcher'],
    ['apps', 'Search apps and windows', 'Type an app name or window title', 'firefox', 'applications launch switch'],
    ['files', '@ — Files and projects', 'Try @readme; a bare @ lists recent files', '@', 'folders repositories recent'],
    ['commands', '/ — System actions', 'Browse system actions and your custom commands', '/', 'lock suspend logout restart shutdown dark nightlight dnd screenshot'],
    ['web', '! — Web shortcuts', 'Try !gh ask-bar; Tab completes a shortcut', '!gh ask-bar', 'browser google youtube search websites'],
    ['favorites', 'Pin your favorites — Alt+Enter',
        'Select an app, file, project or command, then choose Pin to Favorites. Clear the search and press Down to see your pins; use Alt+Enter again to unpin.',
        undefined, 'star save home unpin remove'],
    ['actions', 'More actions — Alt+Enter', 'Open in an editor or terminal, copy a path; Esc returns', undefined, 'keyboard shortcuts github gitlab'],
    ['windows', 'Window actions — Alt+Enter',
        'Select an open window, then close, minimize, maximize, keep on top or move it to another workspace or monitor',
        undefined, 'close minimize maximize workspace monitor always on top'],
    ['settings-panels', 'GNOME Settings panels', 'Type a panel name like wifi, bluetooth or displays to open it directly', 'wifi', 'control center preferences network sound power'],
    ['reveal', 'Show a file in Files — Ctrl+Enter', 'Select a file or project, then press Ctrl+Enter', undefined, 'keyboard folder reveal location'],
    ['preview', 'Preview a file — Ctrl+Space', 'Read text or preview an image without opening it; Esc returns', undefined, 'keyboard quick look details'],
    ['navigation', 'Navigate — ↑ ↓, Enter, Esc', 'Arrow keys select, Enter opens, Esc closes', undefined, 'keyboard shortcuts close'],
    ['settings', '/askbar — Ask Bar settings', 'Change the shortcut, search sources, appearance and custom commands', '/askbar', 'preferences configure shortcuts'],
];

export function searchHelp(query) {
    return HELP_TOPICS.map(([id, title, subtitle, fill, keywords]) => ({
        id: `help:${id}`, title, subtitle, fill,
        score: query ? bestScore(query, [title, keywords, subtitle, fill]) : 0,
    })).filter(item => item.score !== null).sort((a, b) => b.score - a.score);
}
