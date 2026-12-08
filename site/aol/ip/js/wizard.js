import { FIELDS, SEASONS, SAVE_URL, BATCH_COLUMNS, SITE_BASE } from './settings.js';
import { parseCsv, toConfig } from './sheet.js';
import { isLink } from './page.js';
import {
  toBatches, isRunning, nameError, normaliseName, canReopen, todayInIndia, addDays,
} from './batches.js';

export const LABELS = {
  season_look: 'Season look',
  season_title: 'Season title (e.g. Winter Vacations Special)',
  area: 'Area (e.g. North Delhi)',
  teachers: 'Teacher name(s)',
  dates: 'Dates',
  last_day: 'Last day of the program',
  message_time: 'Time line for WhatsApp (e.g. 10 AM onwards)',
  venue: 'Venue (full address)',
  juniors_timing: 'IP Juniors (5–8) timing',
  kids_timing: 'IP Kids & Utkarsh Yoga (8–13) timing',
  teens_timing: 'IP Teens & Medha Yoga (13–18) timing',
  link_juniors_new: 'IP Juniors new student link',
  link_juniors_repeat: 'IP Juniors repeater link',
  link_kids_new: 'IP Kids new student link',
  link_kids_repeat: 'IP Kids repeater link',
  link_utkarsh_repeat: 'Utkarsh Yoga repeater link',
  link_teens_new: 'IP Teens new student link',
  link_teens_repeat: 'IP Teens repeater link',
  link_medha_repeat: 'Medha Yoga repeater link',
  phone_1: 'Phone 1',
  phone_2: 'Phone 2 (optional)',
};

export const WIZARD_STEPS = [
  { title: 'Batch details', keys: ['season_look', 'season_title', 'area', 'teachers', 'dates', 'message_time', 'venue'] },
  { title: 'Timings', keys: ['juniors_timing', 'kids_timing', 'teens_timing'] },
  { title: 'Registration links', keys: FIELDS.map((f) => f.key).filter((k) => k.startsWith('link_')) },
  { title: 'Contacts', keys: ['phone_1', 'phone_2'] },
];

// The detail steps for adding or editing a batch: the last day sits right after the dates,
// and a new batch chose its look on its own step, so the look is not asked again.
export function stepsFor({ isNew }) {
  return WIZARD_STEPS.map((step, i) => {
    if (i !== 0) return step;
    const keys = step.keys.filter((k) => !(isNew && k === 'season_look'));
    keys.splice(keys.indexOf('dates') + 1, 0, 'last_day');
    return { ...step, keys };
  });
}

// Everything a batch row holds that the wizard may send.
const EDITABLE_KEYS = [...FIELDS.map((f) => f.key), 'last_day', 'show_on_main'];

function shortLabel(key) {
  return LABELS[key].replace(/ \(.*\)$/, '');
}

export function warningsFor(values) {
  const warnings = [];
  for (const { key, required } of FIELDS) {
    const value = (values[key] ?? '').trim();
    const isLinkField = key.startsWith('link_');
    if (value === '' && required) {
      warnings.push(
        isLinkField
          ? `${shortLabel(key)} is empty — parents will see "Contact the teacher"`
          : `${shortLabel(key)} is empty`,
      );
    } else if (value !== '' && isLinkField && !isLink(value)) {
      warnings.push(`${shortLabel(key)} is not a web link — parents will see "Contact the teacher"`);
    }
  }
  return warnings;
}

const isIsoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');

// Things that must be right before saving (warnings above may still be saved).
export function saveBlocker(values, { isNew, batches, today }) {
  if (isNew) {
    const problem = nameError(values.batch ?? '', batches, today, { isNew: true });
    if (problem) return problem;
    if (!canLeaveLookStep(values)) return 'Please choose a look.';
  }
  if (!isIsoDate(values.last_day)) return 'Please choose the last day of the program.';
  if (isNew && values.last_day < today) return "This last day has already passed. Pick the program's real last day.";
  return null;
}

export function cleanValues(values) {
  const clean = {};
  for (const key of ['batch', ...EDITABLE_KEYS]) {
    if (key in values) clean[key] = String(values[key] ?? '').trim();
  }
  return clean;
}

