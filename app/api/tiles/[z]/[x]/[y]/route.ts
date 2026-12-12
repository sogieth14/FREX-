import { env } from "@/lib/server/env";

export const runtime = "nodejs";

/**
 * GET /api/tiles/{z}/{x}/{y}: a dark Geoapify map tile (retina), fetched on
 * the server so the API key never reaches the browser. 404 when no key is
 * set; the map then uses OpenStreetMap tiles instead.
 */
export async function GET(_request: Request, { params }: { params: { z: string; x: string; y: string } }) {
  const key = env.geoapifyKey();
  if (!key) return new Response("Map tiles not configured", { status: 404 });
  const z = Number(params.z);
  const x = Number(params.x);
  const y = Number(params.y.replace(/\.png$/, ""));
  const max = 2 ** z;
  if (![z, x, y].every(Number.isInteger) || z < 0 || z > 20 || x < 0 || y < 0 || x >= max || y >= max) {
    return new Response("Bad tile", { status: 400 });
  }
  try {
    const upstream = await fetch(`https://maps.geoapify.com/v1/tile/dark-matter/${z}/${x}/${y}@2x.png?apiKey=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!upstream.ok) return new Response("Tile unavailable", { status: 502 });
    return new Response(await upstream.arrayBuffer(), {
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") || "image/png",
        "Cache-Control": "public, max-age=604800, s-maxage=2592000, immutable",
      },
    });
  } catch {
    return new Response("Tile unavailable", { status: 502 });
  }
}
