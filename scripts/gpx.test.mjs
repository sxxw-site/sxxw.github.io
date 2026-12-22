import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server;
let gpx;
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' });
  gpx = await server.ssrLoadModule('/src/lib/gpx.ts');
});
after(async () => { await server?.close(); });

const point = (lat, lon, elevation = null, time = null) => ({ lat, lon, elevation, time });
const track = (...segments) => ({ id: 'test', name: 'test', segments });

test('GPX module can load during SSR without browser globals', () => {
  assert.equal(typeof globalThis.DOMParser, 'undefined');
  assert.equal(typeof gpx.parseGpx, 'function');
});

test('DTD/entity input is rejected by the local XML parser', () => {
  for (const input of ['<!DOCTYPE gpx SYSTEM "https://example.invalid/track.dtd"><gpx/>', '<!ENTITY gps "secret"><gpx/>']) {
    assert.throws(() => gpx.parseGpx(input, 'track.gpx'), (error) => error instanceof gpx.GpxError && error.code === 'invalid-xml');
  }
});

test('GPX parsing requires GPX content while remaining DOM independent', () => {
  const result = gpx.parseGpx('<gpx><trk><trkseg><trkpt lat="0" lon="0"/></trkseg></trk></gpx>', 'test.gpx');
  assert.equal(result.tracks[0].segments[0][0].lat, 0);
  assert.throws(() => gpx.parseGpx('<kml xmlns="http://www.opengis.net/kml/2.2"/>', 'test.gpx'), error => error.code === 'invalid-gpx');
});

test('distance uses geographic coordinates and the short date-line crossing', () => {
  assert.ok(Math.abs(gpx.pointDistanceMeters(point(0, 0), point(0, 1)) - 111195.08) < 1);
  assert.ok(Math.abs(gpx.pointDistanceMeters(point(0, 179.9), point(0, -179.9)) - 22239.02) < 1);
  assert.ok(Number.isFinite(gpx.pointDistanceMeters(point(0, 0), point(0, 180))));
});

test('statistics do not connect separate segments or tracks', () => {
  const result = gpx.summarizeTracks([
    track([point(0, 0), point(0, 1)], [point(50, 50)]),
    track([point(-30, -30)]),
  ]);
  assert.equal(result.pointCount, 4);
  assert.ok(Math.abs(result.distanceMeters - 111195.08) < 1);
  assert.equal(result.durationSeconds, null);
});

test('elevation gain does not bridge missing values or segment breaks', () => {
  const result = gpx.summarizeTracks([track([
    point(0, 0, 10), point(0, 0, 25), point(0, 0, null), point(0, 0, 100), point(0, 0, 80),
  ], [point(0, 0, 200)])]);
  assert.equal(result.minElevation, 10);
  assert.equal(result.maxElevation, 200);
  assert.equal(result.ascentMeters, 15);
  assert.equal(result.descentMeters, 20);
});

test('absent time/elevation remains absent instead of displaying invented zeroes', () => {
  const result = gpx.summarizeTracks([track([point(0, 0), point(0, 1)])]);
  for (const key of ['startTime', 'endTime', 'durationSeconds', 'minElevation', 'maxElevation', 'ascentMeters', 'descentMeters']) assert.equal(result[key], null, key);
});

test('elapsed time uses earliest/latest timestamps, including epoch zero and unordered tracks', () => {
  const result = gpx.summarizeTracks([
    track([point(0, 0, 0, 60000), point(0, 0, 0, null)]),
    track([point(0, 0, 0, 0), point(0, 0, 0, 120000)]),
  ]);
  assert.equal(result.startTime, 0);
  assert.equal(result.endTime, 120000);
  assert.equal(result.durationSeconds, 120);
  assert.equal(result.minElevation, 0);
  assert.equal(result.ascentMeters, 0);
});

test('one timestamp gives a date, but cannot establish elapsed duration', () => {
  const result = gpx.summarizeTracks([track([point(0, 0, null, 1000)])]);
  assert.equal(result.startTime, 1000);
  assert.equal(result.endTime, 1000);
  assert.equal(result.durationSeconds, null);
});

