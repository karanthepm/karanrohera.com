import {
  PROGRAMS, INTEREST_FORM_URL, FALLBACK_PHONES, PROGRAMS_CSV_URL, SETTINGS_CSV_URL,
} from './config.js';
import { datesText, daysText, todayInIndia } from './dates.js';
import { fetchRows } from './csv.js';
import {
  toProgramBatches, toSettings, upcomingFor, resolveProgramBatch,
} from './programs.js';

// ---- Model builders: pure, no DOM ----

// Settings sheet row wins; a blank cell keeps the built-in default.
export function programSettings(programKey, settings) {
  const row = settings?.[programKey];
  return {
    forLine: row?.forLine || PROGRAMS[programKey].forLine,
    interestForm: row?.interestForm || INTEREST_FORM_URL,
  };
}

export function mapsUrl(batch) {
  return batch.mapsLink || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(batch.venue)}`;
}

const phonesOf = (batch) => (batch?.phones?.length ? batch.phones : FALLBACK_PHONES);

export function buildListModel(programKey, batches, settings, today) {
  const program = PROGRAMS[programKey];
  const { forLine, interestForm } = programSettings(programKey, settings);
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
      detailsHref: `${program.path}?batch=${encodeURIComponent(b.batch)}`,
    })),
    phones: phonesOf(upcoming[0]),
  };
  if (program.interest) model.interest = { url: interestForm, primary: upcoming.length === 0 };
  return model;
}

export function buildBatchModel(programKey, batches, settings, name, today) {
  const program = PROGRAMS[programKey];
  const { forLine, interestForm } = programSettings(programKey, settings);
  const found = resolveProgramBatch(batches ?? [], programKey, name, today);
  if (found.status === 'unknown') {
    return { kind: 'unknown', program: programKey, forLine, message: "We couldn't find this program.", phones: FALLBACK_PHONES };
  }
  const b = found.batch;
  if (found.status === 'ended') {
    return { kind: 'ended', program: programKey, forLine, message: 'This program has ended.', phones: phonesOf(b) };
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
  if (program.interest) model.interest = { url: interestForm, primary: false };
  return model;
}

// ---- Rendering: DOM built with textContent only (Sheet text is untrusted) ----

// Sheet links: web links only. A bare host (tiny.cc/x) gets https://; other schemes (javascript:, data:) become "#".
function safeHref(url) {
  if (/^https?:\/\//i.test(url) || url.startsWith('/')) return url;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return '#';
  return `https://${url}`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function link(className, text, href, newTab) {
  const a = el('a', className, text);
  a.href = safeHref(href);
  if (newTab) {
    a.target = '_blank';
    a.rel = 'noopener';
  }
  return a;
}

function renderHero(model) {
  const hero = el('div', 'hero');
  if (model.program === 'yesplus') {
    hero.append(el('p', 'mark', 'YES!+'));
    hero.append(el('p', 'fullname', PROGRAMS.yesplus.name));
    hero.append(el('p', 'sub', PROGRAMS.yesplus.fullName));
    hero.append(el('p', 'who', model.forLine));
  } else {
    hero.append(el('p', 'title', PROGRAMS[model.program].name));
    hero.append(el('p', 'who', model.forLine));
  }
  return hero;
}

function renderPhones(phones) {
  const box = el('p', 'contact', 'Call ');
  phones.forEach((phone, i) => {
    if (i > 0) box.append(' | ');
    const a = el('a', '', phone);
    a.href = `tel:${phone.replace(/[^\d+]/g, '')}`;
    box.append(a);
  });
  return box;
}

function renderInterest(interest) {
  const box = el('div', 'interest');
  box.append(el('p', '', interest.primary
    ? 'No dates yet. Tell us you are interested and we will call you.'
    : 'Cannot make these dates? Tell us you are interested.'));
  const cls = interest.primary ? 'btn' : 'btn ghost';
  box.append(link(cls, "I'm interested", interest.url, true));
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
  } else {
    frag.append(el('p', 'intro', model.interest
      ? 'No dates are announced right now.'
      : 'No programs are scheduled right now. Please call to find out the next dates.'));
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
  const [first, ...rest] = model.venue.split(',');
  const venue = el('p', 'venue');
  venue.append(el('strong', '', first.trim()));
  if (rest.length > 0) venue.append(rest.join(',').trim());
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
  if (model.healthNote) body.append(el('p', 'health', model.healthNote));
  body.append(renderVenue(model));
  if (model.doLine) body.append(el('h4', '', "What you'll do"), el('p', 'doing', model.doLine));
  body.append(el('h4', '', "What you'll take away"));
  const list = el('ul');
  for (const item of model.takeaways) list.append(el('li', '', item));
  body.append(list);
  if (model.interest) body.append(renderInterest(model.interest));
  frag.append(body, renderPhones(model.phones));
  return frag;
}

function renderMessage(model) {
  const frag = document.createDocumentFragment();
  frag.append(renderHero(model));
  const body = el('div', 'body');
  body.append(el('p', 'when', model.message));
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

export async function startProgramPage(root, programKey) {
  const query = new URLSearchParams(window.location.search);
  const sample = query.get('data') === 'sample';
  const programsRows = await load(sample ? '/shared/sample/programs.csv' : PROGRAMS_CSV_URL);
  const settingsRows = await load(sample ? '/shared/sample/settings.csv' : SETTINGS_CSV_URL);
  const batches = programsRows ? toProgramBatches(programsRows) : null;
  const settings = settingsRows ? toSettings(settingsRows) : {};
  const today = sample && /^\d{4}-\d{2}-\d{2}$/.test(query.get('today') ?? '') ? query.get('today') : todayInIndia();
  const name = query.get('batch');
  const model = name === null
    ? buildListModel(programKey, batches, settings, today)
    : buildBatchModel(programKey, batches, settings, name, today);
  renderProgramPage(model, root);
}
