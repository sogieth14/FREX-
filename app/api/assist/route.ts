import { z } from "zod";
import { aiAnswer, demoAnswer } from "@/lib/server/assist";
import { env, integrations } from "@/lib/server/env";
import { json, rateLimit, tooMany } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({ question: z.string().min(1).max(500), step: z.string().max(300).default("") });

/** Spoken question in the middle of the guided scenario -> one short spoken answer. */
export async function POST(request: Request) {
  const limit = rateLimit(request, "assist", env.rateLimitPerMinute() * 2);
  if (!limit.ok) return tooMany(limit.retryAfter);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Ask a question." }, 400);
  const { question, step } = parsed.data;

  if (!integrations().ai) return json({ answer: demoAnswer(question), source: "demo" });
  try {
    return json({ answer: await aiAnswer(question, step), source: "ai" });
  } catch (error) {
    console.error("[assist]", (error as Error).message);
    return json({ answer: demoAnswer(question), source: "demo" });
  }
}
