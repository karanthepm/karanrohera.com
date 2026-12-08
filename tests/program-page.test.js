import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { toProgramBatches } from '../site/aol/shared/js/programs.js';
import { FALLBACK_PHONES, PROGRAMS } from '../site/aol/shared/js/config.js';
import { interestUrl } from '../site/aol/shared/js/interest.js';
import {
  programSettings, mapsUrl, buildListModel, buildBatchModel, pageModel, safeHref,
} from '../site/aol/shared/js/program-page.js';

const HEADER = ['program', 'batch', 'ended', 'first_day', 'last_day', 'created_at', 'teachers', 'venue', 'maps_link',
  'slot1_label', 'slot1_time', 'slot1_link', 'slot2_label', 'slot2_time', 'slot2_link', 'phone_1', 'phone_2'];

function row(o = {}) {
  const v = {
    program: 'hp', batch: 'dec-rohini', ended: '', first_day: '2026-12-24', last_day: '2026-12-27',
    created_at: '2026-12-01T10:00:00Z', teachers: 'A', venue: 'D 10, Parvana Vihar', maps_link: '',
    slot1_label: 'Morning', slot1_time: '6 – 9 AM', slot1_link: 'https://reg/1',
    slot2_label: '', slot2_time: '', slot2_link: '', phone_1: '111', phone_2: '', ...o,
  };
  return HEADER.map((h) => v[h]);
}
const batches = (...rows) => toProgramBatches([HEADER, ...rows]);
const TODAY = '2026-12-10';

test('list: two upcoming hp batches, soonest first, sahaj batch not shown', () => {
  const b = batches(
    row({ batch: 'jan', first_day: '2027-01-15', last_day: '2027-01-17' }),
    row({ batch: 'dec' }),
    row({ program: 'sahaj', batch: 'sahaj-1' }),
  );
  const m = buildListModel('hp', b, {}, TODAY);
  assert.equal(m.kind, 'list');
  assert.deepEqual(m.cards.map((c) => c.detailsHref), ['/aol/hp/dec', '/aol/hp/jan']);
  assert.equal(m.cards[0].dates, '24th to 27th December 2026');
  assert.equal(m.cards[0].days, 'Thursday to Sunday');
  assert.equal(m.forLine, PROGRAMS.hp.forLine);
});

test('list: two slots give two Register buttons with their own links', () => {
  const b = batches(row({ slot2_label: 'Evening', slot2_time: '6 – 9 PM', slot2_link: 'https://reg/2' }));
  const m = buildListModel('hp', b, {}, TODAY);
  assert.deepEqual(m.cards[0].slots.map((s) => s.link), ['https://reg/1', 'https://reg/2']);
});

test('list: nothing upcoming → no cards, fallback phones; youth interest is primary', () => {
  const hp = buildListModel('hp', batches(row({ last_day: '2026-12-01', first_day: '2026-11-28' })), {}, TODAY);
  assert.deepEqual(hp.cards, []);
  assert.deepEqual(hp.phones, FALLBACK_PHONES);
  const y = buildListModel('youth', batches(), {}, TODAY);
  assert.equal(y.interest.primary, true);
  assert.equal(y.interest.url, interestUrl('youth'));
});

test('list: hp and sahaj with nothing upcoming → primary interest box, pre-filled, no empty text', () => {
  const sahaj = buildListModel('sahaj', [], {}, TODAY);
  assert.equal(sahaj.interest.primary, true);
  assert.equal(sahaj.interest.url, interestUrl('sahaj'));
  assert.equal(sahaj.interest.text, 'New dates coming soon.');
  assert.equal(sahaj.emptyText, undefined);
  const hp = buildListModel('hp', batches(row({ last_day: '2026-12-01', first_day: '2026-11-28' })), {}, TODAY);
  assert.equal(hp.interest.url, interestUrl('hp'));
});

