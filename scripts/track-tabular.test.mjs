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

test('JSON checks every wrapper and nested coordinate declaration before flattening', () => {
  const point = { latitude: 31, longitude: 121 };
  for (const input of [
    { coordinateSystem: 'GCJ-02', points: [point] },
    { crs: 'EPSG:4326', tracks: [{ datum: 'BD-09', segments: [[point]] }] },
    { track: { segments: [{ coord_type: 'GCJ02', data: [{ ...point, coordType: 'WGS84' }] }] } },
    { records: [{ crs: 'EPSG:3857', coordinate: { ...point, crs: 'EPSG:4326' } }] },
    { locations: [{ ...point, coords: { datum: 'gcj02' } }] },
    { coordinateSystem: 'WGS84', ...point, crs: 'BD09' },
    { coordinateSystem: 'WGS84', ...point, coordinate_system: 'GCJ02' },
    { datum: 'EPSG:4326', ...point, isMarsLocation: false, isGCJ02: true },
    { coordSystem: 'wgs84', ...point, srid: 3857 },
    { ...point, gcj02latitude: 30, gcj02longitude: 120, isMarsLocation: true },
    { data: [{ ...point, datum: 'WGS84' }, { ...point, datum: 'CGCS2000' }] },
    { crs: { type: 'name', properties: { name: 'EPSG:3857' } }, data: [point] },
    { datum: 'GCJ-02', data: { type: 'LineString', coordinates: [[121,31]] } },
    { type: 'FeatureCollection', coordType: 'GCJ02', features: [{ type: 'Point', coordinates: [121,31] }] },
    { type: 'Feature', properties: { datum: 'WGS84', crs: 'EPSG:3857' }, geometry: { type: 'Point', coordinates: [121,31] } },
  ]) assert.throws(() => parseJson(input), code('unsupported-coordinates'));
  const accepted = parseJson({ crs: 'EPSG:4326', tracks: [{ coordinateSystem: 'WGS-84', points: [
    { ...point, coordType: 'wgs_84', epsg: 4326, isMarsLocation: false, isGCJ02: 0 }, { ...point, crs: '' },
  ] }] });
  assert.equal(points(accepted).length, 2);
});

test('CSV validates multiple aliases, all rows, normalized duplicate headers and offset flags', () => {
  for (const [headers, values] of [
    ['coordinateSystem,crs', 'WGS84,BD09'], ['epsg,srid', '4326,3857'], ['coordinate.system', 'GCJ02'],
    ['datum,coordinate_type', 'WGS84,GCJ-02'], ['coord_system', 'CGCS2000'],
    ['isMarsLocation,isGCJ02', '0,1'], ['gcj,isBD09', 'false,yes'],
  ]) {
    const text = 'latitude,longitude,' + headers + '\n30,120,' + values;
    assert.throws(() => parser.parseTrackCsv(text, 'track.csv'), code('unsupported-coordinates'));
  }
  assert.throws(() => parser.parseTrackCsv('lat,lon,datum\n30,120,WGS84\n31,121,GCJ-02', 'track.csv'), code('unsupported-coordinates'));
  assert.throws(() => parser.parseTrackCsv('lat,lon,crs,crs\n30,120,GCJ02,WGS84', 'track.csv'), code('invalid-csv'));
  const text = 'lat,lon,coordtype,crs,epsg,isGCJ02\n30,120,WGS84,EPSG:4326,4326,false';
  assert.equal(points(parser.parseTrackCsv(text, 'track.csv')).length, 1);
});

test('SQLite recognizes only TraceApp source tables with both original and display columns', async () => {
  const fields = 'latitude REAL, longitude REAL, timestamp INTEGER, isMarsLocation INTEGER, gcj02latitude REAL, gcj02longitude REAL';
  for (const table of ['location', 'TCLocation']) {
    const result = await database('CREATE TABLE ' + table + ' (' + fields + '); INSERT INTO ' + table +
      ' VALUES(31.23,121.47,1700000000,1,31.22,121.48),(22.3,114.17,1700000001,0,22.3,114.17);');
    assert.deepEqual(points(result).map(p => [p.lat,p.lon,p.time]), [[31.23,121.47,1700000000000],[22.3,114.17,1700000001000]]);
  }
  for (const sql of [
    'CREATE TABLE points (' + fields + '); INSERT INTO points VALUES(30,120,1,1,31,121);',
    'CREATE TABLE location (latitude,longitude,isMarsLocation,gcj02latitude,gcj02longitude); INSERT INTO location VALUES(30,120,1,31,121);',
    'CREATE TABLE location (latitude,longitude,timestamp,isMarsLocation,gcj02latitude); INSERT INTO location VALUES(30,120,1,1,31);',
    'CREATE TABLE location (' + fields + ',isGCJ02); INSERT INTO location VALUES(30,120,1,1,31,121,1);',
    "CREATE TABLE location (" + fields + ",datum,crs); INSERT INTO location VALUES(30,120,1,1,31,121,'WGS84','GCJ02');",
  ]) await assert.rejects(database(sql), code('unsupported-coordinates'));
});

