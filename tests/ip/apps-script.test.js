// Runs apps-script/Code.gs in a Node sandbox with small in-memory stand-ins for the
// Google services it uses (Sheet, Script properties, lock, text output, date formatting).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { BATCH_COLUMNS, RESERVED_NAMES as IP_RESERVED_NAMES } from '../../site/aol/ip/js/settings.js';
import { RESERVED_NAMES as UPDATE_RESERVED_NAMES } from '../../site/aol/shared/js/update.js';
import { PROGRAM_ORDER } from '../../site/aol/shared/js/config.js';

const CODE = readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8');
const PASSCODE = 'test-passcode';

function fakeSheet(grid) {
  const writes = [];
  const formats = [];
  const width = () => Math.max(0, ...grid.map((r) => r.length));
  return {
    grid, writes, formats,
    getLastRow: () => grid.length,
    getLastColumn: () => width(),
    getRange(row, col, rows, cols) {
      if (rows < 1 || cols < 1) throw new Error('The number of rows/columns in the range must be at least 1.');
      const range = {
        getValues: () => Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) => grid[row - 1 + r]?.[col - 1 + c] ?? '')),
        setValues(values) {
          assert.equal(values.length, rows, 'setValues row count matches range');
          writes.push({ row, col, rows, cols });
          values.forEach((line, r) => {
            assert.equal(line.length, cols, 'setValues column count matches range');
            grid[row - 1 + r] ??= [];
            line.forEach((v, c) => { grid[row - 1 + r][col - 1 + c] = v; });
          });
          return range;
        },
        setNumberFormat(format) { formats.push({ row, col, rows, cols, format }); return range; },
      };
      return range;
    },
  };
}

const PROGRAM_HEADERS = ['program', 'batch', 'ended', 'first_day', 'last_day', 'created_at', 'teachers', 'venue',
  'maps_link', 'slot1_label', 'slot1_time', 'slot1_link', 'slot2_label', 'slot2_time', 'slot2_link', 'phone_1', 'phone_2'];
const SETTINGS_HEADERS = ['program', 'for_line', 'interest_form'];

