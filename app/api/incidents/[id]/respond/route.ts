import { z } from "zod";
import { respond } from "@/lib/server/dispatch";
import { store, withLock } from "@/lib/server/runtime";
import { hashToken, json } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({
  responderId: z.string().min(1).max(80),
  token: z.string().min(10).max(100),
  action: z.enum(["accept", "decline", "cancel", "arrived"]),
});

/** A responder accepts or declines. Needs the device token issued at sign-up. */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request" }, 400);
  const s = store();
  const responder = await s.getResponder(parsed.data.responderId);
  if (!responder || responder.simulated || responder.tokenHash !== hashToken(parsed.data.token)) {
    return json({ error: "This device is not signed in as that responder." }, 403);
  }
  const error = await withLock(params.id, () => respond(s, params.id, parsed.data.responderId, parsed.data.action));
  return error ? json({ error }, 409) : json({ ok: true });
}
