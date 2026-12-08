import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../../site/aol/ip/js/sheet.js';
import {
  toBatches, todayInIndia, isRunning, resolveBatch, featuredBatch,
  normaliseName, nameError, canReopen, loadBatches,
} from '../../site/aol/ip/js/batches.js';

const legacyText = readFileSync(new URL('../../site/aol/ip/sample/sample-data.csv', import.meta.url), 'utf8');
const rowsText = readFileSync(new URL('../../site/aol/ip/sample/sample-data-v1.1.csv', import.meta.url), 'utf8');
const sample = () => toBatches(parseCsv(rowsText));

function batch(fields) {
  return { batch: 'x', showOnMain: false, ended: '', lastDay: '2027-01-03', createdAt: '', ...fields };
}

test('legacy layout becomes winter-rohini, featured, last day 2027-01-03', () => {
  const batches = toBatches(parseCsv(legacyText));
  assert.equal(batches.length, 1);
  const [b] = batches;
  assert.equal(b.batch, 'winter-rohini');
  assert.equal(b.showOnMain, true);
  assert.equal(b.ended, '');
  assert.equal(b.lastDay, '2027-01-03');
  assert.equal(b.area, 'North Delhi');
  assert.equal(b.season, 'Winter');
  assert.deepEqual(b.missing, []);
});

test('row layout maps headers to fields and ignores unknown columns', () => {
  const batches = sample();
  assert.deepEqual(batches.map((b) => b.batch), ['winter-rohini', 'winter-rohini-2', 'summer-old']);
  const second = batches[1];
  assert.equal(second.season, 'Christmas');
  assert.equal(second.lastDay, '2027-01-10');
  assert.equal(second.showOnMain, false);
  assert.equal(second.venue, 'Mandir Hall, Dharam Kunj Appt., Sector 9, Rohini Delhi');
  assert.equal(batches[0].showOnMain, true);
  assert.equal(batches[2].ended, '2026-06-30');

  const grid = [['batch', 'notes', 'area', 'last_day'], ['a', 'ignore me', 'North Delhi', '2027-01-03'], ['', '', '', '']];
  const [only, ...rest] = toBatches(grid);
  assert.equal(rest.length, 0, 'blank row skipped');
  assert.equal(only.area, 'North Delhi');
  assert.equal(only.notes, undefined);
  assert.ok(only.missing.includes('phone_1'));
});

test('todayInIndia uses Asia/Kolkata', () => {
  assert.equal(todayInIndia(new Date('2026-12-31T20:00:00Z')), '2027-01-01');
  assert.equal(todayInIndia(new Date('2026-12-31T18:00:00Z')), '2026-12-31');
});

test('running through day 15 after last day, ended on day 16', () => {
  const b = batch({ lastDay: '2027-01-03' });
  assert.equal(isRunning(b, '2027-01-03'), true);
  assert.equal(isRunning(b, '2027-01-18'), true);
  assert.equal(isRunning(b, '2027-01-19'), false);
});

test('ended date makes a batch ended immediately', () => {
  assert.equal(isRunning(batch({ ended: '2026-12-20' }), '2026-12-20'), false);
});

test('resolveBatch: running beats ended with same name; latest created wins among duplicates; unknown for typos', () => {
  const old = batch({ batch: 'w', ended: '2026-06-30', createdAt: '2026-12-05T00:00:00Z', area: 'old' });
  const live = batch({ batch: 'w', createdAt: '2026-01-01T00:00:00Z', area: 'live' });
  assert.equal(resolveBatch([live, old], 'w', '2026-12-06').batch.area, 'live');

  const a = batch({ batch: 'd', createdAt: '2026-12-01T00:00:00Z', area: 'first' });
  const b = batch({ batch: 'd', createdAt: '2026-12-02T00:00:00Z', area: 'second' });
  const r = resolveBatch([b, a], 'd', '2026-12-06');
  assert.equal(r.status, 'running');
  assert.equal(r.batch.area, 'second');

  const e = resolveBatch(sample(), 'summer-old', '2026-12-06');
  assert.equal(e.status, 'ended');
  assert.equal(e.batch.batch, 'summer-old');

  assert.deepEqual(resolveBatch(sample(), 'winter-rohni', '2026-12-06'), { status: 'unknown' });
});

