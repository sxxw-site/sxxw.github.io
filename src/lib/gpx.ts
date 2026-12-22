import { parseTrackXml } from './track-xml';

export type GpxPoint = {
  lat: number;
  lon: number;
  elevation: number | null;
  time: number | null;
  name?: string;
};

export type GpxTrack = { id: string; name: string; segments: GpxPoint[][] };
export type GpxDocument = {
  name: string;
  tracks: GpxTrack[];
  waypoints: GpxPoint[];
  skippedPointCount: number;
};
export type GpxStats = {
  pointCount: number;
  distanceMeters: number;
  durationSeconds: number | null;
  startTime: number | null;
  endTime: number | null;
  minElevation: number | null;
  maxElevation: number | null;
  ascentMeters: number | null;
  descentMeters: number | null;
};

type GpxErrorCode = 'invalid-xml' | 'invalid-gpx' | 'no-points' | 'too-large' | 'unsupported-coordinates';
export class GpxError extends Error {
  constructor(public readonly code: GpxErrorCode) {
    super(code);
    this.name = 'GpxError';
  }
}

/** Parse GPX locally without a DOM, file-size limit or point-count limit. */
export function parseGpx(text: string, filename: string): GpxDocument {
  return parseTrackXml(text, filename, 'gpx');
}

/** Shortest great-circle distance, including tracks crossing the date line. */
export function pointDistanceMeters(a: GpxPoint, b: GpxPoint): number {
  const radians = Math.PI / 180;
  const latitude = (b.lat - a.lat) * radians;
  const longitude = (b.lon - a.lon) * radians;
  const haversine = Math.sin(latitude / 2) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(longitude / 2) ** 2;
  return 6_371_008.8 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, haversine))));
}

/**
 * Keep the inclusive timestamp range in file order. Excluded or untimed points
 * split segments so the map, distance and elevation never bridge a filtered gap.
 * Null bounds disable that side; clearing both also restores untimed points.
 */
export function filterTracksByTime(tracks: GpxTrack[], startTime: number | null, endTime: number | null): GpxTrack[] {
  if ((startTime !== null && !Number.isFinite(startTime)) || (endTime !== null && !Number.isFinite(endTime))) return [];
  if (startTime !== null && endTime !== null && startTime > endTime) return [];
  const active = startTime !== null || endTime !== null;
  const filtered: GpxTrack[] = [];
  for (const track of tracks) {
    const segments: GpxPoint[][] = [];
    for (const segment of track.segments) {
      let kept: GpxPoint[] = [];
      for (const point of segment) {
        const included = !active || (point.time !== null && Number.isFinite(point.time)
          && (startTime === null || point.time >= startTime)
          && (endTime === null || point.time <= endTime));
        if (included) kept.push(point);
        else if (kept.length) {
          segments.push(kept);
          kept = [];
        }
      }
      if (kept.length) segments.push(kept);
    }
    if (segments.length) filtered.push({ ...track, segments });
  }
  return filtered;
}

/** Statistics never join separate tracks/segments or bridge missing elevations. */
export function summarizeTracks(tracks: GpxTrack[]): GpxStats {
  let pointCount = 0;
  let distanceMeters = 0;
  let startTime: number | null = null;
  let endTime: number | null = null;
  let timedPointCount = 0;
  let minElevation: number | null = null;
  let maxElevation: number | null = null;
  let elevationPairCount = 0;
  let ascent = 0;
  let descent = 0;
  for (const track of tracks) for (const segment of track.segments) {
    let previous: GpxPoint | undefined;
    for (const point of segment) {
      pointCount++;
      if (point.time !== null && Number.isFinite(point.time)) {
        timedPointCount++;
        startTime = startTime === null ? point.time : Math.min(startTime, point.time);
        endTime = endTime === null ? point.time : Math.max(endTime, point.time);
      }
      if (point.elevation !== null && Number.isFinite(point.elevation)) {
        minElevation = minElevation === null ? point.elevation : Math.min(minElevation, point.elevation);
        maxElevation = maxElevation === null ? point.elevation : Math.max(maxElevation, point.elevation);
      }
      if (previous) {
        distanceMeters += pointDistanceMeters(previous, point);
        if (previous.elevation !== null && point.elevation !== null && Number.isFinite(previous.elevation) && Number.isFinite(point.elevation)) {
          elevationPairCount++;
          const difference = point.elevation - previous.elevation;
          if (difference > 0) ascent += difference;
          else descent -= difference;
        }
      }
      previous = point;
    }
  }
  return {
    pointCount,
    distanceMeters,
    durationSeconds: timedPointCount > 1 && startTime !== null && endTime !== null ? (endTime - startTime) / 1000 : null,
    startTime,
    endTime,
    minElevation,
    maxElevation,
    ascentMeters: elevationPairCount ? ascent : null,
    descentMeters: elevationPairCount ? descent : null,
  };
}
