import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = await readFile(new URL('../dist/background.js', import.meta.url), 'utf8');

function background(local = {}) {
  local = { scope: 'all', ...local };
  const listeners = {};
  const tabs = new Map();
  const updates = [];
  const errors = [];
  let beforeGet = async () => {};
  const start = () => runInNewContext(script, {
    URL,
    console: { error: (...args) => errors.push(args) },
    chrome: {
      storage: {
        local: { get: async () => structuredClone(local) },
        onChanged: { addListener: (listener) => { listeners.onChanged = listener; } },
      },
      tabs: {
        ...Object.fromEntries(['onCreated', 'onUpdated'].map((name) => [
          name, { addListener: (listener) => { listeners[name] = listener; } },
        ])),
        get: async (id) => {
          await beforeGet();
          return tabs.get(id);
        },
        update: async (id, value) => {
          updates.push({ id, ...value });
          tabs.set(id, { id, ...value });
          listeners.onUpdated(id, value);
        },
      },
    },
  });
  start();
  return {
    updates, errors, local, tabs, restart: start,
    beforeGet(handler) { beforeGet = handler; },
    async change(values) {
      const changes = Object.fromEntries(Object.entries(values)
        .map(([key, newValue]) => [key, { oldValue: local[key], newValue }]));
      Object.assign(local, values);
      listeners.onChanged(changes, 'local');
      await setImmediate();
    },
    async created(tab) {
      tabs.set(tab.id, tab);
      listeners.onCreated(tab);
      await setImmediate();
    },
    async updated(id, url) {
      tabs.set(id, { id, url });
      listeners.onUpdated(id, { url });
      await setImmediate();
    },
  };
}

test('new matching tabs use the saved branch and preserve other parameters and fragments', async () => {
  const worker = background({ enabled: true, lastBranch: 'feature/next' });
  await worker.created({ id: 1, pendingUrl: 'https://da.live/canvas/canvas?mode=edit#/org/site/page' });
  assert.deepEqual(worker.updates, [{
    id: 1, url: 'https://da.live/canvas?mode=edit&ref=feature%2Fnext#/org/site/page',
  }]);
  assert.deepEqual(worker.errors, []);
});

for (const initialUrl of [undefined, '', 'about:blank', 'chrome://newtab/']) {
  test(`delayed destination after ${initialUrl ?? 'no URL'} uses the latest saved state`, async () => {
    const worker = background({ enabled: false });
    await worker.created({ id: 1, url: initialUrl });
    assert.deepEqual(worker.updates, []);
    worker.local.enabled = true;
    worker.local.lastBranch = 'release';
    await worker.updated(1, 'https://da.live/canvas/canvas#/org/site/page');
    assert.deepEqual(worker.updates, [{ id: 1, url: 'https://da.live/canvas?ref=release#/org/site/page' }]);
    assert.deepEqual(worker.errors, []);
  });
}

test('delayed destinations still work after an MV3 worker restart', async () => {
  const worker = background({ enabled: true, lastBranch: 'release' });
  await worker.created({ id: 1, url: 'chrome://newtab/' });
  worker.restart();
  await worker.updated(1, 'https://da.live/canvas/canvas#/org/site/page');
  assert.equal(worker.updates.length, 1);
});

for (const enabled of [false, undefined]) {
  test(`disabled or unset override (${enabled}) leaves new and existing Canvas URLs completely untouched`, async () => {
    const worker = background({ enabled, lastBranch: 'ignored' });
    await worker.created({ id: 1, url: 'https://da.live/canvas?mode=edit&ref=old#/org/site/page' });
    await worker.updated(1, 'https://da.live/canvas/canvas?mode=edit&ref=old#/org/site/new-page');
    await worker.created({ id: 2, url: 'chrome://newtab/' });
    await worker.updated(2, 'https://da.live/canvas?ref=keep#delayed');
    worker.restart();
    await worker.updated(1, 'https://da.live/canvas?ref=keep#after-restart');
    assert.deepEqual(worker.updates, []);
    assert.deepEqual(worker.errors, []);
  });
}

