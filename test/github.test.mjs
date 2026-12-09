import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchGitHubBranches, parseGitHubProject } from '../dist/github.js';

const project = parseGitHubProject('https://github.com/owner/project');
const response = (names, options) => new Response(JSON.stringify(names.map((name) => ({ name }))), options);

test('GitHub project URLs normalize clone suffixes and ignore unrelated query parameters', () => {
  assert.deepEqual(parseGitHubProject(' https://github.com/owner/project.git/?tab=readme#top '), project);
});

test('only HTTPS GitHub.com project URLs without embedded credentials are accepted', () => {
  for (const value of [
    '', 'owner/project', 'http://github.com/owner/project', 'https://example.com/owner/project',
    'https://github.com/owner', 'https://github.com/owner/project/tree/main',
    'https://github.com:8443/owner/project', 'https://user:password@github.com/owner/project',
    'https://github.com/owner/.git',
  ]) {
    assert.throws(() => parseGitHubProject(value), /public GitHub project URL/);
  }
});

test('fetches all pages, deduplicates exact names and preserves Git branch spelling', async (t) => {
  const first = Array.from({ length: 100 }, (_, index) => `feature/${index}`);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return calls.length === 1
      ? response(first, { headers: { link: '<https://api.github.com/repos/owner/project/branches?page=2>; rel="next"' } })
      : response(['feature/0', 'Feature/0', 'main']);
  });
  const names = await fetchGitHubBranches(project);
  assert.deepEqual(names, [...first, 'Feature/0', 'main']);
  assert.equal(calls.length, 2);
  assert.equal(new URL(calls[0].url).searchParams.get('page'), '1');
  assert.equal(new URL(calls[1].url).searchParams.get('page'), '2');
  assert.equal(new URL(calls[0].url).searchParams.get('per_page'), '100');
  assert.equal(calls[0].options.credentials, 'omit');
  assert.equal(calls[0].options.headers.Authorization, undefined);
});

test('pagination never follows a link to another host', async (t) => {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(url);
    return urls.length === 1
      ? response(['main'], { headers: { link: '<https://example.com/elsewhere>; rel="next"' } })
      : response(['next']);
  });
  assert.deepEqual(await fetchGitHubBranches(project), ['main', 'next']);
  assert.equal(new URL(urls[1]).hostname, 'api.github.com');
  assert.equal(new URL(urls[1]).pathname, '/repos/owner/project/branches');
});

for (const [status, headers, message] of [
  [404, {}, /not found or private/],
  [403, { 'x-ratelimit-remaining': '0' }, /request limit/],
  [429, {}, /request limit/],
  [403, {}, /HTTP 403/],
  [500, {}, /HTTP 500/],
]) {
  test(`HTTP ${status} errors are surfaced instead of returning an empty list`, async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status, headers }));
    await assert.rejects(fetchGitHubBranches(project), message);
  });
}

test('an error on a later page does not return a partial branch list', async (t) => {
  let page = 0;
  t.mock.method(globalThis, 'fetch', async () => ++page === 1
    ? response(['main'], { headers: { link: '<https://api.github.com/next>; rel="next"' } })
    : new Response('{}', { status: 500 }));
  await assert.rejects(fetchGitHubBranches(project), /HTTP 500/);
});

test('malformed branch data is rejected and an empty repository list is allowed', async (t) => {
  for (const value of [{ message: 'Unexpected response' }, [{ name: 7 }], [{ name: '' }], [null]]) {
    const mock = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(value)));
    await assert.rejects(fetchGitHubBranches(project), /invalid branch list/);
    mock.mock.restore();
  }
  t.mock.method(globalThis, 'fetch', async () => response([]));
  assert.deepEqual(await fetchGitHubBranches(project), []);
});
