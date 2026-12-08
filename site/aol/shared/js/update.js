import { SAVE_URL, PROGRAMS, PROGRAM_ORDER, INTEREST_FORM_URL } from './config.js';
import { isIsoDate, todayInIndia, datesText } from './dates.js';
import { parseCsv } from './csv.js';
import { el } from './program-page.js';
import { rowToBatch, hasValidDates, normaliseBatch } from './programs.js';
import { buildMessage, whatsappUrl, copyMessage } from './message.js';

// ---- Pure rules: no DOM ----

export const BATCH_FIELDS = [
  'first_day', 'last_day', 'teachers', 'venue', 'maps_link',
  'slot1_label', 'slot1_time', 'slot1_link', 'slot2_label', 'slot2_time', 'slot2_link',
  'phone_1', 'phone_2',
];

export const REQUIRED_FIELDS = ['first_day', 'last_day', 'teachers', 'venue', 'slot1_time', 'slot1_link', 'phone_1'];

const LABELS = {
  first_day: 'First day',
  last_day: 'Last day',
  teachers: 'Teachers',
  venue: 'Venue',
  maps_link: 'Google Maps link (optional)',
  slot1_label: 'Slot 1 name (optional, e.g. Morning)',
  slot1_time: 'Slot 1 time',
  slot1_link: 'Slot 1 Register link',
  slot2_label: 'Slot 2 name (optional, e.g. Evening)',
  slot2_time: 'Slot 2 time (optional)',
  slot2_link: 'Slot 2 Register link (optional)',
  phone_1: 'Phone 1',
  phone_2: 'Phone 2 (optional)',
};

// Error messages name the field without the "(optional…)" hint.
const plainLabel = (field) => LABELS[field].replace(/ \(.*\)$/, '');

const LINK_FIELDS = ['maps_link', 'slot1_link', 'slot2_link'];
const LINK_PATTERN = /^(?:https?:\/\/\S+|(?:aolt\.in|tiny\.cc)\/\S+)$/;
export const isLink = (value) => LINK_PATTERN.test(value);
const LINK_ERROR = 'must be a web link (https://…) or a short link such as aolt.in/… or tiny.cc/….';

// Must stay in step with nameError_ in apps-script/Code.gs.
const NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
export const RESERVED_NAMES = ['share', 'update', 'assets', 'css', 'js', 'docs', 'index', 'apps-script', 'tests',
  'shared', 'site', 'sahaj', 'youth', 'hp', 'ip', 'artofliving', 'aol'];

const trimmed = (values, field) => (values[field] ?? '').trim();

// Running = not ended and not past its last day. Same as isProgramRunning_ in apps-script/Code.gs
// (the first day is not checked, so a hand-edited row with a broken first day stays editable).
const isRunning = (row, today) => row.ended === '' && isIsoDate(row.last_day) && today <= row.last_day;

// Also used by the mock save script (update-mock.js), so both refuse the same names.
export function nameError(name, program, batches, today) {
  if (name === '') return 'Please type a link name.';
  if (!NAME_PATTERN.test(name)) return 'Use only small letters, numbers and dashes (no dash at the start or end), up to 40 characters.';
  if (RESERVED_NAMES.includes(name)) return `"${name}" is used by the website itself. Please pick another name.`;
  if (batches.some((b) => b.program === program && b.batch === name && isRunning(b, today))) {
    return `"${name}" is already used by a running batch.`;
  }
  return null;
}

function dateErrors(values, { isNew, loaded, today }) {
  const first = trimmed(values, 'first_day');
  const last = trimmed(values, 'last_day');
  if (!isIsoDate(first)) return ['Please choose the first day of the program.'];
  if (!isIsoDate(last)) return ['Please choose the last day of the program.'];
  if (last < first) return ['The last day is before the first day. Please check the dates.'];
  const datesChanged = isNew || first !== loaded?.first_day || last !== loaded?.last_day;
  if (datesChanged && last < today) return ["This last day has already passed. Pick the program's real last day."];
  return [];
}

