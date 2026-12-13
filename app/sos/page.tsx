"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CircleCheck,
  FlaskConical,
  HeartPulse,
  Phone,
  ListChecks,
  MessageSquareText,
  RotateCcw,
  ScanEye,
  TriangleAlert,
  Upload,
  User,
  Users,
  WifiOff,
  GraduationCap,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Disclaimer } from "@/components/CallButtons";
import { InstructionClip } from "@/components/InstructionClip";
import { GuidedFlow } from "@/components/GuidedFlow";
import { AutoSos, DEMO_PREFIX, type AutoSosState } from "@/components/AutoSos";
import { SmLine, SosHelp } from "@/components/SosHelp";
import { getLocation, postJson } from "@/lib/client/live";
import { helperRows, useIncidentView } from "@/lib/client/incident";
import { isNativeApp, nativeLocate } from "@/lib/client/native";
import { CONDITIONS, CONDITION_IDS, matchConditions, planFor, smsLink, sosMessage, type AidStep, type ConditionId } from "@/lib/first-aid";
import { usePrefs } from "@/lib/client/prefs";
import { UNIT_FOR_CONDITION } from "@/lib/academy/links";
import { unlockAudio } from "@/lib/client/voice";
import { haptic } from "@/lib/client/haptics";
import type { Incident, Severity } from "@/lib/types";

const MAX_SECONDS = 8;
const MAX_CLIPS = 3;
const BUDGET = 3.8 * 1024 * 1024;
/** Seconds to answer "Who needs help?" before FREX assumes it is the user. */
const ASK_SECONDS = 10;

type Who = "me" | "other";
type Stage = "who" | "me" | "camera" | "analysing" | "retake" | "picker" | "steps" | "cpr";

interface Shot {
  blob: Blob;
  /** Frames are sent instead of a video that is too big. */
  name: string;
}

interface AiAnswer {
  source: "ai";
  clarity: "clear" | "retake" | "add_more";
  clarityReason?: string;
  severity: Severity;
  condition: string;
  callEmergency: boolean;
  hazards: string[];
  steps: AidStep[];
  warnings: string[];
}

function pickMime(withAudio = false) {
  if (typeof MediaRecorder === "undefined") return "";
  const types = withAudio
    ? ["video/mp4;codecs=avc1,mp4a.40.2", "video/webm;codecs=vp8,opus", "video/mp4", "video/webm"]
    : ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp8", "video/webm"];
  for (const t of types) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}

/** Big phone videos are too large to send: take 4 still frames instead. */
async function framesFrom(file: Blob): Promise<Blob[]> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    await new Promise<void>((ok, fail) => {
      video.onloadedmetadata = () => ok();
      video.onerror = () => fail(new Error("unreadable"));
    });
    const duration = Number.isFinite(video.duration) ? video.duration : 4;
    const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const out: Blob[] = [];
    for (const f of [0.15, 0.4, 0.65, 0.9]) {
      video.currentTime = duration * f;
      await new Promise<void>((ok) => (video.onseeked = () => ok()));
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.72));
      if (blob) out.push(blob);
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function shrinkImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return (await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.75))) ?? file;
}

