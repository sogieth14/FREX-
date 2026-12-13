import { z } from "zod";
import { alertOpen, updateIncident } from "@/lib/server/dispatch";
import { alertMessage, lookUpPlace } from "@/lib/server/alert-text";
import { store } from "@/lib/server/runtime";
import { json } from "@/lib/server/services";

const places = new Map<string, string>();

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const Body = z.object({ endpoint: z.string().url().max(1000) });

/**
 * Asked by the phone's service worker when a lock-screen alert arrives:
 * what should the notification say? Identified by the push endpoint, which
 * only that phone and this server know.
 */
export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  const fallback = {
    title: "EMERGENCY NEARBY",
    body: "Someone near you needs help now. Tap to open FREX and respond.",
    url: "/responder",
  };
  if (!parsed.success) return json(fallback);
  const s = store();
  const responderId = await s.responderForPush(parsed.data.endpoint);
  if (!responderId) return json(fallback);

  const now = Date.now();
  const responder = await s.getResponder(responderId);
  for (const alert of await s.listAlertsForResponder(responderId)) {
    const incident = await s.getIncident(alert.incidentId);
    if (!alertOpen(alert, incident, now) || !incident) continue;
    if (!incident.place) {
      // Looked up once per emergency, then kept on the incident.
      const place = places.get(incident.id) ?? (await lookUpPlace(incident.lat, incident.lng));
      if (place) {
        places.set(incident.id, place);
        incident.place = place;
        await updateIncident(s, incident.id, { place }).catch(() => undefined);
      }
    }
    return json({ ...alertMessage(incident, alert, responder, now), url: "/responder", tag: `frex-${incident.id}` });
  }

  if (responder?.pushTestAt && now - responder.pushTestAt < 2 * 60_000) {
    return json({
      title: "FREX test alert",
      body: "Lock-screen alerts work on this phone. In a real emergency they repeat every 25 seconds until you answer.",
      url: "/responder",
      tag: "frex-test",
    });
  }
  return json({
    title: "FREX: help is on the way",
    body: "Another responder answered this emergency. Thank you for being on call.",
    url: "/responder",
    tag: "frex-done",
  });
}
