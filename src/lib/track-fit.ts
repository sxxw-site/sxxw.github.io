import { CrcCalculator, Decoder, Profile, Stream } from '@garmin/fitsdk';
import type { GpxDocument, GpxPoint } from './gpx';

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
const SEMICIRCLE_DEGREES = 180 / 2 ** 31;

export class FitImportError extends Error {
  constructor(public readonly code: 'invalid-fit' | 'no-points') {
    super(code);
    this.name = 'FitImportError';
  }
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

type TimestampMap = Map<number, Map<number, number>>;
type Crc = (bytes: Uint8Array, start: number, end: number) => number;

/**
 * The Garmin JS SDK does not decode compressed timestamp headers. Garmin's
 * protocol keeps their payload exactly as declared by the local definition
 * (usually without field 253). Convert only the header, then restore its
 * implicit timestamp in the SDK message listener. This preserves all native
 * and developer field bytes and avoids changing the local definitions.
 */
export function normalizeFitTimestamps(bytes: Uint8Array, calculateCrc: Crc): { bytes: Uint8Array; timestamps: TimestampMap } {
  type Definition = { message: number; size: number; littleEndian: boolean; timestampOffset: number | null };
  const definitions = new Map<number, Definition>();
  const ordinals = new Map<number, number>();
  const timestamps: TimestampMap = new Map();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let normalized: Uint8Array | undefined;
  let timestamp: number | null = null;
  let memberStart = 0;
  const invalid = () => { throw new FitImportError('invalid-fit'); };
  if (!bytes.length) invalid();
  while (memberStart < bytes.length) {
    if (memberStart + 12 > bytes.length) invalid();
    const headerSize = bytes[memberStart];
    if ((headerSize !== 12 && headerSize !== 14) || bytes[memberStart + 8] !== 0x2e || bytes[memberStart + 9] !== 0x46 || bytes[memberStart + 10] !== 0x49 || bytes[memberStart + 11] !== 0x54) invalid();
    const dataStart = memberStart + headerSize;
    const dataEnd = dataStart + view.getUint32(memberStart + 4, true);
    if (dataEnd + 2 > bytes.length) invalid();
    if (headerSize === 14) {
      const headerCrc = view.getUint16(memberStart + 12, true);
      if (headerCrc !== 0 && headerCrc !== calculateCrc(bytes, memberStart, memberStart + 12)) invalid();
    }
    // Validate original data before rewriting. Never repair an invalid file's CRC.
    if (view.getUint16(dataEnd, true) !== calculateCrc(bytes, memberStart, dataEnd)) invalid();
    let lastOffset = 0; // Garmin resets this offset at each chained FIT member.
    let memberChanged = false;
    let cursor = dataStart;
    while (cursor < dataEnd) {
      const recordStart = cursor;
      const header = bytes[cursor++];
      const compressed = (header & 0x80) !== 0;
      const local = compressed ? (header >> 5) & 3 : header & 0x0f;
      if (!compressed && (header & 0x40)) {
        if (cursor + 5 > dataEnd) invalid();
        const architecture = bytes[cursor + 1];
        if (architecture !== 0 && architecture !== 1) invalid();
        const littleEndian = architecture === 0;
        const message = view.getUint16(cursor + 2, littleEndian);
        const fieldCount = bytes[cursor + 4];
        cursor += 5;
        let size = 0;
        let timestampOffset: number | null = null;
        for (let index = 0; index < fieldCount; index++) {
          if (cursor + 3 > dataEnd) invalid();
          const field = bytes[cursor];
          const fieldSize = bytes[cursor + 1];
          const baseType = bytes[cursor + 2] & 0x1f;
          if (field === 253 && fieldSize === 4 && baseType === 6) timestampOffset = size;
          size += fieldSize;
          cursor += 3;
        }
        if (header & 0x20) {
          if (cursor >= dataEnd) invalid();
          const developerCount = bytes[cursor++];
          for (let index = 0; index < developerCount; index++) {
            if (cursor + 3 > dataEnd) invalid();
            size += bytes[cursor + 1];
            cursor += 3;
          }
        }
        definitions.set(local, { message, size, littleEndian, timestampOffset });
        continue;
      }
      const definition = definitions.get(local);
      if (!definition || cursor + definition.size > dataEnd) invalid();
      const current = definition!;
      const ordinal = ordinals.get(current.message) ?? 0;
      ordinals.set(current.message, ordinal + 1);
      if (compressed) {
        if (timestamp === null) invalid();
        const offset = header & 0x1f;
        timestamp = (timestamp! + ((offset - lastOffset + 32) % 32)) >>> 0;
        lastOffset = offset;
        normalized ??= bytes.slice();
        normalized[recordStart] = local;
        memberChanged = true;
        if (current.timestampOffset === null) {
          let overrides = timestamps.get(current.message);
          if (!overrides) { overrides = new Map(); timestamps.set(current.message, overrides); }
          overrides.set(ordinal, timestamp);
        }
      }
      if (current.timestampOffset !== null) {
        const explicit = view.getUint32(cursor + current.timestampOffset, current.littleEndian);
        if (explicit !== 0xffffffff) { timestamp = explicit; lastOffset = explicit & 0x1f; }
      }
      cursor += current.size;
    }
    if (memberChanged) {
      const output = normalized!;
      const outputView = new DataView(output.buffer, output.byteOffset, output.byteLength);
      outputView.setUint16(dataEnd, calculateCrc(output, memberStart, dataEnd), true);
    }
    memberStart = dataEnd + 2;
  }
  return { bytes: normalized ?? bytes, timestamps };
}

/** SDK records retain semicircle positions, but scale elevation to metres. */
export function fitRecordPoint(record: Record<string, unknown>): GpxPoint | null {
  const latitude = finiteNumber(record.positionLat);
  const longitude = finiteNumber(record.positionLong);
  if (latitude === null || longitude === null || latitude === 0x7fffffff || longitude === 0x7fffffff) return null;
  const lat = latitude * SEMICIRCLE_DEGREES;
  const lon = longitude * SEMICIRCLE_DEGREES;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const timestamp = record.timestamp instanceof Date ? record.timestamp.getTime()
    : typeof record.timestamp === 'number' ? FIT_EPOCH_MS + record.timestamp * 1000 : NaN;
  const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : undefined;
  return {
    lat, lon,
    elevation: finiteNumber(record.enhancedAltitude) ?? finiteNumber(record.altitude),
    time: Number.isFinite(timestamp) ? timestamp : null,
    ...(name ? { name } : {}),
  };
}

/** Decode in the import worker. Invalid GPS records and timer/lap boundaries split segments. */
export async function parseTrackFit(bytes: Uint8Array, filename: string): Promise<GpxDocument> {
  const segments: GpxPoint[][] = [];
  let segment: GpxPoint[] = [];
  const waypoints: GpxPoint[] = [];
  let skippedPointCount = 0;
  let name = filename.replace(/\.fit$/i, '') || 'FIT';
  const split = () => {
    if (segment.length) segments.push(segment);
    segment = [];
  };
  try {
    const normalized = normalizeFitTimestamps(bytes, CrcCalculator.calculateCRC);
    const ordinals = new Map<number, number>();
    const decoder = new Decoder(Stream.fromByteArray(normalized.bytes));
    if (!decoder.isFIT() || !decoder.checkIntegrity()) throw new FitImportError('invalid-fit');
    const { errors } = decoder.read({
      applyScaleAndOffset: true,
      convertTypesToStrings: true,
      convertDateTimesToDates: true,
      mergeHeartRates: false,
      mesgListener: (messageNumber, message) => {
        const record = message as unknown as Record<string, unknown>;
        const ordinal = ordinals.get(messageNumber) ?? 0;
        ordinals.set(messageNumber, ordinal + 1);
        const implicitTimestamp = normalized.timestamps.get(messageNumber)?.get(ordinal);
        if (implicitTimestamp !== undefined) record.timestamp = new Date(FIT_EPOCH_MS + implicitTimestamp * 1000);
        if (messageNumber === Profile.MesgNum.RECORD) {
          const point = fitRecordPoint(record);
          if (point) segment.push(point);
          else { skippedPointCount++; split(); }
        } else if (messageNumber === Profile.MesgNum.COURSE_POINT) {
          const point = fitRecordPoint(record);
          if (point) waypoints.push(point);
          else skippedPointCount++;
        } else if (messageNumber === Profile.MesgNum.COURSE && typeof record.name === 'string' && record.name.trim()) {
          name = record.name.trim();
        } else if (messageNumber === Profile.MesgNum.FILE_ID || messageNumber === Profile.MesgNum.LAP || messageNumber === Profile.MesgNum.SESSION) {
          // Each chained FIT member starts a new file, even without a prior lap/session summary.
          split();
        } else if (messageNumber === Profile.MesgNum.EVENT && (record.event === 'timer' || record.event === 0)) {
          if (['start', 'stop', 'stopAll', 'stopDisable', 'stopDisableAll', 0, 1, 4, 8, 9].includes(record.eventType as string | number)) split();
        }
      },
    });
    if (errors.length) throw new FitImportError('invalid-fit');
    split();
  } catch (error) {
    if (error instanceof FitImportError) throw error;
    // Decoder exceptions may contain raw messages. Only expose a fixed error code.
    throw new FitImportError('invalid-fit');
  }
  if (!segments.length && !waypoints.length) throw new FitImportError('no-points');
  return { name, tracks: segments.length ? [{ id: 'fit-1', name, segments }] : [], waypoints, skippedPointCount };
}
