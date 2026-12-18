import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkHarborPages } from './harbor-pages.mjs';

const origin = 'https://sxxw.site';
const support = origin + '/fr/apps/harbor/support/';

// French has its own product page, but renders English documents at French URLs.
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'harbor-pages-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pages = new Map();
  for (const section of ['', 'support/', 'privacy/', 'terms/', 'open-source/']) {
    const lang = section ? 'en' : 'fr';
    const canonical = origin + '/' + lang + '/apps/harbor/' + section;
    const schema = [{ '@type': section ? 'WebPage' : 'SoftwareApplication', url: canonical, inLanguage: lang }];
    let content = '';
    if (section === 'support/') {
      schema.push({ '@type': 'FAQPage', inLanguage: lang, mainEntity: [
        { '@type': 'Question', name: 'A & B?', acceptedAnswer: { '@type': 'Answer', text: 'Yes, both.' } },
      ] });
      content = `<details><summary>Checksum</summary><p>123</p></details>
        <div class="product-faq-list"><details open><summary>A &amp; B?</summary><p>Yes,  <em>both.</em></p></details></div>`;
    }
    const html = `<link rel="canonical" href="${canonical}"><meta name="robots" content="${section ? 'noindex' : 'index'},follow">
      <script type="application/ld+json">${JSON.stringify(schema)}</script><main lang="${lang}">${content}</main>`;
    const target = join(root, new URL(canonical).pathname);
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, 'index.html'), html);
    pages.set(origin + '/fr/apps/harbor/' + section, { html });
  }
  const page = pages.get(support);
  const readPage = url => pages.get(url)?.html;
  return { root, page, pages, check: () => checkHarborPages({ root, origin, languageCatalog: [{ code: 'fr' }], readPage }) };
}

test('Harbor compares decoded FAQ text only inside the support FAQ list', t => {
  const { check, page } = fixture(t);
  assert.deepEqual(check(), { pages: 5, questions: 1, references: 5 });
  const original = page.html;
  page.html = original.replace('A &amp; B?', 'Different?');
  assert.throws(check, /support.*FAQ #1: question differs/);
  page.html = original.replace('Yes, both.', 'No.');
  assert.throws(check, /FAQ #1: answer differs/);
  page.html = original.replace('FAQPage', 'WebPage');
  assert.throws(check, /expected one FAQPage/);
  page.html = original.replace('</details></div>', '</details><details></details></div>');
  assert.throws(check, /FAQ count mismatch/);
});

test('local links resolve against the requested URL, decoding fragments and ignoring external targets', t => {
  const { root, page, check } = fixture(t);
  const dir = join(root, 'fr/apps/harbor/privacy');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'index.html');
  page.html += `<a href="../privacy/?from=help#caf%C3%A9">section</a>
    <a href="mailto:test@example.invalid">email</a><a href="https://example.invalid/absent/">external</a>`;
  assert.throws(check, /Missing local target: .*support.*privacy/);
  writeFileSync(file, '<div data-id="café"></div>');
  assert.throws(check, /Expected one anchor/);
  writeFileSync(file, '<h2 id="café">Title</h2>');
  assert.equal(check().references, 6);
  writeFileSync(file, '<div id="café"></div><div id="café"></div>');
  assert.throws(check, /Expected one anchor/);
});

test('local assets include srcset candidates, scripts and same-origin downloads', t => {
  const { root, page, check } = fixture(t);
  const original = page.html;
  page.html += '<img src="">';
  assert.throws(check, /empty reference/);
  page.html = original;
  writeFileSync(join(root, 'icon.png'), 'fixture');
  page.html += '<img src="/icon.png" srcset="/icon.png 1x, /large.png 2x">';
  assert.throws(check, /Missing local target: .*large\.png/);
  writeFileSync(join(root, 'large.png'), 'fixture');
  page.html += '<script src="/bundle.js"></script>';
  assert.throws(check, /Missing local target: .*bundle\.js/);
  writeFileSync(join(root, 'bundle.js'), 'fixture');
  page.html += '<a href="https://sxxw.site/kit.tar.gz">download</a>';
  assert.throws(check, /Missing local target: .*kit\.tar\.gz/);
});

test('Harbor requires fallback documents and their canonical, indexing and body language', t => {
  const { check, pages, page } = fixture(t);
  const original = page.html;
  page.html = original.replace('noindex,follow', 'index,noindex,follow');
  assert.throws(check, /indexability/);
  page.html = original.replace('noindex,follow', 'noindex,nofollow');
  assert.throws(check, /must allow follow/);
  page.html = original + '<meta name="robots" content="index,follow">';
  assert.throws(check, /one robots directive/);
  page.html = original + '<link rel="canonical" href="/">';
  assert.throws(check, /one canonical link/);
  page.html = original.replace('/en/', '/fr/');
  assert.throws(check, /canonical/);
  page.html = original.replace('lang="en"', 'lang="fr"');
  assert.throws(check, /main content language/);
  page.html = original;
  pages.delete(origin + '/fr/apps/harbor/open-source/');
  assert.throws(check, /Missing Harbor page: .*open-source/);
});