test('nonmatching destinations are left alone', async () => {
  const worker = background({ enabled: true, lastBranch: 'release' });
  await worker.created({ id: 1, url: 'https://example.com/canvas/canvas#keep' });
  await worker.created({ id: 2, url: 'https://da.live/edit#/org/site/page' });
  await worker.created({ id: 3 });
  await worker.updated(3, 'https://example.com/');
  assert.deepEqual(worker.updates, []);
  assert.deepEqual(worker.errors, []);
});

test('existing tabs and tabs first opened on another site apply the saved override on navigation', async () => {
  const worker = background({ enabled: true, lastBranch: 'release' });
  await worker.created({ id: 1, url: 'https://example.com/' });
  await worker.updated(1, 'https://da.live/canvas#/org/site/page');
  await worker.updated(42, 'https://da.live/canvas#/org/site/other');
  assert.deepEqual(worker.updates, [
    { id: 1, url: 'https://da.live/canvas?ref=release#/org/site/page' },
    { id: 42, url: 'https://da.live/canvas?ref=release#/org/site/other' },
  ]);
});

test('URLs already in the saved state need no update and updates do not loop', async () => {
  const worker = background({ enabled: true, lastBranch: 'release' });
  await worker.created({ id: 1, url: 'https://da.live/canvas?ref=release#/org/site/page' });
  assert.deepEqual(worker.updates, []);
  await worker.created({ id: 2 });
  await worker.updated(2, 'https://da.live/canvas/canvas#/org/site/page');
  assert.equal(worker.updates.length, 1);
  await worker.updated(2, 'https://da.live/canvas?ref=release#/org/site/page');
  assert.equal(worker.updates.length, 1);
  worker.local.enabled = false;
  await worker.created({ id: 3, url: 'https://da.live/canvas/canvas#/org/site/page' });
  assert.equal(worker.updates.length, 1);
});

test('invalid saved state is reported without navigation', async () => {
  const worker = background({ enabled: true, lastBranch: ' ' });
  await worker.created({ id: 2, url: 'https://da.live/canvas/canvas' });
  assert.deepEqual(worker.updates, []);
  assert.equal(worker.errors.length, 1);
});

test('a stale event does not overwrite a newer destination', async () => {
  const worker = background({ enabled: true, lastBranch: 'release' });
  const creating = worker.created({ id: 1, url: 'https://da.live/canvas/canvas' });
  worker.tabs.set(1, { id: 1, url: 'https://example.com/' });
  await creating;
  assert.deepEqual(worker.updates, []);
});

for (const scope of ['current', undefined, 'invalid']) {
  for (const enabled of [true, false]) {
    test(`${scope ?? 'unset'} scope leaves other existing tabs and new tabs untouched with override ${enabled}`, async () => {
      const worker = background({ scope, enabled, lastBranch: 'release' });
      await worker.created({ id: 1, url: 'https://da.live/canvas?ref=keep#new' });
      await worker.created({ id: 2, url: 'chrome://newtab/' });
      await worker.updated(2, 'https://da.live/canvas?ref=keep#delayed');
      await worker.updated(42, 'https://da.live/canvas?ref=keep#existing');
      worker.restart();
      await worker.updated(42, 'https://da.live/canvas?ref=keep#after-restart');
      assert.deepEqual(worker.updates, []);
      assert.deepEqual(worker.errors, []);
    });
  }
}

test('switching All tabs to Current tab cancels an in-flight global rewrite', async () => {
  const worker = background({ enabled: true, lastBranch: 'release' });
  let release;
  worker.beforeGet(() => new Promise((resolve) => { release = resolve; }));
  await worker.created({ id: 1, url: 'https://da.live/canvas?ref=keep#in-flight' });
  assert.equal(typeof release, 'function');
  await worker.change({ scope: 'current' });
  release();
  await setImmediate();
  await worker.updated(2, 'https://da.live/canvas?ref=keep#future');
  assert.deepEqual(worker.updates, []);
});

