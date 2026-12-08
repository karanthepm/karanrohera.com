import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const site = (path = '') => new URL(`../site/${path}`, import.meta.url);
const read = (path) => readFileSync(site(path), 'utf8');
const filesUnder = (dir) => readdirSync(site(dir), { withFileTypes: true }).flatMap((entry) => {
  const path = `${dir}/${entry.name}`;
  return entry.isDirectory() ? filesUnder(path) : [path];
});

const PUBLIC_PAGES = ['aol/index.html', 'aol/hp/index.html', 'aol/sahaj/index.html', 'aol/youth/index.html', 'aol/ip/index.html'];

test('no page has a photo credit', () => {
  const html = filesUnder('aol').filter((f) => f.endsWith('.html'));
  const css = filesUnder('aol').filter((f) => f.endsWith('.css'));
  assert.ok(html.length > 0 && css.length > 0);
  for (const file of html) assert.doesNotMatch(read(file), /class="credit"/, file);
  for (const file of css) assert.doesNotMatch(read(file), /\.credit\b/, file);
});

test('public pages carry the footer, private ones do not', () => {
  for (const file of PUBLIC_PAGES) {
    const text = read(file);
    const match = text.match(/<p class="crafted">([\s\S]*?)<\/p>/);
    assert.ok(match, `${file}: no <p class="crafted">`);
    const plain = match[1].replace(/<[^>]+>/g, '');
    assert.equal(plain, 'Crafted with ♥ by Karan The PM Builder', file);
    assert.match(match[1], /<span[^>]*aria-label="love"[^>]*>♥<\/span>/, `${file}: heart needs aria-label="love"`);
    // Last element in .page: only <noscript> may follow it.
    const after = text.slice(text.indexOf(match[0]) + match[0].length, text.indexOf('</div>\n  <script'));
    assert.match(after.trim(), /^<noscript>[\s\S]*<\/noscript>$/, `${file}: crafted line is not last before <noscript>`);
  }
  const privatePages = filesUnder('aol').filter((f) => /\/(share|update)\.html$/.test(f));
  assert.equal(privatePages.length, 6);
  for (const file of privatePages) assert.doesNotMatch(read(file), /crafted/, file);
});

test('on /aol/ip the crafted line sits outside the hidden fallback footer', () => {
  const text = read('aol/ip/index.html');
  const footerEnd = text.indexOf('</footer>');
  assert.ok(footerEnd > 0);
  assert.ok(text.indexOf('<p class="crafted">') > footerEnd);
});
