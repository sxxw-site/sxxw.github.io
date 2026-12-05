import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import initSqlJs from 'sql.js';

const require = createRequire(import.meta.url);
const wasmUrl = require.resolve('sql.js/dist/sql-wasm.wasm');
let server, parser, SQL;
before(async () => {
  server = await createServer({ configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'error' });
  parser = await server.ssrLoadModule('/src/lib/track-tabular.ts');
  SQL = await initSqlJs({ locateFile: () => wasmUrl });
});
after(async () => { await server?.close(); });
const parseJson = (value, name = 'test.json') => parser.parseTrackJson(typeof value === 'string' ? value : JSON.stringify(value), name);
const points = document => document.tracks.flatMap(track => track.segments.flat());
const code = expected => error => error instanceof parser.TrackImportError && error.code === expected;
const quote = value => `"${value.replaceAll('"', '""')}"`;
async function database(sql, filename = 'test.db') {
  const db = new SQL.Database();
  try {
    db.run(sql);
    const bytes = db.export();
    const before = bytes.slice();
    const result = await parser.parseTrackDatabase(bytes.buffer, filename, wasmUrl);
    assert.deepEqual(bytes, before, 'Parsing does not mutate the uploaded binary');
    return result;
  } finally { db.close(); }
}

test('JSON accepts zero coordinates and timestamp zero without inventing missing time/elevation', () => {
  const document = parseJson([{ lat: 0, lng: 0, time: 0 }, { latitude: 1, longitude: 2 }]);
  assert.equal(document.name, 'test');
  assert.deepEqual(points(document), [
    { lat: 0, lon: 0, elevation: null, time: 0 },
    { lat: 1, lon: 2, elevation: null, time: null },
  ]);
});

test('common JSON wrappers, numeric seconds/ms and ISO/timeString fields retain file order', () => {
  for (const key of ['locations', 'points', 'records', 'data', 'track']) {
    const result = parseJson({ [key]: [{ lat: 3, lon: 4, timestamp: 1735689600 }, { lat: 4, lon: 5, time_ms: '1735689600123' }, { lat: 5, lon: 6, timeString: '2025-01-01T00:00:02Z' }] });
    assert.deepEqual(points(result).map(point => point.time), [1735689600000, 1735689600123, 1735689602000], key);
  }
  const unordered = parseJson([{ lat: 1, lon: 2, time: 20 }, { lat: 3, lon: 4, time: 10 }]);
  assert.deepEqual(points(unordered).map(point => point.time), [20000, 10000]);
});

test('TimeTrails E6/ts and centimetre altitude schema is explicit even near epoch zero', () => {
  const result = parseJson([{ lat_e6: 200, lon_e6: -300, ts: 1000, alt_cm: -125 }]);
  assert.deepEqual(points(result), [{ lat: 0.0002, lon: -0.0003, time: 1000, elevation: -1.25 }]);
  const e7 = parseJson([{ latitudeE7: 123456789, longitudeE7: 1234567890, time_ms: 2000 }]);
  assert.equal(points(e7)[0].lat, 12.3456789);
  assert.equal(points(e7)[0].lon, 123.456789);
});

test('invalid and missing coordinates interrupt the correct track without joining around gaps', () => {
  const result = parseJson([
    { track_id: 'A', lat: 1, lon: 2 }, { track_id: 'B', lat: 5, lon: 6 },
    { track_id: 'A', lat: 100, lon: 2 }, { track_id: 'A', lat: 3, lon: 4 },
    { track_id: 'B', lon: 6 }, { track_id: 'B', lat: 7, lon: 8 },
  ]);
  assert.equal(result.skippedPointCount, 2);
  assert.deepEqual(result.tracks.map(track => track.segments.map(segment => segment.length)), [[1, 1], [1, 1]]);
  assert.throws(() => parseJson([{ lat: '', lon: null }, { lat: true, lon: [] }]), code('no-points'));
});

