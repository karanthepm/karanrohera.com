import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv, toConfig } from '../../site/aol/ip/js/sheet.js';
import { FIELDS } from '../../site/aol/ip/js/settings.js';
import { BATCH_COLUMNS } from '../../site/aol/ip/js/settings.js';
import { toBatches } from '../../site/aol/ip/js/batches.js';
import {
  WIZARD_STEPS, warningsFor, cleanValues, callScript, changedValues, applyRecentSave,
  rowsToBatches, draftFrom, sourceChoices, canLeaveLookStep, suggestLastDay, saveBlocker, stepsFor, wizardMode,
} from '../../site/aol/ip/js/wizard.js';

const sampleText = readFileSync(new URL('../../site/aol/ip/sample/sample-data.csv', import.meta.url), 'utf8');

function valuesWith(overrides = {}) {
  const config = toConfig(parseCsv(sampleText));
  const values = Object.fromEntries(FIELDS.map((f) => [f.key, config[f.key]]));
  return { ...values, ...overrides };
}

test('every FIELDS key appears in exactly one wizard step', () => {
  const keys = WIZARD_STEPS.flatMap((s) => s.keys);
  assert.deepEqual([...keys].sort(), FIELDS.map((f) => f.key).sort());
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(WIZARD_STEPS.map((s) => s.title), ['Batch details', 'Timings', 'Registration links', 'Contacts']);
});

test('warningsFor is empty for complete sample data', () => {
  assert.deepEqual(warningsFor(valuesWith()), []);
});

test('warningsFor lists blank required fields but not blank phone_2', () => {
  const warnings = warningsFor(valuesWith({ link_teens_repeat: '', dates: '', phone_2: '' }));
  assert.equal(warnings.length, 2);
  assert.ok(warnings.some((w) => w.startsWith('IP Teens repeater link is empty')));
  assert.ok(warnings.some((w) => w.startsWith('Dates is empty')));
});

test('warningsFor flags "coming soon" in a link field', () => {
  const warnings = warningsFor(valuesWith({ link_juniors_new: 'coming soon' }));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /IP Juniors new student link is not a web link/);
});

test('cleanValues keeps only fields a batch has, trimmed', () => {
  const values = cleanValues({ area: '  North Delhi ', last_day: '2027-01-03 ', batch: 'w', show_on_main: 'TRUE', hacker: 'x', ended: '2026-01-01' });
  assert.deepEqual(values, { area: 'North Delhi', last_day: '2027-01-03', batch: 'w', show_on_main: 'TRUE' });
});

test('callScript sends text/plain JSON with action and returns the reply', async () => {
  let seen;
  const result = await callScript('https://save', { passcode: 'p', action: 'list' }, async (url, options) => {
    seen = { url, options };
    return { ok: true, text: async () => '{"ok":true,"rows":[]}' };
  });
  assert.deepEqual(result, { ok: true, rows: [] });
  assert.equal(seen.url, 'https://save');
  assert.equal(seen.options.method, 'POST');
  assert.equal(seen.options.headers['Content-Type'], 'text/plain;charset=utf-8');
  assert.deepEqual(JSON.parse(seen.options.body), { passcode: 'p', action: 'list' });
});

test('callScript returns friendly error when fetch rejects', async () => {
  const result = await callScript('https://save', {}, async () => { throw new Error('offline'); });
  assert.deepEqual(result, { ok: false, error: 'Could not reach Google. Check your internet and try again.' });
});

test('callScript passes through server error text', async () => {
  const result = await callScript('https://save', {}, async () => ({ ok: true, text: async () => '{"ok":false,"error":"Wrong passcode."}' }));
  assert.deepEqual(result, { ok: false, error: 'Wrong passcode.' });
});

test('callScript reports an unreadable reply', async () => {
  const result = await callScript('https://save', {}, async () => ({ ok: true, text: async () => '<html>' }));
  assert.equal(result.ok, false);
  assert.match(result.error, /unexpected reply/i);
});

