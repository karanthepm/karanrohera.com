import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, toConfig } from '../../site/ip/js/sheet.js';
import { buildMessage, missingForMessage, whatsappUrl, pickShareBatch } from '../../site/ip/js/message.js';
import { toBatches } from '../../site/ip/js/batches.js';

const sampleText = readFileSync(new URL('../../site/ip/sample-data.csv', import.meta.url), 'utf8');

// A batch (v1.1): the old one-batch sample reads as winter-rohini.
function configWith(overrides = {}) {
  const rows = parseCsv(sampleText).map((r) => (r[0] in overrides ? [r[0], r[1], overrides[r[0]]] : r));
  return toBatches(rows)[0];
}

test('buildMessage matches the template exactly for sample data', () => {
  const expected = [
    '🎉 Art Of Living 🎉 Winter Vacations Special',
    'Intuition process at North Delhi with Karan Rohera',
    '',
    'Kids : 5 to 8 Years',
    'Children: 8+ to 13 Years',
    'Teens - 13+ to 18 Years',
    '',
    '📆 Date : 31st Dec 2026 to 3rd Jan 2027',
    '',
    '⏰ Time : 10 AM onwards',
    '',
    'Includes 7 days online sessions post the program.',
    '',
    '🔗 Registration Link : karanrohera.com/ip/?batch=winter-rohini',
    '',
    '🏡 Venue : Mandir Hall, Dharam Kunj Appt., Sector 9, Rohini Delhi',
    '✍ Contact: 97160 30423 , 9818734540',
    '',
    'Watch the video : https://youtu.be/h_bq8gqWxyE',
  ].join('\n');
  assert.equal(buildMessage(configWith()), expected);
});

test('single phone gives "✍ Contact: 97160 30423"', () => {
  assert.ok(buildMessage(configWith({ phone_2: '' })).includes('\n✍ Contact: 97160 30423\n'));
});

test('two teachers appear verbatim in the "with" line', () => {
  const text = buildMessage(configWith({ teachers: 'Karan Rohera & Priya Sharma' }));
  assert.ok(text.includes('Intuition process at North Delhi with Karan Rohera & Priya Sharma\n'));
});

test('missingForMessage lists blank message fields', () => {
  assert.deepEqual(missingForMessage(configWith()), []);
  assert.deepEqual(missingForMessage(configWith({ dates: '', venue: '' })), ['dates', 'venue']);
});

test('missingForMessage ignores link fields and phone_2', () => {
  assert.deepEqual(missingForMessage(configWith({ link_teens_new: '', phone_2: '' })), []);
});

test('whatsappUrl encodes newlines and emojis', () => {
  const text = '🎉 Hi\nthere & you';
  const url = whatsappUrl(text);
  assert.ok(url.startsWith('https://wa.me/?text='));
  assert.ok(!url.includes('\n'));
  assert.equal(decodeURIComponent(url.slice('https://wa.me/?text='.length)), text);
});

const v11 = () => toBatches(parseCsv(readFileSync(new URL('../../site/ip/sample-data-v1.1.csv', import.meta.url), 'utf8')));

test('second batch message uses its own link and dates', () => {
  const second = v11().find((b) => b.batch === 'winter-rohini-2');
  const text = buildMessage(second);
  assert.match(text, /🔗 Registration Link : karanrohera\.com\/ip\/\?batch=winter-rohini-2\n/);
  assert.match(text, /📆 Date : 7th Jan to 10th Jan 2027/);
  assert.match(text, /🎉 Art Of Living 🎉 Christmas Special/);
});

test('pickShareBatch: no ?batch → featured; named running batch; ended and unknown give a status only', () => {
  const today = '2026-12-07';
  assert.equal(pickShareBatch(v11(), new URLSearchParams(), today).batch.batch, 'winter-rohini');
  assert.equal(pickShareBatch(v11(), new URLSearchParams('batch=winter-rohini-2'), today).batch.batch, 'winter-rohini-2');
  assert.deepEqual(pickShareBatch(v11(), new URLSearchParams('batch=summer-old'), today), { status: 'ended' });
  assert.deepEqual(pickShareBatch(v11(), new URLSearchParams('batch=nope'), today), { status: 'unknown' });
  assert.deepEqual(pickShareBatch(v11(), new URLSearchParams(), '2027-01-19'), { status: 'none' });
});
