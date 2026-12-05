import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server;
let xml;
let gpx;
before(async () => {
  server = await createServer({ optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' });
  xml = await server.ssrLoadModule('/src/lib/track-xml.ts');
  gpx = await server.ssrLoadModule('/src/lib/gpx.ts');
});
after(async () => { await server?.close(); });

const points = document => document.tracks.flatMap(track => track.segments.flat());
const gpxBody = '<metadata><name>Trail &amp; river</name></metadata><trk><name>Walk</name><trkseg><trkpt lat="0" lon="0"><ele>0</ele><time>1970-01-01T00:00:00Z</time></trkpt><trkpt lat="" lon="1"/><trkpt lat="1" lon="2"/></trkseg><trkseg><trkpt lat="3" lon="4"/></trkseg></trk><rte><name>Route</name><rtept lat="5" lon="6"/></rte><wpt lat="7" lon="8"><name>Camp</name></wpt>';
const gpxFile = `<gpx xmlns="http://www.topografix.com/GPX/1/1">${gpxBody}</gpx>`;

test('GPX parsing retains real segments, coordinate gaps, names, route points and waypoints', () => {
  const result = xml.parseTrackXml(gpxFile, 'walk.gpx');
  assert.equal(result.name, 'Trail & river');
  assert.deepEqual(result.tracks.map(track => track.name), ['Walk', 'Route']);
  assert.deepEqual(result.tracks[0].segments.map(segment => segment.map(point => point.lat)), [[0], [1], [3]]);
  assert.equal(result.skippedPointCount, 1);
  assert.equal(points(result)[0].time, 0);
  assert.equal(points(result)[0].elevation, 0);
  assert.deepEqual(result.waypoints[0], { lat: 7, lon: 8, elevation: null, time: null, name: 'Camp' });
});

test('arbitrary chunks split names, entities, numbers and closing tags without altering results', () => {
  const parser = xml.createTrackXmlParser('walk.gpx');
  for (let i = 0; i < gpxFile.length; i += 3) parser.write(gpxFile.slice(i, i + 3));
  assert.deepEqual(parser.finish(), xml.parseTrackXml(gpxFile, 'walk.gpx'));
  assert.equal(parser.finish().name, 'Trail & river');
  assert.throws(() => parser.write(' '), error => error.code === 'invalid-xml');
});

test('GPX 1.0 and namespace prefixes work while foreign extension points are ignored', () => {
  const text = '<g:gpx xmlns:g="http://www.topografix.com/GPX/1/0" xmlns:ext="urn:extension"><g:name>Old file</g:name><g:trk><g:trkseg><g:trkpt lat="1" lon="2"><ext:ele>999</ext:ele><g:ele>12</g:ele></g:trkpt><ext:trkpt lat="5" lon="6"/></g:trkseg></g:trk></g:gpx>';
  const result = xml.parseTrackXml(text, 'old.gpx');
  assert.equal(result.name, 'Old file');
  assert.equal(points(result).length, 1);
  assert.equal(points(result)[0].elevation, 12);
});

test('KML MultiGeometry preserves LineString boundaries and waypoint names after geometry', () => {
  const text = '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Journey</name><Placemark><MultiGeometry><LineString><coordinates>120,30,10 121,31,20 invalid 122,32</coordinates></LineString><LineString><coordinates><![CDATA[123,33,40 124,34,50]]></coordinates></LineString><Point><coordinates>125,35,0</coordinates></Point></MultiGeometry><name>Mixed geometry</name></Placemark></Document></kml>';
  const parser = xml.createTrackXmlParser('journey.kml');
  for (let i = 0; i < text.length; i += 7) parser.write(text.slice(i, i + 7));
  const result = parser.finish();
  assert.equal(result.name, 'Journey');
  assert.equal(result.tracks[0].name, 'Mixed geometry');
  assert.deepEqual(result.tracks[0].segments.map(segment => segment.map(point => point.lon)), [[120, 121], [122], [123, 124]]);
  assert.equal(result.skippedPointCount, 1);
  assert.deepEqual(result.waypoints, [{ lat: 35, lon: 125, elevation: 0, time: null, name: 'Mixed geometry' }]);
  assert.equal(points(result).every(point => point.time === null), true);
});

test('KML gx:Track pairs times by index and splits invalid coordinates without shifting times', () => {
  const text = '<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Placemark><name>Timed</name><gx:MultiTrack><gx:Track><when>1970-01-01T00:00:00Z</when><when>1970-01-01T00:00:01Z</when><when>1970-01-01T00:00:02Z</when><gx:coord>120 30 10</gx:coord><gx:coord/><gx:coord>122 32 12</gx:coord></gx:Track><gx:Track><gx:coord>123 33</gx:coord><when>1970-01-01T00:00:03Z</when></gx:Track></gx:MultiTrack></Placemark></kml>';
  const result = xml.parseTrackXml(text, 'timed.kml');
  assert.deepEqual(result.tracks[0].segments.map(segment => segment.map(point => point.time)), [[0], [2000], [3000]]);
  assert.equal(result.skippedPointCount, 1);
  assert.equal(gpx.summarizeTracks(result.tracks).distanceMeters, 0);
});

test('KML Point-only files remain previewable and foreign geometry namespaces are ignored', () => {
  const text = '<kml xmlns="http://earth.google.com/kml/2.1" xmlns:ext="urn:extension"><Placemark><name>Place</name><Point><coordinates>1,2</coordinates></Point><ext:LineString><ext:coordinates>10,20 11,21</ext:coordinates></ext:LineString></Placemark></kml>';
  const result = xml.parseTrackXml(text, 'places.kml');
  assert.equal(result.tracks.length, 0);
  assert.equal(result.waypoints[0].name, 'Place');
  assert.equal(result.waypoints[0].lon, 1);
});

test('TCX activities keep lap/track boundaries, missing-position gaps, times and altitude', () => {
  const text = '<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Running"><Id>Morning run</Id><Lap><Track><Trackpoint><Time>1970-01-01T00:00:00Z</Time><Position><LatitudeDegrees>0</LatitudeDegrees><LongitudeDegrees>1</LongitudeDegrees></Position><AltitudeMeters>5</AltitudeMeters></Trackpoint><Trackpoint><Time>1970-01-01T00:00:01Z</Time></Trackpoint><Trackpoint><Position><LatitudeDegrees>2</LatitudeDegrees><LongitudeDegrees>3</LongitudeDegrees></Position></Trackpoint></Track></Lap><Lap><Track><Trackpoint><Position><LatitudeDegrees>4</LatitudeDegrees><LongitudeDegrees>5</LongitudeDegrees></Position></Trackpoint></Track></Lap></Activity></Activities></TrainingCenterDatabase>';
  const result = xml.parseTrackXml(text, 'activity.tcx');
  assert.equal(result.tracks[0].name, 'Morning run');
  assert.deepEqual(result.tracks[0].segments.map(segment => segment.map(point => point.lat)), [[0], [2], [4]]);
  assert.equal(points(result)[0].time, 0);
  assert.equal(points(result)[0].elevation, 5);
  assert.equal(result.skippedPointCount, 1);
  assert.equal(gpx.summarizeTracks(result.tracks).distanceMeters, 0);
});

test('TCX Courses and multiple activities produce separate tracks', () => {
  const point = '<Track><Trackpoint><Position><LatitudeDegrees>30</LatitudeDegrees><LongitudeDegrees>120</LongitudeDegrees></Position></Trackpoint></Track>';
  const text = `<TrainingCenterDatabase><Courses><Course><Name>Course A</Name>${point}</Course><Course><Name>Course B</Name>${point}</Course></Courses><Activities><Activity Sport="Biking"><Lap>${point}</Lap></Activity></Activities></TrainingCenterDatabase>`;
  assert.deepEqual(xml.parseTrackXml(text, 'courses.tcx').tracks.map(track => track.name), ['Course A', 'Course B', 'Biking']);
});

test('missing or invalid timestamps stay unknown, including impossible dates', () => {
  const times = ['2026-02-30T00:00:00Z', '2026-01-01T00:00:00', '1', '2024-02-29T00:00:00+08:00', ''];
  const text = `<gpx><trk><trkseg>${times.map(time => `<trkpt lat="0" lon="0"><time>${time}</time></trkpt>`).join('')}</trkseg></trk></gpx>`;
  const parsed = points(xml.parseTrackXml(text, 'times.gpx'));
  assert.deepEqual(parsed.map(point => point.time), [null, null, null, Date.parse(times[3]), null]);
});

test('malformed XML, DTDs, unknown entities and unknown roots are rejected', () => {
  for (const text of ['<gpx><trk></gpx>', '<gpx/><gpx/>', '<gpx><name>&custom;</name></gpx>', '<!DOCTYPE gpx><gpx/>', '<gpx><x:trk/></gpx>', '']) {
    assert.throws(() => xml.parseTrackXml(text, 'bad.gpx'), error => error instanceof gpx.GpxError && error.code === 'invalid-xml', text);
  }
  assert.throws(() => xml.parseTrackXml('<other/>', 'wrong.gpx'), error => error.code === 'invalid-gpx');
  assert.throws(() => xml.parseTrackXml('<gpx/>', 'empty.gpx'), error => error.code === 'no-points');
  const parser = xml.createTrackXmlParser('dtd.gpx');
  parser.write('<!DOC');
  assert.throws(() => parser.write('TYPE gpx><gpx/>'), error => error.code === 'invalid-xml');
  assert.throws(() => parser.finish(), error => error.code === 'invalid-xml');
});

test('streaming GPX accepts more than the former 200,000-point limit', () => {
  const parser = xml.createTrackXmlParser('large.gpx');
  parser.write('<gpx><trk><trkseg>');
  const point = '<trkpt lat="0" lon="0"/>';
  for (let i = 0; i < 200; i++) parser.write(point.repeat(1000));
  parser.write(point);
  parser.write('</trkseg></trk></gpx>');
  assert.equal(parser.finish().tracks[0].segments[0].length, 200001);
});

test('streaming XML has no former 20 MB file cap', () => {
  const parser = xml.createTrackXmlParser('large.gpx');
  parser.write('<gpx><extensions><description>');
  const chunk = 'x'.repeat(1024 * 1024);
  for (let i = 0; i < 21; i++) parser.write(chunk);
  parser.write('</description></extensions><wpt lat="0" lon="0"/></gpx>');
  assert.equal(parser.finish().waypoints.length, 1);
});
