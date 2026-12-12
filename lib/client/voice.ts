"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { voiceIdFor } from "@/lib/voice-lines";
import { nativeVoiceId, type VoiceLang } from "@/lib/native-voice";
import { vibratePattern } from "./haptics";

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

// ---------------------------------------------------------------------------
// Human recordings (public/voice/<id>.mp3), played through Web Audio so they
// start instantly once the first tap has unlocked sound.
// ---------------------------------------------------------------------------

let recordings: Promise<Record<string, string> | null> | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
let currentSource: AudioBufferSourceNode | null = null;
let currentDone: (() => void) | null = null;
let speakToken = 0;
let voiceLang: VoiceLang = "en";

/** Language FREX speaks its fixed lines in. Lines without a native recording stay English. */
export function setVoiceLang(lang: VoiceLang) {
  voiceLang = lang;
}

/** Which lines have a recording. Null means "unknown, probe for .mp3". */
export function loadRecordings(force = false) {
  if (!recordings || force) {
    recordings = fetch("/api/voice", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ files: Record<string, string> | null }>) : { files: null }))
      .then((d) => d.files)
      .catch(() => null);
  }
  return recordings;
}

async function recordingUrl(id: string): Promise<string | null> {
  const files = await loadRecordings();
  // Listed recordings come through the API so new files work without a rebuild.
  if (files) return files[id] ? `/api/voice/${files[id]}` : null;
  return `/voice/${id}.mp3`;
}

function bufferFor(id: string): Promise<AudioBuffer | null> {
  let pending = buffers.get(id);
  if (!pending) {
    pending = (async () => {
      const ctx = audioContext();
      const url = await recordingUrl(id);
      if (!ctx || !url) return null;
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        return await ctx.decodeAudioData(await res.arrayBuffer());
      } catch {
        return null;
      }
    })();
    buffers.set(id, pending);
  }
  return pending;
}

/** Fetch and decode recordings ahead of time, e.g. the next steps. */
export function preloadLines(texts: string[]) {
  for (const text of texts) {
    const id = voiceIdFor(text);
    if (!id) continue;
    const native = nativeVoiceId(voiceLang, id);
    if (native) void bufferFor(native);
    void bufferFor(id);
  }
}

function playBuffer(buffer: AudioBuffer, token: number): Promise<void> {
  return new Promise((resolve) => {
    const ctx = audioContext();
    if (!ctx || token !== speakToken) return resolve();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    currentSource = source;
    currentDone = resolve;
    source.onended = () => {
      if (currentSource === source) {
        currentSource = null;
        currentDone = null;
      }
      resolve();
    };
    source.start();
  });
}

/** True when a human recording exists for this exact line. */
export async function hasRecording(text: string) {
  const id = voiceIdFor(text);
  return Boolean(id && (await bufferFor(id)));
}

/**
 * Says `text`, cancelling anything still being said. Plays the human
 * recording when there is one, otherwise the browser voice. Resolves when
 * finished.
 */
export async function speak(text: string, rate = 1): Promise<void> {
  if (!text) return;
  stopSpeaking();
  const token = ++speakToken;
  const id = voiceIdFor(text);
  const native = id ? nativeVoiceId(voiceLang, id) : null;
  if (native) {
    const buffer = await bufferFor(native);
    if (token !== speakToken) return;
    if (buffer) return playBuffer(buffer, token);
  }
  if (id) {
    const buffer = await bufferFor(id);
    if (token !== speakToken) return;
    if (buffer) return playBuffer(buffer, token);
  }
  return speakWithBrowser(text, rate, token);
}

function speakWithBrowser(text: string, rate: number, token: number): Promise<void> {
  return new Promise((resolve) => {
    if (!ttsSupported() || token !== speakToken) return resolve();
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
  speakToken += 1;
  if (currentSource) {
    const source = currentSource;
    const done = currentDone;
    currentSource = null;
    currentDone = null;
    try {
      source.stop();
    } catch {
      /* already stopped */
    }
    done?.();
  }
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

function audioContext() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  sharedContext ??= new Ctx();
  return sharedContext;
}

/** Create/resume audio inside a tap so mobile browsers allow sound. */
export function unlockAudio() {
  const ctx = audioContext();
  if (!ctx) return null;
  if (ctx.state === "suspended") void ctx.resume();
  void loadRecordings();
  // A silent utterance also unlocks speech on iOS.
  if (ttsSupported() && !window.speechSynthesis.speaking) {
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }
  return ctx;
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

/** Raw vibration, through lib/client/haptics (native in the Android app; off when the user turns Vibration off). */
export function vibrate(pattern: number | number[]) {
  vibratePattern(pattern);
}
