import type { GpxPoint, GpxStats } from './gpx';

export const TRACK_PALETTE = ['#bd542b', '#237897', '#40824b', '#b3781f', '#b24667', '#367b78'];

export function trackColorIndex(id: string): number {
  const match = /^(?:track|route)-([1-9]\d*)$/.exec(id);
  const order = match ? Number(match[1]) : NaN;
  if (Number.isSafeInteger(order)) return (order - 1) % TRACK_PALETTE.length;
  let hash = 2166136261;
  for (let index = 0; index < id.length; index++) hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  return (hash >>> 0) % TRACK_PALETTE.length;
}

export type TrackBounds = { west: number; east: number; south: number; north: number };
export type TrackSelection = { trackId: string | null; startTime: number | null; endTime: number | null };
export const ALL_TRACKS: TrackSelection = { trackId: null, startTime: null, endTime: null };
export type TrackMetadata = {
  name: string;
  tracks: { id: string; name: string; pointCount: number; segmentCount: number }[];
  pointCount: number;
  waypointCount: number;
  skippedPointCount: number;
  timeBounds: { start: number | null; end: number | null };
};
export type TrackElevation = {
  paths: { distance: number; elevation: number }[][];
  distanceMeters: number;
  minElevation: number | null;
  maxElevation: number | null;
  sampled: boolean;
};
export type TrackView = {
  revision: number;
  selection: TrackSelection;
  stats: GpxStats;
  sourcePointCount: number;
  segmentCount: number;
  waypointCount: number;
  waypointPreview: GpxPoint[];
  bounds: TrackBounds | null;
  trackBounds: TrackBounds | null;
  elevation: TrackElevation;
};

/** World pixels use Leaflet's EPSG:3857 256px world at zoom 0. */
export type TrackViewport = { zoom: number; originX: number; originY: number; width: number; height: number };
export type TrackMapMarker = { lat: number; lon: number; name: string; kind: 'start' | 'end' | 'waypoint'; color: number };
/** All x/y values are relative to viewport origin, preserving precision at high zoom. */
export type TrackMapPacket = {
  revision: number;
  viewport: TrackViewport;
  linePositions: Float32Array;
  lineOffsets: Uint32Array;
  lineColors: Uint8Array;
  pointPositions: Float32Array;
  pointColors: Uint8Array;
  markers: TrackMapMarker[];
  sourcePointCount: number;
  simplified: boolean;
};

export type TrackPreviewSession = {
  metadata: TrackMetadata;
  initialView: TrackView;
  select(selection: TrackSelection): Promise<TrackView>;
  cancelSelection(): void;
  queryViewport(revision: number, viewport: TrackViewport, showWaypoints: boolean): Promise<TrackMapPacket>;
  dispose(): void;
};
export type OpenTrackPreview = { promise: Promise<TrackPreviewSession>; cancel(): void };

export type PreviewRequest =
  | { type: 'open-preview'; id: number; file: File }
  | { type: 'select-preview'; id: number; selection: TrackSelection; retainedRevision: number }
  | { type: 'cancel-selection'; retainedRevision: number }
  | { type: 'query-preview'; id: number; revision: number; viewport: TrackViewport; showWaypoints: boolean };
export type PreviewResponse =
  | { type: 'preview-progress'; percent: number }
  | { type: 'preview-opened'; id: number; metadata: TrackMetadata; view: TrackView }
  | { type: 'preview-selected'; id: number; view: TrackView }
  | { type: 'preview-map'; id: number; packet: TrackMapPacket }
  | { type: 'preview-error'; id: number; code: string };
