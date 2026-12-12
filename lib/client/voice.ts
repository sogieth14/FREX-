"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Voice-first helpers. All of it runs in the browser with no key:
 *  - speak(): browser text-to-speech (speechSynthesis)
 *  - useListener(): browser speech-to-text (SpeechRecognition / webkit)
 *  - Metronome: Web Audio click at the CPR rate
 * Where the browser lacks speech recognition (e.g. Firefox), the big buttons
 * do everything and typed questions still work.
 */

// ---------------------------------------------------------------------------
// Text to speech
// ---------------------------------------------------------------------------

let preferredVoice: SpeechSynthesisVoice | null = null;

function pickVoice() {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  preferredVoice =
    voices.find((v) => /en-NG/i.test(v.lang)) ??
    voices.find((v) => /en-GB/i.test(v.lang) && /natural|online|google/i.test(v.name)) ??
    voices.find((v) => /en-(GB|US)/i.test(v.lang) && /natural|online|google/i.test(v.name)) ??
    voices.find((v) => /^en/i.test(v.lang)) ??
    null;
  return preferredVoice;
}
if (typeof window !== "undefined" && window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = () => pickVoice();
}

export const ttsSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Speaks `text`, cancelling anything still being said. Resolves when finished. */
export function speak(text: string, rate = 1): Promise<void> {
  return new Promise((resolve) => {
    if (!ttsSupported() || !text) return resolve();
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = preferredVoice ?? pickVoice();
    utterance.lang = utterance.voice?.lang ?? "en-GB";
    utterance.rate = rate;
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        clearTimeout(guard);
        resolve();
      }
    };
    // Some browsers never fire onend; never block the flow on it.
    const guard = setTimeout(finish, 1500 + text.length * 85);
    utterance.onend = finish;
    utterance.onerror = finish;
    synth.speak(utterance);
  });
}

export function stopSpeaking() {
  if (ttsSupported()) window.speechSynthesis.cancel();
}

// ---------------------------------------------------------------------------
// Speech to text
// ---------------------------------------------------------------------------

interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
export const sttSupported = () => Boolean(recognitionCtor());

export type ListenState = "off" | "listening" | "blocked" | "unsupported";

/**
 * Continuous listening. Calls `onPhrase` with every final phrase. Restarts
 * itself after Chrome's silence timeout while `active` is true.
 */
export function useListener(active: boolean, onPhrase: (text: string) => void, lang = "en-NG") {
  const [state, setState] = useState<ListenState>("off");
  const [interim, setInterim] = useState("");
  const recRef = useRef<Recognition | null>(null);
  const wantRef = useRef(false);
  const phraseRef = useRef(onPhrase);
  phraseRef.current = onPhrase;

  useEffect(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setState("unsupported");
      return;
    }
    wantRef.current = active;
    if (!active) {
      recRef.current?.abort();
      recRef.current = null;
      setState((s) => (s === "blocked" ? s : "off"));
      setInterim("");
      return;
    }
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let pending = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result.isFinal) {
          const text = result[0].transcript.trim();
          if (text) phraseRef.current(text);
        } else pending += result[0].transcript;
      }
      setInterim(pending.trim());
    };
    rec.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        wantRef.current = false;
        setState("blocked");
      }
    };
    rec.onend = () => {
      if (wantRef.current && recRef.current === rec) {
        try {
          rec.start();
        } catch {
          /* will retry on next change */
        }
      }
    };
    recRef.current = rec;
    try {
      rec.start();
      setState("listening");
    } catch {
      setState("blocked");
    }
    return () => {
      wantRef.current = false;
      recRef.current = null;
      rec.onend = null;
      rec.abort();
    };
  }, [active, lang]);

  return { state, interim };
}

/** One-shot dictation: tap, speak, get text back. */
export function useDictation(lang = "en-NG") {
  const [text, setText] = useState("");
  const [on, setOn] = useState(false);
  const [supported, setSupported] = useState(true);
  useEffect(() => setSupported(sttSupported()), []);
  const { state, interim } = useListener(on, (phrase) => setText((t) => `${t} ${phrase}`.trim()), lang);
  const start = useCallback(() => {
    setText("");
    setOn(true);
  }, []);
  const stop = useCallback(() => setOn(false), []);
  return { text, setText, interim, listening: on && state === "listening", state, start, stop, supported };
}

// ---------------------------------------------------------------------------
// Metronome
// ---------------------------------------------------------------------------

let sharedContext: AudioContext | null = null;
/** Create/resume audio inside a tap so mobile browsers allow sound. */
export function unlockAudio() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  sharedContext ??= new Ctx();
  if (sharedContext.state === "suspended") void sharedContext.resume();
  // A silent utterance also unlocks speech on iOS.
  if (ttsSupported() && !window.speechSynthesis.speaking) {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }
  return sharedContext;
}

export function beep(frequency = 880, duration = 0.05, volume = 0.35) {
  const ctx = unlockAudio();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + duration + 0.02);
}

/** Calls `onBeat(n)` at `bpm` and clicks each beat. Accent every 30th. */
export function useMetronome(running: boolean, bpm: number, onBeat?: (n: number) => void, sound = true) {
  const [count, setCount] = useState(0);
  const beatRef = useRef(onBeat);
  beatRef.current = onBeat;
  useEffect(() => {
    if (!running) return;
    let n = 0;
    const interval = 60_000 / bpm;
    let next = performance.now();
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      n += 1;
      setCount(n);
      if (sound) beep(n % 30 === 0 ? 1320 : 880, 0.045, n % 30 === 0 ? 0.5 : 0.3);
      beatRef.current?.(n);
      next += interval;
      timer = setTimeout(tick, Math.max(0, next - performance.now()));
    };
    timer = setTimeout(tick, 200);
    return () => clearTimeout(timer);
  }, [running, bpm, sound]);
  return count;
}

export function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}
