// Exercise the overlay controller without a running desktop.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import {MODES, parse} from '../core/parse.js';

function controller(search) {
    const notifications = [];
    const context = {
        MODES, parse, Promise, console,
        St: {Widget: class {}, Icon: class {}, ThemeContext: {get_for_stage: () => ({scale_factor: 1})}},
        Gio: {Cancellable: class { cancel() {} }},
        GObject: {registerClass: cls => cls},
        Clutter: {EVENT_STOP: true, EVENT_PROPAGATE: false, KEY_Down: 1, KEY_Up: 2, KEY_1: 3, ModifierType: {CONTROL_MASK: 4, MOD1_MASK: 8}},
        Main: {
            popModal() {},
            notifyError: (...args) => notifications.push(args),
            layoutManager: {
                currentMonitor: {index: 0},
                getWorkAreaForMonitor: () => ({x: 100, y: 24, width: 800, height: 576}),
            },
        },
        global: {stage: {}},
        isCancelled: () => false,
        ensureActorVisibleInScrollView() {},
        ResultRow: class { connect() {} setSelected() {} },
    };
    const source = readFileSync(new URL('../ui/bar.js', import.meta.url), 'utf8')
        .replace(/^import .*;\n/gm, '')
        .replace('export const AskBar =', 'globalThis.AskBar =');
    vm.runInNewContext(source, context);
    const bar = Object.create(context.AskBar.prototype);
    Object.assign(bar, {
        _search: search, _generation: 0, _cancellable: null, _grab: {},
        _actionsFor: null, _results: [], _selected: 0, _userSelected: false,
        _rows: [], _list: {destroy_all_children() {}, add_child() {}},
        _entry: {text: '@old'}, _modeIcon: {}, _chip: {}, _enterHintLabel: {},
        _enterHint: {}, _escapeHintLabel: {}, _actionsHint: {}, _contextHints: {},
        _filter: MODES.ALL, _suggestions: false, _grid: false, _loading: false,
        _preserveSelection: false, _gridColumns: 6,
        _filters: {}, _filterButtons: new Map(), _status: {show() {}, hide() {}},
        _previewButton: {},
        _preview: {
            visible: false, resultId: null, setMaxHeight() {},
            showResult({id}) { this.visible = true; this.resultId = id; },
            close() { this.visible = false; this.resultId = null; },
        },
        _footer: {visible: true},
        _settings: {
            get_string: () => 'pointer',
            get_boolean: () => false,
            get_int: key => ({'panel-width': 680, 'panel-position': 50})[key],
        },
        _scroll: {hide() { this.visible = false; }, set_style(style) { this.style = style; },
            vadjustment: {value: 80, ease(value) { this.value = value; }}},
        _panel: {set_pivot_point() {}, set_position(x, y) { this.x = x; this.y = y; }},
        hide() {},
        _setResults(results, mode) { this._results = results; this._resultsMode = mode; },
    });
    return {bar, notifications};
}

const deferred = () => {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return {promise, resolve};
};

test('closing invalidates late results, even when the provider ignores cancellation', async () => {
    for (const progressive of [false, true]) {
        const pending = deferred();
        const {bar} = controller(() => progressive ? {results: [], more: pending.promise} : pending.promise);
        bar._update();
        bar.close();
        pending.resolve([{id: 'late'}]);
        await pending.promise;
        assert.equal(bar._results.length, 0);
        assert.equal(bar.isOpen, false);
    }
});

test('old matches stay visible but cannot be activated while a new search loads', async () => {
    const pending = deferred();
    const {bar} = controller(() => pending.promise);
    bar._resultsMode = MODES.FILES;
    bar._results = [{id: 'old', activate() { assert.fail('stale item activated'); }}];
    bar._update();
    assert.equal(bar._results[0].id, 'old');
    assert.equal(bar._status.text, 'Searching…');
    bar._activate(0);
    pending.resolve([{id: 'new'}]);
    await pending.promise;
    assert.equal(bar._results[0].id, 'new');
});

test('superseded searches cannot replace newer results', async () => {
    const old = deferred();
    const {bar} = controller(() => old.promise);
    bar._update();
    bar._search = () => [{id: 'new'}];
    bar._entry.text = '@new';
    bar._update();
    old.resolve([{id: 'old'}]);
    await old.promise;
    assert.equal(bar._results[0].id, 'new');
});

test('layout leaves space below the bar on short monitors', () => {
    const {bar} = controller();
    bar._placePanel();
    assert.equal(bar._panel.x, 160);
    assert.equal(bar._panel.y, 312);
    assert.equal(bar._scroll.style, 'max-height: 112px;');
});

