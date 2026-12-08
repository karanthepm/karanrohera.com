import { PROGRAMS, FALLBACK_PHONES } from './config.js';
import { datesText, daysText } from './dates.js';
import { resolveProgramBatch, batchFromLocation } from './programs.js';
import { mapsUrl, loadProgramData, el } from './program-page.js';

// Karan's own WhatsApp texts, word for word. Trailing spaces, the double space after "Contact:",
// and the space before the comma in the Sahaj phone line are his and must stay.

const withLabel = (slot, text) => (slot.label ? `${slot.label} ${text}` : text);

function happinessText(heading, batch, phones) {
  return [
    `${heading} `,
    '',
    `📅${datesText(batch.firstDay, batch.lastDay)}`,
    '',
    `Day: ${daysText(batch.firstDay, batch.lastDay)}`,
    '',
    ...batch.slots.map((slot) => `🕐 ${slot.time} |Register at: ${slot.link}`),
    '',
    `📍${batch.venue}`,
    mapsUrl(batch),
    '',
    'Workshop Takeaways:',
    '1. Relax deeper with Meditation, Yoga and Breathwork.',
    '2. Boost energy levels.',
    '3. Improve quality of sleep.',
    '4. Weekly reconnect.',
    '5. Reduction in stress and anxiety levels.',
    '',
    `Contact:  ${phones.join(', ')}`,
  ].join('\n');
}

function sahajText(batch, phones) {
  return [
    'The Art of Living 🧘🏻‍♀🧘🏻‍♂SAHAJ SAMADHI PROGRAM!',
    `With ${batch.teachers}🌸`,
    '',
    'Sahaj means effortless, and Samadhi means deepest states of meditation, equanimity, peace and relaxation. ',
    '',
    'Benefits of Meditation:',
    '•  Calms the mind',
    '•  Overcome stress ',
    '•  Connects within',
    '•  Boosts immunity ',
    '•  Reduces anxiety',
    '•  Increases energy',
    '',
    `Date: ${datesText(batch.firstDay, batch.lastDay)} (${daysText(batch.firstDay, batch.lastDay)})`,
    '',
    ...batch.slots.map((slot) => `Time: ${withLabel(slot, slot.time)}`),
    '',
    `Venue: ${batch.venue} `,
    '',
    'Registration link: ',
    // A labelled slot's link is prefixed "Label: " so people can tell the links apart.
    ...batch.slots.map((slot) => (slot.label ? `${slot.label}: ${slot.link}` : slot.link)),
    '',
    `Happy to help: ${phones.join(' , ')}`,
  ].join('\n');
}

export function buildMessage(programKey, batch) {
  const phones = batch.phones?.length ? batch.phones : FALLBACK_PHONES;
  if (programKey === 'sahaj') return sahajText(batch, phones);
  const heading = programKey === 'youth'
    ? 'Art of Living Presents Offline YES!+ / HPY (Happiness Program for Youth)'
    : 'Art of Living Presents Offline Happiness Program';
  return happinessText(heading, batch, phones);
}

export function whatsappUrl(text) {
  return 'https://wa.me/?text=' + encodeURIComponent(text);
}

// Copy button action, shared with the update page. If the browser refuses, the text in `pre` is
// selected for a copy by hand. The outcome goes into `status`.
export async function copyMessage(text, pre, status) {
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = 'Copied ✓';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(pre);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = 'Could not copy automatically. The text is selected: copy it by hand.';
  }
}

export const SHARE_HINT = 'Open the message for a batch from the update page.';

// Browser entry for the share page (/<program>/share). Needs ?batch=<name>; ?data=sample works as on
// the program pages.
export async function startShare(root, programKey) {
  const query = new URLSearchParams(window.location.search);
  const name = batchFromLocation(window.location.pathname, window.location.search, PROGRAMS[programKey].path);
  root.replaceChildren();
  if (name === null) {
    root.append(el('p', 'intro', SHARE_HINT));
    return;
  }
  const { batches, today } = await loadProgramData(query);
  if (batches === null) {
    root.append(el('p', 'intro', 'Could not load the batches. Try again.'));
    return;
  }
  const found = resolveProgramBatch(batches, programKey, name, today);
  if (found.status !== 'running') {
    root.append(el('p', 'intro', SHARE_HINT));
    return;
  }
  const text = buildMessage(programKey, found.batch);
  const body = el('div', 'body');
  body.append(el('h4', '', `${PROGRAMS[programKey].name} · ${found.batch.batch}`));
  const pre = el('pre', 'message-text', text);
  const status = el('p', 'status', '');
  const copy = el('button', 'btn ghost', 'Copy');
  copy.type = 'button';
  copy.addEventListener('click', () => copyMessage(text, pre, status));
  const send = el('a', 'btn', 'Open in WhatsApp');
  send.href = whatsappUrl(text);
  send.target = '_blank';
  send.rel = 'noopener';
  const actions = el('div', 'actions');
  actions.append(copy, send);
  body.append(pre, actions, status);
  root.append(body);
}