test('changedValues keeps only fields that differ from what was loaded, trimmed', () => {
  const loaded = valuesWith({ last_day: '2027-01-03', show_on_main: 'TRUE' });
  const edited = { ...loaded, message_time: ' 9 AM onwards ', last_day: '2027-01-04', show_on_main: '' };
  assert.deepEqual(changedValues(loaded, edited), { message_time: '9 AM onwards', last_day: '2027-01-04', show_on_main: '' });
});

test('changedValues returns nothing when nothing changed', () => {
  assert.deepEqual(changedValues(valuesWith(), valuesWith()), {});
});

const legacyBatch = () => toBatches(parseCsv(sampleText))[0];

test('applyRecentSave overlays a save for the same batch from the last 10 minutes and keeps its name', () => {
  const now = 1_000_000;
  const merged = applyRecentSave(legacyBatch(), { at: now - 60_000, batch: 'winter-rohini', values: { message_time: 'NEW' } }, now);
  assert.equal(merged.message_time, 'NEW');
  assert.equal(merged.area, 'North Delhi');
  assert.equal(merged.batch, 'winter-rohini');
  assert.equal(merged.showOnMain, true);
});

test('applyRecentSave ignores a save for another batch', () => {
  const merged = applyRecentSave(legacyBatch(), { at: 10, batch: 'winter-rohini-2', values: { message_time: 'OTHER' } }, 20);
  assert.equal(merged.message_time, '10 AM onwards');
});

test('applyRecentSave ignores a save older than 10 minutes or missing', () => {
  const now = 1_000_000;
  assert.equal(applyRecentSave(legacyBatch(), { at: now - 11 * 60_000, batch: 'winter-rohini', values: { message_time: 'OLD' } }, now).message_time, '10 AM onwards');
  assert.equal(applyRecentSave(legacyBatch(), null, now).message_time, '10 AM onwards');
  assert.equal(applyRecentSave(null, null, now), null);
});

test('applyRecentSave recomputes season and missing after overlay', () => {
  const merged = applyRecentSave(legacyBatch(), { at: 10, batch: 'winter-rohini', values: { season_look: 'Summer', dates: '' } }, 20);
  assert.equal(merged.season, 'Summer');
  assert.ok(merged.missing.includes('dates'));
});

// ---- Version 1.1: batches in the wizard ----

const v11Rows = () => {
  const [headers, ...rows] = parseCsv(readFileSync(new URL('../../site/aol/ip/sample/sample-data-v1.1.csv', import.meta.url), 'utf8'));
  return rows.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]])));
};

test('rowsToBatches turns the script list into batches', () => {
  const batches = rowsToBatches(v11Rows());
  assert.deepEqual(batches.map((b) => b.batch), ['winter-rohini', 'winter-rohini-2', 'summer-old']);
  assert.equal(batches[1].season, 'Christmas');
  assert.equal(batches[0].showOnMain, true);
  assert.deepEqual(rowsToBatches([]), []);
});

test('draftFrom copies the source (running or ended) but blanks name/last day/flags/created_at/look', () => {
  for (const source of rowsToBatches(v11Rows())) {
    const draft = draftFrom(source);
    assert.equal(draft.batch, '');
    assert.equal(draft.last_day, '');
    assert.equal(draft.show_on_main, '');
    assert.equal(draft.season_look, '');
    assert.equal(draft.ended, undefined);
    assert.equal(draft.created_at, undefined);
    assert.equal(draft.season_title, source.season_title, 'season title is copied');
    assert.equal(draft.phone_1, source.phone_1);
    assert.equal(draft.link_medha_repeat, source.link_medha_repeat);
  }
});

test('draftFrom(null) is all blank', () => {
  const draft = draftFrom(null);
  assert.ok(Object.values(draft).every((v) => v === ''));
  assert.deepEqual(Object.keys(draft).sort(), [...FIELDS.map((f) => f.key), 'batch', 'last_day', 'show_on_main'].sort());
});

