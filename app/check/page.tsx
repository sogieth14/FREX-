"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, CircleX, LoaderCircle, Minus } from "lucide-react";
import { Page } from "@/components/Nav";
import { DeniedSteps, EnableAlertsButton, InstallSteps } from "@/components/AlertSetup";
import { canVibrate, testAlarm } from "@/lib/client/alarm";
import { fetchWithTimeout, postJson, useLive } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { enablePush, onPushArrived, sendTestPush } from "@/lib/client/push";
import { useReadiness } from "@/lib/client/readiness";
import { unlockAudio } from "@/lib/client/voice";

type Status = "idle" | "running" | "pass" | "warn" | "fail" | "na";
interface Result {
  status: Status;
  detail: string;
}
const idle = (detail = "Not tested yet."): Result => ({ status: "idle", detail });

const ICON: Record<Status, JSX.Element> = {
  idle: <Minus aria-hidden />,
  running: <LoaderCircle aria-hidden className="spin" />,
  pass: <CircleCheck aria-hidden />,
  warn: <CircleAlert aria-hidden />,
  fail: <CircleX aria-hidden />,
  na: <Minus aria-hidden />,
};
const WORD: Record<Status, string> = { idle: "Not tested", running: "Testing", pass: "Pass", warn: "Works, with a catch", fail: "Fail", na: "Not needed" };

function Row({ title, result, children }: { title: string; result: Result; children?: React.ReactNode }) {
  return (
    <li className={`check-row check-${result.status}`}>
      <span className="check-ico">{ICON[result.status]}</span>
      <span className="grow">
        <strong>{title}</strong>
        <small>
          <b>{WORD[result.status]}.</b> {result.detail}
        </small>
        {children}
      </span>
    </li>
  );
}

/**
 * Pre-flight check for responders: is this phone really ready to be alerted?
 * Each line is tested for real (the push test sends a real lock-screen alert
 * and waits for it to arrive on this phone), with pass or fail.
 */
