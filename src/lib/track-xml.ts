import { SaxesParser, type SaxesTagNS } from 'saxes';
import { GpxError, type GpxDocument, type GpxPoint, type GpxTrack } from './gpx';

type Format = 'gpx' | 'kml' | 'tcx';
type PointFields = { lat: number | null; lon: number | null; elevation: number | null; time: number | null; name?: string };
type Segment = { track: GpxTrack; points: GpxPoint[] };
type Placemark = { track: GpxTrack; name: string; waypointStart: number };
type GxTrack = { segment: Segment; times: (number | null)[]; points: (GpxPoint | null)[] };
type Frame = {
  local: string; uri: string; kind?: string; text: string; capture?: boolean;
  track?: GpxTrack; segment?: Segment; point?: PointFields; mark?: Placemark; gx?: GxTrack;
  coordinateKind?: 'line' | 'waypoint'; coordinateToken?: string;
};

const GPX_NAMESPACES = new Set(['', 'http://www.topografix.com/GPX/1/0', 'http://www.topografix.com/GPX/1/1']);
const KML_NAMESPACES = new Set(['', 'http://www.opengis.net/kml/2.2', 'http://earth.google.com/kml/2.0', 'http://earth.google.com/kml/2.1', 'http://earth.google.com/kml/2.2']);
const TCX_NAMESPACES = new Set(['', 'http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v1', 'http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2']);
const GX_NAMESPACE = 'http://www.google.com/kml/ext/2.2';

function numeric(value: string | undefined): number | null {
  if (value === undefined || !value.trim()) return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

function timestamp(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/i.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1] || hour > 23 || minute > 59 || second > 59) return null;
  if (match[7] && (Number(match[8]) > 14 || Number(match[9]) > 59 || (Number(match[8]) === 14 && Number(match[9]) !== 0))) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function pointFrom(fields: PointFields): GpxPoint | null {
  if (fields.lat === null || fields.lon === null || Math.abs(fields.lat) > 90 || Math.abs(fields.lon) > 180) return null;
  return { lat: fields.lat, lon: fields.lon, elevation: fields.elevation, time: fields.time, ...(fields.name ? { name: fields.name } : {}) };
}

function coordinate(value: string, gx = false): GpxPoint | null {
  const parts = value.trim().split(gx ? /\s+/ : /,/);
  return pointFrom({ lon: numeric(parts[0]), lat: numeric(parts[1]), elevation: numeric(parts[2]), time: null });
}

function attribute(tag: SaxesTagNS, name: string): string | undefined {
  const value = tag.attributes[name];
  return value?.uri === '' ? value.value : undefined;
}

/**
 * Namespace-aware XML ingestion without a DOM. Retains output point data and a
 * small element stack rather than an XML tree; callers can feed decoded chunks.
 */
