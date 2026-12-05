import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server, preview, gpx, types;
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error' });
  preview = await server.ssrLoadModule('/src/lib/track-preview.ts');
  gpx = await server.ssrLoadModule('/src/lib/gpx.ts');
  types = await server.ssrLoadModule('/src/lib/track-preview-types.ts');
});
after(async () => { await server?.close(); });

const point = (lat, lon, elevation = null, time = null) => ({ lat, lon, elevation, time });
const track = (id, ...segments) => ({ id, name: id, segments });
const document = (tracks, waypoints = []) => ({ name: 'Synthetic test', tracks, waypoints, skippedPointCount: 2 });
const worldViewport = { zoom: 1, originX: 0, originY: 0, width: 512, height: 512 };

test('preprocessing returns exact statistics, small metadata and source time bounds including waypoints', async () => {
  const source = document([
    track('track-1', [point(0, 0, 10, 0), point(0, 1, 25, 1000), point(0, 2, null, 2000)], [point(2, 2, 80, 3000)]),
    track('second', [point(5, 5, 100, null)]),
  ], [{ ...point(6, 6, 0, 5000), name: 'Waypoint' }]);
  const state = await preview.createTrackPreviewState(source);
  assert.deepEqual(state.initialView.stats, gpx.summarizeTracks(source.tracks));
  assert.equal(state.initialView.revision, 0);
  assert.deepEqual(state.metadata.timeBounds, { start: 0, end: 5000 });
  assert.equal(state.metadata.pointCount, 5);
  assert.equal(state.metadata.waypointCount, 1);
  assert.equal(state.initialView.segmentCount, 3);
  assert.equal(state.initialView.bounds.north, 6);
  assert.equal(state.initialView.trackBounds.north, 5);
  assert.equal(state.initialView.elevation.distanceMeters, state.initialView.stats.distanceMeters);
  assert.equal('segments' in state.metadata.tracks[0], false);
});

test('time filtering matches raw helpers without bridging missing or excluded points', async () => {
  const source = document([track('track-1', [point(0, 0, 10, 0), point(1, 1, 50), point(2, 2, 100, 1000), point(3, 3, 10, 9000), point(4, 4, 20, 2000)])]);
  const state = await preview.createTrackPreviewState(source);
  const selection = { trackId: null, startTime: 0, endTime: 2000 };
  const view = await state.select(selection, 1);
  assert.deepEqual(view.stats, gpx.summarizeTracks(gpx.filterTracksByTime(source.tracks, 0, 2000)));
  assert.equal(view.stats.distanceMeters, 0);
  assert.equal(view.stats.ascentMeters, null);
  assert.equal(view.segmentCount, 3);
  assert.equal(view.sourcePointCount, 5);
  const packet = await state.queryViewport(1, worldViewport, false);
  assert.equal(packet.linePositions.length, 0);
  assert.equal(packet.sourcePointCount, 3);
});

test('track selection, invalid bounds, untimed restoration and empty views retain correct counts', async () => {
  const source = document([track('A', [point(0, 0), point(1, 1, 0, 1000)]), track('B', [point(3, 3, 10, 2000)])], [point(4, 4), point(5, 5, 0, 1500)]);
  const state = await preview.createTrackPreviewState(source);
  const selected = await state.select({ trackId: 'A', startTime: null, endTime: null }, 1);
  assert.deepEqual(selected.stats, gpx.summarizeTracks([source.tracks[0]]));
  assert.equal(selected.waypointCount, 2);
  const filtered = await state.select({ trackId: 'A', startTime: 0, endTime: 2000 }, 2);
  assert.equal(filtered.stats.pointCount, 1);
  assert.equal(filtered.waypointCount, 1);
  const empty = await state.select({ trackId: null, startTime: 2000, endTime: 0 }, 3);
  assert.equal(empty.stats.pointCount, 0);
  assert.equal(empty.waypointCount, 0);
  assert.equal(empty.bounds, null);
  const nonfinite = await state.select({ trackId: null, startTime: NaN, endTime: null }, 4);
  assert.equal(nonfinite.stats.pointCount, 0, 'A nonfinite bound must not collide with an unfiltered cache key');
});

test('long edges crossing the viewport survive clipping with both endpoints outside', async () => {
  const state = await preview.createTrackPreviewState(document([track('track-1', [point(0, -20), point(0, 20)])]));
  const packet = await state.queryViewport(0, { zoom: 4, originX: 2048 - 50, originY: 2048 - 50, width: 100, height: 100 }, false);
  assert.deepEqual(Array.from(packet.lineOffsets), [0, 2]);
  assert.equal(packet.linePositions[0], -8);
  assert.equal(packet.linePositions[2], 108);
  assert.equal(packet.pointPositions.length, 0);
});

