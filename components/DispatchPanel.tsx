"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Phone, TriangleAlert } from "lucide-react";
import { etaMinutes, formatDistance } from "@/lib/geo";
import { postJson, useLive } from "@/lib/client/live";
import { haptic } from "@/lib/client/haptics";
import type { Alert, IncidentView } from "@/lib/types";
import { LiveMap, type MapMarker } from "./LiveMap";

const STATUS_LABEL: Record<Alert["status"], string> = {
  pending: "Alerted, waiting",
  accepted: "On the way",
  declined: "Declined",
  expired: "No answer",
  stood_down: "Stood down",
};

/**
 * Live view of the FREX responder alert: radius, who was alerted, who
 * declined, who is coming. Real time via SSE / Supabase Realtime, and it
 * ticks the incident so dispatch also advances on serverless hosts.
 */
export function DispatchPanel({
  incidentId,
  onAccepted,
  showMap = true,
  initiallyOpen = true,
}: {
  incidentId: string;
  onAccepted?: (name: string, etaMin: number) => void;
  showMap?: boolean;
  initiallyOpen?: boolean;
}) {
  const [view, setView] = useState<IncidentView | null>(null);
  const [open, setOpen] = useState(initiallyOpen);
  const announced = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/incidents/${incidentId}`, { cache: "no-store" });
      if (response.ok) setView((await response.json()) as IncidentView);
    } catch {
      /* next event will retry */
    }
  }, [incidentId]);

  const live = useLive(refresh);

  useEffect(() => {
    void refresh();
    const tick = setInterval(() => {
      void postJson<IncidentView>(`/api/incidents/${incidentId}`, { action: "tick" }).then(setView).catch(() => undefined);
    }, 2_500);
    return () => clearInterval(tick);
  }, [incidentId, refresh]);

  const accepted = view?.alerts.find((a) => a.status === "accepted");
  const acceptedResponder = accepted && view?.responders.find((r) => r.id === accepted.responderId);
  const remaining = useMemo(() => {
    if (!view || !acceptedResponder) return null;
    const d = Math.hypot(
      (acceptedResponder.lat - view.incident.lat) * 111_320,
      (acceptedResponder.lng - view.incident.lng) * 111_320 * Math.cos((view.incident.lat * Math.PI) / 180),
    );
    return d;
  }, [view, acceptedResponder]);

  useEffect(() => {
    if (accepted && !announced.current) {
      announced.current = true;
      haptic("arrived");
      onAccepted?.(accepted.responderName, etaMinutes(accepted.distanceM));
    }
  }, [accepted, onAccepted]);

  if (!view) {
    return (
      <section className="panel dispatch" aria-live="polite">
        <div className="row"><span className="dot dot-live" aria-hidden /><p className="mute">Alerting nearby FREX responders…</p></div>
      </section>
    );
  }

  const { incident, alerts, responders } = view;
  const markers: MapMarker[] = [
    { id: "scene", lat: incident.lat, lng: incident.lng, kind: "incident", label: "Emergency" },
    ...responders.map((r) => {
      const alert = alerts.find((a) => a.responderId === r.id);
      const kind: MapMarker["kind"] =
        alert?.status === "accepted" ? "accepted" : alert?.status === "pending" ? "pending" : alert ? "declined" : "idle";
      return { id: r.id, lat: r.lat, lng: r.lng, kind, label: `${r.name}${alert ? `, ${STATUS_LABEL[alert.status]}` : ""}` };
    }),
  ];

  const headline =
    incident.status === "accepted" && accepted
      ? `${accepted.responderName} is on the way`
      : incident.status === "exhausted"
        ? "No FREX responder nearby yet"
        : incident.status === "resolved" || incident.status === "cancelled"
          ? "Alert closed"
          : `Alerting the nearest responders within ${formatDistance(incident.radiusM)}`;

  return (
    <section className={`panel dispatch status-${incident.status}`} aria-label="FREX responder alert">
      <button className="dispatch-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={`dot ${live === "live" ? "dot-live" : ""}`} aria-hidden />
        <span className="dispatch-title">
          <strong aria-live="polite">{headline}</strong>
          <small>
            {incident.status === "accepted" && remaining !== null
              ? `${formatDistance(remaining)} away, about ${etaMinutes(remaining)} min`
              : `Radius ${formatDistance(incident.radiusM)}, ${alerts.filter((a) => a.status === "pending").length} waiting`}
            {incident.simulate ? ", demo responders" : ""}
          </small>
        </span>
        <ChevronDown aria-hidden />
      </button>
      {incident.status === "accepted" && accepted && (
        acceptedResponder?.phone ? (
          <a className="btn btn-light btn-sm responder-call" href={`tel:${acceptedResponder.phone}`} aria-label={`Call ${accepted.responderName} on a normal phone call`}>
            <span className="btn-text">Call {accepted.responderName.split(" ")[0]}</span>
            <span className="btn-ico" aria-hidden>
              <Phone />
            </span>
          </a>
        ) : (
          <p className="small dim responder-call-note">
            {acceptedResponder?.simulated
              ? "Demo volunteer, so there is no number to call. Real volunteers can choose to share their number."
              : `${accepted.responderName} did not share a phone number. Directions are on their screen.`}
          </p>
        )
      )}
      {open && (
        <>
          {incident.status === "exhausted" && (
            <p className="note"><TriangleAlert aria-hidden />Keep going and make sure 767 or 112 has been called. FREX keeps searching.</p>
          )}
          {showMap && <LiveMap markers={markers} radiusM={incident.radiusM} center={incident} height={220} />}
          <ul className="alert-list">
            {alerts.map((a) => (
              <li key={a.id} className={`alert-row alert-${a.status}`}>
                <span className="alert-name">
                  {a.responderName}
                  <small>{a.responderRole}</small>
                </span>
                <span className="alert-dist">{formatDistance(a.distanceM)}</span>
                <span className="alert-status">{STATUS_LABEL[a.status]}</span>
              </li>
            ))}
          </ul>
          <details className="log">
            <summary>How FREX searched</summary>
            <ol>
              {incident.log.map((entry, i) => (
                <li key={i}>
                  <time>{new Date(entry.at).toLocaleTimeString([], { minute: "2-digit", second: "2-digit" })}</time>{" "}
                  {entry.text}
                </li>
              ))}
            </ol>
          </details>
        </>
      )}
    </section>
  );
}
