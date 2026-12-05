import Papa from 'papaparse';
import type { Database, SqlJsStatic } from 'sql.js';
import type { GpxDocument, GpxPoint, GpxTrack } from './gpx';

export type TrackImportErrorCode = 'invalid-json' | 'invalid-csv' | 'invalid-database' | 'unsupported-schema' | 'unsupported-coordinates' | 'no-points';
export class TrackImportError extends Error {
  constructor(public readonly code: TrackImportErrorCode) {
    super(code);
    this.name = 'TrackImportError';
  }
}

type Row = Record<string, unknown>;
type Field = { key: string; scale: number };
type Schema = {
  lat: Field;
  lon: Field;
  explicitWgs: boolean;
  time: string[];
  elevation?: Field;
  name?: string;
  track?: string;
  trackName?: string;
  segment?: string;
  sequence?: string;
  hidden?: string;
  mars?: string;
  datum?: string;
  kind?: string;
  timeUnit?: 'ms' | 's';
};
type Context = { track?: string; name?: string; segment?: string; waypoint?: boolean };
const normalize = (key: string) => key.toLowerCase().replace(/[^a-z0-9]/g, '');
const fileTitle = (filename: string) => filename.replace(/\.[^.]+$/, '') || 'Track';
const scalar = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const truthy = (value: unknown) => value === true || value === 1 || (typeof value === 'string' && /^(?:true|1|yes)$/i.test(value.trim()));

function number(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function timestamp(value: unknown, key = '', unit?: 'ms' | 's'): number | null {
  const numeric = number(value);
  if (numeric !== null) {
    const field = normalize(key);
    const multiplier = /(?:ms|milliseconds)$/.test(field) || unit === 'ms' ? 1
      : /(?:seconds|secs)$/.test(field) || unit === 's' ? 1000
        : Math.abs(numeric) < 100_000_000_000 ? 1000 : 1;
    const result = numeric * multiplier;
    return Number.isFinite(result) && Math.abs(result) <= 8_640_000_000_000_000 ? result : null;
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|([+-])(\d{2}):?(\d{2}))?)?$/i.exec(text);
  if (!match) return null;
  const [year, month, day] = match.slice(1, 4).map(Number);
  const hour = Number(match[4] ?? 0), minute = Number(match[5] ?? 0), second = Number(match[6] ?? 0);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  // Date.parse normalizes impossible dates and 24:00 into a different day.
  // Validate the authored calendar/time fields before allowing that conversion.
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1] || hour > 23 || minute > 59 || second > 59) return null;
  if (match[7] && (Number(match[8]) > 14 || Number(match[9]) > 59 || (Number(match[8]) === 14 && Number(match[9]) !== 0))) return null;
  const result = Date.parse(text.replace(' ', 'T'));
  return Number.isFinite(result) ? result : null;
}