test('track/recording-segment identities and explicit hidden rows preserve segment boundaries', () => {
  const result = parseJson([
    { trackId: 'trip', recording_segment_id: 'a', lat: 1, lon: 1 },
    { trackId: 'trip', recording_segment_id: 'a', lat: 2, lon: 2, hidden: true },
    { trackId: 'trip', recording_segment_id: 'a', lat: 3, lon: 3 },
    { trackId: 'trip', recording_segment_id: 'b', lat: 4, lon: 4 },
  ]);
  assert.deepEqual(result.tracks[0].segments.map(segment => segment.length), [1, 1, 1]);
  assert.equal(result.skippedPointCount, 0, 'Hidden rows are not reported as invalid coordinates');
});

test('nested tracks/segments keep names and existing segment breaks', () => {
  const result = parseJson({ name: 'Weekend', tracks: [
    { name: 'Walk', segments: [[{ lat: 1, lon: 1 }], [{ lat: 2, lon: 2 }]] },
    { name: 'Ride', points: [{ coordinate: { lat: 3, lon: 3 }, time_ms: 1000 }] },
  ] });
  assert.equal(result.name, 'Weekend');
  assert.deepEqual(result.tracks.map(track => [track.name, track.segments.length]), [['Walk', 2], ['Ride', 1]]);
  assert.equal(points(result)[2].time, 1000);
});

test('JSON/CSV explicitly marked GCJ02/BD09 are rejected while explicit WGS84 fields win', () => {
  for (const row of [
    { gcj02latitude: 30, gcj02longitude: 120 },
    { lat: 30, lon: 120, coordinateSystem: 'GCJ02' },
    { lat: 30, lon: 120, isMarsLocation: true },
    { lat: 30, lon: 120, datum: 'BD09' },
  ]) assert.throws(() => parseJson([row]), code('unsupported-coordinates'));
  const result = parseJson([{ wgs84latitude: 30, wgs84longitude: 120, gcj02latitude: 31, gcj02longitude: 121, isMarsLocation: true }]);
  assert.equal(points(result)[0].lat, 30);
  assert.throws(() => parser.parseTrackCsv('gcj02latitude,gcj02longitude\n30,120', 'gcj.csv'), code('unsupported-coordinates'));
});

test('JSON rejects invalid syntax and unrelated structures with sanitized errors', () => {
  assert.throws(() => parseJson('{"secret":'), code('invalid-json'));
  assert.throws(() => parseJson({ unrelated: [{ password: 'never include in error' }] }), error => error.code === 'unsupported-schema' && !error.message.includes('password'));
});

test('GeoJSON keeps multiple feature/line boundaries, coordinate order and aligned times', () => {
  const result = parseJson({ type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { name: 'Hike', coordTimes: [['2025-01-01T00:00:00Z', '2025-01-01T00:01:00Z'], ['2025-01-01T00:02:00Z']] }, geometry: { type: 'MultiLineString', coordinates: [[[120, 30, 10], [121, 31, 20]], [[122, 32, 30]]] } },
    { type: 'Feature', properties: { name: 'Camp', time: '2025-01-01T00:02:00Z' }, geometry: { type: 'Point', coordinates: [123, 33, 40] } },
  ] });
  assert.equal(result.tracks[0].name, 'Hike');
  assert.deepEqual(result.tracks[0].segments.map(segment => segment.length), [2, 1]);
  assert.deepEqual(points(result).map(point => [point.lat, point.lon, point.elevation, point.time]), [[30, 120, 10, 1735689600000], [31, 121, 20, 1735689660000], [32, 122, 30, 1735689720000]]);
  assert.deepEqual(result.waypoints, [{ lat: 33, lon: 123, elevation: 40, time: 1735689720000, name: 'Camp' }]);
});

