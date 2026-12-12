import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { env, integrations } from "./env";

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

// ---------------------------------------------------------------------------
// Rate limiting (per server instance, sliding window)
// ---------------------------------------------------------------------------

const buckets = new Map<string, number[]>();

export function rateLimit(request: Request, scope: string, limit: number, windowMs = 60_000) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return { ok: false, retryAfter: Math.ceil((windowMs - (now - hits[0])) / 1000) };
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) buckets.delete(buckets.keys().next().value as string);
  return { ok: true, retryAfter: 0 };
}

export function tooMany(retryAfter: number) {
  return json({ error: "Too many requests. Please wait a moment." }, 429, { "Retry-After": String(retryAfter) });
}

// ---------------------------------------------------------------------------
// Responder device tokens
// ---------------------------------------------------------------------------

export const newToken = () => randomBytes(18).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// ---------------------------------------------------------------------------
// Speech-to-text (Whisper) for browsers without on-device recognition
// ---------------------------------------------------------------------------

export async function transcribeAudio(audio: Blob): Promise<string> {
  const key = env.openaiKey();
  if (!key || audio.size === 0) return "";
  const form = new FormData();
  const type = audio.type || "audio/webm";
  const extension = type.includes("mp4") ? "mp4" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
  form.append("file", audio, `voice-note.${extension}`);
  form.append("model", "whisper-1");
  try {
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return "";
    const data = (await response.json()) as { text?: string };
    return (data.text ?? "").trim().slice(0, 2000);
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
// SMS to emergency contacts (Twilio)
// ---------------------------------------------------------------------------

/** 080... and 234... become +234...; anything else is returned without spaces. */
export function normalisePhone(raw: string) {
  const digits = raw.replace(/[\s()-]/g, "");
  if (/^0[789][01]\d{8}$/.test(digits)) return `+234${digits.slice(1)}`;
  if (/^234\d{10}$/.test(digits)) return `+${digits}`;
  return digits;
}
export const isValidPhone = (phone: string) => /^\+[1-9]\d{7,14}$/.test(phone);

export function alertMessage(input: {
  reporterName?: string;
  condition?: string;
  severity?: string;
  location?: { lat: number; lng: number } | null;
  trackUrl?: string;
}) {
  const who = input.reporterName?.trim().slice(0, 40) || "Someone";
  const lines = [`FREX EMERGENCY: ${who} needs help.`];
  if (input.condition) lines.push(`${input.severity ? `${input.severity}: ` : ""}${input.condition.slice(0, 140)}`);
  if (input.location) {
    lines.push(`Location: https://maps.google.com/?q=${input.location.lat.toFixed(6)},${input.location.lng.toFixed(6)}`);
  }
  if (input.trackUrl) lines.push(`Live: ${input.trackUrl}`);
  lines.push("Call them now. Lagos ambulance 767, emergency 112.");
  return lines.join("\n");
}

export async function sendSms(to: string, body: string) {
  const sid = env.twilioSid();
  const auth = Buffer.from(`${sid}:${env.twilioToken()}`).toString("base64");
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: env.twilioFrom(), Body: body }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const data = (await response.json()) as { message?: string };
      if (data.message) detail = data.message;
    } catch {
      /* keep status */
    }
    throw new Error(detail);
  }
}

export const smsConfigured = () => integrations().sms;