function fieldMap(keys: string[]) {
  const fields = new Map<string, string>();
  for (const key of keys) if (!fields.has(normalize(key))) fields.set(normalize(key), key);
  return fields;
}
const LAT_FIELDS: [string, number][] = [
  ['wgs84latitude', 1], ['wgs84lat', 1], ['latitudewgs84', 1], ['latwgs84', 1],
  ['late6', 1e6], ['latitudee6', 1e6], ['late7', 1e7], ['latitudee7', 1e7],
  ['latitude', 1], ['lat', 1], ['gpslatitude', 1],
];
const LON_FIELDS: [string, number][] = [
  ['wgs84longitude', 1], ['wgs84lon', 1], ['longitudewgs84', 1], ['lonwgs84', 1],
  ['lone6', 1e6], ['lnge6', 1e6], ['longitudee6', 1e6], ['lone7', 1e7], ['lnge7', 1e7], ['longitudee7', 1e7],
  ['longitude', 1], ['lon', 1], ['lng', 1], ['long', 1], ['gpslongitude', 1],
];
const TIME_FIELDS = ['timems', 'timestampms', 'tsms', 'timestampmilliseconds', 'ts', 'timestamp', 'time', 'timestring', 'datetime', 'date', 'recordedat', 'createdat', 'unixseconds'];
function pick(fields: Map<string, string>, aliases: string[]) {
  for (const alias of aliases) { const key = fields.get(alias); if (key !== undefined) return key; }
  return undefined;
}
function measuredField(fields: Map<string, string>, aliases: [string, number][]): Field | undefined {
  for (const [alias, scale] of aliases) { const key = fields.get(alias); if (key !== undefined) return { key, scale }; }
  return undefined;
}
function schemaFor(keys: string[], table?: string): Schema | null {
  const fields = fieldMap(keys);
  const lat = measuredField(fields, LAT_FIELDS), lon = measuredField(fields, LON_FIELDS);
  if (!lat || !lon) return null;
  const tableName = normalize(table ?? '');
  const currentTimeTrails = (tableName === 'location' || tableName === '' ) && normalize(lat.key) === 'late6' && normalize(lon.key) === 'lone6' && fields.has('ts');
  return {
    lat, lon, explicitWgs: normalize(lat.key).includes('wgs84') && normalize(lon.key).includes('wgs84'),
    time: TIME_FIELDS.map(key => fields.get(key)).filter((key): key is string => key !== undefined),
    elevation: measuredField(fields, [['altcm', 100], ['elevationcm', 100], ['altitudecm', 100], ['elevation', 1], ['altitude', 1], ['ele', 1], ['height', 1], ['alt', 1]]),
    name: pick(fields, ['name', 'label', 'title']),
    track: pick(fields, ['trackid', 'routeid', 'tripid', 'journeyid', 'activityid', 'sessionid']),
    trackName: pick(fields, ['trackname', 'routename', 'tripname']),
    segment: pick(fields, ['recordingsegmentid', 'segmentid', 'segment', 'sectionid', 'legid']),
    sequence: pick(fields, ['sequence', 'seq', 'pointindex', 'orderindex', 'sortorder', 'pointorder', 'idx']),
    hidden: pick(fields, ['hidden', 'isdeleted', 'deleted']),
    mars: pick(fields, ['ismarslocation', 'isgcj02', 'gcj', '__gcj']),
    datum: pick(fields, ['coordinatesystem', 'coordtype', 'datum', 'crs']),
    kind: pick(fields, ['pointtype', 'type', 'kind']),
    ...(currentTimeTrails ? { timeUnit: 'ms' as const } : tableName === 'tclocation' ? { timeUnit: 's' as const } : {}),
  };
}
function hasUnsupportedCoordinateFields(keys: string[]) {
  return keys.some(key => /(?:gcj02|bd09)/i.test(normalize(key)));
}
function unsupportedDatum(value: unknown) {
  const text = typeof value === 'string' ? value.toLowerCase() : '';
  return /gcj|bd[-_ ]?09|3857|900913/.test(text);
}
function readPoint(row: Row, schema: Schema): GpxPoint | null {
  if (!schema.explicitWgs && ((schema.mars && truthy(row[schema.mars])) || (schema.datum && unsupportedDatum(row[schema.datum])))) throw new TrackImportError('unsupported-coordinates');
  const latitude = number(row[schema.lat.key]), longitude = number(row[schema.lon.key]);
  if (latitude === null || longitude === null) return null;
  const lat = latitude / schema.lat.scale, lon = longitude / schema.lon.scale;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  let time: number | null = null;
  for (const key of schema.time) {
    time = timestamp(row[key], key, normalize(key) === 'ts' ? schema.timeUnit : undefined);
    if (time !== null) break;
  }
  const elevation = schema.elevation ? number(row[schema.elevation.key]) : null;
  const name = schema.name ? scalar(row[schema.name]) : '';
  return { lat, lon, time, elevation: elevation === null ? null : elevation / schema.elevation!.scale, ...(name ? { name } : {}) };
}

