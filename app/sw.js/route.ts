/**
 * The service worker, served at /sw.js so it controls the whole app.
 * Generated at build time so every deploy gets a new cache name and old
 * caches are cleared.
 *
 * What it does:
 * - On install it saves every page FREX needs in an emergency, plus the
 *   script and style files each page uses, so the app opens with no data.
 * - Pages: network first (fresh when online), saved copy when offline.
 * - Built files (/_next/static), icons, voice clips: saved copy first.
 * - Map tiles: saved as you look at them, so places you have seen still show.
 * - Live services (AI, responder alerts, nearby search) are never cached.
 */
import { PUSH_WORKER } from "@/lib/push-worker";

export const dynamic = "force-static";

const VERSION = `frex-${process.env.VERCEL_DEPLOYMENT_ID ?? ""}${Date.now().toString(36)}`;

const PAGES = ["/", "/sos", "/setup", "/emergency", "/other", "/practice", "/academy", "/settings", "/nearby", "/responder", "/voice"];
const FILES = [
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/logo.svg",
  "/app-icon.svg",
];

const source = `
const VERSION = ${JSON.stringify(VERSION)};
const SHELL = VERSION + "-shell";
const RUNTIME = VERSION + "-runtime";
const TILES = "frex-tiles";
const VIDEOS = "frex-academy-videos";
const PAGES = ${JSON.stringify(PAGES)};
const FILES = ${JSON.stringify(FILES)};

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await cache.addAll(FILES).catch(() => {});
    const assets = new Set();
    for (const page of PAGES) {
      try {
        const res = await fetch(page, { cache: "no-store" });
        if (!res.ok) continue;
        await cache.put(page, res.clone());
        const html = await res.text();
        for (const m of html.matchAll(/\\/_next\\/static\\/[^"'\\s)]+/g)) assets.add(m[0].replace(/\\\\u0026/g, "&"));
      } catch (e) {}
    }
    await Promise.all([...assets].map((a) => cache.add(a).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== SHELL && key !== RUNTIME && key !== TILES && key !== VIDEOS) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "cache-urls" && Array.isArray(data.urls)) {
    event.waitUntil((async () => {
      const cache = await caches.open(data.cache === "videos" ? VIDEOS : RUNTIME);
      let done = 0;
      for (const url of data.urls) {
        try { if (!(await cache.match(url))) await cache.add(url); } catch (e) {}
        done++;
      }
      const all = await self.clients.matchAll();
      all.forEach((c) => c.postMessage({ type: "cache-urls-done", done, total: data.urls.length }));
    })());
  }
});

async function fromCache(request) {
  const hit = await caches.match(request, { ignoreVary: true });
  if (hit) return hit;
  const url = new URL(request.url);
  return caches.match(url.pathname, { ignoreSearch: true, ignoreVary: true });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.hostname === "tile.openstreetmap.org") {
    event.respondWith((async () => {
      const cache = await caches.open(TILES);
      const hit = await cache.match(request);
      if (hit) return hit;
      try {
        const res = await fetch(request);
        if (res.ok || res.type === "opaque") cache.put(request, res.clone());
        return res;
      } catch (e) {
        return new Response("", { status: 504 });
      }
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Academy demo videos: saved on first play (kept across updates), with byte ranges served from the saved copy.
  if (url.pathname.startsWith("/academy/videos/")) {
    event.respondWith((async () => {
      let full = await caches.match(url.pathname);
      if (!full) {
        try {
          const res = await fetch(url.pathname);
          if (!res.ok) return res;
          await (await caches.open(VIDEOS)).put(url.pathname, res.clone());
          full = res;
        } catch (e) {
          return new Response("", { status: 504 });
        }
      }
      const range = request.headers.get("range");
      if (!range) return full;
      const buf = await full.arrayBuffer();
      const parts = range.replace("bytes=", "").split("-");
      const start = parts[0] ? Number(parts[0]) : 0;
      const end = parts[1] ? Math.min(Number(parts[1]), buf.byteLength - 1) : buf.byteLength - 1;
      return new Response(buf.slice(start, end + 1), {
        status: 206,
        headers: { "Content-Type": "video/mp4", "Content-Range": "bytes " + start + "-" + end + "/" + buf.byteLength, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" },
      });
    })());
    return;
  }

  // Saved first: built files, icons, the native-language voice clips.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/api/voice/") || url.pathname.startsWith("/voice/") || FILES.includes(url.pathname)) {
    event.respondWith((async () => {
      const hit = await caches.match(request, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok) (await caches.open(RUNTIME)).put(request, res.clone());
      return res;
    })());
    return;
  }

  // Live services stay live.
  if (url.pathname.startsWith("/api/")) return;

  // In-app tab switches (Next.js RSC data and prefetches) go straight to the network, untouched.
  // Re-sending them through the worker made iPhones show the wrong page and jump back.
  if (request.headers.get("RSC") === "1" || request.headers.get("Next-Router-Prefetch") || url.searchParams.has("_rsc")) return;

  // Full page loads: network first, the saved copy of that same page when offline.
  if (request.mode !== "navigate") return;
  event.respondWith((async () => {
    try {
      const res = await fetch(request);
      if (res.ok && !res.redirected) (await caches.open(SHELL)).put(url.pathname, res.clone());
      return res;
    } catch (e) {
      return (await fromCache(request)) || new Response("You are offline and this page is not saved yet. Open FREX home and press SOS.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
  })());
});
` + PUSH_WORKER;

export function GET() {
  return new Response(source, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
