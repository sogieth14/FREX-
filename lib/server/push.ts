import { createECDH, createPrivateKey, hkdfSync, sign, type KeyObject } from "node:crypto";
import { env } from "./env";
import type { Store } from "./store";
import type { PushSub } from "@/lib/types";

/**
 * Lock-screen alerts with the Web Push standard (VAPID), no extra packages.
 *
 * Pushes carry no payload: the phone's service worker wakes up, asks
 * /api/push/alert what is happening, and shows the notification. That avoids
 * payload encryption entirely and keeps alert details off the push services.
 *
 * Signing key: VAPID_PRIVATE_KEY (base64url, 32 bytes) if set, otherwise one
 * derived from the Supabase service key, so nothing new has to be stored.
 * Changing either key means every phone has to turn alerts on again.
 */

const b64url = (data: Buffer | string) => Buffer.from(data).toString("base64url");

let cached: { publicKey: string; key: KeyObject } | null | undefined;

export function vapid() {
  if (cached !== undefined) return cached;
  try {
    const explicit = env.vapidPrivateKey();
    const service = env.supabaseServiceKey();
    const seed = explicit
      ? Buffer.from(explicit, "base64url")
      : service
        ? Buffer.from(hkdfSync("sha256", service, "frex-vapid-v1", "web push signing key", 32))
        : null;
    if (!seed || seed.length !== 32) return (cached = null);
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(seed);
    const pub = ecdh.getPublicKey();
    const key = createPrivateKey({
      key: { kty: "EC", crv: "P-256", d: b64url(seed), x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)) },
      format: "jwk",
    });
    return (cached = { publicKey: b64url(pub), key });
  } catch (error) {
    console.error("[frex push] no signing key:", (error as Error).message);
    return (cached = null);
  }
}

/** The VAPID Authorization header for one push service. */
export function vapidHeader(endpoint: string, now = Date.now()) {
  const keys = vapid();
  if (!keys) throw new Error("Lock-screen alerts are not set up on this server.");
  const header = b64url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claims = b64url(
    JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: "https://first-responder-mu.vercel.app" }),
  );
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), { key: keys.key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${header}.${claims}.${b64url(signature)}, k=${keys.publicKey}`;
}

/** Sends one empty push. "gone" means the phone turned alerts off or the subscription expired. */
export async function sendPush(sub: PushSub): Promise<{ ok: boolean; gone: boolean; status: number }> {
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: { Authorization: vapidHeader(sub.endpoint), TTL: "120", Urgency: "high" },
    body: new Uint8Array(0),
    signal: AbortSignal.timeout(8_000),
  });
  return { ok: res.ok, gone: res.status === 404 || res.status === 410, status: res.status };
}

/** Pushes to every phone of one responder. Returns a short result for the alert record. */
export async function pushResponder(store: Store, responderId: string): Promise<string> {
  const subs = await store.listPush(responderId);
  if (!subs.length) return "no lock-screen alerts on this phone";
  const results = await Promise.all(
    subs.map(async (sub) => {
      try {
        const r = await sendPush(sub);
        if (r.gone) await store.removePush(sub.endpoint);
        return r.ok ? "sent" : `refused ${r.status}`;
      } catch (error) {
        return `error ${(error as Error).message}`;
      }
    }),
  );
  return results.join(", ");
}
