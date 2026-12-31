const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const IssueCore = require('../issue-core.js');

class Element {
    constructor(value = '') {
        this.value = value;
        this.hidden = false;
        this.textContent = '';
        this.dataset = {};
        this.listeners = {};
        this.disabled = false;
        this.classes = new Set();
        this.classList = { add: (name) => this.classes.add(name), remove: (name) => this.classes.delete(name) };
    }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    focus() { this.focused = true; }
    click() { this.listeners.click?.(); }
}

function loadShare({ title = 'A title', url = 'https://example.org/a?x=1&y=2#intro', notes = 'private notes' } = {}) {
    const elements = new Map();
    const element = (id, value = '') => {
        if (!elements.has(id)) elements.set(id, new Element(value));
        return elements.get(id);
    };
    element('page-info');
    element('f-title', title);
    element('f-url', url);
    element('f-notes', notes);
    element('f-tags', 'private-tag');
    for (const id of ['quick-reaction', 'reaction-custom', 'reaction-custom-input', 'reaction-custom-status',
        'reaction-other-btn', 'reaction-continue-btn', 'reaction-cancel-btn', 'bookmark-btn', 'response-btn',
        'readlater-btn', 'follow-btn']) element(id);
    const presets = ['❤️', '😂', '🤯', '👏', '👀', '🤔'].map((emoji) => {
        const button = new Element();
        button.dataset.emoji = emoji;
        return button;
    });
    const controls = [...presets, element('reaction-other-btn'), element('reaction-continue-btn'), element('reaction-cancel-btn')];
    const query = new URLSearchParams({ title, url, text: notes });
    const location = { search: `?${query}`, href: '' };
    const document = {
        getElementById: (id) => element(id),
        querySelectorAll: (selector) => selector === '.reaction-button[data-emoji]' ? presets : controls,
    };
    const window = {
        location,
        IssueCore,
        listeners: {},
        addEventListener(type, handler) { this.listeners[type] = handler; },
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('../share.js'), 'utf8'), {
        window, document, URLSearchParams, console, Intl, URL, issueCore: IssueCore,
    });
    return { elements, presets, location, window };
}

test('quick reaction opens one issue with the live title and URL only', () => {
    const { elements, presets, location } = loadShare();
    assert.equal(elements.get('quick-reaction').hidden, false);
    presets[3].click();
    const opened = new URL(location.href);

    assert.equal(opened.origin + opened.pathname, `https://github.com/${IssueCore.TARGET_REPO}/issues/new`);
    assert.equal(opened.searchParams.get('template'), 'add-reaction.yml');
    assert.equal(opened.searchParams.get('url'), 'https://example.org/a?x=1&y=2#intro');
    assert.equal(opened.searchParams.get('reaction'), '👏');
    assert.equal(opened.searchParams.get('url_title'), 'A title');
    assert.equal(opened.searchParams.has('notes'), false);
    assert.equal(opened.searchParams.has('tags'), false);
    presets[3].click();
    assert.equal(location.href, opened.href);
});

test('custom reaction has inline validation, explicit continue and cancel', () => {
    const { elements, presets, location } = loadShare({ title: '', notes: '' });
    elements.get('reaction-other-btn').click();
    assert.equal(elements.get('reaction-custom').hidden, false);
    elements.get('reaction-custom-input').value = 'A';
    elements.get('reaction-custom-input').listeners.input();
    assert.match(elements.get('reaction-custom-status').textContent, /one emoji/);
    elements.get('reaction-custom-input').value = '👨‍👩‍👧';
    elements.get('reaction-custom-input').listeners.input();
    assert.equal(elements.get('reaction-custom-status').textContent, '');
    elements.get('reaction-continue-btn').click();
    const opened = new URL(location.href);
    assert.equal(opened.searchParams.get('reaction'), '👨‍👩‍👧');
    assert.equal(opened.searchParams.has('url_title'), false);
    assert.equal(opened.searchParams.get('title'), '[Reaction] 👨‍👩‍👧 example.org');
    assert.ok(presets.every((button) => button.disabled));

    const canceled = loadShare();
    canceled.elements.get('reaction-other-btn').click();
    canceled.elements.get('reaction-cancel-btn').click();
    assert.equal(canceled.elements.get('reaction-custom').hidden, true);
    assert.equal(canceled.location.href, '');
});

test('a back-forward cache restore re-enables reaction controls for another attempt', () => {
    const { presets, location, window } = loadShare();
    presets[0].click();
    const controls = [...presets];
    assert.ok(controls.every((button) => button.disabled));

    window.listeners.pageshow({ persisted: false });
    assert.ok(controls.every((button) => button.disabled));

    window.listeners.pageshow({ persisted: true });
    assert.ok(controls.every((button) => !button.disabled));
    presets[1].click();
    assert.equal(new URL(location.href).searchParams.get('reaction'), '😂');
});

test('quick reaction stays hidden until the current URL is absolute HTTP or HTTPS', () => {
    const { elements } = loadShare({ url: 'just a note' });
    assert.equal(elements.get('quick-reaction').hidden, true);
    elements.get('f-url').value = 'javascript:alert(1)';
    elements.get('f-url').listeners.input();
    assert.equal(elements.get('quick-reaction').hidden, true);
    elements.get('f-url').value = 'https://example.net/path';
    elements.get('f-url').listeners.input();
    assert.equal(elements.get('quick-reaction').hidden, false);
});
