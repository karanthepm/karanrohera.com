import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BATCH_FIELDS, REQUIRED_FIELDS, batchErrors, draftFrom, changedValues, callScript, splitBatches,
  modeFor, programsBody, settingsBody, messageForRow, editRequest, renameWarning,
} from '../site/aol/shared/js/update.js';
import { createMockScript } from '../site/aol/shared/js/update-mock.js';
import { toProgramBatches } from '../site/aol/shared/js/programs.js';
import { buildMessage } from '../site/aol/shared/js/message.js';

const TODAY = '2026-12-08';

const VALID = {
  first_day: '2026-12-24', last_day: '2026-12-27', teachers: 'A Teacher', venue: 'Rohini',
  maps_link: '', slot1_label: '', slot1_time: '6 – 9 PM', slot1_link: 'https://example.com/r',
  slot2_label: '', slot2_time: '', slot2_link: '', phone_1: '9716030423', phone_2: '',
};

const row = (program, batch, extra = {}) => ({
  program, batch, ended: '', first_day: '2026-12-24', last_day: '2026-12-27', created_at: '2026-12-01T10:00:00Z', ...extra,
});

const check = (over = {}, options = {}) => batchErrors({ ...VALID, ...over }, {
  isNew: true, name: 'dec-rohini', program: 'hp', batches: [], today: TODAY, ...options,
});

test('field order and required fields', () => {
  assert.deepEqual(BATCH_FIELDS, [
    'first_day', 'last_day', 'teachers', 'venue', 'maps_link', 'slot1_label', 'slot1_time', 'slot1_link',
    'slot2_label', 'slot2_time', 'slot2_link', 'phone_1', 'phone_2',
  ]);
  assert.deepEqual(REQUIRED_FIELDS, ['first_day', 'last_day', 'teachers', 'venue', 'slot1_time', 'slot1_link', 'phone_1']);
});

test('a valid new batch has no errors', () => {
  assert.deepEqual(check(), []);
});

test('new batch needs a name', () => {
  assert.deepEqual(check({}, { name: '  ' }), ['Please type a link name.']);
});

test('name rules as ip (small letters, numbers, dashes)', () => {
  const rule = 'Use only small letters, numbers and dashes (no dash at the start or end), up to 40 characters.';
  assert.deepEqual(check({}, { name: 'dec_rohini' }), [rule]);
  assert.deepEqual(check({}, { name: '-dec' }), [rule]);
  assert.deepEqual(check({}, { name: 'dec-' }), [rule]);
  assert.deepEqual(check({}, { name: 'a'.repeat(41) }), [rule]);
  assert.deepEqual(check({}, { name: 'a'.repeat(40) }), []);
  assert.deepEqual(check({}, { name: 'update' }), ['"update" is used by the website itself. Please pick another name.']);
});

test('the name is checked as the link shows it: trimmed, small letters, spaces to dashes (as the ip wizard)', () => {
  assert.deepEqual(check({}, { name: 'Dec Rohini' }), []);
  assert.deepEqual(check({}, { name: '  DEC  ' }), []);
  assert.deepEqual(check({}, { name: 'Update' }), ['"update" is used by the website itself. Please pick another name.']);
  assert.deepEqual(check({}, { name: 'Dec Rohini', batches: [row('hp', 'dec-rohini')] }),
    ['"dec-rohini" is already used by a running batch.']);
});

test('"share", "update" and "shared" are refused as link names', () => {
  for (const name of ['share', 'update', 'shared']) {
    assert.deepEqual(check({}, { name }), [`"${name}" is used by the website itself. Please pick another name.`]);
  }
});

test('same running name in the same program refused, in another program allowed', () => {
  const batches = [row('hp', 'dec-rohini')];
  assert.deepEqual(check({}, { batches }), ['"dec-rohini" is already used by a running batch.']);
  assert.deepEqual(check({}, { batches, program: 'sahaj' }), []);
  const ended = [row('hp', 'dec-rohini', { ended: '2026-12-02' }), row('hp', 'dec-rohini', { last_day: '2026-12-01' })];
  assert.deepEqual(check({}, { batches: ended }), []);
});

