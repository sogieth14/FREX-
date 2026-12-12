"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, FlaskConical, MessageSquareText, Phone, RotateCcw, TriangleAlert } from "lucide-react";
import { sosMessage } from "@/lib/first-aid";
import { usePrefs } from "@/lib/client/prefs";
import { isNativeApp, nativeCall, nativeLocate, nativeSendSms } from "@/lib/client/native";
import { haptic } from "@/lib/client/haptics";

export type SmsStatus =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent"; count: number; at: number; located: boolean; failed: string[] }
  | { kind: "failed"; reason: string };

export type CallStatus =
  | { kind: "none" }
  | { kind: "demo"; number: string }
  | { kind: "direct"; number: string }
  | { kind: "dialer"; number: string }
  | { kind: "failed"; number: string; reason: string };

export const DEMO_PREFIX = "[FREX DEMO, not a real emergency] ";

/**
 * In the FREX Android app: the moment SOS opens, call the emergency number and
 * text every saved emergency contact from the SIM with the GPS location.
 * In demo mode the call is skipped and the text is marked as a demo.
 * In a browser this renders nothing (the screen keeps its call and sms buttons).
 */
export interface AutoSosState {
  call: CallStatus;
  sms: SmsStatus;
  contacts: number;
  /** Send the SOS texts again. */
  resend: () => void;
}

export function AutoSos({
  condition,
  call = false,
  quiet = false,
  onState,
}: {
  condition?: string;
  call?: boolean;
  /** Render nothing: the screen shows the state itself, through onState. */
  quiet?: boolean;
  /** Called in the FREX Android app whenever the call or text status changes. */
  onState?: (state: AutoSosState) => void;
}) {
  const { prefs, ready } = usePrefs();
  const [native, setNative] = useState(false);
  const [status, setStatus] = useState<SmsStatus>({ kind: "idle" });
  const [callStatus, setCallStatus] = useState<CallStatus>({ kind: "none" });
  const started = useRef(false);

  const placeCall = async () => {
    const number = prefs.emergencyNumber || "112";
    if (prefs.demoMode) {
      setCallStatus({ kind: "demo", number });
      return;
    }
    const res = await nativeCall(number);
    if (!res || "error" in res) setCallStatus({ kind: "failed", number, reason: res && "error" in res ? res.error : "No phone app." });
    else setCallStatus({ kind: res.direct ? "direct" : "dialer", number });
  };

  const send = async () => {
    const phones = prefs.contacts.map((c) => c.phone);
    if (!phones.length) return;
    setStatus({ kind: "sending" });
    const fix = await nativeLocate(8000);
    const message = (prefs.demoMode ? DEMO_PREFIX : "") + sosMessage({ name: prefs.name, condition, lat: fix?.lat, lng: fix?.lng, accuracy: fix?.accuracy });
    const res = await nativeSendSms(phones, message);
    if (!res || res.sent === 0) {
      setStatus({ kind: "failed", reason: res && "error" in res && res.error ? String(res.error) : "The text could not be sent. Check the SMS permission and signal." });
      haptic("error");
      return;
    }
    setStatus({ kind: "sent", count: res.sent, at: Date.now(), located: Boolean(fix), failed: res.failed });
    haptic("success");
  };

  useEffect(() => {
    if (!ready || started.current) return;
    if (!isNativeApp()) return;
    setNative(true);
    started.current = true;
    // The call goes first: every second counts. The texts follow while it rings.
    if (call) void placeCall();
    if (prefs.contacts.length) void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  useEffect(() => {
    if (native) onState?.({ call: callStatus, sms: status, contacts: prefs.contacts.length, resend: () => void send() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [native, callStatus, status, prefs.contacts.length]);

  if (!native || quiet) return null;

  const callNote =
    callStatus.kind === "demo" ? (
      <div className="note note-demo auto-sos" aria-live="polite">
        <FlaskConical aria-hidden />
        <span className="grow">
          <strong>Demo mode:</strong> no emergency call made. For real, FREX would be calling {callStatus.number} now.{" "}
          <Link href="/settings#sos-mode">Change</Link>
        </span>
      </div>
    ) : callStatus.kind === "direct" ? (
      <p className="note note-green" aria-live="polite">
        <Phone aria-hidden />
        Calling {callStatus.number}. Put it on speaker and come back here for the steps.
      </p>
    ) : callStatus.kind === "dialer" ? (
      <p className="note note-red" aria-live="polite">
        <Phone aria-hidden />
        {callStatus.number} is typed in for you. Press the green call button. Android doesn&rsquo;t let apps ring emergency numbers by themselves.
      </p>
    ) : callStatus.kind === "failed" ? (
      <p className="note note-red" aria-live="polite">
        <TriangleAlert aria-hidden />
        Couldn&rsquo;t start the call. Tap Call {callStatus.number} above.
      </p>
    ) : null;

  let smsNote: React.ReactNode = null;
  if (!prefs.contacts.length)
    smsNote = (
      <p className="note note-plain">
        <MessageSquareText aria-hidden />
        <span>
          No emergency contacts yet, so no SOS text was sent. <Link href="/setup">Add them</Link> and FREX texts them by itself next time.
        </span>
      </p>
    );
  else if (status.kind === "sending")
    smsNote = (
      <p className="note note-plain" aria-live="polite">
        <MessageSquareText aria-hidden />
        Texting your emergency contacts with your location…
      </p>
    );
  else if (status.kind === "sent")
    smsNote = (
      <div className="note note-green auto-sos" aria-live="polite">
        <CheckCircle2 aria-hidden />
        <span className="grow">
          {prefs.demoMode ? "Demo " : "SOS "}text sent to {status.count} contact{status.count === 1 ? "" : "s"} at{" "}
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
  else if (status.kind === "failed")
    smsNote = (
      <div className="note note-red auto-sos" aria-live="polite">
        <TriangleAlert aria-hidden />
        <span className="grow">{status.reason}</span>
        <button className="btn btn-dark btn-sm" onClick={() => void send()}>
          <span className="btn-text">Try again</span>
        </button>
      </div>
    );

  return (
    <>
      {callNote}
      {smsNote}
    </>
  );
}