test('list: a Settings interest_form override is used as-is', () => {
  const m = buildListModel('hp', [], { hp: { forLine: '', interestForm: 'https://forms.gle/x' } }, TODAY);
  assert.equal(m.interest.url, 'https://forms.gle/x');
});

test('list: youth with dates → interest present, primary false; hp list has no interest', () => {
  const b = batches(row({ program: 'youth', batch: 'y1' }));
  const y = buildListModel('youth', b, {}, TODAY);
  assert.equal(y.cards.length, 1);
  assert.equal(y.interest.primary, false);
  assert.equal('interest' in buildListModel('hp', batches(row()), {}, TODAY), false);
});

test('list: failed fetch (batches null) → no cards, fallback phones, coming soon, no interest', () => {
  for (const key of ['hp', 'sahaj']) {
    const m = buildListModel(key, null, {}, TODAY);
    assert.deepEqual(m.cards, []);
    assert.deepEqual(m.phones, FALLBACK_PHONES);
    assert.equal(m.emptyText, 'New dates coming soon.', key);
    assert.equal(m.interest, undefined, key);
  }
  // Youth keeps what it showed before: the primary interest box.
  assert.equal(buildListModel('youth', null, {}, TODAY).interest.primary, true);
});

test('list: always shows both fallback phones, even when the batch has its own', () => {
  const m = buildListModel('sahaj', batches(row({ program: 'sahaj', phone_1: '555', phone_2: '' })), {}, TODAY);
  assert.deepEqual(m.phones, FALLBACK_PHONES);
});

test('copy: hp empty list says New dates coming soon. in its interest box', () => {
  const m = buildListModel('hp', batches(), {}, TODAY);
  assert.equal(m.interest.text, 'New dates coming soon.');
});

test('copy: youth empty list has the primary box and no intro text', () => {
  const m = buildListModel('youth', batches(), {}, TODAY);
  assert.equal(m.emptyText, undefined);
  assert.equal(m.interest.text, 'New dates coming soon.');
  assert.equal(m.interest.button, 'Register your interest');
  assert.equal(m.interest.primary, true);
});

test('copy: youth with dates has the secondary box', () => {
  const m = buildListModel('youth', batches(row({ program: 'youth' })), {}, TODAY);
  assert.equal(m.interest.title, "Can't make these dates?");
  assert.equal(m.interest.text, "Register your interest and we'll tell you about the next one.");
  assert.equal(m.interest.button, 'Register your interest');
});

test('copy: unknown and ended batch messages', () => {
  assert.equal(buildBatchModel('hp', batches(row()), {}, 'nope', TODAY).message,
    "We couldn't find this program. Please check the link or call the teacher.");
  assert.equal(buildBatchModel('hp', batches(row()), {}, 'dec-rohini', '2026-12-28').message, 'This program has ended.');
});

test('pageModel: failed programs fetch on a ?batch= link → coming-soon list with fallback phones', () => {
  const m = pageModel('hp', null, {}, 'dec-rohini', TODAY);
  assert.equal(m.kind, 'list');
  assert.deepEqual(m.cards, []);
  assert.equal(m.emptyText, 'New dates coming soon.');
  assert.equal(m.interest, undefined);
  assert.deepEqual(m.phones, FALLBACK_PHONES);
});

test('pageModel: name picks the batch page, no name picks the list', () => {
  const b = batches(row());
  assert.equal(pageModel('hp', b, {}, 'dec-rohini', TODAY).kind, 'batch');
  assert.equal(pageModel('hp', b, {}, null, TODAY).kind, 'list');
});

test('batch: hp shows the health note; sahaj does not', () => {
  const hp = buildBatchModel('hp', batches(row()), {}, 'dec-rohini', TODAY);
  assert.equal(hp.kind, 'batch');
  assert.equal(hp.healthNote, PROGRAMS.hp.healthNote);
  assert.deepEqual(hp.takeaways, PROGRAMS.hp.takeaways);
  const sahaj = buildBatchModel('sahaj', batches(row({ program: 'sahaj' })), {}, 'dec-rohini', TODAY);
  assert.equal(sahaj.healthNote, undefined);
});

