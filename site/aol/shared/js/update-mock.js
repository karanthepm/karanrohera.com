// DEV PREVIEW ONLY: a pretend save script for /aol/update?data=sample&mock=1, so the page can be
// clicked through without touching the real Sheet. Not linked from any page.
// Passcode: anything except "wrong". Changes live in memory until the page reloads.
// Same rules as apps-script/Code.gs, in a simpler form.
import { BATCH_FIELDS, nameError } from './update.js';

const LOCKED = ['program', 'batch', 'ended', 'created_at'];

export function createMockScript(programRows, settingsRows, today) {
  const programs = programRows.map((r) => ({ ...r }));
  const settings = settingsRows.map((r) => ({ ...r }));
  const fail = (error) => ({ ok: false, error });
  const isRunning = (r) => r.ended === '' && today <= r.last_day;
  const findRunning = (program, batch) => programs.find((r) => r.program === program && r.batch === batch && isRunning(r));

  function programsAction({ action, program, batch, newName, values = {} }) {
    if (action === 'list') return { ok: true, rows: programs.map((r) => ({ ...r })) };
    if (action === 'create') {
      if (findRunning(values.program, values.batch)) return fail(`"${values.batch}" is already used by a running batch.`);
      if (!values.last_day) return fail('Please choose the last day of the program.');
      if (values.last_day < today) return fail("This last day has already passed. Pick the program's real last day.");
      const row = { program: values.program, batch: values.batch, ended: '', created_at: new Date().toISOString() };
      for (const field of BATCH_FIELDS) row[field] = values[field] ?? '';
      programs.push(row);
      return { ok: true, changed: true, batch: row.batch };
    }
    const row = findRunning(program, batch);
    if (!row) return fail('No running batch has this link name.');
    if (action === 'update') {
      // As the script: a newName (not blank, not the old name) renames; any refusal writes nothing.
      const renameTo = String(newName ?? '').trim();
      const renaming = renameTo !== '' && renameTo !== batch;
      if (renaming) {
        const problem = nameError(renameTo, program, programs, today);
        if (problem) return fail(problem);
      }
      for (const [field, value] of Object.entries(values)) {
        if (BATCH_FIELDS.includes(field) && !LOCKED.includes(field)) row[field] = value;
      }
      if (renaming) row.batch = renameTo;
      return { ok: true, changed: true, batch: row.batch };
    }
    if (action === 'end') {
      row.ended = today;
      return { ok: true, changed: true };
    }
    return fail('Unknown action.');
  }

  function settingsAction({ action, program, values = {} }) {
    if (action === 'list') return { ok: true, rows: settings.map((r) => ({ ...r })) };
    if (action === 'update') {
      let row = settings.find((r) => r.program === program);
      if (!row) {
        row = { program, for_line: '', interest_form: '' };
        settings.push(row);
      }
      Object.assign(row, values);
      return { ok: true, changed: true };
    }
    return fail('Unknown action.');
  }

  return async function send(body) {
    await new Promise((resolve) => setTimeout(resolve, 300)); // feel of a network call
    if (body.passcode === 'wrong') return fail('Wrong passcode.');
    return body.tab === 'settings' ? settingsAction(body) : programsAction(body);
  };
}
