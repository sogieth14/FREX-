"use client";

import { unlockAudio } from "./voice";
import { vibratePattern } from "./haptics";

/**
 * Safari 17+ lets a page say its sound is "playback" (like a music app), so
 * the alarm still plays with the iPhone's silent switch on. Other browsers
 * ignore this.
 */
export function preferLoudAudio() {
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { audioSession?: { type: string } }) : null;
  try {
    if (nav?.audioSession) nav.audioSession.type = "playback";
  } catch {
    /* not supported */
  }
}

/** True once the browser lets FREX play sound (after a tap on this page load). */
export function soundAllowed() {
  const ctx = unlockAudio();
  return Boolean(ctx && ctx.state === "running");
}

/** Phones that let websites vibrate (Android browsers; never iPhone). */
export const canVibrate = () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

/**
 * A loud, continuous wailing siren (rising and falling 600–1300 Hz) from the
 * Web Audio API. Returns a function that stops it.
 */
export function startSiren(): () => void {
  preferLoudAudio();
  const ctx = unlockAudio();
  if (!ctx) return () => {};
  const osc = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  const tone = ctx.createBiquadFilter();
  const out = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.value = 950;
  lfo.type = "triangle";
  lfo.frequency.value = 0.45; // one rise and fall about every 2.2 s
  depth.gain.value = 350;
  tone.type = "lowpass";
  tone.frequency.value = 3200;
  out.gain.setValueAtTime(0.0001, ctx.currentTime);
  out.gain.exponentialRampToValueAtTime(0.7, ctx.currentTime + 0.15);
  lfo.connect(depth).connect(osc.frequency);
  osc.connect(tone).connect(out).connect(ctx.destination);
  osc.start();
  lfo.start();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    try {
      out.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      osc.stop(ctx.currentTime + 0.3);
      lfo.stop(ctx.currentTime + 0.3);
    } catch {
      /* already stopped */
    }
  };
}


/**
 * The full in-app alarm: siren, repeating strong vibration (where allowed) and
 * a flashing tab title, until the returned stop function runs.
 */
export function startAlarm(): () => void {
  const stopSiren = startSiren();
  const buzz = () => vibratePattern([800, 200, 800], true);
  buzz();
  const title = document.title;
  let flip = false;
  const t = setInterval(() => {
    buzz();
    flip = !flip;
    document.title = flip ? "EMERGENCY - FREX" : title;
  }, 2000);
  return () => {
    clearInterval(t);
    document.title = title;
    stopSiren();
    vibratePattern(0, true);
  };
}

/** A short alarm for testing sound and vibration (about 2 seconds). */
export function testAlarm(ms = 2000) {
  const stop = startAlarm();
  setTimeout(stop, ms);
}
