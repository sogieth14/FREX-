import { env, integrations } from "@/lib/server/env";
import { json, rateLimit, tooMany, transcribeAudio } from "@/lib/server/services";
import {
  MAX_AUDIO_BYTES,
  MAX_IMAGE_BYTES,
  SUPPORTED_IMAGE_TYPES,
  type SupportedImageType,
  TriageError,
  demoTriage,
  runAiTriage,
} from "@/lib/server/triage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * "Other emergency": photo and/or voice description in, first-aid steps out.
 * multipart/form-data fields: image, audio, transcript, lat, lng.
 * No GEMINI_API_KEY (or ANTHROPIC_API_KEY), or the AI fails: keyword-matched demo guidance, so
 * the bystander always gets steps.
 */
export async function POST(request: Request) {
  const limit = rateLimit(request, "triage", env.rateLimitPerMinute());
  if (!limit.ok) return tooMany(limit.retryAfter);

  let image: { mediaType: SupportedImageType; base64: string } | null = null;
  let audio: Blob | null = null;
  let transcript = "";
  let location: { lat: number; lng: number } | null = null;
  try {
    const form = await request.formData();
    const imageField = form.get("image");
    if (imageField instanceof Blob && imageField.size > 0) {
      if (!SUPPORTED_IMAGE_TYPES.includes(imageField.type as SupportedImageType)) {
        return json({ error: "Photo must be JPEG, PNG, WebP or GIF." }, 415);
      }
      if (imageField.size > MAX_IMAGE_BYTES) return json({ error: "Photo is larger than 5 MB." }, 413);
      image = { mediaType: imageField.type as SupportedImageType, base64: Buffer.from(await imageField.arrayBuffer()).toString("base64") };
    }
    const audioField = form.get("audio");
    if (audioField instanceof Blob && audioField.size > 0 && audioField.size <= MAX_AUDIO_BYTES) audio = audioField;
    const t = form.get("transcript");
    if (typeof t === "string") transcript = t.slice(0, 2000);
    const lat = Number(form.get("lat"));
    const lng = Number(form.get("lng"));
    if (form.get("lat") && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      location = { lat, lng };
    }
  } catch {
    return json({ error: "Could not read the upload." }, 400);
  }

  const live = integrations();
  if (!transcript.trim() && audio && live.transcription) transcript = await transcribeAudio(audio);

  if (!live.ai) return json(demoTriage(transcript, "No GEMINI_API_KEY set: demo guidance."));
  if (!image && !transcript.trim()) return json(demoTriage(transcript, "No photo or description: general guidance."));

  try {
    return json(await runAiTriage({ image, transcript, location }));
  } catch (error) {
    const message = error instanceof TriageError ? error.message : "AI triage failed.";
    console.error("[triage]", message);
    return json(demoTriage(transcript, `${message} Showing built-in guidance.`));
  }
}
