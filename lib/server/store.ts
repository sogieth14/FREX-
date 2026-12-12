import type { Alert, Incident, Responder } from "@/lib/types";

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
}
