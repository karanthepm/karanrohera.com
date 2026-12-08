import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toProgramBatches, toSettings, isUpcoming, upcomingFor, nextFor, resolveProgramBatch, rowToBatch, batchParam,
} from '../site/aol/shared/js/programs.js';
import { PROGRAMS } from '../site/aol/shared/js/config.js';

const HEADER = ['program', 'batch', 'ended', 'first_day', 'last_day', 'created_at', 'teachers', 'venue', 'maps_link',
  'slot1_label', 'slot1_time', 'slot1_link', 'slot2_label', 'slot2_time', 'slot2_link', 'phone_1', 'phone_2'];

function row(o = {}) {
  const v = {
    program: 'hp', batch: 'dec-rohini', ended: '', first_day: '2026-12-24', last_day: '2026-12-27',
    created_at: '2026-12-01T10:00:00Z', teachers: 'A', venue: 'V', maps_link: 'M',
    slot1_label: 'Morning', slot1_time: '6 AM', slot1_link: 'L1', slot2_label: '', slot2_time: '', slot2_link: '',
    phone_1: '111', phone_2: '', ...o,
  };
  return HEADER.map((h) => v[h]);
}
const batches = (...rows) => toProgramBatches([HEADER, ...rows]);

test('isUpcoming on its last day', () => {
  assert.equal(isUpcoming(batches(row())[0], '2026-12-27'), true);
});
test('isUpcoming the day after', () => {
  assert.equal(isUpcoming(batches(row())[0], '2026-12-28'), false);
});
test('isUpcoming ended batch', () => {
  assert.equal(isUpcoming(batches(row({ ended: 'yes' }))[0], '2026-12-25'), false);
});
test('isUpcoming bad dates', () => {
  for (const o of [{ first_day: '', last_day: '' }, { first_day: '2026-13-01', last_day: '2026-13-02' },
    { first_day: '2026-12-27', last_day: '2026-12-24' }]) {
    assert.equal(isUpcoming(batches(row(o))[0], '2026-12-01'), false);
  }
});
test('upcomingFor sorts soonest first and keeps only that program', () => {
  const b = batches(
    row({ batch: 'late', first_day: '2027-01-10', last_day: '2027-01-12' }),
    row({ batch: 'soon' }),
    row({ batch: 'other', program: 'sahaj' }),
  );
  assert.deepEqual(upcomingFor(b, 'hp', '2026-12-01').map((x) => x.batch), ['soon', 'late']);
  assert.equal(nextFor(b, 'hp', '2026-12-01').batch, 'soon');
  assert.equal(nextFor(b, 'youth', '2026-12-01'), null);
});
test('same name in two programs resolves per program', () => {
  const b = batches(row({ venue: 'HP venue' }), row({ program: 'sahaj', venue: 'Sahaj venue' }));
  assert.equal(resolveProgramBatch(b, 'hp', 'dec-rohini', '2026-12-25').batch.venue, 'HP venue');
  assert.equal(resolveProgramBatch(b, 'sahaj', 'dec-rohini', '2026-12-25').batch.venue, 'Sahaj venue');
});
test('resolveProgramBatch: past last day -> ended; unknown name -> unknown', () => {
  const b = batches(row());
  assert.equal(resolveProgramBatch(b, 'hp', 'dec-rohini', '2026-12-28').status, 'ended');
  assert.equal(resolveProgramBatch(b, 'hp', 'nope', '2026-12-25').status, 'unknown');
});
test('slots: incomplete slot dropped', () => {
  const [b] = batches(row({ slot2_label: 'Evening', slot2_time: '6 PM', slot2_link: '' }));
  assert.equal(b.slots.length, 1);
  assert.deepEqual(b.slots[0], { label: 'Morning', time: '6 AM', link: 'L1' });
});
test('a "youth" row is read as the youth program', () => {
  const b = batches(row({ program: 'youth', batch: 'y1' }));
  assert.equal(nextFor(b, 'youth', '2026-12-01').batch, 'y1');
  assert.equal(PROGRAMS[b[0].program].path, '/aol/youth/');
});
test('program value " HP " counts as hp', () => {
  assert.equal(batches(row({ program: ' HP ' }))[0].program, 'hp');
});
test('toSettings reads for_line and interest_form per program', () => {
  const s = toSettings([['program', 'for_line', 'interest_form'], ['hp', 'F1', 'I1'], ['sahaj', 'F2', '']]);
  assert.deepEqual(s, { hp: { forLine: 'F1', interestForm: 'I1' }, sahaj: { forLine: 'F2', interestForm: '' } });
});

test('columns in another order give the same batches', () => {
  const shuffled = [...HEADER].reverse();
  const reorder = (r) => shuffled.map((h) => r[HEADER.indexOf(h)]);
  const a = row({ slot2_label: 'Evening', slot2_time: '6 PM', slot2_link: 'L2', phone_2: '222' });
  const b = row({ batch: 'jan', first_day: '2027-01-15', last_day: '2027-01-17' });
  assert.deepEqual(toProgramBatches([shuffled, reorder(a), reorder(b)]), batches(a, b));
});
test('an extra column is ignored', () => {
  const a = row();
  const withExtra = [['notes', ...HEADER.slice(0, 5), 'extra', ...HEADER.slice(5)],
    ['hello', ...a.slice(0, 5), 'x', ...a.slice(5)]];
  assert.deepEqual(toProgramBatches(withExtra), batches(a));
});
test('a missing required header means no batches', () => {
  const without = (h) => [HEADER.filter((x) => x !== h), row().filter((_, i) => HEADER[i] !== h)];
  assert.deepEqual(toProgramBatches(without('last_day')), []);
  assert.deepEqual(toProgramBatches(without('phone_2')), []);
  assert.deepEqual(toProgramBatches([]), []);
});
test('toSettings reads by header; missing header means no settings', () => {
  const s = toSettings([['interest_form', 'program', 'extra', 'for_line'], ['I1', ' HP ', 'x', 'F1']]);
  assert.deepEqual(s, { hp: { forLine: 'F1', interestForm: 'I1' } });
  assert.deepEqual(toSettings([['program', 'for_line'], ['hp', 'F1']]), {});
});
test("rowToBatch maps a script row object to the CSV path's batch", () => {
  const values = {
    program: 'hp', batch: 'dec-rohini', ended: '', first_day: '2026-12-24', last_day: '2026-12-27',
    created_at: '2026-12-01T10:00:00Z', teachers: 'A', venue: 'V', maps_link: 'M',
    slot1_label: 'Morning', slot1_time: '6 AM', slot1_link: 'L1', slot2_label: 'Evening', slot2_time: '6 PM', slot2_link: 'L2',
    phone_1: '111', phone_2: '222',
  };
  assert.deepEqual(rowToBatch(values), batches(row(values))[0]);
});
test('batchParam trims and lowercases ?batch=, as /aol/ip does; absent stays null', () => {
  assert.equal(batchParam(new URLSearchParams('batch=%20Dec-Rohini%20')), 'dec-rohini');
  assert.equal(batchParam(new URLSearchParams('batch=Dec%20Rohini')), 'dec-rohini');
  assert.equal(batchParam(new URLSearchParams('data=sample')), null);
});
