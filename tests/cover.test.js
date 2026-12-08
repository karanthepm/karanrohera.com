import test from 'node:test';
import assert from 'node:assert/strict';
import { toProgramBatches } from '../site/aol/shared/js/programs.js';
import { FALLBACK_PHONES, IP_BASE } from '../site/aol/shared/js/config.js';
import { featuredIntuition, buildCoverModel } from '../site/aol/shared/js/cover.js';
import { interestUrl } from '../site/aol/shared/js/interest.js';

const IHEAD = ['batch', 'show_on_main', 'ended', 'last_day', 'created_at', 'dates', 'venue'];
const irow = (o = {}) => {
  const v = {
    batch: 'winter-rohini', show_on_main: 'TRUE', ended: '', last_day: '2027-01-03', created_at: '2026-12-01T10:00:00Z',
    dates: '31st Dec 2026 to 3rd Jan 2027', venue: 'Mandir Hall, Sector 9, Rohini', ...o,
  };
  return IHEAD.map((h) => v[h]);
};
const intuition = (...rows) => [IHEAD, ...rows];

const PHEAD = ['program', 'batch', 'ended', 'first_day', 'last_day', 'created_at', 'teachers', 'venue', 'maps_link',
  'slot1_label', 'slot1_time', 'slot1_link', 'slot2_label', 'slot2_time', 'slot2_link', 'phone_1', 'phone_2'];
function prow(o = {}) {
  const v = {
    program: 'hp', batch: 'dec', ended: '', first_day: '2026-12-24', last_day: '2026-12-27',
    created_at: '2026-12-01T10:00:00Z', teachers: '', venue: 'D 10, Parvana Vihar', maps_link: '',
    slot1_label: 'Morning', slot1_time: '6 – 9 AM', slot1_link: 'https://reg/1',
    slot2_label: 'Evening', slot2_time: '6 – 9 PM', slot2_link: 'https://reg/2', phone_1: '', phone_2: '', ...o,
  };
  return PHEAD.map((h) => v[h]);
}
const batches = (...rows) => toProgramBatches([PHEAD, ...rows]);
const TODAY = '2026-12-10';
const tile = (m, key) => m.tiles.find((t) => t.key === key);

test('tile order is fixed', () => {
  const m = buildCoverModel(null, [], {}, TODAY);
  assert.deepEqual(m.tiles.map((t) => t.key), ['intuition', 'hp', 'sahaj', 'youth']);
  assert.equal(m.heading, 'Upcoming programs');
  assert.equal(m.place, 'Rohini, Delhi');
  assert.deepEqual(m.tiles.map((t) => t.name), ['Intuition Process', 'Happiness Program', 'Sahaj Samadhi Meditation', 'YES!+ / HPY']);
  assert.deepEqual(m.tiles.map((t) => t.forLine), [
    'Kids and teens, 5–18', 'Adults, 18+', 'Adults, 18+',
    'Happiness Program for Youth · college students and youth, 18–30']);
  assert.deepEqual(m.phones, FALLBACK_PHONES);
});

test('intuition tile links to the featured batch', () => {
  const m = buildCoverModel(intuition(irow()), [], {}, TODAY);
  const t = tile(m, 'intuition');
  assert.equal(t.dates, '31st Dec 2026 to 3rd Jan 2027');
  assert.equal(t.venue, 'Mandir Hall, Sector 9, Rohini');
  assert.equal(t.groups, '3 age groups');
  assert.equal(IP_BASE, '/aol/ip');
  assert.deepEqual(t.button, { text: 'See timings & register', href: '/aol/ip/winter-rohini' });
});

test('intuition: ended or past grace → Register your interest', () => {
  const ended = tile(buildCoverModel(intuition(irow({ ended: 'TRUE' })), [], {}, TODAY), 'intuition');
  assert.equal(ended.emptyText, undefined);
  assert.equal(ended.interest.primary, true);
  // last_day 2027-01-03 + 15 = 2027-01-18
  assert.equal(featuredIntuition(intuition(irow()), '2027-01-18').batch, 'winter-rohini');
  assert.equal(featuredIntuition(intuition(irow()), '2027-01-19'), null);
  assert.equal(featuredIntuition(intuition(irow({ show_on_main: '' })), TODAY), null);
});

