// Run with: npm test
import assert from 'node:assert/strict';
import {test} from 'node:test';

import {bestScore, fuzzyScore} from '../core/fuzzy.js';
import {MODES, parse} from '../core/parse.js';

test('parse: prefixes select a mode', () => {
    assert.deepEqual(parse('/apps fire'), {mode: MODES.APPS, prefix: '/apps ', query: 'fire'});
    assert.deepEqual(parse('firefox'), {mode: MODES.ALL, prefix: '', query: 'firefox'});
    assert.deepEqual(parse('@readme'), {mode: MODES.FILES, prefix: '@', query: 'readme'});
    assert.deepEqual(parse('/ lock'), {mode: MODES.COMMANDS, prefix: '/', query: 'lock'});
    assert.deepEqual(parse('!gh gnome'), {mode: MODES.WEB, prefix: '!', query: 'gh gnome'});
});

test('parse: a path starting with / is not a command', () => {
    assert.equal(parse('/usr/bin').mode, MODES.ALL);
});

test('fuzzy: prefix and word-start matches rank higher', () => {
    const firefox = fuzzyScore('fire', 'Firefox');
    const other = fuzzyScore('fire', 'Keyboard Configurator');
    assert.ok(firefox > (other ?? -Infinity));
    assert.ok(fuzzyScore('term', 'GNOME Terminal') > fuzzyScore('term', 'Determination'));
});

test('fuzzy: scattered matches work, missing letters do not', () => {
    assert.notEqual(fuzzyScore('vsc', 'Visual Studio Code'), null);
    assert.equal(fuzzyScore('xyz', 'Firefox'), null);
    assert.equal(fuzzyScore('', 'anything'), 0);
});

test('fuzzy: later fields count less', () => {
    const byName = bestScore('code', ['Code', 'editor']);
    const byKeyword = bestScore('code', ['Text Editor', 'code']);
    assert.ok(byName > byKeyword);
    assert.equal(bestScore('zzz', ['a', null, 'b']), null);
});
