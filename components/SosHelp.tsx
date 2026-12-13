"use client";

import { Phone, TriangleAlert } from "lucide-react";
import { formatDistance } from "@/lib/geo";
import type { HelperRow } from "@/lib/client/incident";
import type { IncidentView } from "@/lib/types";
import { LiveMap, type MapMarker } from "./LiveMap";
import { STATUS_LABEL } from "./DispatchPanel";

/**
 * "Help coming" in SOS mode: where help is on an OpenStreetMap map, and
 * everyone FREX contacted with their name, how far away they are and
 * roughly how long they need.
 */
export function SosHelp({
  view,
  rows,
  alertNote,
  callLine,
  textLine,
}: {
  view: IncidentView | null;
  rows: HelperRow[];
  alertNote: string;
  /** The emergency call: a status line in the app, a button in a browser. */
  callLine: React.ReactNode;
  /** The texts to emergency contacts. */
  textLine: React.ReactNode;
}) {
  const incident = view?.incident;
  const markers: MapMarker[] = incident
    ? [
        { id: "scene", lat: incident.lat, lng: incident.lng, kind: "incident", label: "You are here" },
        ...view.responders.flatMap((r) => {
          const alert = view.alerts.find((a) => a.responderId === r.id);
          if (!alert || r.noLocation) return [];
          const kind: MapMarker["kind"] = alert.status === "accepted" ? "accepted" : alert.status === "pending" ? "pending" : "declined";
          return [{ id: r.id, lat: r.lat, lng: r.lng, kind, label: `${r.name}, ${STATUS_LABEL[alert.status]}` }];
        }),
      ]
    : [];
  const coming = rows.filter((r) => r.status === "accepted");
  const waiting = rows.filter((r) => r.status === "pending");
  const others = rows.filter((r) => r.status !== "accepted" && r.status !== "pending");

  return (
    <div className="sm-help enter">
      <div className="sm-lines">
        {callLine}
        {textLine}
      </div>

      <section aria-labelledby="sm-map-h" className="sm-block">
        <h2 id="sm-map-h" className="sm-h2">Where help is</h2>
        {incident ? (
          <>
            {/* Once someone is coming, zoom to you and them instead of the whole search circle. */}
            <LiveMap
              markers={coming.length ? markers.filter((m) => m.kind === "incident" || m.kind === "accepted") : markers}
              radiusM={coming.length ? undefined : incident.radiusM}
              center={incident}
              height={300} label="Map: you, and the FREX responders FREX contacted" />
            <ul className="sm-legend" aria-label="Map key">
              <li><i className="pin pin-incident" aria-hidden /> You</li>
              <li><i className="pin pin-accepted" aria-hidden /> Coming</li>
              <li><i className="pin pin-pending" aria-hidden /> Asked</li>
            </ul>
          </>
        ) : (
          <p className="sm-empty">{alertNote || "Finding where you are and alerting nearby FREX responders…"}</p>
        )}
      </section>

      {incident && (
        <section aria-labelledby="sm-people-h" className="sm-block">
          <h2 id="sm-people-h" className="sm-h2">
            Nearby responders
            <small>{incident.simulate ? "Demo responders" : incident.demoBroadcast ? "DEMO: every phone on call, any distance" : `Within ${formatDistance(incident.radiusM)}`}</small>
          </h2>
          {alertNote && <p className="sm-empty">{alertNote}</p>}
          {incident.status === "exhausted" && !coming.length && (
            <p className="note">
              <TriangleAlert aria-hidden />
              No one has answered yet. FREX keeps searching further out. Make sure 112 has been called.
            </p>
          )}
          {!rows.length && incident.status !== "exhausted" && <p className="sm-empty">Contacting the closest responders now…</p>}
          <ul className="sm-people" aria-live="polite">
            {[...coming, ...waiting, ...others].map((r) => (
              <li key={r.id} className={`sm-person is-${r.status}`}>
                <span className="sm-avatar" aria-hidden>
                  {r.name
                    .split(" ")
                    .map((w) => w[0])
                    .slice(0, 2)
                    .join("")}
                </span>
                <span className="sm-who">
                  <strong>{r.name}</strong>
                  <small>{r.role}</small>
                </span>
                <span className="sm-far">
                  <strong>{r.distanceUnknown ? "No location" : formatDistance(r.distanceM)}</strong>
                  <small>{r.status === "accepted" && !r.distanceUnknown ? `about ${r.etaMin} min` : STATUS_LABEL[r.status]}</small>
                </span>
                {r.status === "accepted" && r.phone && (
                  <a className="sm-call-person" href={`tel:${r.phone}`} aria-label={`Call ${r.name}`}>
                    <Phone aria-hidden />
                  </a>
                )}
              </li>
            ))}
          </ul>
          {coming.some((r) => !r.phone) && (
            <p className="dim small">
              {coming.some((r) => r.simulated) ? "Demo responders have no phone number to call." : "This responder did not share a number. Directions to you are on their screen."}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

/** One line in the "help is on the way" list at the top of SOS mode. */
export function SmLine({
  icon,
  title,
  sub,
  tone = "plain",
  href,
  onClick,
}: {
  icon: React.ReactNode;
  title: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "plain" | "ok" | "busy" | "warn" | "action";
  href?: string;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="sm-line-ico" aria-hidden>
        {icon}
      </span>
      <span className="sm-line-text">
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </span>
    </>
  );
  if (href)
    return (
      <a className={`sm-line tone-${tone}`} href={href} onClick={onClick}>
        {body}
      </a>
    );
  if (onClick)
    return (
      <button className={`sm-line tone-${tone}`} onClick={onClick}>
        {body}
      </button>
    );
  return <div className={`sm-line tone-${tone}`}>{body}</div>;
}