/** Rows remain in their original order. Removed rows and changes of segment ID break lines. */
class DocumentBuilder {
  private states = new Map<string, { track: GpxTrack; segment: GpxPoint[]; segmentKey: string }>();
  private waypoints: GpxPoint[] = [];
  private skippedPointCount = 0;
  private recognized = false;
  constructor(private name: string) {}
  gap(context: Context = {}, count = true) {
    if (count) this.skippedPointCount++;
    const state = this.states.get(context.track ?? 'default');
    if (state) state.segment = [];
  }
  append(row: Row, schema: Schema | null, context: Context = {}) {
    if (!schema) {
      if (hasUnsupportedCoordinateFields(Object.keys(row))) throw new TrackImportError('unsupported-coordinates');
      const trackKey = pick(fieldMap(Object.keys(row)), ['trackid', 'routeid', 'tripid', 'journeyid', 'activityid', 'sessionid']);
      this.gap({ ...context, track: context.track ?? (trackKey ? scalar(row[trackKey]) || 'default' : undefined) }); return;
    }
    this.recognized = true;
    const trackKey = context.track ?? ((schema.track ? scalar(row[schema.track]) : '') || 'default');
    const current = { ...context, track: trackKey };
    if (schema.hidden && truthy(row[schema.hidden])) { this.gap(current, false); return; }
    const point = readPoint(row, schema);
    if (!point) { this.gap(current); return; }
    const kind = schema.kind ? scalar(row[schema.kind]).toLowerCase() : '';
    if (context.waypoint || /^(?:waypoint|wpt|mark|marker)$/.test(kind)) { this.waypoints.push(point); return; }
    const segmentKey = context.segment ?? (schema.segment ? scalar(row[schema.segment]) : '');
    let state = this.states.get(trackKey);
    if (!state) {
      state = { track: { id: `tabular-${this.states.size + 1}`, name: context.name ?? ((schema.trackName ? scalar(row[schema.trackName]) : '') || (trackKey === 'default' ? this.name : trackKey)), segments: [] }, segment: [], segmentKey };
      this.states.set(trackKey, state);
    }
    if (state.segmentKey !== segmentKey) { state.segment = []; state.segmentKey = segmentKey; }
    if (!state.segment.length) state.track.segments.push(state.segment);
    state.segment.push(point);
  }
  finish(): GpxDocument {
    const tracks = [...this.states.values()].map(state => state.track).filter(track => track.segments.length > 0);
    if (!tracks.length && !this.waypoints.length) throw new TrackImportError(this.recognized ? 'no-points' : 'unsupported-schema');
    return { name: this.name, tracks, waypoints: this.waypoints, skippedPointCount: this.skippedPointCount };
  }
}
const isRow = (value: unknown): value is Row => value !== null && typeof value === 'object' && !Array.isArray(value);

