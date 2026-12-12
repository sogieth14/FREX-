import type { LatLng } from "@/lib/geo";
import { distanceTo, FACILITY_LABELS, type Facility, type FacilityKind } from "@/lib/facilities";

/**
 * Looks up real emergency facilities from OpenStreetMap (no key needed).
 * Public Overpass servers are often busy, so every mirror is asked at once
 * and the first good answer wins; Photon (Komoot) is the backup source.
 * Brought over from the first FREX build.
 */
export const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const USER_AGENT = "FREX/2.0 (first-aid web app)";
const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { at: number; data: Facility[] }>();

interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export function buildOverpassQuery(center: LatLng, radiusM: number) {
  const around = `(around:${Math.round(radiusM)},${center.lat.toFixed(5)},${center.lng.toFixed(5)})`;
  return `[out:json][timeout:20];
(
  nwr["amenity"~"^(hospital|clinic|doctors|pharmacy|police|fire_station)$"]${around};
  nwr["healthcare"~"^(hospital|clinic|centre)$"]${around};
  nwr["emergency"="ambulance_station"]${around};
);
out center tags 150;`;
}

export function classify(tags: Record<string, string>): FacilityKind | null {
  if (tags.emergency === "ambulance_station") return "ambulance";
  const amenity = tags.amenity;
  if (amenity === "hospital" || tags.healthcare === "hospital") return "hospital";
  if (amenity === "clinic" || amenity === "doctors" || tags.healthcare === "clinic" || tags.healthcare === "centre") return "clinic";
  if (amenity === "pharmacy") return "pharmacy";
  if (amenity === "police") return "police";
  if (amenity === "fire_station") return "fire";
  return null;
}

export function parseElements(elements: OsmElement[], center: LatLng, radiusM: number): Facility[] {
  const seen = new Set<string>();
  const facilities: Facility[] = [];
  for (const element of elements) {
    const lat = element.lat ?? element.center?.lat;
    const lng = element.lon ?? element.center?.lon;
    if (lat === undefined || lng === undefined || !element.tags) continue;
    const kind = classify(element.tags);
    if (!kind) continue;
    const name = element.tags.name?.trim() || FACILITY_LABELS[kind];
    const distanceM = distanceTo(center, { lat, lng });
    if (distanceM > radiusM * 1.05) continue;
    // The same place is often mapped as both a point and a building outline.
    const key = `${name.toLowerCase()}|${lat.toFixed(3)}|${lng.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const phone = element.tags.phone || element.tags["contact:phone"];
    facilities.push({ id: `${element.type}/${element.id}`, name, kind, lat, lng, distanceM, ...(phone ? { phone } : {}) });
  }
  return facilities.sort((a, b) => a.distanceM - b.distanceM).slice(0, 60);
}

const PHOTON_QUERIES = [
  { q: "hospital", tag: "amenity:hospital" },
  { q: "clinic", tag: "amenity:clinic" },
  { q: "pharmacy", tag: "amenity:pharmacy" },
  { q: "police", tag: "amenity:police" },
  { q: "fire station", tag: "amenity:fire_station" },
];

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: { osm_type?: string; osm_id?: number; osm_key?: string; osm_value?: string; name?: string };
}

async function findWithPhoton(center: LatLng, radiusM: number, fetchImpl: typeof fetch) {
  const groups = await Promise.all(
    PHOTON_QUERIES.map(async ({ q, tag }) => {
      const params = new URLSearchParams({ q, lat: center.lat.toFixed(5), lon: center.lng.toFixed(5), limit: "40", osm_tag: tag });
      const response = await fetchImpl(`https://photon.komoot.io/api/?${params}`, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`Photon HTTP ${response.status}`);
      return ((await response.json()) as { features?: PhotonFeature[] }).features ?? [];
    }),
  );
  const elements: OsmElement[] = groups.flat().flatMap((feature) => {
    const [lng, lat] = feature.geometry?.coordinates ?? [];
    const p = feature.properties;
    if (lat === undefined || lng === undefined || !p?.osm_key || !p.osm_value) return [];
    const type = p.osm_type === "W" ? "way" : p.osm_type === "R" ? "relation" : "node";
    return [{ type, id: p.osm_id ?? 0, lat, lon: lng, tags: { [p.osm_key]: p.osm_value, ...(p.name ? { name: p.name } : {}) } }];
  });
  return parseElements(elements, center, radiusM);
}

