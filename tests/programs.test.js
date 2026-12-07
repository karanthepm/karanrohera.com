import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toProgramBatches, toSettings, isUpcoming, upcomingFor, nextFor, resolveProgramBatch,
} from '../shared/js/programs.js';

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
    row({ batch: 'other', program: 'ssp' }),
  );
  assert.deepEqual(upcomingFor(b, 'hp', '2026-12-01').map((x) => x.batch), ['soon', 'late']);
  assert.equal(nextFor(b, 'hp', '2026-12-01').batch, 'soon');
  assert.equal(nextFor(b, 'yesplus', '2026-12-01'), null);
});
test('same name in two programs resolves per program', () => {
  const b = batches(row({ venue: 'HP venue' }), row({ program: 'ssp', venue: 'SSP venue' }));
  assert.equal(resolveProgramBatch(b, 'hp', 'dec-rohini', '2026-12-25').batch.venue, 'HP venue');
  assert.equal(resolveProgramBatch(b, 'ssp', 'dec-rohini', '2026-12-25').batch.venue, 'SSP venue');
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
test('program value " HP " counts as hp', () => {
  assert.equal(batches(row({ program: ' HP ' }))[0].program, 'hp');
});
test('toSettings reads for_line and interest_form per program', () => {
  const s = toSettings([['program', 'for_line', 'interest_form'], ['hp', 'F1', 'I1'], ['ssp', 'F2', '']]);
  assert.deepEqual(s, { hp: { forLine: 'F1', interestForm: 'I1' }, ssp: { forLine: 'F2', interestForm: '' } });
});