test('GeoJSON invalid coordinates split lines and missing elevation stays absent', () => {
  const result = parseJson({ type: 'LineString', coordinates: [[0, 0], [200, 100], [1, 1]] });
  assert.deepEqual(result.tracks[0].segments.map(segment => segment.length), [1, 1]);
  assert.equal(result.skippedPointCount, 1);
  assert.deepEqual(points(result).map(point => [point.elevation, point.time]), [[null, null], [null, null]]);
  assert.throws(() => parseJson({ type: 'LineString', crs: { type: 'name', properties: { name: 'EPSG:3857' } }, coordinates: [[120, 30]] }), code('unsupported-coordinates'));
});

test('CSV supports BOM, quoted commas, embedded newlines and escaped quotes', () => {
  const result = parser.parseTrackCsv('\uFEFFlatitude,longitude,time_ms,name\r\n30,120,1000,"Start, path"\r\n31,121,,"two\nlines and ""quotes"""\r\n', 'quoted.csv');
  assert.deepEqual(points(result).map(point => point.name), ['Start, path', 'two\nlines and "quotes"']);
  assert.deepEqual(points(result).map(point => point.time), [1000, null]);
});

test('CSV handles semicolon/tab delimiters, normalized headers and invalid-row gaps', () => {
  for (const delimiter of [';', '\t']) {
    const text = [['Latitude', 'Longitude', 'Elevation'], ['30', '120', '10'], ['bad', '121', '20'], ['32', '122', '30']].map(row => row.join(delimiter)).join('\n');
    const result = parser.parseTrackCsv(text, 'track.csv');
    assert.deepEqual(result.tracks[0].segments.map(segment => segment.length), [1, 1]);
    assert.equal(result.skippedPointCount, 1);
  }
  assert.throws(() => parser.parseTrackCsv('lat,lat,lon\n1,1,2', 'duplicate.csv'), code('invalid-csv'));
  assert.throws(() => parser.parseTrackCsv('lat,lon,name\n1,2,"unterminated', 'broken.csv'), code('invalid-csv'));
});

test('JSON and CSV do not impose the former 200,000 point cap', () => {
  const count = 200_003;
  const result = parser.parseTrackCsv(`lat,lon\n${'0,0\n'.repeat(count)}`, 'large.csv');
  assert.equal(points(result).length, count);
});

test('SQLite recognizes real current TimeTrails columns and ms/E6/cm units', async () => {
  const result = await database(`
    CREATE TABLE location (id INTEGER PRIMARY KEY, ts INTEGER, lat_e6 INTEGER, lon_e6 INTEGER, alt_cm INTEGER, hidden INTEGER, recording_segment_id TEXT);
    INSERT INTO location VALUES (3,3000,32000000,122000000,450,0,'b'), (1,1000,30000000,120000000,125,0,'a'), (2,2000,31000000,121000000,-250,1,'a');
    CREATE TABLE frequentPlaces (lat_e6 INTEGER, lon_e6 INTEGER);
    INSERT INTO frequentPlaces VALUES(50000000,50000000);
  `, 'timetrails.db');
  assert.equal(result.name, 'timetrails · location');
  assert.deepEqual(points(result).map(point => [point.lat, point.lon, point.time, point.elevation]), [[30, 120, 1000, 1.25], [32, 122, 3000, 4.5]]);
  assert.equal(result.tracks[0].segments.length, 2);
});

test('SQLite reads legacy WCDB TCLocation seconds and rejects explicit Mars coordinates', async () => {
  const result = await database('CREATE TABLE TCLocation (latitude REAL, longitude REAL, timestamp INTEGER, altitude REAL, isMarsLocation INTEGER); INSERT INTO TCLocation VALUES(30,120,1000,-5,0);');
  assert.deepEqual(points(result), [{ lat: 30, lon: 120, elevation: -5, time: 1000000 }]);
  await assert.rejects(database('CREATE TABLE TCLocation (latitude REAL, longitude REAL, timestamp INTEGER, isMarsLocation INTEGER); INSERT INTO TCLocation VALUES(30,120,1000,1);'), code('unsupported-coordinates'));
});

