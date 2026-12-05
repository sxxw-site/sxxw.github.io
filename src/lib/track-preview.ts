import { pointDistanceMeters, type GpxDocument, type GpxPoint, type GpxStats } from './gpx';
import { ALL_TRACKS, trackColorIndex, type TrackBounds, type TrackElevation, type TrackMapMarker, type TrackMapPacket, type TrackMetadata, type TrackSelection, type TrackView, type TrackViewport } from './track-preview-types';

const CHUNK_SIZE = 512;
const YIELD_INTERVAL = 32_768;
const WORLD_SIZE = 256;
const MAX_MERCATOR_LATITUDE = 85.0511287798;
type Chunk = { start: number; end: number; minX: number; maxX: number; minY: number; maxY: number };
type PreparedSegment = { points: GpxPoint[]; xy: Float64Array; chunks: Chunk[]; trackId: string; name: string; color: number };
type Range = { source: PreparedSegment; start: number; end: number };
type CachedView = { key: string; ranges: Range[]; waypoints: GpxPoint[]; view: TrackView };
type CheckCancelled = (() => boolean) | undefined;
export type TrackPreviewState = {
  metadata: TrackMetadata;
  initialView: TrackView;
  retainRevision(revision: number): void;
  select(selection: TrackSelection, revision: number, isCancelled?: () => boolean): Promise<TrackView>;
  queryViewport(revision: number, viewport: TrackViewport, showWaypoints: boolean, isCancelled?: () => boolean): Promise<TrackMapPacket>;
};

