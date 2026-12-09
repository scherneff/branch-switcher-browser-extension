import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const popupScript = await readFile(new URL('../dist/popup.js', import.meta.url), 'utf8');
const saved = (...branches) => branches.map((branch) => ({ label: branch, branch }));

class Control extends EventTarget {
  constructor(isSelect = false) {
    super();
    this.isSelect = isSelect;
    this.value = '';
    this.children = [];
    this.dataset = {};
    this.disabled = false;
    this.checked = false;
    this.attributes = new Map();
    this.hidden = false;
  }

  replaceChildren(...children) {
    this.children = children;
    if (this.isSelect) this.value = children[0]?.value ?? '';
  }

  append(...children) {
    this.children.push(...children);
    const child = children[0];
    if (this.isSelect && this.children.length === 1) this.value = child.value;
  }

  get options() {
    return this.children;
  }

  focus() {
    this.focused = true;
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  click() {
    this.dispatchEvent(new Event('click'));
  }

  scrollIntoView() {}
}

async function openPopup(initial = {}, tabs = [
  { id: 1, url: 'https://da.live/canvas?ref=feature%2Fone&mode=edit#/org/site/page' },
]) {
  const controls = Object.fromEntries([
    'branch-form', 'branch', 'branch-label', 'branches', 'branch-options-toggle', 'enabled', 'status', 'scope',
    'saved-branch-controls', 'saved-branch', 'saved-branch-name', 'saved-branch-ref', 'rename-branch', 'delete-branch',
    'project-form', 'project-controls', 'project-url', 'refresh-project', 'project-status',
  ].map((id) => [id, new Control(['saved-branch', 'scope'].includes(id))]));
  controls.scope.value = 'current';
  controls.branches.hidden = true;
  const storage = {
    branches: saved('feature/one', 'feature/two'),
    lastBranch: 'feature/one',
    enabled: true,
    scope: 'current',
    ...initial,
  };
  const updates = [];
  const stateAtUpdate = [];
  const queryOptions = [];
  const requests = [];
  let fetchResponse = async () => { throw new Error('Unexpected GitHub request.'); };
  let queries = 0;
  let failWrite = false;
  let beforeWrite = async () => {};
  runInNewContext(popupScript, {
    URL,
    Error,
    AbortSignal,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return fetchResponse(url, options);
    },
    document: {
      querySelector: (selector) => controls[selector.slice(1)],
      createElement: () => new Control(),
    },
    chrome: {
      storage: {
        local: {
          get: async () => structuredClone(storage),
          set: async (values) => {
            if (failWrite) throw new Error('Storage unavailable.');
            await beforeWrite(values);
            Object.assign(storage, structuredClone(values));
          },
        },
      },
      tabs: {
        query: async (options) => {
          queries++;
          queryOptions.push(structuredClone(options));
          return structuredClone(options.active
            ? tabs.filter((tab) => tab.active !== false) : tabs);
        },
        update: async (id, values) => {
          stateAtUpdate.push(structuredClone(storage));
          updates.push({ id, ...values });
        },
      },
    },
  });
  await setImmediate();
  return {
    controls, storage, updates, stateAtUpdate, requests, queryOptions,
    get queries() { return queries; },
    failWrites(value = true) { failWrite = value; },
    beforeWrite(handler) { beforeWrite = handler; },
    mockFetch(handler) { fetchResponse = handler; },
    choices() { return controls.branches.children.filter((option) => option.getAttribute('role') === 'option'); },
    async chooseBranch(branch) {
      controls['branch-options-toggle'].click();
      const option = controls.branches.children.find((choice) => choice.value === branch);
      assert.ok(option, `Expected a saved choice for ${branch}`);
      option.click();
      await setImmediate();
    },
    async fire(id, type = 'click', properties = {}) {
      const event = new Event(type, { cancelable: true });
      Object.assign(event, properties);
      controls[id].dispatchEvent(event);
      await setImmediate();
      return event;
    },
  };
}

function assertOverrideUnchanged(popup) {
  assert.equal(popup.controls.branch.value, 'feature/one');
  assert.equal(popup.controls.enabled.checked, true);
  assert.equal(popup.storage.lastBranch, 'feature/one');
  assert.equal(popup.storage.enabled, true);
  assert.equal(popup.queries, 0);
  assert.deepEqual(popup.updates, []);
}

