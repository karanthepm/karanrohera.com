import { FIXED, SHEET_CSV_URL, SITE_BASE } from './settings.js';
import { loadBatches, resolveBatch, featuredBatch, batchFromPath, todayInIndia } from './batches.js';
import { applyRecentSave, readRecentSave, withRecentBatch } from './wizard.js';

const MESSAGE_FIELDS = ['season_title', 'area', 'teachers', 'dates', 'message_time', 'venue', 'phone_1'];

export function buildMessage(config) {
  const contact = config.phone_2 ? `${config.phone_1} , ${config.phone_2}` : config.phone_1;
  return [
    `🎉 Art Of Living 🎉 ${config.season_title}`,
    `Intuition process at ${config.area} with ${config.teachers}`,
    '',
    'Kids : 5 to 8 Years',
    'Children: 8+ to 13 Years',
    'Teens - 13+ to 18 Years',
    '',
    `📆 Date : ${config.dates}`,
    '',
    `⏰ Time : ${config.message_time}`,
    '',
    'Includes 7 days online sessions post the program.',
    '',
    `🔗 Registration Link : ${SITE_BASE}/${config.batch}`,
    '',
    `🏡 Venue : ${config.venue}`,
    `✍ Contact: ${contact}`,
    '',
    `Watch the video : ${FIXED.videoUrl}`,
  ].join('\n');
}

// Which batch the share page builds a message for: asked (from ?batch=<name>, via batchFromPath),
// or the main-link batch when null or ''. Only a running batch gets a message; otherwise just a status.
export function pickShareBatch(batches, asked, today) {
  if (!asked) {
    const batch = featuredBatch(batches, today);
    return batch ? { status: 'running', batch } : { status: 'none' };
  }
  const found = resolveBatch(batches, asked, today);
  return found.status === 'running' ? found : { status: found.status };
}

export function missingForMessage(config) {
  return MESSAGE_FIELDS.filter((key) => config[key] === '');
}

export function whatsappUrl(text) {
  return 'https://wa.me/?text=' + encodeURIComponent(text);
}

const LABELS = {
  season_title: 'Season title',
  area: 'Area',
  teachers: 'Teachers',
  dates: 'Dates',
  message_time: 'Message time',
  venue: 'Venue',
  phone_1: 'Phone 1',
};

const SAMPLES = { sample: '/aol/ip/sample/sample-data.csv', sample11: '/aol/ip/sample/sample-data-v1.1.csv' };

const STATUS_TEXT = {
  ended: 'This batch has ended, so there is no message to send.',
  unknown: 'No batch has this link name. Open the message from the update page.',
  none: 'No batch is shown on the main link. Open the message for a batch from the update page.',
};

function showStatus(root, text) {
  const p = document.createElement('p');
  p.className = 'status error';
  p.textContent = text;
  root.append(p);
}

// Browser entry for /aol/ip/share. ?batch=<name> picks the batch (no name → the main-link batch).
// ?data=sample|sample11 reads a sample file.
export async function startShare(root) {
  const params = new URLSearchParams(location.search);
  const batches = await loadBatches(SAMPLES[params.get('data')] ?? SHEET_CSV_URL);
  root.replaceChildren();

  if (!batches) {
    showStatus(root, 'Could not load the Sheet. Check your internet and reload.');
    return;
  }
  const recent = readRecentSave();
  const asked = batchFromPath(location.pathname, location.search);
  const picked = pickShareBatch(withRecentBatch(batches, recent, Date.now()), asked, todayInIndia());
  if (picked.status !== 'running') {
    showStatus(root, STATUS_TEXT[picked.status]);
    return;
  }
  // Shows a save made in the wizard in the last 10 minutes, while Google's published copy catches up.
  const config = applyRecentSave(picked.batch, recent, Date.now());
  document.body.dataset.season = config.season.toLowerCase();

  const text = buildMessage(config);
  const missing = missingForMessage(config);
  if (missing.length) {
    const list = document.createElement('ul');
    list.className = 'warnings';
    for (const key of missing) {
      const li = document.createElement('li');
      li.textContent = `${LABELS[key]} is empty in the Sheet`;
      list.append(li);
    }
    root.append(list);
  }

  const panel = document.createElement('div');
  panel.className = 'panel';
  const pre = document.createElement('pre');
  pre.className = 'message-text';
  pre.textContent = text;
  panel.append(pre);
  root.append(panel);

  const actions = document.createElement('div');
  actions.className = 'actions';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'btn outline';
  copy.textContent = 'Copy';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = 'Copied ✓';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(pre);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent = 'Selected — tap Copy';
    }
  });
  const send = document.createElement('a');
  send.className = 'btn primary';
  send.textContent = 'Send on WhatsApp';
  send.href = whatsappUrl(text);
  actions.append(copy, send);
  root.append(actions);
}
