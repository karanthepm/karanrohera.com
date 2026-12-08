import {
  PROGRAMS, FALLBACK_PHONES, PROGRAMS_CSV_URL, SETTINGS_CSV_URL,
} from './config.js';
import { interestUrl } from './interest.js';
import { datesText, daysText, todayInIndia } from './dates.js';
import { fetchRows } from './csv.js';
import {
  toProgramBatches, toSettings, upcomingFor, resolveProgramBatch, batchFromLocation,
} from './programs.js';

// ---- Model builders: pure, no DOM ----

// Settings sheet row wins; a blank cell keeps the built-in default.
// interestForm is only the Settings override ('' when blank); pass it to interestUrl.
export function programSettings(programKey, settings) {
  const row = settings?.[programKey];
  return {
    forLine: row?.forLine || PROGRAMS[programKey].forLine,
    interestForm: row?.interestForm || '',
  };
}

export function mapsUrl(batch) {
  return batch.mapsLink || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(batch.venue)}`;
}

export const COMING_SOON = 'New dates coming soon.';

export function interestModel(url, primary) {
  return primary
    ? { url, primary, text: COMING_SOON, button: 'Register your interest' }
    : {
      url, primary, title: "Can't make these dates?", button: 'Register your interest',
      text: "Register your interest and we'll tell you about the next one.",
    };
}

const phonesOf = (batch) => (batch?.phones?.length ? batch.phones : FALLBACK_PHONES);

// batches === null means the Sheet was unreachable: hp and sahaj then show the
// coming-soon line only (no interest box); youth keeps its interest box.
export function buildListModel(programKey, batches, settings, today) {
  const program = PROGRAMS[programKey];
  const { forLine, interestForm } = programSettings(programKey, settings);
  const formUrl = interestUrl(programKey, interestForm);
  const upcoming = upcomingFor(batches ?? [], programKey, today);
  const model = {
    kind: 'list',
    program: programKey,
    forLine,
    cards: upcoming.map((b) => ({
      dates: datesText(b.firstDay, b.lastDay),
      days: daysText(b.firstDay, b.lastDay),
      venue: b.venue,
      slots: b.slots,
      detailsHref: `${program.path}${encodeURIComponent(b.batch)}`,
    })),
    phones: FALLBACK_PHONES,
  };
  if (program.interest) {
    // youth: primary box when empty, the secondary "Can't make these dates?" box under batches.
    model.interest = interestModel(formUrl, upcoming.length === 0);
  } else if (upcoming.length === 0) {
    if (batches === null) model.emptyText = COMING_SOON;
    else model.interest = interestModel(formUrl, true);
  }
  return model;
}

export function buildBatchModel(programKey, batches, settings, name, today) {
  const program = PROGRAMS[programKey];
  const { forLine, interestForm } = programSettings(programKey, settings);
  const formUrl = interestUrl(programKey, interestForm);
  const found = resolveProgramBatch(batches ?? [], programKey, name, today);
  if (found.status === 'unknown') {
    return {
      kind: 'unknown', program: programKey, forLine, message: "We couldn't find this program. Please check the link or call the teacher.",
      phones: FALLBACK_PHONES, interest: interestModel(formUrl, true),
    };
  }
  const b = found.batch;
  if (found.status === 'ended') {
    return {
      kind: 'ended', program: programKey, forLine, message: 'This program has ended.',
      phones: phonesOf(b), interest: interestModel(formUrl, true),
    };
  }
  const model = {
    kind: 'batch',
    program: programKey,
    name: b.batch,
    forLine,
    dates: datesText(b.firstDay, b.lastDay),
    days: daysText(b.firstDay, b.lastDay),
    slots: b.slots,
    venue: b.venue,
    mapsUrl: mapsUrl(b),
    doLine: program.doLine,
    takeaways: program.takeaways,
    phones: phonesOf(b),
  };
  if (program.healthNote) model.healthNote = program.healthNote;
  if (program.interest) model.interest = interestModel(formUrl, false);
  return model;
}

// A failed programs fetch (batches null) shows the coming-soon list, even on a batch link.
export function pageModel(programKey, batches, settings, name, today) {
  return name === null || batches === null
    ? buildListModel(programKey, batches, settings, today)
    : buildBatchModel(programKey, batches, settings, name, today);
}

// ---- Rendering: DOM built with textContent only (Sheet text is untrusted) ----

// Sheet links: web links and this site's own /paths only. A bare host (tiny.cc/x) gets https://.
// Other schemes (javascript:, data:) and protocol-relative links (//host) become "#". Browsers drop tabs
// and newlines from a link and read "\" as "/", so those are checked as such.
export function safeHref(url) {
  const value = url.trim().replace(/[\t\n\r]/g, '');
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('/')) return /^\/[/\\]/.test(value) ? '#' : value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return '#';
  return `https://${value}`;
}

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function link(className, text, href, newTab) {
  const a = el('a', className, text);
  a.href = safeHref(href);
  if (newTab) {
    a.target = '_blank';
    a.rel = 'noopener';
  }
  return a;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function renderRipples() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'ripples');
  svg.setAttribute('width', '200');
  svg.setAttribute('height', '40');
  svg.setAttribute('viewBox', '0 0 200 40');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  const rings = [[6, 2.2, null, 1], [26, 7, '#E4E0FA', 0.9], [52, 10, '#E4E0FA', 0.6], [86, 12, '#E4E0FA', 0.35]];
  for (const [rx, ry, stroke, opacity] of rings) {
    const e = document.createElementNS(SVG_NS, 'ellipse');
    e.setAttribute('cx', '100');
    e.setAttribute('cy', '28');
    e.setAttribute('rx', String(rx));
    e.setAttribute('ry', String(ry));
    if (stroke) {
      e.setAttribute('stroke', stroke);
      e.setAttribute('stroke-opacity', String(opacity));
    } else {
      e.setAttribute('fill', '#F3F0FF');
    }
    svg.append(e);
  }
  return svg;
}