// batches = the script's list rows (every program). loaded = the batch's values before an edit.
// name is checked normalised (as the link preview shows it); Save sends the same normalised name.
// When editing, the name is checked only if it changes (a rename), so the batch's own name is not "taken".
export function batchErrors(values, { isNew, name = '', program, batches = [], today, loaded = null }) {
  const errors = [];
  const typedName = normaliseBatch(name);
  if (isNew || typedName !== loaded?.batch) {
    const problem = nameError(typedName, program, batches, today);
    if (problem) errors.push(problem);
  }
  errors.push(...dateErrors(values, { isNew, loaded, today }));
  for (const field of REQUIRED_FIELDS) {
    if (field !== 'first_day' && field !== 'last_day' && trimmed(values, field) === '') {
      errors.push(`Please fill in ${plainLabel(field)}.`);
    }
  }
  const slot2Time = trimmed(values, 'slot2_time');
  const slot2Link = trimmed(values, 'slot2_link');
  if ((slot2Time === '') !== (slot2Link === '')) errors.push('Slot 2 needs both a time and a Register link, or neither.');
  for (const field of LINK_FIELDS) {
    const value = trimmed(values, field);
    if (value !== '' && !isLink(value)) errors.push(`${plainLabel(field)} ${LINK_ERROR}`);
  }
  return errors;
}

// The batch's public link as Karan types its name, shown under the name field. '' while blank.
// Normalised as the pages read it (as the ip wizard's preview); Save saves this normalised name.
// Like SITE_BASE in site/aol/ip/js/settings.js; Cloudflare serves the program page at /aol/<program>/<name>.
export function batchLink(programKey, name) {
  const typed = normaliseBatch(name);
  return typed === '' ? '' : `karanrohera.com${PROGRAMS[programKey].path}${typed}`;
}

// Everything but the dates (and the name, which is not a BATCH_FIELD).
export function draftFrom(batch) {
  const draft = {};
  for (const field of BATCH_FIELDS) {
    draft[field] = field === 'first_day' || field === 'last_day' ? '' : (batch?.[field] ?? '');
  }
  return draft;
}

export function changedValues(loaded, current) {
  const changes = {};
  for (const field of BATCH_FIELDS) {
    const value = (current[field] ?? '').trim();
    if (value !== (loaded[field] ?? '').trim()) changes[field] = value;
  }
  return changes;
}

// The save script's update body for an edit of the running batch loaded (null when nothing changed).
// name is sent normalised, as the link preview shows it; newName only when that differs from the old name.
export function editRequest(programKey, loaded, name, values) {
  const changes = changedValues(loaded, values);
  const newName = normaliseBatch(name);
  const renamed = newName !== loaded.batch;
  if (!renamed && Object.keys(changes).length === 0) return null;
  const body = { action: 'update', program: programKey, batch: loaded.batch, values: changes };
  if (renamed) body.newName = newName;
  return body;
}

// Save-script Version 4 (the rollback) ignores newName and still replies ok, so a rename counts only
// when the reply names the new batch. A body without newName has nothing to confirm.
export function renameConfirmed(body, reply) {
  return !body.newName || reply.batch === body.newName;
}

export const RENAME_NOT_APPLIED = 'The link name was not changed — the save script is out of date. '
  + 'Your other changes may have been saved; reload to check.';

// rows after a confirmed rename of the loaded row (and only it: an ended batch may share the old name).
export function withRenamedRow(rows, loaded, newName) {
  return rows.map((r) => (r === loaded ? { ...r, batch: newName } : r));
}

// Shown on the page (never a browser dialog) before a rename is saved.
export function renameWarning(programKey, oldName) {
  return `The old link ${batchLink(programKey, oldName)} will stop working. `
    + "Anyone you've already sent it to will see 'couldn't find'. Rename anyway?";
}

