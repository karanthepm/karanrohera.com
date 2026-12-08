import { SHEET_CSV_URL } from './settings.js';
import { toConfig } from './sheet.js';
import { loadBatches, resolveBatch, featuredBatch, batchFromPath, todayInIndia } from './batches.js';
import { renderDecor } from './decor.js';
import { interestUrl } from '../../shared/js/interest.js';

const FALLBACK_MESSAGE = 'Program details are being updated. Please call the teacher.';
const ENDED_MESSAGE = 'This program has ended.';
const UNKNOWN_MESSAGE = "We couldn't find this program. Please check the link or call the teacher.";
const NONE_MESSAGE = 'New programs coming soon.';
// On the none / unknown / ended pages; never on the fallback (Sheet unreachable) page.
const INTEREST = { url: interestUrl('ip'), button: 'Register your interest' };

const CARDS = [
  {
    title: 'IP Juniors · Ages 5–8',
    timingKey: 'juniors_timing',
    buttons: [
      ['New student', 'link_juniors_new'],
      ['Repeater', 'link_juniors_repeat'],
    ],
  },
  {
    title: 'IP Kids & Utkarsh Yoga · Ages 8–13',
    timingKey: 'kids_timing',
    buttons: [
      ['New student', 'link_kids_new'],
      ['IP Kids repeater', 'link_kids_repeat'],
      ['Utkarsh Yoga repeater', 'link_utkarsh_repeat'],
    ],
  },
  {
    title: 'IP Teens & Medha Yoga · Ages 13–18',
    timingKey: 'teens_timing',
    buttons: [
      ['New student', 'link_teens_new'],
      ['IP Teens repeater', 'link_teens_repeat'],
      ['Medha Yoga repeater', 'link_medha_repeat'],
    ],
  },
];

export function isLink(value) {
  return /^https?:\/\/\S+$/i.test((value ?? '').trim());
}

export function toTel(phone) {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, '');
  return `tel:${trimmed.startsWith('+') ? '+' : ''}${digits}`;
}

function phonesOf(config) {
  return [config.phone_1, config.phone_2]
    .filter((p) => p)
    .map((p) => ({ display: p, tel: toTel(p) }));
}

export function buildPageModel(config) {
  // No usable data (Sheet unreachable, unpublished, or emptied) → fallback with the hard-coded numbers.
  if (!config || !config.phone_1 || !config.season_title) return { fallback: true, message: FALLBACK_MESSAGE };

  const phones = phonesOf(config);
  const contactHref = phones[0]?.tel ?? '#contact';

  return {
    fallback: false,
    season: config.season,
    heading: `${config.season_title} Intuition Process for Kids and Teens`,
    venue: config.venue,
    dates: config.dates,
    teachers: config.teachers,
    phones,
    cards: CARDS.map((card) => ({
      title: card.title,
      timing: config[card.timingKey],
      buttons: card.buttons.map(([label, key]) =>
        isLink(config[key])
          ? { label, href: config[key].trim(), isContact: false }
          : { label: 'Contact the teacher', href: contactHref, isContact: true },
      ),
    })),
  };
}

// Decides what one page shows. A page only ever carries the one batch its link names
// (or the batch Karan marked for the main link) — never a list or another batch's details.
// asked = the batch name from the address (batchFromPath); null or '' = the main link.
export function resolvePageModel(batches, asked, today) {
  if (!batches) return { kind: 'fallback', ...buildPageModel(null) };

  let batch;
  if (!asked) {
    batch = featuredBatch(batches, today);
    if (!batch) return { kind: 'none', message: NONE_MESSAGE, phones: [], interest: { ...INTEREST } };
  } else {
    const found = resolveBatch(batches, asked, today);
    if (found.status === 'unknown') return { kind: 'unknown', message: UNKNOWN_MESSAGE, phones: [], interest: { ...INTEREST } };
    if (found.status === 'ended') {
      return { kind: 'ended', message: ENDED_MESSAGE, phones: phonesOf(found.batch), interest: { ...INTEREST } };
    }
    batch = found.batch;
  }

  const model = buildPageModel(batch);
  if (model.fallback) return { kind: 'fallback', ...model };
  return { kind: 'batch', batchName: batch.batch, ...model };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderPage(model, root) {
  root.replaceChildren();
  if (model.fallback || (model.kind && model.kind !== 'batch')) {
    root.append(el('p', 'fallback', model.message));
    if (model.interest) {
      const box = el('div', 'interest');
      const link = el('a', 'btn primary', model.interest.button);
      link.href = model.interest.url;
      link.target = '_blank';
      link.rel = 'noopener';
      box.append(link);
      root.append(box);
    }
    // An ended batch shows its own teachers' numbers; every other empty state uses the fixed numbers.
    if (model.phones?.length) root.append(phonesFooter(model.phones, '', 'Call '));
    else document.getElementById('fallback-contact')?.removeAttribute('hidden');
    return;
  }
  document.body.dataset.season = model.season.toLowerCase();
  const layer = document.getElementById('decor');
  if (layer) renderDecor(model.season, layer);

  root.append(el('h1', 'heading', model.heading));
  root.append(el('p', 'meta', model.venue));
  root.append(el('p', 'meta dates', model.dates));

  for (const card of model.cards) {
    const section = el('section', 'card');
    section.append(el('h2', 'card-title', card.title));
    if (card.timing) section.append(el('p', 'card-timing', card.timing));
    const row = el('div', 'buttons');
    card.buttons.forEach((button, index) => {
      const kind = button.isContact ? 'btn contact' : index === 0 ? 'btn primary' : 'btn outline';
      const link = el('a', kind, button.label);
      link.href = button.href;
      if (!button.isContact) link.rel = 'noopener';
      row.append(link);
    });
    section.append(row);
    root.append(section);
  }

  root.append(phonesFooter(model.phones, model.teachers));
}

function phonesFooter(phones, teachers, lead = '') {
  const contact = el('footer', 'contact');
  contact.id = 'contact';
  if (teachers) contact.append(el('p', 'teachers', teachers));
  const numbers = el('p', 'phones');
  if (lead) numbers.append(lead);
  phones.forEach((phone, index) => {
    if (index > 0) numbers.append(' | ');
    const link = el('a', '', phone.display);
    link.href = phone.tel;
    numbers.append(link);
  });
  contact.append(numbers);
  return contact;
}

const SAMPLES = { sample: '/aol/ip/sample/sample-data.csv', sample11: '/aol/ip/sample/sample-data-v1.1.csv' };

// Browser entry. /aol/ip/<name> (or the old ?batch=<name>) picks the batch.
// Previews: ?data=sample|sample11 reads a sample file;
// ?season=<name> previews a look; ?today=YYYY-MM-DD (sample data only) previews another day.
export async function startPage(root) {
  const params = new URLSearchParams(location.search);
  const sample = SAMPLES[params.get('data')];
  const batches = await loadBatches(sample ?? SHEET_CSV_URL);
  const previewDay = sample && /^\d{4}-\d{2}-\d{2}$/.test(params.get('today') ?? '') ? params.get('today') : null;
  const asked = batchFromPath(location.pathname, location.search);
  const model = resolvePageModel(batches, asked, previewDay ?? todayInIndia());
  if (model.kind === 'batch' && params.get('season')) {
    model.season = toConfig([['season_look', '', params.get('season')]]).season;
  }
  renderPage(model, root);
}
