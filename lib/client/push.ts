"use client";

import { postJson } from "./live";

/** Lock-screen alerts on this phone. */
export type PushState = "checking" | "on" | "off" | "denied" | "needs-install" | "unsupported" | "not-ready" | "error";

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function pushSupport(): "ok" | "needs-install" | "unsupported" {
  if (typeof window === "undefined") return "unsupported";
  const ok = "serviceWorker" in navigator && "PushManager" in window && typeof Notification !== "undefined";
  if (ok) return "ok";
  return isIos() && !isStandalone() ? "needs-install" : "unsupported";
}

function keyBytes(b64url: string) {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array) {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

/**
 * Turns lock-screen alerts on for this responder. With `ask`, shows the
 * permission prompt: call it straight from a tap (iPhone requires that).
 */
export async function enablePush(id: string, token: string, ask: boolean): Promise<PushState> {
  const support = pushSupport();
  if (support !== "ok") return support;
  let permission = Notification.permission;
  if (permission === "default" && ask) permission = await Notification.requestPermission();
  if (permission === "denied") return "denied";
  if (permission !== "granted") return "off";
  const { publicKey } = (await (await fetch("/api/push", { cache: "no-store" })).json()) as { publicKey: string | null };
  if (!publicKey) return "unsupported";
  const key = keyBytes(publicKey);
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((r) => setTimeout(() => r(null), 8_000)),
  ]);
  if (!reg) return "not-ready";
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await postJson("/api/push", { id, token, action: "subscribe", subscription: sub.toJSON() });
  return "on";
}

export async function sendTestPush(id: string, token: string) {
  return postJson<{ ok: boolean; result: string }>("/api/push", { id, token, action: "test" });
}

/** Clears FREX alerts from the lock screen (the open app takes over). */
export async function clearAlertNotifications() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    for (const n of (await reg?.getNotifications()) ?? []) n.close();
  } catch {
    /* nothing to clear */
  }
}

/** Calls `cb` whenever a lock-screen alert reaches this phone while FREX is open. Returns a stop function. */
export function onPushArrived(cb: (data: { tag?: string; title?: string; at?: number }) => void) {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return () => undefined;
  const handler = (e: MessageEvent) => {
    if (e.data?.type === "frex-push") cb(e.data);
  };
  navigator.serviceWorker.addEventListener("message", handler);
  return () => navigator.serviceWorker.removeEventListener("message", handler);
}