/** JSON arrays and the common points/locations/records/data/track(s) wrappers. */
export function parseTrackJson(text: string, filename: string): GpxDocument {
  let source: unknown;
  try { source = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new TrackImportError('invalid-json'); }
  const title = isRow(source) ? scalar(source.name) || fileTitle(filename) : fileTitle(filename);
  const builder = new DocumentBuilder(title);
  let group = 0;
  const schemas = new Map<string, Schema | null>();
  function append(row: Row, context: Context) {
    // A few exports nest the coordinate pair while leaving time on the outer record.
    for (const key of ['coordinate', 'coords', 'location']) if (isRow(row[key])) { row = { ...row, ...row[key] }; break; }
    const keys = Object.keys(row), signature = keys.join('\0');
    if (!schemas.has(signature)) schemas.set(signature, schemaFor(keys));
    builder.append(row, schemas.get(signature)!, context);
  }
  function visit(value: unknown, context: Context = {}) {
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (isRow(entry) || Array.isArray(entry)) visit(entry, context);
        else builder.gap(context);
      }
      return;
    }
    if (!isRow(value)) throw new TrackImportError('unsupported-schema');
    if (typeof value.type === 'string' && ['FeatureCollection', 'Feature', 'GeometryCollection', 'LineString', 'MultiLineString', 'Point', 'MultiPoint'].includes(value.type)) {
      visitGeoJson(value, builder, () => `geojson-${++group}`); return;
    }
    if (schemaFor(Object.keys(value)) || hasUnsupportedCoordinateFields(Object.keys(value))) { append(value, context); return; }
    if (Array.isArray(value.tracks)) {
      for (const track of value.tracks) {
        const name = isRow(track) ? scalar(track.name) : '';
        visit(track, { track: `json-track-${++group}`, ...(name ? { name } : {}) });
      }
      return;
    }
    if (Array.isArray(value.segments)) {
      const track = context.track ?? `json-track-${++group}`;
      const name = scalar(value.name) || context.name;
      for (let index = 0; index < value.segments.length; index++) visit(value.segments[index], { ...context, track, name, segment: String(index) });
      return;
    }
    for (const key of ['locations', 'points', 'records', 'data', 'track']) {
      if (Array.isArray(value[key]) || isRow(value[key])) { visit(value[key], { ...context, name: context.name ?? (scalar(value.name) || undefined) }); return; }
    }
    // Preserve invalid records as gaps inside a known stream instead of connecting around them.
    append(value, context);
  }
  visit(source);
  return builder.finish();
}

function validateGeoJsonCrs(source: Row) {
  if (source.crs === undefined || source.crs === null) return;
  const crs = (isRow(source.crs) && isRow(source.crs.properties) ? scalar(source.crs.properties.name) : scalar(source.crs)).trim();
  const wgs84 = /^(?:4326|wgs[ -]?84)$/i.test(crs)
    || /(?:^|:)epsg(?::[0-9.]*)?:4326$/i.test(crs)
    || /(?:^|\/)epsg\/(?:[^/]+\/)?4326$/i.test(crs)
    || /(?:^|:)crs:?84$/i.test(crs);
  if (!wgs84) throw new TrackImportError('unsupported-coordinates');
}

function visitGeoJson(source: Row, builder: DocumentBuilder, nextId: () => string) {
  validateGeoJsonCrs(source);
  if (source.type === 'FeatureCollection') {
    if (!Array.isArray(source.features)) throw new TrackImportError('invalid-json');
    for (const feature of source.features) if (isRow(feature)) visitGeoJson(feature, builder, nextId);
    return;
  }
  if (source.type === 'Feature') {
    if (source.geometry === null) return;
    if (!isRow(source.geometry)) throw new TrackImportError('invalid-json');
    const properties = isRow(source.properties) ? source.properties : {};
    visitGeometry(source.geometry, properties, builder, nextId());
    return;
  }
  visitGeometry(source, {}, builder, nextId());
}
function visitGeometry(geometry: Row, properties: Row, builder: DocumentBuilder, id: string) {
  validateGeoJsonCrs(geometry);
  const name = scalar(properties.name) || scalar(properties.title);
  if (geometry.type === 'GeometryCollection') {
    if (!Array.isArray(geometry.geometries)) throw new TrackImportError('invalid-json');
    geometry.geometries.forEach((item, index) => { if (isRow(item)) visitGeometry(item, properties, builder, `${id}-${index}`); });
    return;
  }
  const coordinates = geometry.coordinates;
  if (!Array.isArray(coordinates)) throw new TrackImportError('invalid-json');
  const timeKeys = ['coordTimes', 'times', 'timestamps'];
  const times = timeKeys.map(key => properties[key]).find(Array.isArray) as unknown[] | undefined;
  function appendCoordinate(coordinate: unknown, context: Context, time?: unknown) {
    const position = Array.isArray(coordinate) ? coordinate : [];
    const row = { ...properties, longitude: position[0], latitude: position[1], elevation: position[2], ...(time !== undefined ? { time } : {}) };
    // GeoJSON coordinates always take precedence over any similarly named feature properties.
    builder.append(row, { ...schemaFor(['longitude', 'latitude', 'elevation', ...Object.keys(properties)])!, lat: { key: 'latitude', scale: 1 }, lon: { key: 'longitude', scale: 1 }, elevation: { key: 'elevation', scale: 1 }, time: time !== undefined ? ['time'] : schemaFor(Object.keys(row))!.time }, context);
  }
  if (geometry.type === 'Point') { appendCoordinate(coordinates, { waypoint: true, name }); return; }
  if (geometry.type === 'MultiPoint') { coordinates.forEach((coordinate, index) => appendCoordinate(coordinate, { waypoint: true, name }, times?.[index])); return; }
  if (geometry.type === 'LineString') { coordinates.forEach((coordinate, index) => appendCoordinate(coordinate, { track: id, name, segment: '0' }, times?.[index])); return; }
  if (geometry.type === 'MultiLineString') {
    coordinates.forEach((line, index) => {
      if (!Array.isArray(line)) { builder.gap({ track: id }); return; }
      const lineTimes = Array.isArray(times?.[index]) ? times[index] as unknown[] : undefined;
      line.forEach((coordinate, pointIndex) => appendCoordinate(coordinate, { track: id, name, segment: String(index) }, lineTimes?.[pointIndex]));
    });
    return;
  }
  throw new TrackImportError('unsupported-schema');
}