test('editing a label persists and updates both lists without changing the saved Git branch', async () => {
  const popup = await openPopup();
  popup.controls['saved-branch-name'].value = '  release/next  ';
  await popup.fire('rename-branch');
  assert.deepEqual(popup.storage.branches, [
    { label: 'release/next', branch: 'feature/one' },
    { label: 'feature/two', branch: 'feature/two' },
  ]);
  assert.deepEqual(popup.choices().map((option) => option.value), ['feature/one', 'feature/two']);
  assert.equal(popup.choices()[0].children[0].textContent, 'release/next');
  assert.equal(popup.choices()[0].children[1].textContent, 'feature/one');
  assert.equal(popup.choices()[0].getAttribute('aria-selected'), 'true');
  assert.equal(popup.controls['saved-branch'].value, 'feature/one');
  assert.equal(popup.controls['saved-branch-name'].value, 'release/next');
  assert.equal(popup.controls['saved-branch-ref'].textContent, 'feature/one');
  assertOverrideUnchanged(popup);

  const reopened = await openPopup(popup.storage);
  assert.equal(reopened.controls['saved-branch'].value, 'feature/one');
  assert.equal(reopened.controls['saved-branch-name'].value, 'release/next');
  assert.equal(reopened.controls.branch.value, 'feature/one');
});

test('matching labels do not merge entries for different Git branches', async () => {
  const popup = await openPopup({ branches: saved('feature/one', 'feature/two', 'Feature/two') });
  popup.controls['saved-branch-name'].value = ' feature/two ';
  await popup.fire('rename-branch');
  assert.deepEqual(popup.storage.branches, [
    { label: 'feature/two', branch: 'feature/one' },
    ...saved('feature/two', 'Feature/two'),
  ]);
  assert.equal(popup.controls['saved-branch'].value, 'feature/one');
  assertOverrideUnchanged(popup);
});

test('empty labels are rejected and Enter saves labels without submitting the main form', async () => {
  const popup = await openPopup();
  popup.controls['saved-branch-name'].value = '   ';
  const event = await popup.fire('saved-branch-name', 'keydown', { key: 'Enter' });
  assert.equal(event.defaultPrevented, true);
  assert.deepEqual(popup.storage.branches, saved('feature/one', 'feature/two'));
  assert.equal(popup.controls.status.dataset.error, 'true');
  assert.equal(popup.controls['saved-branch-name'].focused, true);
  popup.controls['saved-branch-name'].value = 'new-branch';
  await popup.fire('saved-branch-name', 'keydown', { key: 'Enter' });
  assert.deepEqual(popup.storage.branches, [
    { label: 'new-branch', branch: 'feature/one' }, ...saved('feature/two'),
  ]);
  assertOverrideUnchanged(popup);
});

for (const selected of ['feature/one', 'feature/two']) {
  test(`deleting ${selected} preserves the active override and selects the remaining saved name`, async () => {
    const popup = await openPopup();
    popup.controls['saved-branch'].value = selected;
    await popup.fire('saved-branch', 'change');
    assert.equal(popup.controls['saved-branch-name'].value, selected);
    await popup.fire('delete-branch');
    const remaining = selected === 'feature/one' ? 'feature/two' : 'feature/one';
    assert.deepEqual(popup.storage.branches, saved(remaining));
    assert.equal(popup.controls['saved-branch'].value, remaining);
    assert.equal(popup.controls['saved-branch-name'].value, remaining);
    assertOverrideUnchanged(popup);
  });
}

test('deleting the last saved name disables management; applying it again remembers it', async () => {
  const popup = await openPopup({ branches: saved('feature/one') });
  await popup.fire('delete-branch');
  assert.deepEqual(popup.storage.branches, []);
  assert.equal(popup.choices().length, 0);
  assert.equal(popup.controls.branch.disabled, false);
  for (const id of ['saved-branch', 'saved-branch-name', 'rename-branch', 'delete-branch']) {
    assert.equal(popup.controls[id].disabled, true);
  }
  assert.equal(popup.controls['saved-branch-name'].value, '');
  assertOverrideUnchanged(popup);
  await popup.fire('branch-form', 'submit');
  assert.deepEqual(popup.storage.branches, saved('feature/one'));
  assert.equal(popup.controls['delete-branch'].disabled, false);
  assert.equal(popup.updates.length, 0);
});

test('storage failures show an error without changing saved names or tabs', async () => {
  const popup = await openPopup();
  popup.failWrites();
  popup.controls['saved-branch-name'].value = 'release/next';
  await popup.fire('rename-branch');
  assert.deepEqual(popup.storage.branches, saved('feature/one', 'feature/two'));
  assert.equal(popup.controls['saved-branch'].value, 'feature/one');
  assert.equal(popup.controls['saved-branch-name'].value, 'release/next');
  assert.equal(popup.controls.status.textContent, 'Storage unavailable.');
  assert.equal(popup.controls.status.dataset.error, 'true');
  assert.equal(popup.controls['saved-branch-controls'].disabled, false);
  assertOverrideUnchanged(popup);
});

test('management uses fresh storage and reports a saved name removed since opening', async () => {
  const popup = await openPopup();
  popup.storage.branches = saved('feature/two', 'external');
  await popup.fire('delete-branch');
  assert.deepEqual(popup.storage.branches, saved('feature/two', 'external'));
  assert.equal(popup.controls['saved-branch'].value, 'feature/two');
  assert.equal(popup.controls.status.dataset.error, 'true');
  assertOverrideUnchanged(popup);
});

