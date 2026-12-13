import { cellKey, cellsAround, distanceMeters } from "@/lib/geo";
import type { Alert, Incident, PushSub, Responder } from "@/lib/types";
import { onCallNow, type NearbyHit, type Store } from "./store";

export { RESPONDER_STALE_MS } from "./store";

/**
 * Single-process store with a grid-cell index, like ride-hailing apps use:
 * a lookup only scans the cells that overlap the search circle.
 */
export class MemoryStore implements Store {
  kind = "memory" as const;
  incidents = new Map<string, Incident>();
  alerts = new Map<string, Alert>();
  responders = new Map<string, Responder>();
  cells = new Map<string, Set<string>>();
  private cellOf = new Map<string, string>();

  constructor(private onChange: (scope: string, id: string) => void = () => undefined) {}

  async getIncident(id: string) {
    const found = this.incidents.get(id);
    return found ? structuredClone(found) : null;
  }
  async listIncidents() {
    return [...this.incidents.values()].map((i) => structuredClone(i)).sort((a, b) => b.createdAt - a.createdAt);
  }
  async saveIncident(incident: Incident) {
    this.incidents.set(incident.id, structuredClone(incident));
    this.onChange("incident", incident.id);
  }
  async listAlerts(incidentId: string) {
    return [...this.alerts.values()].map((a) => structuredClone(a)).filter((a) => a.incidentId === incidentId).sort((a, b) => a.sentAt - b.sentAt);
  }
  async listAlertsForResponder(responderId: string) {
    return [...this.alerts.values()].map((a) => structuredClone(a)).filter((a) => a.responderId === responderId).sort((a, b) => b.sentAt - a.sentAt);
  }
  async saveAlert(alert: Alert) {
    this.alerts.set(alert.id, structuredClone(alert));
    this.onChange("alert", alert.incidentId);
    this.onChange("responder", alert.responderId);
  }
  async getResponder(id: string) {
    const found = this.responders.get(id);
    return found ? structuredClone(found) : null;
  }
  async listResponders() {
    return [...this.responders.values()].map((r) => structuredClone(r));
  }
  async saveResponder(responder: Responder) {
    this.responders.set(responder.id, structuredClone(responder));
    const key = cellKey(responder);
    const previous = this.cellOf.get(responder.id);
    if (previous !== key) {
      if (previous) this.cells.get(previous)?.delete(responder.id);
      if (!this.cells.has(key)) this.cells.set(key, new Set());
      this.cells.get(key)!.add(responder.id);
      this.cellOf.set(responder.id, key);
    }
    this.onChange("responders", responder.simIncidentId ?? responder.id);
  }
  async removeResponder(id: string) {
    const previous = this.cellOf.get(id);
    if (previous) this.cells.get(previous)?.delete(id);
    this.cellOf.delete(id);
    this.responders.delete(id);
    this.onChange("responders", id);
  }
  async nearby(point: { lat: number; lng: number }, radiusM: number, excludeIds: string[], limit: number, simIncidentId?: string) {
    const exclude = new Set(excludeIds);
    const now = Date.now();
    const hits: NearbyHit[] = [];
    for (const key of cellsAround(point, radiusM)) {
      for (const id of this.cells.get(key) ?? []) {
        if (exclude.has(id)) continue;
        const responder = this.responders.get(id);
        if (!responder || responder.noLocation || !onCallNow(responder, now)) continue;
        if (responder.simulated && responder.simIncidentId !== simIncidentId) continue;
        const distanceM = distanceMeters(point, responder);
        if (distanceM <= radiusM) hits.push({ responder: structuredClone(responder), distanceM });
      }
    }
    return hits.sort((a, b) => a.distanceM - b.distanceM).slice(0, limit);
  }

  async listOnCall(excludeIds: string[]) {
    const exclude = new Set(excludeIds);
    const now = Date.now();
    return [...this.responders.values()]
      .filter((r) => !r.simulated && !exclude.has(r.id) && onCallNow(r, now))
      .map((r) => structuredClone(r));
  }

  pushes = new Map<string, { responderId: string; sub: PushSub }>();
  async savePush(responderId: string, sub: PushSub) {
    this.pushes.set(sub.endpoint, { responderId, sub: structuredClone(sub) });
  }
  async listPush(responderId: string) {
    return [...this.pushes.values()].filter((p) => p.responderId === responderId).map((p) => structuredClone(p.sub));
  }
  async removePush(endpoint: string) {
    this.pushes.delete(endpoint);
  }
  async responderForPush(endpoint: string) {
    return this.pushes.get(endpoint)?.responderId ?? null;
  }
}
