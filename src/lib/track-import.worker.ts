import type { GpxDocument } from './gpx';
import type { PreviewRequest, PreviewResponse, TrackMapPacket } from './track-preview-types';
import type { TrackPreviewState } from './track-preview';

export type TrackFormat = 'xml' | 'json' | 'csv' | 'sqlite' | 'kmz' | 'fit';
export type TrackImportWorkerResponse = { type: 'progress'; percent: number }
  | { type: 'success'; document: GpxDocument }
  | { type: 'error'; code: string };

const ERROR_CODES = new Set([
  'invalid-xml', 'invalid-gpx', 'no-points', 'unsupported-format', 'invalid-json', 'invalid-csv',
  'invalid-database', 'unsupported-schema', 'unsupported-coordinates', 'read-error', 'archive-error', 'invalid-fit',
]);

export class TrackWorkerImportError extends Error {
  constructor(public readonly code: string) { super(code); this.name = 'TrackWorkerImportError'; }
}

export function trackImportErrorCode(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
  return typeof code === 'string' && ERROR_CODES.has(code) ? code : 'read-error';
}

export function detectTextEncoding(prefix: Uint8Array): string {
  if ((prefix[0] === 0xff && prefix[1] === 0xfe) || (prefix[0] === 0x3c && prefix[1] === 0)) return 'utf-16le';
  if ((prefix[0] === 0xfe && prefix[1] === 0xff) || (prefix[0] === 0 && prefix[1] === 0x3c)) return 'utf-16be';
  const declaration = new TextDecoder().decode(prefix).match(/^\s*<\?xml[^>]*\bencoding\s*=\s*["']([^"']+)["']/i);
  if (declaration) {
    try { return new TextDecoder(declaration[1]).encoding; } catch { throw new TrackWorkerImportError('invalid-xml'); }
  }
  return 'utf-8';
}

/** Binary signatures take precedence over file extensions. */
export function detectTrackFormat(filename: string, prefix: Uint8Array): TrackFormat {
  const ascii = new TextDecoder().decode(prefix);
  if (ascii.startsWith('SQLite format 3\0')) return 'sqlite';
  if (prefix[0] === 0x50 && prefix[1] === 0x4b && [[3, 4], [5, 6], [7, 8]].some(([a, b]) => prefix[2] === a && prefix[3] === b)) return 'kmz';
  if (prefix[8] === 0x2e && prefix[9] === 0x46 && prefix[10] === 0x49 && prefix[11] === 0x54) return 'fit';
  const text = new TextDecoder(detectTextEncoding(prefix)).decode(prefix).trimStart();
  if (text.startsWith('<')) return 'xml';
  if (text.startsWith('{') || text.startsWith('[')) return 'json';
  const extension = filename.toLowerCase().split('.').pop();
  if (['gpx', 'kml', 'tcx', 'xml'].includes(extension ?? '')) return 'xml';
  if (['json', 'geojson'].includes(extension ?? '')) return 'json';
  if (['csv', 'tsv'].includes(extension ?? '')) return 'csv';
  if (['db', 'db3', 'sqlite', 'sqlite3'].includes(extension ?? '')) return 'sqlite';
  if (['kmz', 'zip'].includes(extension ?? '')) return 'kmz';
  if (extension === 'fit') return 'fit';
  if (text.split(/\r?\n/, 1)[0]?.match(/[,;\t]/)) return 'csv';
  throw new TrackWorkerImportError('unsupported-format');
}

/** Decompress only KML members. Archive paths are treated as labels, never written or fetched. */
export async function extractKmzKml(bytes: Uint8Array): Promise<{ name: string; text: string }[]> {
  try {
    const { unzipSync } = await import('fflate');
    const entries = unzipSync(bytes, { filter: (entry) => /\.kml$/i.test(entry.name) });
    const names = Object.keys(entries).sort((left, right) => {
      const rank = (name: string) => /^doc\.kml$/i.test(name) ? 0 : /(?:^|\/)doc\.kml$/i.test(name) ? 1 : 2;
      return rank(left) - rank(right) || left.localeCompare(right);
    });
    if (!names.length) throw new TrackWorkerImportError('archive-error');
    return names.map((name) => ({ name, text: new TextDecoder(detectTextEncoding(entries[name].subarray(0, 4096))).decode(entries[name]) }));
  } catch {
    throw new TrackWorkerImportError('archive-error');
  }
}

async function readText(file: File, encoding: string, onProgress: (percent: number) => void): Promise<string> {
  const reader = file.stream().getReader();
  const decoder = new TextDecoder(encoding);
  let text = '';
  let read = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      read += chunk.value.byteLength;
      text += decoder.decode(chunk.value, { stream: true });
      onProgress(5 + 70 * read / Math.max(file.size, 1));
    }
    return text + decoder.decode();
  } finally { reader.releaseLock(); }
}

