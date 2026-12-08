/** @OnlyCurrentDoc */
/**
 * IP Program Automater — save endpoint for the update pages (one row per batch).
 * Bound to the "IP Program Automater" Sheet. Deploy as a Web app:
 *   Execute as: Me · Who has access: Anyone.
 * The passcode lives in Project Settings → Script properties → PASSCODE.
 * Every request is checked against the passcode (and the lockout) first, whatever its tab.
 *
 * No `tab` → the Intuition tab (the first sheet). Request body (JSON): { passcode, action, batch?, newName?, values? }
 *   list                      → { ok, rows: [{ header: value, … }] }   (every batch, ended ones too)
 *   create  { values }        → adds a batch (values.batch = link name, values.last_day = YYYY-MM-DD)
 *   update  { batch, newName?, values } → changes fields of the running batch with that name;
 *                             a newName (not blank, not the same as batch) also renames it, in the same
 *                             write. The reply then adds batch: newName. values may be {} for a name-only change.
 *   end     { batch }         → ends the running batch today and takes it off the main link
 *   reopen  { batch }         → un-ends a batch whose last day has not passed, if the name is free
 *   feature { batch }         → puts that running batch on the main link (and no other)
 *
 * tab: 'programs' → the "Programs" tab (Happiness, Sahaj Samadhi, YES!+ / HPY; one row per batch).
 *   Body: { passcode, tab, action, program?, batch?, newName?, values? }
 *   list                                → { ok, rows }   (every program, ended batches too)
 *   create { values }                   → adds a batch; values.program = hp | sahaj | youth,
 *                                         values.first_day and values.last_day = YYYY-MM-DD
 *   update { program, batch, newName?, values } → changes fields of the running batch of that program with
 *                                         that name; newName renames it, as on the Intuition tab
 *   end    { program, batch }           → ends that running batch today
 *   A batch here runs until its last day ends (no 15-day grace), and a link name only has to be
 *   free among the running batches of the same program.
 *
 * tab: 'settings' → the "Settings" tab (one row per program: who-for line, interest form link).
 *   list                                → { ok, rows }
 *   update { program, values }          → changes that program's row (adds the row if it is missing)
 *
 * The name rules here mirror js/batches.js (the script cannot import it); keep the two in step.
 */

var MAX_WRONG = 10;
var LOCK_MINUTES = 5;
var GRACE_DAYS = 15; // a batch stays live this many days after its last day
var TIME_ZONE = 'Asia/Kolkata';
var NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
var RESERVED_NAMES = ['share', 'update', 'assets', 'css', 'js', 'docs', 'index', 'apps-script', 'tests',
  'shared', 'site', 'sahaj', 'youth', 'hp', 'ip', 'artofliving', 'aol'];
var REQUIRED_HEADERS = ['batch', 'show_on_main', 'ended', 'last_day', 'created_at'];
// Fields an update may not change: the name is locked (only newName renames), and ending/creating have their own actions.
var LOCKED_FIELDS = ['batch', 'ended', 'created_at'];

var PROGRAM_KEYS = ['hp', 'sahaj', 'youth'];
var PROGRAM_HEADERS = ['program', 'batch', 'ended', 'first_day', 'last_day', 'created_at', 'teachers', 'venue',
  'maps_link', 'slot1_label', 'slot1_time', 'slot1_link', 'slot2_label', 'slot2_time', 'slot2_link', 'phone_1', 'phone_2'];
