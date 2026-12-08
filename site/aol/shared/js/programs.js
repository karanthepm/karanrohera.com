import { isIsoDate } from './dates.js';

// Columns read by header name, as Code.gs does (its PROGRAM_HEADERS / SETTINGS_HEADERS in apps-script/Code.gs).
// A moved or extra column changes nothing; a missing one means the tab gives no data.
const PROGRAM_HEADERS = ['program', 'batch', 'ended', 'first_day', 'last_day', 'created_at', 'teachers', 'venue',
  'maps_link', 'slot1_label', 'slot1_time', 'slot1_link', 'slot2_label', 'slot2_time', 'slot2_link', 'phone_1', 'phone_2'];
const SETTINGS_HEADERS = ['program', 'for_line', 'interest_form'];

// CSV rows (header row first) → one object per row, keyed by the wanted headers. Null when a header is missing.
function rowObjects(rows, wanted) {
  const headers = (rows?.[0] ?? []).map((h) => h.trim());
  if (!wanted.every((h) => headers.includes(h))) return null;
  return rows.slice(1).map((row) => Object.fromEntries(wanted.map((h) => [h, row[headers.indexOf(h)] ?? ''])));
}

// One Programs row as an object keyed by header (a CSV row, or a row from the save script's list) → a batch.
export function rowToBatch(row) {
  const value = (key) => String(row[key] ?? '').trim();
  const slot = (n) => ({ label: value(`slot${n}_label`), time: value(`slot${n}_time`), link: value(`slot${n}_link`) });
  return {
    program: value('program').toLowerCase(),
    batch: value('batch'),
    ended: value('ended'),
    firstDay: value('first_day'),
    lastDay: value('last_day'),
    createdAt: value('created_at'),
    teachers: value('teachers'),
    venue: value('venue'),
    mapsLink: value('maps_link'),
    slots: [slot(1), slot(2)].filter((s) => s.time !== '' && s.link !== ''),
    phones: [value('phone_1'), value('phone_2')].filter((p) => p !== ''),
  };
}

export function toProgramBatches(rows) {
  return (rowObjects(rows, PROGRAM_HEADERS) ?? [])
    .map(rowToBatch)
    .filter((b) => b.program !== '' && b.batch !== '');
}

// A program appearing twice: the later row wins (the save script updates the last matching row).
export function toSettings(rows) {
  const settings = {};
  for (const row of rowObjects(rows, SETTINGS_HEADERS) ?? []) {
    const program = row.program.trim().toLowerCase();
    if (program === '') continue;
    settings[program] = { forLine: row.for_line.trim(), interestForm: row.interest_form.trim() };
  }
  return settings;
}

// A batch name as typed: trimmed, lowercased, spaces to dashes (as normaliseName in site/aol/ip/js/batches.js).
export const normaliseBatch = (raw) => raw.trim().toLowerCase().replace(/\s+/g, '-');

// ?batch= as typed, normalised. Null when absent.
export function batchParam(params) {
  const raw = params.get('batch');
  return raw === null ? null : normaliseBatch(raw);
}

// Segments after the program folder that name one of its own pages, not a batch: the list page,
// and the share page (whose batch is always in ?batch=).
const PAGE_SEGMENTS = ['', 'index.html', 'share', 'share.html'];

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment; // a broken %-escape: kept as typed, so it matches no batch
  }
}

// The batch a page's address names: /aol/hp/<name> (Cloudflare serves /aol/hp/ there), else ?batch=<name>
// (old links), else null. Normalised as batchParam.
// Twin of batchFromPath in site/aol/ip/js/batches.js: a change to one must go into the other.
export function batchFromLocation(pathname, search, programPath) {
  const rest = pathname.startsWith(programPath) ? pathname.slice(programPath.length) : '';
  const name = normaliseBatch(decodeSegment(rest.split('/')[0]));
  return PAGE_SEGMENTS.includes(name) ? batchParam(new URLSearchParams(search)) : name;
}

export function hasValidDates(b) {
  return isIsoDate(b.firstDay) && isIsoDate(b.lastDay) && b.firstDay <= b.lastDay;
}

// Twin of isProgramRunning_ in apps-script/Code.gs, but stricter: it also needs a valid
// first_day (first <= last), so a hand-edited row with a broken first day is not shown publicly.
export function isUpcoming(b, today) {
  return hasValidDates(b) && b.ended === '' && today <= b.lastDay;
}

export function upcomingFor(batches, program, today) {
  return batches
    .filter((b) => b.program === program && isUpcoming(b, today))
    .sort((a, b) => a.firstDay.localeCompare(b.firstDay) || a.createdAt.localeCompare(b.createdAt));
}

export function nextFor(batches, program, today) {
  return upcomingFor(batches, program, today)[0] ?? null;
}

// Newest created time wins; a later row wins a tie.
function newest(batches) {
  return batches.reduce((best, b) => (best === null || b.createdAt >= best.createdAt ? b : best), null);
}

export function resolveProgramBatch(batches, program, name, today) {
  const matches = batches.filter((b) => b.program === program && b.batch === name);
  const running = newest(matches.filter((b) => isUpcoming(b, today)));
  if (running) return { status: 'running', batch: running };
  const ended = newest(matches);
  return ended ? { status: 'ended', batch: ended } : { status: 'unknown' };
}
