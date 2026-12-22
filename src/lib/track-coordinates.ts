/** The preview consumes WGS-84 only. An absent declaration keeps the format's default. */
const systems = new Set(['coordinatesystem', 'coordsystem', 'coordtype', 'coordinatetype', 'datum', 'crs', 'epsg', 'srid']);
const offsets = new Set(['ismarslocation', 'isgcj02', 'gcj', 'gcj02', 'isbd09', 'bd09']);
function normalize(key: string) {
  const name = key.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return /^(?:坐标|座標)(?:系|系统|系統|类型|類型)$/.test(name) ? 'coordinatesystem' : name;
}

export function isCoordinateDeclaration(key: string): boolean {
  const name = normalize(key);
  return systems.has(name) || offsets.has(name);
}

export function supportsCoordinateDeclaration(key: string, value: unknown): boolean {
  if (value == null || (typeof value === 'string' && !value.trim())) return true;
  const name = normalize(key);
  if (offsets.has(name)) {
    return value === false || value === 0 || (typeof value === 'string' && /^(?:0(?:\.0+)?|false|no|n)$/i.test(value.trim()));
  }
  if (!systems.has(name)) return true;
  // GeoJSON's named CRS object is also found on ordinary JSON wrappers.
  if (name === 'crs' && typeof value === 'object' && 'properties' in value) {
    const properties = value.properties;
    if (!properties || typeof properties !== 'object' || !('name' in properties)) return false;
    value = properties.name;
  }
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  const crs = String(value).trim();
  // Datum also labels calendar dates in localized exports. Check for
  // rollover so an invalid date is not an exception to declaration checks.
  if (name === 'datum' && /^\d{4}-\d{2}-\d{2}$/.test(crs)) {
    const date = new Date(crs);
    return Number.isFinite(date.getTime()) && date.toISOString().startsWith(crs);
  }
  return /^(?:4326|wgs[ _-]?(?:19)?84|epsg[ _:-]?4326|(?:ogc[:_-]?)?crs:?84)$/i.test(crs)
    || /^(?:urn:(?:x-)?ogc:def:crs:)?epsg(?::[0-9.]*)?:4326$/i.test(crs)
    || /^(?:https?:\/\/www\.opengis\.net\/def\/crs\/)?epsg\/(?:[^/]+\/)?4326$/i.test(crs)
    || /^urn:(?:x-)?ogc:def:crs:ogc:(?:[0-9.]*:)?crs:?84$/i.test(crs);
}