test('manual actions save the complete override state before navigation events can run', async () => {
  const popup = await openPopup({ enabled: false, lastBranch: 'old' });
  popup.controls.branch.value = 'new-branch';
  await popup.fire('branch-form', 'submit');
  assert.equal(popup.stateAtUpdate[0].enabled, true);
  assert.equal(popup.stateAtUpdate[0].lastBranch, 'new-branch');
  popup.controls.enabled.checked = false;
  await popup.fire('enabled', 'change');
  assert.equal(popup.storage.enabled, false);
  assert.equal(popup.updates.length, 1);
});

test('choosing a saved branch while enabled applies it and remembers the selection', async () => {
  const popup = await openPopup({ scope: 'all' });
  assert.equal(popup.controls.branch.value, 'feature/one');
  await popup.chooseBranch('feature/two');
  assert.equal(popup.controls.branch.value, 'feature/two');
  assert.equal(popup.controls.branches.hidden, true);
  assert.equal(popup.storage.lastBranch, 'feature/two');
  assert.deepEqual(popup.storage.branches, saved('feature/two', 'feature/one'));
  assert.deepEqual(popup.updates, [{
    id: 1, url: 'https://da.live/canvas?ref=feature%2Ftwo&mode=edit#/org/site/page',
  }]);
  const reopened = await openPopup(popup.storage);
  assert.equal(reopened.controls.branch.value, 'feature/two');
});

test('choosing a saved branch while disabled only fills the field until Apply', async () => {
  const popup = await openPopup({ enabled: false });
  await popup.chooseBranch('feature/two');
  assert.equal(popup.controls.branch.value, 'feature/two');
  assert.equal(popup.controls.enabled.checked, false);
  assert.equal(popup.storage.lastBranch, 'feature/one');
  assert.equal(popup.storage.enabled, false);
  assert.deepEqual(popup.updates, []);
  await popup.fire('branch-form', 'submit');
  assert.equal(popup.storage.lastBranch, 'feature/two');
  assert.equal(popup.storage.enabled, true);
  assert.equal(popup.updates.length, 1);
});

test('typing filters saved choices without changing tabs before committing the branch', async () => {
  const popup = await openPopup();
  popup.controls.branch.value = 'custom/branch';
  await popup.fire('branch', 'input');
  assert.equal(popup.choices().length, 0);
  assert.equal(popup.controls.branches.hidden, false);
  assert.deepEqual(popup.updates, []);
  popup.controls.branch.value = ' feature/two ';
  await popup.fire('branch', 'input');
  assert.deepEqual(popup.choices().map((option) => option.value), ['feature/two']);
  await popup.fire('branch', 'change');
  assert.equal(popup.storage.lastBranch, 'feature/two');
});

test('filtering by display label and pressing Enter selects the original Git branch', async () => {
  const popup = await openPopup({
    branches: [{ label: 'Preview build', branch: 'feature/two' }, ...saved('feature/one')],
  });
  popup.controls.branch.value = 'PREVIEW';
  await popup.fire('branch', 'input');
  assert.deepEqual(popup.choices().map((option) => option.value), ['feature/two']);
  await popup.fire('branch', 'keydown', { key: 'ArrowDown' });
  assert.equal(popup.controls.branch.getAttribute('aria-activedescendant'), 'branch-option-0');
  const event = await popup.fire('branch', 'keydown', { key: 'Enter' });
  assert.equal(event.defaultPrevented, true);
  assert.equal(popup.controls.branch.value, 'feature/two');
  assert.equal(popup.storage.lastBranch, 'feature/two');
  assert.equal(new URL(popup.updates[0].url).searchParams.get('ref'), 'feature/two');
  assert.equal(popup.controls.branch.getAttribute('aria-expanded'), 'false');
  assert.equal(popup.controls.branch.getAttribute('aria-activedescendant'), null);
});

test('dropdown arrow shows all branches and keyboard navigation does not apply until selection', async () => {
  const popup = await openPopup();
  popup.controls.branch.value = 'no match';
  await popup.fire('branch', 'input');
  await popup.fire('branch', 'keydown', { key: 'Escape' });
  await popup.fire('branch-options-toggle');
  assert.equal(popup.controls.branches.hidden, false);
  assert.equal(popup.choices().length, 2);
  await popup.fire('branch', 'keydown', { key: 'ArrowUp' });
  assert.equal(popup.choices()[1].getAttribute('aria-selected'), 'true');
  assert.equal(popup.updates.length, 0);
  await popup.fire('branch', 'keydown', { key: 'ArrowDown' });
  assert.equal(popup.choices()[0].getAttribute('aria-selected'), 'true');
  await popup.fire('branch', 'keydown', { key: 'Tab' });
  assert.equal(popup.controls.branches.hidden, true);
  assert.equal(popup.updates.length, 0);
});

