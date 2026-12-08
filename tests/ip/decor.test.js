import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decorFor, DECOR } from '../../site/aol/ip/js/decor.js';
import { SEASONS } from '../../site/aol/ip/js/settings.js';

test('every season has decorations on both sides', () => {
  for (const season of SEASONS) {
    const items = decorFor(season);
    assert.ok(items.length >= 8, `${season} has at least 8 items`);
    assert.ok(items.some((i) => i.side === 'left'), `${season} has left items`);
    assert.ok(items.some((i) => i.side === 'right'), `${season} has right items`);
  }
});

test('decorations spread from top to bottom of the page', () => {
  for (const season of SEASONS) {
    const tops = decorFor(season).map((i) => i.top);
    assert.ok(Math.min(...tops) <= 10, `${season} starts near the top`);
    assert.ok(Math.max(...tops) >= 80, `${season} reaches near the bottom`);
  }
});

test('each item points at a symbol in its season sprite file', () => {
  const item = decorFor('Christmas')[0];
  assert.match(item.href, /^\/aol\/ip\/assets\/decor\/christmas\.svg#[a-z-]+$/);
});

test('season names are case-insensitive and unknown falls back to Winter', () => {
  assert.deepEqual(decorFor('christmas'), decorFor('Christmas'));
  assert.deepEqual(decorFor('Autumn'), decorFor('Winter'));
});

test('every season adds an outer column of laptop-only items on both sides', () => {
  for (const season of SEASONS) {
    const outer = decorFor(season).filter((i) => i.lane === 'outer');
    assert.ok(outer.length >= 8, `${season} has at least 8 outer items`);
    assert.ok(outer.every((i) => i.wideOnly), `${season} outer items are laptop-only`);
    assert.ok(outer.some((i) => i.side === 'left') && outer.some((i) => i.side === 'right'));
  }
});

test('phone view keeps the original inner items only', () => {
  for (const season of SEASONS) {
    const phone = decorFor(season).filter((i) => !i.wideOnly);
    assert.ok(phone.every((i) => i.lane === 'inner'), `${season} phone items are inner`);
    assert.ok(phone.length <= 13, `${season} phone stays uncluttered`);
  }
});

test('christmas includes santa sleigh, gifts and a tree', () => {
  const symbols = DECOR.Christmas.map((i) => i.symbol);
  for (const s of ['sleigh', 'gift', 'tree']) assert.ok(symbols.includes(s), `missing ${s}`);
});
