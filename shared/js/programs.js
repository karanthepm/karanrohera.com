import { isIsoDate } from './dates.js';

const cell = (row, index) => (row[index] ?? '').trim();

// Column order of the programs sheet (header row is skipped).
const COL = {
  program: 0, batch: 1, ended: 2, firstDay: 3, lastDay: 4, createdAt: 5, teachers: 6, venue: 7, mapsLink: 8,
  slot1: 9, slot2: 12, phone1: 15, phone2: 16,
};

function slotAt(row, start) {
  return { label: cell(row, start), time: cell(row, start + 1), link: cell(row, start + 2) };
}

export function toProgramBatches(rows) {
  return rows.slice(1)
    .filter((row) => cell(row, COL.program) !== '' && cell(row, COL.batch) !== '')
    .map((row) => ({
      program: cell(row, COL.program).toLowerCase(),
      batch: cell(row, COL.batch),
      ended: cell(row, COL.ended),
      firstDay: cell(row, COL.firstDay),
      lastDay: cell(row, COL.lastDay),
      createdAt: cell(row, COL.createdAt),
      teachers: cell(row, COL.teachers),
      venue: cell(row, COL.venue),
      mapsLink: cell(row, COL.mapsLink),
      slots: [slotAt(row, COL.slot1), slotAt(row, COL.slot2)].filter((s) => s.time !== '' && s.link !== ''),
      phones: [cell(row, COL.phone1), cell(row, COL.phone2)].filter((p) => p !== ''),
    }));
}

// A program appearing twice: the later row wins (the save script updates the last matching row).
export function toSettings(rows) {
  const settings = {};
  for (const row of rows.slice(1)) {
    const program = cell(row, 0).toLowerCase();
    if (program === '') continue;
    settings[program] = { forLine: cell(row, 1), interestForm: cell(row, 2) };
  }
  return settings;
}

export function hasValidDates(b) {
  return isIsoDate(b.firstDay) && isIsoDate(b.lastDay) && b.firstDay <= b.lastDay;
}

// Must stay in step with isUpcoming_ in apps-script/Code.gs of the ip repo.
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
