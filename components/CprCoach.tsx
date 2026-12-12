"use client";

import { useEffect, useRef, useState } from "react";
import { CPR_BPM, CPR_PROMPTS, CPR_TARGET } from "@/lib/scenario";
import { useMetronome } from "@/lib/client/voice";
import { haptic } from "@/lib/client/haptics";
import { LINES } from "@/lib/voice-lines";

export interface RhythmStats {
  taps: number;
  avgRate: number;
  inTargetPct: number;
  seconds: number;
}

/**
 * CPR screen. Real mode: a beat at 110/min with sound, vibration and spoken
 * coaching. Practice mode: the learner taps (or presses Space) on a cushion
 * or the pad, and FREX measures their rhythm live: faster, slower, good.
 */
export function CprCoach({
  practice,
  sound,
  say,
  onStats,
}: {
  practice: boolean;
  sound: boolean;
  say: (text: string) => void;
  onStats?: (stats: RhythmStats) => void;
}) {
  const [startedAt] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);
  const [taps, setTaps] = useState<number[]>([]);
  const [pulse, setPulse] = useState(0);
  const spokenRef = useRef(new Set<number>());

  const beat = useMetronome(true, CPR_BPM, (n) => {
    setPulse(n);
    if (!practice) haptic("beat");
  }, sound);

  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 250);
    return () => clearInterval(timer);
  }, [startedAt]);

  // Spoken coaching (real mode), repeating every two minutes.
  useEffect(() => {
    if (practice) return;
    const inCycle = seconds % 120;
    const cycle = Math.floor(seconds / 120);
    for (const prompt of CPR_PROMPTS) {
      const key = cycle * 1000 + prompt.at;
      if (inCycle === prompt.at && !spokenRef.current.has(key)) {
        spokenRef.current.add(key);
        say(prompt.text);
      }
    }
  }, [seconds, practice, say]);

  // Practice: rolling rate over the last 6 taps.
  const recent = taps.slice(-7);
  const rate =
    recent.length >= 3 ? Math.round((60_000 * (recent.length - 1)) / (recent[recent.length - 1] - recent[0])) : 0;
  const feedback =
    !practice || recent.length < 3
      ? null
      : rate < CPR_TARGET.min
        ? { text: LINES.rhythmFaster, tone: "slow" }
        : rate > CPR_TARGET.max
          ? { text: LINES.rhythmSlower, tone: "fast" }
          : { text: LINES.rhythmGood, tone: "good" };

  const lastFeedback = useRef("");
  useEffect(() => {
    if (!feedback || feedback.text === lastFeedback.current) return;
    lastFeedback.current = feedback.text;
    if (taps.length > 8) say(feedback.text);
  }, [feedback, say, taps.length]);

  useEffect(() => {
    if (!practice || taps.length < 2) return;
    const intervals = taps.slice(1).map((t, i) => 60_000 / (t - taps[i]));
    const good = intervals.filter((r) => r >= CPR_TARGET.min && r <= CPR_TARGET.max).length;
    onStats?.({
      taps: taps.length,
      avgRate: Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length),
      inTargetPct: Math.round((good / intervals.length) * 100),
      seconds,
    });
  }, [taps, practice, onStats, seconds]);

  const press = () => {
    if (!practice) return;
    setTaps((t) => [...t.slice(-400), performance.now()]);
    haptic("tap");
  };

  useEffect(() => {
    if (!practice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        press();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [practice]);

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <div className="cpr">
      <div className="cpr-stats" aria-live="off">
        <div>
          <span className="stat-num">
            {mm}:{ss}
          </span>
          <span className="label">CPR time</span>
        </div>
        <div>
          <span className="stat-num">{practice ? taps.length : beat}</span>
          <span className="label">{practice ? "your pushes" : "pushes"}</span>
        </div>
        <div>
          <span className="stat-num">{practice ? rate || "--" : CPR_BPM}</span>
          <span className="label">per minute</span>
        </div>
      </div>

      <button
        type="button"
        className={`beat ${pulse % 2 ? "beat-a" : "beat-b"} ${feedback ? `beat-${feedback.tone}` : ""}`}
        onPointerDown={press}
        aria-label={practice ? "Tap here in time with each push" : "CPR beat. Push on each pulse."}
      >
        <span className="beat-ring" key={pulse} />
        <span className="beat-core">
          {practice ? (
            <>
              <strong>{feedback?.text ?? "Tap with each push"}</strong>
              <small>or press Space</small>
            </>
          ) : (
            <>
              <strong className="push">PUSH</strong>
              <small>{beat === 0 ? 0 : ((beat - 1) % 30) + 1} / 30</small>
            </>
          )}
        </span>
      </button>

      {practice && (
        <p className="mute center small">
          Kneel at a firm cushion, push with straight arms, and tap the circle on every push. Target {CPR_TARGET.min} to{" "}
          {CPR_TARGET.max} per minute.
        </p>
      )}
    </div>
  );
}