test('empty saved list still permits entering and applying a new branch', async () => {
  const popup = await openPopup({ branches: [], lastBranch: '', enabled: false });
  await popup.fire('branch-options-toggle');
  assert.equal(popup.choices().length, 0);
  popup.controls.branch.value = 'brand/new';
  await popup.fire('branch', 'input');
  const event = await popup.fire('branch', 'keydown', { key: 'Enter' });
  assert.equal(event.defaultPrevented, false);
  await popup.fire('branch-form', 'submit');
  assert.deepEqual(popup.storage.branches, saved('brand/new'));
  assert.equal(popup.storage.lastBranch, 'brand/new');
  assert.equal(popup.controls.branches.hidden, true);
});

test('choosing an option retains input focus instead of committing the search text on mousedown', async () => {
  const popup = await openPopup({ enabled: false });
  await popup.fire('branch-options-toggle');
  const option = popup.choices()[1];
  const event = new Event('mousedown', { cancelable: true });
  option.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  option.click();
  await setImmediate();
  assert.equal(popup.controls.branch.focused, true);
  assert.equal(popup.controls.branch.value, 'feature/two');
  assert.equal(popup.controls.branches.hidden, true);
  assert.equal(popup.storage.lastBranch, 'feature/one');
  assert.equal(popup.updates.length, 0);
});

test('saved selection uses pending Canvas destinations and ignores tabs navigating away', async () => {
  const popup = await openPopup({}, [
    { id: 1, url: 'about:blank', pendingUrl: 'https://da.live/canvas?mode=edit#/org/site/page' },
    { id: 2, url: 'https://da.live/canvas', pendingUrl: 'https://example.com/' },
  ]);
  await popup.chooseBranch('feature/two');
  assert.deepEqual(popup.updates, [{
    id: 1, url: 'https://da.live/canvas?mode=edit&ref=feature%2Ftwo#/org/site/page',
  }]);
});

test('entering a Git branch auto-saves a matching label with override off and no Canvas tabs', async () => {
  const popup = await openPopup({ enabled: false }, []);
  popup.controls.branch.value = '  feature/new  ';
  await popup.fire('branch', 'change');
  assert.deepEqual(popup.storage.branches, saved('feature/new', 'feature/one', 'feature/two'));
  assert.equal(popup.choices()[0].value, 'feature/new');
  assert.equal(popup.choices()[0].children[0].textContent, 'feature/new');
  assert.equal(popup.choices()[0].children[1].textContent, 'feature/new');
  assert.equal(popup.storage.lastBranch, 'feature/one');
  assert.equal(popup.storage.enabled, false);
  assert.equal(popup.queries, 0);
  assert.deepEqual(popup.updates, []);
});

test('selecting and re-entering a labeled entry always uses the Git branch and preserves its label', async () => {
  const popup = await openPopup({
    branches: [{ label: 'Preview build', branch: 'feature/two' }, ...saved('feature/one')],
  });
  await popup.chooseBranch('feature/two');
  assert.equal(popup.controls.branch.value, 'feature/two');
  assert.equal(popup.storage.lastBranch, 'feature/two');
  assert.equal(new URL(popup.updates[0].url).searchParams.get('ref'), 'feature/two');
  popup.controls.branch.value = ' feature/two ';
  await popup.fire('branch', 'change');
  assert.deepEqual(popup.storage.branches, [
    { label: 'Preview build', branch: 'feature/two' }, ...saved('feature/one'),
  ]);
});

test('legacy saved strings remain usable and migrate on the next save without losing custom labels', async () => {
  const popup = await openPopup({
    enabled: false,
    branches: ['feature/one', { label: 'Preview build', branch: 'feature/two' }, 'feature/one', 42],
  });
  assert.equal(popup.controls['saved-branch-name'].value, 'feature/one');
  assert.deepEqual(popup.choices().map((option) => option.value), ['feature/one', 'feature/two']);
  popup.controls.branch.value = 'feature/three';
  await popup.fire('branch', 'change');
  assert.deepEqual(popup.storage.branches, [
    ...saved('feature/three', 'feature/one'), { label: 'Preview build', branch: 'feature/two' },
  ]);
  assert.equal(popup.storage.lastBranch, 'feature/one');
  assert.equal(popup.storage.enabled, false);
});

test('Apply saves the entered Git branch even if there is no Canvas tab to update', async () => {
  const popup = await openPopup({ enabled: false }, []);
  popup.controls.branch.value = 'feature/new';
  await popup.fire('branch-form', 'submit');
  assert.deepEqual(popup.storage.branches, saved('feature/new', 'feature/one', 'feature/two'));
  assert.equal(popup.controls.status.dataset.error, 'true');
  assert.equal(popup.storage.lastBranch, 'feature/one');
  assert.equal(popup.storage.enabled, false);
});

