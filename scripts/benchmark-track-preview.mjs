import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

// Local, read-only benchmark. Output deliberately contains aggregate counts,
// timings and byte sizes, never source paths, coordinates, dates or row data.
const inputPath = process.argv[2];
if (!inputPath) {
  console.error('Usage: node --expose-gc scripts/benchmark-track-preview.mjs <database-path>');
  process.exitCode = 1;
} else {
  let server;
  const require = createRequire(import.meta.url);
  const timingsMs = {};
  const measure = async (name, operation) => {
    const start = performance.now();
    const result = await operation();
    timingsMs[name] = Math.round((performance.now() - start) * 10) / 10;
    console.log(JSON.stringify({ step: name, ms: timingsMs[name] }));
    return result;
  };
  const packetBytes = packet => packet.linePositions.byteLength + packet.lineOffsets.byteLength + packet.lineColors.byteLength + packet.pointPositions.byteLength + packet.pointColors.byteLength;
  try {
    const root = fileURLToPath(new URL('..', import.meta.url));
    server = await createServer({ root, configFile: false, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', logLevel: 'silent' });
    const { parseTrackDatabase } = await server.ssrLoadModule('/src/lib/track-tabular.ts');
    const { createTrackPreviewState } = await server.ssrLoadModule('/src/lib/track-preview.ts');
    let bytes = await measure('readDatabase', () => fs.readFile(inputPath));
    const fileBytes = bytes.byteLength;
    const buffer = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const document = await measure('parseDatabase', () => parseTrackDatabase(buffer, 'benchmark.db', require.resolve('sql.js/dist/sql-wasm.wasm')));
    bytes = null;
    global.gc?.();
    let oldClone = await measure('oldFullDocumentClone', () => structuredClone(document));
    oldClone = null;
    global.gc?.();
    const state = await measure('prepareWorkerPreview', () => createTrackPreviewState(document));
    const summary = { metadata: state.metadata, view: state.initialView };
    const summaryBytes = Buffer.byteLength(JSON.stringify(summary));
    await measure('compactSummaryClone', () => structuredClone(summary));
    const bounds = state.initialView.bounds;
    const width = 1200, height = 800;
    const y = latitude => {
      const sine = Math.sin(Math.max(-85.0511287798, Math.min(85.0511287798, latitude)) * Math.PI / 180);
      return (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * 256;
    };
    const left = bounds ? (bounds.west + 180) / 360 * 256 : 0;
    const right = bounds ? (bounds.east + 180) / 360 * 256 : 256;
    const top = bounds ? y(bounds.north) : 0;
    const bottom = bounds ? y(bounds.south) : 256;
    const zoom = Math.min(19, Math.max(1, Math.floor(Math.log2(Math.min((width - 72) / Math.max(right - left, 1e-9), (height - 72) / Math.max(bottom - top, 1e-9))))));
    const scale = 2 ** zoom;
    const viewport = { zoom, originX: (left + right) / 2 * scale - width / 2, originY: (top + bottom) / 2 * scale - height / 2, width, height };
    const packet = await measure('initialViewport', () => state.queryViewport(0, viewport, true));
    await measure('compactPacketClone', () => structuredClone(packet));
    const panned = await measure('pannedViewport', () => state.queryViewport(0, { ...viewport, originX: viewport.originX + 100 }, true));
    const start = state.metadata.timeBounds.start, end = state.metadata.timeBounds.end;
    const selection = { trackId: null, startTime: start === null || end === null ? null : start + (end - start) * 0.25, endTime: start === null || end === null ? null : start + (end - start) * 0.75 };
    const filtered = await measure('selectMiddleHalfSpan', () => state.select(selection, 1));
    await measure('repeatCachedSelection', () => state.select(selection, 2));
    console.log(JSON.stringify({
      counts: { fileBytes, sourcePoints: state.metadata.pointCount, tracks: state.metadata.tracks.length, sourceSegments: state.metadata.tracks.reduce((sum, track) => sum + track.segmentCount, 0), waypoints: state.metadata.waypointCount, filteredPoints: filtered.stats.pointCount },
      display: { summaryBytes, initialPacketBytes: packetBytes(packet), pannedPacketBytes: packetBytes(panned), lineVertices: packet.linePositions.length / 2, pointDots: packet.pointPositions.length / 2, chartSamples: state.initialView.elevation.paths.reduce((sum, path) => sum + path.length, 0) },
      timingsMs,
    }));
  } catch (error) {
    const allowed = new Set(['invalid-database', 'unsupported-schema', 'unsupported-coordinates', 'no-points']);
    console.error(JSON.stringify({ error: allowed.has(error?.code) ? error.code : 'benchmark-error' }));
    process.exitCode = 1;
  } finally { await server?.close(); }
}
