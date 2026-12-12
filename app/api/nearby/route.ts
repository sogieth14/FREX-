import { env } from "@/lib/server/env";
import { findNearby, nearbySource } from "@/lib/server/nearby";
import { json, rateLimit, tooMany } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/nearby?lat=6.5&lng=3.37&radius=3000
 * Real hospitals, clinics, pharmacies, police, fire and ambulance stations
 * from OpenStreetMap within `radius` metres (500 to 10000, default 3000).
 */
export async function GET(request: Request) {
  const limit = rateLimit(request, "nearby", 30);
  if (!limit.ok) return tooMany(limit.retryAfter);

  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!url.searchParams.get("lat") || !url.searchParams.get("lng") || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ error: "lat and lng are required." }, 400);
  }
  const radius = Number(url.searchParams.get("radius") ?? 3000);
  const radiusM = Math.min(10_000, Math.max(500, Number.isFinite(radius) ? radius : 3000));

  try {
    const key = env.geoapifyKey();
    const facilities = await findNearby({ lat, lng }, radiusM, fetch, key);
    return json({ radius: radiusM, facilities, source: nearbySource(key) });
  } catch (error) {
    console.error("[nearby]", (error as Error).message);
    return json({ error: "Map data is unavailable right now.", facilities: [] }, 502);
  }
}
