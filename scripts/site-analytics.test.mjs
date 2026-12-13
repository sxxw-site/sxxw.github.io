import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { createTapTrail } from '../src/lib/taptrail.mjs';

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

function browserStorage(t) {
  for (const area of ['localStorage', 'sessionStorage']) {
    const original = Object.getOwnPropertyDescriptor(globalThis, area);
    const values = new Map();
    Object.defineProperty(globalThis, area, { configurable: true, value: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    } });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, area, original);
      else delete globalThis[area];
    });
  }
  sessionStorage.setItem('taptrail:ipinfo:country', 'SG');
}

function browserLocks(t, locks) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  });
}

test('page views use the key-based endpoint and keep the existing visitor ID', async t => {
  const appID = '70fbc864-5899-4148-98df-e75ed9fa8f9f';
  const config = analytics.siteAnalyticsConfig('https://sxxw.site', appID, 'tt_web_' + 'x'.repeat(43));
  const clientKey = `taptrail:client:${config.endpoint}/v1/apps/${appID}/events/batch`;
  const clientID = crypto.randomUUID();
  browserStorage(t);
  localStorage.setItem(clientKey, clientID);
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [{ index: 0, status: 'accepted' }] }));
  const tracker = createTapTrail(config);
  assert.equal(await tracker.track('page_view', { path: '/' }), true);
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, config.endpoint + '/v1/events/batch');
  assert.equal(options.method, 'POST');
  assert.equal(options.headers['X-TapTrail-Key'], config.writeKey);
  assert.equal(JSON.parse(options.body).events[0].client_id, clientID);
  assert.ok(!options.body.includes(appID));
  tracker.revoke();
  assert.equal(localStorage.getItem(clientKey), null);
});

test('simultaneous first tabs keep both page views and share one visitor ID', async t => {
  browserStorage(t);
  const queues = new Map();
  browserLocks(t, { request(name, start) {
    const pending = (queues.get(name) ?? Promise.resolve()).then(start);
    queues.set(name, pending);
    return pending;
  } });
  // A second tab can see an empty store until the first tab's write becomes visible.
  const store = localStorage.setItem;
  localStorage.setItem = (key, value) => queueMicrotask(() => store(key, value));
  const events = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    events.push(JSON.parse(options.body).events[0]);
    return Response.json({ results: [{ index: 0, status: 'accepted' }] });
  });
  const config = analytics.siteAnalyticsConfig('https://sxxw.site', crypto.randomUUID(), 'tt_web_' + 'x'.repeat(43));
  const openTab = () => analytics.withVisitorLock(() => {
    void createTapTrail(config).track('page_view', { path: '/' });
  });
  await Promise.all([openTab(), openTab()]);
  assert.equal(events.length, 2);
  assert.ok(events[0].client_id);
  assert.equal(events[0].client_id, events[1].client_id);
  assert.notEqual(events[0].event_id, events[1].event_id);
});

test('tracking starts once when browser locks are missing or denied', async t => {
  browserLocks(t);
  for (const locks of [undefined, { request: async () => { throw new Error('denied'); } }]) {
    navigator.locks = locks;
    const start = t.mock.fn();
    await analytics.withVisitorLock(start);
    assert.equal(start.mock.callCount(), 1);
  }
});

test('an SDK error inside the visitor lock does not start a second tracker', async t => {
  browserLocks(t, { request: async (_, start) => start() });
  const start = t.mock.fn(() => { throw new Error('SDK failed'); });
  await assert.rejects(analytics.withVisitorLock(start), /SDK failed/);
  assert.equal(start.mock.callCount(), 1);
});

test('only known public routes are recorded, including localized pages', () => {
  for (const path of ['/', '/index.html', '/en/', '/apps/harbor/', '/en/apps/memoria/', '/search/']) {
    assert.equal(analytics.isPublicPage(path), true, path);
  }
  for (const path of ['/alice@example.com/', '/en/private/user-id/', '/apps/unknown/', '/search/?q=private']) {
    assert.equal(analytics.isPublicPage(path), false, path);
  }
});