test('duplicate JSON coordinate declarations cannot be hidden by JSON.parse last-value wins', () => {
  for (const input of [
    '{"points":[{"lat":31,"lon":121}],"datum":"GCJ02","datum":"WGS84"}',
    '{"lat":31,"lon":121,"crs":"EPSG:3857","\\u0063rs":"EPSG:4326"}',
    '{"tracks":[{"records":[{"isGCJ02":true,"lat":31,"isGCJ02":false,"lon":121}]}]}',
  ]) assert.throws(() => parseJson(input), code('invalid-json'));
  const row = { lat: 31, lon: 121, crs: 'EPSG:4326', name: 'Text } "crs": "GCJ02" {' };
  assert.equal(points(parseJson({ crs: 'WGS84', points: [row, row] })).length, 2);
});

test('TraceApp databases sort backfilled points by timestamp and break ties by rowid', async () => {
  for (const table of ['location', 'TCLocation']) {
    const doc = await database('CREATE TABLE ' + table + ' (id INTEGER PRIMARY KEY, latitude REAL, longitude REAL, TimeStamp INTEGER, isMarsLocation INTEGER, gcj02latitude REAL, gcj02longitude REAL); INSERT INTO ' + table +
      ' VALUES(1,31,121.002,1704067440,1,31.1,121.1),(2,31,121.003,1704067560,1,31.1,121.1),(3,31,121,1704067200,1,31.1,121.1),(4,31,121.001,1704067320,1,31.1,121.1),(5,31,121.004,1704067560,1,31.1,121.1);');
    assert.deepEqual(points(doc).map(p => p.lon), [121, 121.001, 121.002, 121.003, 121.004]);
    assert.deepEqual(points(doc).map(p => p.time), [0, 120, 240, 360, 360].map(s => (1704067200 + s) * 1000));
  }
  const generic = await database('CREATE TABLE location (latitude,longitude,timestamp); INSERT INTO location VALUES(1,1,30),(2,2,10);');
  assert.deepEqual(points(generic).map(p => p.lat), [1, 2]);
});

test('TimeTrails Watch replacement rows are invisible without splitting the Watch route', async () => {
  const doc = await database('CREATE TABLE location (lat_e6 INTEGER, lon_e6 INTEGER, ts INTEGER, hidden INTEGER, source INTEGER); ' +
    'INSERT INTO location VALUES (31000000,121000000,1000,0,1),(32000000,122000000,1500,2,0),(31000000,121000100,2000,0,1),(32000000,122000000,2500,1,0),(31000000,121000200,3000,0,1);');
  assert.deepEqual(doc.tracks[0].segments.map(s => s.map(p => p.time)), [[1000, 2000], [3000]]);
  assert.equal(doc.skippedPointCount, 0);
  const csv = parser.parseTrackCsv('lat_e6,lon_e6,ts,hidden\n1,2,1000,0\n3,4,2000,2\n5,6,3000,0', 'locations.csv');
  assert.deepEqual(csv.tracks[0].segments.map(s => s.map(p => p.time)), [[1000, 3000]]);
  await assert.rejects(database('CREATE TABLE location(lat_e6,lon_e6,ts,hidden); INSERT INTO location VALUES(1,2,3,2);'), code('no-points'));
});

test('nested explicit WGS pairs allow the display flag without overriding declarations or wrappers', () => {
  const raw = { wgs84latitude: 31.2304, wgs84longitude: 121.4737 };
  for (const field of ['coordinate', 'coords', 'location']) {
    const record = { [field]: raw, isMarsLocation: true, time_ms: 456 };
    assert.deepEqual(points(parseJson([record])), [{ lat: 31.2304, lon: 121.4737, time: 456, elevation: null }]);
    for (const invalid of [
      { ...record, [field]: { latitude: 31, longitude: 121 } },
      { ...record, [field]: { wgs84latitude: 31, longitude: 121 } },
      { isMarsLocation: true, wgs84latitude: 31, [field]: { wgs84longitude: 121 } },
      { ...record, crs: 'EPSG:3857', [field]: { ...raw, crs: 'EPSG:4326' } },
      { ...record, [field]: { ...raw, datum: 'GCJ02' } },
      { ...record, isGCJ02: true },
      { ...record, points: [{ lat: 31, lon: 121 }] },
    ]) assert.throws(() => parseJson(invalid), code('unsupported-coordinates'));
  }
});

test('GeoJSON named CRS rejects duplicate properties and escaped names in the same scope', () => {
  for (const crs of [
    '{"properties":{"name":"EPSG:3857","name":"EPSG:4326"}}',
    '{"properties":{"name":"EPSG:3857","\\u006eame":"EPSG:4326"}}',
    '{"properties":{"name":"EPSG:3857"},"properties":{"name":"EPSG:4326"}}',
  ]) assert.throws(() => parseJson('{"type":"Point","crs":' + crs + ',"coordinates":[121,31]}'), code('invalid-json'));
  const crs = { type: 'name', properties: { name: 'EPSG:4326' } };
  assert.equal(parseJson({ type: 'Point', crs, coordinates: [121, 31] }).waypoints.length, 1);
  assert.throws(() => parseJson([{ lat: 31, lon: 121, 'note\0crs': '' }, { lat: 31, lon: 121, note: '', crs: 'EPSG:3857' }]), code('unsupported-coordinates'));
});

