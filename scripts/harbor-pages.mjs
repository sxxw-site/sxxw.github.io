import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'parse5';
import { indexingPolicy } from './seo-policy.mjs';

const routes = ['', 'support/', 'privacy/', 'terms/', 'open-source/'].map(section => `/apps/harbor/${section}`);
const localized = (language, path) => language === 'zh-hans' ? path : `/${language}${path}`;
const attr = (node, name) => node.attrs.find(a => a.name === name)?.value;
const normalize = text => text.replace(/\s+/g, ' ').trim();
const textContent = node => node.value ?? (node.childNodes ?? []).map(textContent).join('');

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

function checkMetadata(nodes, url, canonical, index) {
  const links = nodes.filter(node => node.tagName === 'link' && attr(node, 'rel')?.toLowerCase().split(/\s+/).includes('canonical'));
  assert.equal(links.length, 1, `${url}: expected one canonical link`);
  assert.equal(attr(links[0], 'href'), canonical, `${url}: canonical`);
  const robots = nodes.filter(node => node.tagName === 'meta' && attr(node, 'name')?.toLowerCase() === 'robots');
  assert.equal(robots.length, 1, `${url}: expected one robots directive`);
  const tokens = new Set(attr(robots[0], 'content')?.toLowerCase().split(/[,\s]+/));
  assert.ok(tokens.has('follow') && !tokens.has('nofollow') && !tokens.has('none'), `${url}: robots must allow follow`);
  assert.ok(tokens.has('index') === index && tokens.has('noindex') === !index, `${url}: robots indexability`);
}

function checkFaq(nodes, schema, url, language) {
  const lists = nodes.filter(node => attr(node, 'class')?.split(/\s+/).includes('product-faq-list'));
  assert.equal(lists.length, 1, `${url}: expected one FAQ list`);
  const items = lists[0].childNodes.filter(node => node.tagName === 'details');
  const faqs = schema.filter(node => node['@type'] === 'FAQPage');
  assert.equal(faqs.length, 1, `${url}: expected one FAQPage`);
  const { mainEntity, inLanguage } = faqs[0];
  assert.equal(inLanguage, language, `${url}: FAQPage language`);
  assert.ok(items.length && Array.isArray(mainEntity) && items.length === mainEntity.length, `${url}: FAQ count mismatch`);
  items.forEach((item, i) => {
    const label = `${url}: FAQ #${i + 1}`;
    const [summary, answer, extra] = item.childNodes.filter(node => node.tagName);
    assert.ok(summary?.tagName === 'summary' && answer?.tagName === 'p' && !extra, `${label}: unexpected markup`);
    const question = mainEntity[i];
    assert.equal(question?.['@type'], 'Question', label);
    assert.equal(question.acceptedAnswer?.['@type'], 'Answer', label);
    for (const [field, value, element] of [['question', question.name, summary], ['answer', question.acceptedAnswer.text, answer]]) {
      assert.ok(typeof value === 'string' && value.trim(), `${label}: missing ${field}`);
      assert.equal(normalize(value), normalize(textContent(element)), `${label}: ${field} differs from displayed text`);
    }
  });
  return items.length;
}

function* references(nodes) {
  for (const node of nodes) {
    if (!['a', 'link', 'img', 'script', 'source'].includes(node.tagName)) continue;
    for (const { name, value } of node.attrs) {
      if (name === 'href' || name === 'src') yield value;
      if (name === 'srcset') {
        for (const [, src] of value.matchAll(/(?:^|,)\s*(data:\S+|[^\s,]+)(?:\s+[^,]*)?/gi)) yield src;
      }
    }
  }
}

// Resolve against the requested locale, even when its canonical URL is a fallback.
function localReferences(root, origin) {
  const files = new Map();
  const anchors = new Map();
  return (url, reference) => {
    assert.ok(reference.trim(), `${url}: empty reference`);
    const target = new URL(reference, url);
    if (target.origin !== origin) return false;
    const label = `${url} -> ${reference}`;
    const pathname = decodeURIComponent(target.pathname);
    assert.ok(!pathname.split('/').includes('..'), `Invalid local path: ${label}`);
    let file = files.get(pathname);
    if (!file) {
      file = join(root, pathname);
      if (statSync(file, { throwIfNoEntry: false })?.isDirectory()) file = join(file, 'index.html');
      assert.ok(statSync(file, { throwIfNoEntry: false })?.isFile(), `Missing local target: ${label}`);
      files.set(pathname, file);
    }
    if (target.hash && file.endsWith('.html')) {
      if (!anchors.has(file)) {
        const ids = new Map();
        for (const node of elements(parse(readFileSync(file, 'utf8')))) {
          const id = attr(node, 'id');
          if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
        }
        anchors.set(file, ids);
      }
      const id = decodeURIComponent(target.hash.slice(1));
      assert.equal(anchors.get(file).get(id) ?? 0, 1, `Expected one anchor: ${label}`);
    }
    return true;
  };
}

export function checkHarborPages({ root, origin, languageCatalog, readPage }) {
  const checkReference = localReferences(root, origin);
  const counts = { pages: 0, questions: 0, references: 0 };
  for (const entry of languageCatalog) {
    const language = entry.code.toLowerCase().replaceAll('_', '-');
    for (const path of routes) {
      const url = origin + localized(language, path);
      const html = readPage(url);
      assert.ok(html, `Missing Harbor page: ${url}`);
      const policy = indexingPolicy(path, language);
      const canonical = origin + localized(policy.canonicalLanguage, path);
      const nodes = [...elements(parse(html))];
      checkMetadata(nodes, url, canonical, policy.index);
      const main = nodes.find(node => node.tagName === 'main');
      assert.ok(main && attr(main, 'lang') === policy.contentLanguage, `${url}: main content language`);
      const schema = nodes.filter(node => node.tagName === 'script' && attr(node, 'type') === 'application/ld+json')
        .flatMap(node => JSON.parse(textContent(node)));
      const type = path === '/apps/harbor/' ? 'SoftwareApplication' : 'WebPage';
      const primary = schema.find(node => node['@type'] === type);
      assert.equal(primary?.url, canonical, `${url}: ${type} canonical`);
      assert.equal(primary.inLanguage, policy.contentLanguage, `${url}: ${type} language`);
      if (path === '/apps/harbor/support/') counts.questions += checkFaq(nodes, schema, url, policy.contentLanguage);
      for (const ref of references(nodes)) if (checkReference(url, ref)) counts.references++;
      counts.pages++;
    }
  }
  return counts;
}
