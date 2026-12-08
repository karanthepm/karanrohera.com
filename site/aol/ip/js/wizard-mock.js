// DEV PREVIEW ONLY — a pretend save script for /aol/ip/update?data=sample11&mock=1, so the wizard
// can be clicked through without touching the real Sheet. Not linked from any page.
// Passcode: anything except "wrong". Changes live in memory until the page reloads.
// It follows the same rules as apps-script/Code.gs, in a simpler form.
import { BATCH_COLUMNS } from './settings.js';
import { isRunning, nameError, canReopen } from './batches.js';
import { rowsToBatches } from './wizard.js';

export function createMockScript(rows, today) {
  const table = rows.map((r) => ({ ...r }));
  const batches = () => rowsToBatches(table);
  const runningIndex = (name) => {
    const all = batches();
    for (let i = all.length - 1; i >= 0; i--) if (all[i].batch === name && isRunning(all[i], today)) return i;
    return -1;
  };
  const feature = (index) => table.forEach((r, i) => { r.show_on_main = i === index ? 'TRUE' : ''; });
  const fail = (error) => ({ ok: false, error });

  return async function send(body) {
    await new Promise((resolve) => setTimeout(resolve, 300)); // feel of a network call
    if (body.passcode === 'wrong') return fail('Wrong passcode.');
    const { action, batch, values = {} } = body;

    if (action === 'list') return { ok: true, rows: table.map((r) => ({ ...r })) };

    if (action === 'create') {
      const problem = nameError(values.batch ?? '', batches(), today, { isNew: true });
      if (problem) return fail(problem);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(values.last_day ?? '')) return fail('Please choose the last day of the program.');
      if (values.last_day < today) return fail("This last day has already passed. Pick the program's real last day.");
      const row = Object.fromEntries(BATCH_COLUMNS.map((k) => [k, values[k] ?? '']));
      Object.assign(row, { ended: '', show_on_main: '', created_at: new Date().toISOString() });
      table.push(row);
      if (values.show_on_main === 'TRUE') feature(table.length - 1);
      return { ok: true, batch: row.batch };
    }

    const index = runningIndex(batch);
    if (action === 'reopen') {
      const all = batches();
      const target = all.map((b, i) => [b, i]).filter(([b]) => b.batch === batch).pop();
      if (!target) return fail('No ended batch has this link name.');
      const check = canReopen(target[0], all, today);
      if (!check.ok) return fail(check.reason);
      table[target[1]].ended = '';
      return { ok: true };
    }
    if (index === -1) return fail('No running batch has this link name.');
    if (action === 'update') {
      // As the script: a newName (not blank, not the old name) renames in the same write; any refusal
      // writes nothing. The name check is create's (pattern, reserved, not used by a running batch).
      const renameTo = String(body.newName ?? '').trim();
      const renaming = renameTo !== '' && renameTo !== batch;
      if (renaming) {
        const problem = nameError(renameTo, batches(), today, { isNew: true });
        if (problem) return fail(problem);
      }
      for (const [key, value] of Object.entries(values)) {
        if (['batch', 'ended', 'created_at'].includes(key) || !BATCH_COLUMNS.includes(key)) continue;
        if (key === 'show_on_main' && value === 'TRUE') feature(index);
        else table[index][key] = value;
      }
      if (!renaming) return { ok: true };
      table[index].batch = renameTo;
      return { ok: true, batch: renameTo };
    }
    if (action === 'end') {
      Object.assign(table[index], { ended: today, show_on_main: '' });
      return { ok: true };
    }
    if (action === 'feature') {
      feature(index);
      return { ok: true };
    }
    return fail('Unknown action.');
  };
}
