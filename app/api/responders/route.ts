import { z } from "zod";
import { toPublic } from "@/lib/server/dispatch";
import { store } from "@/lib/server/runtime";
import { LAGOS_DEFAULT } from "@/lib/geo";
import { hashToken, isValidPhone, json, newToken, normalisePhone, rateLimit, tooMany } from "@/lib/server/services";
import type { Responder } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({
  id: z.string().max(80).optional(),
  token: z.string().max(100).optional(),
  name: z.string().min(1).max(40),
  role: z.string().max(60).default("Volunteer"),
  /** Optional: a phone without a location yet still goes on call (the DEMO setting alerts it). */
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  accuracy: z.number().min(0).optional(),
  available: z.boolean(),
  phone: z.string().max(30).optional(),
  /** The responder agreed that the person they help may call them on this number. */
  sharePhone: z.boolean().default(false),
});

/**
 * Go on call / location heartbeat. First call (no id) signs the device up and
 * returns { id, token }; later calls must send both. Only a hash of the token
 * is stored.
 */
export async function POST(request: Request) {
  // Generous: judges and venue guests share one Wi-Fi address; each phone checks in about 4 times a minute.
  const limit = rateLimit(request, "responder", 300);
  if (!limit.ok) return tooMany(limit.retryAfter);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Your name is required." }, 400);
  const input = parsed.data;
  let phone: string | undefined;
  if (input.sharePhone && input.phone?.trim()) {
    phone = normalisePhone(input.phone.trim());
    if (!isValidPhone(phone)) return json({ error: "Enter your phone number like 0803 123 4567 or +234 803 123 4567." }, 400);
  }
  const s = store();

  let id = input.id;
  let token = input.token;
  let existing: Responder | null = null;
  if (id) {
    existing = await s.getResponder(id);
    if (existing && (!token || existing.tokenHash !== hashToken(token))) {
      return json({ error: "This device is not signed in as that responder." }, 403);
    }
    if (!existing && !token) id = undefined;
  }
  if (!id || !token) {
    id = `r-${crypto.randomUUID().slice(0, 8)}`;
    token = newToken();
  }
  // No location yet: keep the last real one, else a placeholder that is never used for distance.
  const located = input.lat !== undefined && input.lng !== undefined;
  const keep = !located && existing?.id === id && !existing.noLocation ? existing : null;
  const responder: Responder = {
    id,
    name: input.name.trim(),
    role: input.role.trim() || "Volunteer",
    lat: located ? input.lat! : (keep?.lat ?? LAGOS_DEFAULT.lat),
    lng: located ? input.lng! : (keep?.lng ?? LAGOS_DEFAULT.lng),
    accuracy: located ? input.accuracy : keep?.accuracy,
    ...(located || keep ? {} : { noLocation: true }),
    available: input.available,
    lastSeen: Date.now(),
    ...(phone ? { phone } : {}),
    tokenHash: hashToken(token),
    // Lock-screen alerts stay on across check-ins.
    ...(existing?.id === id && existing.push ? { push: true } : {}),
    ...(existing?.id === id && existing.pushTestAt ? { pushTestAt: existing.pushTestAt } : {}),
  };
  await s.saveResponder(responder);
  return json({ id, token, responder: toPublic(responder) });
}

/**
 * GET ?id=&token= : this responder's alerts with incident details.
 * GET (no id)     : everyone on call, for the map.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const token = url.searchParams.get("token");
  const s = store();
  if (!id) {
    const fresh = Date.now() - 2 * 60_000;
    const responders = (await s.listResponders()).filter((r) => r.available && !r.noLocation && (r.simulated || r.lastSeen > fresh));
    return json({ responders: responders.map(toPublic) });
  }
  const responder = await s.getResponder(id);
  if (!responder || !token || responder.tokenHash !== hashToken(token)) return json({ error: "Not signed in" }, 403);
  const alerts = (await s.listAlertsForResponder(id)).slice(0, 10);
  const incidents = await Promise.all(alerts.map((a) => s.getIncident(a.incidentId)));
  return json({
    responder: toPublic(responder),
    alerts: alerts.map((alert, i) => ({ alert, incident: incidents[i] })),
  });
}