// grid: first tab ("Sheet1", Intuition). programs / settings: the "Programs" and "Settings" tabs
// (null = the tab does not exist). now: fake clock (ms). props: extra Script properties.
function makeScript({
  grid,
  programs = [[...PROGRAM_HEADERS]],
  settings = [[...SETTINGS_HEADERS]],
  now = Date.parse('2026-12-07T06:00:00Z'),
  props = {},
}) {
  const clock = { now };
  const store = new Map(Object.entries({ PASSCODE, ...props }));
  const sheet = fakeSheet(grid);
  const tabs = { Sheet1: sheet }; // in tab order
  if (programs) tabs.Programs = fakeSheet(programs);
  if (settings) tabs.Settings = fakeSheet(settings);
  const spreadsheet = { getSheets: () => Object.values(tabs), getSheetByName: (name) => tabs[name] ?? null };
  class FakeDate extends Date {
    constructor(...args) { if (args.length === 0) super(clock.now); else super(...args); }
    static now() { return clock.now; }
  }
  const sandbox = {
    Date: FakeDate,
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (store.has(k) ? store.get(k) : null),
      setProperty: (k, v) => { store.set(k, String(v)); },
    }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => spreadsheet, flush() {} },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
    },
    Utilities: {
      formatDate(date, timeZone, pattern) {
        assert.equal(pattern, 'yyyy-MM-dd');
        const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
          .formatToParts(new Date(date.getTime()));
        const part = (t) => parts.find((p) => p.type === t).value;
        return `${part('year')}-${part('month')}-${part('day')}`;
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(CODE, sandbox);
  const post = (body) => {
    const contents = typeof body === 'string' ? body : JSON.stringify({ passcode: PASSCODE, ...body });
    return JSON.parse(sandbox.doPost({ postData: { contents } }).text);
  };
  return { post, sheet, programsSheet: tabs.Programs, settingsSheet: tabs.Settings, store, clock, doPost: sandbox.doPost, sandbox };
}

// A row in BATCH_COLUMNS order from a few named values.
function row(values) {
  return BATCH_COLUMNS.map((k) => values[k] ?? '');
}
const H = BATCH_COLUMNS;
const col = (name) => H.indexOf(name);
function baseGrid() {
  return [
    [...H],
    row({ batch: 'winter-rohini', show_on_main: 'TRUE', last_day: '2027-01-03', area: 'North Delhi', phone_1: '97160 30423', season_look: 'Winter' }),
    row({ batch: 'winter-rohini-2', last_day: '2027-01-10', created_at: '2026-12-06T10:00:00.000Z', area: 'North Delhi', season_look: 'Christmas' }),
    row({ batch: 'summer-old', ended: '2026-06-30', last_day: '2026-06-21', created_at: '2026-04-01T00:00:00.000Z', season_look: 'Summer' }),
  ];
}

test('null body → Bad request', () => {
  const { doPost } = makeScript({ grid: baseGrid() });
  assert.deepEqual(JSON.parse(doPost({ postData: { contents: 'null' } }).text), { ok: false, error: 'Bad request.' });
  assert.deepEqual(JSON.parse(doPost({}).text), { ok: false, error: 'Bad request.' });
  assert.deepEqual(JSON.parse(doPost({ postData: { contents: '{not json' } }).text), { ok: false, error: 'Bad request.' });
});

test('wrong passcode refused and counted; 10th locks for 5 minutes; a try after 5 minutes is accepted again', () => {
  const { post, store, clock } = makeScript({ grid: baseGrid() });
  const wrong = () => post(JSON.stringify({ passcode: 'nope', action: 'list' }));
  for (let i = 1; i <= 9; i++) assert.deepEqual(wrong(), { ok: false, error: 'Wrong passcode.' });
  assert.equal(store.get('WRONG_COUNT'), '9');
  wrong(); // 10th
  assert.deepEqual(post({ action: 'list' }), { ok: false, error: 'Too many wrong passcodes. Try again in 5 minutes.' });
  clock.now += 4 * 60 * 1000 + 59 * 1000;
  assert.equal(post({ action: 'list' }).ok, false, 'still locked at 4:59');
  clock.now += 2 * 1000;
  assert.equal(post({ action: 'list' }).ok, true, 'open again after 5 minutes');
  assert.equal(store.get('WRONG_COUNT'), '0');
});

test('list returns all rows as objects', () => {
  const { post } = makeScript({ grid: baseGrid() });
  const result = post({ action: 'list' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.rows.map((r) => r.batch), ['winter-rohini', 'winter-rohini-2', 'summer-old']);
  assert.equal(result.rows[0].show_on_main, 'TRUE');
  assert.equal(result.rows[2].ended, '2026-06-30');
  assert.deepEqual(Object.keys(result.rows[0]), H);
});

test('list reads date and checkbox cells as text', () => {
  const grid = baseGrid();
  grid[1][col('last_day')] = new Date(Date.UTC(2027, 0, 2, 20, 0)); // 3 Jan 2027 01:30 in India
  grid[1][col('show_on_main')] = true;
  grid[2][col('show_on_main')] = false;
  const { post } = makeScript({ grid });
  const [first, second] = post({ action: 'list' }).rows;
  assert.equal(first.last_day, '2027-01-03');
  assert.equal(first.show_on_main, 'TRUE');
  assert.equal(second.show_on_main, '');
});

test('the old one-batch Sheet layout is refused with a clear message', () => {
  const { post, sheet } = makeScript({ grid: [['Key', 'What to fill', 'Value'], ['area', 'Area', 'North Delhi']] });
  const result = post({ action: 'list' });
  assert.equal(result.ok, false);
  assert.match(result.error, /old layout/);
  assert.equal(sheet.writes.length, 0);
});

test('unknown action is refused', () => {
  const { post } = makeScript({ grid: baseGrid() });
  assert.deepEqual(post({ action: 'drop' }), { ok: false, error: 'Unknown action.' });
});

test('create appends a row with created_at; refuses reserved, invalid and running-duplicate names; allows reusing an ended name', () => {
  const { post, sheet } = makeScript({ grid: baseGrid() });
  const values = { batch: 'christmas-pitampura', last_day: '2026-12-28', area: 'Pitampura', phone_1: '+91 98100 00000', notes: 'ignored', ended: '2026-01-01', created_at: 'x' };
  const made = post({ action: 'create', values });
  assert.deepEqual(made, { ok: true, batch: 'christmas-pitampura' });
  const added = sheet.grid[4];
  assert.equal(added[col('batch')], 'christmas-pitampura');
  assert.equal(added[col('area')], 'Pitampura');
  assert.equal(added[col('phone_1')], '+91 98100 00000');
  assert.equal(added[col('ended')], '', 'cannot create an ended batch');
  assert.equal(added[col('created_at')], '2026-12-07T06:00:00.000Z');
  assert.equal(added.length, H.length);
  assert.equal(sheet.writes.length, 1, 'one write per action');
  assert.ok(sheet.formats.some((f) => f.format === '@'), 'written as plain text');

  assert.match(post({ action: 'create', values: { batch: 'share', last_day: '2027-01-01' } }).error, /website/);
  assert.match(post({ action: 'create', values: { batch: 'Winter Rohini', last_day: '2027-01-01' } }).error, /small letters/);
  assert.match(post({ action: 'create', values: { batch: 'winter-rohini', last_day: '2027-01-01' } }).error, /already used/);
  assert.match(post({ action: 'create', values: { batch: 'new-one' } }).error, /last day/i);
  assert.match(post({ action: 'create', values: { batch: 'new-one', last_day: '3rd Jan' } }).error, /last day/i);
  assert.equal(post({ action: 'create' }).ok, false, 'no values');

  assert.equal(post({ action: 'create', values: { batch: 'summer-old', last_day: '2027-06-21' } }).ok, true);
  assert.equal(sheet.grid.length, 6);
});

test('create with show on main moves the main link to the new batch', () => {
  const { post, sheet } = makeScript({ grid: baseGrid() });
  post({ action: 'create', values: { batch: 'new-one', last_day: '2027-01-20', show_on_main: 'TRUE' } });
  const featured = sheet.grid.slice(1).filter((r) => r[col('show_on_main')] === 'TRUE').map((r) => r[col('batch')]);
  assert.deepEqual(featured, ['new-one']);
});

test('update changes only known fields of the running row; cannot rename; refuses ended row', () => {
  const { post, sheet } = makeScript({ grid: baseGrid() });
  const result = post({ action: 'update', batch: 'winter-rohini-2', values: { area: 'Rohini', batch: 'renamed', ended: '2026-12-01', created_at: 'x', notes: 'y', last_day: '2027-01-11' } });
  assert.deepEqual(result, { ok: true, written: 2 });
  const r = sheet.grid[2];
  assert.equal(r[col('batch')], 'winter-rohini-2');
  assert.equal(r[col('area')], 'Rohini');
  assert.equal(r[col('last_day')], '2027-01-11');
  assert.equal(r[col('ended')], '');
  assert.equal(r[col('created_at')], '2026-12-06T10:00:00.000Z');
  assert.equal(sheet.writes.length, 1);

  assert.match(post({ action: 'update', batch: 'summer-old', values: { area: 'x' } }).error, /ended/);
  assert.match(post({ action: 'update', batch: 'nope', values: { area: 'x' } }).error, /No running batch/);
  assert.match(post({ action: 'update', batch: 'winter-rohini', values: { last_day: 'soon' } }).error, /last day/i);
});

test('update with show on main keeps exactly one batch on the main link', () => {
  const { post, sheet } = makeScript({ grid: baseGrid() });
  post({ action: 'update', batch: 'winter-rohini-2', values: { show_on_main: 'TRUE' } });
  const featured = sheet.grid.slice(1).filter((r) => r[col('show_on_main')] === 'TRUE').map((r) => r[col('batch')]);
  assert.deepEqual(featured, ['winter-rohini-2']);
  post({ action: 'update', batch: 'winter-rohini-2', values: { show_on_main: '' } });
  assert.equal(sheet.grid[2][col('show_on_main')], '');
});

test('end sets today and clears show_on_main', () => {
  const { post, sheet } = makeScript({ grid: baseGrid(), now: Date.parse('2026-12-07T20:00:00Z') }); // 8 Dec in India
  assert.deepEqual(post({ action: 'end', batch: 'winter-rohini' }), { ok: true });
  assert.equal(sheet.grid[1][col('ended')], '2026-12-08');
  assert.equal(sheet.grid[1][col('show_on_main')], '');
  assert.match(post({ action: 'end', batch: 'winter-rohini' }).error, /has ended/);
  assert.match(post({ action: 'end', batch: 'nope' }).error, /No running batch/);
});

test('reopen allowed when last day not passed and name free; refused otherwise', () => {
  const grid = baseGrid();
  grid[1][col('ended')] = '2026-12-06'; // winter-rohini ended by mistake
  const { post, sheet, clock } = makeScript({ grid });
  assert.deepEqual(post({ action: 'reopen', batch: 'winter-rohini' }), { ok: true });
  assert.equal(sheet.grid[1][col('ended')], '');

  assert.match(post({ action: 'reopen', batch: 'summer-old' }).error, /last day has passed/);
  assert.match(post({ action: 'reopen', batch: 'nope' }).error, /No ended batch/);

  post({ action: 'end', batch: 'winter-rohini' });
  post({ action: 'create', values: { batch: 'winter-rohini', last_day: '2027-02-01' } });
  assert.match(post({ action: 'reopen', batch: 'winter-rohini' }).error, /running batch already uses/);

  clock.now = Date.parse('2027-01-04T06:00:00Z');
  const late = makeScript({ grid: (() => { const g = baseGrid(); g[1][col('ended')] = '2026-12-06'; return g; })(), now: clock.now });
  assert.match(late.post({ action: 'reopen', batch: 'winter-rohini' }).error, /last day has passed/);
});

test('feature sets one TRUE and clears the rest', () => {
  const grid = baseGrid();
  grid[3][col('show_on_main')] = 'TRUE'; // stray flag on an ended row
  const { post, sheet } = makeScript({ grid });
  assert.deepEqual(post({ action: 'feature', batch: 'winter-rohini-2' }), { ok: true });
  assert.deepEqual(sheet.grid.slice(1).map((r) => r[col('show_on_main')]), ['', 'TRUE', '']);
  assert.equal(sheet.writes.length, 1);
  assert.match(post({ action: 'feature', batch: 'summer-old' }).error, /has ended/);
});

test('a running batch past 15 days after its last day counts as ended on the server too', () => {
  const { post } = makeScript({ grid: baseGrid(), now: Date.parse('2027-01-19T06:00:00Z') });
  assert.match(post({ action: 'update', batch: 'winter-rohini', values: { area: 'x' } }).error, /ended/);
  assert.equal(post({ action: 'create', values: { batch: 'winter-rohini', last_day: '2027-06-01' } }).ok, true);
});

test('an empty row in the middle of the Sheet stays put and is not listed', () => {
  const grid = baseGrid();
  grid.splice(2, 0, H.map(() => ''));
  const { post, sheet } = makeScript({ grid });
  assert.deepEqual(post({ action: 'list' }).rows.map((r) => r.batch), ['winter-rohini', 'winter-rohini-2', 'summer-old']);
  post({ action: 'update', batch: 'winter-rohini', values: { area: 'Rohini' } });
  assert.deepEqual(sheet.grid.map((r) => r[col('batch')]), ['batch', 'winter-rohini', '', 'winter-rohini-2', 'summer-old']);
});

test('create refuses a last day that has already passed', () => {
  const { post, sheet } = makeScript({ grid: baseGrid() });
  assert.match(post({ action: 'create', values: { batch: 'summer-new', last_day: '2026-06-21' } }).error, /already passed/);
  assert.equal(sheet.writes.length, 0);
  assert.equal(post({ action: 'create', values: { batch: 'today-one', last_day: '2026-12-07' } }).ok, true);
});

// ---- Programs and Settings tabs (Happiness, Sahaj Samadhi, YES!+ / HPY) ----

const pcol = (name) => PROGRAM_HEADERS.indexOf(name);
function programRow(values) {
  return PROGRAM_HEADERS.map((k) => values[k] ?? '');
}
const HP_BATCH = { program: 'hp', batch: 'dec-rohini', first_day: '2026-12-12', last_day: '2026-12-14', venue: 'Rohini', phone_1: '97160 30423' };
function programsGrid() {
  return [[...PROGRAM_HEADERS], programRow({ ...HP_BATCH, created_at: '2026-12-06T10:00:00.000Z' })];
}

test('no tab field: list still reads the first sheet', () => {
  const { post } = makeScript({ grid: baseGrid(), programs: programsGrid() });
  const expected = baseGrid().slice(1).map((r) => Object.fromEntries(H.map((h, i) => [h, r[i]])));
  assert.deepEqual(post({ action: 'list' }), { ok: true, rows: expected });
});

test('programs create: adds an hp batch', () => {
  const { post, sheet, programsSheet } = makeScript({ grid: baseGrid() });
  const made = post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, ended: '2026-01-01', created_at: 'x', notes: 'ignored' } });
  assert.deepEqual(made, { ok: true, batch: 'dec-rohini' });
  const added = programsSheet.grid[1];
  assert.equal(added[pcol('program')], 'hp');
  assert.equal(added[pcol('batch')], 'dec-rohini');
  assert.equal(added[pcol('ended')], '');
  assert.equal(added[pcol('created_at')], '2026-12-07T06:00:00.000Z');
  assert.equal(added[pcol('venue')], 'Rohini');
  assert.equal(added.length, PROGRAM_HEADERS.length);
  assert.equal(programsSheet.writes.length, 1, 'one write per action');
  assert.equal(sheet.writes.length, 0, 'the Intuition tab is not touched');

  const listed = post({ tab: 'programs', action: 'list' });
  assert.equal(listed.ok, true);
  assert.deepEqual(Object.keys(listed.rows[0]), PROGRAM_HEADERS);
  assert.equal(listed.rows[0].batch, 'dec-rohini');

  assert.equal(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, batch: 'other', program: 'ip' } }).ok, false, 'unknown program');
  assert.equal(post({ tab: 'programs', action: 'create' }).ok, false, 'no values');
});

