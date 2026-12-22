import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { createServer } from 'vite';

let server, openTrackPreview;
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' });
  ({ openTrackPreview } = await server.ssrLoadModule('/src/lib/track-import.ts'));
});
after(async () => { await server?.close(); });

const metadata = { name: 'Large track', tracks: [{ id: 'track-1', name: '', pointCount: 824596, segmentCount: 8 }], pointCount: 824596, waypointCount: 0, skippedPointCount: 0, timeBounds: { start: 0, end: 1000 } };
const initialView = { revision: 0, selection: { trackId: null, startTime: null, endTime: null }, stats: { pointCount: 824596 } };

function withWorker(run) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  class FakeWorker {
    static latest;
    terminated = 0;
    messages = [];
    constructor() { FakeWorker.latest = this; }
    postMessage(message) { this.messages.push(message); }
    terminate() { this.terminated++; }
    send(message) { this.onmessage({ data: message }); }
  }
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: FakeWorker });
  return Promise.resolve().then(() => run(FakeWorker)).finally(() => {
    if (previous) Object.defineProperty(globalThis, 'Worker', previous);
    else delete globalThis.Worker;
  });
}

async function ready(FakeWorker) {
  const job = openTrackPreview(new File(['fixture'], 'test.gpx'), () => {});
  const worker = FakeWorker.latest;
  worker.send({ type: 'preview-opened', id: 1, metadata, view: initialView });
  return { job, worker, session: await job.promise };
}

test('preview opening keeps the worker and passes only compact metadata to the caller', () => withWorker(async (FakeWorker) => {
  const progress = [];
  const job = openTrackPreview(new File(['fixture'], 'large.db'), value => progress.push(value));
  const worker = FakeWorker.latest;
  assert.equal(worker.messages[0].type, 'open-preview');
  worker.send({ type: 'preview-progress', percent: 100 });
  assert.equal(progress.at(-1), 99);
  worker.send({ type: 'preview-opened', id: 1, metadata, view: initialView });
  const session = await job.promise;
  assert.equal(session.metadata.pointCount, 824596);
  assert.equal(session.initialView.stats.pointCount, 824596);
  assert.equal('document' in session, false);
  assert.equal(worker.terminated, 0);
  assert.equal(progress.at(-1), 100);
  job.cancel();
  assert.equal(worker.terminated, 0, 'An opened session is owned by its caller');
  session.dispose(); session.dispose();
  assert.equal(worker.terminated, 1);
}));

test('superseded selections reject early and cannot replace a newer result', () => withWorker(async (FakeWorker) => {
  const { worker, session } = await ready(FakeWorker);
  const first = session.select({ trackId: null, startTime: 0, endTime: 10 });
  const firstId = worker.messages.at(-1).id;
  const rejected = assert.rejects(first, error => error.name === 'AbortError');
  const second = session.select({ trackId: null, startTime: 20, endTime: 30 });
  const secondId = worker.messages.at(-1).id;
  await rejected;
  worker.send({ type: 'preview-selected', id: firstId, view: { revision: firstId } });
  worker.send({ type: 'preview-selected', id: secondId, view: { revision: secondId } });
  assert.equal((await second).revision, secondId);
  assert.equal(worker.terminated, 0);
  session.dispose();
}));

test('canceling a selection preserves the session and its last displayed view', () => withWorker(async (FakeWorker) => {
  const { worker, session } = await ready(FakeWorker);
  const changing = session.select({ trackId: 'track-1', startTime: null, endTime: null });
  const rejected = assert.rejects(changing, error => error.name === 'AbortError');
  session.cancelSelection();
  await rejected;
  assert.equal(worker.messages.at(-1).type, 'cancel-selection');
  assert.equal(worker.messages.at(-1).retainedRevision, 0);
  assert.equal(session.initialView, initialView);
  assert.equal(worker.terminated, 0);
  session.dispose();
}));

