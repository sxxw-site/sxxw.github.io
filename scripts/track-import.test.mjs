import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { zipSync, strToU8 } from 'fflate';
import { CrcCalculator, Decoder, Encoder, Profile, Stream } from '@garmin/fitsdk';

let server;
let importer;
let worker;
let fit;
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' });
  importer = await server.ssrLoadModule('/src/lib/track-import.ts');
  worker = await server.ssrLoadModule('/src/lib/track-import.worker.ts');
  fit = await server.ssrLoadModule('/src/lib/track-fit.ts');
});
after(async () => { await server?.close(); });

const bytes = (text) => new TextEncoder().encode(text);
const gpx = '<gpx version="1.1"><metadata><name>河边散步</name></metadata><trk><trkseg><trkpt lat="31.2" lon="121.4"/><trkpt lat="31.3" lon="121.5"/></trkseg></trk></gpx>';
const kml = '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Route</name><Placemark><LineString><coordinates>121.4,31.2,10 121.5,31.3,20</coordinates></LineString></Placemark></Document></kml>';

test('format detection prioritizes real binary signatures and text content over suffixes', () => {
  assert.equal(worker.detectTrackFormat('wrong.gpx', bytes('SQLite format 3\0extra')), 'sqlite');
  assert.equal(worker.detectTrackFormat('unknown', Uint8Array.from([0x50, 0x4b, 3, 4])), 'kmz');
  const fitHeader = new Uint8Array(12); fitHeader.set(bytes('.FIT'), 8);
  assert.equal(worker.detectTrackFormat('wrong.csv', fitHeader), 'fit');
  assert.equal(worker.detectTrackFormat('upload.bin', bytes(`\ufeff \n${gpx}`)), 'xml');
  assert.equal(worker.detectTrackFormat('wrong.gpx', bytes('{"type":"FeatureCollection"}')), 'json');
  assert.equal(worker.detectTrackFormat('export.txt', bytes('latitude,longitude\n31,121')), 'csv');
  for (const suffix of ['db', 'db3', 'sqlite', 'sqlite3']) assert.equal(worker.detectTrackFormat(`empty.${suffix}`, new Uint8Array()), 'sqlite');
  assert.throws(() => worker.detectTrackFormat('notes.bin', bytes('not a route')), (error) => error.code === 'unsupported-format');
});

test('UTF-16 BOM and XML declaration encodings are detected', () => {
  const utf16 = Uint8Array.from([0xff, 0xfe, 0x3c, 0, 0x67, 0, 0x70, 0, 0x78, 0]);
  assert.equal(worker.detectTextEncoding(utf16), 'utf-16le');
  assert.equal(worker.detectTrackFormat('track.data', utf16), 'xml');
  assert.equal(worker.detectTextEncoding(bytes('<?xml version="1.0" encoding="ISO-8859-1"?><gpx/>')), 'windows-1252');
});

test('KMZ extracts only KML, orders doc.kml first and keeps paths as inert names', async () => {
  const archive = zipSync({ 'images/huge.png': bytes('ignored'), 'nested/other.kml': strToU8(kml), 'doc.kml': strToU8(kml), '../outside.KML': strToU8(kml) });
  const members = await worker.extractKmzKml(archive);
  assert.equal(members.length, 3);
  assert.equal(members[0].name, 'doc.kml');
  assert.ok(members.every((member) => member.text.includes('<coordinates>')));
  assert.ok(members.some((member) => member.name === '../outside.KML'));
  await assert.rejects(worker.extractKmzKml(zipSync({ 'image.png': bytes('no tracks') })), (error) => error.code === 'archive-error');
  await assert.rejects(worker.extractKmzKml(bytes('not a zip')), (error) => error.code === 'archive-error');
});

test('KMZ imports TimeTrails segment times and rejects an incompatible secondary KML', async () => {
  const timed = kml.replace('<LineString>', '<ExtendedData><Data name="timeTrailsTimestampsMs"><value>1001 2250</value></Data></ExtendedData><LineString>');
  const archive = extra => new File([zipSync({ 'doc.kml': strToU8(timed), ...extra })], 'track.kmz');
  const result = await worker.importTrackFile(archive({}));
  assert.deepEqual(result.tracks[0].segments[0].map(point => point.time), [1001, 2250]);
  const projected = kml.replace('<Document>', '<Document><ExtendedData><Data name="coordinateSystem"><value>BD09</value></Data></ExtendedData>');
  await assert.rejects(worker.importTrackFile(archive({ 'nested/other.kml': strToU8(projected) })), error => error.code === 'unsupported-coordinates');
});