test('intuition tile: shown on its last day, interest the day after (no grace on the cover)', () => {
  const onLastDay = tile(buildCoverModel(intuition(irow()), [], {}, '2027-01-03'), 'intuition');
  assert.equal(onLastDay.dates, '31st Dec 2026 to 3rd Jan 2027');
  assert.equal(onLastDay.emptyText, undefined);
  const dayAfter = tile(buildCoverModel(intuition(irow({ last_day: '2027-01-02' })), [], {}, '2027-01-03'), 'intuition');
  assert.equal(dayAfter.emptyText, undefined);
  assert.equal(dayAfter.interest.url, interestUrl('ip'));
  assert.equal(dayAfter.button, undefined);
  // A blank last day never ends by itself (ip's rule), so the tile stays.
  assert.ok(tile(buildCoverModel(intuition(irow({ last_day: '' })), [], {}, '2030-01-01'), 'intuition').button);
});

test('intuition tile with blank dates still has its venue and button, not an empty tile', () => {
  const t = tile(buildCoverModel(intuition(irow({ dates: '' })), [], {}, TODAY), 'intuition');
  assert.equal(t.dates, '');
  assert.equal(t.venue, 'Mandir Hall, Sector 9, Rohini');
  assert.deepEqual(t.button, { text: 'See timings & register', href: '/aol/ip/winter-rohini' });
  assert.equal(t.emptyText, undefined);
});

test('intuition: blank or invalid last_day still running; newest created_at wins, later row wins a tie', () => {
  assert.equal(featuredIntuition(intuition(irow({ last_day: '' })), '2030-01-01').batch, 'winter-rohini');
  assert.equal(featuredIntuition(intuition(irow({ last_day: 'soon' })), '2030-01-01').batch, 'winter-rohini');
  const newer = intuition(irow({ batch: 'a', created_at: '2026-12-01' }), irow({ batch: 'b', created_at: '2026-12-05' }), irow({ batch: 'c', created_at: '2026-12-02' }));
  assert.equal(featuredIntuition(newer, TODAY).batch, 'b');
  const tie = intuition(irow({ batch: 'a' }), irow({ batch: 'b' }));
  assert.equal(featuredIntuition(tie, TODAY).batch, 'b');
});

test('hp tile shows only the next batch with its slot buttons', () => {
  const b = batches(prow({ batch: 'jan', first_day: '2027-01-15', last_day: '2027-01-17' }), prow());
  const t = tile(buildCoverModel(null, b, {}, TODAY), 'hp');
  assert.equal(t.dates, '24th to 27th December 2026');
  assert.equal(t.venue, 'D 10, Parvana Vihar');
  assert.deepEqual(t.slots.map((s) => [s.time, s.link]), [['6 – 9 AM', 'https://reg/1'], ['6 – 9 PM', 'https://reg/2']]);
  assert.deepEqual(t.allLink, { text: 'All Happiness Programs', href: '/aol/hp/' });
  assert.equal(t.emptyText, undefined);
});

test('sahaj with nothing upcoming → Register your interest', () => {
  const b = batches(prow({ program: 'sahaj', last_day: '2026-12-01', first_day: '2026-11-29' }));
  const t = tile(buildCoverModel(null, b, {}, TODAY), 'sahaj');
  assert.equal(t.emptyText, undefined);
  assert.equal(t.slots, undefined);
  assert.equal(t.interest.primary, true);
  assert.equal(t.interest.url, interestUrl('sahaj'));
});