// Running batches by first day; ended ones newest first.
export function splitBatches(rows, program, today) {
  const mine = rows.filter((r) => r.program === program);
  const running = mine.filter((r) => isRunning(r, today))
    .sort((a, b) => a.first_day.localeCompare(b.first_day) || a.created_at.localeCompare(b.created_at));
  const ended = mine.filter((r) => !isRunning(r, today)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { running, ended };
}

// WhatsApp message for a row of the script's fresh list (the published CSV lags by about 5 minutes).
// Null when the row's dates are broken, as the share page then has no message either.
export function messageForRow(programKey, row) {
  const batch = rowToBatch(row);
  return hasValidDates(batch) ? buildMessage(programKey, batch) : null;
}

// ---- Talking to the save script ----

// 'mock' = pretend script over the sample files; 'blocked' = sample data without the mock (the real
// script must never be called); 'real' = no data parameter.
export function modeFor(params) {
  if (!params.has('data')) return 'real';
  return params.get('data') === 'sample' && params.get('mock') === '1' ? 'mock' : 'blocked';
}

export const programsBody = (passcode, action, extra = {}) => ({ passcode, tab: 'programs', action, ...extra });
export const settingsBody = (passcode, action, extra = {}) => ({ passcode, tab: 'settings', action, ...extra });

const NETWORK_ERROR = 'Could not reach Google. Check your internet and try again.';

// body = { passcode, tab, action, program?, batch?, values? }. Returns the script's reply, or { ok: false, error }.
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

// ---- Remember the passcode on this device ----

// Own key: this page and the /aol/ip wizard share an origin, so a shared key would tie their "forget" together.
// The name is historical (from the old /aolprograms address); kept so Karan doesn't have to retype his passcode.
const PASSCODE_KEY = 'aolprograms-update-passcode';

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

// ---- Page (DOM, textContent only) ----

const SAVED_NOTE = 'The public pages update within about 5 minutes.';
const BLANK = '__blank__';

const rowsToObjects = (text) => {
  const [headers, ...lines] = parseCsv(text);
  return lines.map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
};

function button(text, kind, onClick) {
  const b = el('button', `btn small ${kind}`.trim(), text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function fieldRow(label, input) {
  const wrap = el('label', 'field');
  wrap.append(el('span', 'field-label', label), input);
  return wrap;
}

function textInput(value, type = 'text') {
  const input = document.createElement('input');
  input.type = type;
  input.value = value;
  return input;
}

// Browser entry. No data parameter = the real save script. ?data=sample&mock=1 uses a pretend script
// over the sample files (not linked anywhere); &today=YYYY-MM-DD previews another day. A data parameter
// without &mock=1 is blocked, so sample data can never reach the real script.
export async function startUpdate(root) {
  const params = new URLSearchParams(location.search);
  const mode = modeFor(params);
  if (mode === 'blocked') {
    root.replaceChildren(el('p', 'status error', 'Sample data needs &mock=1 in the address.'));
    return;
  }
  const mock = mode === 'mock';
  const today = mock && isIsoDate(params.get('today')) ? params.get('today') : todayInIndia();

  let send;
  if (mock) {
    const { createMockScript } = await import('./update-mock.js');
    const [programsText, settingsText] = await Promise.all(
      ['/aol/shared/sample/programs.csv', '/aol/shared/sample/settings.csv'].map(async (url) => (await fetch(url)).text()),
    );
    send = createMockScript(rowsToObjects(programsText), rowsToObjects(settingsText), today);
  } else {
    send = (body) => callScript(SAVE_URL, body);
  }

  const state = { passcode: '', rows: [], settings: null };
  const programsApi = (action, extra) => send(programsBody(state.passcode, action, extra));
  const settingsApi = (action, extra) => send(settingsBody(state.passcode, action, extra));

  const show = (...nodes) => {
    root.replaceChildren(...nodes);
    window.scrollTo(0, 0);
  };
  const status = (text, kind = '') => el('p', `status ${kind}`.trim(), text);

  async function refresh() {
    const reply = await programsApi('list');
    if (!reply.ok) return reply.error;
    state.rows = reply.rows;
    return null;
  }

  // ---- Passcode ----
  function renderPasscode() {
    const input = textInput(readRemembered(), 'password');
    input.autocomplete = 'current-password';
    const keep = document.createElement('input');
    keep.type = 'checkbox';
    keep.checked = input.value !== '';
    const keepLabel = el('label', 'check');
    keepLabel.append(keep, document.createTextNode(' Remember on this device'));
    const open = el('button', 'btn primary', 'Open');
    open.type = 'submit';
    const line = status('');
    const actions = el('div', 'actions');
    actions.append(open);
    const form = el('form', 'panel');
    form.append(fieldRow('Passcode', input), keepLabel, actions, line);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (input.value.trim() === '') {
        line.className = 'status error';
        line.textContent = 'Enter your passcode.';
        return;
      }
      open.disabled = true;
      line.className = 'status';
      line.textContent = 'Checking…';
      state.passcode = input.value;
      const problem = await refresh();
      open.disabled = false;
      if (problem) {
        line.className = 'status error';
        line.textContent = problem;
        return;
      }
      remember(input.value, keep.checked);
      renderPrograms();
    });
    show(el('h1', '', 'Update programs'), el('p', 'meta', 'Enter your passcode to see and change batches.'), form);
  }

  // ---- Which program? ----
  function renderPrograms() {
    const list = el('div', 'buttons stacked');
    for (const key of PROGRAM_ORDER) list.append(button(PROGRAMS[key].name, 'primary', () => renderProgram(key)));
    show(el('h1', '', 'Which program?'), list);
  }

  // ---- One program: batches + settings ----
  function renderProgram(key, notice = null) {
    const { running, ended } = splitBatches(state.rows, key, today);
    const nodes = [button('← All programs', 'outline', renderPrograms), el('h1', '', PROGRAMS[key].name)];
    if (notice) nodes.push(status(notice.text, notice.kind));
    const actions = el('div', 'actions');
    actions.append(button('Add batch', 'primary', () => renderStartFrom(key)));
    nodes.push(actions);
    nodes.push(el('h2', '', 'Batches'));
    if (running.length + ended.length === 0) nodes.push(el('p', 'meta', 'No batches yet.'));
    for (const batch of running) nodes.push(batchCard(key, batch, false));
    for (const batch of ended) nodes.push(batchCard(key, batch, true));
    const settings = el('section', 'card settings');
    nodes.push(settings);
    show(...nodes);
    renderSettings(key, settings);
  }

  function batchCard(key, batch, isEnded) {
    const card = el('section', `card${isEnded ? ' ended' : ''}`);
    card.append(el('h3', 'card-title', batch.batch));
    const when = isIsoDate(batch.first_day) && isIsoDate(batch.last_day) && batch.first_day <= batch.last_day
      ? datesText(batch.first_day, batch.last_day) : `${batch.first_day} to ${batch.last_day}`;
    const suffix = batch.ended !== '' ? ' · ended' : isEnded ? ' · finished' : '';
    card.append(el('p', 'meta', `${when}${suffix}`));
    if (isEnded) return card;
    const row = el('div', 'buttons');
    row.append(
      button('Edit', 'primary', () => renderForm(key, batch)),
      button('End', 'outline', () => renderEndConfirm(key, batch)),
    );
    row.append(button('WhatsApp message', 'outline', () => renderMessage(key, batch)));
    card.append(row);
    return card;
  }

  // ---- WhatsApp message, built here from the fresh list row ----
  function renderMessage(key, batch) {
    const back = button('← Back to batches', 'outline', () => renderProgram(key));
    const title = el('h1', '', `WhatsApp message · ${batch.batch}`);
    const text = messageForRow(key, batch);
    if (text === null) {
      show(back, title, status("This batch's first or last day needs fixing before a message can be made.", 'error'));
      return;
    }
    const pre = el('pre', 'message-text', text);
    const panel = el('section', 'panel');
    panel.append(pre);
    const line = status('');
    const send = el('a', 'btn small outline', 'Open in WhatsApp');
    send.href = whatsappUrl(text);
    send.target = '_blank';
    send.rel = 'noopener';
    const actions = el('div', 'actions');
    actions.append(button('Copy', 'primary', () => copyMessage(text, pre, line)), send);
    show(back, title, el('p', 'meta', PROGRAMS[key].name), panel, actions, line);
  }

  function renderEndConfirm(key, batch) {
    const line = status('');
    const yes = button('Yes, end it', 'primary', async () => {
      yes.disabled = true;
      line.textContent = 'Ending…';
      const reply = await programsApi('end', { program: key, batch: batch.batch });
      const problem = reply.ok ? await refresh() : reply.error;
      renderProgram(key, problem ? { text: problem, kind: 'error' } : { text: `"${batch.batch}" has ended. ${SAVED_NOTE}`, kind: 'ok' });
    });
    const actions = el('div', 'actions');
    actions.append(yes, button('Cancel', 'outline', () => renderProgram(key)));
    show(el('h1', '', `End "${batch.batch}"?`), el('p', 'meta', 'It will stop showing on the public pages.'), actions, line);
  }

  // ---- Add batch: start from which batch? ----
  function renderStartFrom(key) {
    const { running, ended } = splitBatches(state.rows, key, today);
    const select = document.createElement('select');
    const sources = [...running, ...ended];
    sources.forEach((batch, i) => select.append(new Option(batch.batch, String(i))));
    select.append(new Option('Blank', BLANK));
    const next = button('Next', 'primary', () => {
      renderForm(key, null, draftFrom(select.value === BLANK ? null : sources[Number(select.value)]));
    });
    const actions = el('div', 'actions');
    actions.append(next, button('Cancel', 'outline', () => renderProgram(key)));
    show(el('h1', '', `Add a ${PROGRAMS[key].name} batch`), fieldRow('Start from which batch?', select), actions);
  }

  // ---- Add / edit form ----
  // batch = the running row being edited, or null for a new one (draft = starting values).
  // kept = { name, values, error? }: what Karan typed, when coming back from the rename warning.
  function renderForm(key, batch, draft = null, kept = null) {
    const isNew = batch === null;
    const start = kept?.values ?? (isNew ? draft : batch);
    const nameInput = textInput(kept?.name ?? (isNew ? '' : batch.batch));
    nameInput.autocapitalize = 'none';
    const inputs = {};
    const form = el('form', 'panel');
    const preview = el('p', 'meta', '');
    const showLink = () => {
      const link = batchLink(key, nameInput.value);
      preview.textContent = link && `Link: ${link}`;
    };
    nameInput.addEventListener('input', showLink);
    showLink();
    form.append(fieldRow('Link name (small letters, numbers, dashes)', nameInput), preview);
    for (const field of BATCH_FIELDS) {
      inputs[field] = textInput(start[field] ?? '', field === 'first_day' || field === 'last_day' ? 'date' : 'text');
      form.append(fieldRow(LABELS[field], inputs[field]));
    }
    const errorBox = el('ul', 'errors');
    errorBox.hidden = true;
    const save = el('button', 'btn primary', 'Save');
    save.type = 'submit';
    const line = kept?.error ? status(kept.error, 'error') : status('');
    const actions = el('div', 'actions');
    actions.append(save, button('Cancel', 'outline', () => renderProgram(key)));
    form.append(errorBox, actions, line);

    const showErrors = (messages) => {
      errorBox.replaceChildren(...messages.map((m) => el('li', '', m)));
      errorBox.hidden = messages.length === 0;
    };

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(BATCH_FIELDS.map((f) => [f, inputs[f].value.trim()]));
      // Save the name as the preview shows it, and show that in the field (as the ip wizard).
      const name = normaliseBatch(nameInput.value);
      nameInput.value = name;
      showLink();
      const errors = batchErrors(values, {
        isNew, name, program: key, batches: state.rows, today, loaded: batch,
      });
      showErrors(errors);
      if (errors.length > 0) return;
      let body;
      if (isNew) {
        body = { action: 'create', values: { program: key, batch: name, ...values } };
      } else {
        body = editRequest(key, batch, name, values);
        if (body === null) {
          line.className = 'status';
          line.textContent = 'Nothing has changed.';
          return;
        }
        if (body.newName) {
          renderRenameConfirm(key, batch, body, { name, values });
          return;
        }
      }
      save.disabled = true;
      line.className = 'status';
      line.textContent = 'Saving…';
      const reply = await programsApi(body.action, body);
      save.disabled = false;
      if (!reply.ok) {
        line.className = 'status error';
        line.textContent = reply.error;
        return;
      }
      const problem = await refresh();
      renderProgram(key, problem ? { text: problem, kind: 'error' } : { text: `Saved. ${SAVED_NOTE}`, kind: 'ok' });
    });

    const title = isNew ? `New ${PROGRAMS[key].name} batch` : `Edit "${batch.batch}"`;
    show(el('h1', '', title), form);
  }

  // ---- Rename warning, on the page ----
  // body = the one editRequest body (name and any field changes). The script saves all of it or nothing,
  // so a refusal goes back to the form with everything typed (kept) and the script's error.
  function renderRenameConfirm(key, batch, body, kept) {
    const line = status('');
    const backToForm = (error) => renderForm(key, batch, null, error ? { ...kept, error } : kept);
    const yes = button('Yes, rename', 'primary', async () => {
      yes.disabled = true;
      cancel.disabled = true;
      line.textContent = 'Saving…';
      const reply = await programsApi(body.action, body);
      if (!reply.ok) {
        backToForm(reply.error);
        return;
      }
      if (!renameConfirmed(body, reply)) {
        backToForm(RENAME_NOT_APPLIED);
        return;
      }
      // If the refresh fails, the card and WhatsApp message still use the new name, not the dead one.
      state.rows = withRenamedRow(state.rows, batch, reply.batch);
      const problem = await refresh();
      renderProgram(key, problem ? { text: problem, kind: 'error' }
        : { text: 'Renamed. The new link works for parents in about 5 minutes.', kind: 'ok' });
    });
    const cancel = button('Cancel', 'outline', () => backToForm(null));
    const actions = el('div', 'actions');
    actions.append(yes, cancel);
    const panel = el('section', 'panel');
    panel.append(el('p', '', renameWarning(key, batch.batch)), actions, line);
    show(el('h1', '', `Rename "${batch.batch}" to "${body.newName}"?`), panel);
  }

  // ---- Program settings (who it's for; interest form for YES!+ / HPY) ----
  async function renderSettings(key, card) {
    card.append(el('h2', '', 'Program settings'));
    const loading = status('Loading settings…');
    card.append(loading);
    if (state.settings === null) {
      const reply = await settingsApi('list');
      if (reply.ok) state.settings = reply.rows;
      else {
        loading.remove();
        card.append(status(reply.error, 'error'));
        return;
      }
    }
    loading.remove();
    const current = state.settings.filter((r) => r.program === key).pop() ?? {};
    const forInput = textInput(current.for_line ?? '');
    forInput.placeholder = PROGRAMS[key].forLine;
    const form = el('form');
    form.append(fieldRow('Who it’s for (blank = the standard line)', forInput));
    let formInput = null;
    if (PROGRAMS[key].interest) {
      formInput = textInput(current.interest_form ?? '');
      formInput.placeholder = INTEREST_FORM_URL;
      form.append(fieldRow('Interest form link (blank = the standard form)', formInput));
    }
    const save = el('button', 'btn primary small', 'Save settings');
    save.type = 'submit';
    const line = status('');
    const actions = el('div', 'actions');
    actions.append(save);
    form.append(actions, line);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const values = { for_line: forInput.value.trim() };
      if (formInput) values.interest_form = formInput.value.trim();
      if (values.interest_form && !isLink(values.interest_form)) {
        line.className = 'status error';
        line.textContent = `Interest form link ${LINK_ERROR}`;
        return;
      }
      save.disabled = true;
      line.className = 'status';
      line.textContent = 'Saving…';
      const saved = await settingsApi('update', { program: key, values });
      save.disabled = false;
      if (saved.ok) {
        state.settings = [...state.settings.filter((r) => r.program !== key), { program: key, for_line: '', interest_form: '', ...current, ...values }];
      }
      line.className = `status ${saved.ok ? 'ok' : 'error'}`;
      line.textContent = saved.ok ? `Saved. ${SAVED_NOTE}` : saved.error;
    });
    card.append(form);
  }

  renderPasscode();
}