export function createTrackXmlParser(filename: string, expectedFormat?: Format): { write(chunk: string): void; finish(): GpxDocument } {
  const parser = new SaxesParser({ xmlns: true });
  const document: GpxDocument = { name: filename.replace(/\.(gpx|kml|kmz|tcx)$/i, '') || 'Track', tracks: [], waypoints: [], skippedPointCount: 0 };
  const stack: Frame[] = [];
  let format: Format | undefined;
  let namespace = '';
  let id = 0;
  let documentName = '';
  let complete = false;
  let failure: GpxError | undefined;

  function newTrack(name = ''): GpxTrack {
    const track = { id: `track-${++id}`, name, segments: [] };
    document.tracks.push(track);
    return track;
  }
  function flush(segment: Segment | undefined) {
    if (segment?.points.length) { segment.track.segments.push(segment.points); segment.points = []; }
  }
  function addPoint(point: GpxPoint | null, segment?: Segment) {
    if (!point) { document.skippedPointCount++; flush(segment); }
    else if (segment) segment.points.push(point);
    else document.waypoints.push(point);
  }
  function coordinateToken(frame: Frame) {
    const token = frame.coordinateToken;
    if (!token) return;
    const point = coordinate(token);
    if (point && frame.coordinateKind === 'waypoint' && frame.mark?.name) point.name = frame.mark.name;
    addPoint(point, frame.coordinateKind === 'line' ? frame.segment : undefined);
    frame.coordinateToken = '';
  }

  parser.on('doctype', () => { throw new GpxError('invalid-xml'); });
  parser.on('error', () => { throw new GpxError('invalid-xml'); });
  parser.on('opentag', (tag) => {
    const parent = stack[stack.length - 1];
    if (!parent) {
      namespace = tag.uri;
      if (tag.local === 'gpx' && GPX_NAMESPACES.has(namespace)) format = 'gpx';
      else if (tag.local === 'kml' && KML_NAMESPACES.has(namespace)) format = 'kml';
      else if (tag.local === 'TrainingCenterDatabase' && TCX_NAMESPACES.has(namespace)) format = 'tcx';
      else throw new GpxError('invalid-gpx');
      if (expectedFormat && format !== expectedFormat) throw new GpxError('invalid-gpx');
    }
    const frame: Frame = { local: tag.local, uri: tag.uri, text: '', track: parent?.track, segment: parent?.segment, point: parent?.point, mark: parent?.mark, gx: parent?.gx };
    const native = tag.uri === namespace;
    if (format === 'gpx' && native) {
      if ((tag.local === 'trk' || tag.local === 'rte') && parent?.local === 'gpx') {
        frame.kind = 'gpx-track'; frame.track = newTrack();
        frame.segment = tag.local === 'rte' ? { track: frame.track, points: [] } : undefined;
      } else if (tag.local === 'trkseg' && parent?.kind === 'gpx-track' && parent.local === 'trk') {
        frame.kind = 'segment'; frame.segment = { track: frame.track!, points: [] };
      } else if ((tag.local === 'trkpt' && parent?.kind === 'segment') || (tag.local === 'rtept' && parent?.kind === 'gpx-track' && parent.local === 'rte') || (tag.local === 'wpt' && parent?.local === 'gpx')) {
        frame.kind = 'gpx-point';
        frame.point = { lat: numeric(attribute(tag, 'lat')), lon: numeric(attribute(tag, 'lon')), elevation: null, time: null };
        if (tag.local === 'wpt') frame.segment = undefined;
      }
      if (['name', 'ele', 'time'].includes(tag.local)) frame.capture = true;
    } else if (format === 'tcx' && native) {
      if ((tag.local === 'Activity' && parent?.local === 'Activities') || (tag.local === 'Course' && parent?.local === 'Courses')) {
        frame.kind = 'tcx-owner'; frame.track = newTrack(attribute(tag, 'Sport') ?? '');
      } else if (tag.local === 'Track' && frame.track) {
        frame.kind = 'segment'; frame.segment = { track: frame.track, points: [] };
      } else if (tag.local === 'Trackpoint' && parent?.kind === 'segment') {
        frame.kind = 'tcx-point'; frame.point = { lat: null, lon: null, elevation: null, time: null };
      }
      if (['Name', 'Id', 'LatitudeDegrees', 'LongitudeDegrees', 'AltitudeMeters', 'Time'].includes(tag.local)) frame.capture = true;
    } else if (format === 'kml') {
      if (native && tag.local === 'Placemark') {
        frame.kind = 'placemark'; frame.mark = { track: newTrack(), name: '', waypointStart: document.waypoints.length };
        frame.track = frame.mark.track;
      } else if (native && tag.local === 'LineString' && frame.mark) {
        frame.kind = 'segment'; frame.segment = { track: frame.mark.track, points: [] };
      } else if (native && tag.local === 'Point' && frame.mark) {
        frame.kind = 'kml-point'; frame.segment = undefined;
      } else if (tag.uri === GX_NAMESPACE && tag.local === 'Track' && frame.mark) {
        frame.kind = 'gx-track'; frame.gx = { segment: { track: frame.mark.track, points: [] }, times: [], points: [] };
      } else if (native && tag.local === 'coordinates' && (parent?.kind === 'segment' || parent?.kind === 'kml-point')) {
        frame.kind = 'coordinates'; frame.coordinateKind = parent.kind === 'segment' ? 'line' : 'waypoint'; frame.coordinateToken = '';
      }
      if ((native && (tag.local === 'name' || tag.local === 'when')) || (tag.uri === GX_NAMESPACE && tag.local === 'coord')) frame.capture = true;
    }
    stack.push(frame);
  });

  function text(value: string) {
    const frame = stack[stack.length - 1];
    if (!frame) return;
    if (frame.kind === 'coordinates') {
      for (let i = 0; i < value.length; i++) {
        const character = value[i];
        if (/\s/.test(character)) coordinateToken(frame);
        else frame.coordinateToken += character;
      }
    } else if (frame.capture) frame.text += value;
  }
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', () => {
    const frame = stack.pop()!;
    const parent = stack[stack.length - 1];
    const value = frame.text.trim();
    const native = frame.uri === namespace;
    if (format === 'gpx' && native) {
      if (parent?.kind === 'gpx-point' && frame.point) {
        if (frame.local === 'ele') frame.point.elevation = numeric(value);
        else if (frame.local === 'time') frame.point.time = timestamp(value);
        else if (frame.local === 'name') frame.point.name = value;
      } else if (frame.local === 'name') {
        if (parent?.kind === 'gpx-track') parent.track!.name = value;
        else if (parent?.local === 'metadata' || parent?.local === 'gpx') documentName = value || documentName;
      }
      if (frame.kind === 'gpx-point') addPoint(pointFrom(frame.point!), frame.segment);
      else if (frame.kind === 'segment' || frame.kind === 'gpx-track') flush(frame.segment);
    } else if (format === 'tcx' && native) {
      if (frame.point && parent?.kind === 'tcx-point') {
        if (frame.local === 'Time') frame.point.time = timestamp(value);
        else if (frame.local === 'AltitudeMeters') frame.point.elevation = numeric(value);
      } else if (frame.point && parent?.local === 'Position' && parent.uri === namespace) {
        if (frame.local === 'LatitudeDegrees') frame.point.lat = numeric(value);
        else if (frame.local === 'LongitudeDegrees') frame.point.lon = numeric(value);
      } else if ((frame.local === 'Name' || frame.local === 'Id') && parent?.kind === 'tcx-owner') parent.track!.name = value || parent.track!.name;
      if (frame.kind === 'tcx-point') addPoint(pointFrom(frame.point!), frame.segment);
      else if (frame.kind === 'segment') flush(frame.segment);
    } else if (format === 'kml') {
      if (native && frame.local === 'name') {
        if (parent?.kind === 'placemark') parent.mark!.name = value;
        else if (parent?.local === 'Document' || parent?.local === 'kml') documentName = value || documentName;
      } else if (native && frame.local === 'when' && parent?.kind === 'gx-track') parent.gx!.times.push(timestamp(value));
      else if (frame.uri === GX_NAMESPACE && frame.local === 'coord' && parent?.kind === 'gx-track') parent.gx!.points.push(coordinate(value, true));
      if (frame.kind === 'coordinates') coordinateToken(frame);
      else if (frame.kind === 'segment') flush(frame.segment);
      else if (frame.kind === 'gx-track') {
        frame.gx!.points.forEach((point, index) => {
          if (point) point.time = frame.gx!.times[index] ?? null;
          addPoint(point, frame.gx!.segment);
        });
        flush(frame.gx!.segment);
      } else if (frame.kind === 'placemark') {
        frame.mark!.track.name = frame.mark!.name;
        for (let i = frame.mark!.waypointStart; i < document.waypoints.length; i++) if (frame.mark!.name) document.waypoints[i].name = frame.mark!.name;
      }
    }
  });

  function run(operation: () => void) {
    if (failure) throw failure;
    try { operation(); }
    catch (error) { failure = error instanceof GpxError ? error : new GpxError('invalid-xml'); throw failure; }
  }
  return {
    write(chunk) {
      if (complete) throw new GpxError('invalid-xml');
      run(() => { parser.write(chunk); });
    },
    finish() {
      if (!complete) {
        run(() => { parser.close(); });
        document.tracks = document.tracks.filter(track => track.segments.length > 0);
        if (!document.tracks.length && !document.waypoints.length) { failure = new GpxError('no-points'); throw failure; }
        if (documentName) document.name = documentName;
        complete = true;
      }
      return document;
    },
  };
}

export function parseTrackXml(text: string, filename: string, expectedFormat?: Format): GpxDocument {
  const parser = createTrackXmlParser(filename, expectedFormat);
  parser.write(text);
  return parser.finish();
}
