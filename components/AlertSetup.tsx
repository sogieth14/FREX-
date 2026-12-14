"use client";

import { useState } from "react";
import { BellRing, Copy, MapPinOff, Share, ShieldAlert, SquarePlus, WifiOff } from "lucide-react";
import { enablePush, type PushState } from "@/lib/client/push";
import type { LocState, NotifState, Platform } from "@/lib/client/readiness";

/**
 * iPhone: lock-screen alerts only work when FREX is opened from its Home
 * Screen icon. These are the exact steps, with the same icons Safari shows.
 */
export function InstallSteps({ platform }: { platform: Platform }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + "/responder");
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  if (platform.ios && platform.iosVersion && platform.iosVersion < 16.4) {
    return (
      <section className="panel setup-card setup-bad" aria-labelledby="old-ios-h">
        <h2 id="old-ios-h">Update your iPhone to get alerts</h2>
        <p>
          Your iPhone is on iOS {platform.iosVersion}. Alerts need iOS 16.4 or later: open <strong>Settings</strong>, then{" "}
          <strong>General</strong>, then <strong>Software Update</strong>.
        </p>
        <p className="dim small">Until then, keep FREX open on screen while on call. Alerts still show in the app.</p>
      </section>
    );
  }
  return (
    <section className="panel setup-card setup-bad" aria-labelledby="install-h">
      <p className="setup-tag">
        <ShieldAlert aria-hidden /> Alerts are off on this iPhone
      </p>
      <h2 id="install-h">Add FREX to your Home Screen</h2>
      <p>iPhones only send FREX alerts to the Home Screen app, not to a browser tab. It takes 20 seconds:</p>
      <ol className="setup-steps">
        {platform.iosOtherBrowser && (
          <li>
            <span className="step-n">0</span>
            <span>
              Open this page in <strong>Safari</strong> (this browser can&rsquo;t add it).{" "}
              <button className="link-btn" onClick={copy}>
                <Copy aria-hidden size={16} /> {copied ? "Link copied, paste it in Safari" : "Copy the link"}
              </button>
            </span>
          </li>
        )}
        <li>
          <span className="step-n">1</span>
          <span>
            Tap <strong>Share</strong> <Share aria-label="the Share icon" className="inline-ico" /> at the bottom of Safari (or top right on iPad).
          </span>
        </li>
        <li>
          <span className="step-n">2</span>
          <span>
            Scroll down and tap <strong>Add to Home Screen</strong> <SquarePlus aria-hidden className="inline-ico" />.
          </span>
        </li>
        <li>
          <span className="step-n">3</span>
          <span>
            Tap <strong>Add</strong>, top right.
          </span>
        </li>
        <li>
          <span className="step-n">4</span>
          <span>
            Close Safari and open <strong>FREX</strong> from the new icon on your Home Screen. Then go on call there and tap{" "}
            <strong>Turn on alerts</strong>.
          </span>
        </li>
      </ol>
    </section>
  );
}

/** How to undo a refusal: browsers never ask twice. */
export function DeniedSteps({ platform }: { platform: Platform }) {
  return (
    <div className="denied-steps">
      <strong>Notifications are blocked for FREX. Only your phone&rsquo;s settings can turn them back on:</strong>
      {platform.ios ? (
        <ol>
          <li>Open the iPhone <strong>Settings</strong> app.</li>
          <li>
            Tap <strong>Notifications</strong>, then <strong>FREX</strong>.
          </li>
          <li>
            Turn on <strong>Allow Notifications</strong>, and choose <strong>Lock Screen</strong>, <strong>Banners</strong> and{" "}
            <strong>Sounds</strong>.
          </li>
          <li>Come back to FREX. This page updates by itself.</li>
        </ol>
      ) : (
        <ol>
          <li>
            Tap the <strong>lock</strong> or <strong>settings</strong> icon next to the web address at the top.
          </li>
          <li>
            Tap <strong>Permissions</strong> (or <strong>Site settings</strong>), then <strong>Notifications</strong>, and choose{" "}
            <strong>Allow</strong>.
          </li>
          <li>
            If that is not there: phone <strong>Settings</strong>, <strong>Apps</strong>, your browser, <strong>Notifications</strong>, on.
          </li>
          <li>Come back to FREX. This page updates by itself.</li>
        </ol>
      )}
    </div>
  );
}

/**
 * The only place FREX asks for notification permission: a big button, so the
 * prompt always comes from a tap (iPhone shows nothing otherwise).
 */
