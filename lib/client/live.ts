"use client";

import { useEffect, useRef, useState } from "react";
import { LAGOS_DEFAULT } from "@/lib/geo";
import type { PublicConfig } from "@/lib/types";

let configPromise: Promise<PublicConfig> | null = null;
/** True when the last /api/config request failed (weak or no network): callers retry later. */
let configFailed = false;
export function getConfig(): Promise<PublicConfig> {
  configPromise ??= fetchWithTimeout("/api/config", { cache: "no-store" }, 8_000)
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      configFailed = false;
      return r.json() as Promise<PublicConfig>;
    })
    .catch(() => {
      configPromise = null;
      configFailed = true;
      return {
        realtime: "sse",
        store: "memory",
        integrations: { ai: false, transcription: false, sms: false, supabase: false },
        model: "demo",
        alertTimeoutMs: 30_000,
        hostedWithoutDatabase: false,
        demoAlertAll: false,
      } as PublicConfig;
    });
  return configPromise;
}

/** fetch that gives up after `ms`, so a request on a weak network never hangs the page. */
export function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 10_000): Promise<Response> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), ms);
  return fetch(url, { ...init, ...(controller ? { signal: controller.signal } : {}) }).finally(() => clearTimeout(timer));
}

export function useConfig() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  useEffect(() => {
    void getConfig().then(setConfig);
  }, []);
  return config;
}

/**
 * live: realtime connection open (changes arrive instantly).
 * polling: realtime is down, but checking the server every few seconds works.
 * connecting: nothing has worked yet.  offline: the last checks failed; retrying.
 */
export type LiveState = "connecting" | "live" | "polling" | "offline";

const POLL_MS = 4_000;
/** Data counts as fresh this long after the last good check. */
const FRESH_MS = 15_000;

/**
 * Calls `onChange` whenever dispatch data changes on the server, in real time:
 *  - laptop / tunnel: Server-Sent Events from /api/stream
 *  - Vercel + Supabase: Supabase Realtime (postgres changes)
 * and also polls every 4 s whatever happens, so a phone whose realtime
 * connection fails (weak network, a browser that blocks websockets) still gets
 * alerts. A dropped realtime connection is re-made with backoff, and straight
 * away when the network comes back or the page returns to the screen.
 *
 * `onChange` should refetch what the page shows and return false (or throw)
 * when that failed; it never runs twice at once.
 */