test('sourceChoices lists running and ended, newest first', () => {
  const names = sourceChoices(rowsToBatches(v11Rows())).map((b) => b.batch);
  assert.deepEqual(names, ['winter-rohini-2', 'summer-old', 'winter-rohini']);
});

test('canLeaveLookStep false for empty/unknown look, true for each of SEASONS', () => {
  assert.equal(canLeaveLookStep({ season_look: '' }), false);
  assert.equal(canLeaveLookStep({ season_look: 'Autumn' }), false);
  for (const season of ['Winter', 'Christmas', 'Spring', 'Summer']) assert.equal(canLeaveLookStep({ season_look: season }), true);
});

test('suggestLastDay reads the last date in the dates text', () => {
  const today = '2026-12-07';
  assert.equal(suggestLastDay('31st Dec 2026 to 3rd Jan 2027', today), '2027-01-03');
  assert.equal(suggestLastDay('18th to 21st June 2026', today), '2026-06-21');
  assert.equal(suggestLastDay('Dec 31 – Jan 3', today), '2027-01-03');
  assert.equal(suggestLastDay('31st Dec 2026 to 3rd Jan', today), '2027-01-03', 'year carried over the new year');
  assert.equal(suggestLastDay('7th Jan to 10th Jan 2027', today), '2027-01-10');
  assert.equal(suggestLastDay('26 - 29 December', today), '2026-12-29');
  assert.equal(suggestLastDay('next week', today), '');
  assert.equal(suggestLastDay('', today), '');
  assert.equal(suggestLastDay('30th Feb 2027', today), '', 'impossible date');
});

test('saveBlocker needs a valid name for a new batch and a last day', () => {
  const batches = rowsToBatches(v11Rows());
  const today = '2026-12-07';
  const ok = { ...draftFrom(batches[0]), batch: 'new-one', last_day: '2027-02-01', season_look: 'Winter' };
  assert.equal(saveBlocker(ok, { isNew: true, batches, today }), null);
  assert.match(saveBlocker({ ...ok, last_day: '' }, { isNew: true, batches, today }), /last day/i);
  assert.match(saveBlocker({ ...ok, batch: 'winter-rohini' }, { isNew: true, batches, today }), /already used/);
  assert.equal(saveBlocker({ ...ok, batch: 'winter-rohini' }, { isNew: false, batches, today }), null);
});

test('stepsFor leaves the look out of the first step for a new batch and adds the last day after the dates', () => {
  const edit = stepsFor({ isNew: false });
  const add = stepsFor({ isNew: true });
  assert.ok(edit[0].keys.includes('season_look'));
  assert.ok(!add[0].keys.includes('season_look'));
  for (const steps of [edit, add]) {
    const keys = steps[0].keys;
    assert.equal(keys.indexOf('last_day'), keys.indexOf('dates') + 1);
  }
});

// ---- Final review fixes ----
import { withRecentBatch, lastDayAfterDatesChange } from '../../site/aol/ip/js/wizard.js';
import { pickShareBatch } from '../../site/aol/ip/js/message.js';

test('withRecentBatch adds a just-created batch so the share page finds it before Google catches up', () => {
  const published = rowsToBatches(v11Rows());
  const now = 1_000_000;
  const saved = { at: now - 60_000, batch: 'christmas-pitampura', full: true, values: { ...draftFrom(published[0]), batch: 'christmas-pitampura', season_look: 'Christmas', last_day: '2026-12-29' } };
  const batches = withRecentBatch(published, saved, now);
  const picked = pickShareBatch(batches, 'christmas-pitampura', '2026-12-07');
  assert.equal(picked.status, 'running');
  assert.equal(picked.batch.season, 'Christmas');
  assert.equal(picked.batch.batch, 'christmas-pitampura');
  const featured = withRecentBatch(published, { ...saved, values: { ...saved.values, show_on_main: 'TRUE' } }, now);
  assert.equal(featured.at(-1).showOnMain, false, 'the phone copy never takes the main link');
});

