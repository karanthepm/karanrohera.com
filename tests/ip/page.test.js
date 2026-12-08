import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, toConfig } from '../../site/aol/ip/js/sheet.js';
import { buildPageModel, toTel, isLink } from '../../site/aol/ip/js/page.js';

const sampleText = readFileSync(new URL('../../site/aol/ip/sample/sample-data.csv', import.meta.url), 'utf8');

function configWith(overrides = {}) {
  const rows = parseCsv(sampleText).map((r) => (r[0] in overrides ? [r[0], r[1], overrides[r[0]]] : r));
  return toConfig(rows);
}

test('three cards in fixed order with fixed titles', () => {
  const model = buildPageModel(configWith());
  assert.deepEqual(
    model.cards.map((c) => c.title),
    ['IP Juniors · Ages 5–8', 'IP Kids & Utkarsh Yoga · Ages 8–13', 'IP Teens & Medha Yoga · Ages 13–18'],
  );
  assert.deepEqual(
    model.cards.map((c) => c.timing),
    ['7:00 – 9:00 PM', '10:00 AM – 3:30 PM', '1:00 – 6:15 PM'],
  );
});

test('button counts are 2, 3, 3 with exact labels', () => {
  const model = buildPageModel(configWith());
  assert.deepEqual(
    model.cards.map((c) => c.buttons.map((b) => b.label)),
    [
      ['New student', 'Repeater'],
      ['New student', 'IP Kids repeater', 'Utkarsh Yoga repeater'],
      ['New student', 'IP Teens repeater', 'Medha Yoga repeater'],
    ],
  );
  const config = configWith();
  assert.equal(model.cards[2].buttons[2].href, config.link_medha_repeat);
  assert.equal(model.cards[0].buttons[0].isContact, false);
});

test('heading is "{season_title} Intuition Process for Kids and Teens"', () => {
  assert.equal(buildPageModel(configWith()).heading, 'Winter Vacations Special Intuition Process for Kids and Teens');
});

test('model carries season, venue, dates, teachers and phones', () => {
  const model = buildPageModel(configWith({ season_look: 'Summer' }));
  assert.equal(model.fallback, false);
  assert.equal(model.season, 'Summer');
  assert.equal(model.venue, 'Mandir Hall, Dharam Kunj Appt., Sector 9, Rohini Delhi');
  assert.equal(model.dates, '31st Dec 2026 to 3rd Jan 2027');
  assert.equal(model.teachers, 'Karan Rohera');
  assert.deepEqual(model.phones, [
    { display: '97160 30423', tel: 'tel:9716030423' },
    { display: '9818734540', tel: 'tel:9818734540' },
  ]);
});

test('blank phone 2 is left out of phones', () => {
  assert.equal(buildPageModel(configWith({ phone_2: '' })).phones.length, 1);
});

test('missing link becomes Contact the teacher with tel of phone 1', () => {
  const button = buildPageModel(configWith({ link_medha_repeat: '' })).cards[2].buttons[2];
  assert.deepEqual(button, { label: 'Contact the teacher', href: 'tel:9716030423', isContact: true });
});

test('non-URL text in a link cell is treated as missing', () => {
  const button = buildPageModel(configWith({ link_juniors_new: 'coming soon' })).cards[0].buttons[0];
  assert.equal(button.isContact, true);
});

test('a link with stray spaces is kept trimmed', () => {
  const button = buildPageModel(configWith({ link_juniors_new: '  https://x.y  ' })).cards[0].buttons[0];
  assert.equal(button.href, 'https://x.y');
});

test('isLink accepts only http(s) URLs', () => {
  assert.equal(isLink('https://a.b'), true);
  assert.equal(isLink(' http://a.b '), true);
  assert.equal(isLink('www.a.b'), false);
  assert.equal(isLink('javascript:alert(1)'), false);
  assert.equal(isLink(''), false);
});

test('toTel strips spaces/dashes and keeps leading +', () => {
  assert.equal(toTel('97160 30423'), 'tel:9716030423');
  assert.equal(toTel('+91 97160-30423'), 'tel:+919716030423');
});

test('null config gives fallback model', () => {
  assert.deepEqual(buildPageModel(null), {
    fallback: true,
    message: 'Program details are being updated. Please call the teacher.',
  });
});

test('config without phone 1 or season title falls back so parents still get the numbers', () => {
  assert.equal(buildPageModel(configWith({ phone_1: '' })).fallback, true);
  assert.equal(buildPageModel(configWith({ season_title: '' })).fallback, true);
});

// ---- Version 1.1: one batch per page ----
import { resolvePageModel } from '../../site/aol/ip/js/page.js';
import { toBatches, batchFromPath } from '../../site/aol/ip/js/batches.js';
import { interestUrl } from '../../site/aol/shared/js/interest.js';