test('programs create: same name allowed in another program', () => {
  const { post, programsSheet } = makeScript({ grid: baseGrid() });
  assert.equal(post({ tab: 'programs', action: 'create', values: HP_BATCH }).ok, true);
  assert.equal(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, program: 'sahaj' } }).ok, true);
  assert.deepEqual(programsSheet.grid.slice(1).map((r) => r[pcol('program')]), ['hp', 'sahaj']);
});

test('programs create refuses program "ssp" and accepts "sahaj"', () => {
  const { post, programsSheet } = makeScript({ grid: baseGrid() });
  assert.deepEqual(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, program: 'ssp' } }),
    { ok: false, error: 'Please choose a program.' });
  assert.equal(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, program: 'sahaj' } }).ok, true);
  assert.deepEqual(programsSheet.grid.slice(1).map((r) => r[pcol('program')]), ['sahaj']);
});

test("reserved names match the update page's list", () => {
  const { sandbox } = makeScript({ grid: baseGrid() });
  const scriptNames = [...sandbox.RESERVED_NAMES]; // copied out of the sandbox so the arrays compare as plain arrays
  assert.deepEqual(scriptNames, UPDATE_RESERVED_NAMES);
  assert.deepEqual(scriptNames, IP_RESERVED_NAMES);
  for (const name of ['shared', 'site', 'sahaj', 'youth', 'hp', 'ip', 'artofliving', 'aol']) assert.ok(scriptNames.includes(name), name);
  assert.ok(UPDATE_RESERVED_NAMES.includes('aol'), 'update page reserves aol');
  assert.ok(IP_RESERVED_NAMES.includes('aol'), 'Intuition settings reserve aol');
});