test('withRecentBatch makes a just-reopened batch beat its ended copy', () => {
  const published = rowsToBatches(v11Rows()).map((b) => (b.batch === 'winter-rohini' ? { ...b, ended: '2026-12-06', showOnMain: false } : b));
  const reopened = { at: 10, batch: 'winter-rohini', full: true, values: { ...draftFrom(published[0]), season_look: 'Winter', batch: 'winter-rohini', last_day: '2027-01-03' } };
  const picked = pickShareBatch(withRecentBatch(published, reopened, 20), 'winter-rohini', '2026-12-07');
  assert.equal(picked.status, 'running');
});

test('withRecentBatch ignores an old save, a partial save, or no save', () => {
  const published = rowsToBatches(v11Rows());
  const values = { batch: 'new-one', last_day: '2027-01-01' };
  assert.equal(withRecentBatch(published, { at: 0, batch: 'new-one', full: true, values }, 11 * 60_000).length, 3);
  assert.equal(withRecentBatch(published, { at: 0, batch: 'new-one', values }, 1).length, 3);
  assert.equal(withRecentBatch(published, null, 1).length, 3);
  assert.equal(withRecentBatch(null, { at: 0, batch: 'new-one', full: true, values }, 1), null);
});

test('saveBlocker refuses a new batch whose last day has already passed', () => {
  const batches = rowsToBatches(v11Rows());
  const draft = { ...draftFrom(batches[2]), batch: 'summer-new', season_look: 'Summer', last_day: '2026-06-21' };
  assert.match(saveBlocker(draft, { isNew: true, batches, today: '2026-12-07' }), /already passed/);
  assert.equal(saveBlocker({ ...draft, last_day: '2026-12-07' }, { isNew: true, batches, today: '2026-12-07' }), null);
  assert.equal(saveBlocker({ ...draft, last_day: '2026-06-21' }, { isNew: false, batches, today: '2026-12-07' }), null, 'editing an older batch is not blocked');
});

test('lastDayAfterDatesChange: postponing an existing batch moves its last day', () => {
  const result = lastDayAfterDatesChange({ isNew: false, current: '2027-01-03', dates: '14th Jan to 17th Jan 2027', today: '2026-12-07' });
  assert.equal(result.value, '2027-01-17');
  assert.match(result.hint, /updated/);
});

test('lastDayAfterDatesChange keeps an existing last day when the new dates cannot be read', () => {
  const result = lastDayAfterDatesChange({ isNew: false, current: '2027-01-03', dates: 'postponed, new dates soon', today: '2026-12-07' });
  assert.equal(result.value, '2027-01-03');
  assert.match(result.hint, /check the last day/);
});

test('lastDayAfterDatesChange for a new batch suggests, or asks when unreadable', () => {
  assert.equal(lastDayAfterDatesChange({ isNew: true, current: '', dates: '26th to 29th December', today: '2026-12-07' }).value, '2026-12-29');
  const unreadable = lastDayAfterDatesChange({ isNew: true, current: '2026-12-29', dates: 'tbc', today: '2026-12-07' });
  assert.equal(unreadable.value, '');
  assert.match(unreadable.hint, /Pick/);
});

test('wizardMode: sample data never reaches the real script', () => {
  const mode = (q) => wizardMode(new URLSearchParams(q));
  assert.equal(mode(''), 'real');
  assert.equal(mode('mock=1'), 'real');
  assert.equal(mode('data=sample11&mock=1'), 'mock');
  assert.equal(mode('data=sample11'), 'blocked');
  assert.equal(mode('data=sample11&mock=0'), 'blocked');
  assert.equal(mode('data=sample&mock=1'), 'blocked');
  assert.equal(mode('data=sample'), 'blocked');
  assert.equal(mode('data='), 'blocked');
});

