import {
  PROGRAMS, PROGRAM_ORDER, PLACE, IP_BASE, FALLBACK_PHONES,
  PROGRAMS_CSV_URL, SETTINGS_CSV_URL, INTUITION_CSV_URL,
} from './config.js';
import { interestUrl } from './interest.js';
import { datesText, addDays, todayInIndia, isIsoDate } from './dates.js';
import { fetchRows } from './csv.js';
import { toProgramBatches, toSettings, nextFor } from './programs.js';
import {
  programSettings, interestModel, COMING_SOON, el, link, renderInterest, renderPhones,
} from './program-page.js';

// ---- Intuition featured batch ----
// DUPLICATES featuredBatch / isRunning in js/batches.js of the `ip` repo (Intuition site).
// A change to one must go into the other.

const GRACE_DAYS = 15;
const isIsoShape = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const isTrue = (value) => value.trim().toLowerCase() === 'true';

function isRunning(batch, today) {
  if (batch.ended !== '') return false;
  if (!isIsoShape(batch.lastDay)) return true;
  return today <= addDays(batch.lastDay, GRACE_DAYS);
}

// Rows of the Intuition sheet tab (header row starts with "batch"). Empty when unusable.
function toIntuitionBatches(rows) {
  if (!rows || rows.length === 0 || (rows[0][0] ?? '').trim() !== 'batch') return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1)
    .filter((row) => row.some((c) => c.trim() !== ''))
    .map((row) => {
      const value = (key) => (row[headers.indexOf(key)] ?? '').trim();
      return {
        batch: value('batch'),
        showOnMain: isTrue(value('show_on_main')),
        ended: value('ended'),
        lastDay: value('last_day'),
        createdAt: value('created_at'),
        dates: value('dates'),
        venue: value('venue'),
      };
    });
}

// Newest created time wins; a later row wins a tie.
export function featuredIntuition(rows, today) {
  const best = toIntuitionBatches(rows)
    .filter((b) => b.showOnMain && b.batch !== '' && isRunning(b, today))
    .reduce((acc, b) => (acc === null || b.createdAt >= acc.createdAt ? b : acc), null);
  return best ? { batch: best.batch, dates: best.dates, venue: best.venue, lastDay: best.lastDay } : null;
}

// ---- Model: pure, no DOM ----

// intuitionRows === null means the Intuition tab was unreachable: coming-soon line, no interest box.
function intuitionTile(intuitionRows, today) {
  const tile = { key: 'intuition', name: 'Intuition Process', forLine: 'Kids and teens, 5–18', href: IP_BASE };
  if (intuitionRows === null) return { ...tile, emptyText: COMING_SOON };
  const featured = featuredIntuition(intuitionRows, today);
  // The cover drops a batch after its last day, like the adult tiles (/aol/ip's own pages keep the 15-day grace).
  const isOver = featured && isIsoDate(featured.lastDay) && today > featured.lastDay;
  if (!featured || isOver) return { ...tile, interest: interestModel(interestUrl('ip'), true) };
  return {
    ...tile,
    dates: featured.dates,
    venue: featured.venue,
    groups: '3 age groups',
    button: { text: 'See timings & register', href: `${IP_BASE}/${encodeURIComponent(featured.batch)}` },
  };
}

// batches === null means the Sheet was unreachable: hp and sahaj show the coming-soon line
// (no interest box); youth keeps its interest box.
function adultTile(key, batches, settings, today) {
  const program = PROGRAMS[key];
  const formUrl = interestUrl(key, programSettings(key, settings).interestForm);
  const tile = { key, name: program.name, forLine: program.coverFor, href: program.path };
  const next = nextFor(batches ?? [], key, today);
  if (next) {
    tile.dates = datesText(next.firstDay, next.lastDay);
    tile.venue = next.venue;
    tile.slots = next.slots;
    tile.allLink = { text: program.allLink, href: program.path };
  } else if (!program.interest) {
    if (batches === null) tile.emptyText = COMING_SOON;
    else tile.interest = interestModel(formUrl, true);
  }
  // youth: primary box when empty, the secondary "Can't make these dates?" box under its batch.
  if (program.interest) tile.interest = interestModel(formUrl, !next);
  return tile;
}

