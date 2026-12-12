import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server;
let analytics;

before(async () => {
  server = await createServer({ cacheDir: 'node_modules/.vite-site-analytics', optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' });
  analytics = await server.ssrLoadModule('/src/lib/site-analytics.ts');
});
after(async () => { await server?.close(); });

test('analytics is disabled outside the production origin, when unconfigured or for non-web keys', () => {
  const origin = 'https://sxxw.site';
  const id = '70fbc864-5899-4148-98df-e75ed9fa8f9f';
  const webKey = 'tt_web_' + 'x'.repeat(43);
  for (const args of [
    [origin], [origin, id], [origin, '', webKey], [origin, id, 'tt_server_' + 'x'.repeat(43)],
    ['http://localhost:5173', id, webKey], ['https://sxxw.site.example', id, webKey],
  ]) assert.equal(analytics.siteAnalyticsConfig(...args), undefined);
  assert.deepEqual(analytics.siteAnalyticsConfig(origin, id, webKey), {
    appID: id, writeKey: webKey, endpoint: 'https://d1u4uxgoy48nj6.cloudfront.net/tapTrai/api',
  });
});

test('only known public routes are recorded, including localized pages', () => {
  for (const path of ['/', '/index.html', '/en/', '/apps/harbor/', '/en/apps/memoria/', '/search/']) {
    assert.equal(analytics.isPublicPage(path), true, path);
  }
  for (const path of ['/alice@example.com/', '/en/private/user-id/', '/apps/unknown/', '/search/?q=private']) {
    assert.equal(analytics.isPublicPage(path), false, path);
  }
});
