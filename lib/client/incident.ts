"use client";

import { useCallback, useEffect, useState } from "react";
import { distanceMeters, etaMinutes } from "@/lib/geo";
import { postJson, useLive } from "@/lib/client/live";
import type { Alert, IncidentView, PublicResponder } from "@/lib/types";

/**
 * Live view of one FREX responder alert. Real time via SSE / Supabase
 * Realtime, and it ticks the incident every few seconds so dispatch also
 * moves forward on serverless hosts. Use it once per screen.
 */
export function useIncidentView(incidentId: string | null) {
  const [view, setView] = useState<IncidentView | null>(null);

  const refresh = useCallback(async () => {
    if (!incidentId) return;
    try {
      const response = await fetch(`/api/incidents/${incidentId}`, { cache: "no-store" });
      if (response.ok) setView((await response.json()) as IncidentView);
    } catch {
      /* the next event retries */
    }
  }, [incidentId]);

  const live = useLive(refresh, Boolean(incidentId));

  useEffect(() => {
    if (!incidentId) return;
    void refresh();
    const tick = setInterval(() => {
      void postJson<IncidentView>(`/api/incidents/${incidentId}`, { action: "tick" }).then(setView).catch(() => undefined);
    }, 2_500);
    return () => clearInterval(tick);
  }, [incidentId, refresh]);

  return { view, live, setView };
}

export interface HelperRow {
  id: string;
  name: string;
  role: string;
  status: Alert["status"];
  /** Metres from the emergency now (live for someone on the way). */
  distanceM: number;
  etaMin: number;
  phone?: string;
  simulated?: boolean;
}

const ORDER: Record<Alert["status"], number> = { accepted: 0, pending: 1, declined: 2, expired: 3, stood_down: 4 };

/** Everyone FREX contacted, closest help first: name, distance and rough arrival time. */
export function helperRows(view: IncidentView | null): HelperRow[] {
  if (!view) return [];
  const byId = new Map<string, PublicResponder>(view.responders.map((r) => [r.id, r]));
  return view.alerts
    .map((a) => {
      const r = byId.get(a.responderId);
      const distanceM = r ? distanceMeters(r, view.incident) : a.distanceM;
      return {
        id: a.id,
        name: a.responderName,
        role: a.responderRole,
        status: a.status,
        distanceM,
        etaMin: etaMinutes(distanceM),
        phone: a.status === "accepted" ? r?.phone : undefined,
        simulated: r?.simulated ?? a.simulated,
      };
    })
    .sort((x, y) => ORDER[x.status] - ORDER[y.status] || x.distanceM - y.distanceM);
}