// ------------------------------------------------------------- Geoapify

const GEOAPIFY_CATEGORIES: [string, FacilityKind][] = [
  ["service.ambulance_station", "ambulance"],
  ["emergency.ambulance_station", "ambulance"],
  ["healthcare.hospital", "hospital"],
  ["healthcare.clinic_or_praxis", "clinic"],
  ["healthcare.pharmacy", "pharmacy"],
  ["service.police", "police"],
  ["service.fire_station", "fire"],
];

interface GeoapifyFeature {
  properties?: {
    place_id?: string;
    name?: string;
    lat?: number;
    lon?: number;
    categories?: string[];
    datasource?: { raw?: Record<string, unknown> };
  };
}

export function geoapifyKind(categories: string[] = []): FacilityKind | null {
  for (const [prefix, kind] of GEOAPIFY_CATEGORIES) {
    if (categories.some((c) => c === prefix || c.startsWith(`${prefix}.`))) return kind;
  }
  return null;
}

export function parseGeoapify(features: GeoapifyFeature[], center: LatLng, radiusM: number): Facility[] {
  const seen = new Set<string>();
  const out: Facility[] = [];
  for (const f of features) {
    const p = f.properties;
    if (!p || p.lat === undefined || p.lon === undefined) continue;
    const kind = geoapifyKind(p.categories);
    if (!kind) continue;
    const name = p.name?.trim() || FACILITY_LABELS[kind];
    const distanceM = distanceTo(center, { lat: p.lat, lng: p.lon });
    if (distanceM > radiusM * 1.05) continue;
    const key = `${name.toLowerCase()}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const raw = p.datasource?.raw ?? {};
    const phone = (raw.phone ?? raw["contact:phone"]) as string | undefined;
    out.push({ id: `geoapify/${p.place_id ?? key}`, name, kind, lat: p.lat, lng: p.lon, distanceM, ...(phone ? { phone: String(phone) } : {}) });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM).slice(0, 60);
}

async function findWithGeoapify(center: LatLng, radiusM: number, apiKey: string, fetchImpl: typeof fetch) {
  const lonlat = `${center.lng.toFixed(5)},${center.lat.toFixed(5)}`;
  const params = new URLSearchParams({
    categories: GEOAPIFY_CATEGORIES.map(([c]) => c).join(","),
    filter: `circle:${lonlat},${Math.round(radiusM)}`,
    bias: `proximity:${lonlat}`,
    limit: "100",
    apiKey,
  });
  const response = await fetchImpl(`https://api.geoapify.com/v2/places?${params}`, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`Geoapify HTTP ${response.status}`);
  const body = (await response.json()) as { features?: GeoapifyFeature[] };
  return parseGeoapify(body.features ?? [], center, radiusM);
}

/** Where nearby places come from: Geoapify when its key is set, else OpenStreetMap servers. */
export function nearbySource(apiKey?: string) {
  return apiKey ? "Geoapify, OpenStreetMap contributors" : "OpenStreetMap contributors";
}

export async function findNearby(center: LatLng, radiusM: number, fetchImpl: typeof fetch = fetch, geoapifyKey = ""): Promise<Facility[]> {
  const key = `${center.lat.toFixed(3)},${center.lng.toFixed(3)},${radiusM}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;

  if (geoapifyKey) {
    try {
      const data = await findWithGeoapify(center, radiusM, geoapifyKey, fetchImpl);
      cache.set(key, { at: Date.now(), data });
      return data;
    } catch (error) {
      console.error("[nearby] Geoapify failed, using OpenStreetMap servers:", (error as Error).message);
    }
  }

  const query = buildOverpassQuery(center, radiusM);
  const controller = new AbortController();
  // Give Overpass 8 s; after that Photon answers in about a second.
  const timer = setTimeout(() => controller.abort(), 8_000);
  let data: Facility[];
  try {
    const json = await Promise.any(
      OVERPASS_MIRRORS.map(async (endpoint) => {
        const response = await fetchImpl(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": USER_AGENT },
          body: new URLSearchParams({ data: query }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
        const body = (await response.json()) as { elements?: OsmElement[] };
        if (!Array.isArray(body.elements)) throw new Error("Overpass returned no elements");
        return body;
      }),
    );
    data = parseElements(json.elements ?? [], center, radiusM);
  } catch {
    data = await findWithPhoton(center, radiusM, fetchImpl);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return data;
}
