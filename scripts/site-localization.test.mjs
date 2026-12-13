import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false, appType: 'custom', esbuild: { jsx: 'automatic' },
  optimizeDeps: { noDiscovery: true, entries: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());

const { languages, matchLanguage } = await server.ssrLoadModule('/src/i18n/config.ts');
const { renderRoute, pageMeta } = await server.ssrLoadModule('/src/entry-server.tsx');
const { resolveFeedbackStrings } = await server.ssrLoadModule('/src/lib/feedback.ts');
const { resolveMigrateStrings } = await server.ssrLoadModule('/src/lib/migrate.ts');
const { harborDelivery } = await server.ssrLoadModule('/src/content/apps/harbor.open-source.ts');

const dictionaries = new Map(languages.map(({ normalizedCode: code }) => [
  code, JSON.parse(readFileSync(new URL(`../src/locales/${code}.json`, import.meta.url), 'utf8')),
]));
// Check local and inherited entries without masking gaps with the default dictionary.
const dictionary = code => ({ ...dictionaries.get(code.split('-')[0]), ...dictionaries.get(code) });

test('common controls and search have translations in every supported locale', () => {
  const keys = Object.keys(dictionary('zh-hans')).filter(key =>
    /^(ui|feedback|migrate|search|contact|support)\./.test(key) || key === 'trace.ui.privacyContact');
  for (const [code] of dictionaries) {
    const d = dictionary(code);
    for (const key of keys) assert.ok(d[key]?.trim(), `${code} missing ${key}`);
    assert.match(d['search.count'], /\{n\}/, code);
    for (const [path, key] of [['/search/', 'search.browse'], ['/support/', 'support.byApp'],
      ['/feedback/', 'feedback.messageHelp'], ['/migrate/', 'migrate.steps']]) {
      const html = renderRoute(path, code, d);
      assert.ok(html.includes(d[key].replaceAll('&', '&amp;').replaceAll("'", '&#x27;').replaceAll('"', '&quot;')), `${code} ${path} ${key}`);
    }
  }
});

test('regional and legacy App language codes agree with the site and utility catalogs', () => {
  for (const [query, code, base] of [
    ['fr_FR', 'fr', 'fr'], ['en-GB', 'en-gb', 'en'], ['pt-BR', 'pt-br', 'pt'],
    ['zh-TW', 'zh-hant', 'zh-hant'], ['zh_HK', 'zh-hk', 'zh-hant'], ['zh-yue', 'yue', 'zh-hant'],
    ['zh-CN', 'zh-hans', 'zh-hans'], ['iw-IL', 'he', 'he'], ['nn', 'nb', 'nb'], ['in', 'id', 'id'],
  ]) {
    assert.equal(matchLanguage(query), code);
    for (const resolve of [resolveMigrateStrings, resolveFeedbackStrings]) {
      assert.equal(resolve(query), resolve(base));
      assert.equal(resolve(code), resolve(base));
    }
  }
  assert.equal(resolveMigrateStrings('constructor'), resolveMigrateStrings('en'));
  assert.equal(resolveFeedbackStrings(), resolveFeedbackStrings('zh-hans'));
  assert.match(resolveMigrateStrings('zh-TW').s2t, /資料遷移/);
  assert.match(resolveMigrateStrings('zh-TW').s3d, /出行轨迹/);
});

test('search, features and product titles avoid mixed scripts and repeated names', () => {
  for (const code of ['zh-hant', 'zh-hk', 'yue']) {
    const d = dictionary(code);
    assert.doesNotMatch(renderRoute('/search/', code, d), /搜索|轨迹|纪念日/);
  }
  for (const code of ['kn', 'ml', 'ta', 'te']) {
    const d = dictionary(code);
    for (const key of ['tt.ui.insightsTitle', 'tt.ui.planetTitle', 'tt.feat.6', 'tt.feat.7']) {
      assert.doesNotMatch(d[key], /\p{Script=Han}/u, `${code} ${key}`);
    }
  }
  assert.doesNotMatch(JSON.stringify(dictionary('ml')), /\p{Script=Kannada}/u);
  const en = dictionary('en');
  assert.equal(pageMeta('/apps/traceapp/', key => en[key], 'en').title, en['trace.tagline']);
});

test('Harbor keeps archived downloads in a closed static fallback without the old panels', () => {
  const files = [...harborDelivery.relink.artifacts,
    ...harborDelivery.applicationBuilds.flatMap(build => Object.values(build.libraryMaterials ?? {}))];
  for (const code of ['zh-hans', 'en', 'ar']) {
    const html = renderRoute('/apps/harbor/open-source/', code, dictionary(code));
    assert.doesNotMatch(html, /其他构建|实际验证范围|Other builds|Actual verification scope|harbor-other-builds/i);
    const relink = html.split('id="relink">')[1].split('</section>')[0];
    for (const file of files.filter(file => file.href)) {
      assert.ok(relink.includes(file.href) && relink.includes(file.sha256), `${code} ${file.filename}`);
    }
    const [latest, ...archive] = harborDelivery.applicationBuilds;
    if (latest) assert.ok(relink.includes(`${latest.version} (${latest.build})`));
    if (archive.length) assert.match(relink, /<details><summary>[^<]+<\/summary><details><summary>/);
    assert.doesNotMatch(relink, /<details open/);
  }
});