test('overlapping auto-save and label edits preserve both changes', async () => {
  const popup = await openPopup({ enabled: false });
  popup.controls.branch.value = 'feature/new';
  const autosave = popup.fire('branch', 'change');
  popup.controls['saved-branch-name'].value = 'Friendly label';
  const labelEdit = popup.fire('rename-branch');
  await Promise.all([autosave, labelEdit]);
  assert.deepEqual(popup.storage.branches, [
    ...saved('feature/new'), { label: 'Friendly label', branch: 'feature/one' }, ...saved('feature/two'),
  ]);
  assert.deepEqual(popup.updates, []);
});

test('auto-save failures are reported without changing override state or navigating', async () => {
  const popup = await openPopup({ enabled: false });
  popup.failWrites();
  popup.controls.branch.value = 'feature/new';
  await popup.fire('branch', 'change');
  assert.deepEqual(popup.storage.branches, saved('feature/one', 'feature/two'));
  assert.equal(popup.controls.status.textContent, 'Storage unavailable.');
  assert.equal(popup.controls.status.dataset.error, 'true');
  assert.equal(popup.storage.enabled, false);
  assert.deepEqual(popup.updates, []);
});

test('setting a GitHub project imports names while preserving labels and active override', async () => {
  const popup = await openPopup({
    branches: [{ label: 'My preview', branch: 'feature/one' }, ...saved('feature/two')],
  });
  popup.mockFetch(async () => new Response(JSON.stringify([
    { name: 'main' }, { name: 'feature/one' }, { name: 'feature/new' },
  ])));
  popup.controls['project-url'].value = ' https://github.com/owner/project.git ';
  await popup.fire('project-form', 'submit');
  assert.equal(popup.storage.githubProject, 'https://github.com/owner/project');
  assert.deepEqual(popup.storage.branches, [
    { label: 'My preview', branch: 'feature/one' }, ...saved('feature/two', 'main', 'feature/new'),
  ]);
  assert.equal(popup.controls['project-url'].value, popup.storage.githubProject);
  assert.equal(popup.controls['refresh-project'].disabled, false);
  assert.equal(popup.controls.status.textContent, 'Imported 3 GitHub branches (2 new). Open tabs unchanged.');
  assertOverrideUnchanged(popup);
  const reopened = await openPopup(popup.storage);
  assert.equal(reopened.controls['project-url'].value, popup.storage.githubProject);
  assert.equal(reopened.requests.length, 0);
});

test('Refresh uses the saved project, retains old entries, and does not duplicate branches', async () => {
  const popup = await openPopup({ githubProject: 'https://github.com/owner/project' });
  assert.equal(popup.requests.length, 0);
  popup.mockFetch(async () => new Response(JSON.stringify([{ name: 'feature/one' }, { name: 'new' }])));
  popup.controls['project-url'].value = 'https://github.com/some/unsaved-project';
  await popup.fire('refresh-project');
  assert.equal(new URL(popup.requests[0].url).pathname, '/repos/owner/project/branches');
  assert.deepEqual(popup.storage.branches, saved('feature/one', 'feature/two', 'new'));
  assert.equal(popup.controls['project-url'].value, 'https://github.com/owner/project');
  assertOverrideUnchanged(popup);
});

test('failed later pages leave saved branches and the connected project unchanged', async () => {
  const popup = await openPopup({ githubProject: 'https://github.com/owner/original' });
  let page = 0;
  popup.mockFetch(async () => ++page === 1
    ? new Response('[{"name":"new"}]', { headers: { link: '<https://api.github.com/next>; rel="next"' } })
    : new Response('{}', { status: 404 }));
  popup.controls['project-url'].value = 'https://github.com/owner/changed';
  await popup.fire('project-form', 'submit');
  assert.deepEqual(popup.storage.branches, saved('feature/one', 'feature/two'));
  assert.equal(popup.storage.githubProject, 'https://github.com/owner/original');
  assert.equal(popup.controls.status.dataset.error, 'true');
  assert.equal(popup.controls['project-controls'].disabled, false);
  assert.equal(popup.controls['refresh-project'].disabled, false);
  assertOverrideUnchanged(popup);
});

test('saving another branch does not discard an imported list larger than the old history limit', async () => {
  const popup = await openPopup({ enabled: false, branches: [] });
  const names = Array.from({ length: 25 }, (_, index) => `feature/${index}`);
  popup.mockFetch(async () => new Response(JSON.stringify(names.map((name) => ({ name })))));
  popup.controls['project-url'].value = 'https://github.com/owner/project';
  await popup.fire('project-form', 'submit');
  assert.deepEqual(popup.storage.branches, saved(...names));
  popup.controls.branch.value = 'manual/new';
  await popup.fire('branch', 'change');
  assert.deepEqual(popup.storage.branches, saved('manual/new', ...names));
  assert.equal(popup.storage.enabled, false);
  assert.deepEqual(popup.updates, []);
});