var PROGRAM_LOCKED_FIELDS = ['program', 'batch', 'ended', 'created_at'];
var SETTINGS_HEADERS = ['program', 'for_line', 'interest_form'];

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var expected = props.getProperty('PASSCODE');
  if (!expected) return reply_({ ok: false, error: 'Passcode is not set up in the script yet.' });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return reply_({ ok: false, error: 'Busy, try again in a moment.' });
  try {
    var lockedUntil = Number(props.getProperty('LOCKED_UNTIL') || 0);
    if (Date.now() < lockedUntil) {
      return reply_({ ok: false, error: 'Too many wrong passcodes. Try again in 5 minutes.' });
    }

    var data;
    try {
      data = JSON.parse(e.postData.contents);
    } catch (err) {
      return reply_({ ok: false, error: 'Bad request.' });
    }
    if (!data || typeof data !== 'object') return reply_({ ok: false, error: 'Bad request.' });

    if (String(data.passcode || '') !== expected) {
      var wrong = Number(props.getProperty('WRONG_COUNT') || 0) + 1;
      if (wrong >= MAX_WRONG) {
        props.setProperty('LOCKED_UNTIL', String(Date.now() + LOCK_MINUTES * 60 * 1000));
        wrong = 0;
      }
      props.setProperty('WRONG_COUNT', String(wrong));
      return reply_({ ok: false, error: 'Wrong passcode.' });
    }
    props.setProperty('WRONG_COUNT', '0');

    var tab = INTUITION_TAB;
    if (has_(data, 'tab')) {
      if (!has_(TABS, data.tab)) return reply_({ ok: false, error: 'Unknown tab.' });
      tab = TABS[data.tab];
    }
    if (!has_(tab.actions, data.action)) return reply_({ ok: false, error: 'Unknown action.' });
    var action = tab.actions[data.action];

    var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = tab === INTUITION_TAB ? spreadsheet.getSheets()[0] : spreadsheet.getSheetByName(tab.sheetName);
    if (!sheet) return reply_({ ok: false, error: 'The Sheet has no "' + tab.sheetName + '" tab yet.' });
    var table = readTable_(sheet);
    if (tab === INTUITION_TAB && table.headers[0] !== 'batch') {
      return reply_({ ok: false, error: 'The Sheet is still in the old layout. Move it to one row per batch first.' });
    }
    for (var i = 0; i < tab.requiredHeaders.length; i++) {
      if (table.headers.indexOf(tab.requiredHeaders[i]) === -1) {
        return reply_({ ok: false, error: 'The Sheet is missing the column "' + tab.requiredHeaders[i] + '".' });
      }
    }
    table.today = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');

    var result = action(table, data);
    if (result.ok && result.changed) {
      writeTable_(sheet, table);
      delete result.changed;
    }
    return reply_(result);
  } finally {
    lock.releaseLock();
  }
}