test('last day before first day refused', () => {
  assert.deepEqual(check({ first_day: '2026-12-27', last_day: '2026-12-24' }),
    ['The last day is before the first day. Please check the dates.']);
});

test('missing dates refused', () => {
  assert.deepEqual(check({ first_day: '' }), ['Please choose the first day of the program.']);
  assert.deepEqual(check({ last_day: '' }), ['Please choose the last day of the program.']);
});

test('last day in the past refused for a new batch', () => {
  const past = { first_day: '2026-12-01', last_day: '2026-12-05' };
  assert.deepEqual(check(past), ["This last day has already passed. Pick the program's real last day."]);
  assert.deepEqual(check({ last_day: TODAY, first_day: TODAY }), []);
});

test('editing a running batch with unchanged dates is not refused for dates', () => {
  const loaded = { ...VALID, first_day: '2026-12-01', last_day: '2026-12-08' };
  const options = { isNew: false, loaded, today: '2026-12-08' };
  assert.deepEqual(check({ ...loaded }, options), []);
  assert.deepEqual(check({ ...loaded, last_day: '2026-12-05' }, options),
    ["This last day has already passed. Pick the program's real last day."]);
});

test('required fields are named when blank', () => {
  const errors = check({ teachers: '', venue: ' ', slot1_time: '', slot1_link: '', phone_1: '' });
  assert.deepEqual(errors, [
    'Please fill in Teachers.', 'Please fill in Venue.', 'Please fill in Slot 1 time.',
    'Please fill in Slot 1 Register link.', 'Please fill in Phone 1.',
  ]);
});

test('slot 2 needs both time and link or neither', () => {
  const need = 'Slot 2 needs both a time and a Register link, or neither.';
  assert.deepEqual(check({ slot2_time: '6 PM' }), [need]);
  assert.deepEqual(check({ slot2_link: 'https://example.com/b' }), [need]);
  assert.deepEqual(check({ slot2_time: '6 PM', slot2_link: 'https://example.com/b' }), []);
});

test('link fields must look like links (http/https, or aolt.in/…, tiny.cc/…)', () => {
  for (const good of ['https://example.com/x', 'http://example.com', 'aolt.in/1054337', 'tiny.cc/aolsec9']) {
    assert.deepEqual(check({ slot1_link: good }), [], good);
  }
  for (const bad of ['example.com/x', 'javascript:alert(1)', 'https://', 'ftp://x.com/a', 'https://a b.com']) {
    assert.deepEqual(check({ slot1_link: bad }), ['Slot 1 Register link must be a web link (https://…) or a short link such as aolt.in/… or tiny.cc/….'], bad);
  }
  assert.deepEqual(check({ maps_link: 'nonsense' }),
    ['Google Maps link must be a web link (https://…) or a short link such as aolt.in/… or tiny.cc/….']);
  assert.deepEqual(check({ maps_link: 'tiny.cc/aolsec9' }), []);
});

test('draftFrom copies venue, slots, phones but not dates or name', () => {
  const batch = { ...VALID, program: 'hp', batch: 'dec-rohini', ended: '', created_at: 'x', slot2_time: '6 PM', slot2_link: 'aolt.in/2', phone_2: '98' };
  const draft = draftFrom(batch);
  assert.equal(draft.venue, 'Rohini');
  assert.equal(draft.teachers, 'A Teacher');
  assert.equal(draft.slot1_time, '6 – 9 PM');
  assert.equal(draft.slot2_link, 'aolt.in/2');
  assert.equal(draft.phone_1, '9716030423');
  assert.equal(draft.phone_2, '98');
  assert.equal(draft.first_day, '');
  assert.equal(draft.last_day, '');
  assert.deepEqual(Object.keys(draft), BATCH_FIELDS);
  assert.deepEqual(draftFrom(null), Object.fromEntries(BATCH_FIELDS.map((k) => [k, ''])));
});

test('changedValues returns only fields that differ', () => {
  assert.deepEqual(changedValues(VALID, { ...VALID }), {});
  assert.deepEqual(changedValues(VALID, { ...VALID, venue: 'New place', phone_2: '98' }), { venue: 'New place', phone_2: '98' });
  assert.deepEqual(changedValues(VALID, { ...VALID, venue: ' Rohini ' }), {});
});

