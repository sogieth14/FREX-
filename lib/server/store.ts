import type { Alert, Incident, PushSub, Responder } from "@/lib/types";

export interface NearbyHit {
  responder: Responder;
  distanceM: number;
}

/**
 * Storage used by the dispatch engine. Two implementations:
 *  - memory: one Node process (laptop / Cloudflare tunnel). Realtime via SSE.
 *  - supabase: Postgres + PostGIS. Realtime via Supabase Realtime. Needed on Vercel.
 */
export interface Store {
  kind: "memory" | "supabase";
  getIncident(id: string): Promise<Incident | null>;
  listIncidents(): Promise<Incident[]>;
  saveIncident(incident: Incident): Promise<void>;
  listAlerts(incidentId: string): Promise<Alert[]>;
  listAlertsForResponder(responderId: string): Promise<Alert[]>;
  saveAlert(alert: Alert): Promise<void>;
  getResponder(id: string): Promise<Responder | null>;
  listResponders(): Promise<Responder[]>;
  saveResponder(responder: Responder): Promise<void>;
  removeResponder(id: string): Promise<void>;
  /** Available responders within radius, nearest first, skipping `excludeIds`. */
  nearby(
    point: { lat: number; lng: number },
    radiusM: number,
    excludeIds: string[],
    limit: number,
    simIncidentId?: string,
  ): Promise<NearbyHit[]>;
  /** DEMO: every real responder on call now, wherever they are, skipping `excludeIds`. */
  listOnCall(excludeIds: string[]): Promise<Responder[]>;
  /** Lock-screen alert subscriptions (never readable by browsers). */
  savePush(responderId: string, sub: PushSub): Promise<void>;
  listPush(responderId: string): Promise<PushSub[]>;
  removePush(endpoint: string): Promise<void>;
  responderForPush(endpoint: string): Promise<string | null>;
}

/** On-screen responders count as on call for 2 minutes after their last check-in. */
export const RESPONDER_STALE_MS = 2 * 60_000;
/** With lock-screen alerts on, a responder stays on call this long without opening FREX. */
export const PUSH_STALE_MS = 12 * 60 * 60_000;

export function onCallNow(responder: Responder, now = Date.now()) {
  if (!responder.available) return false;
  if (responder.simulated) return true;
  return now - responder.lastSeen <= (responder.push ? PUSH_STALE_MS : RESPONDER_STALE_MS);
}