// Intuition tab actions.
var ACTIONS = {
  list: listRows_,

  create: function (table, data) {
    var values = data.values;
    if (!values || typeof values !== 'object') return fail_('Bad request.');
    var name = String(values.batch || '').trim();
    var nameProblem = nameError_(name, function (n) { return runningRow_(table, n); });
    if (nameProblem) return fail_(nameProblem);
    var lastDay = String(values.last_day || '').trim();
    if (!isIsoDate_(lastDay)) return fail_('Please choose the last day of the program.');
    if (lastDay < table.today) return fail_('This last day has already passed. Pick the program\'s real last day.');

    var row = table.headers.map(function (header) {
      if (header === 'batch') return name;
      if (header === 'ended' || header === 'show_on_main') return '';
      if (header === 'created_at') return new Date().toISOString();
      return has_(values, header) ? String(values[header]).trim() : '';
    });
    table.rows.push(row);
    if (isTrue_(values.show_on_main)) feature_(table, row);
    return { ok: true, changed: true, batch: name };
  },

  update: function (table, data) {
    var values = data.values;
    if (!values || typeof values !== 'object') return fail_('Bad request.');
    var row = runningRow_(table, data.batch);
    if (!row) return fail_(missingRunning_(table, data.batch));
    var newName = renameTo_(data);
    if (newName) {
      var nameProblem = nameError_(newName, function (n) { return runningRow_(table, n); });
      if (nameProblem) return fail_(nameProblem);
    }
    if (has_(values, 'last_day') && !isIsoDate_(String(values.last_day).trim())) {
      return fail_('Please choose the last day of the program.');
    }

    // Every check has passed: only now does any cell change.
    var written = 0;
    table.headers.forEach(function (header, i) {
      if (!has_(values, header) || LOCKED_FIELDS.indexOf(header) !== -1) return;
      if (header === 'show_on_main') {
        if (isTrue_(values[header])) feature_(table, row);
        else row[i] = '';
      } else {
        row[i] = String(values[header]).trim();
      }
      written++;
    });
    return renamed_(table, row, newName, { ok: true, changed: true, written: written });
  },

  end: function (table, data) {
    var row = runningRow_(table, data.batch);
    if (!row) return fail_(missingRunning_(table, data.batch));
    set_(table, row, 'ended', table.today);
    set_(table, row, 'show_on_main', '');
    return { ok: true, changed: true };
  },

  reopen: function (table, data) {
    var name = String(data.batch || '');
    if (runningRow_(table, name)) return fail_('A running batch already uses this link name.');
    var row = newest_(table, table.rows.filter(function (r) { return get_(table, r, 'batch') === name; }));
    if (!row) return fail_('No ended batch has this link name.');
    var lastDay = get_(table, row, 'last_day');
    if (!isIsoDate_(lastDay) || lastDay < table.today) {
      return fail_('Its last day has passed. Use it as a starting point instead.');
    }
    set_(table, row, 'ended', '');
    return { ok: true, changed: true };
  },

  feature: function (table, data) {
    var row = runningRow_(table, data.batch);
    if (!row) return fail_(missingRunning_(table, data.batch));
    feature_(table, row);
    return { ok: true, changed: true };
  },
};

// Programs tab actions (Happiness, Sahaj Samadhi, YES!+ / HPY).
var PROGRAM_ACTIONS = {
  list: listRows_,

  create: function (table, data) {
    var values = data.values;
    if (!values || typeof values !== 'object') return fail_('Bad request.');
    var program = String(values.program || '').trim();
    if (PROGRAM_KEYS.indexOf(program) === -1) return fail_('Please choose a program.');
    var name = String(values.batch || '').trim();
    var nameProblem = nameError_(name, function (n) { return programRunningRow_(table, program, n); });
    if (nameProblem) return fail_(nameProblem);
    var datesProblem = programDatesError_(
      String(values.first_day || '').trim(), String(values.last_day || '').trim(), table.today);
    if (datesProblem) return fail_(datesProblem);

    table.rows.push(table.headers.map(function (header) {
      if (header === 'program') return program;
      if (header === 'batch') return name;
      if (header === 'ended') return '';
      if (header === 'created_at') return new Date().toISOString();
      return has_(values, header) ? String(values[header]).trim() : '';
    }));
    return { ok: true, changed: true, batch: name };
  },

  update: function (table, data) {
    var values = data.values;
    if (!values || typeof values !== 'object') return fail_('Bad request.');
    var row = programRunningRow_(table, data.program, data.batch);
    if (!row) return fail_(missingProgramRunning_(table, data.program, data.batch));
    var newName = renameTo_(data);
    if (newName) {
      var nameProblem = nameError_(newName, function (n) { return programRunningRow_(table, data.program, n); });
      if (nameProblem) return fail_(nameProblem);
    }
    if (has_(values, 'first_day') || has_(values, 'last_day')) {
      var datesProblem = programDatesError_(
        has_(values, 'first_day') ? String(values.first_day).trim() : get_(table, row, 'first_day'),
        has_(values, 'last_day') ? String(values.last_day).trim() : get_(table, row, 'last_day'),
        table.today);
      if (datesProblem) return fail_(datesProblem);
    }
    // Every check has passed: only now does any cell change.
    var written = writeValues_(table, row, values, PROGRAM_LOCKED_FIELDS);
    return renamed_(table, row, newName, { ok: true, changed: true, written: written });
  },

  end: function (table, data) {
    var row = programRunningRow_(table, data.program, data.batch);
    if (!row) return fail_(missingProgramRunning_(table, data.program, data.batch));
    set_(table, row, 'ended', table.today);
    return { ok: true, changed: true };
  },
};

