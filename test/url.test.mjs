import assert from 'node:assert/strict';
import test from 'node:test';
import { isCanvasUrl, withBranch } from '../dist/url.js';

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
    '',
  ]) {
    assert.equal(withBranch(url, null), url);
  }
});

test('leaves non-canvas URLs unchanged', () => {
  assert.equal(
    withBranch('https://example.com/page?mode=edit#section', 'feature/preview'),
    'https://example.com/page?mode=edit#section',
  );
});