test('only delivered selections advance the retained revision across supersession and cancellation', () => withWorker(async (FakeWorker) => {
  const { worker, session } = await ready(FakeWorker);
  const first = session.select({ trackId: null, startTime: 0, endTime: 10 });
  const firstMessage = worker.messages.at(-1);
  assert.equal(firstMessage.retainedRevision, 0);
  const rejectedFirst = assert.rejects(first, error => error.name === 'AbortError');
  const second = session.select({ trackId: null, startTime: 20, endTime: 30 });
  const secondMessage = worker.messages.at(-1);
  const rejectedSecond = assert.rejects(second, error => error.name === 'AbortError');
  worker.send({ type: 'preview-selected', id: firstMessage.id, view: { revision: firstMessage.id } });
  session.cancelSelection();
  worker.send({ type: 'preview-selected', id: secondMessage.id, view: { revision: secondMessage.id } });
  await Promise.all([rejectedFirst, rejectedSecond]);
  assert.equal(worker.messages.at(-1).retainedRevision, 0, 'Ignored worker commits must not evict the displayed revision');
  const third = session.select({ trackId: null, startTime: 40, endTime: 50 });
  const thirdId = worker.messages.at(-1).id;
  worker.send({ type: 'preview-selected', id: thirdId, view: { revision: thirdId } });
  await third;
  session.cancelSelection();
  assert.equal(worker.messages.at(-1).retainedRevision, thirdId);
  session.dispose();
}));

test('viewport requests supersede stale work without canceling an independent selection', () => withWorker(async (FakeWorker) => {
  const { worker, session } = await ready(FakeWorker);
  const selection = session.select({ trackId: null, startTime: 0, endTime: 500 });
  const selectionId = worker.messages.at(-1).id;
  const viewport = { zoom: 4, originX: 0, originY: 0, width: 800, height: 600 };
  const firstMap = session.queryViewport(0, viewport, true);
  const firstId = worker.messages.at(-1).id;
  const rejected = assert.rejects(firstMap, error => error.name === 'AbortError');
  const secondMap = session.queryViewport(0, { ...viewport, originX: 100 }, false);
  const secondId = worker.messages.at(-1).id;
  await rejected;
  worker.send({ type: 'preview-map', id: firstId, packet: { stale: true } });
  worker.send({ type: 'preview-map', id: secondId, packet: { revision: 0 } });
  assert.equal((await secondMap).revision, 0);
  worker.send({ type: 'preview-selected', id: selectionId, view: { revision: selectionId } });
  assert.equal((await selection).revision, selectionId);
  session.dispose();
}));

test('disposing a preview aborts every pending operation and frees its worker once', () => withWorker(async (FakeWorker) => {
  const { worker, session } = await ready(FakeWorker);
  const query = session.queryViewport(0, { zoom: 0, originX: 0, originY: 0, width: 200, height: 200 }, true);
  const rejected = assert.rejects(query, error => error.name === 'AbortError');
  session.dispose(); session.dispose();
  await rejected;
  assert.equal(worker.terminated, 1);
  await assert.rejects(session.select({ trackId: null, startTime: null, endTime: null }), error => error.name === 'AbortError');
}));

test('failed or canceled opening does not retain a half-created worker', () => withWorker(async (FakeWorker) => {
  const failed = openTrackPreview(new File([], 'bad.db'), () => {});
  const failure = assert.rejects(failed.promise, error => error.code === 'invalid-database');
  FakeWorker.latest.send({ type: 'preview-error', id: 1, code: 'invalid-database' });
  await failure;
  assert.equal(FakeWorker.latest.terminated, 1);
  const cancelled = openTrackPreview(new File([], 'large.db'), () => {});
  const cancel = assert.rejects(cancelled.promise, error => error.name === 'AbortError');
  cancelled.cancel(); cancelled.cancel();
  await cancel;
  assert.equal(FakeWorker.latest.terminated, 1);
}));