test('batch: the day after the last day → ended, own phones', () => {
  const m = buildBatchModel('hp', batches(row({ phone_1: '777' })), {}, 'dec-rohini', '2026-12-28');
  assert.equal(m.kind, 'ended');
  assert.equal(m.message, 'This program has ended.');
  assert.deepEqual(m.phones, ['777']);
});

test('batch: unknown name → kind unknown, fallback phones', () => {
  const m = buildBatchModel('hp', batches(row()), {}, 'nope', TODAY);
  assert.equal(m.kind, 'unknown');
  assert.deepEqual(m.phones, FALLBACK_PHONES);
});

test('batch: unknown and ended pages carry the primary interest box', () => {
  const unknown = buildBatchModel('sahaj', batches(row({ program: 'sahaj' })), {}, 'nope', TODAY);
  assert.equal(unknown.interest.primary, true);
  assert.equal(unknown.interest.url, interestUrl('sahaj'));
  assert.equal(unknown.interest.button, 'Register your interest');
  const ended = buildBatchModel('hp', batches(row()), {}, 'dec-rohini', '2026-12-28');
  assert.equal(ended.interest.primary, true);
  assert.equal(ended.interest.url, interestUrl('hp'));
});

test('mapsUrl uses the pasted link, else a search for the venue', () => {
  assert.equal(mapsUrl({ mapsLink: 'https://tiny.cc/x', venue: 'V' }), 'https://tiny.cc/x');
  assert.equal(mapsUrl({ mapsLink: '', venue: 'D 10, Rohini' }),
    'https://www.google.com/maps/search/?api=1&query=D%2010%2C%20Rohini');
});

test('programSettings: Settings row overrides defaults; blank row keeps defaults, no form override', () => {
  const s = { hp: { forLine: 'Custom', interestForm: 'https://f' }, sahaj: { forLine: '', interestForm: '' } };
  assert.deepEqual(programSettings('hp', s), { forLine: 'Custom', interestForm: 'https://f' });
  assert.deepEqual(programSettings('sahaj', s), { forLine: PROGRAMS.sahaj.forLine, interestForm: '' });
  assert.deepEqual(programSettings('hp', null), { forLine: PROGRAMS.hp.forLine, interestForm: '' });
});

test('safeHref keeps web links and site paths; a bare host gets https://', () => {
  assert.equal(safeHref('https://example.com/r'), 'https://example.com/r');
  assert.equal(safeHref('HTTP://example.com'), 'HTTP://example.com');
  assert.equal(safeHref('/aol/hp/?batch=dec'), '/aol/hp/?batch=dec');
  assert.equal(safeHref('tiny.cc/x'), 'https://tiny.cc/x');
});
test('safeHref blocks other schemes and protocol-relative links', () => {
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', 'vbscript:x', 'mailto:a@b.c',
    '//evil.example', '/\\evil.example', '/\t/evil.example']) {
    assert.equal(safeHref(bad), '#', bad);
  }
});

test('public pages have a meta description; share and update pages do not', () => {
  const html = (path) => readFileSync(new URL(`../site/aol/${path}`, import.meta.url), 'utf8');
  const names = { hp: PROGRAMS.hp.name, sahaj: PROGRAMS.sahaj.name, youth: PROGRAMS.youth.name };
  for (const [dir, name] of Object.entries(names)) {
    const match = html(`${dir}/index.html`).match(/<meta name="description" content="([^"]+)">/);
    assert.ok(match && match[1].startsWith(`${name}`) && match[1].includes('Rohini, Delhi'), dir);
    assert.ok(!html(`${dir}/share.html`).includes('name="description"'), `${dir}/share.html`);
  }
  assert.match(html('index.html'), /<meta name="description" content="Upcoming Art of Living programs in Rohini, Delhi/);
  assert.ok(!html('update.html').includes('name="description"'));
});