/** PapaParse handles escaped quotes, embedded newlines, CRLF, BOM and common delimiters. */
export function parseTrackCsv(text: string, filename: string): GpxDocument {
  const builder = new DocumentBuilder(fileTitle(filename));
  let headers: string[] | null = null;
  let schema: Schema | null = null;
  let invalid = false;
  Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), {
    skipEmptyLines: 'greedy',
    step(result) {
      if (result.errors.some(error => error.type === 'Quotes')) { invalid = true; return; }
      if (!headers) {
        headers = result.data.map(header => header.trim());
        if (new Set(headers.map(normalize)).size !== headers.length) { invalid = true; return; }
        schema = schemaFor(headers);
        if (!schema && hasUnsupportedCoordinateFields(headers)) throw new TrackImportError('unsupported-coordinates');
        return;
      }
      const row: Row = {};
      headers.forEach((key, index) => { Object.defineProperty(row, key, { value: result.data[index], enumerable: true }); });
      if (result.data.length !== headers.length) builder.gap({ track: schema?.track ? scalar(row[schema.track]) || 'default' : undefined });
      else builder.append(row, schema);
    },
  });
  if (invalid) throw new TrackImportError('invalid-csv');
  return builder.finish();
}

let sqlRuntime: Promise<SqlJsStatic> | undefined;
const quoteIdentifier = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;
function sqliteRows(database: Database, query: string, parameters: (string | number)[], callback: (row: Row) => void) {
  const statement = database.prepare(query);
  try {
    statement.bind(parameters);
    while (statement.step()) callback(statement.getAsObject());
  } finally { statement.free(); }
}

/**
 * Select the strongest nonempty coordinate table deterministically:
 * known location/track names > timestamp column > segment/track identifiers.
 * Ties use the exact table name. Only SELECT statements inspect the uploaded copy.
 * Explicit sequence wins; TimeTrails location uses (ts,id); other tables preserve
 * rowid order (or their declared primary key for WITHOUT ROWID tables).
 */
