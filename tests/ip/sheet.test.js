import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, toConfig, loadConfig } from '../../site/aol/ip/js/sheet.js';
import { FIELDS } from '../../site/aol/ip/js/settings.js';

const sampleText = readFileSync(new URL('../../site/aol/ip/sample/sample-data.csv', import.meta.url), 'utf8');

function rowsWith(overrides = {}) {
  const rows = parseCsv(sampleText);
  return rows.map((r) => (r[0] in overrides ? [r[0], r[1], overrides[r[0]]] : r));
}

test('parseCsv keeps quoted venue with commas as one cell', () => {
  assert.deepEqual(
    parseCsv('venue,,"Mandir Hall, Dharam Kunj Appt., Sector 9, Rohini Delhi"'),
    [['venue', '', 'Mandir Hall, Dharam Kunj Appt., Sector 9, Rohini Delhi']],
  );
});

test('parseCsv handles "" escapes and CRLF', () => {
  assert.deepEqual(parseCsv('a,,"say ""hi"""\r\nb,,x'), [
    ['a', '', 'say "hi"'],
    ['b', '', 'x'],
  ]);
});

test('parseCsv keeps a newline inside a quoted cell', () => {
  assert.deepEqual(parseCsv('a,,"line1\nline2"\nb,,y'), [
    ['a', '', 'line1\nline2'],
    ['b', '', 'y'],
  ]);
});

test('toConfig reads key from column A and value from column C, trimmed', () => {
  const config = toConfig([['area', 'Area', '  North Delhi  ']]);
  assert.equal(config.area, 'North Delhi');
});

test('toConfig lists empty required keys in missing', () => {
  const config = toConfig(rowsWith({ link_teens_repeat: '', phone_2: '' }));
  assert.ok(config.missing.includes('link_teens_repeat'));
  assert.ok(!config.missing.includes('phone_2'));
});

test('toConfig treats absent keys as empty strings and lists required ones as missing', () => {
  const config = toConfig([['area', '', 'North Delhi']]);
  assert.equal(config.venue, '');
  assert.ok(config.missing.includes('venue'));
});

test('toConfig normalises season', () => {
  assert.equal(toConfig([['season_look', '', ' christmas ']]).season, 'Christmas');
  assert.equal(toConfig([['season_look', '', 'Autumn']]).season, 'Winter');
  assert.equal(toConfig([['season_look', '', '']]).season, 'Winter');
});

test('toConfig ignores unknown keys and header row', () => {
  const config = toConfig([
    ['Key', 'What to fill', 'Value'],
    ['random_note', '', 'hello'],
    ['area', '', 'North Delhi'],
  ]);
  assert.equal(config.random_note, undefined);
  assert.equal(config.Key, undefined);
  assert.equal(config.area, 'North Delhi');
});

test('loadConfig returns null when fetch rejects', async () => {
  const result = await loadConfig('https://x', async () => {
    throw new Error('offline');
  });
  assert.equal(result, null);
});

test('loadConfig returns null when status is 404', async () => {
  const result = await loadConfig('https://x', async () => ({ ok: false, status: 404, text: async () => '' }));
  assert.equal(result, null);
});

test('loadConfig returns null for an empty body', async () => {
  const result = await loadConfig('https://x', async () => ({ ok: true, status: 200, text: async () => '   ' }));
  assert.equal(result, null);
});

test('loadConfig parses a good response', async () => {
  const result = await loadConfig('https://x', async () => ({ ok: true, status: 200, text: async () => sampleText }));
  assert.equal(result.area, 'North Delhi');
});

test('sample-data.csv parses with no missing fields', () => {
  const config = toConfig(parseCsv(sampleText));
  assert.deepEqual(config.missing, []);
  assert.equal(config.venue, 'Mandir Hall, Dharam Kunj Appt., Sector 9, Rohini Delhi');
  assert.equal(config.season, 'Winter');
});

test('FIELDS has 20 keys with only season_look and phone_2 optional', () => {
  assert.equal(FIELDS.length, 20);
  assert.deepEqual(
    FIELDS.filter((f) => !f.required).map((f) => f.key),
    ['season_look', 'phone_2'],
  );
});

test('loadConfig returns null when Google answers with an HTML page', async () => {
  const result = await loadConfig('https://x', async () => ({ ok: true, status: 200, text: async () => '<!DOCTYPE html><html>sign in</html>' }));
  assert.equal(result, null);
});