test('chunk bounds include entering edges instead of dropping an offscreen-to-offscreen crossing', async () => {
  const points = Array.from({ length: 512 }, () => point(0, -20));
  points.push(point(0, 20));
  const state = await preview.createTrackPreviewState(document([track('A', points)]));
  const packet = await state.queryViewport(0, { zoom: 4, originX: 1998, originY: 1998, width: 100, height: 100 }, false);
  assert.equal(packet.linePositions.length, 4);
  assert.equal(packet.linePositions[0], -8);
  assert.equal(packet.linePositions[2], 108);
});

test('date-line bounds stay narrow and viewport copies draw the same unwrapped geometry', async () => {
  const state = await preview.createTrackPreviewState(document([track('track-1', [point(0, 179.9), point(0, -179.9)])], [point(0, -179.8)]));
  assert.ok(state.initialView.trackBounds.east > 180);
  assert.ok(state.initialView.bounds.east - state.initialView.bounds.west < 0.31);
  const a = await state.queryViewport(0, { zoom: 3, originX: 2048 - 100, originY: 1024 - 100, width: 200, height: 200 }, true);
  const b = await state.queryViewport(0, { zoom: 3, originX: -100, originY: 1024 - 100, width: 200, height: 200 }, true);
  assert.deepEqual(Array.from(a.linePositions), Array.from(b.linePositions));
  assert.equal(a.markers.filter(marker => marker.kind === 'waypoint').length, 1);
  assert.ok(a.linePositions.length >= 4);
});

test('relative Float32 positions preserve subpixel detail at high zoom', async () => {
  const state = await preview.createTrackPreviewState(document([track('A', [point(0, 120)])]));
  const zoom = 24, scale = 2 ** zoom;
  const packet = await state.queryViewport(0, { zoom, originX: (120 + 180) / 360 * 256 * scale - 50.125, originY: 128 * scale - 60.375, width: 100, height: 100 }, false);
  assert.ok(Math.abs(packet.pointPositions[0] - 50.125) < 0.001);
  assert.ok(Math.abs(packet.pointPositions[1] - 60.375) < 0.001);
});

test('packets preserve original segment gaps and use stable colors across track selections', async () => {
  const source = document([track('track-2', [point(0, 0), point(0, 1)], [point(5, 5), point(5, 6)]), track('named', [point(10, 10), point(10, 11)])]);
  const state = await preview.createTrackPreviewState(source);
  const all = await state.queryViewport(0, worldViewport, false);
  assert.equal(all.lineOffsets.length, 4);
  await state.select({ trackId: 'track-2', startTime: null, endTime: null }, 1);
  const one = await state.queryViewport(1, worldViewport, false);
  assert.equal(one.lineOffsets.length, 3);
  assert.ok(Array.from(one.lineColors).every(color => color === types.trackColorIndex('track-2')));
});

test('last two revision views remain queryable, including cached identical selections', async () => {
  const state = await preview.createTrackPreviewState(document([track('A', [point(0, 0, 0, 0), point(0, 1, 1, 1000)])]));
  await state.select({ trackId: 'A', startTime: 0, endTime: 0 }, 1);
  assert.equal((await state.queryViewport(0, worldViewport, false)).sourcePointCount, 2);
  await state.select({ trackId: 'A', startTime: 0, endTime: 0 }, 2);
  assert.equal((await state.queryViewport(1, worldViewport, false)).sourcePointCount, 1);
  assert.equal((await state.queryViewport(2, worldViewport, false)).sourcePointCount, 1);
  state.retainRevision(2);
  await assert.rejects(state.queryViewport(0, worldViewport, false), error => error.name === 'AbortError');
});

test('acknowledged revision remains queryable across unacknowledged selection commits and cancellation races', async () => {
  const state = await preview.createTrackPreviewState(document([track('A', [point(0, 0, 0, 0), point(0, 1, 1, 1000)])]));
  state.retainRevision(0);
  for (let revision = 1; revision <= 4; revision++) await state.select({ trackId: null, startTime: 0, endTime: revision % 2 ? 0 : 1000 }, revision);
  assert.equal((await state.queryViewport(0, worldViewport, false)).sourcePointCount, 2, 'The displayed revision survives ignored response commits');
  state.retainRevision(4);
  assert.equal((await state.queryViewport(4, worldViewport, false)).sourcePointCount, 2);
  await assert.rejects(state.queryViewport(0, worldViewport, false), error => error.name === 'AbortError');
  assert.equal((await state.queryViewport(3, worldViewport, false)).sourcePointCount, 1, 'Two recent revisions remain available for handoff');
});