// Settings tab actions: one row per program.
var SETTINGS_ACTIONS = {
  list: listRows_,

  update: function (table, data) {
    var values = data.values;
    if (!values || typeof values !== 'object') return fail_('Bad request.');
    var program = String(data.program || '');
    if (PROGRAM_KEYS.indexOf(program) === -1) return fail_('Please choose a program.');
    // If the row was ever duplicated by hand, change the last one (a later row wins when read).
    var matching = table.rows.filter(function (r) { return get_(table, r, 'program') === program; });
    var row = matching[matching.length - 1];
    if (!row) {
      row = table.headers.map(function (header) { return header === 'program' ? program : ''; });
      table.rows.push(row);
    }
    return { ok: true, changed: true, written: writeValues_(table, row, values, ['program']) };
  },
};

// ---- Tabs ----

// No `tab` in the request = the Intuition tab: the first sheet, exactly as before tabs existed.
var INTUITION_TAB = { sheetName: null, requiredHeaders: REQUIRED_HEADERS, actions: ACTIONS };
var TABS = {
  programs: { sheetName: 'Programs', requiredHeaders: PROGRAM_HEADERS, actions: PROGRAM_ACTIONS },
  settings: { sheetName: 'Settings', requiredHeaders: SETTINGS_HEADERS, actions: SETTINGS_ACTIONS },
};

// ---- Sheet access ----

function listRows_(table) {
  var filled = table.rows.filter(function (r) { return r.some(function (cell) { return cell !== ''; }); });
  return { ok: true, rows: filled.map(function (r) { return toObject_(table, r); }) };
}

// Copies the sent values into the row, skipping locked columns; returns how many were written.
function writeValues_(table, row, values, lockedFields) {
  var written = 0;
  table.headers.forEach(function (header, i) {
    if (!has_(values, header) || lockedFields.indexOf(header) !== -1) return;
    row[i] = String(values[header]).trim();
    written++;
  });
  return written;
}

function readTable_(sheet) {
  var lastRow = sheet.getLastRow();
  var lastColumn = sheet.getLastColumn();
  if (lastRow < 1 || lastColumn < 1) return { headers: [], rows: [] };
  var grid = sheet.getRange(1, 1, lastRow, lastColumn).getValues().map(function (line) {
    return line.map(cellText_);
  });
  return {
    headers: grid[0].map(function (h) { return h.trim(); }),
    // Empty rows are kept in place (so writing back never shifts rows); list skips them.
    rows: grid.slice(1),
  };
}

// One write for the whole table, so every change of an action lands together or not at all.
// Plain text, so phone numbers like "+91 97160 30423" and dates stay exactly as typed.
function writeTable_(sheet, table) {
  var range = sheet.getRange(2, 1, table.rows.length, table.headers.length);
  range.setNumberFormat('@');
  range.setValues(table.rows);
  SpreadsheetApp.flush();
}

// Cells hand-edited in the Sheet may come back as dates or checkboxes; read them as the text the site expects.
function cellText_(value) {
  if (Object.prototype.toString.call(value) === '[object Date]') {
    return Utilities.formatDate(value, TIME_ZONE, 'yyyy-MM-dd');
  }
  if (value === true) return 'TRUE';
  if (value === false || value === null || value === undefined) return '';
  return String(value).trim();
}

// ---- Batch rules (mirror js/batches.js) ----

function get_(table, row, header) {
  return row[table.headers.indexOf(header)] || '';
}

function set_(table, row, header, value) {
  row[table.headers.indexOf(header)] = value;
}

function isRunning_(table, row) {
  if (get_(table, row, 'ended') !== '') return false;
  var lastDay = get_(table, row, 'last_day');
  if (!isIsoDate_(lastDay)) return true;
  return table.today <= addDays_(lastDay, GRACE_DAYS);
}

