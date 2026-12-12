"use client";

import { useEffect, useRef, useState } from "react";
import { LAGOS_DEFAULT } from "@/lib/geo";
import type { PublicConfig } from "@/lib/types";

let configPromise: Promise<PublicConfig> | null = null;
export function getConfig(): Promise<PublicConfig> {
  configPromise ??= fetch("/api/config", { cache: "no-store" })
    .then((r) => r.json() as Promise<PublicConfig>)
    .catch(() => {
      configPromise = null;
      return {
        realtime: "sse",
        store: "memory",
        integrations: { ai: false, transcription: false, sms: false, supabase: false },
        model: "demo",
        alertTimeoutMs: 30_000,
        hostedWithoutDatabase: false,
      } as PublicConfig;
    });
  return configPromise;
}

export function useConfig() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  useEffect(() => {
    void getConfig().then(setConfig);
  }, []);
  return config;
}

export type LiveState = "connecting" | "live" | "polling";

/**
 * Calls `onChange` whenever dispatch data changes on the server, in real time:
 *  - laptop / tunnel: Server-Sent Events from /api/stream
 *  - Vercel + Supabase: Supabase Realtime (postgres changes)
 * Falls back to polling every 4 s if neither connects. `onChange` should
 * refetch what the page shows; it is throttled.
 */
export function useLive(onChange: () => void, enabled = true): LiveState {
  const [state, setState] = useState<LiveState>("connecting");
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    if (!enabled) return;
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const fire = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        if (!closed) cb.current();
      }, 120);
    };
    const poll = setInterval(() => fire(), 4_000);
    let teardown = () => undefined as void;

    void getConfig().then(async (config) => {
      if (closed) return;
      if (config.realtime === "supabase" && config.supabaseUrl && config.supabaseAnonKey) {
        const { createClient } = await import("@supabase/supabase-js");
        if (closed) return;
        const client = createClient(config.supabaseUrl, config.supabaseAnonKey, { auth: { persistSession: false } });
        const channel = client
          .channel(`frex-${Math.random().toString(36).slice(2)}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "frex_incidents" }, fire)
          .on("postgres_changes", { event: "*", schema: "public", table: "frex_alerts" }, fire)
          .on("postgres_changes", { event: "*", schema: "public", table: "frex_responders" }, fire)
          .subscribe((status) => setState(status === "SUBSCRIBED" ? "live" : "polling"));
        teardown = () => void client.removeChannel(channel);
      } else {
        const source = new EventSource("/api/stream");
        source.onopen = () => setState("live");
        source.onmessage = fire;
        source.onerror = () => setState("polling");
        teardown = () => source.close();
      }
    });

    return () => {
      closed = true;
      clearInterval(poll);
      if (timer) clearTimeout(timer);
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

export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw Object.assign(new Error(data.error ?? `HTTP ${response.status}`), { status: response.status, data });
  return data;
}
