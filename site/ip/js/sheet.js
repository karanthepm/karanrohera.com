import { FIELDS, SEASONS } from './settings.js';

// RFC 4180 CSV: quoted fields, "" escapes, commas/newlines inside quotes, CRLF.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function normaliseSeason(value) {
  const wanted = value.trim().toLowerCase();
  return SEASONS.find((s) => s.toLowerCase() === wanted) ?? 'Winter';
}

export function toConfig(rows) {
  const byKey = new Map(rows.map((r) => [(r[0] ?? '').trim(), (r[2] ?? '').trim()]));
  const config = {};
  for (const { key } of FIELDS) config[key] = byKey.get(key) ?? '';
  config.season = normaliseSeason(config.season_look);
  config.missing = FIELDS.filter((f) => f.required && config[f.key] === '').map((f) => f.key);
  return config;
}

// Fetches the published CSV and returns its rows, or null when it is not usable
// (network error, non-200, empty body, or an HTML sign-in/error page instead of CSV).
export async function fetchRows(url, fetchFn = fetch) {
  try {
    const response = await fetchFn(url, { cache: 'no-store' });
    if (!response.ok) return null;
    const text = await response.text();
    if (text.trim() === '' || text.trimStart().startsWith('<')) return null;
    return parseCsv(text);
  } catch {
    return null;
  }
}

export async function loadConfig(url, fetchFn = fetch) {
  const rows = await fetchRows(url, fetchFn);
  return rows ? toConfig(rows) : null;
}