for (const values of [{ enabled: false }, { lastBranch: 'new-branch' }]) {
  test(`in-flight background work does not apply obsolete override state ${JSON.stringify(values)}`, async () => {
    const worker = background({ enabled: true, lastBranch: 'release' });
    let release;
    worker.beforeGet(() => new Promise((resolve) => { release = resolve; }));
    await worker.created({ id: 1, url: 'https://da.live/canvas?ref=keep#in-flight' });
    await worker.change(values);
    release();
    await setImmediate();
    assert.deepEqual(worker.updates, []);
    worker.beforeGet(async () => {});
    await worker.updated(1, 'https://da.live/canvas?ref=keep#next');
    if (values.enabled === false) {
      assert.deepEqual(worker.updates, []);
    } else {
      assert.equal(worker.updates.length, 1);
      assert.equal(new URL(worker.updates[0].url).searchParams.get('ref'), 'new-branch');
    }
  });
}

for (const environment of ['page', 'live']) {
  test(`All tabs rewrites new and delayed AEM ${environment} destinations without loops`, async () => {
    const worker = background({ enabled: true, lastBranch: 'release-next' });
    const url = `https://old--repo--owner.aem.${environment}/path?mode=edit%20page&ref=keep#Part`;
    const expected = url.replace('old--', 'release-next--');
    await worker.created({ id: 1, url });
    await worker.created({ id: 2, url: 'chrome://newtab/' });
    worker.restart();
    await worker.updated(2, url);
    await worker.updated(1, expected);
    assert.deepEqual(worker.updates, [{ id: 1, url: expected }, { id: 2, url: expected }]);
    assert.deepEqual(worker.errors, []);
  });
}

for (const state of [{ enabled: false, scope: 'all' }, { enabled: true, scope: 'current' }]) {
  test(`AEM URLs remain untouched with ${JSON.stringify(state)}`, async () => {
    const worker = background({ ...state, lastBranch: 'release' });
    await worker.created({ id: 1, url: 'https://old--repo--owner.aem.page/path?ref=keep#Part' });
    await worker.created({ id: 2, url: 'about:blank' });
    await worker.updated(2, 'https://old--repo--owner.aem.live/path?ref=keep#Part');
    await worker.updated(42, 'https://other--repo--owner.aem.page/path?ref=keep#Other');
    assert.deepEqual(worker.updates, []);
    assert.deepEqual(worker.errors, []);
  });
}

test('switching All to Current cancels an in-flight AEM rewrite and future rewrites', async () => {
  const worker = background({ enabled: true, lastBranch: 'release' });
  let release;
  worker.beforeGet(() => new Promise((resolve) => { release = resolve; }));
  await worker.created({ id: 1, url: 'https://old--repo--owner.aem.page/path' });
  await worker.change({ scope: 'current' });
  release();
  await setImmediate();
  await worker.updated(2, 'https://old--repo--owner.aem.live/path');
  assert.deepEqual(worker.updates, []);
});

test('unsupported AEM refs are reported without navigation or blocking subsequent DA work', async () => {
  const worker = background({ enabled: true, lastBranch: 'feature/next' });
  await worker.created({ id: 1, url: 'https://old--repo--owner.aem.page/path' });
  assert.deepEqual(worker.updates, []);
  assert.equal(worker.errors.length, 1);
  assert.match(worker.errors[0][1].message, /AEM requires/);
  await worker.created({ id: 2, url: 'https://da.live/canvas#page' });
  assert.deepEqual(worker.updates, [{ id: 2, url: 'https://da.live/canvas?ref=feature%2Fnext#page' }]);
});
