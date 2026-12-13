import { z } from "zod";
import { createIncident } from "@/lib/server/dispatch";
import { store } from "@/lib/server/runtime";
import { env } from "@/lib/server/env";
import { json, rateLimit, tooMany } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).optional(),
  reporterName: z.string().max(60).optional(),
  severity: z.enum(["Low", "Moderate", "High", "Critical"]).optional(),
  condition: z.string().max(300).optional(),
  transcript: z.string().max(1000).optional(),
  simulate: z.boolean().optional(),
  reporterResponderId: z.string().max(80).optional(),
});

/** Raise an emergency: alerts the 3 nearest responders (widening radius). */
export async function POST(request: Request) {
  const limit = rateLimit(request, "incident", 20);
  if (!limit.ok) return tooMany(limit.retryAfter);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Location is required." }, 400);
  try {
    const incident = await createIncident(store(), { ...parsed.data, broadcast: env.demoAlertAll() });
    return json({ incident }, 201);
  } catch (error) {
    console.error("[incidents]", (error as Error).message);
    return json({ error: "Could not raise the alert. Call 767 or 112." }, 500);
  }
}

/** Active incidents (for the coordinator view). */
export async function GET() {
  const incidents = (await store().listIncidents()).slice(0, 30);
  return json({ incidents });
}