test("the script's PROGRAM_KEYS match the site's PROGRAM_ORDER", () => {
  const { sandbox } = makeScript({ grid: baseGrid() });
  assert.deepEqual([...sandbox.PROGRAM_KEYS], PROGRAM_ORDER);
});

test('programs create: same name refused in the same program while running', () => {
  const { post } = makeScript({ grid: baseGrid(), programs: programsGrid() });
  assert.match(post({ tab: 'programs', action: 'create', values: HP_BATCH }).error, /already used/);
  assert.match(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, batch: 'share' } }).error, /website/);
  assert.match(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, batch: 'Dec Rohini' } }).error, /small letters/);
  assert.equal(post({ tab: 'programs', action: 'end', program: 'hp', batch: 'dec-rohini' }).ok, true);
  assert.equal(post({ tab: 'programs', action: 'create', values: HP_BATCH }).ok, true, 'an ended name can be used again');
});

test('programs create: last day before first day is refused', () => {
  const { post, programsSheet } = makeScript({ grid: baseGrid() });
  assert.equal(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, first_day: '2026-12-15' } }).ok, false);
  assert.match(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, first_day: '' } }).error, /first day/i);
  assert.match(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, last_day: '14 Dec' } }).error, /last day/i);
  assert.match(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, first_day: '2026-12-01', last_day: '2026-12-06' } }).error, /already passed/);
  assert.equal(programsSheet.writes.length, 0);
  assert.equal(post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, first_day: '2026-12-07', last_day: '2026-12-07' } }).ok, true, 'one-day batch ending today');
});