test('featuredBatch ignores an ended featured batch', () => {
  assert.equal(featuredBatch(sample(), '2026-12-06').batch, 'winter-rohini');
  assert.equal(featuredBatch(sample(), '2027-01-19'), null);
  assert.equal(featuredBatch([batch({ showOnMain: true, ended: '2026-12-01' })], '2026-12-06'), null);
});

test("normaliseName: ' Winter Rohini 2 ' → 'winter-rohini-2'", () => {
  assert.equal(normaliseName(' Winter Rohini 2 '), 'winter-rohini-2');
});

test('nameError: reserved share, invalid win_ter, duplicate running suggests -2, ended name reusable', () => {
  const today = '2026-12-06';
  const batches = sample();
  assert.match(nameError('', batches, today, { isNew: true }), /type/i);
  assert.match(nameError('share', batches, today, { isNew: true }), /share/);
  assert.match(nameError('win_ter', batches, today, { isNew: true }), /small letters/);
  assert.match(nameError('-winter', batches, today, { isNew: true }), /small letters/);
  assert.match(nameError('a'.repeat(41), batches, today, { isNew: true }), /small letters/);
  assert.match(nameError('winter-rohini', batches, today, { isNew: true }), /winter-rohini-3/, 'skips the taken -2');
  assert.equal(nameError('summer-old', batches, today, { isNew: true }), null);
  assert.equal(nameError('winter-rohini', batches, today, { isNew: false }), null);
  assert.equal(nameError('christmas-pitampura', batches, today, { isNew: true }), null);
});

test('canReopen: allowed when last day ≥ today and name free; refused when date passed; refused when a running batch owns the name', () => {
  const ended = batch({ batch: 'w', ended: '2026-12-05', lastDay: '2027-01-03' });
  assert.deepEqual(canReopen(ended, [ended], '2026-12-06'), { ok: true });
  assert.deepEqual(canReopen(ended, [ended], '2027-01-03'), { ok: true });

  const passed = canReopen(ended, [ended], '2027-01-04');
  assert.equal(passed.ok, false);
  assert.match(passed.reason, /last day/i);

  const owner = batch({ batch: 'w', createdAt: '2026-12-06T00:00:00Z' });
  const clash = canReopen(ended, [ended, owner], '2026-12-06');
  assert.equal(clash.ok, false);
  assert.match(clash.reason, /running/i);

  assert.equal(canReopen(owner, [owner], '2026-12-06').ok, false, 'a running batch cannot be reopened');
});

test('loadBatches returns null for HTML body / 404 / reject', async () => {
  assert.equal(await loadBatches('https://x', async () => ({ ok: true, status: 200, text: async () => '<!DOCTYPE html>' })), null);
  assert.equal(await loadBatches('https://x', async () => ({ ok: false, status: 404, text: async () => '' })), null);
  assert.equal(await loadBatches('https://x', async () => { throw new Error('offline'); }), null);
  const good = await loadBatches('https://x', async () => ({ ok: true, status: 200, text: async () => rowsText }));
  assert.equal(good.length, 3);
});

test('any first cell other than "batch" is read as the old one-batch layout', () => {
  const rows = parseCsv(legacyText);
  rows[0][0] = 'Field';
  const [b] = toBatches(rows);
  assert.equal(b.batch, 'winter-rohini');
  assert.equal(b.area, 'North Delhi');
});

test('a byte-order mark before "batch" still reads as the row layout', () => {
  const rows = parseCsv(rowsText);
  rows[0][0] = '﻿batch';
  assert.equal(toBatches(rows).length, 3);
});