test('XML import streams across multibyte character boundaries and reports byte progress', async () => {
  const file = new File([gpx], 'streamed.gpx');
  const source = bytes(gpx);
  Object.defineProperty(file, 'stream', { value: () => new ReadableStream({
    start(controller) {
      for (let index = 0; index < source.length; index += 3) controller.enqueue(source.slice(index, index + 3));
      controller.close();
    },
  }) });
  const progress = [];
  const result = await worker.importTrackFile(file, (percent) => progress.push(percent));
  assert.equal(result.name, '河边散步');
  assert.equal(result.tracks[0].segments[0].length, 2);
  assert.ok(progress.length > 10);
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 99);
  assert.ok(progress.every((value, index) => value >= 0 && value < 100 && (index === 0 || value >= progress[index - 1])));
});

test('KMZ import merges local KML tracks without following network links', async () => {
  const archive = zipSync({
    'doc.kml': strToU8('<kml xmlns="http://www.opengis.net/kml/2.2"><NetworkLink><Link><href>https://example.invalid/private.kml</href></Link></NetworkLink></kml>'),
    'routes/a.kml': strToU8(kml),
    'routes/b.kml': strToU8(kml),
  });
  const result = await worker.importTrackFile(new File([archive], 'trip.kmz'));
  assert.equal(result.tracks.length, 2);
  assert.notEqual(result.tracks[0].id, result.tracks[1].id);
});

test('FIT point conversion preserves zeroes, epoch dates and missing elevation', () => {
  assert.deepEqual(fit.fitRecordPoint({ positionLat: 0, positionLong: 0, timestamp: 0, enhancedAltitude: 0 }), {
    lat: 0, lon: 0, time: Date.UTC(1989, 11, 31), elevation: 0,
  });
  assert.equal(fit.fitRecordPoint({ positionLat: 0x7fffffff, positionLong: 0 }), null);
  assert.equal(fit.fitRecordPoint({ positionLat: 0 }), null);
  assert.equal(fit.fitRecordPoint({ positionLat: 0, positionLong: 0 }).elevation, null);
});

function fitFixture() {
  const encoder = new Encoder();
  const at = (seconds) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds));
  const record = (seconds, latitude = 31, longitude = 121) => ({ timestamp: at(seconds), positionLat: Math.round(latitude * 2 ** 31 / 180), positionLong: Math.round(longitude * 2 ** 31 / 180), enhancedAltitude: 123.4 });
  encoder.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'development', product: 1, timeCreated: at(0) });
  encoder.onMesg(Profile.MesgNum.RECORD, record(0));
  encoder.onMesg(Profile.MesgNum.RECORD, record(1, 31.1));
  encoder.onMesg(Profile.MesgNum.RECORD, { timestamp: at(2) });
  encoder.onMesg(Profile.MesgNum.RECORD, record(3, 31.2));
  encoder.onMesg(Profile.MesgNum.EVENT, { timestamp: at(4), event: 'timer', eventType: 'stop' });
  encoder.onMesg(Profile.MesgNum.EVENT, { timestamp: at(5), event: 'timer', eventType: 'start' });
  encoder.onMesg(Profile.MesgNum.RECORD, record(6, 31.3));
  encoder.onMesg(Profile.MesgNum.LAP, { timestamp: at(6) });
  encoder.onMesg(Profile.MesgNum.RECORD, record(7, 31.4));
  encoder.onMesg(Profile.MesgNum.COURSE_POINT, { ...record(7, 31.4), name: 'Finish' });
  return encoder.close();
}

test('official FIT SDK fixture decodes coordinates, time, elevation, waypoints and segment breaks', async () => {
  const source = fitFixture();
  const result = await fit.parseTrackFit(source, 'activity.fit');
  assert.deepEqual(result.tracks[0].segments.map((segment) => segment.length), [2, 1, 1, 1]);
  const first = result.tracks[0].segments[0][0];
  assert.ok(Math.abs(first.lat - 31) < 1e-6);
  assert.ok(Math.abs(first.lon - 121) < 1e-6);
  assert.ok(Math.abs(first.elevation - 123.4) < 1e-6);
  assert.equal(first.time, Date.UTC(2026, 0, 1));
  assert.equal(result.skippedPointCount, 1);
  assert.equal(result.waypoints[0].name, 'Finish');
  const corrupted = source.slice(); corrupted[corrupted.length - 1] ^= 1;
  await assert.rejects(fit.parseTrackFit(corrupted, 'broken.fit'), (error) => error.code === 'invalid-fit' && error.message === 'invalid-fit');
  await assert.rejects(fit.parseTrackFit(bytes('not a FIT file'), 'broken.fit'), (error) => error.code === 'invalid-fit');
});

function concatBytes(...parts) {
  const output = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}