function renderHero(model) {
  const hero = el('div', 'hero');
  if (model.program === 'youth') {
    hero.append(el('p', 'mark', 'YES!+'));
    hero.append(el('p', 'fullname', PROGRAMS.youth.name));
    hero.append(el('p', 'sub', PROGRAMS.youth.fullName));
    hero.append(el('p', 'who', model.forLine));
  } else {
    if (model.program === 'sahaj') hero.append(renderRipples());
    hero.append(el('p', 'title', PROGRAMS[model.program].name));
    hero.append(el('p', 'who', model.forLine));
  }
  return hero;
}

export function renderPhones(phones) {
  const box = el('p', 'contact', 'Call ');
  phones.forEach((phone, i) => {
    if (i > 0) box.append(' | ');
    const a = el('a', '', phone);
    a.href = `tel:${phone.replace(/[^\d+]/g, '')}`;
    box.append(a);
  });
  return box;
}

export function renderInterest(interest) {
  const box = el('div', 'interest');
  const text = el('div');
  if (interest.title) text.append(el('p', '', interest.title));
  text.append(el('p', '', interest.text));
  box.append(text, link(interest.primary ? 'btn' : 'btn ghost', interest.button, interest.url, true));
  return box;
}

function renderCard(card) {
  const box = el('div', 'prog');
  box.append(el('p', 'when', card.dates), el('p', 'days', card.days), el('p', 'place', card.venue));
  const times = el('div', 'times');
  for (const slot of card.slots) {
    const row = el('div', 'row');
    row.append(el('p', 'time', slot.time), link('btn', 'Register', slot.link, true));
    times.append(row);
  }
  box.append(times, link('details', 'Full details', card.detailsHref, false));
  return box;
}

function renderList(model) {
  const frag = document.createDocumentFragment();
  frag.append(renderHero(model));
  if (model.cards.length > 0) {
    frag.append(el('p', 'intro', 'Upcoming programs. Pick the dates and time that suit you.'));
    for (const card of model.cards) frag.append(renderCard(card));
  } else if (model.emptyText) {
    frag.append(el('p', 'intro', model.emptyText));
  }
  if (model.interest) {
    const wrap = el('div', 'body');
    wrap.append(renderInterest(model.interest));
    frag.append(wrap);
  }
  frag.append(renderPhones(model.phones));
  return frag;
}

function renderVenue(model) {
  const venue = el('p', 'venue', model.venue);
  venue.append(document.createElement('br'), link('maplink', 'Open in Maps', model.mapsUrl, true));
  return venue;
}

function renderBatch(model) {
  const frag = document.createDocumentFragment();
  frag.append(renderHero(model));
  const body = el('div', 'body');
  body.append(el('p', 'when', model.dates), el('p', 'days', model.days));
  if (model.slots.length > 1) body.append(el('p', 'pick-note', 'Choose one time:'));
  for (const slot of model.slots) {
    const box = el('div', 'slot');
    const text = el('div');
    if (slot.label) text.append(el('p', 'lbl', slot.label));
    text.append(el('p', 'time', slot.time));
    box.append(text, link('btn', 'Register', slot.link, true));
    body.append(box);
  }
  if (model.interest) body.append(renderInterest(model.interest));
  if (model.healthNote) body.append(el('p', 'health', model.healthNote));
  body.append(renderVenue(model));
  if (model.doLine) body.append(el('h4', '', "What you'll do"), el('p', 'doing', model.doLine));
  body.append(el('h4', '', "What you'll take away"));
  const list = el('ul');
  for (const item of model.takeaways) list.append(el('li', '', item));
  body.append(list);
  frag.append(body, renderPhones(model.phones));
  return frag;
}

function renderMessage(model) {
  const frag = document.createDocumentFragment();
  frag.append(renderHero(model));
  const body = el('div', 'body');
  body.append(el('p', 'when', model.message));
  if (model.interest) body.append(renderInterest(model.interest));
  frag.append(body, renderPhones(model.phones));
  return frag;
}

export function renderProgramPage(model, root) {
  const content = model.kind === 'list' ? renderList(model)
    : model.kind === 'batch' ? renderBatch(model) : renderMessage(model);
  root.replaceChildren(content);
  const fallback = document.getElementById('fallback-contact');
  if (fallback) fallback.hidden = true;
}

// ---- Page start ----

const load = (url) => (url === '' ? Promise.resolve(null) : fetchRows(url));

// Shared by the program page and the share page. batches is null when the programs fetch fails.
export async function loadProgramData(query) {
  const sample = query.get('data') === 'sample';
  const [programsRows, settingsRows] = await Promise.all([
    load(sample ? '/aol/shared/sample/programs.csv' : PROGRAMS_CSV_URL),
    load(sample ? '/aol/shared/sample/settings.csv' : SETTINGS_CSV_URL),
  ]);
  const batches = programsRows ? toProgramBatches(programsRows) : null;
  const settings = settingsRows ? toSettings(settingsRows) : {};
  const today = sample && /^\d{4}-\d{2}-\d{2}$/.test(query.get('today') ?? '') ? query.get('today') : todayInIndia();
  return { batches, settings, today };
}

export async function startProgramPage(root, programKey) {
  const query = new URLSearchParams(window.location.search);
  const { batches, settings, today } = await loadProgramData(query);
  const name = batchFromLocation(window.location.pathname, window.location.search, PROGRAMS[programKey].path);
  const model = pageModel(programKey, batches, settings, name, today);
  renderProgramPage(model, root);
}
