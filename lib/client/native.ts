"use client";

/**
 * Bridge to the FREX Android app (android-shell/). Inside the app, Capacitor's
 * native bridge is injected into the page and our FrexSos plugin answers; in a
 * normal browser everything here reports "not available" and the web fallbacks
 * (sms: links) are used. No Capacitor npm package is needed on the web side.
 */
type PermState = "granted" | "denied" | "prompt" | "prompt-with-rationale";
type Perms = { sms: PermState; location: PermState; phone?: PermState };

interface CapWindow {
  androidBridge?: unknown;
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: Record<string, Record<string, (opts?: unknown) => Promise<unknown>> | undefined>;
    nativePromise?: (plugin: string, method: string, opts?: unknown) => Promise<unknown>;
  };
}

const win = () => (typeof window === "undefined" ? null : (window as unknown as CapWindow));

export function isNativeApp() {
  const w = win();
  if (!w?.Capacitor) return false;
  return Boolean(w.androidBridge) || Boolean(w.Capacitor.isNativePlatform?.());
}

async function call<T>(method: string, opts: Record<string, unknown> = {}): Promise<T> {
  const cap = win()?.Capacitor;
  const viaPlugins = cap?.Plugins?.FrexSos?.[method];
  if (typeof viaPlugins === "function") return (await viaPlugins(opts)) as T;
  if (cap?.nativePromise) return (await cap.nativePromise("FrexSos", method, opts)) as T;
  throw new Error("FREX app bridge not available");
}

export async function nativePermissions(ask: boolean): Promise<Perms | null> {
  if (!isNativeApp()) return null;
  try {
    return await call<Perms>(ask ? "requestAll" : "checkAll");
  } catch {
    return null;
  }
}

/** GPS straight from the phone: works with no data. */
export async function nativeLocate(timeoutMs = 8000) {
  if (!isNativeApp()) return null;
  try {
    return await call<{ lat: number; lng: number; accuracy?: number; ageMs?: number }>("locate", { timeoutMs });
  } catch {
    return null;
  }
}

/** Sends the SOS text from the SIM to every number. No tap, no data. */
export async function nativeSendSms(phones: string[], message: string): Promise<{ sent: number; failed: string[]; error?: string } | null> {
  if (!isNativeApp()) return null;
  try {
    return await call<{ sent: number; failed: string[] }>("send", { phones, message });
  } catch (e) {
    return { sent: 0, failed: phones, error: (e as Error).message };
  }
}

/**
 * Starts the emergency call. `direct` is true when the call was placed with no
 * tap; for numbers Android treats as emergency numbers (112) Android only lets
 * apps open the dialer with the number filled in.
 */
export async function nativeCall(number: string): Promise<{ direct: boolean; emergency: boolean } | { error: string } | null> {
  if (!isNativeApp()) return null;
  try {
    return await call<{ direct: boolean; emergency: boolean }>("call", { number });
  } catch (e) {
    return { error: (e as Error).message };
  }
}