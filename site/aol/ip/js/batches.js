import { RESERVED_NAMES } from './settings.js';
import { toConfig, fetchRows } from './sheet.js';

// Days a batch's link stays live after its last day, before it ends by itself.
const GRACE_DAYS = 15;
const NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

// The single batch the Sheet held before version 1.1 (key / label / value layout).
const LEGACY_BATCH = { batch: 'winter-rohini', showOnMain: true, ended: '', lastDay: '2027-01-03', createdAt: '' };

const isTrue = (value) => value.trim().toLowerCase() === 'true';

function rowToBatch(headers, row) {
  const value = (key) => (row[headers.indexOf(key)] ?? '').trim();
  const config = toConfig(headers.map((key, i) => [key, '', row[i] ?? '']));
  return {
    ...config,
    batch: value('batch'),
    showOnMain: isTrue(value('show_on_main')),
    ended: value('ended'),
    lastDay: value('last_day'),
    createdAt: value('created_at'),
  };
}

// Sheet rows → batches. Reads both the old one-batch layout and the one-row-per-batch layout,
// so the site keeps working while the Sheet is being moved over. Only a Sheet whose first cell
// is "batch" is the new layout; anything else is read the old way (key in A, value in C).
export function toBatches(rows) {
  if (rows.length === 0) return [];
  if ((rows[0][0] ?? '').trim() !== 'batch') return [{ ...toConfig(rows), ...LEGACY_BATCH }];
  const headers = rows[0].map((h) => h.trim());
  return rows
    .slice(1)
    .filter((row) => row.some((cell) => cell.trim() !== ''))
    .map((row) => rowToBatch(headers, row));
}

export async function loadBatches(url, fetchFn = fetch) {
  const rows = await fetchRows(url, fetchFn);
  return rows ? toBatches(rows) : null;
}

// Today's date in India as YYYY-MM-DD, whatever the phone's own time zone is.
export function todayInIndia(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const isIsoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);

// A batch without a valid last day never ends by itself; only "End batch" ends it.
export function isRunning(batch, today) {
  if (batch.ended !== '') return false;
  if (!isIsoDate(batch.lastDay)) return true;
  return today <= addDays(batch.lastDay, GRACE_DAYS);
}

// Newest first by created time; a later row wins a tie (rows are appended in order).
function newest(batches) {
  return batches.reduce((best, b) => (best === null || b.createdAt >= best.createdAt ? b : best), null);
}

export function resolveBatch(batches, name, today) {
  const matches = batches.filter((b) => b.batch === name);
  const running = newest(matches.filter((b) => isRunning(b, today)));
  if (running) return { status: 'running', batch: running };
  const ended = newest(matches);
  if (ended) return { status: 'ended', batch: ended };
  return { status: 'unknown' };
}

// Mirrored by featuredIntuition in site/aol/shared/js/cover.js in this repo: change both together.
export function featuredBatch(batches, today) {
  return newest(batches.filter((b) => b.showOnMain && isRunning(b, today)));
}

export function normaliseName(input) {
  return input.trim().toLowerCase().replace(/\s+/g, '-');
}

// Segments after /aol/ip/ that name one of its own pages, not a batch: the main page, and the share page
// (whose batch is always in ?batch=).
const PAGE_SEGMENTS = ['', 'index.html', 'share', 'share.html'];

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment; // a broken %-escape: kept as typed, so it matches no batch
  }
}

// The batch a page's address names: /aol/ip/<name> (Cloudflare serves /aol/ip/ there), else ?batch=<name>
// (old links), else null. Normalised with normaliseName.
// Twin of batchFromLocation in site/aol/shared/js/programs.js: a change to one must go into the other.
export function batchFromPath(pathname, search) {
  const rest = pathname.startsWith('/aol/ip/') ? pathname.slice('/aol/ip/'.length) : '';
  const name = normaliseName(decodeSegment(rest.split('/')[0]));
  if (!PAGE_SEGMENTS.includes(name)) return name;
  const asked = new URLSearchParams(search).get('batch');
  return asked === null ? null : normaliseName(asked);
}

function runningNames(batches, today) {
  return new Set(batches.filter((b) => isRunning(b, today)).map((b) => b.batch));
}

function suggestName(name, taken) {
  const base = name.replace(/-\d{1,2}$/, '');
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function nameError(name, batches, today, { isNew }) {
  if (name === '') return 'Please type a link name.';
  if (!NAME_PATTERN.test(name)) {
    return 'Use only small letters, numbers and dashes (no dash at the start or end), up to 40 characters.';
  }
  if (RESERVED_NAMES.includes(name)) return `"${name}" is used by the website itself. Please pick another name.`;
  if (isNew) {
    const taken = runningNames(batches, today);
    if (taken.has(name)) {
      return `"${name}" is already used by a running batch. Try "${suggestName(name, taken)}".`;
    }
  }
  return null;
}

export function canReopen(batch, batches, today) {
  if (isRunning(batch, today)) return { ok: false, reason: 'This batch is still running.' };
  if (!isIsoDate(batch.lastDay) || batch.lastDay < today) {
    return { ok: false, reason: 'Its last day has passed. Use it as a starting point instead.' };
  }
  if (runningNames(batches, today).has(batch.batch)) {
    return { ok: false, reason: `"${batch.batch}" is now used by another running batch. Use it as a starting point instead.` };
  }
  return { ok: true };
}