const v11Text = readFileSync(new URL('../../site/aol/ip/sample/sample-data-v1.1.csv', import.meta.url), 'utf8');
const v11 = () => toBatches(parseCsv(v11Text));
// The batch name a page at /aol/ip/?<query> reads (the old ?batch= form; /aol/ip/<name> is in links.test.js).
const asked = (query = '') => batchFromPath('/aol/ip/', query ? `?${query}` : '');
const TODAY = '2026-12-07';

test('no ?batch shows the featured batch', () => {
  const model = resolvePageModel(v11(), asked(), TODAY);
  assert.equal(model.kind, 'batch');
  assert.equal(model.batchName, 'winter-rohini');
  assert.equal(model.heading, 'Winter Vacations Special Intuition Process for Kids and Teens');
});

test('?batch=winter-rohini-2 shows that batch with its own season', () => {
  const model = resolvePageModel(v11(), asked('batch=winter-rohini-2'), TODAY);
  assert.equal(model.kind, 'batch');
  assert.equal(model.batchName, 'winter-rohini-2');
  assert.equal(model.season, 'Christmas');
  assert.equal(model.dates, '7th Jan to 10th Jan 2027');
});

test('a clean link /aol/ip/<name> shows that batch', () => {
  assert.equal(resolvePageModel(v11(), batchFromPath('/aol/ip/winter-rohini-2', ''), TODAY).batchName, 'winter-rohini-2');
});

test('a link typed with capitals or spaces still finds the batch', () => {
  assert.equal(resolvePageModel(v11(), asked('batch=Winter-Rohini-2%20'), TODAY).batchName, 'winter-rohini-2');
});

test('ended batch link → ended kind with its phones', () => {
  const model = resolvePageModel(v11(), asked('batch=summer-old'), TODAY);
  assert.equal(model.kind, 'ended');
  assert.equal(model.message, 'This program has ended.');
  assert.deepEqual(model.phones.map((p) => p.display), ['97160 30423', '9818734540']);
  assert.equal(model.cards, undefined, 'no registration buttons on an ended page');
});

test('typo → unknown', () => {
  const model = resolvePageModel(v11(), asked('batch=winter-rohni'), TODAY);
  assert.equal(model.kind, 'unknown');
  assert.match(model.message, /couldn't find this program/);
});

test('featured batch ended → none', () => {
  const model = resolvePageModel(v11(), asked(), '2027-01-19');
  assert.equal(model.kind, 'none');
  assert.equal(model.message, 'New programs coming soon.');
});

test('null batches → fallback', () => {
  const model = resolvePageModel(null, asked('batch=winter-rohini'), TODAY);
  assert.equal(model.kind, 'fallback');
  assert.equal(model.fallback, true);
  assert.equal(model.interest, undefined, 'Sheet unreachable: no interest button');
});

test('none, unknown and ended pages carry the pre-filled Register your interest link', () => {
  const interest = { url: interestUrl('ip'), button: 'Register your interest' };
  assert.deepEqual(resolvePageModel(v11(), asked(), '2027-01-19').interest, interest, 'none');
  assert.deepEqual(resolvePageModel(v11(), asked('batch=winter-rohni'), TODAY).interest, interest, 'unknown');
  assert.deepEqual(resolvePageModel(v11(), asked('batch=summer-old'), TODAY).interest, interest, 'ended');
  assert.equal(resolvePageModel(v11(), asked(), TODAY).interest, undefined, 'batch');
});

test('a running batch with no phone 1 falls back like v1', () => {
  const batches = v11().map((b) => (b.batch === 'winter-rohini' ? { ...b, phone_1: '' } : b));
  assert.equal(resolvePageModel(batches, asked(), TODAY).kind, 'fallback');
});

test('model JSON never contains other batch names', () => {
  const others = {
    'winter-rohini': ['winter-rohini-2', 'summer-old', 'Christmas Special', 'Summer Vacations Special'],
    'winter-rohini-2': ['"winter-rohini"', 'summer-old', 'Winter Vacations Special', 'Summer Vacations Special'],
    'summer-old': ['winter-rohini', 'Christmas Special', 'Winter Vacations Special'],
  };
  for (const [name, banned] of Object.entries(others)) {
    const json = JSON.stringify(resolvePageModel(v11(), asked(`batch=${name}`), TODAY));
    for (const text of banned) assert.ok(!json.includes(text), `${name} page leaks ${text}`);
  }
  const none = JSON.stringify(resolvePageModel(v11(), asked(), '2027-01-19'));
  for (const text of ['winter-rohini', 'summer-old']) assert.ok(!none.includes(text), `coming-soon page leaks ${text}`);
});
