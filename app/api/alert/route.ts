import { z } from "zod";
import { alertMessage, isValidPhone, json, normalisePhone, rateLimit, sendSms, smsConfigured, tooMany } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({
  reporterName: z.string().max(60).optional(),
  contacts: z.array(z.object({ name: z.string().max(60), phone: z.string().min(5).max(24) })).min(1).max(5),
  condition: z.string().max(300).optional(),
  severity: z.string().max(20).optional(),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullable().optional(),
  trackUrl: z.string().url().max(300).optional(),
});

/**
 * Texts the user's emergency contacts via Twilio. Without Twilio keys it
 * returns 503 { configured: false, message } so the phone's own SMS app can
 * send the same text instead.
 */
export async function POST(request: Request) {
  const limit = rateLimit(request, "alert", 3);
  if (!limit.ok) return tooMany(limit.retryAfter);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, error: "Invalid alert request." }, 400);
  const message = alertMessage(parsed.data);
  if (!smsConfigured()) return json({ ok: false, configured: false, message }, 503);

  const results = await Promise.all(
    parsed.data.contacts.map(async (contact) => {
      const phone = normalisePhone(contact.phone);
      if (!isValidPhone(phone)) return { name: contact.name, ok: false, error: "Invalid phone number" };
      try {
        await sendSms(phone, message);
        return { name: contact.name, ok: true };
      } catch (error) {
        console.error("[alert]", (error as Error).message);
        return { name: contact.name, ok: false, error: "Could not send" };
      }
    }),
  );
  const sent = results.filter((r) => r.ok).length;
  return json({ ok: sent > 0, configured: true, sent, results, message }, sent > 0 ? 200 : 502);
}
