import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const server = await createServer({
  cacheDir: 'node_modules/.vite-site-localization',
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

test('TraceApp policy uses the requested language or the matching document fallback', () => {
  for (const [language, bodyLang, phrase] of [
    ['en', 'en', '90 calendar days'], ['fr', 'en', '90 calendar days'],
    ['zh-hant', 'zh-Hant', '90 個日曆日'], ['zh-hk', 'zh-Hant', '90 個日曆日'],
    ['zh-hans', 'zh-Hans', '90 个自然日'],
  ]) {
    const html = renderRoute('/apps/traceapp/privacy/', language, dictionary(language));
    assert.ok(html.includes(`lang="${bodyLang}" data-traceapp-privacy="true"`), language);
    assert.ok(html.includes(phrase), language);
    assert.match(html, /TapTrail/);
    assert.match(html, /IPinfo/);
  }
});

test('Apple privacy pages describe TapTrail separately from other platforms', () => {
  for (const [route, code] of [
    ['/apps/harbor/privacy/', 'zh-hans'], ['/apps/harbor/privacy/', 'en'],
    ['/apps/memoria/ios/privacy/', 'zh-hans'], ['/apps/timetrails/privacy/', 'zh-hans'],
    ['/apps/traceapp/privacy/', 'zh-hans'],
  ]) {
    const html = renderRoute(route, code, dictionary(code));
    const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/)?.[1];
    assert.ok(article, `${route} ${code} missing policy`);
    assert.match(article, /TapTrail/);
    assert.match(article, /IPinfo/);
    assert.match(article, code === 'en' ? /time in the foreground/i : /前台使用时长/, route);
    if (!route.includes('traceapp')) {
      assert.match(article, code === 'en' ? /heartbeat/i : /心跳/, route);
    }
    assert.match(article, /90 (?:个自然日|calendar days)/);
    assert.doesNotMatch(article, /不集成分析 SDK|no developer account, advertising, analytics SDK/);
    if (route.includes('timetrails')) assert.match(article, /Mac 上运行 iPad 版时，不启动 TapTrail/);
    if (route.includes('traceapp')) {
      assert.match(article, /iPhone（含 iPhone Duo）和 iPad/);
      assert.match(article, /不包含轨迹、定位坐标/);
      assert.match(article, /Apple Watch.*不启动 TapTrail/);
    }
  }
  for (const code of ['zh-hans', 'en', 'fr', 'ja', 'ko', 'ar']) {
    assert.match(renderRoute('/apps/harbor/', code, dictionary(code)), /TapTrail/, code);
  }
});

test('HarmonyOS privacy pages describe foreground sessions separately from Apple analytics', () => {
  for (const code of ['zh-hans', 'en']) {
    const html = renderRoute('/apps/harbor/privacy/', code, dictionary(code));
    const policy = html.match(/<article id="harmonyos"[^>]*>([\s\S]*?)<\/article>/)?.[1];
    assert.ok(policy, code);
    const english = code === 'en';
    assert.match(policy, /2026-12-15/, code);
    assert.match(policy, english ? /off by default.*“Agree” or “Decline”/ : /默认关闭.*「同意」或「不同意」/, code);
    assert.match(policy, english ? /only if you agree/ : /只有在您同意后.*才会收集和发送使用统计/, code);
    assert.match(policy, english ? /withdraw your consent.*Turn Off Usage Statistics.*Privacy Settings/ : /「隐私设置」.*「关闭使用统计」.*撤回同意/, code);
    assert.match(policy, english ? /still play media if you decline or withdraw consent/ : /拒绝或撤回同意均不影响播放/, code);
    assert.match(policy, /ohos\.permission\.GET_NETWORK_INFO/, code);
    assert.match(policy, /TapTrail SDK.*0\.3\.0/, code);
    assert.match(policy, english ? /time spent in the foreground/ : /前台使用时长/, code);
    assert.match(policy, english ? /Asset Store[^<]*agree again[^<]*app_reinstall/ : /Asset Store[^<]*重新同意统计[^<]*app_reinstall/, code);
    assert.match(policy, english ? /TVs and 2-in-1 devices.*do not count reinstalls/ : /电视和二合一设备.*不统计重装/, code);
    assert.match(policy, /https:\/\/ipinfo\.io\/json/, code);
    assert.match(policy, english ? /If you agree to usage statistics[^<]*IPinfo[^<]*foreground[^<]*public IP address/ : /同意统计后[^<]*前台时[^<]*IPinfo[^<]*公网 IP 地址/, code);
    assert.match(policy, english ? /source IP address/ : /来源 IP 地址/, code);
    assert.match(policy, english ? /1,000 pending events or 2 MiB.*older than seven days/ : /1,000 条或 2 MiB.*超过 7 天/, code);
    assert.doesNotMatch(policy, /200 pending events|200 条待发送记录/, code);
    assert.match(policy, english ? /clears pending events.*random client ID.*installation marker.*reinstall count/ : /清理本机待发送的事件.*随机客户端标识.*安装标记.*重装次数/, code);
    assert.match(policy, english ? /Statistics stay off until cleanup is complete/ : /清理完成前，统计保持关闭/, code);
    assert.match(policy, /90 (?:个自然日|calendar days)/, code);
  }
  const memoria = renderRoute('/apps/memoria/harmony/privacy/', 'zh-hans', dictionary('zh-hans'));
  assert.match(memoria, /你同意本政策后/);
  assert.match(memoria, /前台使用时长（usage_session/);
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