// ---- Rename a running batch (Task 7) ----
import { ipEditRequest, renameWarningIp, rememberRename, readRecentSave } from '../../site/aol/ip/js/wizard.js';
import { createMockScript } from '../../site/aol/ip/js/wizard-mock.js';
import { nameError } from '../../site/aol/ip/js/batches.js';

const LOADED = { ...valuesWith(), batch: 'winter-rohini', last_day: '2027-01-03', show_on_main: 'TRUE' };

test('ipEditRequest: name only sends values {} and newName (values never carry batch)', () => {
  assert.deepEqual(ipEditRequest(LOADED, 'winter-rohini', 'winter-pitampura', { ...LOADED, batch: 'winter-pitampura' }),
    { action: 'update', batch: 'winter-rohini', values: {}, newName: 'winter-pitampura' });
});

test('ipEditRequest: fields only sends no newName', () => {
  assert.deepEqual(ipEditRequest(LOADED, 'winter-rohini', 'winter-rohini', { ...LOADED, venue: 'New place' }),
    { action: 'update', batch: 'winter-rohini', values: { venue: 'New place' } });
});

test('ipEditRequest: name and fields go in one body', () => {
  assert.deepEqual(ipEditRequest(LOADED, 'winter-rohini', 'winter-pitampura', { ...LOADED, batch: 'winter-pitampura', venue: 'New place' }),
    { action: 'update', batch: 'winter-rohini', values: { venue: 'New place' }, newName: 'winter-pitampura' });
});

test('ipEditRequest: nothing changed gives null', () => {
  assert.equal(ipEditRequest(LOADED, 'winter-rohini', 'winter-rohini', { ...LOADED }), null);
});

test('ipEditRequest: a name that normalises to the old one is not a rename; a new name is sent normalised', () => {
  assert.equal(ipEditRequest(LOADED, 'winter-rohini', '  Winter-Rohini ', { ...LOADED }), null);
  const body = ipEditRequest(LOADED, 'winter-rohini', 'WINTER-ROHINI', { ...LOADED, venue: 'New place' });
  assert.equal('newName' in body, false);
  assert.equal(ipEditRequest(LOADED, 'winter-rohini', ' Winter Pitampura ', { ...LOADED }).newName, 'winter-pitampura');
});

test('renameWarningIp is the exact sentence with the old link', () => {
  assert.equal(renameWarningIp('winter-rohini'),
    "The old link karanrohera.com/aol/ip/winter-rohini will stop working. Anyone you've already sent it to will see 'couldn't find'. Rename anyway?");
});

test('nameError in edit mode ({ isNew: name !== oldName }) accepts the unchanged name and refuses a running one', () => {
  const batches = rowsToBatches(v11Rows());
  const today = '2026-12-07';
  const check = (name) => nameError(name, batches, today, { isNew: name !== 'winter-rohini' });
  assert.equal(check('winter-rohini'), null);
  assert.match(check('winter-rohini-2'), /already used by a running batch/);
  assert.equal(check('summer-old'), null, 'an ended name is reusable');
  assert.match(check('aol'), /used by the website itself/);
});

test("mock script's update honours newName, and a refusal writes nothing", async () => {
  const send = createMockScript(v11Rows(), '2026-12-07');
  const list = async () => (await send({ passcode: 'p', action: 'list' })).rows.map((r) => [r.batch, r.venue, r.ended]);
  const before = await list();

  const taken = await send({ passcode: 'p', action: 'update', batch: 'winter-rohini', newName: 'winter-rohini-2', values: { venue: 'New' } });
  assert.equal(taken.ok, false);
  assert.match(taken.error, /already used by a running batch/);
  const reserved = await send({ passcode: 'p', action: 'update', batch: 'winter-rohini', newName: 'aol', values: {} });
  assert.equal(reserved.ok, false);
  assert.deepEqual(await list(), before);

  const renamed = await send({ passcode: 'p', action: 'update', batch: 'winter-rohini', newName: 'summer-old', values: { venue: 'New' } });
  assert.deepEqual(renamed, { ok: true, batch: 'summer-old' });
  const after = await list();
  assert.deepEqual(after[0], ['summer-old', 'New', '']);
  assert.equal(after.some(([name]) => name === 'winter-rohini'), false);

  const sameName = await send({ passcode: 'p', action: 'update', batch: 'summer-old', newName: 'summer-old', values: {} });
  assert.deepEqual(sameName, { ok: true });
});

