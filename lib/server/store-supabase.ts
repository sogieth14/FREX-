import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Alert, Incident, PushSub, Responder } from "@/lib/types";
import { PUSH_STALE_MS, onCallNow, type NearbyHit, type Store } from "./store";

/**
 * Postgres + PostGIS store. Writes use the service-role key (server only);
 * browsers subscribe to the same tables through Supabase Realtime.
 * Schema: supabase/schema.sql
 */
export class SupabaseStore implements Store {
  kind = "supabase" as const;
  private db: SupabaseClient;

  constructor(url: string, serviceKey: string) {
    this.db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  private check<T>(result: { data: T; error: { message: string } | null }): T {
    if (result.error) throw new Error(`Supabase: ${result.error.message}`);
    return result.data;
  }

  async getIncident(id: string) {
    const rows = this.check(await this.db.from("frex_incidents").select("data").eq("id", id).limit(1));
    return (rows?.[0]?.data as Incident) ?? null;
  }
  async listIncidents() {
    const rows = this.check(
      await this.db.from("frex_incidents").select("data").order("created_at", { ascending: false }).limit(50),
    );
    return (rows ?? []).map((row) => row.data as Incident);
  }
  async saveIncident(incident: Incident) {
    this.check(
      await this.db.from("frex_incidents").upsert({
        id: incident.id,
        status: incident.status,
        created_at: new Date(incident.createdAt).toISOString(),
        updated_at: new Date(incident.updatedAt).toISOString(),
        data: incident,
      }),
    );
  }
  async listAlerts(incidentId: string) {
    const rows = this.check(
      await this.db.from("frex_alerts").select("data").eq("incident_id", incidentId).order("sent_at"),
    );
    return (rows ?? []).map((row) => row.data as Alert);
  }
  async listAlertsForResponder(responderId: string) {
    const rows = this.check(
      await this.db
        .from("frex_alerts")
        .select("data")
        .eq("responder_id", responderId)
        .order("sent_at", { ascending: false })
        .limit(20),
    );
    return (rows ?? []).map((row) => row.data as Alert);
  }
  async saveAlert(alert: Alert) {
    this.check(
      await this.db.from("frex_alerts").upsert({
        id: alert.id,
        incident_id: alert.incidentId,
        responder_id: alert.responderId,
        status: alert.status,
        sent_at: new Date(alert.sentAt).toISOString(),
        data: alert,
      }),
    );
  }
  async getResponder(id: string) {
    const rows = this.check(await this.db.from("frex_responders").select("data").eq("id", id).limit(1));
    return (rows?.[0]?.data as Responder) ?? null;
  }
  async listResponders() {
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const rows = this.check(await this.db.from("frex_responders").select("data").gt("last_seen", since).limit(500));
    return (rows ?? []).map((row) => row.data as Responder);
  }
  async saveResponder(responder: Responder) {
    this.check(
      await this.db.from("frex_responders").upsert({
        id: responder.id,
        lat: responder.lat,
        lng: responder.lng,
        available: responder.available,
        simulated: Boolean(responder.simulated),
        sim_incident_id: responder.simIncidentId ?? null,
        last_seen: new Date(responder.lastSeen).toISOString(),
        data: responder,
      }),
    );
  }
  async removeResponder(id: string) {
    this.check(await this.db.from("frex_responders").delete().eq("id", id));
  }
  async nearby(point: { lat: number; lng: number }, radiusM: number, excludeIds: string[], limit: number, simIncidentId?: string) {
    // The database allows the longer lock-screen window; who is really on call is decided here.
    const rows = this.check(
      await this.db.rpc("frex_nearby_responders", {
        p_lat: point.lat,
        p_lng: point.lng,
        p_radius_m: radiusM,
        p_exclude: excludeIds,
        p_limit: limit + 25,
        p_sim_incident: simIncidentId ?? null,
        p_stale_seconds: Math.round(PUSH_STALE_MS / 1000),
      }),
    ) as { id: string; distance_m: number; data: Responder; lat: number; lng: number }[] | null;
    const now = Date.now();
    return (rows ?? [])
      .map<NearbyHit>((row) => ({ responder: { ...row.data, lat: row.lat, lng: row.lng }, distanceM: row.distance_m }))
      .filter((hit) => !hit.responder.noLocation && onCallNow(hit.responder, now))
      .slice(0, limit);
  }
  async listOnCall(excludeIds: string[]) {
    const since = new Date(Date.now() - PUSH_STALE_MS).toISOString();
    const rows = this.check(
      await this.db.from("frex_responders").select("data").eq("available", true).eq("simulated", false).gt("last_seen", since).limit(500),
    );
    const exclude = new Set(excludeIds);
    const now = Date.now();
    return (rows ?? []).map((row) => row.data as Responder).filter((r) => !exclude.has(r.id) && onCallNow(r, now));
  }

  // Lock-screen alert subscriptions live in frex_push, which browsers cannot read.
  async savePush(responderId: string, sub: PushSub) {
    this.check(
      await this.db.from("frex_push").upsert({ endpoint: sub.endpoint, responder_id: responderId, subscription: sub, updated_at: new Date().toISOString() }),
    );
  }
  async listPush(responderId: string) {
    const result = await this.db.from("frex_push").select("subscription").eq("responder_id", responderId).limit(5);
    if (result.error) {
      console.error("[frex push]", result.error.message);
      return [];
    }
    return (result.data ?? []).map((row) => row.subscription as PushSub);
  }
  async removePush(endpoint: string) {
    await this.db.from("frex_push").delete().eq("endpoint", endpoint);
  }
  async responderForPush(endpoint: string) {
    const result = await this.db.from("frex_push").select("responder_id").eq("endpoint", endpoint).limit(1);
    return (result.data?.[0]?.responder_id as string | undefined) ?? null;
  }
}