// Only the fields Karan actually changed are sent, so a stale pre-fill can't overwrite newer values.
export function changedValues(loaded, current) {
  const changed = {};
  for (const key of EDITABLE_KEYS) {
    const now = String(current[key] ?? '').trim();
    if (now !== String(loaded[key] ?? '').trim()) changed[key] = now;
  }
  return changed;
}

// The save script's update body for an edit of the running batch oldName (null when nothing changed).
// newName is sent normalised, as the link preview shows it, and only when that differs from oldName.
// values come from changedValues, which never includes batch: the name changes only through newName.
// Twin of editRequest in site/aol/shared/js/update.js (kept apart on purpose).
export function ipEditRequest(loaded, oldName, newName, values) {
  const changes = changedValues(loaded, values);
  const name = normaliseName(newName ?? '');
  const renamed = name !== oldName;
  if (!renamed && Object.keys(changes).length === 0) return null;
  const body = { action: 'update', batch: oldName, values: changes };
  if (renamed) body.newName = name;
  return body;
}

// Save-script Version 4 (the rollback) ignores newName and still replies ok, so a rename counts only
// when the reply names the new batch. A body without newName has nothing to confirm.
// Twin of renameConfirmed in site/aol/shared/js/update.js (kept apart on purpose).
export function renameConfirmedIp(body, reply) {
  return !body.newName || reply.batch === body.newName;
}

export const RENAME_NOT_APPLIED_IP = 'The link name was not changed — the save script is out of date. '
  + 'Your other changes may have been saved; reload to check.';

// The link-name step's error. Editing and keeping the batch's own name is not checked at all
// (as the adult update page); any other name is, and a new name must not be used by a running batch.
export function nameStepError(name, { isNew, oldName }, batches, today) {
  if (!isNew && name === oldName) return null;
  return nameError(name, batches, today, { isNew: true });
}

// Shown on the page (never a browser dialog) before a rename is saved.
export function renameWarningIp(oldName) {
  return `The old link ${SITE_BASE}/${oldName} will stop working. `
    + "Anyone you've already sent it to will see 'couldn't find'. Rename anyway?";
}

// ---- Batches in the wizard ----

// The save script's list (one object per row) → batches, using the same rules as the pages.
export function rowsToBatches(rows) {
  return toBatches([BATCH_COLUMNS, ...rows.map((r) => BATCH_COLUMNS.map((k) => String(r[k] ?? '')))]);
}

// A new batch's starting values: a copy of the chosen batch (or blank), with its own name,
// last day, main-link switch and look left for Karan to choose.
export function draftFrom(source) {
  const draft = {};
  for (const { key } of FIELDS) draft[key] = source ? String(source[key] ?? '') : '';
  return { ...draft, season_look: '', batch: '', last_day: '', show_on_main: '' };
}

function valuesOf(batch) {
  const values = {};
  for (const { key } of FIELDS) values[key] = batch[key] ?? '';
  return { ...values, last_day: batch.lastDay, show_on_main: batch.showOnMain ? 'TRUE' : '' };
}

// Every batch, newest first (a later row wins a tie, as rows are added in order).
export function sourceChoices(batches) {
  return batches
    .map((batch, index) => ({ batch, index }))
    .sort((a, b) => (a.batch.createdAt > b.batch.createdAt ? -1 : a.batch.createdAt < b.batch.createdAt ? 1 : b.index - a.index))
    .map(({ batch }) => batch);
}

export function canLeaveLookStep(draft) {
  return SEASONS.includes(draft.season_look);
}

// ---- Last day suggested from the free-text dates ----

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])\\.?';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)';
const YEAR = '(?:,?\\s*(\\d{4}))?';
const DAY_MONTH = new RegExp(`(?<!\\d)${DAY}\\s*(?:of\\s+)?${MONTH}${YEAR}`, 'gi'); // 3rd Jan 2027
const MONTH_DAY = new RegExp(`(?<![a-z])${MONTH}\\s+${DAY}${YEAR}`, 'gi'); // Jan 3, 2027

function isoDate(year, monthIndex, day) {
  const date = new Date(Date.UTC(year, monthIndex, day));
  return date.getUTCMonth() === monthIndex && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : '';
}