test('invalid project URLs do not make a network request or change storage', async () => {
  const popup = await openPopup();
  popup.controls['project-url'].value = 'https://example.com/owner/project';
  await popup.fire('project-form', 'submit');
  assert.equal(popup.requests.length, 0);
  assert.equal(popup.storage.githubProject, undefined);
  assert.equal(popup.controls.status.dataset.error, 'true');
  assert.equal(popup.controls['refresh-project'].disabled, true);
  assertOverrideUnchanged(popup);
});

test('import storage failures are reported and a later retry can succeed', async () => {
  const popup = await openPopup();
  popup.mockFetch(async () => new Response('[{"name":"new"}]'));
  popup.failWrites();
  popup.controls['project-url'].value = 'https://github.com/owner/project';
  await popup.fire('project-form', 'submit');
  assert.equal(popup.storage.githubProject, undefined);
  assert.deepEqual(popup.storage.branches, saved('feature/one', 'feature/two'));
  assert.equal(popup.controls.status.textContent, 'Storage unavailable.');
  popup.failWrites(false);
  await popup.fire('project-form', 'submit');
  assert.equal(popup.storage.githubProject, 'https://github.com/owner/project');
  assert.deepEqual(popup.storage.branches, saved('feature/one', 'feature/two', 'new'));
  assertOverrideUnchanged(popup);
});

test('an in-progress import preserves label edits made while GitHub is responding', async () => {
  const popup = await openPopup();
  let respond;
  popup.mockFetch(() => new Promise((resolve) => { respond = resolve; }));
  popup.controls['project-url'].value = 'https://github.com/owner/project';
  await popup.fire('project-form', 'submit');
  assert.equal(popup.controls['project-controls'].disabled, true);
  popup.controls['saved-branch-name'].value = 'Edited while loading';
  await popup.fire('rename-branch');
  respond(new Response('[{"name":"feature/one"},{"name":"new"}]'));
  await setImmediate();
  assert.deepEqual(popup.storage.branches, [
    { label: 'Edited while loading', branch: 'feature/one' }, ...saved('feature/two', 'new'),
  ]);
  assert.equal(popup.controls['project-controls'].disabled, false);
  assertOverrideUnchanged(popup);
});

test('every dropdown option visibly separates label and actual ref, including matching labels', async () => {
  const popup = await openPopup({
    branches: [{ label: 'Preview build', branch: 'feature/one' }, ...saved('main')],
  });
  assert.deepEqual(popup.choices().map((option) => option.children.map((part) => part.textContent)), [
    ['Preview build', 'feature/one'], ['main', 'main'],
  ]);
  assert.equal(popup.choices()[0].children[0].className, 'branch-option-label');
  assert.equal(popup.choices()[0].children[1].className, 'branch-option-ref');
});

test('the selected field displays label - branch while applying only the actual ref', async () => {
  const popup = await openPopup({
    enabled: false,
    branches: [
      { label: 'QA - preview', branch: 'feature/one' },
      { label: 'Release', branch: 'feature/two' },
    ],
  });
  assert.equal(popup.controls['branch-label'].textContent, 'QA - preview -');
  assert.equal(popup.controls['branch-label'].hidden, false);
  assert.equal(popup.controls.branch.value, 'feature/one');
  await popup.chooseBranch('feature/two');
  assert.equal(popup.controls['branch-label'].textContent, 'Release -');
  assert.equal(popup.controls.branch.value, 'feature/two');
  assert.equal(popup.updates.length, 0);
  await popup.fire('branch-form', 'submit');
  assert.equal(popup.storage.lastBranch, 'feature/two');
  assert.equal(new URL(popup.updates[0].url).searchParams.get('ref'), 'feature/two');
  assert.equal(popup.storage.branches[0].label, 'Release');
});

test('the field label follows label edits, deletion and newly saved refs without changing the editable ref', async () => {
  const popup = await openPopup({ enabled: false });
  popup.controls['saved-branch-name'].value = 'New label';
  await popup.fire('rename-branch');
  assert.equal(popup.controls['branch-label'].textContent, 'New label -');
  assert.equal(popup.controls.branch.value, 'feature/one');
  await popup.fire('delete-branch');
  assert.equal(popup.controls['branch-label'].hidden, true);
  assert.equal(popup.controls.branch.value, 'feature/one');
  popup.controls.branch.value = 'new/ref';
  await popup.fire('branch', 'input');
  assert.equal(popup.controls['branch-label'].hidden, true);
  await popup.fire('branch', 'change');
  assert.equal(popup.controls['branch-label'].textContent, 'new/ref -');
  assert.equal(popup.controls['branch-label'].hidden, false);
  assert.equal(popup.controls.branch.value, 'new/ref');
  assert.equal(popup.storage.lastBranch, 'feature/one');
  assert.deepEqual(popup.updates, []);
});