export async function importTrackFile(file: File, onProgress: (percent: number) => void = () => {}): Promise<GpxDocument> {
  if (!file || typeof file.arrayBuffer !== 'function' || typeof file.name !== 'string') throw new TrackWorkerImportError('read-error');
  onProgress(0);
  const prefix = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const format = detectTrackFormat(file.name, prefix);
  onProgress(5);
  if (format === 'xml') {
    const { createTrackXmlParser } = await import('./track-xml');
    const parser = createTrackXmlParser(file.name);
    const decoder = new TextDecoder(detectTextEncoding(prefix));
    const reader = file.stream().getReader();
    let read = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        read += chunk.value.byteLength;
        parser.write(decoder.decode(chunk.value, { stream: true }));
        onProgress(5 + 90 * read / Math.max(file.size, 1));
      }
      parser.write(decoder.decode());
      const document = parser.finish();
      onProgress(99);
      return document;
    } finally { reader.releaseLock(); }
  }
  if (format === 'json' || format === 'csv') {
    const { parseTrackJson, parseTrackCsv } = await import('./track-tabular');
    const text = await readText(file, detectTextEncoding(prefix), onProgress);
    const document = format === 'json' ? parseTrackJson(text, file.name) : parseTrackCsv(text, file.name);
    onProgress(99);
    return document;
  }
  const buffer = await file.arrayBuffer();
  onProgress(40);
  if (format === 'sqlite') {
    const [{ parseTrackDatabase }, { default: wasmUrl }] = await Promise.all([import('./track-tabular'), import('sql.js/dist/sql-wasm.wasm?url')]);
    const document = await parseTrackDatabase(buffer, file.name, wasmUrl);
    onProgress(99);
    return document;
  }
  if (format === 'fit') {
    const { parseTrackFit } = await import('./track-fit');
    const document = await parseTrackFit(new Uint8Array(buffer), file.name);
    onProgress(99);
    return document;
  }
  const [{ createTrackXmlParser }, members] = await Promise.all([import('./track-xml'), extractKmzKml(new Uint8Array(buffer))]);
  onProgress(65);
  const merged: GpxDocument = { name: file.name.replace(/\.(?:kmz|zip)$/i, '') || 'KMZ', tracks: [], waypoints: [], skippedPointCount: 0 };
  for (let index = 0; index < members.length; index++) {
    const parser = createTrackXmlParser(members[index].name);
    try {
      parser.write(members[index].text);
      const document = parser.finish();
      if (index === 0) merged.name = document.name;
      for (const track of document.tracks) merged.tracks.push({ ...track, id: `archive-${index + 1}-${track.id}` });
      for (const point of document.waypoints) merged.waypoints.push(point);
      merged.skippedPointCount += document.skippedPointCount;
    } catch (error) {
      if (trackImportErrorCode(error) !== 'no-points') throw error;
    }
    onProgress(65 + 34 * (index + 1) / members.length);
  }
  if (!merged.tracks.length && !merged.waypoints.length) throw new TrackWorkerImportError('no-points');
  return merged;
}

type ImportWorkerScope = {
  addEventListener(type: 'message', listener: (event: MessageEvent<{ file: File } | PreviewRequest>) => void): void;
  postMessage(message: TrackImportWorkerResponse | PreviewResponse, transfer?: Transferable[]): void;
};
if (typeof self !== 'undefined' && typeof document === 'undefined') {
  const scope = self as unknown as ImportWorkerScope;
  let preview: TrackPreviewState | undefined;
  let selectionGeneration = 0;
  let viewportGeneration = 0;
  const failPreview = (id: number, error: unknown) => {
    const cancelled = error instanceof Error && error.name === 'AbortError';
    scope.postMessage({ type: 'preview-error', id, code: cancelled ? 'cancelled' : trackImportErrorCode(error) });
  };
  const transferPacket = (packet: TrackMapPacket) => [packet.linePositions.buffer, packet.lineOffsets.buffer, packet.lineColors.buffer, packet.pointPositions.buffer, packet.pointColors.buffer] as Transferable[];
  async function handlePreview(message: PreviewRequest) {
    if (message.type === 'cancel-selection') {
      selectionGeneration++;
      preview?.retainRevision(message.retainedRevision);
      return;
    }
    try {
      if (message.type === 'open-preview') {
        const data = await importTrackFile(message.file, percent => scope.postMessage({ type: 'preview-progress', percent: percent * .75 }));
        const { createTrackPreviewState } = await import('./track-preview');
        preview = await createTrackPreviewState(data, percent => scope.postMessage({ type: 'preview-progress', percent: 75 + percent * .24 }));
        scope.postMessage({ type: 'preview-opened', id: message.id, metadata: preview.metadata, view: preview.initialView });
      } else if (message.type === 'select-preview') {
        if (!preview) throw new TrackWorkerImportError('read-error');
        preview.retainRevision(message.retainedRevision);
        const generation = ++selectionGeneration;
        const view = await preview.select(message.selection, message.id, () => generation !== selectionGeneration);
        if (generation === selectionGeneration) scope.postMessage({ type: 'preview-selected', id: message.id, view });
      } else if (message.type === 'query-preview') {
        if (!preview) throw new TrackWorkerImportError('read-error');
        const generation = ++viewportGeneration;
        const packet = await preview.queryViewport(message.revision, message.viewport, message.showWaypoints, () => generation !== viewportGeneration);
        if (generation === viewportGeneration) scope.postMessage({ type: 'preview-map', id: message.id, packet }, transferPacket(packet));
      }
    } catch (error) { failPreview(message.id, error); }
  }
  scope.addEventListener('message', (event) => {
    if ('type' in event.data) { void handlePreview(event.data); return; }
    void importTrackFile(event.data.file, (percent) => scope.postMessage({ type: 'progress', percent }))
      .then((document) => scope.postMessage({ type: 'success', document }))
      .catch((error: unknown) => scope.postMessage({ type: 'error', code: trackImportErrorCode(error) }));
  });
}