test('rememberRename: the recent save moves to the new name, so the share page finds it before Google catches up', () => {
  const store = new Map();
  const saved = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    const published = rowsToBatches(v11Rows());
    store.set('ip-recent-save', JSON.stringify({ at: Date.now(), batch: 'winter-rohini', full: false, values: { venue: 'Earlier edit' } }));
    const values = { ...cleanValues(LOADED), batch: 'winter-pitampura', venue: 'New place' };
    rememberRename('winter-rohini', 'winter-pitampura', values);

    const recent = readRecentSave();
    assert.equal(recent.batch, 'winter-pitampura');
    assert.equal(recent.full, true);
    assert.equal(recent.values.venue, 'New place');
    assert.equal(store.size, 1, "the old name's entry is gone");
    const picked = pickShareBatch(withRecentBatch(published, recent, Date.now()), 'winter-pitampura', '2026-12-07');
    assert.equal(picked.status, 'running');
    assert.equal(applyRecentSave(picked.batch, recent, Date.now()).venue, 'New place');
  } finally {
    globalThis.localStorage = saved;
  }
});

// ---- A rename must be confirmed by the script's reply (Version 4 ignores newName) ----
import { renameConfirmedIp, RENAME_NOT_APPLIED_IP, nameStepError } from '../../site/aol/ip/js/wizard.js';

test('renameConfirmedIp: only a reply naming the new batch confirms a rename', () => {
  const body = ipEditRequest(LOADED, 'winter-rohini', 'winter-pitampura', { ...LOADED, batch: 'winter-pitampura' });
  assert.equal(renameConfirmedIp(body, { ok: true, batch: 'winter-pitampura' }), true);
  assert.equal(renameConfirmedIp(body, { ok: true }), false, 'Version 4: ok without batch');
  assert.equal(renameConfirmedIp(body, { ok: true, batch: 'winter-rohini' }), false, 'ok with another batch');
  const plain = ipEditRequest(LOADED, 'winter-rohini', 'winter-rohini', { ...LOADED, venue: 'New place' });
  assert.equal(renameConfirmedIp(plain, { ok: true }), true, 'no newName: nothing to confirm');
});

test('RENAME_NOT_APPLIED_IP is the exact sentence', () => {
  assert.equal(RENAME_NOT_APPLIED_IP,
    'The link name was not changed — the save script is out of date. Your other changes may have been saved; reload to check.');
});

test('nameStepError: editing with the unchanged name skips the check; anything else is checked', () => {
  const batches = rowsToBatches(v11Rows());
  const today = '2026-12-07';
  const editing = { isNew: false, oldName: 'aol' };
  assert.equal(nameStepError('aol', editing, batches, today), null, 'own name, even a now-reserved one');
  assert.match(nameStepError('winter-rohini-2', { isNew: false, oldName: 'winter-rohini' }, batches, today), /already used/);
  assert.match(nameStepError('aol', { isNew: false, oldName: 'winter-rohini' }, batches, today), /used by the website itself/);
  assert.match(nameStepError('winter-rohini', { isNew: true, oldName: '' }, batches, today), /already used/);
  assert.equal(nameStepError('', { isNew: true, oldName: '' }, batches, today), 'Please type a link name.');
});
