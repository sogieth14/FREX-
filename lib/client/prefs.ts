"use client";

import { useCallback, useEffect, useState } from "react";
import type { VoiceLang } from "@/lib/native-voice";

export interface Contact {
  name: string;
  phone: string;
}

export interface Prefs {
  name: string;
  voice: boolean;
  listen: boolean;
  speechRate: number;
  voiceLang: VoiceLang;
  largeText: boolean;
  highContrast: boolean;
  /** Vibration feedback (Android). */
  haptics?: boolean;
  simulateResponders: boolean;
  contacts: Contact[];
  /** First-run setup done (name, contacts, permissions). */
  onboarded?: boolean;
  /** Demo mode: SOS runs fully but never rings 112/767; texts are marked as a demo. */
  demoMode: boolean;
  /** The number SOS calls. */
  emergencyNumber: "112" | "767";
  practice: { completedAt?: number; bestRhythm?: number; quizScore?: number; runs: number };
  responder: { id?: string; token?: string; name?: string; role?: string; phone?: string; sharePhone?: boolean; onCall?: boolean };
}

export const DEFAULT_PREFS: Prefs = {
  name: "",
  voice: true,
  listen: true,
  speechRate: 1,
  voiceLang: "en",
  largeText: false,
  highContrast: false,
  haptics: true,
  simulateResponders: true,
  contacts: [],
  demoMode: true,
  emergencyNumber: "112",
  practice: { runs: 0 },
  responder: {},
};

const KEY = "frex.v2.prefs";
const EVENT = "frex-prefs";

export function readPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function writePrefs(update: Partial<Prefs>) {
  const next = { ...readPrefs(), ...update };
  window.localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(EVENT));
  return next;
}

/** Preferences kept on this phone only (localStorage). */
export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const sync = () => setPrefs(readPrefs());
    sync();
    setReady(true);
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const update = useCallback((patch: Partial<Prefs>) => setPrefs(writePrefs(patch)), []);
  return { prefs, update, ready };
}