// Reads the LAST date written in the dates text ("31st Dec 2026 to 3rd Jan 2027" → 2027-01-03).
// A date without a year takes the first such date on or after the date written before it
// (or, for the first one, on or after a month ago) — so "Dec 31 – Jan 3" ends in the new year.
// Returns '' when no date can be read; Karan always checks the suggestion.
export function suggestLastDay(datesText, today) {
  const mentions = [];
  for (const m of (datesText ?? '').matchAll(DAY_MONTH)) {
    mentions.push({ at: m.index, day: Number(m[1]), month: m[2], year: m[3] });
  }
  for (const m of (datesText ?? '').matchAll(MONTH_DAY)) {
    mentions.push({ at: m.index, day: Number(m[2]), month: m[1], year: m[3] });
  }
  mentions.sort((a, b) => a.at - b.at);

  let ref = addDays(today, -30);
  let last = '';
  for (const m of mentions) {
    const month = MONTHS.indexOf(m.month.slice(0, 3).toLowerCase());
    let date;
    if (m.year) {
      date = isoDate(Number(m.year), month, m.day);
    } else {
      const year = Number(ref.slice(0, 4));
      date = isoDate(year, month, m.day);
      if (date && date < ref) date = isoDate(year + 1, month, m.day);
    }
    last = date;
    if (date) ref = date;
  }
  return last;
}

// What the last-day box should hold after the dates text changes (until Karan sets the last day
// himself). Editing matters as much as adding: a postponed batch must not end on its old last day.
export function lastDayAfterDatesChange({ isNew, current, dates, today }) {
  const suggestion = suggestLastDay(dates, today);
  if (suggestion) {
    return { value: suggestion, hint: isNew ? 'Suggested from the dates — check it.' : 'Dates changed — last day updated, check it.' };
  }
  if (isNew) return { value: '', hint: 'Pick the last day of the program.' };
  return { value: current, hint: 'Dates changed — please check the last day.' };
}

// ---- Talking to the save script ----

const NETWORK_ERROR = 'Could not reach Google. Check your internet and try again.';

// body = { passcode, action, batch?, values? }. Returns the script's reply, or { ok: false, error }.
export async function callScript(url, body, fetchFn = fetch) {
  let text;
  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    text = await response.text();
  } catch {
    return { ok: false, error: NETWORK_ERROR };
  }
  let reply;
  try {
    reply = JSON.parse(text);
  } catch {
    reply = null;
  }
  if (!reply || typeof reply !== 'object') {
    return { ok: false, error: 'Google sent an unexpected reply. Try again in a minute.' };
  }
  return reply.ok ? reply : { ok: false, error: reply.error || 'Save failed.' };
}

// ---- Recent save (shown on the share page while Google's published copy catches up) ----

// Google caches the published CSV for ~5 minutes. A save for the same batch from the last
// 10 minutes is overlaid on what the Sheet returns.
const RECENT_MS = 10 * 60 * 1000;
export function applyRecentSave(batch, saved, now) {
  if (!batch || !saved || !saved.values || saved.batch !== batch.batch || now - saved.at > RECENT_MS) return batch;
  const rows = FIELDS.map(({ key }) => [key, '', key in saved.values ? saved.values[key] : batch[key]]);
  return { ...batch, ...toConfig(rows) };
}

// A batch created or reopened in the last 10 minutes is not in Google's published copy yet.
// The wizard saved its full row on this phone; add it as the newest batch so the share page finds it.
export function withRecentBatch(batches, saved, now) {
  if (!batches || !saved || !saved.full || !saved.values || !saved.batch || now - saved.at > RECENT_MS) return batches;
  const [recent] = rowsToBatches([{ ...saved.values, batch: saved.batch, ended: '', show_on_main: '', created_at: '9999' }]);
  return [...batches, recent];
}

const RECENT_KEY = 'ip-recent-save';
export function readRecentSave() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || 'null');
  } catch {
    return null;
  }
}
function forgetRecentSave(batchName) {
  try {
    if (readRecentSave()?.batch === batchName) localStorage.removeItem(RECENT_KEY);
  } catch {
    /* storage unavailable: nothing to forget */
  }
}