// Safety net: a tile with nothing to show gets the coming-soon line, never an empty box.
// (No tile kind reaches this today; the cover's phone line below the tiles is always there.)
const hasContent = (tile) => Boolean(tile.dates || tile.button || tile.slots?.length || tile.emptyText || tile.interest);
const orComingSoon = (tile) => (hasContent(tile) ? tile : { ...tile, emptyText: COMING_SOON });

export function buildCoverModel(intuitionRows, batches, settings, today) {
  const tiles = [intuitionTile(intuitionRows, today), ...PROGRAM_ORDER.map((k) => adultTile(k, batches, settings, today))];
  return {
    heading: 'Upcoming programs',
    place: PLACE,
    tiles: tiles.map(orComingSoon),
    phones: FALLBACK_PHONES,
  };
}

// ---- Rendering (textContent only) ----

const TILE_CLASS = { intuition: 'ip', hp: 'hp', sahaj: 'sahaj', youth: 'youth' };

function renderTile(tile) {
  const box = el('div', `tile ${TILE_CLASS[tile.key]}`);
  const band = el('div', 'band');
  // Stretched link: the name's link covers the whole tile (see .tile-link in cover.css);
  // the buttons and links inside sit above it and keep their own targets. No nested links.
  const name = el('p', 'name');
  name.append(link('tile-link', tile.name, tile.href, false));
  band.append(name, el('p', 'for', tile.forLine));
  const inner = el('div', 'inner');
  if (tile.emptyText) {
    inner.append(el('p', 'empty', tile.emptyText));
  } else {
    if (tile.dates) inner.append(el('p', 'when', tile.dates));
    if (tile.venue) inner.append(el('p', 'where', tile.venue));
    if (tile.button) {
      const row = el('div', 'row');
      // Same tab, as the cover's other links to this site.
      row.append(el('p', 'time', tile.groups), link('btn', tile.button.text, tile.button.href, false));
      inner.append(row);
    }
    for (const slot of tile.slots ?? []) {
      const row = el('div', 'row');
      row.append(el('p', 'time', slot.time), link('btn', 'Register', slot.link, true));
      inner.append(row);
    }
    if (tile.allLink) inner.append(link('more', tile.allLink.text, tile.allLink.href, false));
  }
  if (tile.interest) inner.append(renderInterest(tile.interest));
  box.append(band, inner);
  return box;
}

export function renderCover(model, root) {
  const frag = document.createDocumentFragment();
  frag.append(el('h1', '', model.heading), el('p', 'place', model.place));
  for (const tile of model.tiles) frag.append(renderTile(tile));
  frag.append(renderPhones(model.phones));
  root.replaceChildren(frag);
  const fallback = document.getElementById('fallback-contact');
  if (fallback) fallback.hidden = true;
}

// ---- Page start ----

const load = (url) => (url === '' ? Promise.resolve(null) : fetchRows(url));

export async function startCover(root) {
  const query = new URLSearchParams(window.location.search);
  const sample = query.get('data') === 'sample';
  const [intuitionRows, programsRows, settingsRows] = await Promise.all([
    load(sample ? '/aol/shared/sample/intuition.csv' : INTUITION_CSV_URL),
    load(sample ? '/aol/shared/sample/programs.csv' : PROGRAMS_CSV_URL),
    load(sample ? '/aol/shared/sample/settings.csv' : SETTINGS_CSV_URL),
  ]);
  const batches = programsRows ? toProgramBatches(programsRows) : null;
  const settings = settingsRows ? toSettings(settingsRows) : {};
  const today = sample && /^\d{4}-\d{2}-\d{2}$/.test(query.get('today') ?? '') ? query.get('today') : todayInIndia();
  renderCover(buildCoverModel(intuitionRows, batches, settings, today), root);
}