test('time filtering includes both boundaries and supports epoch zero', () => {
  const points = [-1, 0, 1000, 2000, 2001].map(time => point(0, time / 10000, null, time));
  const result = gpx.filterTracksByTime([track(points)], 0, 2000);
  assert.deepEqual(result[0].segments, [[points[1], points[2], points[3]]]);
});

test('one-sided time bounds include only the available side of the range', () => {
  const points = [0, 1000, 2000].map(time => point(0, 0, null, time));
  assert.deepEqual(gpx.filterTracksByTime([track(points)], 1000, null)[0].segments, [[points[1], points[2]]]);
  assert.deepEqual(gpx.filterTracksByTime([track(points)], null, 1000)[0].segments, [[points[0], points[1]]]);
});

test('missing timestamps interrupt a filtered segment instead of bridging it', () => {
  const points = [point(0, 0, 0, 0), point(1, 1, 50), point(2, 2, 100, 1000)];
  const result = gpx.filterTracksByTime([track(points)], 0, 1000);
  assert.deepEqual(result[0].segments, [[points[0]], [points[2]]]);
  const stats = gpx.summarizeTracks(result);
  assert.equal(stats.distanceMeters, 0);
  assert.equal(stats.ascentMeters, null);
});

test('unordered timestamps keep file order and exclusions create distinct segments', () => {
  const points = [3000, 1000, 2000, 5000, 1500].map(time => point(0, time / 10000, null, time));
  assert.deepEqual(gpx.filterTracksByTime([track(points)], 1000, 3000)[0].segments, [[points[0], points[1], points[2]], [points[4]]]);
});

test('time filtering preserves existing track and segment boundaries and drops empty tracks', () => {
  const first = point(0, 0, null, 1000);
  const second = point(20, 20, null, 2000);
  const third = point(50, 50, null, 1500);
  const tracks = [
    { id: 'first', name: 'First track', segments: [[first], [second]] },
    { id: 'excluded', name: 'Outside range', segments: [[point(0, 0, null, 9000)]] },
    { id: 'third', name: 'Third track', segments: [[third]] },
  ];
  const result = gpx.filterTracksByTime(tracks, 1000, 2000);
  assert.deepEqual(result.map(item => [item.id, item.name]), [['first', 'First track'], ['third', 'Third track']]);
  assert.deepEqual(result[0].segments, [[first], [second]]);
  assert.deepEqual(result[1].segments, [[third]]);
  assert.equal(gpx.summarizeTracks(result).distanceMeters, 0);
});

test('clearing both bounds restores untimed points without mutating source data', () => {
  const points = Object.freeze([Object.freeze(point(0, 0)), Object.freeze(point(0, 1, 10, 1000))]);
  const segments = Object.freeze([points]);
  const originalTrack = Object.freeze({ id: 'original', name: 'Original', segments });
  const original = Object.freeze([originalTrack]);
  const filtered = gpx.filterTracksByTime(original, 0, 2000);
  assert.deepEqual(filtered[0].segments, [[points[1]]]);
  const restored = gpx.filterTracksByTime(original, null, null);
  assert.deepEqual(restored, original);
  assert.notEqual(restored, original);
  assert.notEqual(restored[0].segments, segments);
  assert.notEqual(restored[0].segments[0], points);
  assert.equal(original[0].segments[0].length, 2);
});

test('invalid, reversed and empty time selections return no tracks', () => {
  const tracks = [track([point(0, 0, null, 1000), point(0, 1, null, NaN)])];
  for (const [start, end] of [[2000, 1000], [NaN, null], [null, Infinity], [-Infinity, null], [3000, 4000]]) {
    assert.deepEqual(gpx.filterTracksByTime(tracks, start, end), []);
  }
  assert.deepEqual(gpx.filterTracksByTime([], null, null), []);
  assert.equal(gpx.filterTracksByTime(tracks, 0, null)[0].segments[0].length, 1);
});
