import test from 'node:test';
import assert from 'node:assert/strict';
import { INTEREST_FORM_URL, INTEREST_ENTRY, INTEREST_CHOICES, PROGRAM_ORDER } from '../site/aol/shared/js/config.js';
import { interestUrl } from '../site/aol/shared/js/interest.js';

test('the form question and its four choices', () => {
  assert.equal(INTEREST_ENTRY, 'entry.1369917823');
  assert.deepEqual(INTEREST_CHOICES, {
    ip: 'Intuition Process', hp: 'Happiness Program', sahaj: 'Sahaj Samadhi Meditation', youth: 'Youth',
  });
});

test('interestUrl pre-fills the program on the one shared form', () => {
  assert.ok(interestUrl('youth').endsWith('=Youth'));
  assert.ok(interestUrl('hp').endsWith('=Happiness%20Program'));
  assert.ok(interestUrl('ip').endsWith('=Intuition%20Process'));
  assert.equal(interestUrl('sahaj'),
    `${INTEREST_FORM_URL}?usp=pp_url&entry.1369917823=Sahaj%20Samadhi%20Meditation`);
});

test('interestUrl uses a Settings override as-is; a blank override is ignored', () => {
  assert.equal(interestUrl('hp', 'https://forms.gle/x'), 'https://forms.gle/x');
  assert.equal(interestUrl('hp', '   '), interestUrl('hp'));
  assert.equal(interestUrl('hp', ''), interestUrl('hp'));
});

test("INTEREST_CHOICES covers 'ip' and every program on the page", () => {
  for (const key of ['ip', ...PROGRAM_ORDER]) {
    assert.equal(typeof INTEREST_CHOICES[key], 'string', `${key} has a form choice`);
    assert.notEqual(INTEREST_CHOICES[key].trim(), '', `${key} choice is not blank`);
  }
});
