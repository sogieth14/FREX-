"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ShieldAlert, X } from "lucide-react";
import { alertOpen } from "@/lib/alerts";
import { startAlarm } from "@/lib/client/alarm";
import { fetchWithTimeout, postJson, useLive } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { clearAlertNotifications, onPushArrived } from "@/lib/client/push";
import { useReadiness } from "@/lib/client/readiness";
import { unlockAudio } from "@/lib/client/voice";
import { formatDistance } from "@/lib/geo";
import type { Alert, Incident } from "@/lib/types";

interface Row {
  alert: Alert;
  incident: Incident | null;
}

/** Screens that run their own responder logic, or a live emergency that must not be interrupted. */
const OWN_SCREENS = ["/responder", "/check"];
const QUIET_SCREENS = ["/sos", "/emergency", "/other", "/voice"];

/**
 * Keeps an on-call responder on call and alerted on every FREX screen, not
 * just the Responder tab: checks in every 15 s, watches for alerts (realtime
 * plus polling), and rings a full-screen alarm with Accept / Decline. This is
 * the in-app alert that still works when lock-screen alerts fail.
 */
export function ResponderWatcher() {
  const path = usePathname() ?? "/";
  const router = useRouter();
  const { prefs, update } = usePrefs();
  const me = prefs.responder;
  const onCall = Boolean(me.onCall && me.id && me.token);
  const active = onCall && !OWN_SCREENS.includes(path) && !QUIET_SCREENS.includes(path);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  // Check in, keeping the last known location (sent from the Responder tab).
  const checkIn = useCallback(async () => {
    if (!me.id || !me.token) return;
    try {
      await postJson("/api/responders", {
        id: me.id,
        token: me.token,
        name: me.name || prefs.name || "Responder",
        role: me.role || "First-aid trained",
        available: true,
        sharePhone: Boolean(me.sharePhone && me.phone),
        ...(me.sharePhone && me.phone ? { phone: me.phone } : {}),
      });
    } catch (e) {
      if ((e as { status?: number }).status === 403) update({ responder: { ...me, id: undefined, token: undefined, onCall: false } });
    }
  }, [me, prefs.name, update]);

  useEffect(() => {
    if (!active) return;
    void checkIn();
    const t = setInterval(() => void checkIn(), 15_000);
    const onVis = () => {
      if (document.visibilityState === "visible") void checkIn();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [active, checkIn]);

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
  const live = useLive(refresh, active);

  // A lock-screen alert arrived while FREX is open: fetch it now.
  useEffect(() => (active ? onPushArrived(() => void refresh()) : undefined), [active, refresh]);

  // Sound needs one tap per page load.
  useEffect(() => {
    if (!active) return;
    const tap = () => void unlockAudio();
    document.addEventListener("pointerdown", tap);
    document.addEventListener("keydown", tap);
    return () => {
      document.removeEventListener("pointerdown", tap);
      document.removeEventListener("keydown", tap);
    };
  }, [active]);

  const pending = active ? rows.find((r) => alertOpen(r.alert, r.incident)) : undefined;
  const pendingId = pending?.alert.id;
  useEffect(() => {
    if (!pendingId) return;
    void clearAlertNotifications();
    return startAlarm();
  }, [pendingId]);

  const act = async (row: Row, action: "accept" | "decline") => {
    if (!me.id || !me.token) return;
    setBusy(true);
    setNote("");
    try {
      await postJson(`/api/incidents/${row.alert.incidentId}/respond`, { responderId: me.id, token: me.token, action });
      if (action === "accept") router.push("/responder");
      await refresh();
    } catch (e) {
      setNote((e as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const ready = useReadiness();
  if (!onCall || OWN_SCREENS.includes(path) || QUIET_SCREENS.includes(path)) return null;

  if (pending?.incident) {
    const scene = pending.incident;
    return (
      <section className="panel incoming-ring incoming-full watcher-alert" role="alertdialog" aria-modal="true" aria-labelledby="watch-h">
        <span className="incoming-pulse" aria-hidden />
        <p className="label">{pending.alert.demoBroadcast ? "DEMO · Emergency alert" : "Emergency nearby"}</p>
        <h1 id="watch-h" className="step-title">
          {scene.condition}
        </h1>
        <p className="big-num">{pending.alert.distanceUnknown ? "Distance unknown" : formatDistance(pending.alert.distanceM)}</p>
        <div className="btns-2">
          <button className="btn btn-green btn-center" disabled={busy} onClick={() => act(pending, "accept")}>
            <Check aria-hidden size={22} />
            <span className="btn-text">Accept</span>
          </button>
          <button className="btn btn-dark btn-center" disabled={busy} onClick={() => act(pending, "decline")}>
            <X aria-hidden size={22} />
            <span className="btn-text">Decline</span>
          </button>
        </div>
        <Link className="btn btn-ghost btn-sm" href="/responder">
          <span className="btn-text">See the map first</span>
        </Link>
        {note && <p className="note">{note}</p>}
      </section>
    );
  }

  // Red bar on every screen while something would stop alerts reaching this phone.
  if (!ready.known) return null;
  const notifOk = ready.notif === "granted";
  const problems = [
    live === "offline" && "no connection",
    !notifOk && (ready.notif === "denied" ? "notifications blocked" : "notifications off"),
    ready.location === "denied" && "location off",
  ].filter(Boolean) as string[];
  if (!problems.length) return null;
  return (
    <Link href="/check" className="watch-bar" role="alert">
      <ShieldAlert aria-hidden />
      <span>
        On call, but {problems.join(", ")}. <u>Fix it</u>
      </span>
    </Link>
  );
}
