import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { legacyTimeTrailsRedirects, legacyTimeTrailsScript } from './legacy-timetrails.mjs';
import { LEGACY_IMPORT_FRAGMENT, legacyTimeTrailsGuideRedirects, legacyTimeTrailsGuideScript, legacyTimeTrailsGuideTargets } from './legacy-timetrails-guides.mjs';
import { assertHreflangAlternates, hreflangAlternates, splitHreflangPath } from './hreflang.mjs';

const root = 'docs';
const origin = 'https://sxxw.site';
const read = (file) => readFileSync(join(root, file), 'utf8');
const languageCatalog = JSON.parse(readFileSync(new URL('../src/i18n/languages.json', import.meta.url), 'utf8'));
const legacyRedirects = legacyTimeTrailsRedirects(languageCatalog.map((language) => language.code));
const legacyFiles = new Map(legacyRedirects.map((entry) => [join(root, entry.sourcePath.slice(1), 'index.html'), entry]));
const legacyGuideRedirects = legacyTimeTrailsGuideRedirects(languageCatalog.map((language) => language.code));
// Historical guide.html documents are deliberately checked explicitly below;
// they are not normal index.html pages collected by htmlFiles().
const legacyGuideFiles = new Map(legacyGuideRedirects.map((entry) => [join(root, entry.outputPath), entry]));
function htmlFiles(dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const file = join(dir, item.name);
    return item.isDirectory() ? htmlFiles(file) : item.name === 'index.html' ? [file] : [];
  });
}
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'))?.[1];
// Prerender escapes these characters in attributes; count the displayed text.
const decodeHtml = (value) => value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (_, entity) => {
  if (entity[0] === '#') return String.fromCodePoint(entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1)));
  return { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: '\u00a0' }[entity.toLowerCase()];
});
// Only exact aliases in the historical manifest take the migration branch.
// An unknown redirect document must still pass every normal content assertion.
const pages = new Map(htmlFiles().filter((file) => !legacyFiles.has(file) && !legacyGuideFiles.has(file)).map((file) => {
  const html = readFileSync(file, 'utf8');
  const url = origin + file.slice(root.length).replace(/index\.html$/, '');
  const links = [...html.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]);
  const canonical = attr(links.find((tag) => attr(tag, 'rel') === 'canonical') ?? '', 'href');
  const robots = attr(html.match(/<meta\b[^>]*name="robots"[^>]*>/)?.[0] ?? '', 'content');
  const ogLocale = attr(html.match(/<meta\b[^>]*property="og:locale"[^>]*>/)?.[0] ?? '', 'content');
  const description = decodeHtml(attr(html.match(/<meta\b[^>]*name="description"[^>]*>/)?.[0] ?? '', 'content') ?? '');
  const alternates = links.filter((tag) => attr(tag, 'rel') === 'alternate' && attr(tag, 'hreflang'))
    .map((tag) => ({ language: attr(tag, 'hreflang'), url: attr(tag, 'href') }));
  for (const match of html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) JSON.parse(match[1]);
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `One main heading: ${url}`);
  assert.ok(html.includes('class="style-switcher-trigger"'), `SSR appearance control: ${url}`);
  assert.ok(canonical?.startsWith(origin + '/'), `Own canonical: ${url}`);
  assert.ok(robots?.includes('follow'), `Explicit crawl policy: ${url}`);
  assert.match(ogLocale ?? '', /^[a-z]{2,3}_(?:[A-Z]{2}|\d{3})$/, `Open Graph locale has a language and territory: ${url}`);
  return [url, { html, canonical, description, ogLocale, index: !robots.includes('noindex'), alternates }];
}));