test('SQLite explicit sequence and track/segment IDs preserve boundaries and point order', async () => {
  const result = await database(`CREATE TABLE points (lat REAL, lon REAL, sequence INTEGER, track_id TEXT, segment_id TEXT);
    INSERT INTO points VALUES(2,2,2,'A','one'), (1,1,1,'A','one'), (3,3,1,'A','two'), (4,4,1,'B','one');`);
  assert.deepEqual(result.tracks.map(track => track.segments.map(segment => segment.map(point => point.lat))), [[[1, 2], [3]], [[4]]]);
  assert.ok(points(result).every(point => point.time === null));
});

test('SQLite generic timestamp rows preserve rowid order and invalid coordinates break lines', async () => {
  const result = await database(`CREATE TABLE positions (latitude REAL, longitude REAL, timestamp TEXT);
    INSERT INTO positions VALUES(1,1,'2025-01-01T00:02:00Z'), (999,999,NULL), (2,2,'2025-01-01T00:01:00Z');`);
  assert.deepEqual(points(result).map(point => point.lat), [1, 2]);
  assert.deepEqual(points(result).map(point => point.time), [1735689720000, 1735689660000]);
  assert.equal(result.tracks[0].segments.length, 2);
});

test('SQLite table and column identifiers are quoted rather than executed', async () => {
  const table = 'points";DROP TABLE sentinel;--', latitude = 'lat"itude', longitude = 'long"itude';
  const result = await database(`CREATE TABLE sentinel(value TEXT); INSERT INTO sentinel VALUES('intact'); CREATE TABLE ${quote(table)} (${quote(latitude)} REAL, ${quote(longitude)} REAL, time_ms INTEGER); INSERT INTO ${quote(table)} VALUES(30,120,1000);`);
  assert.equal(points(result)[0].time, 1000);
  assert.equal(points(result)[0].lat, 30);
});

test('SQLite WITHOUT ROWID primary keys and deterministic schema tie selection are supported', async () => {
  const result = await database(`CREATE TABLE z_points (key TEXT PRIMARY KEY, lat REAL, lon REAL) WITHOUT ROWID; INSERT INTO z_points VALUES('b',2,2),('a',1,1);
    CREATE TABLE a_points (key TEXT PRIMARY KEY, lat REAL, lon REAL) WITHOUT ROWID; INSERT INTO a_points VALUES('c',3,3),('a',1,1);`);
  assert.equal(result.name, 'test · a_points');
  assert.deepEqual(points(result).map(point => point.lat), [1, 3]);
});

test('SQLite ignores empty strongest tables, reports empty/unsupported schemas and invalid files', async () => {
  const result = await database('CREATE TABLE location(lat_e6 INTEGER, lon_e6 INTEGER, ts INTEGER); CREATE TABLE points(lat REAL, lon REAL); INSERT INTO points VALUES(1,2);');
  assert.equal(result.name, 'test · points');
  await assert.rejects(database('CREATE TABLE points(lat REAL, lon REAL);'), code('no-points'));
  await assert.rejects(database('CREATE TABLE secrets(password TEXT);'), code('unsupported-schema'));
  await assert.rejects(database('CREATE TABLE points(gcj02latitude REAL, gcj02longitude REAL); INSERT INTO points VALUES(30,120);'), code('unsupported-coordinates'));
  await assert.rejects(parser.parseTrackDatabase(new TextEncoder().encode('not a sqlite database').buffer, 'invalid.db', wasmUrl), code('invalid-database'));
});