export function EnableAlertsButton({
  notif,
  platform,
  responderId,
  token,
  onDone,
}: {
  notif: NotifState;
  platform: Platform;
  responderId?: string;
  token?: string;
  onDone?: (state: PushState, note?: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (notif === "needs-install" || notif === "old-ios") return <InstallSteps platform={platform} />;
  if (notif === "unsupported") {
    return (
      <section className="panel setup-card setup-bad">
        <p className="setup-tag">
          <ShieldAlert aria-hidden /> This browser can&rsquo;t show alerts when FREX is closed
        </p>
        <p>Keep FREX open on screen while on call: alerts still ring in the app. For lock-screen alerts use Chrome on Android.</p>
      </section>
    );
  }
  if (notif === "denied") {
    return (
      <section className="panel setup-card setup-bad">
        <DeniedSteps platform={platform} />
      </section>
    );
  }

  const tap = () => {
    setNote("");
    // First thing in the tap, before anything else waits: iPhone only shows the prompt then.
    const answer: Promise<NotificationPermission> =
      Notification.permission === "default" ? Promise.resolve(Notification.requestPermission()) : Promise.resolve(Notification.permission);
    setBusy(true);
    void answer
      .then(async (permission) => {
        if (permission !== "granted") {
          onDone?.(permission === "denied" ? "denied" : "off");
          if (permission !== "denied") setNote("FREX did not get permission. Tap the button again and choose Allow.");
          return;
        }
        if (!responderId || !token) {
          onDone?.("checking", "Allowed. FREX finishes setting up alerts once you are on call.");
          return;
        }
        const state = await enablePush(responderId, token, false);
        onDone?.(state);
        if (state !== "on") setNote("Allowed, but this phone could not sign up for alerts yet. Try again in a moment.");
      })
      .catch((e: Error) => {
        setNote(e.message);
        onDone?.("error", e.message);
      })
      .finally(() => setBusy(false));
  };

  return (
    <section className="panel setup-card setup-bad">
      <p className="setup-tag">
        <ShieldAlert aria-hidden /> Alerts are off on this phone
      </p>
      <button className="btn btn-red btn-huge" onClick={tap} disabled={busy}>
        <span className="btn-text">
          {granted(notif) ? "Finish turning on alerts" : "Turn on alerts"}
          <small>Then tap Allow when your phone asks</small>
        </span>
        <span className="btn-ico" aria-hidden>
          <BellRing />
        </span>
      </button>
      {note && <p className="dim small">{note}</p>}
    </section>
  );
}
const granted = (n: NotifState) => n === "granted";

/**
 * Red warnings for anything that would stop an alert reaching this phone.
 * Renders nothing when everything is fine.
 */
export function ReadinessWarnings({
  notif,
  pushOn,
  location,
  connection,
  compact,
}: {
  notif: NotifState;
  /** Lock-screen alerts are fully set up for this phone. */
  pushOn: boolean;
  location: LocState;
  connection: "ok" | "busy" | "bad";
  compact?: boolean;
}) {
  const items: { key: string; Icon: typeof WifiOff; text: string }[] = [];
  if (connection === "bad") items.push({ key: "conn", Icon: WifiOff, text: "No connection to FREX. Alerts can't arrive until it's back." });
  if (notif === "needs-install") items.push({ key: "notif", Icon: BellRing, text: "Notifications off: open FREX from your Home Screen icon." });
  else if (notif === "denied") items.push({ key: "notif", Icon: BellRing, text: "Notifications are blocked in your phone's settings." });
  else if (notif === "old-ios") items.push({ key: "notif", Icon: BellRing, text: "Notifications need iOS 16.4 or later." });
  else if (notif === "unsupported") items.push({ key: "notif", Icon: BellRing, text: "This browser can't alert you when FREX is closed." });
  else if (!pushOn) items.push({ key: "notif", Icon: BellRing, text: "Notifications are off. Tap Turn on alerts." });
  if (location === "denied") items.push({ key: "loc", Icon: MapPinOff, text: "Location is off, so nobody can see how far you are." });
  if (!items.length) return null;
  return (
    <div className={`warn-red ${compact ? "warn-compact" : ""}`} role="alert">
      {items.map(({ key, Icon, text }) => (
        <p key={key}>
          <Icon aria-hidden />
          <span>{text}</span>
        </p>
      ))}
    </div>
  );
}
