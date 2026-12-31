const test = require('node:test');
const assert = require('node:assert/strict');

const { FORMS } = require('../issue-core.js');
const { compare, loadTemplate, parseTemplate } = require('../scripts/check-templates.js');

// A cut-down copy of the site's follow.yml, in the same layout.
const FOLLOW_TEMPLATE = `name: Follow a Site
title: "[Follow] "
labels: ["follow"]
body:
  - type: markdown
    attributes:
      value: |
        ## Follow a Site
        - type: not-a-field
  - type: input
    id: feed_url
    attributes:
      label: Feed URL
      placeholder: "https://example.com/feed.xml"
  - type: input
    id: site_url
    attributes:
      label: Site URL
  - type: input
    id: site_title
    attributes:
      label: Title
  - type: dropdown
    id: roll
    attributes:
      label: Roll
      options:
        - blogroll
        - podroll
      default: 0
    validations:
      required: true
`;

test('a template that matches the app reports no problems', () => {
    const template = parseTemplate(FOLLOW_TEMPLATE);

    assert.deepEqual(template.labels, ['follow']);
    assert.deepEqual(template.fields.map((field) => field.id), ['feed_url', 'site_url', 'site_title', 'roll']);
    assert.deepEqual(template.fields[3].options, ['blogroll', 'podroll']);
    assert.deepEqual(compare(FORMS.follow, template), []);
});

test('renamed fields, changed choices and unfillable fields are reported', () => {
    const renamed = parseTemplate(FOLLOW_TEMPLATE.replace('label: Roll', 'label: Collection').replace('- podroll', '- linkroll'));
    const problems = compare(FORMS.follow, renamed);
    assert.equal(problems.length, 2);
    assert.match(problems[0], /field labels differ/);
    assert.match(problems[1], /choices for "Collection" differ/);

    // A styled-form type breaks if one of the fields it fills becomes a dropdown.
    const asForm = { ...FORMS.follow, delivery: 'template', params: { roll: 'roll', gone: 'missing_id' } };
    assert.deepEqual(compare(asForm, parseTemplate(FOLLOW_TEMPLATE)), [
        'field "roll" is now a dropdown, which GitHub cannot prefill from a link',
        'field id "missing_id" no longer exists in the template',
    ]);
});

test('the reaction form contract matches the PWA prefill parameters', () => {
    const reactionTemplate = `name: "😀 Add a Reaction"
title: "[Reaction] "
labels: ["reaction"]
body:
  - type: input
    id: url
    attributes:
      label: URL
  - type: input
    id: reaction
    attributes:
      label: Reaction
  - type: input
    id: url_title
    attributes:
      label: URL Title (Optional)
`;
    const template = parseTemplate(reactionTemplate);
    assert.deepEqual(template.fields.map((field) => field.id), ['url', 'reaction', 'url_title']);
    assert.deepEqual(compare(FORMS.reaction, template), []);
});

test('the website main template wins, with the immutable candidate used only when missing', async () => {
    const calls = [];
    const loaded = await loadTemplate('reaction', FORMS.reaction, async (url) => {
        calls.push(url);
        return calls.length === 1
            ? { ok: false, status: 404 }
            : { ok: true, status: 200, text: async () => 'reaction template' };
    }, 'abc123');

    assert.equal(calls.length, 2);
    assert.match(calls[0], /\/main\/\.github\/ISSUE_TEMPLATE\/add-reaction\.yml$/);
    assert.match(calls[1], /\/abc123\/\.github\/ISSUE_TEMPLATE\/add-reaction\.yml$/);
    assert.equal(loaded.fallback, 'abc123');
    assert.equal(await loaded.response.text(), 'reaction template');
});

test('other issue templates never use the reaction fallback', async () => {
    const calls = [];
    const loaded = await loadTemplate('readLater', FORMS.readLater, async (url) => {
        calls.push(url);
        return { ok: false, status: 404 };
    }, 'abc123');

    assert.equal(calls.length, 1);
    assert.equal(loaded.fallback, '');
});
