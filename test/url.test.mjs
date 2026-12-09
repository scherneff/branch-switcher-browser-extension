import assert from 'node:assert/strict';
import test from 'node:test';
import { isCanvasUrl, isSupportedUrl, withBranch } from '../dist/url.js';

test('Canvas matching ignores empty or invalid URLs while new tabs are initializing', () => {
  assert.equal(isCanvasUrl(''), false);
  assert.equal(isCanvasUrl('not a URL'), false);
  assert.equal(isCanvasUrl('about:blank'), false);
  assert.equal(isCanvasUrl('https://da.live/canvas/canvas#/org/site/page'), true);
});

test('rewrites the canvas path and adds ref', () => {
  assert.equal(
    withBranch('https://da.live/canvas/canvas#/org/site/page', 'feature/preview'),
    'https://da.live/canvas?ref=feature%2Fpreview#/org/site/page',
  );
});

test('updates an existing canvas ref', () => {
  assert.equal(
    withBranch('https://da.live/canvas?ref=main#/org/site/page', 'release/next'),
    'https://da.live/canvas?ref=release%2Fnext#/org/site/page',
  );
});

test('no branch leaves the complete URL unchanged, including ref, path and original encoding', () => {
  for (const url of [
    'https://da.live/canvas?ref=feature#/org/site/page',
    'https://da.live/canvas/canvas/?mode=edit%20page&ref=keep#/org/site/page',
    'https://old--repo--owner.aem.page/path?mode=edit%20page&ref=keep#Part',
    'https://old--repo--owner.aem.live/path?x=1#Part',
    '',
  ]) {
    assert.equal(withBranch(url, null), url);
  }
});

for (const environment of ['page', 'live']) {
  test(`AEM ${environment} replaces only the branch and is idempotent`, () => {
    const url = `https://old-feature--microsoft-surface--scherneff.aem.${environment}:8443/en-us/windows/shop-pcs/gaming-pcs?mode=edit%20page&ref=keep#Products`;
    const expected = url.replace('old-feature--', 'aem-20261104--');
    assert.equal(isSupportedUrl(url), true);
    assert.equal(isCanvasUrl(url), false);
    assert.equal(withBranch(url, 'aem-20261104'), expected);
    assert.equal(withBranch(expected, 'aem-20261104'), expected);
  });
}

test('AEM hostname matching follows DNS case normalization, not Git-ref normalization', () => {
  assert.equal(
    withBranch('https://MAIN--REPO--OWNER.AEM.PAGE/KeepCase?x=%2f#KeepCase', 'release-next'),
    'https://release-next--repo--owner.aem.page/KeepCase?x=%2f#KeepCase',
  );
  assert.throws(() => withBranch('https://main--repo--owner.aem.page/', 'Release-Next'), /lowercase/);
});

test('AEM matching excludes incomplete, ambiguous, oversized and lookalike hosts', () => {
  for (const url of [
    '', 'not a URL', 'about:blank',
    'https://main--repo.aem.page/',
    'https://main--repo--owner--extra.aem.page/',
    'https://main--repo--owner.aem.page.example.com/',
    'https://sub.main--repo--owner.aem.page/',
    'https://main--repo--owner.aem.example/',
    'https://main---repo--owner.aem.page/',
    'https://main--repo--owner.aem.live./',
    'ftp://main--repo--owner.aem.page/',
    `https://${'a'.repeat(51)}--repo--owner.aem.page/`,
  ]) {
    assert.equal(isSupportedUrl(url), false, url);
    if (URL.canParse(url)) assert.equal(withBranch(url, 'release'), url);
  }
  assert.equal(isSupportedUrl('https://da.live/canvas?ref=keep#page'), true);
});

test('AEM rejects unsupported Git refs rather than guessing a different branch', () => {
  for (const branch of ['feature/next', 'feature_next', 'feature.next', 'feature--next', '-feature', 'feature-', '']) {
    assert.throws(() => withBranch('https://main--repo--owner.aem.page/', branch), /AEM requires/);
  }
  assert.equal(
    withBranch('https://da.live/canvas#page', 'Feature/next_test'),
    'https://da.live/canvas?ref=Feature%2Fnext_test#page',
  );
});

test('AEM enforces the complete hostname label limit without truncation', () => {
  const url = 'https://main--repo--owner.aem.live/path?x=1#Keep';
  const branch = 'a'.repeat(50);
  const result = withBranch(url, branch);
  assert.equal(new URL(result).hostname.split('.')[0].length, 63);
  assert.equal(result, url.replace('main--', `${branch}--`));
  assert.throws(() => withBranch(url, `${branch}a`), /exceeds 63 characters/);
});

test('unrelated URLs retain their original spelling and encoding', () => {
  const url = 'https://EXAMPLE.com:443/a/../path?x=space%20value#Keep';
  assert.equal(withBranch(url, 'release'), url);
});

test('leaves non-canvas URLs unchanged', () => {
  assert.equal(
    withBranch('https://example.com/page?mode=edit#section', 'feature/preview'),
    'https://example.com/page?mode=edit#section',
  );
});