export function useLive(onChange: () => unknown, enabled = true): LiveState {
  const [state, setState] = useState<LiveState>("connecting");
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    if (!enabled) return;
    let closed = false;
    let realtime = false;
    let lastOk = 0;
    let everOk = false;
    let failures = 0;

    const update = () => {
      if (closed) return;
      const online = typeof navigator === "undefined" || navigator.onLine !== false;
      const fresh = Date.now() - lastOk < FRESH_MS;
      setState(
        realtime && fresh ? "live" : fresh ? "polling" : !online || (everOk && failures > 0) || failures >= 3 ? "offline" : realtime ? "live" : "connecting",
      );
    };

    // Throttled, never overlapping refetch.
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    let again = false;
    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const result = await cb.current();
        if (result === false) throw new Error("refresh failed");
        lastOk = Date.now();
        everOk = true;
        failures = 0;
      } catch {
        failures += 1;
      } finally {
        running = false;
        update();
        if (again && !closed) {
          again = false;
          fire();
        }
      }
    };
    const fire = () => {
      if (timer || closed) return;
      timer = setTimeout(() => {
        timer = null;
        if (!closed) void run();
      }, 120);
    };
    const poll = setInterval(fire, POLL_MS);
    const status = setInterval(update, 2_000);

    // --- realtime, re-made after any drop ---
    let teardown = () => undefined as void;
    let retry = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleConnect = () => {
      if (retryTimer || closed) return;
      const delay = Math.min(15_000, 1_000 * 2 ** retry++);
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void connect();
      }, delay);
    };
    type SupaClient = import("@supabase/supabase-js").SupabaseClient;
    let client: SupaClient | null = null;
    let channel: ReturnType<SupaClient["channel"]> | null = null;

    const connect = async () => {
      if (closed) return;
      const config = await getConfig();
      if (closed) return;
      if (configFailed) return scheduleConnect();
      teardown();
      teardown = () => undefined;
      if (config.realtime === "supabase" && config.supabaseUrl && config.supabaseAnonKey) {
        try {
          const { createClient } = await import("@supabase/supabase-js");
          if (closed) return;
          client ??= createClient(config.supabaseUrl, config.supabaseAnonKey, {
            auth: { persistSession: false, autoRefreshToken: false },
            realtime: { heartbeatIntervalMs: 15_000, timeout: 10_000 },
          });
          const c = client;
          const ch = c
            .channel(`frex-${Math.random().toString(36).slice(2)}`)
            .on("postgres_changes", { event: "*", schema: "public", table: "frex_incidents" }, fire)
            .on("postgres_changes", { event: "*", schema: "public", table: "frex_alerts" }, fire)
            .on("postgres_changes", { event: "*", schema: "public", table: "frex_responders" }, fire);
          channel = ch;
          ch.subscribe((s) => {
            if (closed || channel !== ch) return;
            if (s === "SUBSCRIBED") {
              retry = 0;
              realtime = true;
              fire();
            } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
              realtime = false;
              channel = null;
              void c.removeChannel(ch).catch(() => undefined);
              scheduleConnect();
            }
            update();
          });
          teardown = () => {
            realtime = false;
            if (channel === ch) channel = null;
            void c.removeChannel(ch).catch(() => undefined);
          };
        } catch {
          realtime = false;
          scheduleConnect();
        }
      } else if (typeof EventSource !== "undefined") {
        const source = new EventSource("/api/stream");
        source.onopen = () => {
          retry = 0;
          realtime = true;
          fire();
          update();
        };
        source.onmessage = fire;
        source.onerror = () => {
          realtime = false;
          update();
          // The browser retries by itself unless it gave up.
          if (source.readyState === EventSource.CLOSED) {
            source.close();
            scheduleConnect();
          }
        };
        teardown = () => {
          realtime = false;
          source.close();
        };
      }
    };
    void connect();
    fire();

    // Network back, or the page back on screen: check now, and re-make realtime if it dropped.
    const wake = () => {
      if (closed) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      fire();
      if (!realtime) {
        retry = 0;
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = null;
        void connect();
      }
    };
    window.addEventListener("online", wake);
    window.addEventListener("offline", update);
    window.addEventListener("focus", wake);
    document.addEventListener("visibilitychange", wake);

    return () => {
      closed = true;
      clearInterval(poll);
      clearInterval(status);
      if (timer) clearTimeout(timer);
      if (retryTimer) clearTimeout(retryTimer);
      window.removeEventListener("online", wake);
      window.removeEventListener("offline", update);
      window.removeEventListener("focus", wake);
      document.removeEventListener("visibilitychange", wake);
      teardown();
    };
  }, [enabled]);

  return state;
}

export interface Fix {
  lat: number;
  lng: number;
  accuracy?: number;
  /** True when we fell back to the Lagos demo location. */
  approximate: boolean;
}

/** One location fix, falling back to Yaba, Lagos after 8 s or on refusal. */
export function getLocation(timeoutMs = 8_000): Promise<Fix> {
  return new Promise((resolve) => {
    const fallback = () => resolve({ ...LAGOS_DEFAULT, approximate: true });
    if (typeof navigator === "undefined" || !navigator.geolocation) return fallback();
    const guard = setTimeout(fallback, timeoutMs);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(guard);
        resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, approximate: false });
      },
      () => {
        clearTimeout(guard);
        fallback();
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
    );
  });
}

export async function postJson<T>(url: string, body: unknown, timeoutMs = 15_000): Promise<T> {
  const response = await fetchWithTimeout(
    url,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    timeoutMs,
  ).catch((e: Error) => {
    throw new Error(e.name === "AbortError" ? "The network is slow. Trying again…" : "No connection. Trying again…");
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw Object.assign(new Error(data.error ?? `HTTP ${response.status}`), { status: response.status, data });
  return data;
}