test('no upcoming batch → hp, sahaj and Intuition tiles get the primary interest box, pre-filled', () => {
  const m = buildCoverModel(intuition(), [], {}, TODAY);
  for (const [key, program] of [['intuition', 'ip'], ['hp', 'hp'], ['sahaj', 'sahaj']]) {
    const t = tile(m, key);
    assert.equal(t.interest.primary, true, key);
    assert.equal(t.interest.url, interestUrl(program), key);
    assert.equal(t.interest.text, 'New dates coming soon.', key);
    assert.equal(t.interest.button, 'Register your interest', key);
    assert.equal(t.emptyText, undefined, key);
  }
});

test('a Settings interest_form override is used as-is on the cover', () => {
  const t = tile(buildCoverModel(intuition(), [], { hp: { forLine: '', interestForm: 'https://forms.gle/x' } }, TODAY), 'hp');
  assert.equal(t.interest.url, 'https://forms.gle/x');
});

test('Sheet unreachable → coming soon, no interest, as before', () => {
  const m = buildCoverModel(null, null, {}, TODAY);
  for (const key of ['intuition', 'hp', 'sahaj']) {
    assert.equal(tile(m, key).emptyText, 'New dates coming soon.', key);
    assert.equal(tile(m, key).interest, undefined, key);
  }
  // Youth keeps what it showed before: the primary interest box.
  assert.equal(tile(m, 'youth').interest.primary, true);
});

test('youth empty → interest primary', () => {
  const t = tile(buildCoverModel(null, [], {}, TODAY), 'youth');
  assert.equal(t.interest.primary, true);
  assert.equal(t.interest.text, 'New dates coming soon.');
  assert.equal(t.interest.button, 'Register your interest');
  assert.equal(t.interest.url, interestUrl('youth'));
  assert.equal(t.emptyText, undefined);
});

test('youth with dates → interest box below, not primary', () => {
  const t = tile(buildCoverModel(null, batches(prow({ program: 'youth' })), {}, TODAY), 'youth');
  assert.equal(t.dates, '24th to 27th December 2026');
  assert.equal(t.interest.primary, false);
  assert.equal(t.interest.title, "Can't make these dates?");
  assert.equal(t.interest.text, "Register your interest and we'll tell you about the next one.");
  assert.deepEqual(t.allLink, { text: 'All YES!+ / HPY programs', href: '/aol/youth/' });
});

test('intuition CSV fails → only that tile is coming soon', () => {
  const b = batches(prow());
  const m = buildCoverModel(null, b, {}, TODAY);
  assert.equal(tile(m, 'intuition').emptyText, 'New dates coming soon.');
  assert.equal(tile(m, 'intuition').interest, undefined);
  assert.equal(tile(m, 'hp').dates, '24th to 27th December 2026');
});

test('programs CSV fails → adult tiles coming soon, intuition unaffected', () => {
  const m = buildCoverModel(intuition(irow()), null, {}, TODAY);
  assert.equal(tile(m, 'hp').emptyText, 'New dates coming soon.');
  assert.equal(tile(m, 'hp').interest, undefined);
  assert.equal(tile(m, 'sahaj').emptyText, 'New dates coming soon.');
  assert.equal(tile(m, 'sahaj').interest, undefined);
  assert.equal(tile(m, 'intuition').button.text, 'See timings & register');
});

test('every tile links to its program page', () => {
  const HREFS = ['/aol/ip', '/aol/hp/', '/aol/sahaj/', '/aol/youth/'];
  const hrefs = (m) => m.tiles.map((t) => t.href);
  const withBatches = batches(prow(), prow({ program: 'sahaj' }), prow({ program: 'youth' }));
  assert.deepEqual(hrefs(buildCoverModel(intuition(irow()), withBatches, {}, TODAY)), HREFS, 'batch');
  assert.deepEqual(hrefs(buildCoverModel(intuition(), [], {}, TODAY)), HREFS, 'empty');
  assert.deepEqual(hrefs(buildCoverModel(null, null, {}, TODAY)), HREFS, 'sheet unreachable');
});