const sitemap = read('sitemap.xml');
const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const listed = new Set(locations);
assert.equal(listed.size, locations.length, 'Unique sitemap URLs');
for (const [file, redirect] of legacyFiles) {
  assert.ok(existsSync(file), `Historical landing has a migration file: ${redirect.sourcePath}`);
  const html = readFileSync(file, 'utf8');
  const url = origin + redirect.sourcePath;
  const targetUrl = origin + redirect.targetPath;
  const target = pages.get(targetUrl);
  assert.ok(target?.index && target.canonical === targetUrl, `Migration points to a real indexable product page: ${url}`);
  const linkTags = [...html.matchAll(/<link\b[^>]*>/g)].map((match) => match[0]);
  const canonicalTags = linkTags.filter((tag) => attr(tag, 'rel') === 'canonical');
  assert.equal(canonicalTags.length, 1, `One migration canonical: ${url}`);
  assert.equal(attr(canonicalTags[0], 'href'), targetUrl, `Migration canonical matches destination: ${url}`);
  assert.ok(!linkTags.some((tag) => attr(tag, 'hreflang')), `Migration is not a language variant: ${url}`);
  const refreshTags = [...html.matchAll(/<meta\b[^>]*>/g)].map((match) => match[0]).filter((tag) => attr(tag, 'http-equiv')?.toLowerCase() === 'refresh');
  assert.equal(refreshTags.length, 1, `One HTML migration redirect: ${url}`);
  assert.equal(attr(refreshTags[0], 'content'), `0; url=${targetUrl}`, `Immediate script-free redirect matches destination: ${url}`);
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, `One fixed migration script: ${url}`);
  assert.equal(scripts[0][1], legacyTimeTrailsScript(redirect.targetPath), `Migration preserves query/hash with a fixed local destination: ${url}`);
  assert.ok(!/\bsrc\s*=/.test(scripts[0][0]), `Migration needs no external script: ${url}`);
  const anchors = [...html.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]);
  assert.equal(anchors.length, 1, `One usable migration fallback link: ${url}`);
  assert.equal(attr(anchors[0], 'href'), targetUrl, `Migration fallback matches destination: ${url}`);
  assert.equal(attr(html.match(/<meta\b[^>]*name="robots"[^>]*>/)?.[0] ?? '', 'content'), 'index,follow', `Migration remains crawlable for consolidation: ${url}`);
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `One migration heading: ${url}`);
  assert.ok(!listed.has(url), `Migration aliases stay out of sitemap: ${url}`);
}
for (const [file, redirect] of legacyGuideFiles) {
  assert.ok(existsSync(file), `Historical import guide has a migration file: ${redirect.sourcePath}`);
  const html = readFileSync(file, 'utf8');
  const url = origin + redirect.sourcePath;
  const targetUrl = origin + redirect.targetPath;
  for (const path of legacyTimeTrailsGuideTargets(redirect)) {
    const target = pages.get(origin + path);
    assert.ok(target?.index && target.canonical === origin + path, `Import migration points to a real indexable guide: ${url} -> ${path}`);
    assert.equal((target.html.match(/id="data-import"/g) ?? []).length, 1, `Import migration has one authored destination section: ${url} -> ${path}`);
  }
  const linkTags = [...html.matchAll(/<link\b[^>]*>/g)].map((match) => match[0]);
  const canonicalTags = linkTags.filter((tag) => attr(tag, 'rel') === 'canonical');
  assert.equal(canonicalTags.length, 1, `One import migration canonical: ${url}`);
  assert.equal(attr(canonicalTags[0], 'href'), targetUrl, `Import canonical is the clean formal guide without a fragment: ${url}`);
  assert.ok(!linkTags.some((tag) => attr(tag, 'hreflang')), `Import migration is not a language variant: ${url}`);
  const refreshTags = [...html.matchAll(/<meta\b[^>]*>/g)].map((match) => match[0]).filter((tag) => attr(tag, 'http-equiv')?.toLowerCase() === 'refresh');
  assert.equal(refreshTags.length, 1, `One HTML import migration redirect: ${url}`);
  assert.equal(attr(refreshTags[0], 'content'), `0; url=${targetUrl}${LEGACY_IMPORT_FRAGMENT}`, `Script-free migration opens the import section immediately: ${url}`);
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, `One fixed import migration script: ${url}`);
  assert.equal(scripts[0][1], legacyTimeTrailsGuideScript(redirect.targetPath), `Import migration keeps query/hash and uses only fixed language targets: ${url}`);
  assert.ok(!/\bsrc\s*=/.test(scripts[0][0]), `Import migration needs no external script: ${url}`);
  const anchors = [...html.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]);
  assert.equal(anchors.length, 1, `One usable import migration fallback link: ${url}`);
  assert.equal(attr(anchors[0], 'href'), targetUrl + LEGACY_IMPORT_FRAGMENT, `Import fallback opens the relevant guide section: ${url}`);
  assert.equal(attr(html.match(/<meta\b[^>]*name="robots"[^>]*>/)?.[0] ?? '', 'content'), 'index,follow', `Import migration remains crawlable for consolidation: ${url}`);
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `One import migration heading: ${url}`);
  assert.ok(!listed.has(url), `Import migration aliases stay out of sitemap: ${url}`);
}
for (const url of locations) {
  const page = pages.get(url);
  assert.ok(page, `Sitemap target exists: ${url}`);
  assert.ok(page.index, `Sitemap target is indexable: ${url}`);
  assert.equal(page.canonical, url, `Only canonical pages in sitemap: ${url}`);
}
for (const [url, page] of pages) {
  assert.equal(listed.has(url), page.index && page.canonical === url, `Discovery matches canonical policy: ${url}`);
  assert.equal(new Set(page.alternates.map((a) => a.language)).size, page.alternates.length, `Unique alternate languages: ${url}`);
  const localized = splitHreflangPath(new URL(url).pathname, languageCatalog);
  assertHreflangAlternates(page.alternates, hreflangAlternates(localized.path, localized.language, languageCatalog, origin), url);
  for (const alternate of page.alternates) {
    const target = pages.get(alternate.url);
    assert.ok(target?.index && target.canonical === alternate.url, `Canonical alternate target: ${url} -> ${alternate.url}`);
    assert.ok(target.alternates.some((a) => a.url === url), `Reciprocal language links: ${url} -> ${alternate.url}`);
  }
  if (page.index && page.canonical === url && page.alternates.length) {
    assert.ok(page.alternates.some((a) => a.language === 'en' && a.url.includes('/en/')), `Generic English alternate: ${url}`);
  }
}
for (const locale of ['en', 'en-au', 'en-ca', 'en-gb', 'en-in']) {
  // Bing Live URL flagged descriptions outside its 25–160 character range.
  for (const path of ['/', '/apps/timetrails/', '/apps/timetrails/getting-started/', '/apps/timetrails/support/']) {
    const target = pages.get(`${origin}/${locale}${path}`);
    const length = [...target.description].length;
    assert.ok(length >= 25 && length <= 160, `${locale}${path}: meta description has ${length} characters; expected 25–160`);
  }
  const page = pages.get(`${origin}/${locale}/apps/timetrails/`);
  for (const phrase of ['TimeTrails', 'daily routes', 'lifetime travel map']) assert.ok(page.html.toLowerCase().includes(phrase.toLowerCase()), `${locale}: ${phrase}`);
  assert.ok(page.html.includes('id="route-history"'), `${locale}: useful recording questions`);
  assert.ok(/<a\b[^>]*href="\/apps\/timetrails\/"[^>]*href[Ll]ang="zh-Hans"/.test(page.html), `${locale}: real Chinese product link`);
}
assert.ok(pages.get(`${origin}/apps/timetrails/`).html.includes('href="/en/apps/timetrails/"'), 'Chinese product links to English product');
assert.ok(pages.get(`${origin}/`).html.includes('href="/en/"'), 'Chinese home links to English home');
const harborHeadings = {
  'zh-hans': '家中 NAS 的视频播放器', en: 'A video player for your home NAS',
  ja: '自宅の NAS 用動画プレーヤー', ko: '집 안의 NAS를 위한 동영상 플레이어',
  fr: 'Un lecteur vidéo pour votre NAS domestique', ar: 'مشغّل فيديو لجهاز NAS المنزلي',
};
const harborLanguageTags = ['zh-Hans', 'en', 'ja', 'ko', 'fr', 'ar', 'x-default'];
const harborOgLocales = { 'zh-Hans': 'zh_CN', en: 'en_US', ja: 'ja_JP', ko: 'ko_KR', fr: 'fr_FR', ar: 'ar_EG' };
for (const [url, page] of pages) {
  if (!new URL(url).pathname.includes('/apps/harbor/')) continue;
  const mainLanguage = attr(page.html.match(/<main\b[^>]*>/)?.[0] ?? '', 'lang');
  assert.ok(Object.hasOwn(harborOgLocales, mainLanguage), `Harbor has an authored body language: ${url}`);
  assert.equal(page.ogLocale, harborOgLocales[mainLanguage], `Harbor Open Graph locale matches its actual body language: ${url}`);
}
for (const [locale, heading] of Object.entries(harborHeadings)) {
  const prefix = locale === 'zh-hans' ? '' : `/${locale}`;
  const url = `${origin}${prefix}/apps/harbor/`;
  const page = pages.get(url);
  assert.ok(page.index && page.canonical === url, `Harbor authored product is self-canonical: ${locale}`);
  assert.ok([...page.description].length >= 25 && [...page.description].length <= 160, `Harbor discovery description fits search snippets: ${locale}`);
  assert.deepEqual(page.alternates.map((entry) => entry.language).sort(), [...harborLanguageTags].sort(), `Harbor has exactly six reciprocal product languages: ${locale}`);
  const main = page.html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0] ?? '';
  assert.ok(main.includes(`<h1 class="page-title">${heading}</h1>`), `Harbor real localized heading: ${locale}`);
  assert.ok(/<a\b[^>]*class="btn-primary"[^>]*href="https:\/\/apps\.apple\.com\/app\/id6830230481"/.test(main), `Harbor primary download is the released iPhone/iPad app: ${locale}`);
  assert.ok(main.includes('href="https://testflight.apple.com/join/pmT8CR8S"'), `Harbor retains its beta entry: ${locale}`);
  const appSchema = JSON.parse(page.html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)[1])
    .find((node) => node['@type'] === 'SoftwareApplication');
  assert.equal(appSchema.softwareVersion, '0.0.1', `Harbor schema describes the released version: ${locale}`);
  assert.ok([appSchema.downloadUrl].flat().includes('https://apps.apple.com/app/id6830230481'), `Harbor schema includes the official store: ${locale}`);
  assert.equal(attr(main.match(/<main\b[^>]*>/)?.[0] ?? '', 'lang'), locale === 'zh-hans' ? 'zh-Hans' : locale, `Harbor content language: ${locale}`);
  if (['ja', 'ko', 'fr', 'ar'].includes(locale)) {
    assert.equal((main.match(new RegExp(`src="/apps/harbor/${locale}/`, 'g')) ?? []).length, 3, `Harbor uses three genuine localized screenshots: ${locale}`);
    for (const file of ['demo-library.png', 'queue.png', 'downloads.png']) assert.ok(existsSync(join(root, `apps/harbor/${locale}/${file}`)), `Harbor screenshot exists: ${locale}/${file}`);
    assert.ok(main.includes('href="/en/apps/harbor/privacy/"'), `Harbor links to the actual English legal document: ${locale}`);
  }
  if (locale === 'ar') assert.equal(attr(main.match(/<main\b[^>]*>/)?.[0] ?? '', 'dir'), 'rtl', 'Harbor Arabic content reads right to left');
  for (const section of ['privacy', 'terms', 'support', 'open-source']) {
    const document = pages.get(`${origin}${prefix}/apps/harbor/${section}/`);
    const realPrefix = locale === 'zh-hans' ? '' : '/en';
    assert.equal(document.canonical, `${origin}${realPrefix}/apps/harbor/${section}/`, `Harbor document canonical: ${locale}/${section}`);
    assert.equal(document.index, ['zh-hans', 'en'].includes(locale), `Harbor does not index untranslated documents: ${locale}/${section}`);
    const schema = JSON.parse(document.html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)[1]);
    assert.equal(schema.find((node) => node['@type'] === 'WebPage').inLanguage, locale === 'zh-hans' ? 'zh-Hans' : 'en', `Harbor legal/support schema uses its actual body language: ${locale}/${section}`);
  }
}
// The GPX preview has two authored bodies; UI locale fallbacks must remain
// usable without entering the sitemap or claiming untranslated alternatives.
const gpxPreviewPath = '/apps/timetrails/gpx-preview/';
for (const locale of languageCatalog.map((entry) => entry.code.toLowerCase())) {
  const chinese = locale.startsWith('zh') || locale === 'yue';
  const url = `${origin}${locale === 'zh-hans' ? '' : `/${locale}`}${gpxPreviewPath}`;
  const page = pages.get(url);
  const contentLanguage = chinese ? 'zh-Hans' : 'en';
  assert.ok(page, `GPX preview route exists: ${locale}`);
  assert.equal(page.index, ['zh-hans', 'en'].includes(locale), `Only authored GPX previews are indexed: ${locale}`);
  assert.equal(page.canonical, `${origin}${chinese ? '' : '/en'}${gpxPreviewPath}`, `GPX preview canonical matches actual content: ${locale}`);
  assert.equal(attr(page.html.match(/<main\b[^>]*>/)?.[0] ?? '', 'lang'), contentLanguage, `GPX preview declares its body language: ${locale}`);
  const schema = JSON.parse(page.html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema.find((node) => node['@type'] === 'WebPage').inLanguage, contentLanguage, `GPX preview schema matches its body: ${locale}`);
}
assert.equal(locations.filter((url) => url.endsWith(gpxPreviewPath)).length, 2, 'Sitemap lists only the Chinese and English GPX previews');
assert.ok(read('robots.txt').includes('Sitemap: ' + origin + '/sitemap.xml'), 'Crawler sitemap entry');
for (const match of sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) {
  assert.match(match[1], /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(match[1] <= new Date().toISOString().slice(0, 10), 'No future lastmod');
}
assert.ok(existsSync(join(root, 'sitemap-content-state.json')), 'Persistent content history');
console.log(`SEO checks passed: ${pages.size} content HTML pages, ${legacyFiles.size} historical landing aliases, ${legacyGuideFiles.size} historical import-guide aliases, ${listed.size} canonical sitemap URLs, reciprocal hreflang, 5 TimeTrails English and 6 Harbor discovery versions.`);