const scopeTabs = () => [
  { id: 1, active: true, url: 'https://da.live/canvas?ref=old#one' },
  { id: 2, active: false, url: 'https://da.live/canvas?ref=old#two' },
  { id: 3, active: false, url: 'https://example.com/canvas?ref=keep' },
];

test('Current tab Apply changes only the targeted tab and persists scope with override state', async () => {
  const popup = await openPopup({}, scopeTabs());
  popup.controls.branch.value = 'current-only';
  await popup.fire('branch-form', 'submit');
  assert.deepEqual(popup.queryOptions, [{ active: true, currentWindow: true }]);
  assert.deepEqual(popup.updates, [{ id: 1, url: 'https://da.live/canvas?ref=current-only#one' }]);
  assert.equal(popup.stateAtUpdate[0].scope, 'current');
  assert.equal(popup.stateAtUpdate[0].lastBranch, 'current-only');
  assert.equal(popup.stateAtUpdate[0].enabled, true);
});

test('All tabs Apply updates all open matching tabs and persists the future-tab rule', async () => {
  const popup = await openPopup({ scope: 'all' }, scopeTabs());
  popup.controls.branch.value = 'all-branches';
  await popup.fire('branch-form', 'submit');
  assert.deepEqual(popup.queryOptions, [{}]);
  assert.deepEqual(popup.updates.map(({ id }) => id), [1, 2]);
  assert.equal(popup.stateAtUpdate[0].scope, 'all');
  assert.equal(popup.storage.lastBranch, 'all-branches');
  assert.equal(popup.storage.enabled, true);
});

test('All tabs can configure enabled and disabled future rules with no matching tabs open', async () => {
  const popup = await openPopup({ enabled: false, scope: 'all' }, []);
  popup.controls.branch.value = 'future';
  await popup.fire('branch-form', 'submit');
  assert.equal(popup.storage.enabled, true);
  assert.equal(popup.storage.scope, 'all');
  assert.equal(popup.storage.lastBranch, 'future');
  assert.equal(popup.controls.status.dataset.error, 'false');
  popup.controls.enabled.checked = false;
  await popup.fire('enabled', 'change');
  assert.equal(popup.storage.enabled, false);
  assert.equal(popup.storage.scope, 'all');
  assert.deepEqual(popup.updates, []);
});

test('switching from All tabs to Current tab disables the global rule without touching other tabs', async () => {
  const popup = await openPopup({ scope: 'all' }, scopeTabs());
  popup.controls.scope.value = 'current';
  await popup.fire('scope', 'change');
  assert.equal(popup.storage.scope, 'current');
  assert.deepEqual(popup.updates.map(({ id }) => id), [1]);
  popup.controls.enabled.checked = false;
  await popup.fire('enabled', 'change');
  assert.equal(popup.storage.enabled, false);
  assert.deepEqual(popup.updates.map(({ id }) => id), [1]);
});

test('Current tab disables a prior global rule even if the active tab is not Canvas', async () => {
  const popup = await openPopup({ scope: 'all' }, [{ id: 1, active: true, url: 'https://example.com/' }]);
  popup.controls.scope.value = 'current';
  await popup.fire('scope', 'change');
  assert.equal(popup.storage.scope, 'current');
  assert.deepEqual(popup.updates, []);
  assert.equal(popup.controls.status.dataset.error, 'true');
});

test('Current tab keeps the action target when another tab becomes active during storage writes', async () => {
  const tabs = scopeTabs();
  const popup = await openPopup({}, tabs);
  let release;
  popup.beforeWrite(() => new Promise((resolve) => { release = resolve; }));
  popup.controls.branch.value = 'captured';
  await popup.fire('branch-form', 'submit');
  tabs[0].active = false;
  tabs[1].active = true;
  popup.beforeWrite(async () => {});
  release();
  await setImmediate();
  assert.deepEqual(popup.updates.map(({ id }) => id), [1]);
});

test('a later Current tab action supersedes a pending All tabs action', async () => {
  const popup = await openPopup({ scope: 'all' }, scopeTabs());
  let release;
  popup.beforeWrite(() => new Promise((resolve) => { release = resolve; }));
  popup.controls.branch.value = 'superseded';
  await popup.fire('branch-form', 'submit');
  popup.controls.scope.value = 'current';
  popup.controls.branch.value = 'latest';
  await popup.fire('scope', 'change');
  popup.beforeWrite(async () => {});
  release();
  await setImmediate();
  assert.equal(popup.storage.scope, 'current');
  assert.equal(popup.storage.lastBranch, 'latest');
  assert.deepEqual(popup.updates, [{ id: 1, url: 'https://da.live/canvas?ref=latest#one' }]);
});