test('splitBatches: this program only, running first by first day, ended newest first', () => {
  const rows = [
    row('hp', 'late', { first_day: '2027-01-15', last_day: '2027-01-17' }),
    row('hp', 'soon'),
    row('hp', 'old-a', { last_day: '2026-11-15', created_at: '2026-11-01T00:00:00Z' }),
    row('hp', 'old-b', { ended: '2026-12-02', created_at: '2026-11-20T00:00:00Z' }),
    row('sahaj', 'other'),
  ];
  const { running, ended } = splitBatches(rows, 'hp', TODAY);
  assert.deepEqual(running.map((r) => r.batch), ['soon', 'late']);
  assert.deepEqual(ended.map((r) => r.batch), ['old-b', 'old-a']);
});

test('callScript sends tab and program in the body (bodies built by programsBody / settingsBody)', async () => {
  let seen;
  const fetchFn = async (url, init) => {
    seen = { url, init };
    return { text: async () => JSON.stringify({ ok: true, rows: [] }) };
  };
  const body = programsBody('p', 'end', { program: 'hp', batch: 'dec-rohini' });
  assert.equal(body.tab, 'programs');
  assert.equal(body.program, 'hp');
  const reply = await callScript('https://script.example/exec', body, fetchFn);
  assert.equal(reply.ok, true);
  assert.equal(seen.url, 'https://script.example/exec');
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.init.headers['Content-Type'], 'text/plain;charset=utf-8');
  assert.deepEqual(JSON.parse(seen.init.body), body);
});

test('callScript turns failures into plain messages', async () => {
  const down = await callScript('u', {}, async () => { throw new Error('x'); });
  assert.deepEqual(down, { ok: false, error: 'Could not reach Google. Check your internet and try again.' });
  const junk = await callScript('u', {}, async () => ({ text: async () => '<html>' }));
  assert.equal(junk.error, 'Google sent an unexpected reply. Try again in a minute.');
  const no = await callScript('u', {}, async () => ({ text: async () => JSON.stringify({ ok: false, error: 'Wrong passcode.' }) }));
  assert.deepEqual(no, { ok: false, error: 'Wrong passcode.' });
});

test('request bodies carry passcode, tab and action', () => {
  assert.deepEqual(programsBody('p', 'list'), { passcode: 'p', tab: 'programs', action: 'list' });
  assert.deepEqual(settingsBody('p', 'update', { program: 'youth', values: { for_line: 'x' } }),
    { passcode: 'p', tab: 'settings', action: 'update', program: 'youth', values: { for_line: 'x' } });
});

test('modeFor: sample data never reaches the real script', () => {
  const mode = (q) => modeFor(new URLSearchParams(q));
  assert.equal(mode(''), 'real');
  assert.equal(mode('data=sample&mock=1'), 'mock');
  assert.equal(mode('data=sample'), 'blocked');
  assert.equal(mode('data=sample&mock=0'), 'blocked');
  assert.equal(mode('data=other&mock=1'), 'blocked');
  assert.equal(mode('mock=1'), 'real');
});

test('running matches the script: not ended and last day not past, first day not checked', () => {
  const broken = row('hp', 'broken', { first_day: 'oops' });
  const { running } = splitBatches([broken], 'hp', TODAY);
  assert.deepEqual(running.map((r) => r.batch), ['broken']);
  assert.deepEqual(check({}, { batches: [broken], name: 'broken' }), ['"broken" is already used by a running batch.']);
  const finished = row('hp', 'done', { last_day: '2026-12-07' });
  assert.deepEqual(splitBatches([finished], 'hp', TODAY).ended.map((r) => r.batch), ['done']);
});