export async function parseTrackDatabase(buffer: ArrayBuffer, filename: string, wasmUrl: string): Promise<GpxDocument> {
  let database: Database | undefined;
  try {
    if (!sqlRuntime) sqlRuntime = import('sql.js').then(module => module.default({ locateFile: () => wasmUrl })).catch(error => { sqlRuntime = undefined; throw error; });
    const SQL = await sqlRuntime;
    database = new SQL.Database(new Uint8Array(buffer));
    const candidates: { table: string; schema: Schema; columns: string[]; primary: string[]; withoutRowid: boolean; score: number }[] = [];
    let unsupportedCoordinates = false;
    let recognizedCoordinateSchema = false;
    sqliteRows(database, "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name", [], tableRow => {
      // Native backups can contain RTREE indexes even when this WASM SQLite
      // build omits their module. Inspecting their pragma_table_info loads that
      // module and fails; indexes are not source coordinate records. Leave all
      // ordinary-table errors visible rather than masking corrupt track data.
      if (/^\s*CREATE\s+VIRTUAL\s+TABLE\b/i.test(scalar(tableRow.sql))) return;
      const table = scalar(tableRow.name), columns: string[] = [], primary: { name: string; order: number }[] = [];
      sqliteRows(database!, 'SELECT name, pk FROM pragma_table_info(?)', [table], column => {
        columns.push(scalar(column.name));
        if (typeof column.pk === 'number' && column.pk > 0) primary.push({ name: scalar(column.name), order: column.pk });
      });
      const schema = schemaFor(columns, table);
      if (!schema) { unsupportedCoordinates ||= hasUnsupportedCoordinateFields(columns); return; }
      recognizedCoordinateSchema = true;
      let nonempty = false;
      sqliteRows(database!, `SELECT 1 AS present FROM ${quoteIdentifier(table)} LIMIT 1`, [], () => { nonempty = true; });
      if (!nonempty) return;
      const tableName = normalize(table);
      const knownNames: Record<string, number> = { location: 100, tclocation: 95, locations: 90, trackpoints: 85, points: 80, tracking: 70, track: 60, usermark: 10, frequentindextable: 5, frequentplaces: 0 };
      const score = (knownNames[tableName] ?? 20) + (schema.time.length ? 50 : 0) + (schema.segment ? 10 : 0) + (schema.track ? 10 : 0);
      candidates.push({ table, schema, columns, primary: primary.sort((a, b) => a.order - b.order).map(item => item.name), withoutRowid: /WITHOUT\s+ROWID/i.test(scalar(tableRow.sql)), score });
    });
    candidates.sort((a, b) => b.score - a.score || (a.table < b.table ? -1 : a.table > b.table ? 1 : 0));
    const chosen = candidates[0];
    if (!chosen) throw new TrackImportError(recognizedCoordinateSchema ? 'no-points' : unsupportedCoordinates ? 'unsupported-coordinates' : 'unsupported-schema');
    const { schema, table, columns } = chosen;
    const selected = [...new Set([schema.lat.key, schema.lon.key, ...schema.time, schema.elevation?.key, schema.name, schema.track, schema.trackName, schema.segment, schema.hidden, schema.mars, schema.datum, schema.kind].filter((key): key is string => key !== undefined))];
    let order: string[];
    if (schema.sequence) order = [schema.track, schema.segment, schema.sequence].filter((key): key is string => key !== undefined).map(quoteIdentifier);
    else if (normalize(table) === 'location' && schema.timeUnit === 'ms') order = [quoteIdentifier(schema.time[0]), ...(columns.includes('id') ? [quoteIdentifier('id')] : [])];
    else order = [];
    if (!chosen.withoutRowid) {
      const rowid = ['rowid', '_rowid_', 'oid'].find(key => !columns.some(column => column.toLowerCase() === key));
      if (rowid) order.push(rowid);
      else order.push(...chosen.primary.map(quoteIdentifier));
    } else order.push(...chosen.primary.map(quoteIdentifier));
    const builder = new DocumentBuilder(`${fileTitle(filename)} · ${table}`);
    const waypoint = /^(?:usermark|frequentindextable|frequentplaces|waypoints|markers)$/i.test(normalize(table));
    sqliteRows(database, `SELECT ${selected.map(quoteIdentifier).join(', ')} FROM ${quoteIdentifier(table)}${order.length ? ` ORDER BY ${order.join(', ')}` : ''}`, [], row => builder.append(row, schema, { waypoint }));
    return builder.finish();
  } catch (error) {
    if (error instanceof TrackImportError) throw error;
    throw new TrackImportError('invalid-database');
  } finally { database?.close(); }
}