test('calendar validation keeps impossible JSON/CSV/SQLite dates unknown without Date.parse rollover', async () => {
  const invalid = ['2026-02-30T00:00:00Z', '2026-02-29', '2026-04-31 12:00:00', '2026-01-01T24:00', '2026-01-01T12:60:00Z', '2026-01-01T12:00:60Z', '2026-01-01T12:00:00+14:30'];
  const parsed = parseJson(invalid.map(time => ({ lat: 1, lon: 2, time })));
  assert.deepEqual(points(parsed).map(point => point.time), invalid.map(() => null));
  const csv = parser.parseTrackCsv(`lat,lon,time\n${invalid.map(time => `1,2,${time}`).join('\n')}`, 'dates.csv');
  assert.deepEqual(points(csv).map(point => point.time), invalid.map(() => null));
  const db = await database("CREATE TABLE points(lat REAL, lon REAL, time TEXT); INSERT INTO points VALUES(1,2,'2026-02-30T00:00:00Z');");
  assert.equal(points(db)[0].time, null);
  const valid = ['2024-02-29', '2024-02-29 12:30', '2024-02-29T12:30:01.123', '2024-02-29T12:30:01+14:00', '2024-02-29T12:30:01-0800'];
  assert.deepEqual(points(parseJson(valid.map(time => ({ lat: 1, lon: 2, time })))).map(point => point.time), valid.map(time => Date.parse(time.replace(' ', 'T'))));
});

test('nested GeoJSON geometry CRS cannot bypass validation at Feature or GeometryCollection boundaries', () => {
  const projected = { type: 'LineString', crs: { type: 'name', properties: { name: 'EPSG:3857' } }, coordinates: [[120, 30], [121, 31]] };
  const nestedCollection = { type: 'GeometryCollection', geometries: [{ type: 'GeometryCollection', geometries: [projected] }] };
  for (const geometry of [projected, nestedCollection]) {
    assert.throws(() => parseJson({ type: 'Feature', properties: {}, geometry }), code('unsupported-coordinates'));
    assert.throws(() => parseJson({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry }] }), code('unsupported-coordinates'));
  }
  assert.throws(() => parseJson({ type: 'GeometryCollection', crs: 'EPSG:3857', geometries: [{ type: 'Point', coordinates: [120, 30] }] }), code('unsupported-coordinates'));
  const accepted = parseJson({ type: 'Feature', properties: {}, geometry: { ...projected, crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } } } });
  assert.equal(points(accepted).length, 2);
});

test('SQLite track tables remain readable when an unavailable RTREE virtual index is present', async () => {
  // sql.js omits RTREE, while native TimeTrails backups include these virtual
  // indexes. Recreate their schema metadata without loading a native module.
  const result = await database(`
    CREATE TABLE location (id INTEGER PRIMARY KEY, ts INTEGER, lat_e6 INTEGER, lon_e6 INTEGER, alt_cm INTEGER, hidden INTEGER);
    INSERT INTO location VALUES(1,1000,1000000,2000000,300,0),(2,2000,1100000,2100000,400,1),(3,3000,1200000,2200000,500,0);
    CREATE TABLE rtree_location_node(nodeno INTEGER PRIMARY KEY,data BLOB);
    PRAGMA writable_schema=ON;
    INSERT INTO sqlite_master(type,name,tbl_name,rootpage,sql) VALUES('table','rtree_location','rtree_location',0,'CREATE VIRTUAL TABLE rtree_location USING rtree(id,minLon,maxLon,minLat,maxLat)');
    INSERT INTO sqlite_master(type,name,tbl_name,rootpage,sql) VALUES('table','rtree_frequent_places','rtree_frequent_places',0,'CREATE VIRTUAL TABLE rtree_frequent_places USING rtree(id,minLon,maxLon,minLat,maxLat)');
    PRAGMA writable_schema=OFF;
  `, 'with-spatial-index.db');
  assert.equal(result.name, 'with-spatial-index · location');
  assert.equal(points(result).length, 2);
  assert.equal(result.tracks[0].segments.length, 2, 'The hidden row still interrupts the visible route');
});