test('programs update: cannot change program or batch', () => {
  const { post, programsSheet } = makeScript({ grid: baseGrid(), programs: programsGrid() });
  const result = post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini',
    values: { program: 'sahaj', batch: 'renamed', ended: '2026-12-01', created_at: 'x', venue: 'Pitampura', notes: 'y' } });
  assert.deepEqual(result, { ok: true, written: 1 });
  const r = programsSheet.grid[1];
  assert.equal(r[pcol('program')], 'hp');
  assert.equal(r[pcol('batch')], 'dec-rohini');
  assert.equal(r[pcol('ended')], '');
  assert.equal(r[pcol('created_at')], '2026-12-06T10:00:00.000Z');
  assert.equal(r[pcol('venue')], 'Pitampura');

  assert.equal(post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini', values: { first_day: '2026-12-20' } }).ok, false, 'first day after last day');
  assert.match(post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini', values: { last_day: 'soon' } }).error, /last day/i);
  assert.match(post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini', values: { first_day: '2026-12-01', last_day: '2026-12-06' } }).error, /already passed/);
  assert.match(post({ tab: 'programs', action: 'update', program: 'sahaj', batch: 'dec-rohini', values: { venue: 'x' } }).error, /No running batch/);
  assert.equal(programsSheet.grid[1][pcol('first_day')], '2026-12-12');
});

test('programs: batch is not running the day after its last day', () => {
  const lastDay = makeScript({ grid: baseGrid(), programs: programsGrid(), now: Date.parse('2026-12-14T17:00:00Z') }); // 14 Dec, 10:30 PM in India
  assert.equal(lastDay.post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini', values: { venue: 'x' } }).ok, true);

  const nextDay = makeScript({ grid: baseGrid(), programs: programsGrid(), now: Date.parse('2026-12-14T19:00:00Z') }); // 15 Dec, 00:30 in India
  const result = nextDay.post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini', values: { venue: 'x' } });
  assert.equal(result.ok, false);
  assert.match(result.error, /has ended/);
  assert.equal(nextDay.post({ tab: 'programs', action: 'create', values: { ...HP_BATCH, first_day: '2027-01-09', last_day: '2027-01-11' } }).ok, true, 'name is free again');
});

test('programs end: sets ended to today', () => {
  const { post, programsSheet } = makeScript({ grid: baseGrid(), programs: programsGrid(), now: Date.parse('2026-12-07T20:00:00Z') }); // 8 Dec in India
  assert.deepEqual(post({ tab: 'programs', action: 'end', program: 'hp', batch: 'dec-rohini' }), { ok: true });
  assert.equal(programsSheet.grid[1][pcol('ended')], '2026-12-08');
  assert.match(post({ tab: 'programs', action: 'end', program: 'hp', batch: 'dec-rohini' }).error, /has ended/);
  assert.match(post({ tab: 'programs', action: 'end', program: 'hp', batch: 'nope' }).error, /No running batch/);
  assert.deepEqual(post({ tab: 'programs', action: 'feature', program: 'hp', batch: 'dec-rohini' }), { ok: false, error: 'Unknown action.' });
});

test('settings update: adds a missing program row, then updates it', () => {
  const { post, sheet, settingsSheet } = makeScript({ grid: baseGrid(), settings: [[...SETTINGS_HEADERS], ['hp', 'For everyone 18+', '']] });
  const form = 'https://forms.example/youth';
  assert.deepEqual(post({ tab: 'settings', action: 'update', program: 'youth', values: { for_line: 'For 18 to 30', interest_form: form, program: 'hp' } }), { ok: true, written: 2 });
  assert.deepEqual(settingsSheet.grid.slice(1), [['hp', 'For everyone 18+', ''], ['youth', 'For 18 to 30', form]]);

  assert.deepEqual(post({ tab: 'settings', action: 'update', program: 'youth', values: { for_line: 'For ages 18 to 30' } }), { ok: true, written: 1 });
  assert.deepEqual(settingsSheet.grid.slice(1), [['hp', 'For everyone 18+', ''], ['youth', 'For ages 18 to 30', form]]);

  assert.deepEqual(post({ tab: 'settings', action: 'list' }).rows.map((r) => r.program), ['hp', 'youth']);
  assert.equal(post({ tab: 'settings', action: 'update', program: 'ip', values: { for_line: 'x' } }).ok, false, 'unknown program');
  assert.equal(post({ tab: 'settings', action: 'update', program: 'hp' }).ok, false, 'no values');
  assert.equal(sheet.writes.length, 0, 'the Intuition tab is not touched');
});

test('unknown tab is refused', () => {
  const { post } = makeScript({ grid: baseGrid() });
  assert.deepEqual(post({ tab: 'people', action: 'list' }), { ok: false, error: 'Unknown tab.' });
  assert.deepEqual(post({ tab: 'programs', action: 'drop' }), { ok: false, error: 'Unknown action.' });
});

test('missing Programs sheet gives a clear error', () => {
  const { post } = makeScript({ grid: baseGrid(), programs: null, settings: null });
  assert.deepEqual(post({ tab: 'programs', action: 'list' }), { ok: false, error: 'The Sheet has no "Programs" tab yet.' });
  assert.deepEqual(post({ tab: 'settings', action: 'list' }), { ok: false, error: 'The Sheet has no "Settings" tab yet.' });
  assert.equal(post({ action: 'list' }).ok, true, 'Intuition still works');

  const noColumn = makeScript({ grid: baseGrid(), programs: [PROGRAM_HEADERS.filter((h) => h !== 'last_day')] });
  assert.deepEqual(noColumn.post({ tab: 'programs', action: 'list' }), { ok: false, error: 'The Sheet is missing the column "last_day".' });
});

test('wrong passcode with tab: programs still counts toward the lockout', () => {
  const { post, store, programsSheet } = makeScript({ grid: baseGrid() });
  const wrong = () => post(JSON.stringify({ passcode: 'nope', tab: 'programs', action: 'create', values: HP_BATCH }));
  for (let i = 1; i <= 9; i++) assert.deepEqual(wrong(), { ok: false, error: 'Wrong passcode.' });
  assert.equal(store.get('WRONG_COUNT'), '9');
  wrong(); // 10th
  assert.deepEqual(post({ action: 'list' }), { ok: false, error: 'Too many wrong passcodes. Try again in 5 minutes.' });
  assert.deepEqual(post({ tab: 'programs', action: 'list' }), { ok: false, error: 'Too many wrong passcodes. Try again in 5 minutes.' });
  assert.equal(programsSheet.writes.length, 0);
});

// ---- Version 5: update can rename (newName), in the same request as the other fields ----

const snapshot = (sheet) => JSON.parse(JSON.stringify(sheet.grid));

test('update (Intuition) with newName renames and saves fields together', () => {
  const { post, sheet } = makeScript({ grid: baseGrid() });
  const before = snapshot(sheet);
  const result = post({ action: 'update', batch: 'winter-rohini-2', newName: ' test-renamed ', values: { area: 'Rohini', last_day: '2027-01-11' } });
  assert.deepEqual(result, { ok: true, written: 2, batch: 'test-renamed' });
  const r = sheet.grid[2];
  assert.equal(r[col('batch')], 'test-renamed');
  assert.equal(r[col('area')], 'Rohini');
  assert.equal(r[col('last_day')], '2027-01-11');
  assert.equal(r[col('created_at')], '2026-12-06T10:00:00.000Z');
  assert.deepEqual(sheet.grid[1], before[1], 'other rows unchanged');
  assert.deepEqual(sheet.grid[3], before[3], 'other rows unchanged');
  assert.equal(sheet.writes.length, 1, 'one write for rename and fields');

  // values may be {} for a name-only change
  assert.deepEqual(post({ action: 'update', batch: 'test-renamed', newName: 'name-only', values: {} }), { ok: true, written: 0, batch: 'name-only' });
  assert.equal(sheet.grid[2][col('batch')], 'name-only');
  assert.equal(sheet.grid[2][col('area')], 'Rohini');
});

test('update (Intuition) with newName refuses, writing nothing', () => {
  const cases = [
    [{ newName: 'winter-rohini', values: { area: 'x' } }, '"winter-rohini" is already used by a running batch.'],
    [{ newName: 'aol', values: { area: 'x' } }, '"aol" is used by the website itself. Please pick another name.'],
    [{ newName: 'Bad Name', values: { area: 'x' } }, 'Use only small letters, numbers and dashes (no dash at the start or end), up to 40 characters.'],
    [{ newName: 'fine-name', values: { area: 'x', last_day: 'soon' } }, 'Please choose the last day of the program.'],
  ];
  for (const [body, error] of cases) {
    const { post, sheet } = makeScript({ grid: baseGrid() });
    const before = snapshot(sheet);
    assert.deepEqual(post({ action: 'update', batch: 'winter-rohini-2', ...body }), { ok: false, error }, body.newName);
    assert.deepEqual(sheet.grid, before, `${body.newName}: Sheet unchanged`);
    assert.equal(sheet.writes.length, 0, `${body.newName}: nothing written`);
  }

  // an ended batch cannot be renamed either
  const { post, sheet } = makeScript({ grid: baseGrid() });
  assert.match(post({ action: 'update', batch: 'summer-old', newName: 'summer-new', values: {} }).error, /has ended/);
  assert.equal(sheet.writes.length, 0);
});

test('update with newName equal to batch behaves as a plain update', () => {
  const { post, sheet } = makeScript({ grid: baseGrid() });
  assert.deepEqual(post({ action: 'update', batch: 'winter-rohini-2', newName: 'winter-rohini-2', values: { area: 'Rohini' } }), { ok: true, written: 1 });
  assert.deepEqual(post({ action: 'update', batch: 'winter-rohini-2', newName: '  ', values: { area: 'Rohini 2' } }), { ok: true, written: 1 });
  assert.equal(sheet.grid[2][col('batch')], 'winter-rohini-2');
  assert.equal(sheet.grid[2][col('area')], 'Rohini 2');

  const programs = makeScript({ grid: baseGrid(), programs: programsGrid() });
  assert.deepEqual(programs.post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini', newName: 'dec-rohini', values: { venue: 'x' } }),
    { ok: true, written: 1 });
  assert.equal(programs.programsSheet.grid[1][pcol('batch')], 'dec-rohini');
});

test('update (Programs) with newName', () => {
  const grid = [...programsGrid(),
    programRow({ ...HP_BATCH, batch: 'dec-pitampura', created_at: '2026-12-06T11:00:00.000Z' }),
    programRow({ ...HP_BATCH, program: 'sahaj', batch: 'jan-rohini', created_at: '2026-12-06T12:00:00.000Z' }),
    programRow({ ...HP_BATCH, batch: 'nov-old', ended: '2026-11-30', created_at: '2026-11-01T00:00:00.000Z' }),
  ];

  // renames within its program, together with the fields
  const ok = makeScript({ grid: baseGrid(), programs: grid.map((r) => [...r]) });
  const before = snapshot(ok.programsSheet);
  assert.deepEqual(ok.post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini', newName: 'dec-rohini-new', values: { venue: 'Pitampura' } }),
    { ok: true, written: 1, batch: 'dec-rohini-new' });
  assert.equal(ok.programsSheet.grid[1][pcol('batch')], 'dec-rohini-new');
  assert.equal(ok.programsSheet.grid[1][pcol('venue')], 'Pitampura');
  assert.equal(ok.programsSheet.grid[1][pcol('program')], 'hp');
  assert.deepEqual(ok.programsSheet.grid.slice(2), before.slice(2), 'other rows unchanged');
  assert.equal(ok.sheet.writes.length, 0, 'the Intuition tab is not touched');

  // the same name in another program is allowed
  assert.deepEqual(ok.post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini-new', newName: 'jan-rohini', values: {} }),
    { ok: true, written: 0, batch: 'jan-rohini' });
  assert.deepEqual(ok.programsSheet.grid.slice(1).map((r) => [r[pcol('program')], r[pcol('batch')]]),
    [['hp', 'jan-rohini'], ['hp', 'dec-pitampura'], ['sahaj', 'jan-rohini'], ['hp', 'nov-old']]);

  // refusals write nothing
  const refusals = [
    [{ batch: 'nov-old', newName: 'nov-new', values: {} }, /has ended/],
    [{ batch: 'dec-rohini', newName: 'dec-pitampura', values: { venue: 'x' } }, /^"dec-pitampura" is already used by a running batch\.$/],
    [{ batch: 'dec-rohini', newName: 'aol', values: {} }, /used by the website itself/],
    [{ batch: 'dec-rohini', newName: 'fine-name', values: { first_day: '2026-12-20' } }, /before the first day/],
    [{ batch: 'dec-rohini', newName: 'fine-name', values: { last_day: 'soon' } }, /last day/i],
  ];
  for (const [body, error] of refusals) {
    const { post, programsSheet } = makeScript({ grid: baseGrid(), programs: grid.map((r) => [...r]) });
    const start = snapshot(programsSheet);
    const result = post({ tab: 'programs', action: 'update', program: 'hp', ...body });
    assert.equal(result.ok, false, body.newName);
    assert.match(result.error, error);
    assert.deepEqual(programsSheet.grid, start, `${body.newName}: Sheet unchanged`);
    assert.equal(programsSheet.writes.length, 0, `${body.newName}: nothing written`);
  }
});

test('update without newName: replies are unchanged', () => {
  const { post } = makeScript({ grid: baseGrid(), programs: programsGrid() });
  assert.deepEqual(post({ action: 'update', batch: 'winter-rohini', values: { area: 'x' } }), { ok: true, written: 1 });
  assert.deepEqual(post({ action: 'update', batch: 'winter-rohini', values: {} }), { ok: true, written: 0 });
  assert.deepEqual(post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini', values: { venue: 'x' } }), { ok: true, written: 1 });
  assert.deepEqual(post({ tab: 'programs', action: 'update', program: 'hp', batch: 'dec-rohini', values: {} }), { ok: true, written: 0 });
  assert.deepEqual(post({ action: 'update', batch: 'winter-rohini' }), { ok: false, error: 'Bad request.' });
});
