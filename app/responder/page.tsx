"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BellOff, BellRing, Check, MapPinCheck, Navigation, Radio, TriangleAlert, X } from "lucide-react";
import { LiveMap } from "@/components/LiveMap";
import { Page } from "@/components/Nav";
import { LAGOS_DEFAULT, distanceMeters, etaMinutes, formatDistance, offsetPoint } from "@/lib/geo";
import { fetchWithTimeout, postJson, useConfig, useLive } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { speak, unlockAudio, useListener } from "@/lib/client/voice";
import { haptic, vibratePattern } from "@/lib/client/haptics";
import { clearAlertNotifications, enablePush, pushSupport, sendTestPush, type PushState } from "@/lib/client/push";
import { alertOpen } from "@/lib/alerts";
import type { Alert, Incident } from "@/lib/types";
import { LINES } from "@/lib/voice-lines";

/**
 * A loud, continuous wailing siren (rising and falling 600–1300 Hz) from the
 * Web Audio API. Returns a function that stops it.
 */
function startSiren(): () => void {
  const ctx = unlockAudio();
  if (!ctx) return () => {};
  const osc = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  const out = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.value = 950;
  lfo.type = "triangle";
  lfo.frequency.value = 0.45; // one rise and fall about every 2.2 s
  depth.gain.value = 350;
  tone.type = "lowpass";
  tone.frequency.value = 3200;
  out.gain.setValueAtTime(0.0001, ctx.currentTime);
  out.gain.exponentialRampToValueAtTime(0.7, ctx.currentTime + 0.15);
  lfo.connect(depth).connect(osc.frequency);
  osc.connect(tone).connect(out).connect(ctx.destination);
  osc.start();
  lfo.start();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    try {
      out.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      osc.stop(ctx.currentTime + 0.3);
      lfo.stop(ctx.currentTime + 0.3);
    } catch {
      /* already stopped */
    }
  };
}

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
  const [locNote, setLocNote] = useState("");
  const [busy, setBusy] = useState(false);
  const seen = useRef(new Set<string>());
  const me = prefs.responder;

  useEffect(() => {
    if (ready) {
      setName(me.name ?? prefs.name ?? "");
      setRole(me.role ?? "First-aid trained");
      setPhone(me.phone ?? "");
      setSharePhone(Boolean(me.sharePhone));
      // Still on call after the app was closed: on call stays on until they go off call.
      if (me.onCall && (me.name ?? prefs.name)) setOnCall(true);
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
      setLocNote("This browser does not share location. You are still on call and will get alerts.");
      return;
    }
    let got = false;
    const ok = (p: GeolocationPosition) => {
      got = true;
      setLocNote("");
      setPosition({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
    };
    const fail = (e: GeolocationPositionError) => {
      if (got) return;
      setLocNote(
        e.code === e.PERMISSION_DENIED
          ? "Location is blocked in this browser. You are still on call and will get alerts."
          : "Location is slow to arrive. You are still on call and will get alerts.",
      );
    };
    // A quick rough fix first (Wi-Fi / cell), then precise GPS. Neither is needed to get alerts.
    navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 });
    const watch = navigator.geolocation.watchPosition(ok, fail, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 });
    const slow = setTimeout(() => {
      if (!got) setLocNote("Still looking for your location. You are already on call and will get alerts.");
    }, 8_000);
    return () => {
      clearTimeout(slow);
      navigator.geolocation.clearWatch(watch);
    };
  }, [onCall, demoLocation]);

  // The first sign-in must finish before another starts, or one phone
  // registers several times (and fills every alert slot by itself).
  const joining = useRef<Promise<unknown> | null>(null);
  const idRef = useRef<{ id?: string; token?: string }>({});
  useEffect(() => {
    if (me.id && me.token) idRef.current = { id: me.id, token: me.token };
  }, [me.id, me.token]);

  const lastBeat = useRef(0);
  const heartbeat = useCallback(
    async (available: boolean) => {
      // Goes on call even before (or without) a location: the demo setting alerts every phone on call.
      if (!name.trim()) return;
      lastBeat.current = Date.now();
      if (!idRef.current.id && joining.current) await joining.current.catch(() => undefined);
      const { id, token } = idRef.current.id ? idRef.current : { id: me.id, token: me.token };
      try {
        const request = postJson<{ id: string; token: string }>("/api/responders", {
          id,
          token,
          name: name.trim(),
          role,
          ...(position ? { lat: position.lat, lng: position.lng, accuracy: position.accuracy } : {}),
          available,
          sharePhone: sharePhone && Boolean(phone.trim()),
          ...(sharePhone && phone.trim() ? { phone: phone.trim() } : {}),
        });
        if (!id) joining.current = request;
        const res = await request;
        idRef.current = { id: res.id, token: res.token };
        if (res.id !== me.id || res.token !== me.token) update({ responder: { id: res.id, token: res.token, name, role, phone, sharePhone, onCall: available } });
        setError("");
      } catch (e) {
        if ((e as { status?: number }).status === 403) {
          idRef.current = {};
          update({ responder: { name, role, phone, sharePhone } });
        }
        setError((e as Error).message);
      }
    },
    [position, name, role, phone, sharePhone, me.id, me.token, update],
  );

  // Heartbeat every 15 s while on call, and on a new position (at most every 8 s).
  useEffect(() => {
    if (!onCall) return;
    if (!idRef.current.id || Date.now() - lastBeat.current > 8_000) void heartbeat(true);
    const t = setInterval(() => void heartbeat(true), 15_000);
    return () => clearInterval(t);
  }, [onCall, position, heartbeat]);

  const refresh = useCallback(async () => {
    if (!me.id || !me.token) return false;
    try {
      const r = await fetchWithTimeout(`/api/responders?id=${encodeURIComponent(me.id)}&token=${encodeURIComponent(me.token)}`, { cache: "no-store" }, 10_000);
      if (!r.ok) return false;
      setRows(((await r.json()) as { alerts: Row[] }).alerts);
      return true;
    } catch {
      return false;
    }
  }, [me.id, me.token]);
  const live = useLive(refresh, onCall && Boolean(me.id));
  useEffect(() => void refresh(), [refresh]);

  // Phones pause pages in the background (iPhone stops them completely).
  // Coming back to FREX: report in straight away and fetch any waiting alert.
  const [wasAway, setWasAway] = useState(false);
  useEffect(() => {
    if (!onCall) return;
    const onVis = () => {
      if (document.visibilityState === "hidden") setWasAway(true);
      else {
        void clearAlertNotifications();
        void heartbeat(true);
        void refresh();
      }
    };
    void clearAlertNotifications();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [onCall, heartbeat, refresh]);

  // Lock-screen alerts: on once the responder has an id and allowed notifications.
  const [pushState, setPushState] = useState<PushState>("checking");
  const [pushNote, setPushNote] = useState("");
  useEffect(() => {
    if (!onCall) return;
    const support = pushSupport();
    if (support !== "ok") return setPushState(support);
    if (!me.id || !me.token) return;
    if (Notification.permission !== "granted") return setPushState(Notification.permission === "denied" ? "denied" : "off");
    enablePush(me.id, me.token, false)
      .then(setPushState)
      .catch((e: Error) => {
        setPushState("error");
        setPushNote(e.message);
      });
  }, [onCall, me.id, me.token]);
  const turnOnPush = async () => {
    setPushNote("");
    if (!me.id || !me.token) {
      setPushNote("Wait a moment until FREX has your location, then try again.");
      return;
    }
    try {
      setPushState(await enablePush(me.id, me.token, true));
    } catch (e) {
      setPushState("error");
      setPushNote((e as Error).message);
    }
  };
  const testPush = async () => {
    if (!me.id || !me.token) return;
    setPushNote("Test alert coming in 5 seconds. Lock your phone now.");
    try {
      const r = await sendTestPush(me.id, me.token);
      setPushNote(r.result === "sent" ? "Test alert sent. It should be on your lock screen." : `The test alert was not delivered (${r.result}).`);
    } catch (e) {
      setPushNote((e as Error).message);
    }
  };
  const pushOn = pushState === "on";

  const pending = rows.find((r) => alertOpen(r.alert, r.incident));
  const active = rows.find((r) => r.alert.status === "accepted" && r.incident && ["accepted", "searching"].includes(r.incident.status));

  // Keep the screen awake while on call: a phone that sleeps stops getting alerts.
  useEffect(() => {
    if (!onCall) return;
    type WL = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WL> } };
    if (!nav.wakeLock) return;
    let lock: WL | null = null;
    let stopped = false;
    const grab = () => {
      if (document.visibilityState !== "visible") return;
      nav.wakeLock!.request("screen").then((l) => (stopped ? void l.release() : (lock = l))).catch(() => {});
    };
    grab();
    document.addEventListener("visibilitychange", grab);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", grab);
      void lock?.release().catch(() => {});
    };
  }, [onCall]);

  // Browsers only play sound after a tap. After a reload the page has had none,
  // so the first tap anywhere turns the alarm sound on.
  const [soundOn, setSoundOn] = useState(false);
  useEffect(() => {
    if (!onCall) return;
    const tryUnlock = () => {
      const ctx = unlockAudio();
      if (!ctx) return;
      if (ctx.state === "running") setSoundOn(true);
      else void ctx.resume().then(() => setSoundOn(ctx.state === "running")).catch(() => undefined);
    };
    tryUnlock();
    document.addEventListener("pointerdown", tryUnlock);
    document.addEventListener("touchend", tryUnlock);
    document.addEventListener("keydown", tryUnlock);
    return () => {
      document.removeEventListener("pointerdown", tryUnlock);
      document.removeEventListener("touchend", tryUnlock);
      document.removeEventListener("keydown", tryUnlock);
    };
  }, [onCall]);

  // A new alert sounds a continuous siren and repeats a strong vibration
  // until the responder answers (or the 30 s timeout passes it on). No voice.
  const pendingId = pending?.alert.id;
  useEffect(() => {
    if (!pending || !pendingId) return;
    const first = !seen.current.has(pendingId);
    seen.current.add(pendingId);
    const stopSiren = startSiren();
    const buzz = () => vibratePattern([800, 200, 800], true);
    buzz();
    // The tab title flashes too, for a phone showing another tab.
    const title = document.title;
    let flip = false;
    const t = setInterval(() => {
      buzz();
      flip = !flip;
      document.title = flip ? "EMERGENCY - FREX" : title;
    }, 2000);
    if (first && typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        new Notification("FREX emergency nearby", {
          body: pending.alert.distanceUnknown
            ? "DEMO: someone pressed SOS. Open FREX to accept or decline."
            : `Emergency ${formatDistance(pending.alert.distanceM)} away. Open FREX to accept or decline.`,
          tag: pendingId,
          requireInteraction: true,
        });
      } catch {
        /* some mobiles need the service worker; the page alert still shows */
      }
    }
    return () => {
      clearInterval(t);
      document.title = title;
      stopSiren();
      vibratePattern(0, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingId]);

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
    update({ responder: { ...me, name: name.trim(), role, phone: phone.trim(), sharePhone, onCall: true } });
    // Asked straight from the tap (iPhone requires it). Lock-screen alerts switch on once FREX has your location.
    if (pushSupport() === "ok" && Notification.permission === "default") {
      void Notification.requestPermission().then((p) => setPushState(p === "granted" ? "checking" : p === "denied" ? "denied" : "off"));
    }
    setOnCall(true);
  };
  const goOffCall = async () => {
    await heartbeat(false);
    update({ responder: { ...me, onCall: false } });
    setOnCall(false);
  };

  const shown = active ?? pending;
  const scene = shown?.incident;
  // Distance to the scene, unless neither side of it is known.
  const sceneDistance = scene && shown ? (position ? distanceMeters(position, scene) : shown.alert.distanceUnknown ? null : shown.alert.distanceM) : null;

  const conn: { tone: "ok" | "busy" | "bad"; title: string; detail: string } = !me.id
    ? { tone: "busy", title: "Connecting…", detail: "Putting you on call." }
    : live === "live"
      ? { tone: "ok", title: "Connected.", detail: "Live: alerts arrive instantly." }
      : live === "polling"
        ? { tone: "ok", title: "Connected.", detail: "Checking for alerts every 4 seconds." }
        : live === "offline"
          ? { tone: "bad", title: "No connection.", detail: "Retrying by itself. Alerts arrive as soon as it is back." }
          : { tone: "busy", title: "Connecting…", detail: "" };

  return (
    <Page title="Responder">
      {!onCall ? (
        <>
          <section className="stack enter">
            <h1 className="set-h1">Be a FREX responder</h1>
            <p className="lead">Go on call, and FREX alerts you when someone nearby needs help.</p>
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
            <details className="sm-more">
              <summary>For demos</summary>
              <label className="toggle">
                <span>
                  Use demo location
                  <small>Yaba, Lagos, instead of your GPS.</small>
                </span>
                <input type="checkbox" checked={demoLocation} onChange={(e) => setDemoLocation(e.target.checked)} />
              </label>
            </details>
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
                  {position ? (demoLocation ? "Demo location, Yaba" : `Location ±${Math.round(position.accuracy ?? 0)} m`) : "No location yet (alerts still work)"}
                </small>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={goOffCall}>
                <span className="btn-text">Go off call</span>
              </button>
            </div>
            <p className={`conn conn-${conn.tone}`} role="status" aria-live="polite">
              <span className="conn-dot" aria-hidden />
              <span>
                <strong>{conn.title}</strong> {conn.detail}
              </span>
            </p>
            {config?.demoAlertAll && (
              <p className="demo-flag">
                <strong>DEMO SETTING ON</strong> Every SOS alerts every phone on call, at any distance, even with no location. No real 112 or 767 calls
                are made.
              </p>
            )}
            {locNote && !position && <p className="dim small">{locNote}</p>}
            {!soundOn && <p className="dim small">Tap anywhere once so the alarm can make a sound.</p>}
            {error && (
              <p className="note">
                <TriangleAlert aria-hidden />
                {error}
              </p>
            )}
          </section>

          {!shown && (
            <section className={`panel push-panel ${pushOn ? "push-on" : ""}`}>
              <div className="row">
                <span className="push-ico" aria-hidden>
                  {pushOn ? <BellRing /> : <BellOff />}
                </span>
                <div className="grow stack" style={{ gap: "0.15rem" }}>
                  <strong>{pushOn ? "Lock-screen alerts are on" : "Lock-screen alerts are off"}</strong>
                  <small className="mute">
                    {pushOn
                      ? "Use your phone normally or lock it. If someone nearby needs help, FREX alerts you every 25 seconds until you answer."
                      : pushState === "needs-install"
                        ? "On iPhone, add FREX to your Home Screen first: tap Share, then Add to Home Screen, then open FREX from the new icon and go on call."
                        : pushState === "denied"
                          ? "Notifications are blocked for FREX. Allow them in your phone's Settings, under Notifications, then come back."
                          : pushState === "unsupported"
                            ? "This browser can't alert you while FREX is closed. Keep FREX open on screen, or use Chrome on Android or FREX from an iPhone Home Screen."
                            : pushState === "checking"
                              ? "Setting up…"
                              : "Turn them on so FREX can reach you when your phone is locked or you're in another app."}
                  </small>
                </div>
              </div>
              {pushOn ? (
                <button className="btn btn-ghost btn-sm" onClick={testPush}>
                  <span className="btn-text">Send me a test alert</span>
                </button>
              ) : ["off", "error", "not-ready"].includes(pushState) ? (
                <button className="btn btn-red" onClick={turnOnPush}>
                  <span className="btn-text">Turn on lock-screen alerts</span>
                  <span className="btn-ico" aria-hidden>
                    <BellRing />
                  </span>
                </button>
              ) : null}
              {pushNote && <p className="dim small">{pushNote}</p>}
            </section>
          )}

          {shown && scene ? (
            <section className={`panel ${active ? "incoming-active" : "incoming-ring incoming-full"}`} aria-live="assertive">
              {!active && <span className="incoming-pulse" aria-hidden />}
              <p className="label">
                {active ? "You accepted" : shown.alert.demoBroadcast ? "DEMO · Emergency alert" : "Emergency nearby"}
              </p>
              <h1 className="step-title">{scene.condition}</h1>
              {sceneDistance !== null ? (
                <p className="big-num">
                  {formatDistance(sceneDistance)}
                  <span className="mute small">, about {etaMinutes(sceneDistance)} min</span>
                </p>
              ) : (
                <p className="mute">Your location is not shared, so the distance is unknown. The scene is on the map.</p>
              )}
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
                <p className="dim small">
                  {shown.alert.demoBroadcast
                    ? "Tap Accept or Decline. DEMO: every phone on call got this alert; the first to accept is sent."
                    : "Say “accept” or “decline”. After 30 s the next nearest is alerted too, but you can still accept until someone is on the way."}
                </p>
              )}
            </section>
          ) : (
            <section className="panel empty">
              <span className="radar" aria-hidden>
                <Radio />
              </span>
              <h2>Waiting for alerts</h2>
              {pushOn ? (
                <p className="mute">You can close FREX. You stay on call until you tap Go off call.</p>
              ) : (
                <p className="mute">
                  Keep FREX open <strong>on screen</strong>, with the screen on. If you switch apps or lock the phone, alerts stop until you
                  come back.
                </p>
              )}
              {wasAway && !pushOn && (
                <p className="note">
                  <TriangleAlert aria-hidden />
                  You left FREX, so alerts were paused. You&rsquo;re back on call now.
                </p>
              )}
              <p className="dim small">To test: press SOS on another phone or tab.</p>
            </section>
          )}

          {rows.length > 0 && (
            <details className="panel sm-more">
              <summary>Recent alerts ({rows.length})</summary>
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
            </details>
          )}
        </>
      )}
    </Page>
  );
}