test('waypoint-only source retains precise bounds, a 50-item preview and bounded visible markers', async () => {
  const source = document([], Array.from({ length: 800 }, (_, index) => ({ ...point(0, index / 10000, null, index), name: `Point ${index}` })));
  const state = await preview.createTrackPreviewState(source);
  assert.equal(state.initialView.stats.pointCount, 0);
  assert.equal(state.initialView.trackBounds, null);
  assert.equal(state.initialView.waypointCount, 800);
  assert.equal(state.initialView.waypointPreview.length, 50);
  const packet = await state.queryViewport(0, worldViewport, true);
  assert.equal(packet.markers.length, 500);
  assert.equal(packet.pointColors[0], 255);
  assert.equal((await state.queryViewport(0, worldViewport, false)).pointPositions.length, 0);
});

test('coincident waypoint dots remain separate from independently hidden track dots', async () => {
  const state = await preview.createTrackPreviewState(document([track('track-1', [point(0, 0), point(0, 0.01)])], [point(0, 0)]));
  const packet = await state.queryViewport(0, worldViewport, true);
  assert.ok(Array.from(packet.pointColors).includes(types.trackColorIndex('track-1')));
  assert.ok(Array.from(packet.pointColors).includes(255));
});

test('more than 200,000 source points keep exact stats while packets and chart stay compact', async () => {
  const count = 220_003;
  const source = document([track('A', Array.from({ length: count }, (_, index) => point(0, index / count * 10, index % 1000, index)))]);
  const state = await preview.createTrackPreviewState(source);
  assert.equal(state.initialView.stats.pointCount, count);
  assert.deepEqual(state.initialView.stats, gpx.summarizeTracks(source.tracks));
  assert.ok(state.initialView.elevation.paths.reduce((sum, path) => sum + path.length, 0) <= 2000);
  assert.equal(state.initialView.elevation.minElevation, 0);
  assert.equal(state.initialView.elevation.maxElevation, 999);
  const packet = await state.queryViewport(0, worldViewport, false);
  assert.equal(packet.sourcePointCount, count);
  assert.ok(packet.pointPositions.length / 2 < 12_500);
  assert.ok(packet.linePositions.length / 2 < 24_000);
  assert.ok(packet.linePositions.byteLength + packet.lineOffsets.byteLength + packet.pointPositions.byteLength < 200_000);
  assert.equal(source.tracks[0].segments[0].length, count);
});

test('superseded long selections and viewport queries cancel without committing stale revisions', async () => {
  const source = document([track('A', Array.from({ length: 100_003 }, (_, index) => point(0, index / 100000, index % 10, index)))]);
  const state = await preview.createTrackPreviewState(source);
  let cancelled = false;
  const selecting = state.select({ trackId: null, startTime: 0, endTime: 90_000 }, 1, () => cancelled);
  setTimeout(() => { cancelled = true; }, 0);
  await assert.rejects(selecting, error => error.name === 'AbortError');
  await assert.rejects(state.queryViewport(1, worldViewport, false), error => error.name === 'AbortError');
  cancelled = false;
  const querying = state.queryViewport(0, worldViewport, false, () => cancelled);
  setTimeout(() => { cancelled = true; }, 0);
  await assert.rejects(querying, error => error.name === 'AbortError');
  assert.equal(state.initialView.stats.pointCount, 100_003);
});

test('many two-point segments produce bounded representative screen geometry without joining gaps', async () => {
  const segments = Array.from({ length: 30_003 }, (_, index) => {
    const lat = (index % 160) / 8 - 10, lon = Math.floor(index / 160) / 8 - 10;
    return [point(lat, lon, 0, index * 2), point(lat + 0.01, lon + 0.01, 1, index * 2 + 1)];
  });
  const source = document([track('many', ...segments)]);
  const state = await preview.createTrackPreviewState(source);
  const broad = await state.queryViewport(0, worldViewport, false);
  assert.equal(state.initialView.segmentCount, 30_003);
  assert.equal(state.initialView.stats.pointCount, 60_006);
  assert.deepEqual(state.initialView.stats, gpx.summarizeTracks(source.tracks));
  assert.ok(broad.linePositions.length / 2 <= 24_000);
  assert.equal(broad.simplified, true);
  for (let index = 1; index < broad.lineOffsets.length; index++) assert.equal(broad.lineOffsets[index] - broad.lineOffsets[index - 1], 2);
  const zoom = 12, scale = 2 ** zoom;
  const x = (segments[0][0].lon + 180) / 360 * 256 * scale;
  const sine = Math.sin(segments[0][0].lat * Math.PI / 180);
  const y = (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * 256 * scale;
  const close = await state.queryViewport(0, { zoom, originX: x - 10, originY: y - 100, width: 100, height: 100 }, false);
  assert.ok(close.linePositions.length >= 4, 'Zooming back in queries full source segments');
  assert.equal(source.tracks[0].segments.length, 30_003);
});
