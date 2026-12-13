import { z } from "zod";
import { advance, closeIncident, incidentView, updateIncident } from "@/lib/server/dispatch";
import { store, withLock } from "@/lib/server/runtime";
import { json } from "@/lib/server/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Live view of one incident: status, radius, alerts, responder positions. */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const view = await incidentView(store(), params.id);
  return view ? json(view) : json({ error: "Not found" }, 404);
}

const Body = z.object({
  action: z.enum(["tick", "resolve", "cancel", "update"]),
  condition: z.string().trim().min(1).max(300).optional(),
  severity: z.enum(["Low", "Moderate", "High", "Critical"]).optional(),
  who: z.enum(["me", "other"]).optional(),
});

/**
 * tick: move the incident forward (timeouts, simulated answers, refills).
 * Browsers call it every few seconds, which is what keeps dispatch moving on
 * serverless hosts. resolve / cancel: close it.
 */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "Unknown action" }, 400);
  const s = store();
  const result = await withLock(params.id, () =>
    parsed.data.action === "tick"
      ? advance(s, params.id)
      : parsed.data.action === "update"
        ? updateIncident(s, params.id, { condition: parsed.data.condition, severity: parsed.data.severity, who: parsed.data.who })
        : closeIncident(s, params.id, parsed.data.action === "resolve" ? "resolved" : "cancelled"),
  );
  if (!result) return json({ error: "Not found" }, 404);
  return json(await incidentView(s, params.id));
}
