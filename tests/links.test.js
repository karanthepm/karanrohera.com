import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { batchFromLocation, toProgramBatches } from '../site/shared/js/programs.js';
import { batchFromPath } from '../site/ip/js/batches.js';
import { PROGRAM_ORDER } from '../site/shared/js/config.js';
import { buildListModel } from '../site/shared/js/program-page.js';
import { buildCoverModel } from '../site/shared/js/cover.js';
import { batchLink } from '../site/shared/js/update.js';

const site = (path = '') => new URL(`../site/${path}`, import.meta.url);

// ---- Reading the batch from the address ----

test('batch from path', () => {
  assert.equal(batchFromLocation('/hp/dec', '', '/hp/'), 'dec');
  assert.equal(batchFromLocation('/hp/dec/', '', '/hp/'), 'dec');
  assert.equal(batchFromLocation('/hp/Dec%20', '', '/hp/'), 'dec');
  assert.equal(batchFromLocation('/hp/', '?batch=Jan', '/hp/'), 'jan');
  assert.equal(batchFromLocation('/hp/', '', '/hp/'), null);
  assert.equal(batchFromLocation('/hp/index.html', '', '/hp/'), null);
});

test('batch from path: spaces become dashes; previews keep working on a path link', () => {
  assert.equal(batchFromLocation('/hp/Dec%20Rohini', '', '/hp/'), 'dec-rohini');
  assert.equal(batchFromLocation('/hp/dec-rohini', '?data=sample', '/hp/'), 'dec-rohini');
  assert.equal(batchFromLocation('/hp/index.html', '?batch=Jan', '/hp/'), 'jan');
  assert.equal(batchFromLocation('/sahaj/dec', '', '/sahaj/'), 'dec');
});

test('batch from path: the share page reads ?batch=, never its own name', () => {
  assert.equal(batchFromLocation('/hp/share', '?batch=Dec', '/hp/'), 'dec');
  assert.equal(batchFromLocation('/hp/share.html', '?batch=Dec', '/hp/'), 'dec');
  assert.equal(batchFromLocation('/hp/share', '', '/hp/'), null);
});

test('ip twin agrees', () => {
  assert.equal(batchFromPath('/ip/dec', ''), 'dec');
  assert.equal(batchFromPath('/ip/dec/', ''), 'dec');
  assert.equal(batchFromPath('/ip/Dec%20', ''), 'dec');
  assert.equal(batchFromPath('/ip/', '?batch=Jan'), 'jan');
  assert.equal(batchFromPath('/ip/', ''), null);
  assert.equal(batchFromPath('/ip/index.html', ''), null);
  assert.equal(batchFromPath('/ip/Dec%20Rohini', ''), 'dec-rohini');
  assert.equal(batchFromPath('/ip/winter-rohini', '?data=sample11'), 'winter-rohini');
  assert.equal(batchFromPath('/ip/share', '?batch=Dec'), 'dec');
  assert.equal(batchFromPath('/ip/share.html', '?batch=Dec'), 'dec');
  assert.equal(batchFromPath('/ip/share', ''), null);
});

// ---- Cloudflare rules ----

const PROGRAM_DIRS = ['ip', ...PROGRAM_ORDER];
const rules = readFileSync(site('_redirects'), 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line !== '' && !line.startsWith('#'))
  .map((line) => line.split(/\s+/));

test('_redirects: every line is "<from> <to> 200"', () => {
  for (const rule of rules) {
    assert.equal(rule.length, 3, rule.join(' '));
    assert.equal(rule[2], '200', rule.join(' '));
  }
});

test('_redirects has a share line and a batch line for every program, explicit lines first', () => {
  for (const p of PROGRAM_DIRS) {
    const fromList = rules.map(([from]) => from);
    const placeholder = fromList.indexOf(`/${p}/:name`);
    assert.ok(placeholder >= 0, `/${p}/:name line`);
    assert.deepEqual(rules[placeholder], [`/${p}/:name`, `/${p}/`, '200']);
    assert.ok(rules.some((r) => r.join(' ') === `/${p}/:name/ /${p}/ 200`), `/${p}/:name/ line`);
    assert.ok(fromList.indexOf(`/${p}/:name/`) > placeholder, `/${p}/:name/ comes after /${p}/:name`);
    // Every real top-level file other than index.html needs its own line above the placeholders,
    // so a file added later without a rule fails here.
    const files = readdirSync(site(p)).filter((f) => f !== 'index.html' && !f.startsWith('.') && statSync(site(`${p}/${f}`)).isFile());
    assert.ok(files.includes('share.html'), `${p} has a share page`);
    for (const file of files) {
      const from = `/${p}/${file.replace(/\.html$/, '')}`;
      const at = fromList.indexOf(from);
      assert.ok(at >= 0 && at < placeholder, `${from} needs a line above /${p}/:name`);
      assert.equal(rules[at][1], `/${p}/${file}`, `${from} serves ${file}`);
    }
  }
});

test('_redirects: no line points outside site/', () => {
  for (const [, to] of rules) {
    assert.ok(to.startsWith('/') && !to.startsWith('//') && !to.includes('..'), to);
    const target = to.endsWith('/') ? `${to.slice(1)}index.html` : to.slice(1);
    assert.ok(existsSync(site(target)), `${to} exists in site/`);
  }
});

test('the ip samples live in a folder, not at the top of /ip', () => {
  assert.ok(existsSync(site('ip/sample/sample-data.csv')));
  assert.ok(existsSync(site('ip/sample/sample-data-v1.1.csv')));
});

// ---- Link builders ----

const PHEAD = ['program', 'batch', 'ended', 'first_day', 'last_day', 'created_at', 'teachers', 'venue', 'maps_link',
  'slot1_label', 'slot1_time', 'slot1_link', 'slot2_label', 'slot2_time', 'slot2_link', 'phone_1', 'phone_2'];
const prow = (program, batch) => [program, batch, '', '2026-12-10', '2026-12-13', '2026-12-01T10:00:00Z', 'T', 'Hall', '',
  '', '6 PM', 'https://aolt.in/x', '', '', '', '9999999999', ''];

test('detailsHref and the cover Intuition button use /<program>/<name>', () => {
  const batches = toProgramBatches([PHEAD, prow('hp', 'dec rohini'), prow('sahaj', 'dec')]);
  assert.deepEqual(buildListModel('hp', batches, {}, '2026-12-08').cards.map((c) => c.detailsHref), ['/hp/dec%20rohini']);
  assert.deepEqual(buildListModel('sahaj', batches, {}, '2026-12-08').cards.map((c) => c.detailsHref), ['/sahaj/dec']);
  const IHEAD = ['batch', 'show_on_main', 'ended', 'last_day', 'created_at', 'dates', 'venue'];
  const intuition = [IHEAD, ['winter-rohini', 'TRUE', '', '2027-01-03', '2026-12-01T10:00:00Z', '31st Dec', 'Hall']];
  const tile = buildCoverModel(intuition, batches, {}, '2026-12-08').tiles[0];
  assert.equal(tile.button.href, '/ip/winter-rohini');
});

test('update page shows the full clean link for a name as it is typed', () => {
  assert.equal(batchLink('hp', 'dec'), 'karanrohera.com/hp/dec');
  assert.equal(batchLink('youth', ' jan-rohini '), 'karanrohera.com/youth/jan-rohini');
  assert.equal(batchLink('sahaj', '  '), '');
});