function fitFile(records, headerSize = 14) {
  const data = concatBytes(...records);
  const output = new Uint8Array(headerSize + data.length + 2);
  const view = new DataView(output.buffer);
  output[0] = headerSize; output[1] = 0x20;
  view.setUint16(2, 21222, true);
  view.setUint32(4, data.length, true);
  output.set(bytes('.FIT'), 8);
  if (headerSize === 14) view.setUint16(12, CrcCalculator.calculateCRC(output, 0, 12), true);
  output.set(data, headerSize);
  view.setUint16(output.length - 2, CrcCalculator.calculateCRC(output, 0, output.length - 2), true);
  return output;
}

function fitDefinition(local, fields, littleEndian = true, developer = false) {
  return Uint8Array.from([0x40 | local | (developer ? 0x20 : 0), 0, littleEndian ? 0 : 1, littleEndian ? 20 : 0, littleEndian ? 0 : 20, fields.length, ...fields.flat(), ...(developer ? [1, 7, 2, 0] : [])]);
}

function gpsPayload(latitude, longitude, timestamp, littleEndian = true, developer = false) {
  const payload = new Uint8Array((timestamp === null ? 0 : 4) + 10 + (developer ? 2 : 0));
  const view = new DataView(payload.buffer);
  let offset = 0;
  if (timestamp !== null) { view.setUint32(offset, timestamp, littleEndian); offset += 4; }
  view.setInt32(offset, Math.round(latitude * 2 ** 31 / 180), littleEndian);
  view.setInt32(offset + 4, Math.round(longitude * 2 ** 31 / 180), littleEndian);
  view.setUint16(offset + 8, 3000, littleEndian); // 100 m after FIT altitude scale/offset.
  if (developer) payload.set([12, 34], payload.length - 2);
  return payload;
}

function compressedFitFixture(headerSize = 14, seed = 1_136_160_030) {
  const fields = [[0, 4, 0x85], [1, 4, 0x85], [2, 2, 0x84]];
  const full = (latitude, timestamp) => concatBytes([0], gpsPayload(latitude, 121, timestamp));
  const compressed = (latitude, timestamp, littleEndian = true) => concatBytes([0x80 | (1 << 5) | (timestamp & 31)], gpsPayload(latitude, 121, null, littleEndian, true));
  const records = [
    fitDefinition(0, [[253, 4, 0x86], ...fields]),
    fitDefinition(1, fields, true, true),
    full(31, seed),
    compressed(31.1, seed + 1),
    fitDefinition(1, fields, false, true), // The same local ID can change endianness.
    compressed(31.2, seed + 4, false), // 5-bit timestamp rollover.
    concatBytes([1], gpsPayload(31.3, 121, null, false, true)), // Untimed normal data stays untimed.
    full(31.4, seed + 100), // Full timestamps reset the compressed reference.
    compressed(31.5, seed + 105, false),
  ];
  return { bytes: fitFile(records, headerSize), seed, records };
}

test('compressed FIT timestamps decode through rollover, local redefinitions and developer payloads', async () => {
  const fixture = compressedFitFixture();
  // Reproduce the installed SDK limitation this compatibility layer addresses.
  const sdk = new Decoder(Stream.fromByteArray(fixture.bytes));
  assert.equal(sdk.checkIntegrity(), true);
  assert.ok(sdk.read().errors.some((error) => /compressed timestamp/i.test(error.message)));
  const result = await fit.parseTrackFit(fixture.bytes, 'compressed.fit');
  const points = result.tracks[0].segments.flat();
  assert.equal(points.length, 6);
  const epoch = Date.UTC(1989, 11, 31);
  assert.deepEqual(points.map((point) => point.time), [0, 1, 4, null, 100, 105].map((delta) => delta === null ? null : epoch + (fixture.seed + delta) * 1000));
  points.forEach((point, index) => {
    assert.ok(Math.abs(point.lat - (31 + index / 10)) < 1e-6);
    assert.ok(Math.abs(point.lon - 121) < 1e-6);
    assert.equal(point.elevation, 100);
  });
  const normalized = fit.normalizeFitTimestamps(fixture.bytes, CrcCalculator.calculateCRC);
  assert.equal(normalized.bytes.length, fixture.bytes.length);
  const normalizedSdk = new Decoder(Stream.fromByteArray(normalized.bytes));
  assert.equal(normalizedSdk.checkIntegrity(), true);
  assert.equal(normalizedSdk.read().errors.length, 0);
  assert.notEqual(normalized.bytes, fixture.bytes);
});

test('compressed normalization preserves ordinary FIT bytes and supports 12-byte/chained headers', async () => {
  const plain = fitFixture();
  assert.equal(fit.normalizeFitTimestamps(plain, CrcCalculator.calculateCRC).bytes, plain);
  const first = compressedFitFixture(12);
  const second = compressedFitFixture(14, first.seed + 200);
  const result = await fit.parseTrackFit(concatBytes(first.bytes, second.bytes), 'chained.fit');
  const points = result.tracks[0].segments.flat();
  assert.equal(points.length, 12);
  assert.equal(points[6].time - points[0].time, 200_000);
  assert.equal(points[11].time - points[6].time, 105_000);
});

