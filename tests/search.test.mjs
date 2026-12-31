// Run with: npm test
import assert from 'node:assert/strict';
import {test} from 'node:test';

import {appScore, fieldScore, groupResults, highlightMatch, rankResults} from '../core/search.js';

const ids = results => results.map(r => r.id);

test('apps: exact name beats prefix, which beats a match inside the name or keywords', () => {
    const exact = appScore('Files', ['Files', 'nautilus']);
    const prefix = appScore('fil', ['Files']);
    const inside = appScore('files', ['Recent Files']);
    const keyword = appScore('files', ['Disk Usage', 'files']);
    assert.ok(exact > prefix && prefix > inside && inside > keyword);
    assert.equal(appScore('zzz', ['Files']), null);
});

test('fields: names match loosely, keywords only as whole text', () => {
    assert.notEqual(fieldScore('vsc', ['Visual Studio Code']), null);
    assert.equal(fieldScore('weather', ['Wellbeing', 'screen time wellness; health; break reminders']), null);
    assert.notEqual(fieldScore('display', ['Screens', null, 'monitor display']), null);
});

test('ranking: web suggestions go last and only use free slots', () => {
    const web = [{id: 'web', score: -1000}];
    const local = [{id: 'b', score: 100}, {id: 'a', score: 200}];
    assert.deepEqual(ids(rankResults(local, web, 8)), ['a', 'b', 'web']);
    assert.deepEqual(ids(rankResults(local, web, 2)), ['a', 'b']);
    assert.deepEqual(ids(rankResults([], web, 8)), ['web']);
});

test('ranking: weak matches are cut, but an exact app name keeps its windows', () => {
    const results = [{id: 'app', score: 600}, {id: 'window', score: 150}, {id: 'weak', score: 60}];
    assert.deepEqual(ids(rankResults(results, [], 8)), ['app', 'window']);
});

test('highlight: marks the match and escapes markup', () => {
    assert.equal(highlightMatch('Firefox', 'fire'), '<b>Fire</b>fox');
    assert.equal(highlightMatch('A <b> & C', 'c'), 'A &lt;b&gt; &amp; <b>C</b>');
    assert.equal(highlightMatch('Files', ''), 'Files');
    assert.equal(highlightMatch('Files', 'xyz'), 'Files');
});

test('groups: the kind with the best match comes first and the web search last', () => {
    const list = names => names.map(id => ({id}));
    assert.deepEqual(ids(groupResults(list(['app:a', 'file:/b', 'cmd:c', 'web:g:x']))),
        ['app:a', 'cmd:c', 'file:/b', 'web:g:x']);
    assert.deepEqual(ids(groupResults(list(['file:/b', 'app:a', 'web:g:x']))), ['file:/b', 'app:a', 'web:g:x']);
    assert.equal(groupResults(list(['app:a']))[0].section, undefined);
});
