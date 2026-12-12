"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, MapPinCheck, Navigation, Radio, TriangleAlert, X } from "lucide-react";
import { LiveMap } from "@/components/LiveMap";
import { Page } from "@/components/Nav";
import { LAGOS_DEFAULT, distanceMeters, etaMinutes, formatDistance, offsetPoint } from "@/lib/geo";
import { postJson, useConfig, useLive } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { beep, speak, unlockAudio, useListener, vibrate } from "@/lib/client/voice";
import { haptic } from "@/lib/client/haptics";
import type { Alert, Incident } from "@/lib/types";
import { LINES } from "@/lib/voice-lines";

interface Row {
  alert: Alert;
  incident: Incident | null;
}

/**
 * Secondary feature: trained volunteers go on call and share their
 * location. When someone nearby collapses, FREX alerts the 3 nearest; they
 * accept or decline (by tap or by voice) and get directions.
 */
export default function ResponderPage() {
  const { prefs, update, ready } = usePrefs();
  const config = useConfig();
  const [name, setName] = useState("");
  const [role, setRole] = useState("First-aid trained");
  const [phone, setPhone] = useState("");
  const [sharePhone, setSharePhone] = useState(false);
  const [onCall, setOnCall] = useState(false);
  const [demoLocation, setDemoLocation] = useState(false);
  const [position, setPosition] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const seen = useRef(new Set<string>());
  const me = prefs.responder;

  useEffect(() => {
    if (ready) {
      setName(me.name ?? prefs.name ?? "");
      setRole(me.role ?? "First-aid trained");
      setPhone(me.phone ?? "");
      setSharePhone(Boolean(me.sharePhone));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Location: real GPS, or a demo spot 150 m from the Yaba demo point.
  useEffect(() => {
    if (!onCall) return;
    if (demoLocation) {
      setPosition(offsetPoint(LAGOS_DEFAULT, 150, 300));
      return;
    }
    if (!navigator.geolocation) {
      setError("This browser has no location. Use the demo location.");
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (p) => setPosition({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => setError("Location is blocked. Allow it, or use the demo location."),
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [onCall, demoLocation]);

  const heartbeat = useCallback(
    async (available: boolean) => {
      if (!position || !name.trim()) return;
      try {
        const res = await postJson<{ id: string; token: string }>("/api/responders", {
          id: me.id,
          token: me.token,
          name: name.trim(),
          role,
          lat: position.lat,
          lng: position.lng,
          accuracy: position.accuracy,
          available,
          sharePhone: sharePhone && Boolean(phone.trim()),
          ...(sharePhone && phone.trim() ? { phone: phone.trim() } : {}),
        });
        if (res.id !== me.id || res.token !== me.token) update({ responder: { id: res.id, token: res.token, name, role, phone, sharePhone } });
        setError("");
      } catch (e) {
        if ((e as { status?: number }).status === 403) update({ responder: { name, role, phone, sharePhone } });
        setError((e as Error).message);
      }
    },
    [position, name, role, phone, sharePhone, me.id, me.token, update],
  );

  // Heartbeat every 15 s while on call (and on each new position).
  useEffect(() => {
    if (!onCall || !position) return;
    void heartbeat(true);
    const t = setInterval(() => void heartbeat(true), 15_000);
    return () => clearInterval(t);
  }, [onCall, position, heartbeat]);

  const refresh = useCallback(async () => {
    if (!me.id || !me.token) return;
    const r = await fetch(`/api/responders?id=${encodeURIComponent(me.id)}&token=${encodeURIComponent(me.token)}`, { cache: "no-store" });
    if (r.ok) setRows(((await r.json()) as { alerts: Row[] }).alerts);
  }, [me.id, me.token]);
  const live = useLive(refresh, Boolean(me.id));
  useEffect(() => void refresh(), [refresh]);

  const pending = rows.find((r) => r.alert.status === "pending" && r.incident && r.incident.status !== "resolved");
  const active = rows.find((r) => r.alert.status === "accepted" && r.incident && ["accepted", "searching"].includes(r.incident.status));

  // Ring, vibrate, notify and speak on every new alert.
  useEffect(() => {
    if (!pending || seen.current.has(pending.alert.id)) return;
    seen.current.add(pending.alert.id);
    vibrate([300, 150, 300, 150, 300]);
    [0, 350, 700].forEach((d) => setTimeout(() => beep(990, 0.18, 0.5), d));
    const text = `Emergency ${formatDistance(pending.alert.distanceM)} away. ${pending.incident?.condition ?? ""} Say accept, or decline.`;
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification("FREX emergency nearby", { body: text, tag: pending.alert.id, requireInteraction: true });
      } catch {
        /* some mobiles need the service worker; the page alert still shows */
      }
    }
    if (prefs.voice) void speak(LINES.responderAlert, prefs.speechRate);
  }, [pending, prefs.voice, prefs.speechRate]);

  const act = async (row: Row, action: "accept" | "decline" | "cancel" | "arrived") => {
    if (!me.id || !me.token) return;
    setBusy(true);
    try {
      await postJson(`/api/incidents/${row.alert.incidentId}/respond`, { responderId: me.id, token: me.token, action });
      if (action === "accept") haptic("success");
      if (action === "accept" && prefs.voice) void speak(LINES.responderAccepted, prefs.speechRate);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  useListener(Boolean(pending) && prefs.listen, (phrase) => {
    if (!pending) return;
    if (/\b(accept|yes|coming|on my way)\b/i.test(phrase)) void act(pending, "accept");
    else if (/\b(decline|no|can'?t|busy)\b/i.test(phrase)) void act(pending, "decline");
  });

  const goOnCall = async () => {
    unlockAudio();
    if (!name.trim()) {
      setError("Enter your name first.");
      return;
    }
    if (sharePhone && !phone.trim()) {
      setError("Add your phone number, or turn off sharing it.");
      return;
    }
    update({ responder: { ...me, name: name.trim(), role, phone: phone.trim(), sharePhone } });
    if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission();
    setOnCall(true);
  };
  const goOffCall = async () => {
    await heartbeat(false);
    setOnCall(false);
  };

  const shown = active ?? pending;
  const scene = shown?.incident;

  return (
    <Page title="Responder">
      {!onCall ? (
        <>
          <section className="stack enter">
            <h1 className="display">Be a FREX responder</h1>
            <p className="lead">
              When someone collapses near you, FREX alerts the 3 nearest responders first, then widens the search from 500 m up to 10 km
              until someone accepts.
            </p>
          </section>
          <section className="panel">
            <label className="field">
              Your name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ada" maxLength={40} />
            </label>
            <label className="field">
              Training
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option>First-aid trained</option>
                <option>Red Cross volunteer</option>
                <option>Nurse</option>
                <option>Doctor</option>
                <option>Paramedic</option>
                <option>Medical student</option>
              </select>
            </label>
            <label className="toggle">
              <span>
                Let the person I&rsquo;m helping call me
                <small>Your number is shown only to the person whose alert you accept, so they can phone you on the way. Off by default.</small>
              </span>
              <input type="checkbox" checked={sharePhone} onChange={(e) => setSharePhone(e.target.checked)} />
            </label>
            {sharePhone && (
              <label className="field">
                Your phone number
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0803 123 4567"
                  maxLength={30}
                />
              </label>
            )}
            <label className="toggle">
              <span>
                Use demo location
                <small>Yaba, Lagos, instead of your GPS. Handy for the demo.</small>
              </span>
              <input type="checkbox" checked={demoLocation} onChange={(e) => setDemoLocation(e.target.checked)} />
            </label>
            <button className="btn btn-red" onClick={goOnCall}>
              <span className="btn-text">Go on call</span>
              <span className="btn-ico" aria-hidden>
                <Radio />
              </span>
            </button>
            <p className="dim small">Your location is shared only while you are on call.</p>
            {error && (
              <p className="note">
                <TriangleAlert aria-hidden />
                {error}
              </p>
            )}
          </section>
        </>
      ) : (
        <>
          <section className="panel">
            <div className="row">
              <span className={`dot ${live === "live" ? "dot-live" : ""}`} aria-hidden />
              <div className="grow stack" style={{ gap: "0.1rem" }}>
                <strong>On call as {name}</strong>
                <small className="mute">
                  {position ? (demoLocation ? "Demo location, Yaba" : `GPS ±${Math.round(position.accuracy ?? 0)} m`) : "Finding your location…"},{" "}
                  {live === "live" ? "live" : "reconnecting"}
                  {config?.store === "supabase" ? ", Supabase" : ""}
                </small>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={goOffCall}>
                <span className="btn-text">Go off call</span>
              </button>
            </div>
            {error && (
              <p className="note">
                <TriangleAlert aria-hidden />
                {error}
              </p>
            )}
          </section>

          {shown && scene ? (
            <section className={`panel ${active ? "incoming-active" : "incoming-ring"}`} aria-live="assertive">
              <p className="label">{active ? "You accepted" : "Emergency nearby"}</p>
              <h1 className="step-title">{scene.condition}</h1>
              <p className="big-num">
                {formatDistance(position ? distanceMeters(position, scene) : shown.alert.distanceM)}
                <span className="mute small">, about {etaMinutes(position ? distanceMeters(position, scene) : shown.alert.distanceM)} min</span>
              </p>
              <LiveMap
                center={scene}
                markers={[
                  { id: "scene", lat: scene.lat, lng: scene.lng, kind: "incident", label: "Emergency" },
                  ...(position ? [{ id: "me", lat: position.lat, lng: position.lng, kind: "me" as const, label: "You" }] : []),
                ]}
                height={220}
              />
              {active ? (
                <div className="btns">
                  <a
                    className="btn btn-light"
                    href={`https://www.google.com/maps/dir/?api=1&destination=${scene.lat},${scene.lng}&travelmode=walking`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span className="btn-text">Open directions</span>
                    <span className="btn-ico" aria-hidden>
                      <Navigation />
                    </span>
                  </a>
                  <button className="btn btn-dark" disabled={busy} onClick={() => act(active, "arrived")}>
                    <span className="btn-text">I have arrived</span>
                    <span className="btn-ico" aria-hidden>
                      <MapPinCheck />
                    </span>
                  </button>
                  <button className="btn btn-ghost" disabled={busy} onClick={() => act(active, "cancel")}>
                    <span className="btn-text">I can no longer come</span>
                    <span className="btn-ico" aria-hidden>
                      <X />
                    </span>
                  </button>
                </div>
              ) : (
                <div className="btns-2">
                  <button className="btn btn-green btn-center" disabled={busy} onClick={() => act(shown, "accept")}>
                    <Check aria-hidden size={22} />
                    <span className="btn-text">Accept</span>
                  </button>
                  <button className="btn btn-dark btn-center" disabled={busy} onClick={() => act(shown, "decline")}>
                    <X aria-hidden size={22} />
                    <span className="btn-text">Decline</span>
                  </button>
                </div>
              )}
              {!active && (
                <p className="dim small">Say &ldquo;accept&rdquo; or &ldquo;decline&rdquo;. If you don&rsquo;t answer in 30 s, the next nearest is alerted.</p>
              )}
            </section>
          ) : (
            <section className="panel empty">
              <span className="radar" aria-hidden>
                <Radio />
              </span>
              <h2>Waiting for alerts</h2>
              <p className="mute">Keep this page open. Alerts appear here instantly, with sound and vibration.</p>
              <p className="dim small">Demo: on another device or tab, tap &ldquo;Someone collapsed&rdquo; and answer &ldquo;No response&rdquo;.</p>
            </section>
          )}

          {rows.length > 0 && (
            <section className="panel">
              <span className="label">Recent alerts</span>
              <ul className="alert-list">
                {rows.map((r) => (
                  <li key={r.alert.id} className={`alert-row alert-${r.alert.status}`}>
                    <span className="alert-name">
                      {r.incident?.condition.slice(0, 50) ?? "Incident"}
                      <small>{new Date(r.alert.sentAt).toLocaleTimeString()}</small>
                    </span>
                    <span className="alert-dist">{formatDistance(r.alert.distanceM)}</span>
                    <span className="alert-status">{r.alert.status.replace("_", " ")}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Page>
  );
}
