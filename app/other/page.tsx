"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Ban, Camera, HeartPulse, Mic, RotateCcw, Sparkles, Square, TriangleAlert } from "lucide-react";
import { CallButtons, Disclaimer } from "@/components/CallButtons";
import { Page } from "@/components/Nav";
import { getLocation, useConfig } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { LINES } from "@/lib/voice-lines";
import { preloadLines, speak, stopSpeaking, unlockAudio, useDictation, useListener } from "@/lib/client/voice";
import type { TriageResult } from "@/lib/types";

const EXAMPLES = [
  "An okada rider fell and his leg is bleeding a lot",
  "My neighbour's child is choking on something",
  "Hot oil burnt her arm in the kitchen",
  "A man is shaking on the floor, having a fit",
];

/** Shrinks a photo to 1280 px JPEG so it uploads fast on mobile data. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.82));
  } catch {
    return file;
  }
}

export default function OtherEmergency() {
  const { prefs } = usePrefs();
  const config = useConfig();
  const dictation = useDictation();
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<TriageResult | null>(null);
  const [index, setIndex] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const runRef = useRef(0);

  /** Says each line in turn; a newer call cancels the rest. */
  const say = useCallback(
    async (...texts: string[]) => {
      if (!prefs.voice) return;
      const run = ++runRef.current;
      setSpeaking(true);
      for (const text of texts) {
        if (run !== runRef.current) return;
        await speak(text, prefs.speechRate);
      }
      if (run === runRef.current) setSpeaking(false);
    },
    [prefs.voice, prefs.speechRate],
  );

  const submit = async () => {
    unlockAudio();
    dictation.stop();
    setBusy(true);
    const form = new FormData();
    form.append("transcript", dictation.text);
    if (photo) form.append("image", photo, "scene.jpg");
    const fix = await getLocation(3000);
    if (!fix.approximate) {
      form.append("lat", String(fix.lat));
      form.append("lng", String(fix.lng));
    }
    try {
      const response = await fetch("/api/triage", { method: "POST", body: form });
      const data = (await response.json()) as TriageResult & { error?: string };
      if (!response.ok) throw new Error(data.error);
      preloadLines([data.condition, LINES.callNow, ...data.instructions]);
      setResult(data);
      setIndex(0);
    } catch {
      setResult({
        severity: "High",
        condition: "Could not reach FREX. Here are the basics.",
        call_emergency: true,
        instructions: ["Make sure it is safe.", "Call 767 or 112 now.", "If they are not breathing normally, start CPR from the home screen."],
        warnings: [],
        source: "demo",
      });
    } finally {
      setBusy(false);
    }
  };

  // Read the current step aloud whenever it changes.
  useEffect(() => {
    if (!result) return;
    if (index === 0) void say(result.condition, ...(result.call_emergency ? [LINES.callNow] : []), result.instructions[0]);
    else void say(result.instructions[index]);
    return () => {
      runRef.current += 1;
      stopSpeaking();
    };
  }, [result, index, say]);

  // Voice commands while steps are shown: next, back, repeat.
  useListener(Boolean(result) && prefs.listen && !speaking, (phrase) => {
    if (!result) return;
    if (/\b(next|done|okay|ok)\b/i.test(phrase)) setIndex((i) => Math.min(result.instructions.length - 1, i + 1));
    else if (/\b(back|previous)\b/i.test(phrase)) setIndex((i) => Math.max(0, i - 1));
    else if (/\b(repeat|again)\b/i.test(phrase)) void say(result.instructions[index]);
  });

  if (result) {
    const last = index >= result.instructions.length - 1;
    return (
      <Page title="Guidance">
        <section className="stack enter">
          <span className={`sev sev-${result.severity.toLowerCase()}`}>{result.severity}</span>
          <h1 className="step-title">{result.condition}</h1>
        </section>
        {result.call_emergency && (
          <p className="note note-red">
            <TriangleAlert aria-hidden />
            Call 767 or 112 now, then follow the steps.
          </p>
        )}
        <CallButtons />
        <section className="panel">
          <div className="step-card enter" key={index} aria-live="assertive">
            <span className="label">
              Step {String(index + 1).padStart(2, "0")} / {String(result.instructions.length).padStart(2, "0")}
            </span>
            <p className="step-big">{result.instructions[index]}</p>
          </div>
          <div className="btns-2">
            <button className="btn btn-dark btn-center" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
              <ArrowLeft aria-hidden size={20} />
              <span className="btn-text">Back</span>
            </button>
            <button className="btn btn-dark btn-center" onClick={() => void say(result.instructions[index])}>
              <RotateCcw aria-hidden size={20} />
              <span className="btn-text">Repeat</span>
            </button>
          </div>
          <button className="btn btn-light" disabled={last} onClick={() => setIndex((i) => i + 1)}>
            <span className="btn-text">{last ? "That was the last step" : "Next step"}</span>
            <span className="btn-ico" aria-hidden>
              <ArrowRight />
            </span>
          </button>
          <p className="dim small center">Say &ldquo;next&rdquo;, &ldquo;back&rdquo; or &ldquo;repeat&rdquo;.</p>
          {result.warnings.length > 0 && (
            <>
              <hr className="hairline" />
              <span className="label">Do not</span>
              <ul className="donts">
                {result.warnings.map((w) => (
                  <li key={w}>
                    <Ban aria-hidden />
                    {w}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="dim small">
            {result.source === "ai"
              ? `AI guidance (${config?.model}), confidence ${Math.round((result.confidence ?? 0) * 100)}%. It can be wrong: follow the ambulance call-taker first.`
              : `Built-in first-aid card. ${result.reason ?? ""}`}
          </p>
        </section>
        <Link href="/emergency" className="btn btn-red">
          <span className="btn-text">
            They stopped breathing
            <small>Start CPR guidance</small>
          </span>
          <span className="btn-ico" aria-hidden>
            <HeartPulse />
          </span>
        </Link>
        <button className="btn btn-ghost" onClick={() => setResult(null)}>
          <span className="btn-text">Describe again</span>
          <span className="btn-ico" aria-hidden>
            <RotateCcw />
          </span>
        </button>
        <Disclaimer />
      </Page>
    );
  }

  return (
    <Page title="Describe it">
      <section className="stack enter">
        <span className="eyebrow">Tell FREX</span>
        <h1 className="display">What is happening?</h1>
        <p className="lead">Tap the mic and say it in your own words, or type. A photo helps but is optional.</p>
      </section>
      <section className="panel">
        <button
          className={`mic-big ${dictation.listening ? "on" : ""}`}
          onClick={() => (dictation.listening ? dictation.stop() : (unlockAudio(), dictation.start()))}
          disabled={!dictation.supported}
          aria-label={dictation.listening ? "Stop listening" : "Tap and speak"}
        >
          {dictation.listening ? <Square aria-hidden /> : <Mic aria-hidden />}
        </button>
        <p className="center mute small">
          {!dictation.supported ? "Voice input needs Chrome or Edge. Type below instead." : dictation.listening ? "Listening… tap to stop" : "Tap and speak"}
        </p>
        <textarea
          rows={3}
          value={dictation.listening && dictation.interim ? `${dictation.text} ${dictation.interim}` : dictation.text}
          onChange={(e) => dictation.setText(e.target.value)}
          placeholder="e.g. A man fell off an okada and is bleeding from his leg"
          aria-label="Describe the emergency"
        />
        <div className="chips">
          {EXAMPLES.map((e) => (
            <button key={e} className="chip" onClick={() => dictation.setText(e)}>
              {e}
            </button>
          ))}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const small = await shrink(file);
            setPhoto(small);
            setPreview(URL.createObjectURL(small));
          }}
        />
        <button className="btn btn-dark" onClick={() => fileRef.current?.click()}>
          <span className="btn-text">{photo ? "Retake photo" : "Add a photo"}</span>
          <span className="btn-ico" aria-hidden>
            <Camera />
          </span>
        </button>
        {preview && <img src={preview} alt="Scene photo to send" className="preview" />}
        <button className="btn btn-light" disabled={busy || (!dictation.text.trim() && !photo)} onClick={submit}>
          <span className="btn-text">{busy ? "Getting guidance…" : "Get step-by-step guidance"}</span>
          <span className="btn-ico" aria-hidden>
            <Sparkles />
          </span>
        </button>
        <p className="dim small">
          {config?.integrations.ai
            ? "Your description and photo are sent to the AI to write the steps. Nothing is stored."
            : "Demo mode: guidance comes from FREX's built-in first-aid cards. Nothing leaves this server."}
        </p>
      </section>
      <CallButtons />
      <Disclaimer />
    </Page>
  );
}