export default function SosPage() {
  const { prefs, ready: prefsReady } = usePrefs();
  const [stage, setStage] = useState<Stage>("who");
  const [who, setWho] = useState<Who | null>(null);
  const [left, setLeft] = useState(ASK_SECONDS);
  const [shots, setShots] = useState<Shot[]>([]);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [cameraError, setCameraError] = useState("");
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const [fallbackReason, setFallbackReason] = useState("");
  const [picked, setPicked] = useState<ConditionId[]>([]);
  const [described, setDescribed] = useState("");
  const [steps, setSteps] = useState<AidStep[]>([]);
  const [current, setCurrent] = useState(0);
  const [attempt, setAttempt] = useState(1);
  const [position, setPosition] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [online, setOnline] = useState(true);
  const [native, setNative] = useState(false);
  useEffect(() => setNative(isNativeApp()), []);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Location for the SOS text, right away.
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(navigator.onLine);
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    navigator.geolocation?.getCurrentPosition(
      (p) => setPosition({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => {},
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
    };
  }, []);

  // --- Nearby FREX responders: alerted the moment SOS opens, then kept up to date. ---
  const [incidentId, setIncidentId] = useState<string | null>(null);
  const [alertNote, setAlertNote] = useState("");
  const incidentRef = useRef<string | null>(null);
  const pendingRef = useRef<{ condition?: string; severity?: Severity } | null>(null);
  const raisedRef = useRef(false);

  const tell = useCallback((patch: { condition?: string; severity?: Severity; who?: Who }) => {
    const id = incidentRef.current;
    if (!id) {
      pendingRef.current = { ...pendingRef.current, ...patch };
      return;
    }
    void postJson(`/api/incidents/${id}`, { action: "update", ...patch }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!prefsReady || raisedRef.current) return;
    raisedRef.current = true;
    if (!navigator.onLine) {
      setAlertNote("No data, so nearby FREX responders couldn\u2019t be alerted. The call and texts still work.");
      return;
    }
    (async () => {
      const gps = await nativeLocate(6000);
      const fix = gps ? { ...gps, approximate: false } : await getLocation(6000);
      try {
        const { incident } = await postJson<{ incident: Incident }>("/api/incidents", {
          lat: fix.lat,
          lng: fix.lng,
          accuracy: fix.accuracy,
          reporterName: prefs.name || undefined,
          severity: "Critical",
          condition: `${prefs.demoMode ? "[DEMO] " : ""}SOS pressed in FREX. Details follow from the scene.`,
          simulate: prefs.simulateResponders,
          reporterResponderId: prefs.responder.id || undefined,
        });
        incidentRef.current = incident.id;
        setIncidentId(incident.id);
        if (fix.approximate) setAlertNote("Location not available, so responders were given an approximate one. Tell them your address.");
        if (pendingRef.current) {
          tell(pendingRef.current);
          pendingRef.current = null;
        }
      } catch {
        setAlertNote("Couldn\u2019t alert nearby FREX responders. The call and texts still work.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefsReady]);

  const choose = useCallback((w: Who) => {
    setWho(w);
    tell({
      who: w,
      condition:
        (prefs.demoMode ? "[DEMO] " : "") +
        (w === "me" ? "The person who pressed SOS needs help themselves." : "A bystander pressed SOS for someone who is hurt and is filming the scene."),
    });
    setStage(w === "me" ? "me" : "camera");
    haptic("select");
  }, [tell, prefs.demoMode]);

  // "Who needs help?" for 10 seconds. No answer means the user needs help.
  useEffect(() => {
    if (stage !== "who") return;
    haptic("alert");
    if (isNativeApp()) void nativeLocate(9000); // warm up GPS while they decide
    // Only time on screen counts: while the emergency call covers FREX, the question waits.
    let shown = 0;
    let last = Date.now();
    let lastLeft = ASK_SECONDS;
    const t = setInterval(() => {
      const now = Date.now();
      if (document.visibilityState === "visible") shown += now - last;
      last = now;
      const remaining = ASK_SECONDS - Math.floor(shown / 1000);
      if (remaining !== lastLeft && remaining > 0 && remaining <= 3) haptic("tick"); // the last three seconds
      lastLeft = remaining;
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) {
        clearInterval(t);
        choose("me");
      }
    }, 250);
    return () => clearInterval(t);
  }, [stage, choose]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  // "Someone else": camera and microphone open to record the scene.
  useEffect(() => {
    if (stage !== "camera") return;
    let cancelled = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia || !pickMime()) {
        setCameraError("This phone can't film inside FREX. Use the phone camera below, or choose what you see.");
        return;
      }
      try {
        const video = { facingMode: { ideal: "environment" }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 24 } };
        // Sound helps (shouting, what people say), but film anyway if the microphone is refused.
        const stream = await navigator.mediaDevices
          .getUserMedia({ video, audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
          .catch(() => navigator.mediaDevices.getUserMedia({ video, audio: false }));
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraError("");
      } catch {
        setCameraError("Camera is blocked. Allow it, use the phone camera below, or choose what you see.");
      }
    })();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [stage, stopCamera]);

  useEffect(() => stopCamera, [stopCamera]);

  const sizeOf = (list: Shot[]) => list.reduce((n, s) => n + s.blob.size, 0);

  const analyse = useCallback(
    async (list: Shot[], tries: number) => {
      if (!navigator.onLine) {
        setFallbackReason("No connection, so choose what you see. Your steps are saved on this phone.");
        setStage("picker");
        return;
      }
      setStage("analysing");
      const form = new FormData();
      list.forEach((s) => form.append("media", s.blob, s.name));
      form.append("attempt", String(tries));
      if (position) {
        form.append("lat", String(position.lat));
        form.append("lng", String(position.lng));
      }
      const controller = new AbortController();
      abortRef.current = controller;
      const timer = setTimeout(() => controller.abort(), 45_000);
      try {
        const res = await fetch("/api/sos", { method: "POST", body: form, signal: controller.signal });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.source !== "ai") {
          setFallbackReason(data.reason ?? data.error ?? "FREX couldn't read the video, so choose what you see.");
          setStage("picker");
          return;
        }
        const ai = data as AiAnswer;
        setAnswer(ai);
        if (ai.clarity !== "retake") tell({ condition: `${prefs.demoMode ? "[DEMO] " : ""}From the video: ${ai.condition}`.slice(0, 300), severity: ai.severity });
        haptic("success");
        if (ai.clarity === "retake") {
          setStage("retake");
        } else {
          setSteps(ai.steps);
          setCurrent(0);
          setStage("steps");
        }
      } catch {
        if (controller.signal.aborted && abortRef.current !== controller) return;
        setFallbackReason("No answer in time, so choose what you see.");
        setStage("picker");
      } finally {
        clearTimeout(timer);
      }
    },
    [position, tell, prefs.demoMode],
  );

  const addShots = useCallback(
    (more: Shot[]) => {
      const list = [...shots, ...more];
      setShots(list);
      const tries = attempt;
      setAttempt(tries + 1);
      void analyse(list, tries);
    },
    [shots, attempt, analyse],
  );

  const record = () => {
    const stream = streamRef.current;
    if (!stream || recording) return;
    const withAudio = stream.getAudioTracks().length > 0;
    const mimeType = pickMime(withAudio);
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 450_000, ...(withAudio ? { audioBitsPerSecond: 32_000 } : {}) });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      setRecording(false);
      const type = mimeType.split(";")[0];
      const blob = new Blob(chunks, { type });
      if (blob.size < 2000) return;
      stopCamera();
      addShots([{ blob, name: `scene-${shots.length + 1}.${type.includes("mp4") ? "mp4" : "webm"}` }]);
    };
    recorderRef.current = recorder;
    recorder.start(500);
    setRecording(true);
    setSeconds(0);
    haptic("select");
  };

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) recorderRef.current?.state === "recording" && recorderRef.current.stop();
        return s + 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [recording]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    stopCamera();
    setStage("analysing");
    try {
      let more: Shot[];
      const room = BUDGET - sizeOf(shots);
      if (file.type.startsWith("image/")) more = [{ blob: await shrinkImage(file), name: "scene.jpg" }];
      else if (file.size <= Math.min(room, 3.5 * 1024 * 1024) && /^video\/(mp4|webm|quicktime|3gpp)/.test(file.type)) more = [{ blob: file, name: file.name }];
      else more = (await framesFrom(file)).map((blob, i) => ({ blob, name: `frame-${i + 1}.jpg` }));
      addShots(more);
    } catch {
      setFallbackReason("FREX couldn't open that video, so choose what you see.");
      setStage("picker");
    }
  };

  const found = matchConditions(described).filter((id) => !picked.includes(id));
  const showPicked = () => {
    const all = [...picked, ...found];
    setPicked(all);
    if (all.length) tell({ condition: `${prefs.demoMode ? "[DEMO] " : ""}At the scene: ${all.map((id) => CONDITIONS[id].label).join(", ")}.` });
    setSteps(planFor(all));
    setCurrent(0);
    setStage("steps");
  };

  const restartCamera = () => {
    setStage("camera");
  };

  // --- SOS mode: live help, the call, the texts, and ending SOS. ---
  const router = useRouter();
  const { view } = useIncidentView(incidentId);
  const rows = helperRows(view);
  const coming = rows.filter((r) => r.status === "accepted");
  const asked = rows.filter((r) => r.status === "pending");
  const [tab, setTab] = useState<"do" | "help">("do");
  const [auto, setAuto] = useState<AutoSosState | null>(null);
  const [ending, setEnding] = useState(false);
  const [ended, setEnded] = useState<"resolved" | "cancelled" | null>(null);
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const heardComing = useRef(false);
  useEffect(() => {
    if (coming.length && !heardComing.current) {
      heardComing.current = true;
      haptic("arrived");
    }
  }, [coming.length]);

  const endSos = (how: "resolved" | "cancelled") => {
    if (incidentRef.current) void postJson(`/api/incidents/${incidentRef.current}`, { action: how === "resolved" ? "resolve" : "cancel" }).catch(() => undefined);
    abortRef.current?.abort();
    abortRef.current = null;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    stopCamera();
    setEnding(false);
    setEnded(how);
    haptic("success");
    window.scrollTo({ top: 0 });
  };

  // Not breathing: CPR guidance right here in SOS mode, on the same alert (no second one).
  const startCpr = () => {
    unlockAudio();
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    stopCamera();
    tell({ condition: `${prefs.demoMode ? "[DEMO] " : ""}Person not breathing or not waking up. Bystander giving CPR, guided by FREX.`, severity: "Critical" });
    setPicked((p) => (p.includes("not_breathing" as ConditionId) ? p : [...p, "not_breathing" as ConditionId]));
    setStage("cpr");
    setTab("do");
    haptic("step");
    window.scrollTo({ top: 0 });
  };

  const academyUnit = picked.map((id) => UNIT_FOR_CONDITION[id]).find(Boolean);
  const conditionText = answer?.condition ?? (picked.length ? picked.map((id) => CONDITIONS[id].label).join(", ") : undefined);
  const whoText = who === "me" ? "I need help myself." : who === "other" ? "I am with someone who is hurt." : "";
  const smsText = [whoText, conditionText].filter(Boolean).join(" ");
  const sms = prefs.contacts.length
    ? smsLink(
        prefs.contacts.map((c) => c.phone),
        (prefs.demoMode ? DEMO_PREFIX : "") + sosMessage({ name: prefs.name, condition: smsText, lat: position?.lat, lng: position?.lng, accuracy: position?.accuracy }),
      )
    : null;
  const canAdd = shots.length < MAX_CLIPS && sizeOf(shots) < BUDGET - 600_000;
  const step = steps[current];
  const lastStep = current === steps.length - 1;
  const demo = prefs.demoMode;
  const number = prefs.emergencyNumber || "112";
  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;

  // The emergency call. In the app FREX starts it itself; in a browser it is one tap.
  const call = auto?.call;
  const callChip = !native
    ? { text: `Call ${number} now`, tone: "action" as const, href: `tel:${number}` }
    : call?.kind === "demo"
      ? { text: `Demo: ${number} not called`, tone: "plain" as const }
      : call?.kind === "direct"
        ? { text: `Calling ${number}`, tone: "ok" as const }
        : call?.kind === "dialer"
          ? { text: `Press call: ${number} is ready`, tone: "warn" as const }
          : call?.kind === "failed"
            ? { text: `Tap to call ${number}`, tone: "action" as const, href: `tel:${number}` }
            : { text: `Calling ${number}…`, tone: "busy" as const };

  // Nearby FREX responders, alerted at the same moment.
  const helpChip = coming.length
    ? { text: coming[0].distanceUnknown ? `${coming[0].name.split(" ")[0]} is coming` : `${coming[0].name.split(" ")[0]} is coming, ${coming[0].etaMin} min`, tone: "ok" as const }
    : alertNote && !incidentId
      ? { text: "Responders not alerted", tone: "warn" as const }
      : view?.incident.status === "exhausted"
        ? { text: "Still searching for responders", tone: "warn" as const }
        : asked.length
          ? { text: `${asked.length} nearby responder${asked.length === 1 ? "" : "s"} asked`, tone: "busy" as const }
          : { text: "Alerting nearby responders…", tone: "busy" as const };

  const chips = (
    <div className="sm-chips">
      {callChip.href ? (
        <a className={`sm-chip tone-${callChip.tone}`} href={callChip.href}>
          <Phone aria-hidden />
          {callChip.text}
        </a>
      ) : (
        <span className={`sm-chip tone-${callChip.tone}`}>
          <Phone aria-hidden />
          {callChip.text}
        </span>
      )}
      <button className={`sm-chip tone-${helpChip.tone}`} onClick={() => setTab("help")}>
        <Users aria-hidden />
        {helpChip.text}
      </button>
    </div>
  );

  const callLine = !native ? (
    <SmLine icon={<Phone />} tone="action" href={`tel:${number}`} title={`Call ${number}`} sub={number === "112" ? "National emergency. Tap to ring." : "Lagos ambulance. Tap to ring."} />
  ) : call?.kind === "demo" ? (
    <SmLine icon={<FlaskConical />} title={`Demo mode: ${number} was not called`} sub="For real, FREX rings it the moment SOS is pressed." />
  ) : call?.kind === "direct" ? (
    <SmLine icon={<Phone />} tone="ok" title={`Calling ${number}`} sub="Put it on speaker and keep this screen open." />
  ) : call?.kind === "dialer" ? (
    <SmLine icon={<Phone />} tone="warn" title={`${number} is typed in. Press the green call button.`} sub="Android doesn’t let apps ring emergency numbers by themselves." />
  ) : (
    <SmLine icon={<Phone />} tone="action" href={`tel:${number}`} title={`Call ${number}`} sub="Tap to ring." />
  );

  const textLine = native ? (
    !prefs.contacts.length ? (
      <SmLine icon={<MessageSquareText />} title="No emergency contacts saved" sub="Add them in Settings after this, and FREX texts them next time." />
    ) : auto?.sms.kind === "sent" ? (
      <SmLine
        icon={<MessageSquareText />}
        tone="ok"
        title={`${demo ? "Demo text" : "Location texted"} to ${auto.sms.count} contact${auto.sms.count === 1 ? "" : "s"}`}
        sub={auto.sms.failed.length ? `Couldn’t reach ${auto.sms.failed.join(", ")}. Tap to send again.` : "Tap to send it again."}
        onClick={auto.resend}
      />
    ) : auto?.sms.kind === "failed" ? (
      <SmLine icon={<MessageSquareText />} tone="warn" title="The text didn’t send. Tap to try again." sub={auto.sms.reason} onClick={auto.resend} />
    ) : (
      <SmLine icon={<MessageSquareText />} tone="busy" title="Texting your emergency contacts…" sub="With your location." />
    )
  ) : sms ? (
    <SmLine
      icon={<MessageSquareText />}
      tone="action"
      href={sms}
      title={`Text my ${prefs.contacts.length === 1 ? prefs.contacts[0].name || "contact" : `${prefs.contacts.length} contacts`}`}
      sub={position ? "Your location is in the message." : "Works with no data."}
    />
  ) : (
    <SmLine icon={<MessageSquareText />} title="No emergency contacts saved" sub="Add them in Settings after this." />
  );

  return (
    <div className={`sm ${ended ? "sm-done" : ""}`}>
      {/* In the app: the emergency call and the texts start the moment SOS opens, alongside the responder alert. */}
      <AutoSos call quiet onState={setAuto} />

      <header className="sm-top">
        {ended ? (
          <span className="sm-live sm-live-off">SOS ended</span>
        ) : (
          <span className="sm-live" aria-label={`SOS on for ${clock}`}>
            <i aria-hidden />
            SOS on <time>{clock}</time>
          </span>
        )}
        {demo && !ended && <span className="sm-demo">Demo</span>}
        {!ended && stage !== "who" && (
          <button className="sm-end" onClick={() => setEnding(true)}>
            <CircleCheck aria-hidden />
            Attended to
          </button>
        )}
      </header>

      <main id="main" className="sm-main">
        {ended ? (
          <section className="sm-ended enter" aria-live="polite">
            <span className="sm-ended-mark" aria-hidden>
              <CircleCheck />
            </span>
            <h1 className="sm-title">{ended === "resolved" ? "Well done" : "SOS cancelled"}</h1>
            <p className="sm-lead">
              {ended === "resolved"
                ? "SOS has ended and the responders have been told they can stand down. Thank you for helping."
                : "SOS has ended and the responders have been told it was a false alarm."}
            </p>
            {native && !demo && (call?.kind === "direct" || call?.kind === "dialer") && (
              <p className="sm-lead">If the emergency call is still open, you can hang up when you&rsquo;re ready.</p>
            )}
            <button className="btn btn-light" onClick={() => router.push("/")}>
              <span className="btn-text">Back to FREX</span>
              <span className="btn-ico" aria-hidden>
                <ArrowRight />
              </span>
            </button>
            <Link href={`/academy${academyUnit ? `?unit=${academyUnit}` : ""}`} className="ac-coach">
              <GraduationCap aria-hidden size={26} />
              <span>
                <b>Learn it for next time</b>
                <small>A short FREX Academy lesson{academyUnit ? " on what you just did" : ""}.</small>
              </span>
              <ArrowRight aria-hidden />
            </Link>
          </section>
        ) : (
          <>
            {stage !== "who" && (
              <div className="sm-tabs" role="tablist" aria-label="SOS">
                <button role="tab" aria-selected={tab === "do"} className={tab === "do" ? "on" : ""} onClick={() => setTab("do")}>
                  <ListChecks aria-hidden />
                  What to do
                </button>
                <button role="tab" aria-selected={tab === "help"} className={tab === "help" ? "on" : ""} onClick={() => setTab("help")}>
                  <Users aria-hidden />
                  Help coming
                  {coming.length > 0 && <span className="sm-tab-dot" aria-label={`${coming.length} on the way`} />}
                </button>
              </div>
            )}

            {tab === "help" && stage !== "who" && (
              <>
                <SosHelp view={view} rows={rows} alertNote={alertNote} callLine={callLine} textLine={textLine} />
                <Disclaimer />
              </>
            )}
            {/* Kept mounted while "Help coming" is open, so the camera preview survives the switch. */}
            <div className="sm-do" hidden={tab === "help" && stage !== "who"}>
                {stage === "who" && (
                  <section className="who enter" aria-labelledby="who-q">
                    <h1 id="who-q" className="who-q">
                      Who needs help?
                    </h1>
                    <div className="who-grid">
                      <button className="who-btn who-me" onClick={() => choose("me")}>
                        <User aria-hidden />
                        <strong>Me</strong>
                        <small>Myself</small>
                      </button>
                      <button className="who-btn who-other" onClick={() => choose("other")}>
                        <Users aria-hidden />
                        <strong>Someone else</strong>
                        <small>Film the scene</small>
                      </button>
                    </div>
                    <div className="who-bar" aria-hidden>
                      <i />
                    </div>
                    <p className="who-timer" aria-live="polite">
                      No answer in {left}s and FREX will treat it as you.
                    </p>
                    {chips}
                  </section>
                )}

                {stage !== "who" && chips}

                {!online && stage !== "steps" && stage !== "who" && (
                  <p className="note note-plain">
                    <WifiOff aria-hidden />
                    No connection. Calls and texts still work, and FREX&rsquo;s steps are saved on this phone.
                  </p>
                )}

                {stage === "me" && (
                  <section className="sm-stage enter">
                    <h1 className="sm-title">Help is coming</h1>
                    <p className="sm-lead">Stay where you are if it&rsquo;s safe. Keep your phone with you and the screen on.</p>
                    {!native && sms && (
                      <a className="btn btn-dark" href={sms}>
                        <span className="btn-text">
                          Text my {prefs.contacts.length === 1 ? prefs.contacts[0].name || "contact" : `${prefs.contacts.length} contacts`}
                          <small>{position ? "Your location is in the message" : "Works with no data"}</small>
                        </span>
                        <span className="btn-ico" aria-hidden>
                          <MessageSquareText />
                        </span>
                      </a>
                    )}
                    <button className="btn btn-light" onClick={() => { setFallbackReason("Tap what is wrong with you."); setStage("picker"); }}>
                      <span className="btn-text">
                        Show me what to do
                        <small>First-aid steps for yourself</small>
                      </span>
                      <span className="btn-ico" aria-hidden>
                        <ListChecks />
                      </span>
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => choose("other")}>
                      <span className="btn-text">It&rsquo;s someone else, film the scene</span>
                      <span className="btn-ico" aria-hidden>
                        <Camera />
                      </span>
                    </button>
                  </section>
                )}

                {stage === "camera" && (
                  <section className="sm-stage enter">
                    <h1 className="sm-title">Film the scene</h1>
                    <button className="btn btn-red btn-sm" onClick={startCpr}>
                      <span className="btn-text">
                        Not breathing or not waking up?
                        <small>Skip filming. Start CPR guidance now.</small>
                      </span>
                      <span className="btn-ico" aria-hidden>
                        <HeartPulse />
                      </span>
                    </button>
                    <p className="sm-lead">Up to {MAX_SECONDS} seconds. Show the person and the injury, and say what happened.</p>
                    {!cameraError ? (
                      <div className={`cam ${recording ? "cam-rec" : ""}`}>
                        <video ref={videoRef} playsInline muted autoPlay aria-label="Camera preview" />
                        {recording && (
                          <span className="cam-timer" aria-live="polite">
                            <i aria-hidden /> {MAX_SECONDS - seconds}s
                          </span>
                        )}
                        <button className="cam-shutter" onClick={() => (recording ? recorderRef.current?.stop() : record())} aria-label={recording ? "Stop recording" : "Start recording"}>
                          <span />
                        </button>
                      </div>
                    ) : (
                      <p className="note note-red">
                        <TriangleAlert aria-hidden />
                        {cameraError}
                      </p>
                    )}
                    <input ref={fileRef} type="file" accept="video/*,image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
                    <div className="sos-alt">
                      <button className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()}>
                        <span className="btn-text">Use the phone camera</span>
                        <span className="btn-ico" aria-hidden>
                          <Upload />
                        </span>
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          stopCamera();
                          setFallbackReason("");
                          setStage("picker");
                        }}
                      >
                        <span className="btn-text">Skip, choose what I see</span>
                        <span className="btn-ico" aria-hidden>
                          <ListChecks />
                        </span>
                      </button>
                    </div>
                  </section>
                )}

                {stage === "analysing" && (
                  <section className="sm-stage enter sos-analysing" aria-live="polite">
                    <span className="scan" aria-hidden>
                      <ScanEye />
                    </span>
                    <h1 className="sm-title">Reading the scene</h1>
                    <p className="sm-lead">Usually a few seconds.</p>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        abortRef.current?.abort();
                        abortRef.current = null;
                        setFallbackReason("");
                        setStage("picker");
                      }}
                    >
                      <span className="btn-text">Don&rsquo;t wait, choose what I see</span>
                      <span className="btn-ico" aria-hidden>
                        <ListChecks />
                      </span>
                    </button>
                  </section>
                )}

                {stage === "retake" && answer && (
                  <section className="sm-stage enter">
                    <h1 className="sm-title">Film it again</h1>
                    <p className="note note-red">
                      <Camera aria-hidden />
                      {answer.clarityReason ?? "FREX couldn't see the person or the injury."}
                    </p>
                    <button className="btn btn-red" onClick={() => { setShots([]); restartCamera(); }}>
                      <span className="btn-text">Retake the video</span>
                      <span className="btn-ico" aria-hidden>
                        <RotateCcw />
                      </span>
                    </button>
                    <button className="btn btn-ghost" onClick={() => { setFallbackReason(""); setStage("picker"); }}>
                      <span className="btn-text">Choose what I see instead</span>
                      <span className="btn-ico" aria-hidden>
                        <ListChecks />
                      </span>
                    </button>
                  </section>
                )}

                {stage === "picker" && (
                  <section className="sm-stage enter">
                    <h1 className="sm-title">What do you see?</h1>
                    <p className="sm-lead">{fallbackReason || "Tap everything that applies. Works with no data."}</p>
                    <div className="pick-grid">
                      {CONDITION_IDS.map((id) => {
                        const c = CONDITIONS[id];
                        const on = picked.includes(id);
                        return (
                          <button
                            key={id}
                            className={`pick ${on ? "pick-on" : ""}`}
                            aria-pressed={on}
                            onClick={() => { setPicked((p) => (on ? p.filter((x) => x !== id) : [...p, id])); haptic("tap"); }}
                          >
                            <InstructionClip id={c.steps.find((s) => s.clip !== "safety" && s.clip !== "call")?.clip ?? "stay"} compact autoplay={on} />
                            <strong>{c.label}</strong>
                            <small>{c.hint}</small>
                            {on && (
                              <span className="pick-tick" aria-hidden>
                                <Check />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <details className="sm-more">
                      <summary>Or type what you see</summary>
                      <label className="field describe">
                        What you see
                        <input
                          value={described}
                          onChange={(e) => setDescribed(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && showPicked()}
                          placeholder="e.g. bleeding from the leg"
                          enterKeyHint="go"
                          maxLength={200}
                        />
                      </label>
                      {found.length > 0 && (
                        <p className="found" aria-live="polite">
                          FREX will also cover: <strong>{found.map((id) => CONDITIONS[id].label).join(", ")}</strong>
                        </p>
                      )}
                    </details>
                    <div className="sm-dock">
                      <button className="btn btn-red" onClick={showPicked}>
                        <span className="btn-text">{picked.length || found.length ? "Show me what to do" : "Not sure, show general steps"}</span>
                        <span className="btn-ico" aria-hidden>
                          <ArrowRight />
                        </span>
                      </button>
                    </div>
                  </section>
                )}

                {stage === "cpr" && (
                  <section className="sm-stage sm-cpr enter" aria-label="CPR guidance">
                    <GuidedFlow embedded onDone={() => setEnding(true)} />
                  </section>
                )}

                {stage === "steps" && step && (
                  <section className="sm-stage enter">
                    {answer?.hazards.length ? (
                      <p className="note note-red">
                        <TriangleAlert aria-hidden />
                        Danger: {answer.hazards.join(". ")}
                      </p>
                    ) : null}

                    <article className="sm-step" aria-live="polite">
                      <span className="sm-step-count">
                        Step {current + 1} of {steps.length}
                      </span>
                      <h1 className="sm-step-text">{step.text}</h1>
                      {step.detail && <p className="sm-step-detail">{step.detail}</p>}
                      <InstructionClip id={step.clip} />
                    </article>

                    <div className="sm-dock step-nav">
                      <button className="btn btn-ghost" onClick={() => setCurrent((c) => Math.max(0, c - 1))} disabled={current === 0} aria-label="Previous step">
                        <span className="btn-ico" aria-hidden>
                          <ArrowLeft />
                        </span>
                      </button>
                      {!lastStep ? (
                        <button className="btn btn-red" onClick={() => { setCurrent((c) => c + 1); haptic("step"); }}>
                          <span className="btn-text">Done, next step</span>
                          <span className="btn-ico" aria-hidden>
                            <ArrowRight />
                          </span>
                        </button>
                      ) : (
                        <button className="btn sm-btn-ok" onClick={() => setEnding(true)}>
                          <span className="btn-text">
                            Attended to
                            <small>Help is here, or they&rsquo;re OK</small>
                          </span>
                          <span className="btn-ico" aria-hidden>
                            <CircleCheck />
                          </span>
                        </button>
                      )}
                    </div>

                    <details className="sm-more">
                      <summary>All steps and more options</summary>
                      {(answer && steps === answer.steps) || conditionText ? (
                        <div className={`sos-read ${answer && steps === answer.steps ? `sev-${answer.severity.toLowerCase()}` : ""}`}>
                          <span className="sev">{answer && steps === answer.steps ? answer.severity : "On this phone"}</span>
                          <p>{answer && steps === answer.steps ? answer.condition : conditionText}</p>
                        </div>
                      ) : null}
                      <ol className="step-list" aria-label="All steps">
                        {steps.map((s, i) => (
                          <li key={i} className={i === current ? "on" : i < current ? "done" : ""}>
                            <button onClick={() => setCurrent(i)}>
                              <span className="n">{i < current ? <Check aria-hidden /> : i + 1}</span>
                              {s.text}
                            </button>
                          </li>
                        ))}
                      </ol>
                      {answer?.warnings.length && steps === answer.steps ? (
                        <div className="panel">
                          <h2 className="section-title">Do not</h2>
                          <ul className="dont">
                            {answer.warnings.map((w) => (
                              <li key={w}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      <div className="sos-alt">
                        <button className="btn btn-ghost btn-sm" onClick={() => setStage("picker")}>
                          <span className="btn-text">Change what I see</span>
                          <span className="btn-ico" aria-hidden>
                            <ListChecks />
                          </span>
                        </button>
                        {canAdd && (
                          <button className="btn btn-ghost btn-sm" onClick={restartCamera}>
                            <span className="btn-text">{answer?.clarity === "add_more" ? answer.clarityReason ?? "Add a video" : "Film again"}</span>
                            <span className="btn-ico" aria-hidden>
                              <Camera />
                            </span>
                          </button>
                        )}
                      </div>
                      <p className="dim small">
                        {answer && steps === answer.steps ? "Steps from the AI reading of your video. " : "Built-in steps, saved on this phone. "}Based on Red Cross, WHO and ILCOR first-aid guidance.
                      </p>
                    </details>
                  </section>
                )}
            </div>
          </>
        )}
      </main>

      {ending && (
        <div className="sm-sheet-wrap" role="dialog" aria-modal="true" aria-labelledby="sm-end-h" onClick={(e) => e.target === e.currentTarget && setEnding(false)}>
          <div className="sm-sheet enter">
            <h2 id="sm-end-h" className="sm-sheet-h">Has the person been attended to?</h2>
            <p className="sm-lead">This ends SOS. FREX tells the responders they can stand down.</p>
            <button className="btn sm-btn-ok" onClick={() => endSos("resolved")}>
              <span className="btn-text">
                Yes, attended to
                <small>Help is here, or they&rsquo;re OK now</small>
              </span>
              <span className="btn-ico" aria-hidden>
                <CircleCheck />
              </span>
            </button>
            <button className="btn btn-ghost" onClick={() => endSos("cancelled")}>
              <span className="btn-text">It was a false alarm</span>
            </button>
            <button className="btn btn-dark" onClick={() => setEnding(false)} autoFocus>
              <span className="btn-text">Not yet, keep SOS on</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
