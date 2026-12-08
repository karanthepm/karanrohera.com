import test from 'node:test';
import assert from 'node:assert/strict';
import { todayInIndia, datesText, daysText } from '../site/aol/shared/js/dates.js';

test('datesText same month', () => {
  assert.equal(datesText('2026-12-24', '2026-12-27'), '24th to 27th December 2026');
});
test('datesText across months', () => {
  assert.equal(datesText('2026-11-28', '2026-12-01'), '28th November to 1st December 2026');
});
test('datesText across years', () => {
  assert.equal(datesText('2026-12-30', '2027-01-02'), '30th December 2026 to 2nd January 2027');
});
test('datesText one day', () => {
  assert.equal(datesText('2027-02-06', '2027-02-06'), '6th February 2027');
});
test('ordinals', () => {
  const expected = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 11: '11th', 12: '12th', 13: '13th', 21: '21st', 22: '22nd', 23: '23rd' };
  for (const [day, text] of Object.entries(expected)) {
    const iso = `2026-03-${String(day).padStart(2, '0')}`;
    assert.equal(datesText(iso, iso), `${text} March 2026`);
  }
});
test('daysText', () => {
  assert.equal(daysText('2026-12-24', '2026-12-27'), 'Thursday to Sunday');
  assert.equal(daysText('2027-02-06', '2027-02-06'), 'Saturday');
});
test('todayInIndia near midnight', () => {
  assert.equal(todayInIndia(new Date('2026-12-27T18:29:00Z')), '2026-12-27');
  assert.equal(todayInIndia(new Date('2026-12-27T18:31:00Z')), '2026-12-28');
});