// full = values is the batch's whole row (a new or reopened batch), not just the changed fields.
function writeRecentSave(batchName, values, { full = false } = {}) {
  try {
    const previous = readRecentSave();
    const sameBatch = previous && previous.batch === batchName && Date.now() - previous.at <= RECENT_MS;
    const merged = sameBatch ? { ...previous.values, ...values } : values;
    const record = { at: Date.now(), batch: batchName, full: full || Boolean(sameBatch && previous.full), values: merged };
    localStorage.setItem(RECENT_KEY, JSON.stringify(record));
  } catch {
    /* storage unavailable: share page falls back to the Sheet */
  }
}

// After a rename, Google's published copy still has the old name for a few minutes. The old name's
// save is dropped, and the batch's whole row is saved under the new name, so the share page finds it.
export function rememberRename(oldName, newName, values) {
  forgetRecentSave(oldName);
  writeRecentSave(newName, values, { full: true });
}

// ---------- Browser UI for /aol/ip/update ----------

const PASSCODE_KEY = 'ip-wizard-passcode';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, kind, onClick) {
  const node = el('button', `btn ${kind}`, label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function linkButton(label, href) {
  const node = el('a', 'btn outline', label);
  node.href = href;
  return node;
}

function inputFor(key, value, onChange) {
  const label = el('label', 'field', LABELS[key]);
  let input;
  if (key === 'season_look') {
    input = document.createElement('select');
    for (const season of SEASONS) {
      const option = el('option', '', season);
      option.value = season;
      input.append(option);
    }
    input.value = SEASONS.includes(value) ? value : 'Winter';
  } else {
    input = document.createElement('input');
    input.type = key === 'last_day' ? 'date' : key.startsWith('link_') ? 'url' : 'text';
    if (key.startsWith('phone_')) input.inputMode = 'tel';
    input.value = value;
    input.autocomplete = 'off';
  }
  input.addEventListener('input', () => onChange(input.value));
  input.addEventListener('change', () => onChange(input.value));
  label.append(input);
  return { label, input };
}

function choiceList(name, options, selected, onPick) {
  const panel = el('div', 'panel');
  for (const option of options) {
    const label = el('label', 'field choice');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = name;
    radio.value = option.value;
    radio.checked = option.value === selected;
    radio.addEventListener('change', () => onPick(option.value));
    label.append(radio, document.createTextNode(` ${option.text}`));
    panel.append(label);
  }
  return panel;
}

function readRemembered() {
  try {
    return localStorage.getItem(PASSCODE_KEY) || '';
  } catch {
    return '';
  }
}

function remember(passcode, keep) {
  try {
    if (keep) localStorage.setItem(PASSCODE_KEY, passcode);
    else localStorage.removeItem(PASSCODE_KEY);
  } catch {
    /* storage unavailable: nothing to remember */
  }
}

const SAMPLE_ROWS_URL = '/aol/ip/sample/sample-data-v1.1.csv';

// 'mock' = pretend script over the sample file; 'blocked' = any other data parameter (the real
// script must never be called); 'real' = no data parameter. As modeFor in site/aol/shared/js/update.js.
export function wizardMode(params) {
  if (!params.has('data')) return 'real';
  return params.get('data') === 'sample11' && params.get('mock') === '1' ? 'mock' : 'blocked';
}

// Browser entry. No data parameter = the real save script. Dev preview only (not linked anywhere):
// ?data=sample11&mock=1 uses a pretend save script over the sample file; add &today=YYYY-MM-DD to
// preview another day. Any other data parameter is blocked, so sample data never reaches the real script.
export async function startWizard(root) {
  const params = new URLSearchParams(location.search);
  const mode = wizardMode(params);
  if (mode === 'blocked') {
    root.replaceChildren(el('p', 'status error', 'Sample data needs &mock=1 in the address.'));
    return;
  }
  const mock = mode === 'mock';
  const today = mock && isIsoDate(params.get('today')) ? params.get('today') : todayInIndia();
  // The pages a mock run links to read the same sample file.
  const sampleData = mock ? 'data=sample11' : '';

  let send;
  if (mock) {
    const { createMockScript } = await import('./wizard-mock.js');
    const [headers, ...lines] = parseCsv(await (await fetch(SAMPLE_ROWS_URL)).text());
    send = createMockScript(lines.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']))), today);
  } else {
    send = (body) => callScript(SAVE_URL, body);
  }

  const state = { passcode: '', batches: [], showEnded: false, notice: null, flow: null };
  const api = (body) => send({ passcode: state.passcode, ...body });
  const pageLink = (name) => `/aol/ip/${encodeURIComponent(name)}${sampleData && `?${sampleData}`}`;
  const shareLink = (name) => `/aol/ip/share?batch=${encodeURIComponent(name)}${sampleData && `&${sampleData}`}`;

  async function refresh() {
    const reply = await api({ action: 'list' });
    if (!reply.ok) return reply.error;
    if (!Array.isArray(reply.rows)) {
      return 'The save script needs updating to version 1.1 (see docs/apps-script-setup.md), then reload this page.';
    }
    state.batches = rowsToBatches(reply.rows);
    return null;
  }

  function show(...nodes) {
    root.replaceChildren(...nodes);
    window.scrollTo(0, 0);
  }

  function statusLine(text, kind = '') {
    return el('p', `status ${kind}`.trim(), text);
  }

  // ---- Passcode ----
  function renderPasscode(error) {
    const form = el('form', 'panel');
    const label = el('label', 'field', 'Passcode');
    const input = document.createElement('input');
    input.type = 'password';
    input.autocomplete = 'current-password';
    input.value = readRemembered();
    label.append(input);
    const keepLabel = el('label', '');
    const keep = document.createElement('input');
    keep.type = 'checkbox';
    keep.checked = input.value !== '';
    keepLabel.append(keep, document.createTextNode(' Remember on this phone'));
    const open = el('button', 'btn primary', 'Open');
    open.type = 'submit';
    const status = error ? statusLine(error, 'error') : statusLine('');
    const actions = el('div', 'actions');
    actions.append(open);
    form.append(label, keepLabel, actions, status);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (input.value.trim() === '') {
        status.className = 'status error';
        status.textContent = 'Enter your passcode.';
        return;
      }
      open.disabled = true;
      status.className = 'status';
      status.textContent = 'Checking…';
      state.passcode = input.value;
      const problem = await refresh();
      open.disabled = false;
      if (problem) {
        status.className = 'status error';
        status.textContent = problem;
        return;
      }
      remember(input.value, keep.checked);
      renderList();
    });
    show(el('p', 'meta', 'Enter your passcode to see and change your batches.'), form);
  }

  // ---- Batch list ----
  async function runAction(body, doneText, onDone) {
    root.querySelectorAll('button').forEach((b) => { b.disabled = true; }); // no double taps
    const reply = await api(body);
    if (reply.ok && onDone) onDone();
    const problem = reply.ok ? await refresh() : reply.error;
    state.notice = problem ? { text: problem, kind: 'error' } : { text: doneText, kind: 'ok' };
    renderList();
  }

  function batchCard(batch) {
    const card = el('section', 'card');
    card.append(el('h2', 'card-title', batch.batch));
    card.append(el('p', 'card-timing', [batch.season_title, batch.dates].filter(Boolean).join(' · ')));
    if (batch.showOnMain) card.append(el('p', 'status ok', 'Shown on the main link'));
    const row = el('div', 'buttons');
    row.append(
      button('Edit', 'primary', () => startEdit(batch)),
      linkButton('WhatsApp message', shareLink(batch.batch)),
      linkButton('Parents’ page', pageLink(batch.batch)),
    );
    if (!batch.showOnMain) {
      row.append(button('Show on main link', 'outline', () => runAction({ action: 'feature', batch: batch.batch }, `“${batch.batch}” is now on the main link.`)));
    }
    row.append(button('End batch', 'outline', () => renderEndConfirm(batch)));
    card.append(row);
    return card;
  }

  function endedCard(batch) {
    const card = el('section', 'card');
    card.append(el('h2', 'card-title', `${batch.batch} (ended)`));
    card.append(el('p', 'card-timing', [batch.season_title, batch.dates].filter(Boolean).join(' · ')));
    const row = el('div', 'buttons');
    row.append(button('Use as starting point', 'outline', () => startAdd(batch)));
    const reopen = canReopen(batch, state.batches, today);
    const reopenButton = button('Reopen', 'outline', () => runAction(
      { action: 'reopen', batch: batch.batch },
      `“${batch.batch}” is running again. Its link works for parents in about 5 minutes. Tap “Show on main link” if it should be there again.`,
      () => writeRecentSave(batch.batch, valuesOf(batch), { full: true }),
    ));
    reopenButton.disabled = !reopen.ok;
    row.append(reopenButton);
    card.append(row);
    if (!reopen.ok) card.append(el('p', 'meta', reopen.reason));
    return card;
  }

  function renderList() {
    const nodes = [];
    if (state.notice) nodes.push(statusLine(state.notice.text, state.notice.kind));
    state.notice = null;
    const ordered = sourceChoices(state.batches);
    const running = ordered.filter((b) => isRunning(b, today));
    const ended = ordered.filter((b) => !isRunning(b, today));

    nodes.push(el('p', 'meta', 'Running batches'));
    if (running.length === 0) nodes.push(el('p', 'status', 'No running batches.'));
    running.forEach((b) => nodes.push(batchCard(b)));
    const actions = el('div', 'actions');
    actions.append(button('Add new batch', 'primary', () => startAdd(null)));
    if (ended.length) {
      actions.append(button(state.showEnded ? 'Hide ended batches' : `Show ended batches (${ended.length})`, 'outline', () => {
        state.showEnded = !state.showEnded;
        renderList();
      }));
    }
    nodes.push(actions);
    if (state.showEnded) ended.forEach((b) => nodes.push(endedCard(b)));
    show(...nodes);
  }

  function renderEndConfirm(batch) {
    const panel = el('div', 'panel');
    panel.append(el('p', '', `End “${batch.batch}”? Its link will show “This program has ended”, and it leaves the main link.`));
    const actions = el('div', 'actions');
    actions.append(
      button('Cancel', 'outline', renderList),
      button('End batch', 'primary', () => runAction({ action: 'end', batch: batch.batch }, `“${batch.batch}” has ended.`, () => forgetRecentSave(batch.batch))),
    );
    show(panel, actions);
  }

  // ---- Add / edit flow ----
  function startAdd(source) {
    state.flow = {
      isNew: true,
      source,
      sourceChosen: Boolean(source),
      values: draftFrom(source),
      loaded: {},
      steps: stepsFor({ isNew: true }),
      at: 'source',
      lastDayTouched: false,
    };
    renderFlow();
  }

  function startEdit(batch) {
    const values = { ...valuesOf(batch), batch: batch.batch };
    state.flow = {
      isNew: false,
      values,
      loaded: { ...values },
      name: batch.batch,
      steps: stepsFor({ isNew: false }),
      at: 'name',
      lastDayTouched: false,
    };
    renderFlow();
  }

  function flowOrder(flow) {
    const details = flow.steps.map((_, i) => i);
    return flow.isNew ? ['source', 'name', 'look', ...details, 'review'] : ['name', ...details, 'review'];
  }

  function stepHeader(flow, title) {
    const order = flowOrder(flow);
    const who = flow.isNew ? 'New batch' : `Editing “${flow.name}”`;
    return el('p', 'meta', `${who} · Step ${order.indexOf(flow.at) + 1} of ${order.length} · ${title}`);
  }

  function go(offset) {
    const order = flowOrder(state.flow);
    const next = order.indexOf(state.flow.at) + offset;
    if (next < 0) return renderList();
    state.flow.at = order[next];
    renderFlow();
  }

  function flowButtons(canNext, nextLabel = 'Next') {
    const actions = el('div', 'actions');
    actions.append(button('Back', 'outline', () => go(-1)));
    const next = button(nextLabel, 'primary', () => go(1));
    next.disabled = !canNext;
    actions.append(next);
    return { actions, next };
  }

  function renderFlow() {
    const { at } = state.flow;
    if (at === 'source') return renderSource();
    if (at === 'name') return renderName();
    if (at === 'look') return renderLook();
    if (at === 'review') return renderReview();
    return renderDetails(at);
  }

  function renderSource() {
    const flow = state.flow;
    const options = sourceChoices(state.batches).map((b, i) => ({
      value: String(i),
      text: `${b.batch}${isRunning(b, today) ? '' : ' (ended)'} — ${[b.season_title, b.dates].filter(Boolean).join(', ')}`,
      batch: b,
    }));
    options.push({ value: 'blank', text: 'Blank (start empty)', batch: null });
    const chosen = flow.sourceChosen ? (options.find((o) => o.batch === flow.source)?.value ?? 'blank') : null;
    const { actions, next } = flowButtons(chosen !== null);
    const list = choiceList('source', options, chosen, (value) => {
      const option = options.find((o) => o.value === value);
      const keep = { batch: flow.values.batch };
      flow.values = { ...draftFrom(option.batch), ...keep };
      flow.source = option.batch;
      flow.sourceChosen = true;
      next.disabled = false;
    });
    show(stepHeader(flow, 'Start from which batch?'), el('p', 'meta', 'Its details are copied in; you can change everything.'), list, actions);
  }

  function renderName() {
    const flow = state.flow;
    const panel = el('div', 'panel');
    const label = el('label', 'field', 'Link name (small letters, numbers, dashes)');
    const input = document.createElement('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.autocapitalize = 'none';
    input.value = flow.values.batch;
    label.append(input);
    const preview = el('p', 'meta', '');
    const problem = el('p', 'status error', '');
    panel.append(label, preview, problem);
    const { actions, next } = flowButtons(false);
    const update = () => {
      const name = normaliseName(input.value);
      flow.values.batch = name;
      const error = nameStepError(name, { isNew: flow.isNew, oldName: flow.name }, state.batches, today);
      preview.textContent = name ? `Link: ${SITE_BASE}/${name}` : '';
      problem.textContent = name ? error ?? '' : '';
      next.disabled = Boolean(error);
    };
    input.addEventListener('input', update);
    update();
    const note = flow.isNew
      ? 'Parents get this link. You can change it later, but the old link then stops working.'
      : 'Parents get this link. If you change it, the old link stops working.';
    show(stepHeader(flow, 'Link name'), el('p', 'meta', note), panel, actions);
  }

  function renderLook() {
    const flow = state.flow;
    const { actions, next } = flowButtons(canLeaveLookStep(flow.values));
    const list = choiceList('look', SEASONS.map((s) => ({ value: s, text: s })), flow.values.season_look, (value) => {
      flow.values.season_look = value;
      next.disabled = !canLeaveLookStep(flow.values);
    });
    show(stepHeader(flow, 'Which look?'), list, actions);
  }

  function renderDetails(index) {
    const flow = state.flow;
    const step = flow.steps[index];
    const panel = el('div', 'panel');
    let lastDayInput = null;
    let lastDayHint = null;
    const setHint = (text) => { if (lastDayHint) lastDayHint.textContent = text; };

    for (const key of step.keys) {
      const { label, input } = inputFor(key, flow.values[key], (v) => {
        flow.values[key] = v;
        if (key === 'last_day') {
          flow.lastDayTouched = v !== '';
          setHint('');
        }
        if (key === 'dates' && !flow.lastDayTouched && lastDayInput) {
          const next = lastDayAfterDatesChange({ isNew: flow.isNew, current: flow.values.last_day, dates: v, today });
          flow.values.last_day = next.value;
          lastDayInput.value = next.value;
          setHint(next.hint);
        }
      });
      panel.append(label);
      if (key === 'last_day') {
        lastDayInput = input;
        lastDayHint = el('p', 'meta', '');
        panel.append(lastDayHint);
      }
    }
    if (lastDayInput && !flow.lastDayTouched && flow.values.last_day === '') {
      const suggestion = suggestLastDay(flow.values.dates, today);
      flow.values.last_day = suggestion;
      lastDayInput.value = suggestion;
      setHint(suggestion ? 'Suggested from the dates — check it.' : 'Pick the last day of the program.');
    }
    const { actions } = flowButtons(true);
    show(stepHeader(flow, step.title), panel, actions);
  }

  // error = the save script's refusal, shown after a failed save (everything typed is kept in the flow).
  function renderReview(error = null) {
    const flow = state.flow;
    const { values } = flow;
    const nodes = [stepHeader(flow, 'Review & save')];
    const warnings = warningsFor(values);
    if (warnings.length) {
      const list = el('ul', 'warnings');
      for (const w of warnings) list.append(el('li', '', w));
      nodes.push(list);
    }
    const panel = el('div', 'panel');
    const showLink = flow.isNew || values.batch !== flow.name;
    const rows = showLink ? [['Link', `${SITE_BASE}/${values.batch}`]] : [];
    for (const key of [...FIELDS.map((f) => f.key), 'last_day']) rows.push([shortLabel(key), values[key] || '—']);
    for (const [name, value] of rows) {
      const line = el('p', '');
      line.append(el('strong', '', `${name}: `), document.createTextNode(value));
      panel.append(line);
    }
    nodes.push(panel);

    const switchPanel = el('div', 'panel');
    const switchLabel = el('label', '');
    const featured = document.createElement('input');
    featured.type = 'checkbox';
    featured.checked = values.show_on_main === 'TRUE';
    featured.addEventListener('change', () => { values.show_on_main = featured.checked ? 'TRUE' : ''; });
    switchLabel.append(featured, document.createTextNode(` Show on the main link (${SITE_BASE})`));
    switchPanel.append(switchLabel);
    nodes.push(switchPanel);

    const blocker = saveBlocker(values, { isNew: flow.isNew, batches: state.batches, today });
    const message = error ?? blocker;
    const status = message ? statusLine(message, 'error') : statusLine('');
    const actions = el('div', 'actions');
    actions.append(button('Back', 'outline', () => go(-1)));
    const save = button('Save', 'primary', () => saveFlow(save, status));
    save.disabled = Boolean(blocker);
    actions.append(save);
    nodes.push(actions, status);
    show(...nodes);
  }

  async function saveFlow(save, status) {
    const flow = state.flow;
    let body;
    if (flow.isNew) {
      body = { action: 'create', values: cleanValues(flow.values) };
    } else {
      body = ipEditRequest(flow.loaded, flow.name, flow.values.batch, flow.values);
      if (body === null) {
        status.className = 'status';
        status.textContent = 'Nothing changed — nothing to save.';
        return;
      }
      if (body.newName) {
        renderRenameConfirm(body);
        return;
      }
    }
    save.disabled = true;
    status.className = 'status';
    status.textContent = 'Saving…';
    const reply = await api(body);
    if (!reply.ok) {
      save.disabled = false;
      status.className = 'status error';
      status.textContent = reply.error;
      return;
    }
    await renderSaved(flow, body, reply);
  }

  // ---- Rename warning, on the page ----
  // body = the one ipEditRequest body (name and any field changes). The script saves all of it or nothing,
  // so a refusal goes back to the review step with everything typed kept and the script's error.
  function renderRenameConfirm(body) {
    const flow = state.flow;
    const line = statusLine('');
    const yes = button('Yes, rename', 'primary', async () => {
      yes.disabled = true;
      cancel.disabled = true;
      line.textContent = 'Saving…';
      const reply = await api(body);
      if (!reply.ok) {
        renderReview(reply.error);
        return;
      }
      if (!renameConfirmedIp(body, reply)) {
        renderReview(RENAME_NOT_APPLIED_IP);
        return;
      }
      await renderSaved(flow, body, reply);
    });
    const cancel = button('Cancel', 'outline', () => renderReview());
    const actions = el('div', 'actions');
    actions.append(yes, cancel);
    const panel = el('div', 'panel');
    panel.append(el('p', '', renameWarningIp(flow.name)), actions, line);
    show(stepHeader(flow, `Rename “${flow.name}” to “${body.newName}”?`), panel);
  }

  // body = what was saved: a create, or an update that may rename (newName, confirmed by reply.batch).
  async function renderSaved(flow, body, reply) {
    const renamed = Boolean(body.newName);
    const name = flow.isNew ? body.values.batch : renamed ? reply.batch : body.batch;
    if (renamed) rememberRename(body.batch, name, cleanValues(flow.values));
    else writeRecentSave(name, body.values, { full: flow.isNew });
    const problem = await refresh();
    state.flow = null;
    const panel = el('div', 'panel');
    panel.append(statusLine(flow.isNew || renamed
      ? 'Saved ✓ — the new link works for parents in about 5 minutes.'
      : 'Saved ✓ — the parents’ page updates within about 5 minutes.', 'ok'));
    if (problem) panel.append(statusLine(problem, 'error'));
    const actions = el('div', 'actions');
    actions.append(
      linkButton('Open the WhatsApp message', shareLink(name)),
      linkButton('Open the parents’ page', pageLink(name)),
      button('Back to all batches', 'primary', renderList),
    );
    show(panel, actions);
  }

  renderPasscode();
}
