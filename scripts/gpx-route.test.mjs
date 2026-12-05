import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { indexingPolicy } from './seo-policy.mjs';
import { hreflangAlternates } from './hreflang.mjs';

const path = '/apps/timetrails/gpx-preview/';
const origin = 'https://sxxw.site';
const catalog = JSON.parse(await readFile(new URL('../src/i18n/languages.json', import.meta.url), 'utf8'));
const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, appType: 'custom', esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error' });
after(() => server.close());
const { siteRoutes, routeFor } = await server.ssrLoadModule('/src/app/routes.ts');
const { pageMeta } = await server.ssrLoadModule('/src/app/meta.ts');
const { default: TimeTrailsPage } = await server.ssrLoadModule('/src/pages/TimeTrailsPage.tsx');
const { I18nProvider } = await server.ssrLoadModule('/src/i18n/I18nProvider.tsx');
const base = JSON.parse(await readFile(new URL('../src/locales/zh-hans.json', import.meta.url), 'utf8'));

test('GPX preview is a dedicated route with preview metadata in its actual content language', () => {
  assert.equal(siteRoutes.filter((route) => route.path === path).length, 1);
  assert.equal(routeFor(path.slice(0, -1)).path, path);
  assert.match(routeFor(path).title, /GPX/);
  for (const language of ['zh-hans', 'zh-hant', 'yue', 'en', 'en-gb', 'ja', 'ar']) {
    const meta = pageMeta(path, (key) => key, language);
    assert.match(meta.title, /GPX/);
    assert.match(meta.description, language.startsWith('zh') || language === 'yue' ? /本机解析/ : /processed locally/);
    assert.ok([...meta.description].length <= 160);
  }
});

test('only authored Chinese and English previews join the reciprocal indexable language cluster', () => {
  const expected = [
    { language: 'en', url: `${origin}/en${path}` },
    { language: 'zh-Hans', url: `${origin}${path}` },
    { language: 'x-default', url: `${origin}${path}` },
  ];
  for (const language of ['zh-hans', 'en']) {
    const policy = indexingPolicy(path, language);
    assert.equal(policy.index, true);
    assert.equal(policy.sitemap, true);
    assert.equal(policy.canonicalLanguage, language);
    assert.deepEqual(hreflangAlternates(path, language, catalog, origin), expected);
  }
  for (const language of ['zh-hant', 'zh-hk', 'yue', 'en-gb', 'ja', 'ar']) {
    const policy = indexingPolicy(path, language);
    assert.equal(policy.index, false);
    assert.equal(policy.sitemap, false);
    assert.equal(policy.contentLanguage, language.startsWith('zh') || language === 'yue' ? 'zh-Hans' : 'en');
    assert.deepEqual(hreflangAlternates(path, language, catalog, origin), []);
  }
});

test('product overview and import guide link directly to a real authored preview', async () => {
  for (const language of ['zh-hans', 'en', 'ja', 'ar', 'zh-hant']) {
    const dictionary = { ...base, ...JSON.parse(await readFile(new URL(`../src/locales/${language}.json`, import.meta.url), 'utf8')) };
    const target = `${language.startsWith('zh') || language === 'yue' ? '' : '/en'}${path}`;
    for (const route of ['/apps/timetrails/', '/apps/timetrails/getting-started/']) {
      const html = renderToStaticMarkup(createElement(I18nProvider, { initialLanguage: language, dictionary }, createElement(TimeTrailsPage, { path: route })));
      assert.ok(html.includes(`href="${target}"`), `${language}${route}`);
      const previewLinks = [...html.matchAll(/<a\b[^>]*>/g)].map((match) => match[0]).filter((tag) => tag.includes(`href="${target}"`));
      const authoredLanguage = language.startsWith('zh') || language === 'yue' ? 'zh-Hans' : 'en';
      assert.ok(previewLinks.every((tag) => new RegExp(`hrefLang="${authoredLanguage}"`, 'i').test(tag)), 'Authored links must bypass ambient locale rewriting');
      assert.ok(html.includes(language.startsWith('zh') ? '打开轨迹预览' : 'Open track preview'), `${language}${route}`);
      if (route.includes('getting-started') && ['zh-hans', 'en'].includes(language)) assert.ok(html.includes('id="data-import"'), 'Preserves the import-guide migration anchor');
    }
  }
});
