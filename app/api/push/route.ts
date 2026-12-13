import { z } from "zod";
import { pushResponder, vapid } from "@/lib/server/push";
import { store } from "@/lib/server/runtime";
import { hashToken, json, rateLimit, tooMany } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The public key phones need to subscribe to lock-screen alerts. */
export function GET() {
  return json({ publicKey: vapid()?.publicKey ?? null });
}

const Body = z.object({
  id: z.string().max(80),
  token: z.string().max(100),
  action: z.enum(["subscribe", "test", "off"]).default("subscribe"),
  subscription: z
    .object({
      endpoint: z.string().url().max(1000),
      keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }).partial().optional(),
    })
    .optional(),
});

/**
 * subscribe: save this phone's push subscription; the responder then stays
 *            on call with the screen locked.
 * test:      send one alert a few seconds from now, so they can lock the phone first.
 * off:       stop lock-screen alerts for this responder.
 */
export async function POST(request: Request) {
  const limit = rateLimit(request, "push", 120);
  if (!limit.ok) return tooMany(limit.retryAfter);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Bad request" }, 400);
  const { id, token, action, subscription } = parsed.data;
  if (!vapid()) return json({ error: "Lock-screen alerts are not set up on this server." }, 503);
  const s = store();
  const responder = await s.getResponder(id);
  if (!responder || responder.tokenHash !== hashToken(token)) return json({ error: "Go on call first." }, 403);

  if (action === "subscribe") {
    if (!subscription) return json({ error: "No subscription" }, 400);
    try {
      await s.savePush(id, subscription);
    } catch (error) {
      console.error("[frex push]", (error as Error).message);
      return json({ error: "Lock-screen alerts need one more database step (frex_push table)." }, 503);
    }
    await s.saveResponder({ ...responder, push: true });
    return json({ ok: true });
  }
  if (action === "off") {
    for (const sub of await s.listPush(id)) await s.removePush(sub.endpoint);
    await s.saveResponder({ ...responder, push: false });
    return json({ ok: true });
  }
  await s.saveResponder({ ...responder, pushTestAt: Date.now() });
  await new Promise((r) => setTimeout(r, 5_000));
  return json({ ok: true, result: await pushResponder(s, id) });
}
