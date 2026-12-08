// Published Google Sheet (File → Share → Publish to web → Sheet1 → CSV).
export const SHEET_CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vRUHPBTBw4UCXldx4UzmGErADMedUjASSt1GjwsZkVmPo2v27cVYbdQ8TIWJ5rRRclOpIILnHfaU5N8/pub?gid=0&single=true&output=csv';

// Apps Script web-app URL used by the update wizard to save changes.
export const SAVE_URL =
  'https://script.google.com/macros/s/AKfycbz8cmJhdrFcrffhQ5iJXnjgzvx0vYq0dGbmMndKkW42CV8cs80x3sk6Q8_lIYwn-dnNLw/exec';

// Site address without https://, used to build each batch's own link (…/aol/ip/<name>).
export const SITE_BASE = 'karanrohera.com/aol/ip';

export const FIXED = {
  videoUrl: 'https://youtu.be/h_bq8gqWxyE',
};

export const SEASONS = ['Winter', 'Christmas', 'Spring', 'Summer'];

// Row order in the Sheet. Column A = key, column C = value.
export const FIELDS = [
  { key: 'season_look', required: false },
  { key: 'season_title', required: true },
  { key: 'area', required: true },
  { key: 'teachers', required: true },
  { key: 'dates', required: true },
  { key: 'message_time', required: true },
  { key: 'venue', required: true },
  { key: 'juniors_timing', required: true },
  { key: 'kids_timing', required: true },
  { key: 'teens_timing', required: true },
  { key: 'link_juniors_new', required: true },
  { key: 'link_juniors_repeat', required: true },
  { key: 'link_kids_new', required: true },
  { key: 'link_kids_repeat', required: true },
  { key: 'link_utkarsh_repeat', required: true },
  { key: 'link_teens_new', required: true },
  { key: 'link_teens_repeat', required: true },
  { key: 'link_medha_repeat', required: true },
  { key: 'phone_1', required: true },
  { key: 'phone_2', required: false },
];

// Version 1.1: one row per batch. Row 1 of the Sheet holds these headers, in this order.
export const BATCH_COLUMNS = [
  'batch', 'show_on_main', 'ended', 'last_day', 'created_at',
  ...FIELDS.map((f) => f.key),
];

// Link names that would clash with the site's own pages and folders.
export const RESERVED_NAMES = ['share', 'update', 'assets', 'css', 'js', 'docs', 'index', 'apps-script', 'tests',
  'shared', 'site', 'sahaj', 'youth', 'hp', 'ip', 'artofliving', 'aol'];
