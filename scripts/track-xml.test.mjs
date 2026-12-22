import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let server;
let xml;
let gpx;
before(async () => {
  server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' });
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

test('GPX and KML reject conflicting route coordinate attributes without treating extensions as declarations', () => {
  for (const text of [
    '<gpx crs="EPSG:3857"><wpt lat="30" lon="120"/></gpx>',
    '<gpx datum="WGS84"><trk><trkseg coordType="GCJ-02"><trkpt lat="30" lon="120"/></trkseg></trk></gpx>',
    '<kml><Document coordinateSystem="BD09"><Placemark><Point><coordinates>120,30</coordinates></Point></Placemark></Document></kml>',
    '<kml><Placemark><LineString><coordinates datum="WGS84" srid="3857">120,30 121,31</coordinates></LineString></Placemark></kml>',
  ]) assert.throws(() => xml.parseTrackXml(text, 'test.xml'), error => error.code === 'unsupported-coordinates');
  const text = '<gpx xmlns:custom="urn:custom" crs="EPSG:4326"><extensions><custom:data datum="irrelevant"/></extensions><wpt lat="30" lon="120" custom:crs="label"/></gpx>';
  assert.equal(xml.parseTrackXml(text, 'test.gpx').waypoints[0].lat, 30);
});

const extended = (name, value) => '<ExtendedData><Data name="' + name + '"><value>' + value + '</value></Data></ExtendedData>';
const timetrailsTimes = times => extended('timeTrailsTimestampsMs', times);
const point = '<Point><coordinates>121.4739,31.2304,8</coordinates></Point>';
const line = '<LineString><coordinates>121.4737,31.2304 121.4738,31.2304 </coordinates></LineString>';

test('TimeTrails KML retains millisecond track points, singleton segments and independent stays in preview', async () => {
  const content = '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>' +
    '<Placemark><name>Stay</name><TimeSpan><begin>2024-01-01T00:00:00Z</begin></TimeSpan><styleUrl>#stay</styleUrl>' + point + '</Placemark>' +
    '<Placemark><name>A</name><TimeStamp><when>2024-01-01T00:00:00.456Z</when></TimeStamp><styleUrl>#track</styleUrl>' + timetrailsTimes('1704067200456 1704067201456') + line + '</Placemark>' +
    '<Placemark><name>B</name>' + timetrailsTimes('1704067202456') + point + '</Placemark>' +
    '<Placemark><name>C</name>' + timetrailsTimes('<![CDATA[1704067203456\n1704067204456]]>') + line + '</Placemark></Document></kml>';
  const parser = xml.createTrackXmlParser('export.kml');
  for (let i = 0; i < content.length; i += 3) parser.write(content.slice(i, i + 3));
  const doc = parser.finish();
  assert.deepEqual(doc.tracks.map(t => [t.name, t.segments[0].length]), [['A', 2], ['B', 1], ['C', 2]]);
  assert.deepEqual(doc.waypoints.map(p => p.name), ['Stay']);
  assert.deepEqual(points(doc).map(p => p.time), [0, 1, 2, 3, 4].map(i => 1704067200456 + i * 1000));
  const preview = await server.ssrLoadModule('/src/lib/track-preview.ts');
  const state = await preview.createTrackPreviewState(doc);
  assert.deepEqual(state.metadata.timeBounds, { start: 1704067200456, end: 1704067204456 });
  const select = (startTime, endTime, id) => state.select({ trackId: null, startTime, endTime }, id);
  assert.equal((await select(1704067200000, 1704067800000, 1)).stats.pointCount, 5);
  assert.equal((await select(1704067202456, 1704067202456, 2)).stats.pointCount, 1);
});

test('TimeTrails KML indexes skipped coordinates and rejects mismatched or malformed timestamp lists', () => {
  const wrap = body => '<kml><Placemark>' + body + '</Placemark></kml>';
  const gaps = line.replace(' 121.4738', ' 121,92 121.4738');
  const doc = xml.parseTrackXml(wrap(timetrailsTimes('0 123 456') + gaps), 'gaps.kml');
  assert.equal(doc.skippedPointCount, 1);
  assert.deepEqual(doc.tracks[0].segments.map(s => s.map(p => p.time)), [[0], [456]]);
  const reversed = xml.parseTrackXml(wrap(line + timetrailsTimes('1 2')), 'reversed.kml');
  assert.deepEqual(points(reversed).map(p => p.time), [1, 2]);
  for (const body of [
    timetrailsTimes('1') + line, timetrailsTimes('1 2 3') + line, timetrailsTimes('1 2') + point,
    timetrailsTimes('1 2') + timetrailsTimes('3 4') + line, timetrailsTimes('') + line,
    timetrailsTimes('1 2') + '<ExtendedData><Data name="timeTrailsTimestampsMs"/></ExtendedData>' + line,
    timetrailsTimes('1e3 234') + line, timetrailsTimes('1 8640000000000001') + line,
    timetrailsTimes('1 2 3') + '<MultiGeometry>' + point + line + '</MultiGeometry>',
  ]) assert.throws(() => xml.parseTrackXml(wrap(body), 'bad.kml'), error => error.code === 'invalid-xml');
});

test('KML coordinate declarations in ExtendedData and SchemaData cannot override native coordinates', () => {
  const wrap = body => '<kml xmlns:other="urn:other"><Document>' + body + '</Document></kml>';
  const mark = '<Placemark>' + point + '</Placemark>';
  for (const body of [
    extended('coordinateSystem', 'GCJ-02') + mark,
    '<Folder>' + extended('datum', 'BD09') + mark + '</Folder>',
    '<Placemark>' + line + extended('coordType', 'GCJ02') + '</Placemark>',
    '<Placemark>' + extended('crs', 'EPSG:4326') + extended('crs', 'EPSG:3857') + point + '</Placemark>',
    '<ExtendedData><SchemaData><SimpleData name="isMarsLocation">1</SimpleData></SchemaData></ExtendedData>' + mark,
  ]) assert.throws(() => xml.parseTrackXml(wrap(body), 'wrong.kml'), error => error.code === 'unsupported-coordinates');
  const harmless = '<other:ExtendedData><Data name="datum"><value>irrelevant</value></Data></other:ExtendedData>';
  const doc = xml.parseTrackXml(wrap(harmless + extended('coordType', 'WGS84') + extended('Datum', '2024-01-01') + extended('label', 'GCJ02') + mark), 'valid.kml');
  assert.equal(doc.waypoints.length, 1);
});

test('GPX and KML check declaration attributes, named data and every value independently', () => {
  for (const wrap of [
    fields => '<gpx xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="30" lon="120"/><extensions>' + fields + '</extensions></gpx>',
    fields => '<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark>' + point + '<ExtendedData>' + fields + '</ExtendedData></Placemark></kml>',
  ]) {
    for (const field of [
      '<datum value="GCJ-02"/>',
      '<data name="coordinateSystem"><value>GCJ02</value></data>',
      '<Data NAME="datum"><value>43</value><value>26</value></Data>',
      '<Data name="datum"><value value="BD09">WGS84</value></Data>',
      '<Data name="datum"><value>WGS84</value><value>BD09</value></Data>',
      '<Data name="datum" VALUE="GCJ-02"><value>EPSG:4326</value></Data>',
      '<coordType code="3857">4326</coordType>',
      '<SimpleData NAME="coordinate.system"><![CDATA[GCJ-02]]></SimpleData>',
      '<crs>EPSG:3857</crs>',
      '<Data name="datum">43<value>4326</value>26</Data>',
    ]) {
      const text = wrap(field);
      const parser = xml.createTrackXmlParser('split.xml');
      assert.throws(() => {
        for (let i = 0; i < text.length; i += 2) parser.write(text.slice(i, i + 2));
        parser.finish();
      }, error => error.code === 'unsupported-coordinates', field);
    }
    const valid = '<datum value="WGS-84"/><data NAME="crs"><displayName>Projection</displayName><value code="4326">EPSG:4326</value><value>WGS84</value></data>';
    assert.equal(xml.parseTrackXml(wrap(valid), 'valid.xml').waypoints.length, 1);
  }
});

test('extension lookalikes cannot append GPX points or override track time and elevation', () => {
  const text = '<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1" xmlns:x="urn:external">' +
    '<g:trk><g:trkseg><g:trkpt lat="31" lon="121"><g:time>2024-01-01T00:00:00.123Z</g:time><g:ele>8</g:ele>' +
    '<x:time>2026-01-01T00:00:00Z</x:time><g:extensions><g:time>2026-01-01T00:00:00Z</g:time><g:ele>999</g:ele></g:extensions></g:trkpt></g:trkseg></g:trk>' +
    '<g:extensions><x:data datum="irrelevant"/><x:gpx><g:wpt lat="1" lon="2"/></x:gpx><g:gpx><g:wpt lat="3" lon="4"/></g:gpx></g:extensions></g:gpx>';
  const doc = xml.parseTrackXml(text, 'native.gpx');
  assert.deepEqual(points(doc), [{ lat: 31, lon: 121, elevation: 8, time: 1704067200123 }]);
  assert.equal(doc.waypoints.length, 0);
  assert.throws(() => xml.parseTrackXml(text.replace('<x:data datum="irrelevant"/>', '<datum value="GCJ-02"/>'), 'invalid.gpx'),
    error => error.code === 'unsupported-coordinates');
});

test('KML foreign metadata, lookalike points and times stay separate from native geometry', () => {
  const text = '<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:x="urn:external" xmlns:gx="http://www.google.com/kml/ext/2.2">' +
    '<Placemark><ExtendedData><x:Data name="timeTrailsTimestampsMs"><value>999</value></x:Data>' +
    '<Data name="timeTrailsTimestampsMs"><x:value>111</x:value><value>123 456</value></Data>' + point + '</ExtendedData>' +
    '<x:metadata>' + point + '</x:metadata>' + line + '</Placemark>' +
    '<Placemark><gx:Track><x:when>2026-01-01T00:00:00Z</x:when><when>2024-01-01T00:00:00Z</when>' +
    '<x:coord>1 2</x:coord><gx:coord>121 31</gx:coord></gx:Track></Placemark></kml>';
  const doc = xml.parseTrackXml(text, 'native.kml');
  assert.deepEqual(points(doc).map(p => [p.lon, p.time]), [[121.4737, 123], [121.4738, 456], [121, 1704067200000]]);
  assert.equal(doc.waypoints.length, 0);
});

test('explicit namespaced coordinate declarations are checked without importing extension geometry', () => {
  const gpx = fields => '<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:x="urn:custom"><wpt lat="31" lon="121"/><extensions>' + fields + '</extensions></gpx>';
  const kml = fields => '<kml xmlns:x="urn:custom"><Placemark><ExtendedData>' + fields + '</ExtendedData>' + point + '</Placemark></kml>';
  const tcx = fields => '<TrainingCenterDatabase xmlns:x="urn:custom"><Courses><Course><Track><Trackpoint><Position><LatitudeDegrees>31</LatitudeDegrees><LongitudeDegrees>121</LongitudeDegrees></Position><Extensions>' + fields + '</Extensions></Trackpoint></Track></Course></Courses></TrainingCenterDatabase>';
  for (const wrap of [gpx, kml, tcx]) {
    for (const field of ['<x:coordinateSystem>GCJ-02</x:coordinateSystem>', '<x:coordType code="BD09"/>',
      '<x:crs><x:value>EPSG:3857</x:value></x:crs>', '<datum><x:value>GCJ02</x:value></datum>']) {
      assert.throws(() => xml.parseTrackXml(wrap(field), 'mixed.xml'), error => error.code === 'unsupported-coordinates', field);
    }
    const doc = xml.parseTrackXml(wrap('<x:crs><x:value>EPSG:4326</x:value></x:crs><x:metadata><wpt lat="2" lon="1"/></x:metadata>'), 'global.xml');
    assert.equal(doc.waypoints.length + points(doc).length, 1);
  }
});