test('overwriting a JSON point wrapper cannot hide coordinate declarations', () => {
  for (const input of [
    '{"coordinate":{"datum":"GCJ02","lat":31,"lon":121},"coordinate":{"lat":31,"lon":121}}',
    '{"points":[{"crs":"EPSG:3857","lat":31,"lon":121}],"points":[{"lat":31,"lon":121}]}',
    '{"type":"Feature","properties":{"datum":"GCJ02"},"properties":{"name":"A"},"geometry":{"coordinates":[121,31],"type":"Point"}}',
    '{"type":"Feature","geometry":{"crs":"EPSG:3857","coordinates":[121,31],"type":"Point"},"geometry":{"coordinates":[121,31],"type":"Point"}}',
  ]) assert.throws(() => parseJson(input), code('invalid-json'));
  assert.throws(() => parseJson({ coordinate: { lat: 31, lon: 121 }, location: { datum: 'GCJ-02' } }), code('unsupported-coordinates'));
});

test('a CSV Datum calendar column is not a coordinate system, explicit conflicting declarations still fail', () => {
  const text = 'Datum,latitude,longitude,timestamp\n2024-02-29,31,121,1704067200';
  assert.equal(points(parser.parseTrackCsv(text, 'dates.csv'))[0].time, 1704067200000);
  assert.equal(points(parser.parseTrackCsv('地点,坐标系,lat,lon\n上海,WGS84,31,121', 'localized.csv')).length, 1);
  for (const csv of [text + '\nGCJ02,31,121,1704067260', text.replace('2024-02-29', '2024-02-31'),
    'Datum,lat,lon,crs\n2024-01-01,31,121,EPSG:3857', '坐标系,lat,lon\nGCJ-02,31,121']) {
    assert.throws(() => parser.parseTrackCsv(csv, 'dates.csv'), code('unsupported-coordinates'));
  }
});

test('CSV rows with shifted declarations cannot silently remove a conflicting coordinate system', () => {
  const header = 'lat,lon,name,datum\n31,121,one,WGS84\n';
  for (const row of ['31,121,two,,GCJ02', '31,121,GCJ02']) {
    assert.throws(() => parser.parseTrackCsv(header + row, 'mixed.csv'), code('invalid-csv'));
  }
  const generic = parser.parseTrackCsv('lat,lon\n31,121\n32\n33,122', 'gaps.csv');
  assert.deepEqual(generic.tracks[0].segments.map(s => s.length), [1, 1]);
});

test('WGS-84 axes are selected together, including lng aliases beside a display pair', async () => {
  const display = { lat: 31, lng: 121 };
  for (const raw of [{ wgs84lat: 30, wgs84lng: 120 }, { lat_wgs84: 30, lng_wgs84: 120 }]) {
    const result = parseJson([{ ...display, ...raw, isMarsLocation: true }]);
    assert.deepEqual(points(result).map(p => [p.lat, p.lon]), [[30, 120]]);
  }
  const csv = parser.parseTrackCsv('lat,lng,wgs84lat,wgs84lng\n31,121,30,120', 'raw.csv');
  assert.deepEqual(points(csv).map(p => [p.lat, p.lon]), [[30, 120]]);
  assert.throws(() => parseJson([{ ...display, wgs84lat: 30 }]), code('unsupported-coordinates'));
  assert.throws(() => parser.parseTrackCsv('lat,wgs84lon\n31,120', 'mixed.csv'), code('unsupported-coordinates'));
  await assert.rejects(database('CREATE TABLE points(lat,lon,wgs84lat); INSERT INTO points VALUES(31,121,30);'), code('unsupported-coordinates'));
});

test('BD-09 flags and localized declaration headings cannot silently offset a route', () => {
  for (const field of [{ bd09: true }, { '坐标 系': 'GCJ-02' }, { '座標_類型': 'BD09' }]) {
    assert.throws(() => parseJson({ lat: 31, lon: 121, ...field }), code('unsupported-coordinates'));
  }
  assert.equal(points(parser.parseTrackCsv('lat,lon,BD-09,坐标 系\n31,121,0,WGS84', 'wgs.csv')).length, 1);
});

test('TimeTrails day JSON distinguishes Watch replacement metadata from a user deletion', () => {
  const point = { lat_e6: 31000000, lon_e6: 121000000, hidden: false };
  const segments = flags => parseJson({ locations: [
    { ...point, ts: 1000 }, { ...point, ts: 1500, hidden: true, ...flags }, { ...point, ts: 2000 },
  ] }).tracks[0].segments.map(s => s.map(p => p.time));
  assert.deepEqual(segments({ cloudHiddenState: 2 }), [[1000, 2000]]);
  assert.deepEqual(segments({ cloudHiddenState: 1 }), [[1000], [2000]]);
  assert.deepEqual(segments({}), [[1000], [2000]]);
  assert.deepEqual(segments({ hidden: false, cloudHiddenState: 2 }), [[1000, 1500, 2000]]);
});