export default function CheckPage() {
  const { prefs, update, ready: prefsReady } = usePrefs();
  const { platform, notif, location } = useReadiness();
  const [loc, setLoc] = useState<Result>(idle());
  const [server, setServer] = useState<Result>(idle());
  const [push, setPush] = useState<Result>(idle("Needs notifications allowed first."));
  const [sound, setSound] = useState<Result>(idle());
  const [buzz, setBuzz] = useState<Result>(idle());
  const [askSound, setAskSound] = useState(false);
  const [askBuzz, setAskBuzz] = useState(false);
  const [running, setRunning] = useState(false);

  // The live link: same connection the Responder screen uses.
  const ping = useCallback(async () => {
    try {
      return (await fetchWithTimeout("/api/health", { cache: "no-store" }, 8_000)).ok;
    } catch {
      return false;
    }
  }, []);
  const live = useLive(ping, true);
  const liveResult: Result =
    live === "live"
      ? { status: "pass", detail: "Live link open: alerts arrive instantly." }
      : live === "polling"
        ? { status: "warn", detail: "The instant link is blocked on this network, so FREX checks every 4 seconds instead. Alerts arrive within about 5 seconds." }
        : live === "offline"
          ? { status: "fail", detail: "No connection. Check mobile data or Wi-Fi." }
          : { status: "running", detail: "Connecting…" };

  const home: Result = platform.ios
    ? platform.standalone
      ? { status: "pass", detail: "Opened from the Home Screen icon." }
      : { status: "fail", detail: "Opened in a browser tab. iPhone only sends alerts to the Home Screen app." }
    : { status: "na", detail: platform.android ? "Android sends alerts to the browser too." : "Only needed on iPhone." };

  const notifResult: Result =
    notif === "granted"
      ? { status: "pass", detail: "Allowed." }
      : notif === "denied"
        ? { status: "fail", detail: "Blocked. Only your phone's settings can undo this (steps below)." }
        : notif === "needs-install"
          ? { status: "fail", detail: "Not possible in a browser tab on iPhone. Add FREX to your Home Screen first." }
          : notif === "old-ios"
            ? { status: "fail", detail: "Needs iOS 16.4 or later." }
            : notif === "unsupported"
              ? { status: "fail", detail: "This browser has no lock-screen alerts. Use Chrome on Android, or the Home Screen app on iPhone." }
              : { status: "fail", detail: "Not allowed yet. Tap Turn on alerts below." };

  const testLocation = () =>
    new Promise<void>((done) => {
      if (!navigator.geolocation) {
        setLoc({ status: "fail", detail: "This browser does not share location." });
        return done();
      }
      setLoc({ status: "running", detail: "Asking your phone where you are…" });
      navigator.geolocation.getCurrentPosition(
        (p) => {
          setLoc({ status: "pass", detail: `Found, accurate to about ${Math.round(p.coords.accuracy)} m.` });
          done();
        },
        (e) => {
          setLoc(
            e.code === e.PERMISSION_DENIED
              ? {
                  status: "fail",
                  detail: platform.ios
                    ? "Blocked. iPhone Settings, Privacy & Security, Location Services: turn it on, then Safari Websites (or FREX): While Using."
                    : "Blocked. Tap the lock icon by the web address, Permissions, Location: Allow.",
                }
              : { status: "warn", detail: "No location yet (indoors or weak signal). You still get alerts; responders just can't see your distance." },
          );
          done();
        },
        { enableHighAccuracy: false, timeout: 12_000, maximumAge: 60_000 },
      );
    });

  const testServer = async () => {
    setServer({ status: "running", detail: "Contacting FREX…" });
    const start = performance.now();
    try {
      const r = await fetchWithTimeout("/api/responders", { cache: "no-store" }, 10_000);
      const ms = Math.round(performance.now() - start);
      if (!r.ok) return setServer({ status: "fail", detail: `FREX answered with an error (${r.status}).` });
      setServer(
        ms > 4_000
          ? { status: "warn", detail: `Answered, but slowly (${(ms / 1000).toFixed(1)} s). Alerts may be a few seconds late.` }
          : { status: "pass", detail: `FREX and its database answered in ${ms} ms.` },
      );
    } catch {
      setServer({ status: "fail", detail: "FREX did not answer in 10 seconds. Check mobile data or Wi-Fi." });
    }
  };

  // Signs this phone up quietly (not on call) so the push test has someone to send to.
  const identity = async () => {
    const r = prefs.responder;
    if (r.id && r.token) return { id: r.id, token: r.token };
    const res = await postJson<{ id: string; token: string }>("/api/responders", {
      name: r.name || prefs.name || "FREX check",
      role: r.role || "First-aid trained",
      available: false,
    });
    update({ responder: { ...r, id: res.id, token: res.token, onCall: false } });
    return res;
  };

  const waiting = useRef<(() => void) | null>(null);
  const testPush = async () => {
    if (notif !== "granted") {
      setPush({ status: "fail", detail: "Allow notifications first (above), then test again." });
      return;
    }
    setPush({ status: "running", detail: "Setting up alerts on this phone…" });
    try {
      const { id, token } = await identity();
      const state = await enablePush(id, token, false);
      if (state !== "on") return setPush({ status: "fail", detail: `This phone could not sign up for alerts (${state}). Try again in a moment.` });
      setPush({ status: "running", detail: "Sending a real test alert. It arrives in about 5 seconds; you can lock the phone to see it there." });
      const arrived = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), 30_000);
        const stop = onPushArrived((d) => {
          if (!d.tag || d.tag.startsWith("frex-test")) {
            clearTimeout(timer);
            stop();
            resolve(true);
          }
        });
        waiting.current = () => {
          clearTimeout(timer);
          stop();
        };
      });
      const sent = await sendTestPush(id, token);
      if (sent.result !== "sent") {
        waiting.current?.();
        return setPush({ status: "fail", detail: `FREX could not send it (${sent.result}). Tap Turn on alerts again.` });
      }
      setPush(
        (await arrived)
          ? { status: "pass", detail: "A real alert arrived on this phone." }
          : {
              status: "fail",
              detail: platform.ios
                ? "Sent, but it never reached this phone. Check Settings, Notifications, FREX (Allow, Lock Screen, Sounds) and that Focus or Do Not Disturb is off."
                : "Sent, but it never reached this phone. Check that notifications for this browser are on in phone Settings, and battery saver is off.",
            },
      );
    } catch (e) {
      setPush({ status: "fail", detail: (e as Error).message });
    }
  };
  useEffect(() => () => waiting.current?.(), []);

  const playSound = () => {
    unlockAudio();
    testAlarm(2_000);
    setAskSound(true);
    setSound({ status: "running", detail: "Playing the alarm. Did you hear it?" });
  };
  const testVibrate = () => {
    if (!canVibrate()) return;
    navigator.vibrate([600, 150, 600]);
    setAskBuzz(true);
    setBuzz({ status: "running", detail: "Did the phone vibrate?" });
  };

  const runAll = async () => {
    unlockAudio();
    setRunning(true);
    await Promise.all([testLocation(), testServer()]);
    if (notif === "granted") await testPush();
    setRunning(false);
  };

  useEffect(() => {
    if (!canVibrate()) setBuzz({ status: "na", detail: platform.ios ? "iPhones don't let websites vibrate. FREX uses the alarm sound and lock-screen alert instead." : "This browser can't vibrate." });
  }, [platform.ios]);
  useEffect(() => {
    if (location === "denied") setLoc((l) => (l.status === "idle" ? { status: "fail", detail: "Blocked in your phone's settings." } : l));
  }, [location]);

  const critical = [platform.ios ? home : null, notifResult, server, liveResult, push, sound].filter(Boolean) as Result[];
  const fails = critical.filter((r) => r.status === "fail").length;
  const untested = critical.filter((r) => r.status === "idle" || r.status === "running").length;
  const verdict =
    fails > 0
      ? { tone: "bad", text: `Not ready: ${fails} problem${fails === 1 ? "" : "s"} would stop alerts reaching this phone.` }
      : untested > 0
        ? { tone: "busy", text: "Run every test below to be sure." }
        : { tone: "ok", text: "Ready. This phone will get alerts." };

  return (
    <Page title="Check">
      <section className="stack enter">
        <h1 className="set-h1">Is this phone ready for alerts?</h1>
        <p className="lead">FREX tests each thing for real, including sending a real test alert.</p>
      </section>

      <p className={`verdict verdict-${verdict.tone}`} role="status" aria-live="polite">
        {verdict.text}
      </p>

      <button className="btn btn-red btn-huge" onClick={() => void runAll()} disabled={running || !prefsReady}>
        <span className="btn-text">{running ? "Testing…" : "Run all tests"}</span>
      </button>

      <ul className="check-list">
        {platform.ios && (
          <Row title="Opened from the Home Screen" result={home}>
            {!platform.standalone && <InstallSteps platform={platform} />}
          </Row>
        )}
        <Row title="Notifications allowed" result={notifResult}>
          {notif === "denied" ? (
            <DeniedSteps platform={platform} />
          ) : notif === "default" ? (
            <EnableAlertsButton notif={notif} platform={platform} responderId={prefs.responder.id} token={prefs.responder.token} />
          ) : null}
        </Row>
        <Row title="Real test alert" result={push}>
          <button className="btn btn-dark btn-sm" disabled={push.status === "running" || notif !== "granted"} onClick={() => void testPush()}>
            <span className="btn-text">Send me a test alert</span>
          </button>
        </Row>
        <Row title="Connection to FREX" result={server}>
          <button className="btn btn-dark btn-sm" disabled={server.status === "running"} onClick={() => void testServer()}>
            <span className="btn-text">Test connection</span>
          </button>
        </Row>
        <Row title="Instant alert link" result={liveResult} />
        <Row title="Location" result={loc}>
          <button className="btn btn-dark btn-sm" disabled={loc.status === "running"} onClick={() => void testLocation()}>
            <span className="btn-text">Test location</span>
          </button>
        </Row>
        <Row title="Alarm sound" result={sound}>
          {askSound ? (
            <div className="btns-2">
              <button
                className="btn btn-green btn-sm"
                onClick={() => {
                  setAskSound(false);
                  setSound({ status: "pass", detail: "You heard the alarm." });
                }}
              >
                <span className="btn-text">I heard it</span>
              </button>
              <button
                className="btn btn-dark btn-sm"
                onClick={() => {
                  setAskSound(false);
                  setSound({
                    status: "fail",
                    detail: platform.ios
                      ? "Turn the volume up and the silent switch off (or Silent Mode off in Control Centre), then play it again."
                      : "Turn the media volume up, then play it again.",
                  });
                }}
              >
                <span className="btn-text">I didn&rsquo;t</span>
              </button>
            </div>
          ) : (
            <button className="btn btn-dark btn-sm" onClick={playSound}>
              <span className="btn-text">Play the alarm (2 s)</span>
            </button>
          )}
        </Row>
        <Row title="Vibration" result={buzz}>
          {buzz.status !== "na" &&
            (askBuzz ? (
              <div className="btns-2">
                <button
                  className="btn btn-green btn-sm"
                  onClick={() => {
                    setAskBuzz(false);
                    setBuzz({ status: "pass", detail: "Vibration works." });
                  }}
                >
                  <span className="btn-text">It vibrated</span>
                </button>
                <button
                  className="btn btn-dark btn-sm"
                  onClick={() => {
                    setAskBuzz(false);
                    setBuzz({ status: "warn", detail: "No vibration: check vibration is on in sound settings and battery saver is off." });
                  }}
                >
                  <span className="btn-text">It didn&rsquo;t</span>
                </button>
              </div>
            ) : (
              <button className="btn btn-dark btn-sm" onClick={testVibrate}>
                <span className="btn-text">Vibrate</span>
              </button>
            ))}
        </Row>
      </ul>

      <p className="dim small">
        Even with every test passed, keep FREX open on screen when you can: the in-app alarm is the backup if a lock-screen alert is late.{" "}
        <Link href="/responder">Back to Responder</Link>
      </p>
    </Page>
  );
}
