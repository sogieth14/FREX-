"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, MessageSquareText, RotateCcw, TriangleAlert } from "lucide-react";
import { sosMessage } from "@/lib/first-aid";
import { usePrefs } from "@/lib/client/prefs";
import { isNativeApp, nativeLocate, nativeSendSms } from "@/lib/client/native";

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent"; count: number; at: number; located: boolean; failed: string[] }
  | { kind: "failed"; reason: string };

/**
 * In the FREX Android app: the moment an emergency screen opens, text every
 * saved emergency contact from the SIM with the GPS location. No tap, no data.
 * In a browser this renders nothing (the screens keep their sms: link button).
 */
export function AutoSos({ condition }: { condition?: string }) {
  const { prefs, ready } = usePrefs();
  const [native, setNative] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const started = useRef(false);

  const send = async () => {
    const phones = prefs.contacts.map((c) => c.phone);
    if (!phones.length) return;
    setStatus({ kind: "sending" });
    const fix = await nativeLocate(8000);
    const message = sosMessage({ name: prefs.name, condition, lat: fix?.lat, lng: fix?.lng, accuracy: fix?.accuracy });
    const res = await nativeSendSms(phones, message);
    if (!res || res.sent === 0) {
      setStatus({ kind: "failed", reason: res && "error" in res && res.error ? String(res.error) : "The text could not be sent. Check the SMS permission and signal." });
      return;
    }
    setStatus({ kind: "sent", count: res.sent, at: Date.now(), located: Boolean(fix), failed: res.failed });
  };

  useEffect(() => {
    if (!ready || started.current) return;
    if (!isNativeApp()) return;
    setNative(true);
    started.current = true;
    if (prefs.contacts.length) void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  if (!native) return null;
  if (!prefs.contacts.length)
    return (
      <p className="note note-plain">
        <MessageSquareText aria-hidden />
        <span>
          No emergency contacts yet, so no SOS text was sent. <Link href="/setup">Add them</Link> and FREX texts them by itself next time.
        </span>
      </p>
    );
  if (status.kind === "sending")
    return (
      <p className="note note-plain" aria-live="polite">
        <MessageSquareText aria-hidden />
        Texting your emergency contacts with your location…
      </p>
    );
  if (status.kind === "sent")
    return (
      <div className="note note-green auto-sos" aria-live="polite">
        <CheckCircle2 aria-hidden />
        <span className="grow">
          SOS text sent to {status.count} contact{status.count === 1 ? "" : "s"} at{" "}
          {new Date(status.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          {status.located ? ", with your location." : ". Location wasn't ready yet."}
          {status.failed.length > 0 && ` Couldn't reach ${status.failed.join(", ")}.`}
        </span>
        <button className="btn btn-ghost btn-sm" onClick={() => void send()} aria-label="Send the SOS text again">
          <span className="btn-ico" aria-hidden>
            <RotateCcw />
          </span>
        </button>
      </div>
    );
  if (status.kind === "failed")
    return (
      <div className="note note-red auto-sos" aria-live="polite">
        <TriangleAlert aria-hidden />
        <span className="grow">{status.reason}</span>
        <button className="btn btn-dark btn-sm" onClick={() => void send()}>
          <span className="btn-text">Try again</span>
        </button>
      </div>
    );
  return null;
}