function abortIf(cancelled: CheckCancelled) {
  if (cancelled?.()) { const error = new Error('Preview request superseded'); error.name = 'AbortError'; throw error; }
}
async function yieldTask(cancelled: CheckCancelled) {
  abortIf(cancelled);
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  abortIf(cancelled);
}
function finiteTime(time: number | null): time is number { return time !== null && Number.isFinite(time); }
function inTime(point: GpxPoint, selection: TrackSelection) {
  if (selection.startTime === null && selection.endTime === null) return true;
  return finiteTime(point.time) && (selection.startTime === null || point.time >= selection.startTime) && (selection.endTime === null || point.time <= selection.endTime);
}
function selectionKey(selection: TrackSelection) {
  const bound = (value: number | null) => value === null || Number.isFinite(value) ? value : String(value);
  return JSON.stringify([selection.trackId, bound(selection.startTime), bound(selection.endTime)]);
}
function selectionValid(selection: TrackSelection) {
  return (selection.startTime === null || Number.isFinite(selection.startTime)) && (selection.endTime === null || Number.isFinite(selection.endTime))
    && (selection.startTime === null || selection.endTime === null || selection.startTime <= selection.endTime);
}
function unwrap(longitude: number, reference: number) { return longitude + 360 * Math.round((reference - longitude) / 360); }
function projectY(latitude: number) {
  const sine = Math.sin(Math.max(-MAX_MERCATOR_LATITUDE, Math.min(MAX_MERCATOR_LATITUDE, latitude)) * Math.PI / 180);
  return (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * WORLD_SIZE;
}
function extendBounds(bounds: TrackBounds | null, point: GpxPoint, longitude: number): TrackBounds {
  if (!bounds) return { west: longitude, east: longitude, south: point.lat, north: point.lat };
  bounds.west = Math.min(bounds.west, longitude); bounds.east = Math.max(bounds.east, longitude);
  bounds.south = Math.min(bounds.south, point.lat); bounds.north = Math.max(bounds.north, point.lat);
  return bounds;
}

/** Full data stays in this state. All public responses contain metadata or display geometry. */
export async function createTrackPreviewState(document: GpxDocument, onProgress?: (percent: number) => void): Promise<TrackPreviewState> {
  const metadata: TrackMetadata = {
    name: document.name, tracks: document.tracks.map(track => ({ id: track.id, name: track.name, pointCount: track.segments.reduce((sum, segment) => sum + segment.length, 0), segmentCount: track.segments.filter(segment => segment.length).length })),
    pointCount: 0, waypointCount: document.waypoints.length, skippedPointCount: document.skippedPointCount, timeBounds: { start: null, end: null },
  };
  metadata.pointCount = metadata.tracks.reduce((sum, track) => sum + track.pointCount, 0);
  const anchor = document.tracks.find(track => track.segments.some(segment => segment.length))?.segments.find(segment => segment.length)?.[0]?.lon ?? document.waypoints[0]?.lon ?? 0;
  const prepared: PreparedSegment[] = [];
  let visited = 0;
  function observeTime(point: GpxPoint) {
    if (!finiteTime(point.time)) return;
    metadata.timeBounds.start = metadata.timeBounds.start === null ? point.time : Math.min(metadata.timeBounds.start, point.time);
    metadata.timeBounds.end = metadata.timeBounds.end === null ? point.time : Math.max(metadata.timeBounds.end, point.time);
  }
  for (const track of document.tracks) for (const points of track.segments) {
    if (!points.length) continue;
    const xy = new Float64Array(points.length * 2), chunks: Chunk[] = [];
    let previousLongitude = anchor;
    let chunk: Chunk | undefined;
    for (let index = 0; index < points.length; index++) {
      const point = points[index];
      previousLongitude = unwrap(point.lon, previousLongitude);
      const x = (previousLongitude + 180) / 360 * WORLD_SIZE, y = projectY(point.lat);
      xy[index * 2] = x; xy[index * 2 + 1] = y;
      if (index % CHUNK_SIZE === 0) {
        chunk = { start: index, end: Math.min(index + CHUNK_SIZE, points.length), minX: x, maxX: x, minY: y, maxY: y };
        // The edge entering this chunk belongs to it, even when its previous
        // endpoint lies outside the viewport or outside this chunk's points.
        if (index > 0) {
          chunk.minX = Math.min(x, xy[index * 2 - 2]); chunk.maxX = Math.max(x, xy[index * 2 - 2]);
          chunk.minY = Math.min(y, xy[index * 2 - 1]); chunk.maxY = Math.max(y, xy[index * 2 - 1]);
        }
        chunks.push(chunk);
      }
      chunk!.minX = Math.min(chunk!.minX, x); chunk!.maxX = Math.max(chunk!.maxX, x);
      chunk!.minY = Math.min(chunk!.minY, y); chunk!.maxY = Math.max(chunk!.maxY, y);
      observeTime(point);
      if (++visited % YIELD_INTERVAL === 0) { onProgress?.(50 * visited / Math.max(metadata.pointCount + metadata.waypointCount, 1)); await yieldTask(undefined); }
    }
    prepared.push({ points, xy, chunks, trackId: track.id, name: track.name, color: trackColorIndex(track.id) });
  }
  for (const point of document.waypoints) {
    observeTime(point);
    if (++visited % YIELD_INTERVAL === 0) await yieldTask(undefined);
  }
  onProgress?.(50);
  const cache: CachedView[] = [];
  const revisions = new Map<number, CachedView>();
  let retainedRevision = 0;
  function pruneRevisions() {
    const recent = [...revisions.keys()].slice(-2);
    for (const revision of revisions.keys()) if (revision !== retainedRevision && !recent.includes(revision)) revisions.delete(revision);
  }
  let active: CachedView;

  async function buildView(selection: TrackSelection, revision: number, cancelled?: () => boolean): Promise<CachedView> {
    abortIf(cancelled);
    const ranges: Range[] = [];
    const sourcePointCount = metadata.tracks.reduce((sum, track) => sum + (selection.trackId === null || track.id === selection.trackId ? track.pointCount : 0), 0);
    const noFilter = selection.startTime === null && selection.endTime === null;
    let processed = 0;
    if (selectionValid(selection)) for (const source of prepared) {
      if (selection.trackId !== null && source.trackId !== selection.trackId) continue;
      if (noFilter) { ranges.push({ source, start: 0, end: source.points.length }); continue; }
      let start = -1;
      for (let index = 0; index < source.points.length; index++) {
        if (inTime(source.points[index], selection)) { if (start < 0) start = index; }
        else if (start >= 0) { ranges.push({ source, start, end: index }); start = -1; }
        if (++processed % YIELD_INTERVAL === 0) await yieldTask(cancelled);
      }
      if (start >= 0) ranges.push({ source, start, end: source.points.length });
    }
    const waypoints: GpxPoint[] = [];
    if (selectionValid(selection)) for (const point of document.waypoints) {
      if (inTime(point, selection)) waypoints.push(point);
      if (++processed % YIELD_INTERVAL === 0) await yieldTask(cancelled);
    }
    const count = ranges.reduce((sum, range) => sum + range.end - range.start, 0);
    const stats: GpxStats = { pointCount: count, distanceMeters: 0, durationSeconds: null, startTime: null, endTime: null, minElevation: null, maxElevation: null, ascentMeters: null, descentMeters: null };
    let trackBounds: TrackBounds | null = null;
    let timed = 0, elevationPairs = 0, elevationPoints = 0, ascent = 0, descent = 0, ordinal = 0, pathId = 0;
    const stride = Math.max(1, Math.ceil(count / 1000));
    type Sample = { distance: number; elevation: number; ordinal: number; pathId: number };
    const paths: { distance: number; elevation: number }[][] = [];
    let bucketMin: Sample | undefined, bucketMax: Sample | undefined, lastPath = -1, samples = 0;
    function flushBucket() {
      if (!bucketMin || !bucketMax) return;
      const ordered = bucketMin.ordinal <= bucketMax.ordinal ? [bucketMin, bucketMax] : [bucketMax, bucketMin];
      for (let index = 0; index < ordered.length; index++) {
        const sample = ordered[index];
        if (index && sample.ordinal === ordered[index - 1].ordinal) continue;
        if (sample.pathId !== lastPath) { paths.push([]); lastPath = sample.pathId; }
        paths[paths.length - 1].push({ distance: sample.distance, elevation: sample.elevation }); samples++;
      }
      bucketMin = undefined; bucketMax = undefined;
    }
    for (const range of ranges) {
      let previous: GpxPoint | undefined;
      pathId++;
      for (let index = range.start; index < range.end; index++) {
        const point = range.source.points[index];
        if (previous) stats.distanceMeters += pointDistanceMeters(previous, point);
        if (finiteTime(point.time)) {
          timed++;
          stats.startTime = stats.startTime === null ? point.time : Math.min(stats.startTime, point.time);
          stats.endTime = stats.endTime === null ? point.time : Math.max(stats.endTime, point.time);
        }
        if (point.elevation !== null && Number.isFinite(point.elevation)) {
          elevationPoints++;
          stats.minElevation = stats.minElevation === null ? point.elevation : Math.min(stats.minElevation, point.elevation);
          stats.maxElevation = stats.maxElevation === null ? point.elevation : Math.max(stats.maxElevation, point.elevation);
          const sample = { distance: stats.distanceMeters, elevation: point.elevation, ordinal, pathId };
          if (!bucketMin || sample.elevation < bucketMin.elevation) bucketMin = sample;
          if (!bucketMax || sample.elevation >= bucketMax.elevation) bucketMax = sample;
          if (previous?.elevation !== null && previous?.elevation !== undefined && Number.isFinite(previous.elevation)) {
            elevationPairs++;
            const delta = point.elevation - previous.elevation;
            if (delta > 0) ascent += delta; else descent -= delta;
          }
        } else pathId++;
        const longitude = range.source.xy[index * 2] / WORLD_SIZE * 360 - 180;
        trackBounds = extendBounds(trackBounds, point, longitude);
        previous = point;
        if (++ordinal % stride === 0) flushBucket();
        if (++processed % YIELD_INTERVAL === 0) await yieldTask(cancelled);
      }
    }
    flushBucket();
    if (timed > 1) stats.durationSeconds = (stats.endTime! - stats.startTime!) / 1000;
    if (elevationPairs) { stats.ascentMeters = ascent; stats.descentMeters = descent; }
    let bounds = trackBounds ? { ...trackBounds } : null;
    for (const point of waypoints) {
      bounds = extendBounds(bounds, point, unwrap(point.lon, anchor));
      if (++processed % YIELD_INTERVAL === 0) await yieldTask(cancelled);
    }
    const elevation: TrackElevation = { paths, distanceMeters: stats.distanceMeters, minElevation: stats.minElevation, maxElevation: stats.maxElevation, sampled: samples < elevationPoints };
    abortIf(cancelled);
    return { key: selectionKey(selection), ranges, waypoints, view: { revision, selection: { ...selection }, stats, sourcePointCount, segmentCount: ranges.length, waypointCount: waypoints.length, waypointPreview: waypoints.slice(0, 50), bounds, trackBounds, elevation } };
  }
  active = await buildView(ALL_TRACKS, 0);
  cache.push(active);
  revisions.set(0, active);
  onProgress?.(100);
  const initialView = active.view;

  return {
    metadata, initialView,
    retainRevision(revision) {
      if (!revisions.has(revision)) return;
      retainedRevision = revision;
      pruneRevisions();
    },
    async select(selection, revision, isCancelled) {
      abortIf(isCancelled);
      const key = selectionKey(selection);
      const cached = cache.find(entry => entry.key === key);
      const entry = cached ? { ...cached, view: { ...cached.view, revision } } : await buildView(selection, revision, isCancelled);
      abortIf(isCancelled);
      const previousIndex = cache.findIndex(item => item.key === key);
      if (previousIndex >= 0) cache.splice(previousIndex, 1);
      cache.unshift(entry); cache.splice(2);
      active = entry;
      revisions.set(revision, entry);
      pruneRevisions();
      return entry.view;
    },
    async queryViewport(revision, viewport, showWaypoints, isCancelled) {
      const current = revisions.get(revision);
      if (!current) { abortIf(() => true); throw new Error('Unknown revision'); }
      const cancelled = () => isCancelled?.() === true || revisions.get(revision) !== current;
      abortIf(cancelled);
      const packet = await viewportPacket(current, viewport, showWaypoints, anchor, cancelled);
      abortIf(cancelled);
      return packet;
    },
  };
}

/** Liang-Barsky clipping keeps long crossing edges even with both endpoints outside. */
function clipEdge(ax: number, ay: number, bx: number, by: number, width: number, height: number): [number, number, number, number] | null {
  let first = 0, last = 1;
  const dx = bx - ax, dy = by - ay;
  const directions = [-dx, dx, -dy, dy], distances = [ax + 8, width + 8 - ax, ay + 8, height + 8 - ay];
  for (let index = 0; index < 4; index++) {
    const p = directions[index], q = distances[index];
    if (p === 0) { if (q < 0) return null; }
    else {
      const ratio = q / p;
      if (p < 0) first = Math.max(first, ratio); else last = Math.min(last, ratio);
      if (first > last) return null;
    }
  }
  return [ax + first * dx, ay + first * dy, ax + last * dx, ay + last * dy];
}

function simplifyLine(points: number[], tolerance: number): number[] {
  const count = points.length / 2;
  if (count < 3) return points;
  const keep = new Uint8Array(count); keep[0] = 1; keep[count - 1] = 1;
  const pending = [0, count - 1];
  const squaredTolerance = tolerance * tolerance;
  while (pending.length) {
    const end = pending.pop()!, start = pending.pop()!;
    const ax = points[start * 2], ay = points[start * 2 + 1], dx = points[end * 2] - ax, dy = points[end * 2 + 1] - ay;
    const length = dx * dx + dy * dy;
    let maximum = squaredTolerance, farthest = -1;
    for (let index = start + 1; index < end; index++) {
      const x = points[index * 2], y = points[index * 2 + 1];
      const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
      const distance = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
      if (distance > maximum) { maximum = distance; farthest = index; }
    }
    if (farthest >= 0) { keep[farthest] = 1; pending.push(start, farthest, farthest, end); }
  }
  const result: number[] = [];
  for (let index = 0; index < count; index++) if (keep[index]) result.push(points[index * 2], points[index * 2 + 1]);
  return result;
}

async function viewportPacket(entry: CachedView, viewport: TrackViewport, showWaypoints: boolean, anchor: number, cancelled: () => boolean): Promise<TrackMapPacket> {
  const { zoom, originX, originY, width, height } = viewport;
  if (![zoom, originX, originY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error('Invalid viewport');
  const scale = 2 ** zoom, west = (originX - 8) / scale, east = (originX + width + 8) / scale, north = (originY - 8) / scale, south = (originY + height + 8) / scale;
  let linePaths: { color: number; points: number[] }[] = [];
  const dotCells = new Map<string, { x: number; y: number; color: number }>();
  const pointLayerCount = showWaypoints && entry.waypoints.length ? 2 : 1;
  const cellSize = Math.max(2, Math.sqrt(width * height * pointLayerCount / 12_000));
  const markers: TrackMapMarker[] = [];
  let processed = 0, visibleSourcePoints = 0, clippedOrSimplified = false;
  function addDot(x: number, y: number, color: number) {
    if (x < -8 || x > width + 8 || y < -8 || y > height + 8) return;
    visibleSourcePoints++;
    const key = `${Math.floor(x / cellSize)},${Math.floor(y / cellSize)},${color === 255 ? 'waypoint' : 'track'}`;
    if (!dotCells.has(key)) dotCells.set(key, { x, y, color });
  }
  function addMarker(point: GpxPoint, longitude: number, kind: TrackMapMarker['kind'], color: number, name: string) {
    if (markers.length >= 500) return;
    const x0 = (longitude + 180) / 360 * WORLD_SIZE;
    const shift = WORLD_SIZE * Math.round(((originX + width / 2) / scale - x0) / WORLD_SIZE);
    const x = (x0 + shift) * scale - originX, y = projectY(point.lat) * scale - originY;
    if (x < -30 || x > width + 30 || y < -30 || y > height + 30) return;
    markers.push({ lat: point.lat, lon: (x0 + shift) / WORLD_SIZE * 360 - 180, name, kind, color });
  }
  const ends = new Map<string, { first: Range; last: Range }>();
  for (const range of entry.ranges) {
    const end = ends.get(range.source.trackId);
    if (end) end.last = range; else ends.set(range.source.trackId, { first: range, last: range });
    const firstChunk = Math.floor(range.start / CHUNK_SIZE), lastChunk = Math.floor((range.end - 1) / CHUNK_SIZE);
    for (let chunkIndex = firstChunk; chunkIndex <= lastChunk; chunkIndex++) {
      const chunk = range.source.chunks[chunkIndex];
      if (++processed % YIELD_INTERVAL === 0) await yieldTask(cancelled);
      if (chunk.end <= range.start || chunk.start >= range.end || chunk.maxY < north || chunk.minY > south) continue;
      const firstShift = Math.ceil((west - chunk.maxX) / WORLD_SIZE), lastShift = Math.floor((east - chunk.minX) / WORLD_SIZE);
      for (let copy = firstShift; copy <= lastShift; copy++) {
        const start = Math.max(range.start, chunk.start), end = Math.min(range.end, chunk.end), xy = range.source.xy;
        let path: number[] = [], lastRawX = NaN, lastRawY = NaN, pendingX = NaN, pendingY = NaN;
        const flush = () => {
          if (path.length && Number.isFinite(pendingX) && (path[path.length - 2] !== pendingX || path[path.length - 1] !== pendingY)) path.push(pendingX, pendingY);
          if (path.length >= 4) linePaths.push({ color: range.source.color, points: path });
          path = []; pendingX = NaN; pendingY = NaN; lastRawX = NaN; lastRawY = NaN;
        };
        for (let index = start; index < end; index++) {
          const x = (xy[index * 2] + copy * WORLD_SIZE) * scale - originX, y = xy[index * 2 + 1] * scale - originY;
          addDot(x, y, range.source.color);
          if (index > range.start) {
            const previousX = (xy[index * 2 - 2] + copy * WORLD_SIZE) * scale - originX, previousY = xy[index * 2 - 1] * scale - originY;
            const edge = clipEdge(previousX, previousY, x, y, width, height);
            if (!edge) flush();
            else {
              if (edge[0] !== lastRawX || edge[1] !== lastRawY) { flush(); path.push(edge[0], edge[1]); }
              const dx = edge[2] - path[path.length - 2], dy = edge[3] - path[path.length - 1];
              if (dx * dx + dy * dy >= 0.75 ** 2) path.push(edge[2], edge[3]);
              else clippedOrSimplified = true;
              pendingX = edge[2]; pendingY = edge[3]; lastRawX = edge[2]; lastRawY = edge[3];
            }
          }
          if (++processed % YIELD_INTERVAL === 0) await yieldTask(cancelled);
        }
        flush();
      }
    }
  }
  for (const { first, last } of ends.values()) {
    const a = first.source.points[first.start], b = last.source.points[last.end - 1];
    addMarker(a, first.source.xy[first.start * 2] / WORLD_SIZE * 360 - 180, 'start', first.source.color, first.source.name);
    addMarker(b, last.source.xy[(last.end - 1) * 2] / WORLD_SIZE * 360 - 180, 'end', last.source.color, last.source.name);
  }
  if (showWaypoints) for (const point of entry.waypoints) {
    const longitude = unwrap(point.lon, anchor), x0 = (longitude + 180) / 360 * WORLD_SIZE, y = projectY(point.lat) * scale - originY;
    const firstCopy = Math.ceil((west - x0) / WORLD_SIZE), lastCopy = Math.floor((east - x0) / WORLD_SIZE);
    for (let copy = firstCopy; copy <= lastCopy; copy++) addDot((x0 + copy * WORLD_SIZE) * scale - originX, y, 255);
    addMarker(point, longitude, 'waypoint', 255, point.name ?? '');
    if (++processed % YIELD_INTERVAL === 0) await yieldTask(cancelled);
  }
  // Thousands of distinct tiny segments can occupy the same screen cells.
  // Retain representative original paths at this screen detail; never connect
  // separate paths or discard any retained source data/statistics. A closer
  // viewport queries the source index again and recovers its local geometry.
  let pathCellSize = Math.max(1, Math.sqrt(width * height / 12_000));
  while (linePaths.length > 12_000) {
    const cells = new Map<string, { color: number; points: number[] }>();
    for (let index = 0; index < linePaths.length; index++) {
      const path = linePaths[index], points = path.points;
      const first = `${Math.floor(points[0] / pathCellSize)},${Math.floor(points[1] / pathCellSize)}`;
      const last = `${Math.floor(points[points.length - 2] / pathCellSize)},${Math.floor(points[points.length - 1] / pathCellSize)}`;
      const key = first < last ? `${path.color}|${first}|${last}` : `${path.color}|${last}|${first}`;
      if (!cells.has(key)) cells.set(key, path);
      if ((index + 1) % 8192 === 0) await yieldTask(cancelled);
    }
    linePaths = [...cells.values()];
    pathCellSize *= 2;
    clippedOrSimplified = true;
  }
  let vertexCount = linePaths.reduce((sum, path) => sum + path.points.length / 2, 0);
  let tolerance = 0.75;
  while (vertexCount > 24_000 && tolerance <= Math.hypot(width, height)) {
    tolerance *= 2;
    for (let index = 0; index < linePaths.length; index++) {
      linePaths[index].points = simplifyLine(linePaths[index].points, tolerance);
      if ((index + 1) % 128 === 0) await yieldTask(cancelled);
    }
    const reduced = linePaths.reduce((sum, path) => sum + path.points.length / 2, 0);
    clippedOrSimplified = true;
    if (reduced === linePaths.length * 2) { vertexCount = reduced; break; }
    vertexCount = reduced;
  }
  const linePositions = new Float32Array(vertexCount * 2), lineOffsets = new Uint32Array(linePaths.length + 1), lineColors = new Uint8Array(linePaths.length);
  let position = 0;
  for (let index = 0; index < linePaths.length; index++) {
    lineOffsets[index] = position / 2; lineColors[index] = linePaths[index].color;
    linePositions.set(linePaths[index].points, position); position += linePaths[index].points.length;
    if (++processed % YIELD_INTERVAL === 0) await yieldTask(cancelled);
  }
  lineOffsets[linePaths.length] = position / 2;
  const pointPositions = new Float32Array(dotCells.size * 2), pointColors = new Uint8Array(dotCells.size);
  position = 0;
  for (const point of dotCells.values()) { pointPositions[position * 2] = point.x; pointPositions[position * 2 + 1] = point.y; pointColors[position] = point.color; position++; }
  abortIf(cancelled);
  return { revision: entry.view.revision, viewport, linePositions, lineOffsets, lineColors, pointPositions, pointColors, markers, sourcePointCount: entry.view.stats.pointCount, simplified: clippedOrSimplified || dotCells.size < visibleSourcePoints };
}