// A row as the save script's "list" returns it: one object per Programs row, keyed by header.
const SCRIPT_ROW = {
  program: 'hp', batch: 'dec-rohini', ended: '', first_day: '2026-12-24', last_day: '2026-12-27',
  created_at: '2026-12-01T10:00:00.000Z', teachers: 'Karan Rohera , Jaya Rajani',
  venue: 'D 10, Parvana Vihar Sector 9 Rohini Delhi', maps_link: 'tiny.cc/aolsec9',
  slot1_label: 'Morning', slot1_time: '6-9 AM', slot1_link: 'aolt.in/1', slot2_label: 'Evening', slot2_time: '6-9 PM',
  slot2_link: 'aolt.in/2', phone_1: '9716030423', phone_2: '9818734540',
};
const csvMessage = (key, rowObject) => {
  const headers = Object.keys(rowObject);
  return buildMessage(key, toProgramBatches([headers, headers.map((h) => rowObject[h])])[0]);
};

test("update page's message from a script row equals the CSV path's message", () => {
  for (const key of ['hp', 'sahaj', 'youth']) {
    const scriptRow = { ...SCRIPT_ROW, program: key };
    const text = messageForRow(key, scriptRow);
    assert.equal(text, csvMessage(key, scriptRow));
    assert.ok(text.includes('6-9 PM'));
  }
  const oneSlotNoPhone2 = { ...SCRIPT_ROW, slot2_label: '', slot2_time: '', slot2_link: '', phone_2: '', maps_link: '' };
  assert.equal(messageForRow('sahaj', oneSlotNoPhone2), csvMessage('sahaj', oneSlotNoPhone2));
});

test('no message for a row whose dates are broken', () => {
  assert.equal(messageForRow('hp', { ...SCRIPT_ROW, first_day: '' }), null);
  assert.equal(messageForRow('hp', { ...SCRIPT_ROW, first_day: '2026-12-28' }), null);
});

// ---- Rename a running batch (edit form) ----

const LOADED = { ...VALID, program: 'sahaj', batch: 'test-rename', ended: '', created_at: '2026-12-01T10:00:00Z' };

test('editRequest: name only sends values {} and newName', () => {
  assert.deepEqual(editRequest('sahaj', LOADED, 'new-name', { ...VALID }),
    { action: 'update', program: 'sahaj', batch: 'test-rename', values: {}, newName: 'new-name' });
});

test('editRequest: fields only sends no newName', () => {
  assert.deepEqual(editRequest('sahaj', LOADED, 'test-rename', { ...VALID, venue: 'New place' }),
    { action: 'update', program: 'sahaj', batch: 'test-rename', values: { venue: 'New place' } });
});

test('editRequest: name and fields go in one body', () => {
  assert.deepEqual(editRequest('sahaj', LOADED, 'new-name', { ...VALID, venue: 'New place' }),
    { action: 'update', program: 'sahaj', batch: 'test-rename', values: { venue: 'New place' }, newName: 'new-name' });
});

test('editRequest: nothing changed gives null', () => {
  assert.equal(editRequest('sahaj', LOADED, 'test-rename', { ...VALID }), null);
});

test('editRequest: a name that normalises to the old one is not a rename', () => {
  assert.equal(editRequest('sahaj', LOADED, '  Test-Rename ', { ...VALID }), null);
  const body = editRequest('sahaj', LOADED, 'TEST-RENAME', { ...VALID, venue: 'New place' });
  assert.equal('newName' in body, false);
});

test('editRequest: the new name is sent normalised, as the preview shows it', () => {
  assert.equal(editRequest('sahaj', LOADED, ' New Name ', { ...VALID }).newName, 'new-name');
});

test('renameWarning is the exact sentence with the old link', () => {
  assert.equal(renameWarning('sahaj', 'test-rename'),
    "The old link karanrohera.com/aol/sahaj/test-rename will stop working. Anyone you've already sent it to will see 'couldn't find'. Rename anyway?");
});