test('empty states explain how to continue and do not advertise an Enter action', () => {
    const {bar} = controller();
    delete bar._setResults;
    bar._setResults([], MODES.FILES);
    assert.equal(bar._results[0].title, 'No files found');
    assert.ok(bar._results[0].subtitle.includes('/askbar'));
    assert.equal(bar._enterHint.visible, false);
    bar._setResults([], 'actions');
    assert.equal(bar._results[0].title, 'No matching actions');
    bar._setResults([], null);
    assert.equal(bar._results.length, 0);
    assert.equal(bar._scroll.visible, false);
});

test('Enter hints follow the selected result and Escape goes back from actions', () => {
    const {bar} = controller();
    delete bar._setResults;
    bar._setResults([{id: 'cmd:lock', activate() {}, activateLabel: 'Run'}], MODES.ALL);
    assert.equal(bar._enterHintLabel.text, 'Run');
    assert.equal(bar._enterHint.visible, true);
    assert.equal(bar._scroll.vadjustment.value, 0, 'a fresh first result starts at the top');
    bar._setResults([{id: 'help', fill: '/help '}], MODES.ALL);
    assert.equal(bar._enterHintLabel.text, 'Complete');
    assert.equal(bar._contextHints.visible, false, 'no Tab hint repeating Enter');
    bar._actionsFor = {};
    bar._setResults([{id: 'action:open', activate() {}}], 'actions');
    assert.equal(bar._escapeHintLabel.text, 'Back');
    assert.equal(bar._enterHintLabel.text, 'Run');
});

test('the bar opens slim: an empty search lists nothing until you ask', () => {
    let searches = 0;
    const {bar} = controller(() => { searches++; return [{id: 'app:a', title: 'A', activate() {}}]; });
    delete bar._setResults;
    bar._entry.text = '';
    bar._update();
    assert.equal(searches, 0);
    assert.equal(bar._scroll.visible, false);
    assert.equal(bar._filters.visible, false);
    bar._onKeyPress({get_key_symbol: () => 1, get_state: () => 0});
    assert.equal(bar._results[0].id, 'app:a');
    assert.equal(bar._scroll.visible, true);
});

test('switching the filter from the action list keeps the original search', () => {
    const {bar} = controller(() => []);
    bar._entry = {text: 'copy', clutter_text: {set_cursor_position() {}}, grab_key_focus() {}};
    bar._actionsFor = {savedText: '@readme'};
    bar._setFilter(MODES.APPS);
    assert.equal(bar._entry.text, 'readme');
    assert.equal(bar._actionsFor, null);
});

test('an open preview follows the selection and closes on results that are not files', () => {
    const {bar} = controller();
    delete bar._setResults;
    const file = id => ({id, title: id, activate() {}});
    bar._setResults([file('file:/a'), file('file:/b'), file('app:c')], MODES.ALL);
    bar._togglePreview();
    assert.equal(bar._preview.resultId, 'file:/a');
    assert.equal(bar._escapeHintLabel.text, 'Back');
    bar._select(1);
    assert.equal(bar._preview.resultId, 'file:/b');
    // Late results must not bring the list back behind the preview.
    bar._preserveSelection = true;
    bar._setResults([file('app:c'), file('file:/a'), file('file:/b')], MODES.ALL);
    assert.equal(bar._preview.resultId, 'file:/b');
    assert.equal(bar._scroll.visible, false);
    bar._select(0);
    assert.equal(bar._preview.visible, false);
    assert.equal(bar._scroll.visible, true);
    assert.equal(bar._escapeHintLabel.text, 'Close');
});

test('the footer offers Preview for files and Actions where there are any', () => {
    const {bar} = controller();
    delete bar._setResults;
    bar._setResults([{id: 'file:/a', activate() {}, actions() {}}, {id: 'web:g:a', activate() {}}], MODES.ALL);
    assert.equal(bar._previewButton.visible, true);
    assert.equal(bar._actionsHint.visible, true);
    bar._select(1);
    assert.equal(bar._contextHints.visible, false);
});

test('action failures are reported after releasing the modal grab', async () => {
    for (const async of [false, true]) {
        const {bar, notifications} = controller();
        bar._onActivated = () => {};
        bar._results = [{id: 'broken', activate: () => {
            assert.equal(bar.isOpen, false);
            if (async)
                return Promise.reject(new Error('Unavailable'));
            throw new Error('Unavailable');
        }}];
        bar._activate(0);
        await Promise.resolve();
        assert.equal(notifications[0][1], 'Unavailable');
    }
});

test('presses inside the panel reach its buttons; presses outside close the bar', () => {
    const {bar} = controller();
    bar._panel.get_transformed_position = () => [100, 100];
    bar._panel.get_transformed_size = () => [640, 300];
    assert.equal(bar.vfunc_button_press_event({get_coords: () => [700, 120]}), false);
    assert.equal(bar.isOpen, true);
    assert.equal(bar.vfunc_button_press_event({get_coords: () => [50, 120]}), true);
    assert.equal(bar.isOpen, false);
});
