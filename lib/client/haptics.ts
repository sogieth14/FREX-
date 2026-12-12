"use client";

/**
 * Haptics, by meaning rather than raw pattern, so the feel stays consistent.
 * - FREX Android app: the phone's vibration motor through the FrexSos plugin
 *   (Android WebView ignores navigator.vibrate, so the native call is needed).
 * - Android browsers: navigator.vibrate.
 * - iPhone (Safari and home-screen app): no vibration API exists, so nothing happens.
 * Turned off by the "Vibration" switch in Settings (prefs.haptics).
 */
import { isNativeApp } from "./native";
import { readPrefs } from "./prefs";

export type Haptic =
  | "tap" // small confirm: a choice, a placed step
  | "select" // a clear choice: Me / Someone else
  | "tick" // countdown second
  | "beat" // one CPR compression
  | "step" // step done, next step
  | "success" // right answer, lesson done, text sent
  | "error" // wrong answer, something failed
  | "sos" // SOS pressed
  | "alert" // urgent: who needs help, a responder alert
  | "arrived"; // a responder accepted

const PATTERNS: Record<Haptic, number | number[]> = {
  tap: 12,
  select: 30,
  tick: 8,
  beat: 22,
  step: 25,
  success: [18, 60, 28],
  error: [45, 70, 45],
  sos: [70, 50, 160],
  alert: [200, 100, 200],
  arrived: [40, 80, 40, 80, 120],
};

let nativeBroken = false;

export function hapticsEnabled() {
  try {
    return readPrefs().haptics !== false;
  } catch {
    return true;
  }
}

/** Play a raw pattern (ms on/off). Prefer haptic(kind). */
export function vibratePattern(pattern: number | number[], force = false) {
  if (typeof window === "undefined" || (!force && !hapticsEnabled())) return;
  const arr = Array.isArray(pattern) ? pattern : [pattern];
  if (isNativeApp() && !nativeBroken) {
    const cap = (window as unknown as { Capacitor?: { Plugins?: Record<string, Record<string, (o: unknown) => Promise<unknown>> | undefined> } }).Capacitor;
    const fn = cap?.Plugins?.FrexSos?.haptic;
    if (typeof fn === "function") {
      fn({ pattern: arr }).catch(() => {
        nativeBroken = true; // an older app without the method: use the web API from now on
        tryWeb(arr);
      });
      return;
    }
  }
  tryWeb(arr);
}

function tryWeb(arr: number[]) {
  try {
    navigator.vibrate?.(arr);
  } catch {
    /* not supported */
  }
}

export function haptic(kind: Haptic) {
  vibratePattern(PATTERNS[kind]);
}

/** True where this device can vibrate at all (false on iPhone). */
export function canVibrate() {
  if (typeof window === "undefined") return false;
  return isNativeApp() || typeof navigator.vibrate === "function";
}