test('compressed normalization rejects bad CRC, missing definitions and missing time references', async () => {
  const fixture = compressedFitFixture();
  const corrupted = fixture.bytes.slice(); corrupted[corrupted.length - 3] ^= 1;
  await assert.rejects(fit.parseTrackFit(corrupted, 'bad.fit'), (error) => error.code === 'invalid-fit');
  const noReference = fitFile([fixture.records[1], fixture.records[3]]);
  await assert.rejects(fit.parseTrackFit(noReference, 'bad.fit'), (error) => error.code === 'invalid-fit');
  const missingDefinition = fitFile([fixture.records[0], fixture.records[2], Uint8Array.from([0xe1])]);
  await assert.rejects(fit.parseTrackFit(missingDefinition, 'bad.fit'), (error) => error.code === 'invalid-fit');
});

test('chained course FIT members do not invent a line between independent routes', async () => {
  const course = (latitude, name) => {
    const encoder = new Encoder();
    encoder.onMesg(Profile.MesgNum.FILE_ID, { type: 'course', manufacturer: 'development', product: 1, timeCreated: new Date(Date.UTC(2026, 0, 1)) });
    encoder.onMesg(Profile.MesgNum.COURSE, { name });
    encoder.onMesg(Profile.MesgNum.RECORD, { positionLat: Math.round(latitude * 2 ** 31 / 180), positionLong: Math.round(121 * 2 ** 31 / 180), timestamp: new Date(Date.UTC(2026, 0, 1)) });
    // A course member need not end with a LAP or SESSION message.
    return encoder.close();
  };
  const result = await fit.parseTrackFit(concatBytes(course(1, 'First'), course(50, 'Second')), 'chained-courses.fit');
  assert.deepEqual(result.tracks[0].segments.map((segment) => segment.length), [1, 1]);
  assert.ok(Math.abs(result.tracks[0].segments[0][0].lat - 1) < 1e-6);
  assert.ok(Math.abs(result.tracks[0].segments[1][0].lat - 50) < 1e-6);
});

test('worker sanitizes unknown errors and preserves supported parser codes', () => {
  assert.equal(worker.trackImportErrorCode(new Error('SQL or user content')), 'read-error');
  assert.equal(worker.trackImportErrorCode({ code: 'invalid-database', message: 'private schema' }), 'invalid-database');
  assert.equal(worker.trackImportErrorCode({ code: 'arbitrary user text' }), 'read-error');
});

function withFakeWorker(run) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  class FakeWorker {
    static latest;
    terminated = 0;
    constructor() { FakeWorker.latest = this; }
    postMessage(message) { this.input = message; }
    terminate() { this.terminated++; }
    send(data) { this.onmessage({ data }); }
  }
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: FakeWorker });
  return Promise.resolve().then(() => run(FakeWorker)).finally(() => {
    if (previous) Object.defineProperty(globalThis, 'Worker', previous);
    else delete globalThis.Worker;
  });
}

test('main importer terminates its worker on success and reserves 100 for completed result delivery', () => withFakeWorker(async (FakeWorker) => {
  const file = new File([gpx], 'test.gpx');
  const progress = [];
  const job = importer.createTrackImport(file, (value) => progress.push(value));
  const current = FakeWorker.latest;
  assert.equal(current.input.file, file);
  current.send({ type: 'progress', percent: 100 });
  assert.equal(progress.at(-1), 99);
  const document = { name: 'test', tracks: [], waypoints: [], skippedPointCount: 0 };
  current.send({ type: 'success', document });
  assert.equal(await job.promise, document);
  assert.equal(current.terminated, 1);
  assert.equal(progress.at(-1), 100);
  job.cancel();
  assert.equal(current.terminated, 1);
}));

test('main cancellation immediately terminates work and rejects AbortError only once', () => withFakeWorker(async (FakeWorker) => {
  const job = importer.createTrackImport(new File([gpx], 'test.gpx'), () => {});
  const current = FakeWorker.latest;
  const rejection = assert.rejects(job.promise, (error) => error.name === 'AbortError');
  job.cancel(); job.cancel();
  await rejection;
  assert.equal(current.terminated, 1);
  current.send({ type: 'success', document: {} });
  assert.equal(current.terminated, 1);
}));

test('main worker failures terminate and return only the fixed error code', () => withFakeWorker(async (FakeWorker) => {
  const job = importer.createTrackImport(new File([], 'bad.db'), () => {});
  const rejection = assert.rejects(job.promise, (error) => error.code === 'invalid-database' && error.message === 'invalid-database');
  FakeWorker.latest.send({ type: 'error', code: 'invalid-database' });
  await rejection;
  assert.equal(FakeWorker.latest.terminated, 1);
}));
