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

const ruleText = (rule) => rule.join(' ');

test('_redirects: every line is "<from> <to> 200", or a 301 from an old .html address or a trailing slash to its clean form', () => {
  for (const rule of rules) {
    assert.equal(rule.length, 3, ruleText(rule));
    const [from, to, status] = rule;
    if (status === '301') {
      const oldHtml = from.endsWith('.html') && to === from.slice(0, -'.html'.length);
      const trailingSlash = from.endsWith('/') && !from.includes(':') && to === from.slice(0, -1);
      assert.ok(oldHtml || trailingSlash, ruleText(rule));
    } else {
      assert.equal(status, '200', ruleText(rule));
    }
  }
});

test('_redirects has a share line and a batch line for every program, explicit lines first', () => {
  for (const p of PROGRAM_DIRS) {
    const fromList = rules.map(([from]) => from);
    const placeholder = fromList.indexOf(`/${p}/:name`);
    assert.ok(placeholder >= 0, `/${p}/:name line`);
    assert.deepEqual(rules[placeholder], [`/${p}/:name`, `/${p}/`, '200']);
    assert.ok(rules.some((r) => ruleText(r) === `/${p}/:name/ /${p}/ 200`), `/${p}/:name/ line`);
    assert.ok(fromList.indexOf(`/${p}/:name/`) > placeholder, `/${p}/:name/ comes after /${p}/:name`);
    const lineAbove = (from) => {
      const at = fromList.indexOf(from);
      assert.ok(at >= 0 && at < placeholder, `${from} needs a line above /${p}/:name`);
      return rules[at];
    };
    // Every real top-level file other than index.html needs its own lines above the placeholders,
    // so a file added later without a rule fails here. A page needs three: the clean address rewrites
    // to itself (pretty URLs then find <f>.html; a rewrite to <f>.html would loop on Cloudflare's 308),
    // and the old .html address and the address with a trailing slash (:name and :name/ would catch
    // them) move to the clean one.
    const entries = readdirSync(site(p)).filter((f) => !f.startsWith('.'));
    const files = entries.filter((f) => f !== 'index.html' && statSync(site(`${p}/${f}`)).isFile());
    assert.ok(files.includes('share.html'), `${p} has a share page`);
    for (const file of files) {
      if (file.endsWith('.html')) {
        const clean = `/${p}/${file.slice(0, -'.html'.length)}`;
        assert.deepEqual(lineAbove(clean), [clean, clean, '200'], `${clean} rewrites to itself`);
        assert.deepEqual(lineAbove(`/${p}/${file}`), [`/${p}/${file}`, clean, '301'], `/${p}/${file} moves to ${clean}`);
        assert.deepEqual(lineAbove(`${clean}/`), [`${clean}/`, clean, '301'], `${clean}/ moves to ${clean}`);
      } else {
        assert.deepEqual(lineAbove(`/${p}/${file}`), [`/${p}/${file}`, `/${p}/${file}`, '200'], `/${p}/${file} serves itself`);
      }
    }
    // /<p>/:name/ would shadow a subfolder page, so no subfolder may have an index.html.
    for (const dir of entries.filter((f) => statSync(site(`${p}/${f}`)).isDirectory())) {
      assert.ok(!existsSync(site(`${p}/${dir}/index.html`)), `/${p}/${dir}/ would be shadowed by /${p}/:name/`);
    }
  }
});

test('_redirects: no line points outside site/', () => {
  const served = new Set(rules.filter(([, , status]) => status === '200').map(([from]) => from));
  for (const [, to, status] of rules) {
    assert.ok(to.startsWith('/') && !to.startsWith('//') && !to.includes('..'), to);
    if (status === '301') {
      assert.ok(served.has(to), `${to} has its own 200 line`);
      continue;
    }
    // A clean page address is served from <f>.html by Cloudflare's pretty URLs.
    const bare = to.slice(1);
    const target = to.endsWith('/') ? `${bare}index.html` : existsSync(site(bare)) ? bare : `${bare}.html`;
    assert.ok(existsSync(site(target)), `${to} exists in site/`);
  }
});

test('_headers keeps the pages.dev copy out of search engines', () => {
  const lines = readFileSync(site('_headers'), 'utf8').split('\n')
    .filter((line) => line.trim() !== '' && !line.trim().startsWith('#'));
  assert.deepEqual(lines, ['https://karanrohera.pages.dev/*', '  X-Robots-Tag: noindex']);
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
  assert.equal(batchLink('hp', 'Dec Rohini'), 'karanrohera.com/hp/dec-rohini');
  assert.equal(batchLink('sahaj', '  '), '');
});
