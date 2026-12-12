/**
 * Geo helpers shared by the server and the browser.
 *
 * The in-memory store indexes responders in a fixed grid of small cells
 * (the ride-hailing approach): to answer "who is within R metres" it only
 * looks at the cells that overlap the search circle, then measures exact
 * distances. Supabase mode does the same thing with PostGIS instead.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Great-circle distance in metres. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Point reached by travelling `meters` from `origin` on `bearingDeg` (0 = north). */
export function offsetPoint(origin: LatLng, meters: number, bearingDeg: number): LatLng {
  const angular = meters / EARTH_RADIUS_M;
  const bearing = toRad(bearingDeg);
  const lat1 = toRad(origin.lat);
  const lng1 = toRad(origin.lng);
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing),
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );
  return { lat: toDeg(lat2), lng: ((toDeg(lng2) + 540) % 360) - 180 };
}

/** Moves `from` toward `to` by at most `meters`. */
export function moveToward(from: LatLng, to: LatLng, meters: number): LatLng {
  const total = distanceMeters(from, to);
  if (total <= meters || total === 0) return { ...to };
  const t = meters / total;
  return { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t };
}

/**
 * Search radius ladder, GoodSAM style: start tight (city block) and widen
 * step by step up to 10 km for rural areas.
 */
export const RADIUS_LADDER_M = [500, 1_000, 2_000, 5_000, 10_000] as const;

/** Number of responders alerted at the same time. */
export const WAVE_SIZE = 3;

// ---------------------------------------------------------------------------
// Grid cells
// ---------------------------------------------------------------------------

/** Cell size in degrees of latitude (about 275 m). */
export const CELL_DEG = 0.0025;

export function cellKey(point: LatLng): string {
  const row = Math.floor((point.lat + 90) / CELL_DEG);
  const col = Math.floor((point.lng + 180) / CELL_DEG);
  return `${row}:${col}`;
}

/** Every cell key that overlaps a circle of `radiusM` around `center`. */
export function cellsAround(center: LatLng, radiusM: number): string[] {
  const latSpan = radiusM / 111_320;
  const lngSpan = radiusM / (111_320 * Math.max(0.01, Math.cos(toRad(center.lat))));
  const rowMin = Math.floor((center.lat - latSpan + 90) / CELL_DEG);
  const rowMax = Math.floor((center.lat + latSpan + 90) / CELL_DEG);
  const colMin = Math.floor((center.lng - lngSpan + 180) / CELL_DEG);
  const colMax = Math.floor((center.lng + lngSpan + 180) / CELL_DEG);
  const keys: string[] = [];
  for (let row = rowMin; row <= rowMax; row += 1) {
    for (let col = colMin; col <= colMax; col += 1) keys.push(`${row}:${col}`);
  }
  return keys;
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) return "—";
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}

/** Rough travel time: okada/walking mix in Lagos traffic, about 4 m/s. */
export function etaMinutes(meters: number): number {
  return Math.max(1, Math.round(meters / 4 / 60));
}

/** Default demo location: Yaba, Lagos. */
export const LAGOS_DEFAULT: LatLng = { lat: 6.5095, lng: 3.3711 };
