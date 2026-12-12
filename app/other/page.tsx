"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CallButtons, Disclaimer } from "@/components/CallButtons";
import { Page } from "@/components/Nav";
import { getLocation, useConfig } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { speak, stopSpeaking, unlockAudio, useDictation, useListener } from "@/lib/client/voice";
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

  const say = useCallback(
    async (text: string) => {
      if (!prefs.voice) return;
      setSpeaking(true);
      await speak(text, prefs.speechRate);
      setSpeaking(false);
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
    const intro = index === 0 ? `${result.condition}. ${result.call_emergency ? "Call 767 now. " : ""}Step 1. ` : `Step ${index + 1}. `;
    void say(intro + result.instructions[index]);
    return () => stopSpeaking();
  }, [result, index, say]);

  // Voice commands while steps are shown: next, back, repeat.
  useListener(Boolean(result) && prefs.listen && !speaking, (phrase) => {
    if (!result) return;
    if (/\b(next|done|okay|ok)\b/i.test(phrase)) setIndex((i) => Math.min(result.instructions.length - 1, i + 1));
    else if (/\b(back|previous)\b/i.test(phrase)) setIndex((i) => Math.max(0, i - 1));
    else if (/\b(repeat|again)\b/i.test(phrase)) void say(result.instructions[index]);
  });

  if (result) {
    return (
      <Page title="Guidance">
        <section className={`card triage sev-${result.severity.toLowerCase()}`}>
          <span className="badge">{result.severity}</span>
          <h1>{result.condition}</h1>
          {result.call_emergency && <p className="warn">Call 767 or 112 now, then follow the steps.</p>}
          <CallButtons />
          <div className="step-card" aria-live="assertive">
            <p className="step-count">
              Step {index + 1} of {result.instructions.length}
            </p>
            <p className="step-big">{result.instructions[index]}</p>
          </div>
          <div className="options options-row">
            <button className="btn btn-neutral" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
              Back
            </button>
            <button className="btn btn-neutral" onClick={() => void say(result.instructions[index])}>
              Repeat
            </button>
            <button
              className="btn btn-primary"
              disabled={index >= result.instructions.length - 1}
              onClick={() => setIndex((i) => i + 1)}
            >
              Next
            </button>
          </div>
          <p className="muted">Say &ldquo;next&rdquo;, &ldquo;back&rdquo; or &ldquo;repeat&rdquo;.</p>
          {result.warnings.length > 0 && (
            <ul className="donts">
              {result.warnings.map((w) => (
                <li key={w}>🚫 {w}</li>
              ))}
            </ul>
          )}
          <p className="muted small">
            {result.source === "ai"
              ? `AI guidance (${config?.model}), confidence ${Math.round((result.confidence ?? 0) * 100)}%. It can be wrong: follow the ambulance call-taker first.`
              : `Built-in guidance. ${result.reason ?? ""}`}
          </p>
          <Link href="/emergency" className="btn btn-danger">
            They stopped breathing: start CPR guidance
          </Link>
          <button className="btn btn-ghost" onClick={() => setResult(null)}>
            Describe again
          </button>
        </section>
        <Disclaimer />
      </Page>
    );
  }

  return (
    <Page title="Other emergency">
      <section className="card">
        <h1>What is happening?</h1>
        <p className="muted">Tap the mic and say it in your own words, or type. A photo helps but is optional.</p>
        <button
          className={`btn btn-big ${dictation.listening ? "btn-danger" : "btn-primary"}`}
          onClick={() => (dictation.listening ? dictation.stop() : (unlockAudio(), dictation.start()))}
          disabled={!dictation.supported}
        >
          {dictation.listening ? "■ Stop listening" : "🎙️ Tap and speak"}
        </button>
        {!dictation.supported && <p className="muted">Voice input needs Chrome or Edge. Type below instead.</p>}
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
        <button className="btn btn-neutral" onClick={() => fileRef.current?.click()}>
          📷 {photo ? "Retake photo" : "Add a photo (optional)"}
        </button>
        {preview && <img src={preview} alt="Scene photo to send" className="preview" />}
        <button className="btn btn-primary btn-big" disabled={busy || (!dictation.text.trim() && !photo)} onClick={submit}>
          {busy ? "Getting guidance…" : "Get step-by-step guidance"}
        </button>
        <p className="muted small">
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
