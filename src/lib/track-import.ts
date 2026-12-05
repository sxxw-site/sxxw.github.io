import type { GpxDocument } from './gpx';
import type { TrackImportWorkerResponse } from './track-import.worker';
import type { OpenTrackPreview, PreviewRequest, PreviewResponse, TrackMapPacket, TrackPreviewSession, TrackSelection, TrackView, TrackViewport } from './track-preview-types';

export type TrackImportOperation = { promise: Promise<GpxDocument>; cancel: () => void };

export class TrackFileImportError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = 'TrackFileImportError';
  }
}

function abortedImport() {
  const error = new Error('Track request cancelled');
  error.name = 'AbortError';
  return error;
}

/** Full source data stays in this worker until the session is explicitly disposed. */
export function openTrackPreview(file: File, onProgress: (percent: number) => void): OpenTrackPreview {
  let worker: Worker | null = null;
  let disposed = false;
  let opened = false;
  let sequence = 1;
  let deliveredRevision = 0;
  type Pending = { kind: 'open' | 'select' | 'map'; resolve(value: unknown): void; reject(error: Error): void };
  const pending = new Map<number, Pending>();
  const progress = (value: number) => { try { onProgress(value); } catch { /* UI callback failures cannot leak a worker. */ } };
  const stop = (error: Error) => {
    if (disposed) return;
    disposed = true;
    worker?.terminate(); worker = null;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  };
  const cancelKind = (kind: Pending['kind']) => {
    for (const [id, request] of pending) if (request.kind === kind) {
      pending.delete(id); request.reject(abortedImport());
    }
  };
  const send = <T,>(kind: 'select' | 'map', request: Omit<Extract<PreviewRequest, { type: 'select-preview' }>, 'id'> | Omit<Extract<PreviewRequest, { type: 'query-preview' }>, 'id'>): Promise<T> => {
    if (disposed || !worker) return Promise.reject(abortedImport());
    cancelKind(kind);
    const id = ++sequence;
    return new Promise<T>((resolve, reject) => {
      pending.set(id, { kind, resolve: value => resolve(value as T), reject });
      try { worker!.postMessage({ ...request, id }); }
      catch { pending.delete(id); reject(new TrackFileImportError('read-error')); }
    });
  };
  const promise = new Promise<TrackPreviewSession>((resolve, reject) => {
    pending.set(1, { kind: 'open', resolve: value => resolve(value as TrackPreviewSession), reject });
    try {
      progress(0);
      worker = new Worker(new URL('./track-import.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<PreviewResponse>) => {
        if (disposed) return;
        const message = event.data;
        if (message.type === 'preview-progress') {
          if (!opened && Number.isFinite(message.percent)) progress(Math.max(0, Math.min(99, message.percent)));
          return;
        }
        const request = pending.get(message.id);
        if (!request) return;
        pending.delete(message.id);
        if (message.type === 'preview-error') {
          const error = message.code === 'cancelled' ? abortedImport() : new TrackFileImportError(message.code);
          request.reject(error);
          if (!opened) stop(error);
        } else if (message.type === 'preview-opened') {
          opened = true;
          deliveredRevision = message.view.revision;
          const session: TrackPreviewSession = {
            metadata: message.metadata,
            initialView: message.view,
            select: (selection: TrackSelection) => send<TrackView>('select', { type: 'select-preview', selection, retainedRevision: deliveredRevision }),
            cancelSelection() {
              cancelKind('select');
              if (!disposed) worker?.postMessage({ type: 'cancel-selection', retainedRevision: deliveredRevision } satisfies PreviewRequest);
            },
            queryViewport: (revision: number, viewport: TrackViewport, showWaypoints: boolean) => send<TrackMapPacket>('map', { type: 'query-preview', revision, viewport, showWaypoints }),
            dispose: () => stop(abortedImport()),
          };
          progress(100); request.resolve(session);
        } else if (message.type === 'preview-selected') {
          deliveredRevision = message.view.revision;
          request.resolve(message.view);
        }
        else if (message.type === 'preview-map') request.resolve(message.packet);
      };
      worker.onerror = event => { event.preventDefault(); stop(new TrackFileImportError('read-error')); };
      worker.onmessageerror = () => stop(new TrackFileImportError('read-error'));
      worker.postMessage({ type: 'open-preview', id: 1, file } satisfies PreviewRequest);
    } catch { stop(new TrackFileImportError('read-error')); }
  });
  return { promise, cancel: () => { if (!opened) stop(abortedImport()); } };
}

/** Each import owns its worker, so cancellation also stops synchronous decoders. */
export function createTrackImport(file: File, onProgress: (percent: number) => void): TrackImportOperation {
  let worker: Worker | null = null;
  let settled = false;
  let rejectImport: (reason: Error) => void = () => {};
  const cleanup = () => {
    worker?.terminate();
    worker = null;
  };
  const progress = (percent: number) => {
    // A UI callback must not prevent worker cleanup or promise settlement.
    try { onProgress(percent); } catch { /* The caller owns its UI errors. */ }
  };
  const promise = new Promise<GpxDocument>((resolve, reject) => {
    rejectImport = reject;
    const fail = (code: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new TrackFileImportError(code));
    };
    try {
      progress(0);
      worker = new Worker(new URL('./track-import.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<TrackImportWorkerResponse>) => {
        if (settled) return;
        const message = event.data;
        if (message.type === 'progress') {
          if (Number.isFinite(message.percent)) progress(Math.max(0, Math.min(99, message.percent)));
        } else if (message.type === 'success') {
          settled = true;
          cleanup();
          progress(100);
          resolve(message.document);
        } else if (message.type === 'error') fail(message.code);
      };
      worker.onerror = (event) => { event.preventDefault(); fail('read-error'); };
      worker.onmessageerror = () => fail('read-error');
      worker.postMessage({ file });
    } catch {
      fail('read-error');
    }
  });
  return {
    promise,
    cancel() {
      if (settled) return;
      settled = true;
      cleanup();
      const error = new Error('Track import cancelled');
      error.name = 'AbortError';
      rejectImport(error);
    },
  };
}