test('batchErrors in edit mode: a new name used by another running batch of the program is refused, the unchanged name is fine', () => {
  const batches = [row('sahaj', 'test-rename'), row('sahaj', 'taken'), row('hp', 'other-program'),
    row('sahaj', 'gone', { ended: '2026-12-02' })];
  const options = { isNew: false, program: 'sahaj', batches, loaded: LOADED };
  assert.deepEqual(check({}, { ...options, name: 'taken' }), ['"taken" is already used by a running batch.']);
  assert.deepEqual(check({}, { ...options, name: 'Taken ' }), ['"taken" is already used by a running batch.']);
  assert.deepEqual(check({}, { ...options, name: 'test-rename' }), []);
  assert.deepEqual(check({}, { ...options, name: ' Test-Rename' }), []);
  assert.deepEqual(check({}, { ...options, name: 'other-program' }), []);
  assert.deepEqual(check({}, { ...options, name: 'gone' }), []);
  assert.deepEqual(check({}, { ...options, name: 'aol' }), ['"aol" is used by the website itself. Please pick another name.']);
  assert.deepEqual(check({}, { ...options, name: '' }), ['Please type a link name.']);
});

test("mock script's update renames a running batch, and refuses a taken name writing nothing", async () => {
  const rows = [row('sahaj', 'test-rename', { venue: 'Old' }), row('sahaj', 'taken'), row('hp', 'hp-name')];
  const send = createMockScript(rows, [], TODAY);
  const list = async () => (await send(programsBody('p', 'list'))).rows.filter((r) => r.program === 'sahaj');

  const refused = await send(programsBody('p', 'update', {
    program: 'sahaj', batch: 'test-rename', newName: 'taken', values: { venue: 'New' },
  }));
  assert.deepEqual(refused, { ok: false, error: '"taken" is already used by a running batch.' });
  const reserved = await send(programsBody('p', 'update', { program: 'sahaj', batch: 'test-rename', newName: 'aol', values: {} }));
  assert.equal(reserved.ok, false);
  assert.deepEqual((await list()).map((r) => [r.batch, r.venue]), [['test-rename', 'Old'], ['taken', undefined]]);

  const renamed = await send(programsBody('p', 'update', {
    program: 'sahaj', batch: 'test-rename', newName: 'hp-name', values: { venue: 'New' },
  }));
  assert.deepEqual(renamed, { ok: true, changed: true, batch: 'hp-name' });
  assert.deepEqual((await list()).map((r) => [r.batch, r.venue]), [['hp-name', 'New'], ['taken', undefined]]);

  const sameName = await send(programsBody('p', 'update', { program: 'sahaj', batch: 'hp-name', newName: 'hp-name', values: {} }));
  assert.deepEqual(sameName, { ok: true, changed: true, batch: 'hp-name' });
});

// ---- A rename must be confirmed by the script's reply (Version 4 ignores newName) ----
import { renameConfirmed, RENAME_NOT_APPLIED, withRenamedRow } from '../site/aol/shared/js/update.js';

test('renameConfirmed: only a reply naming the new batch confirms a rename', () => {
  const body = editRequest('sahaj', LOADED, 'new-name', { ...VALID });
  assert.equal(renameConfirmed(body, { ok: true, changed: true, batch: 'new-name' }), true);
  assert.equal(renameConfirmed(body, { ok: true, changed: true }), false, 'Version 4: ok without batch');
  assert.equal(renameConfirmed(body, { ok: true, changed: true, batch: 'test-rename' }), false, 'ok with another batch');
  const plain = editRequest('sahaj', LOADED, 'test-rename', { ...VALID, venue: 'New place' });
  assert.equal(renameConfirmed(plain, { ok: true, changed: true }), true, 'no newName: nothing to confirm');
});

test('RENAME_NOT_APPLIED is the exact sentence', () => {
  assert.equal(RENAME_NOT_APPLIED,
    'The link name was not changed — the save script is out of date. Your other changes may have been saved; reload to check.');
});

test('withRenamedRow renames only the loaded row, leaving an ended batch of the same name alone', () => {
  const loaded = row('sahaj', 'test-rename');
  const endedTwin = row('sahaj', 'test-rename', { ended: '2026-12-02' });
  const other = row('hp', 'test-rename');
  const rows = [endedTwin, loaded, other];
  const after = withRenamedRow(rows, loaded, 'new-name');
  assert.deepEqual(after.map((r) => r.batch), ['test-rename', 'new-name', 'test-rename']);
  assert.equal(after[0], endedTwin);
  assert.equal(loaded.batch, 'test-rename', 'the original row is not changed');
});
