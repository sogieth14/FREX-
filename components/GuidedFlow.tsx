"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FIRST_STEP, MAIN_PATH, QUIZ, STEPS, matchOption, type StepId, type StepOption } from "@/lib/scenario";
import { getLocation, postJson, useConfig } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { speak, stopSpeaking, unlockAudio, useListener, vibrate } from "@/lib/client/voice";
import type { Incident } from "@/lib/types";
import { CallButtons, Disclaimer } from "./CallButtons";
import { CprCoach, type RhythmStats } from "./CprCoach";
import { DispatchPanel } from "./DispatchPanel";

interface TimelineEntry {
  at: number;
  text: string;
}

const QUESTION_RE = /^(what|how|why|when|where|should|can|could|is|are|do|does|will|i'?m|i am|my|he|she|they|it'?s|help me)\b/i;

/**
 * The end-to-end scenario: someone collapsed. FREX talks the bystander
 * through each step, listens for spoken answers, gets help called (767 / 112
 * plus the nearest FREX responders), coaches CPR to the beat, and ends with a
 * handover summary. `practice` runs the same script safely, with rhythm
 * feedback and a short quiz, so people can learn it before the day.
 */
export function GuidedFlow({ practice = false }: { practice?: boolean }) {
  const router = useRouter();
  const { prefs, update, ready } = usePrefs();
  const config = useConfig();
  const [stepId, setStepId] = useState<StepId>(FIRST_STEP);
  const [startedAt] = useState(() => Date.now());
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [heard, setHeard] = useState("");
  const [answer, setAnswer] = useState<{ q: string; a: string; source: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [incident, setIncident] = useState<Incident | null>(null);
  const [alertNote, setAlertNote] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [rhythm, setRhythm] = useState<RhythmStats | null>(null);
  const [cprStart, setCprStart] = useState<number | null>(null);
  const [cprSeconds, setCprSeconds] = useState(0);
  const [smsState, setSmsState] = useState("");
  const raisingRef = useRef(false);
  const step = STEPS[stepId];
  const voiceOn = prefs.voice;

  const note = useCallback((text: string) => setTimeline((t) => [...t, { at: Date.now(), text }]), []);

  const say = useCallback(
    async (text: string) => {
      if (!voiceOn) return;
      setSpeaking(true);
      await speak(text, prefs.speechRate);
      setSpeaking(false);
    },
    [voiceOn, prefs.speechRate],
  );

  // Speak each step as it appears.
  useEffect(() => {
    if (!ready) return;
    setHeard("");
    void say(step.say);
    if (step.timer) setCountdown(step.timer);
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId, ready]);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  useEffect(() => {
    if (!cprStart) return;
    const t = setInterval(() => setCprSeconds(Math.floor((Date.now() - cprStart) / 1000)), 1000);
    return () => clearInterval(t);
  }, [cprStart]);

  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    note(practice ? "Practice started" : "FREX started: person collapsed");
  }, [note, practice]);

  // --- Help: FREX responder alert --------------------------------------------------------
  const raiseAlert = useCallback(async () => {
    if (practice) {
      setAlertNote("Practice: in a real emergency FREX now alerts the 3 nearest trained volunteers, widening from 500 m up to 10 km until someone accepts.");
      return;
    }
    if (raisingRef.current) return;
    raisingRef.current = true;
    const fix = await getLocation();
    try {
      const { incident: created } = await postJson<{ incident: Incident }>("/api/incidents", {
        lat: fix.lat,
        lng: fix.lng,
        accuracy: fix.accuracy,
        reporterName: prefs.name || undefined,
        severity: "Critical",
        condition: "Adult collapsed and not responding. Bystander being guided through CPR by FREX.",
        simulate: prefs.simulateResponders,
      });
      setIncident(created);
      note("Nearby FREX responders alerted");
      if (fix.approximate) setAlertNote("Location not available, so a demo location in Yaba, Lagos was used. Tell the ambulance your address.");
    } catch (error) {
      raisingRef.current = false;
      setAlertNote(`Could not alert FREX responders (${(error as Error).message}). Calling 767 is what matters most.`);
    }
  }, [practice, prefs.name, prefs.simulateResponders, note]);

  const call = useCallback(
    (number: "767" | "112", dial = false) => {
      note(practice ? `Practised calling ${number}` : `Call to ${number} started`);
      if (!practice) {
        void raiseAlert();
        // Buttons that are tel: links dial by themselves; voice and option buttons dial here.
        if (dial) window.location.href = `tel:${number}`;
      }
    },
    [note, practice, raiseAlert],
  );

  const choose = useCallback(
    (option: StepOption) => {
      unlockAudio();
      stopSpeaking();
      vibrate(20);
      note(`${step.title} → ${option.label}`);
      if (option.effect === "raiseAlert") void raiseAlert();
      if (option.effect === "call767") call("767", true);
      if (option.effect === "call112") call("112", true);
      if (option.effect === "startCpr") setCprStart(Date.now());
      if (option.effect === "stopCpr" && cprStart) note(`CPR given for ${Math.max(1, Math.round((Date.now() - cprStart) / 1000))} seconds`);
      if (option.next === "done") {
        if (incident) void postJson(`/api/incidents/${incident.id}`, { action: "resolve" }).catch(() => undefined);
        router.push("/");
        return;
      }
      if (option.next === "call" && option.effect !== "raiseAlert") void raiseAlert();
      setStepId(option.next);
      setAnswer(null);
    },
    [step.title, note, raiseAlert, call, cprStart, incident, router],
  );

  // --- Ask FREX --------------------------------------------------------------------------
  const ask = useCallback(
    async (question: string) => {
      const q = question.trim();
      if (!q) return;
      setAsking(true);
      try {
        const { answer: a, source } = await postJson<{ answer: string; source: string }>("/api/assist", {
          question: q,
          step: `${step.title}. ${step.points.join(" ")}`,
        });
        setAnswer({ q, a, source });
        note(`Asked: "${q.slice(0, 60)}"`);
        void say(a);
      } catch {
        setAnswer({ q, a: "I could not answer that right now. Keep following the step on screen.", source: "offline" });
      } finally {
        setAsking(false);
      }
    },
    [step, note, say],
  );

  // --- Listening for spoken answers ------------------------------------------------------
  const listenActive = ready && prefs.listen && !speaking && stepId !== "handover";
  const onPhrase = useCallback(
    (phrase: string) => {
      setHeard(phrase);
      if (/\b(repeat|again|say that again|what)\b\s*$/i.test(phrase) && phrase.split(" ").length <= 3) {
        void say(step.say);
        return;
      }
      if (/\b(call (the )?ambulance|call 767)\b/i.test(phrase)) return call("767", true);
      const option = matchOption(phrase, step.options);
      if (option && phrase.split(" ").length <= 5) return choose(option);
      if (QUESTION_RE.test(phrase) || phrase.split(" ").length >= 4) void ask(phrase);
    },
    [step, choose, ask, say, call],
  );
  const listener = useListener(listenActive, onPhrase);

  const progress = Math.max(0, MAIN_PATH.indexOf(stepId));
  const onAccepted = useCallback(
    (name: string, eta: number) => {
      note(`${name} (FREX responder) accepted, about ${eta} min away`);
      void say(`Good news. ${name}, a FREX volunteer, is on the way, about ${eta} minutes. Keep going.`);
    },
    [note, say],
  );

  const sendSms = async () => {
    if (!prefs.contacts.length) return;
    setSmsState("Sending…");
    const fix = await getLocation(4000);
    const body = {
      reporterName: prefs.name || undefined,
      contacts: prefs.contacts,
      condition: "Someone collapsed and is not responding. I am giving CPR.",
      severity: "Critical",
      location: { lat: fix.lat, lng: fix.lng },
    };
    try {
      const result = await postJson<{ sent: number }>("/api/alert", body);
      setSmsState(`Texted ${result.sent} contact${result.sent === 1 ? "" : "s"}.`);
    } catch (error) {
      const data = (error as { data?: { configured?: boolean; message?: string } }).data;
      if (data?.configured === false && data.message) {
        const to = prefs.contacts.map((c) => c.phone).join(",");
        window.location.href = `sms:${to}?&body=${encodeURIComponent(data.message)}`;
        setSmsState("Opened your SMS app with the message ready.");
      } else setSmsState("Could not send texts. Call them instead.");
    }
  };

  // Practice results saved on this phone.
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizPicked, setQuizPicked] = useState<number | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const quizDone = quizIndex >= QUIZ.length;
  useEffect(() => {
    if (practice && quizDone) {
      update({
        practice: {
          runs: prefs.practice.runs + 1,
          completedAt: Date.now(),
          quizScore,
          bestRhythm: Math.max(prefs.practice.bestRhythm ?? 0, rhythm?.inTargetPct ?? 0),
        },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizDone]);

  const elapsed = (at: number) => {
    const s = Math.max(0, Math.round((at - startedAt) / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };

  const voiceHint = useMemo(() => step.options.map((o) => `"${o.voice[0]}"`).join(" or "), [step]);

  return (
    <div className={`flow ${practice ? "flow-practice" : "flow-real"}`}>
      <header className="flow-top">
        <Link href="/" className="flow-exit" onClick={() => stopSpeaking()}>
          ✕ <span>{practice ? "Exit practice" : "Exit"}</span>
        </Link>
        <ol className="progress" aria-label={`Step ${progress + 1} of ${MAIN_PATH.length}`}>
          {MAIN_PATH.map((id, i) => (
            <li key={id} className={i < progress ? "done" : i === progress ? "now" : ""} />
          ))}
        </ol>
        <button
          className={`chip ${voiceOn ? "chip-on" : ""}`}
          onClick={() => {
            unlockAudio();
            if (voiceOn) stopSpeaking();
            update({ voice: !voiceOn });
          }}
          aria-pressed={voiceOn}
        >
          {voiceOn ? "🔊 Voice on" : "🔇 Voice off"}
        </button>
      </header>

      {practice && <p className="practice-banner">Practice mode · nothing is dialled or sent</p>}

      <main className="flow-main" id="main">
        <div className="step-icon" aria-hidden>
          {step.icon}
        </div>
        <h1 className="step-title" aria-live="assertive">
          {step.title}
        </h1>
        <ul className="step-points">
          {step.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>

        {step.timer && countdown > 0 && (
          <div className="countdown" aria-live="off">
            <span>{countdown}</span> seconds
          </div>
        )}

        {stepId === "cpr" && (
          <CprCoach practice={practice} sound={voiceOn} say={(t) => void say(t)} onStats={setRhythm} />
        )}

        {stepId === "call" && (
          <div className="call-step">
            <CallButtons practice={practice} onCall={(n) => call(n)} />
            {!practice && prefs.contacts.length > 0 && (
              <button className="btn btn-ghost" onClick={sendSms}>
                ✉️ Text my emergency contacts {smsState && `· ${smsState}`}
              </button>
            )}
          </div>
        )}

        {practice && step.practiceTip && <p className="tip">💡 {step.practiceTip}</p>}

        <div className="options">
          {(practice && stepId === "handover" ? [] : step.options).map((option) => (
            <button key={option.label} className={`btn btn-option btn-${option.tone ?? "neutral"}`} onClick={() => choose(option)}>
              {option.label}
            </button>
          ))}
        </div>

        {stepId === "handover" && (
          <section className="card handover">
            <h2>{practice ? "What you practised" : "Summary for the paramedic"}</h2>
            <dl className="summary-grid">
              <dt>Started</dt>
              <dd>{new Date(startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</dd>
              {cprStart && (
                <>
                  <dt>CPR</dt>
                  <dd>
                    started {elapsed(cprStart)} after collapse, {Math.floor(cprSeconds / 60)} min {cprSeconds % 60} s
                  </dd>
                </>
              )}
              {practice && rhythm && (
                <>
                  <dt>Rhythm</dt>
                  <dd>
                    {rhythm.avgRate}/min on average, {rhythm.inTargetPct}% of pushes in the 100 to 120 zone ({rhythm.taps} pushes)
                  </dd>
                </>
              )}
            </dl>
            <ol className="timeline">
              {timeline.map((t, i) => (
                <li key={i}>
                  <time>{elapsed(t.at)}</time> {t.text}
                </li>
              ))}
            </ol>
            {practice && (
              <div className="quiz">
                {!quizDone ? (
                  <>
                    <h3>
                      Quick check {quizIndex + 1}/{QUIZ.length}
                    </h3>
                    <p className="quiz-q">{QUIZ[quizIndex].q}</p>
                    <div className="options">
                      {QUIZ[quizIndex].options.map((o, i) => (
                        <button
                          key={o}
                          disabled={quizPicked !== null}
                          className={`btn btn-option ${quizPicked === null ? "btn-neutral" : i === QUIZ[quizIndex].answer ? "btn-right" : i === quizPicked ? "btn-wrong" : "btn-neutral"}`}
                          onClick={() => {
                            setQuizPicked(i);
                            if (i === QUIZ[quizIndex].answer) setQuizScore((s) => s + 1);
                            void say(QUIZ[quizIndex].why);
                          }}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                    {quizPicked !== null && (
                      <>
                        <p className="tip">{QUIZ[quizIndex].why}</p>
                        <button
                          className="btn btn-primary"
                          onClick={() => {
                            setQuizPicked(null);
                            setQuizIndex((i) => i + 1);
                          }}
                        >
                          Next
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <div className="quiz-done">
                    <h3>
                      Practice complete: {quizScore}/{QUIZ.length}
                    </h3>
                    <p>Saved on this phone. Practise again in a few weeks so it stays automatic.</p>
                    <div className="options">
                      <Link className="btn btn-primary" href="/">
                        Back home
                      </Link>
                      <button className="btn btn-neutral" onClick={() => window.location.reload()}>
                        Practise again
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {alertNote && <p className="warn">{alertNote}</p>}

        {!practice && incident && <DispatchPanel incidentId={incident.id} onAccepted={onAccepted} initiallyOpen={stepId !== "cpr"} />}

        {stepId !== "handover" && (
          <section className="card ask" aria-label="Ask FREX a question">
            <div className="listen-row">
              <span className={`mic ${listener.state === "listening" ? "mic-on" : ""}`} aria-hidden>
                🎙️
              </span>
              <p className="listen-text" aria-live="polite">
                {speaking
                  ? "FREX is speaking…"
                  : listener.state === "listening"
                    ? listener.interim || heard
                      ? `Heard: "${listener.interim || heard}"`
                      : `Listening. Say ${voiceHint}, or ask a question.`
                    : listener.state === "blocked"
                      ? "Microphone blocked. Use the buttons, or allow the microphone."
                      : listener.state === "unsupported"
                        ? "Voice answers need Chrome or Edge. The buttons work everywhere."
                        : prefs.listen
                          ? "Getting ready to listen…"
                          : "Listening is off."}
              </p>
            </div>
            {answer && (
              <div className="answer" aria-live="polite">
                <p className="answer-q">You asked: {answer.q}</p>
                <p className="answer-a">{answer.a}</p>
                <small className="muted">{answer.source === "ai" ? `Answered by AI (${config?.model})` : "Built-in answer (demo mode)"}</small>
              </div>
            )}
            <form
              className="ask-form"
              onSubmit={(e) => {
                e.preventDefault();
                void ask(typed);
                setTyped("");
              }}
            >
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Ask anything, e.g. what if they vomit?"
                aria-label="Type a question for FREX"
              />
              <button className="btn btn-small" disabled={asking || !typed.trim()}>
                {asking ? "…" : "Ask"}
              </button>
            </form>
          </section>
        )}

        {stepId !== "call" && stepId !== "handover" && <CallButtons practice={practice} compact onCall={(n) => call(n)} />}
        <Disclaimer />
      </main>
    </div>
  );
}