// Newest by created time; a later row wins a tie.
function newest_(table, rows) {
  var best = null;
  rows.forEach(function (r) {
    if (best === null || get_(table, r, 'created_at') >= get_(table, best, 'created_at')) best = r;
  });
  return best;
}

function runningRow_(table, name) {
  name = String(name || '');
  return newest_(table, table.rows.filter(function (r) {
    return get_(table, r, 'batch') === name && isRunning_(table, r);
  }));
}

function missingRunning_(table, name) {
  var known = table.rows.some(function (r) { return get_(table, r, 'batch') === String(name || ''); });
  return known
    ? 'This batch has ended. Reopen it or use it as a starting point.'
    : 'No running batch has this link name.';
}

// isTaken(name) says whether a running batch (of the same program, on the Programs tab) already uses the name.
function nameError_(name, isTaken) {
  if (name === '') return 'Please type a link name.';
  if (!NAME_PATTERN.test(name)) {
    return 'Use only small letters, numbers and dashes (no dash at the start or end), up to 40 characters.';
  }
  if (RESERVED_NAMES.indexOf(name) !== -1) return '"' + name + '" is used by the website itself. Please pick another name.';
  if (isTaken(name)) return '"' + name + '" is already used by a running batch.';
  return null;
}

// The new link name an update asks for, or '' when it does not rename (no newName, blank, or the same name).
function renameTo_(data) {
  var newName = String(data.newName || '').trim();
  return newName !== '' && newName !== String(data.batch || '') ? newName : '';
}

// Applies an update's rename (if any) to the row and adds the new name to the reply.
// Call only after every check has passed.
function renamed_(table, row, newName, result) {
  if (!newName) return result;
  set_(table, row, 'batch', newName);
  result.batch = newName;
  return result;
}

// ---- Programs tab rules ----

// An adult batch runs until its last day ends (India time): no 15-day grace, unlike Intuition.
// Keep in step with isUpcoming in the program site's shared/js/programs.js.
function isProgramRunning_(table, row) {
  var lastDay = get_(table, row, 'last_day');
  return get_(table, row, 'ended') === '' && isIsoDate_(lastDay) && table.today <= lastDay;
}

function programRunningRow_(table, program, name) {
  program = String(program || '');
  name = String(name || '');
  return newest_(table, table.rows.filter(function (r) {
    return get_(table, r, 'program') === program && get_(table, r, 'batch') === name && isProgramRunning_(table, r);
  }));
}

function missingProgramRunning_(table, program, name) {
  var known = table.rows.some(function (r) {
    return get_(table, r, 'program') === String(program || '') && get_(table, r, 'batch') === String(name || '');
  });
  return known ? 'This batch has ended. Use it as a starting point.' : 'No running batch has this link name.';
}

function programDatesError_(firstDay, lastDay, today) {
  if (!isIsoDate_(firstDay)) return 'Please choose the first day of the program.';
  if (!isIsoDate_(lastDay)) return 'Please choose the last day of the program.';
  if (lastDay < firstDay) return 'The last day is before the first day. Please check the dates.';
  if (lastDay < today) return 'This last day has already passed. Pick the program\'s real last day.';
  return null;
}

function feature_(table, chosen) {
  table.rows.forEach(function (r) { set_(table, r, 'show_on_main', r === chosen ? 'TRUE' : ''); });
}

function addDays_(isoDate, days) {
  var p = isoDate.split('-');
  return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + days)).toISOString().slice(0, 10);
}

function isIsoDate_(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isTrue_(value) {
  return value === true || String(value || '').trim().toLowerCase() === 'true';
}

function has_(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function toObject_(table, row) {
  var obj = {};
  table.headers.forEach(function (h, i) { obj[h] = row[i] || ''; });
  return obj;
}

function fail_(error) {
  return { ok: false, error: error };
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
