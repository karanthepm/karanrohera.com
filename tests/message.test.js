import test from 'node:test';
import assert from 'node:assert/strict';
import { FALLBACK_PHONES } from '../site/aol/shared/js/config.js';
import { buildMessage, whatsappUrl } from '../site/aol/shared/js/message.js';

const HP_BATCH = {
  program: 'hp', batch: 'dec-rohini', firstDay: '2026-12-24', lastDay: '2026-12-27',
  teachers: 'Karan Rohera , Jaya Rajani',
  venue: 'D 10, Parvana Vihar Sector 9 Rohini Delhi', mapsLink: 'tiny.cc/aolsec9',
  slots: [{ label: '', time: '6-9 PM', link: 'aolt.in/1054337' }],
  phones: ['9716030423', '9818734540'],
};

const hpText = (heading, slotLines, contact) => [
  `${heading} `,
  '',
  '📅24th to 27th December 2026',
  '',
  'Day: Thursday to Sunday',
  '',
  ...slotLines,
  '',
  '📍D 10, Parvana Vihar Sector 9 Rohini Delhi',
  'tiny.cc/aolsec9',
  '',
  'Workshop Takeaways:',
  '1. Relax deeper with Meditation, Yoga and Breathwork.',
  '2. Boost energy levels.',
  '3. Improve quality of sleep.',
  '4. Weekly reconnect.',
  '5. Reduction in stress and anxiety levels.',
  '',
  `Contact:  ${contact}`,
].join('\n');

test("hp message matches Karan's text for the 24–27 Dec sample", () => {
  assert.equal(
    buildMessage('hp', HP_BATCH),
    hpText('Art of Living Presents Offline Happiness Program', ['🕐 6-9 PM |Register at: aolt.in/1054337'], '9716030423, 9818734540'),
  );
});

const SAHAJ_BATCH = {
  program: 'sahaj', batch: 'may-rohini', firstDay: '2027-05-12', lastDay: '2027-05-14',
  teachers: 'Karan Rohera , Jaya Rajani',
  venue: 'D 10, Parvana Vihar Sector 9 Rohini Delhi', mapsLink: '',
  slots: [{ label: '', time: '4 - 6 PM', link: 'aolt.in/1025415' }],
  phones: ['9716030423', '9818734540'],
};

const sahajText = (timeLines, linkLines, contact) => [
  'The Art of Living 🧘🏻‍♀🧘🏻‍♂SAHAJ SAMADHI PROGRAM!',
  'With Karan Rohera , Jaya Rajani🌸',
  '',
  'Sahaj means effortless, and Samadhi means deepest states of meditation, equanimity, peace and relaxation. ',
  '',
  'Benefits of Meditation:',
  '•  Calms the mind',
  '•  Overcome stress ',
  '•  Connects within',
  '•  Boosts immunity ',
  '•  Reduces anxiety',
  '•  Increases energy',
  '',
  'Date: 12th to 14th May 2027 (Wednesday to Friday)',
  '',
  ...timeLines,
  '',
  'Venue: D 10, Parvana Vihar Sector 9 Rohini Delhi ',
  '',
  'Registration link: ',
  ...linkLines,
  '',
  `Happy to help: ${contact}`,
].join('\n');

test('sahaj message matches Karan\'s text for a 12–14 May sample, including "Boosts immunity"', () => {
  const text = buildMessage('sahaj', SAHAJ_BATCH);
  assert.equal(text, sahajText(['Time: 4 - 6 PM'], ['aolt.in/1025415'], '9716030423 , 9818734540'));
  assert.ok(text.includes('Boosts immunity'));
});

test('two slots give two time lines', () => {
  const two = [
    { label: 'Morning', time: '6-9 AM', link: 'aolt.in/1' },
    { label: 'Evening', time: '6-9 PM', link: 'aolt.in/2' },
  ];
  const hp = buildMessage('hp', { ...HP_BATCH, slots: two });
  assert.ok(hp.includes('🕐 6-9 AM |Register at: aolt.in/1\n🕐 6-9 PM |Register at: aolt.in/2\n'));
  const sahaj = buildMessage('sahaj', { ...SAHAJ_BATCH, slots: two });
  assert.equal(sahaj, sahajText(
    ['Time: Morning 6-9 AM', 'Time: Evening 6-9 PM'],
    ['Morning: aolt.in/1', 'Evening: aolt.in/2'],
    '9716030423 , 9818734540',
  ));
});

test('youth uses the hp text with the YES!+ / HPY heading', () => {
  assert.equal(
    buildMessage('youth', { ...HP_BATCH, program: 'youth' }),
    hpText('Art of Living Presents Offline YES!+ / HPY (Happiness Program for Youth)', ['🕐 6-9 PM |Register at: aolt.in/1054337'], '9716030423, 9818734540'),
  );
});

test('blank phone_2 leaves no trailing comma', () => {
  const one = { phones: ['9716030423'] };
  assert.ok(buildMessage('hp', { ...HP_BATCH, ...one }).endsWith('Contact:  9716030423'));
  assert.ok(buildMessage('sahaj', { ...SAHAJ_BATCH, ...one }).endsWith('Happy to help: 9716030423'));
});

test('no maps link falls back to a Google Maps search link', () => {
  const text = buildMessage('hp', { ...HP_BATCH, mapsLink: '' });
  assert.ok(text.includes('\nhttps://www.google.com/maps/search/?api=1&query=D%2010%2C%20Parvana'));
});

test('whatsappUrl encodes the text', () => {
  assert.equal(whatsappUrl('a b\nc'), 'https://wa.me/?text=a%20b%0Ac');
});

test('a batch with no phones uses the fallback numbers', () => {
  const [p1, p2] = FALLBACK_PHONES;
  assert.ok(buildMessage('hp', { ...HP_BATCH, phones: [] }).endsWith(`Contact:  ${p1}, ${p2}`));
  assert.ok(buildMessage('sahaj', { ...SAHAJ_BATCH, phones: [] }).endsWith(`Happy to help: ${p1} , ${p2}`));
});