for (const scope of ['current', 'all']) {
  for (const tabs of [scopeTabs(), []]) {
    test(`switching off in ${scope} scope leaves URLs alone with ${tabs.length} tabs available`, async () => {
      const popup = await openPopup({ scope }, tabs);
      popup.controls.enabled.checked = false;
      await popup.fire('enabled', 'change');
      assert.equal(popup.storage.enabled, false);
      assert.equal(popup.storage.scope, scope);
      assert.equal(popup.storage.lastBranch, 'feature/one');
      assert.equal(popup.queries, 0);
      assert.deepEqual(popup.updates, []);
      assert.equal(popup.controls.status.dataset.error, 'false');
      popup.controls.scope.value = scope === 'all' ? 'current' : 'all';
      await popup.fire('scope', 'change');
      assert.equal(popup.storage.enabled, false);
      assert.equal(popup.storage.scope, popup.controls.scope.value);
      assert.equal(popup.queries, 0);
      assert.deepEqual(popup.updates, []);
    });
  }
}

test('switching off supersedes a pending enabled action without updating URLs', async () => {
  const popup = await openPopup({ scope: 'all' }, scopeTabs());
  let release;
  popup.beforeWrite(() => new Promise((resolve) => { release = resolve; }));
  popup.controls.branch.value = 'cancelled';
  await popup.fire('branch-form', 'submit');
  popup.controls.enabled.checked = false;
  await popup.fire('enabled', 'change');
  popup.beforeWrite(async () => {});
  release();
  await setImmediate();
  assert.equal(popup.storage.enabled, false);
  assert.equal(popup.storage.lastBranch, 'feature/one');
  assert.deepEqual(popup.updates, []);
});

test('invalid Apply does not display Off while a saved override remains enabled', async () => {
  const popup = await openPopup();
  popup.controls.branch.value = '';
  await popup.fire('branch-form', 'submit');
  assert.equal(popup.controls.enabled.checked, true);
  assert.equal(popup.storage.enabled, true);
  assert.equal(popup.controls.status.dataset.error, 'true');
  assert.equal(popup.queries, 0);
  assert.deepEqual(popup.updates, []);
});

const mixedTabs = () => [
  { id: 1, active: true, url: 'https://old--repo--owner.aem.page/path?x=edit%20page&ref=keep#Part' },
  { id: 2, active: false, url: 'https://other--another-repo--another-owner.aem.live/other?x=1#Other' },
  { id: 3, active: false, url: 'https://da.live/canvas?ref=old#Canvas' },
  { id: 4, active: false, url: 'https://old--repo--owner.aem.page.example.com/path?ref=keep' },
];

for (const scope of ['current', 'all']) {
  test(`AEM ${scope} Apply uses the actual Git ref, preserves URL components and respects scope`, async () => {
    const popup = await openPopup({
      enabled: false, scope, lastBranch: 'main',
      branches: [{ label: 'Preview build', branch: 'aem-20261104' }],
      githubProject: 'https://github.com/different/project',
    }, mixedTabs());
    await popup.chooseBranch('aem-20261104');
    assert.equal(popup.controls['branch-label'].textContent, 'Preview build -');
    await popup.fire('branch-form', 'submit');
    const expected = [
      { id: 1, url: 'https://aem-20261104--repo--owner.aem.page/path?x=edit%20page&ref=keep#Part' },
      { id: 2, url: 'https://aem-20261104--another-repo--another-owner.aem.live/other?x=1#Other' },
      { id: 3, url: 'https://da.live/canvas?ref=aem-20261104#Canvas' },
    ];
    assert.deepEqual(popup.updates, scope === 'all' ? expected : expected.slice(0, 1));
    assert.equal(popup.storage.lastBranch, 'aem-20261104');
    assert.equal(popup.storage.scope, scope);
    assert.equal(popup.storage.branches[0].label, 'Preview build');
    assert.equal(popup.controls.status.dataset.error, 'false');
  });

  test(`AEM ${scope} Off and subsequent scope changes make no URL updates or tab queries`, async () => {
    const popup = await openPopup({ scope, lastBranch: 'release' }, mixedTabs());
    popup.controls.enabled.checked = false;
    await popup.fire('enabled', 'change');
    popup.controls.scope.value = scope === 'all' ? 'current' : 'all';
    await popup.fire('scope', 'change');
    assert.equal(popup.storage.enabled, false);
    assert.equal(popup.queries, 0);
    assert.deepEqual(popup.updates, []);
  });
}

for (const branch of ['feature/next', 'a'.repeat(51)]) {
  test(`invalid AEM hostname for ${branch} cannot partially update DA tabs or activate a new rule`, async () => {
    const tabs = mixedTabs();
    const popup = await openPopup({ enabled: false, scope: 'all', lastBranch: 'main' }, [
      tabs[2], tabs[0],
    ]);
    popup.controls.branch.value = branch;
    await popup.fire('branch-form', 'submit');
    assert.deepEqual(popup.updates, []);
    assert.equal(popup.storage.lastBranch, 'main');
    assert.equal(popup.storage.enabled, false);
    assert.equal(popup.controls.status.dataset.error, 'true');
    assert.match(popup.controls.status.textContent, /AEM/);
  });
}
