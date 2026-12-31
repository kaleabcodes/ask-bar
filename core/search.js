import {bestScore} from './fuzzy.js';

// Loose matching suits names ("vsc"), but in long keyword lists and
// descriptions scattered letters match almost anything: there, only whole
// text counts. The first field is the name.
export function fieldScore(query, fields) {
    const q = query.trim().toLocaleLowerCase();
    return bestScore(q, fields.map((field, i) => (i === 0 || field?.toLocaleLowerCase().includes(q) ? field : null)));
}

// Name intent wins over incidental keyword matches and file-cache matches.
export function appScore(query, fields) {
    const name = fields[0].toLocaleLowerCase();
    const q = query.trim().toLocaleLowerCase();
    if (name === q)
        return 600;
    if (name.startsWith(q))
        return 350;
    if (name.includes(q))
        return 230;
    return fieldScore(q, fields);
}

// An exact app name scores far above everything else; without this cap the
// relative cutoff would hide that app's own windows and other good matches.
const CUTOFF_CAP = 350;
const RELATIVE_CUTOFF = 0.35;

export function rankResults(results, fallback, limit) {
    const sorted = [...results].sort((a, b) => b.score - a.score);
    const best = Math.min(sorted[0]?.score ?? 0, CUTOFF_CAP);
    const matches = sorted.filter(r => r.score >= best * RELATIVE_CUTOFF);
    // Web suggestions come last and only fill slots local matches leave free.
    return [...matches, ...fallback].slice(0, limit);
}

// Short names with a telling icon show as grid tiles; files, windows and web
// searches need their path or full title, so they show as rows.
export function isTile({id}) {
    return /^(app|settings|cmd):/.test(id);
}

/**
 * Splits ranked default-mode results into a grid group and a row group, the
 * one with the best match first, and the web search last.
 */
export function groupResults(results) {
    const web = results.filter(r => r.id.startsWith('web:'));
    const tiles = results.filter(isTile);
    const rows = results.filter(r => !isTile(r) && !r.id.startsWith('web:'));
    const inSection = (list, section) => list.map(r => ({...r, section}));
    const tilesFirst = tiles[0] && tiles[0] === results[0];
    const grid = inSection(tiles, tilesFirst ? undefined : 'Apps and actions');
    const list = inSection(rows, tilesFirst ? 'Files and windows' : 'Best matches');
    return [...(tilesFirst ? [...grid, ...list] : [...list, ...grid]), ...inSection(web, 'Search the web')];
}

export function highlightMatch(text, query) {
    const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const start = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
    if (start < 0)
        return escape(text);
    return `${escape(text.slice(0, start))}<b>${escape(text.slice(start, start + query.length))}</b>${escape(text.slice(start + query.length))}`;
}
