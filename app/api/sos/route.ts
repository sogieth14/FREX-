import { env, integrations } from "@/lib/server/env";
import { json, rateLimit, tooMany } from "@/lib/server/services";
import { MAX_SOS_BYTES, SOS_MEDIA_TYPES, SosError, analyseScene, type SosMedia } from "@/lib/server/sos";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * SOS scene reading. multipart/form-data: media (one or more videos or still
 * frames), note, lat, lng, attempt.
 * No AI key, or the AI fails: { source: "none" } so the phone shows its
 * on-device checklist instead. The bystander is never left without steps.
 */
export async function POST(request: Request) {
  const limit = rateLimit(request, "sos", env.rateLimitPerMinute());
  if (!limit.ok) return tooMany(limit.retryAfter);
  if (!integrations().ai) return json({ source: "none", reason: "No GEMINI_API_KEY set, so FREX uses its built-in checklist." });

  const media: SosMedia[] = [];
  let note = "";
  let attempt = 1;
  let location: { lat: number; lng: number } | null = null;
  try {
    const form = await request.formData();
    let total = 0;
    for (const field of form.getAll("media")) {
      if (!(field instanceof Blob) || field.size === 0) continue;
      const type = (field.type || "").split(";")[0].toLowerCase();
      if (!(SOS_MEDIA_TYPES as readonly string[]).includes(type)) return json({ error: `FREX can't read ${type || "that file"}.` }, 415);
      total += field.size;
      if (total > MAX_SOS_BYTES) return json({ error: "The footage is too large. Record a shorter clip." }, 413);
      media.push({ mimeType: type, base64: Buffer.from(await field.arrayBuffer()).toString("base64") });
    }
    note = String(form.get("note") ?? "").slice(0, 600);
    attempt = Math.max(1, Math.min(9, Number(form.get("attempt")) || 1));
    const lat = Number(form.get("lat"));
    const lng = Number(form.get("lng"));
    if (form.get("lat") && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) location = { lat, lng };
  } catch {
    return json({ error: "Could not read the upload." }, 400);
  }
  if (!media.length && !note.trim()) return json({ error: "Record the scene first." }, 400);

  try {
    return json(await analyseScene({ media, note, location, attempt }));
  } catch (error) {
    const message = error instanceof SosError ? error.message : "AI scene reading failed.";
    console.error("[sos]", message);
    return json({ source: "none", reason: `${message} Using the built-in checklist.` });
  }
}
