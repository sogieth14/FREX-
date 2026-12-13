"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BedSingle,
  CircleCheckBig,
  Ear,
  FlaskConical,
  Hand,
  HandHeart,
  HeartPulse,
  Lightbulb,
  MessageSquareText,
  Mic,
  MicOff,
  Phone,
  RotateCcw,
  Send,
  ShieldAlert,
  TriangleAlert,
  Volume2,
  VolumeX,
  X,
  type LucideIcon,
} from "lucide-react";
import { CPR_PROMPTS, FIRST_STEP, MAIN_PATH, QUIZ, STEPS, matchOption, type StepIcon, type StepId, type StepOption } from "@/lib/scenario";
import { getLocation, postJson, useConfig } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { LINES } from "@/lib/voice-lines";
import { preloadLines, speak, stopSpeaking, unlockAudio, useListener } from "@/lib/client/voice";
import { haptic } from "@/lib/client/haptics";
import type { Incident } from "@/lib/types";
import { CallButtons, Disclaimer } from "./CallButtons";
import { CprCoach, type RhythmStats } from "./CprCoach";
import { DispatchPanel } from "./DispatchPanel";
import { AutoSos } from "./AutoSos";

interface TimelineEntry {
  at: number;
  text: string;
}

const STEP_ICONS: Record<StepIcon, LucideIcon> = {
  safety: ShieldAlert,
  response: MessageSquareText,
  comfort: HandHeart,
  call: Phone,
  breathing: Ear,
  hands: Hand,
  cpr: HeartPulse,
  recovery: BedSingle,
  done: CircleCheckBig,
};

const OPTION_STYLE = { primary: "btn-light", danger: "btn-red", neutral: "btn-dark" } as const;

const QUESTION_RE = /^(what|how|why|when|where|should|can|could|is|are|do|does|will|i'?m|i am|my|he|she|they|it'?s|help me)\b/i;

/**
 * The end-to-end scenario: someone collapsed. FREX talks the bystander
 * through each step, listens for spoken answers, gets help called (767 / 112
 * plus the nearest FREX responders), coaches CPR to the beat, and ends with a
 * handover summary. `practice` runs the same script safely, with rhythm
 * feedback and a short quiz, so people can learn it before the day.
 */
export function GuidedFlow({
  practice = false,
  embedded = false,
  onDone,
}: {
  practice?: boolean;
  /**
   * Run inside SOS mode: no header of its own, no second call or texts, and
   * the SOS alert is reused instead of raising a new one.
   * The SOS screen already shows who is coming.
   */
  embedded?: boolean;
  /** Embedded: the last step hands back to SOS ("Attended to"). */
  onDone?: () => void;
}) {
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
    // Fetch the human recordings for the whole scenario up front.
    preloadLines([
      ...Object.values(STEPS).map((s) => s.say),
      ...CPR_PROMPTS.map((p) => p.text),
      LINES.volunteerComing,
      ...(practice ? [LINES.rhythmFaster, LINES.rhythmSlower, LINES.rhythmGood, ...QUIZ.map((q) => q.why)] : []),
    ]);
    note(practice ? "Practice started" : "FREX started: person collapsed");
  }, [note, practice]);

  // --- Help: FREX responder alert --------------------------------------------------------
  const raiseAlert = useCallback(async () => {
    if (practice) {
      setAlertNote("Practice: in a real emergency FREX now alerts the 3 nearest trained volunteers, widening from 500 m up to 10 km until someone accepts.");
      return;
    }
    if (embedded) return; // SOS already alerted nearby responders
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
        reporterResponderId: prefs.responder.id || undefined,
      });
      setIncident(created);
      note("Nearby FREX responders alerted");
      if (fix.approximate) setAlertNote("Location not available, so a demo location in Yaba, Lagos was used. Tell the ambulance your address.");
    } catch (error) {
      raisingRef.current = false;
      setAlertNote(`Could not alert FREX responders (${(error as Error).message}). Calling 767 is what matters most.`);
    }
  }, [practice, embedded, prefs.name, prefs.simulateResponders, note]);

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
      haptic("step");
      note(`${step.title} → ${option.label}`);
      if (option.effect === "raiseAlert") void raiseAlert();
      if (option.effect === "call767") call("767", true);
      if (option.effect === "call112") call("112", true);
      if (option.effect === "startCpr") setCprStart(Date.now());
      if (option.effect === "stopCpr" && cprStart) note(`CPR given for ${Math.max(1, Math.round((Date.now() - cprStart) / 1000))} seconds`);
      if (option.next === "done") {
        if (embedded) {
          onDone?.();
          return;
        }
        if (incident) void postJson(`/api/incidents/${incident.id}`, { action: "resolve" }).catch(() => undefined);
        router.push("/");
        return;
      }
      if (option.next === "call" && option.effect !== "raiseAlert") void raiseAlert();
      setStepId(option.next);
      setAnswer(null);
    },
    [step.title, note, raiseAlert, call, cprStart, incident, router, embedded, onDone],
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
        setAnswer({ q, a: LINES.askFailed, source: "offline" });
        void say(LINES.askFailed);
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
      note(Number.isFinite(eta) ? `${name} (FREX responder) accepted, about ${eta} min away` : `${name} (FREX responder) accepted and is on the way`);
      // Fixed wording so it can be a human recording; the name and ETA are on screen.
      void say(LINES.volunteerComing);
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

  const StepIconC = STEP_ICONS[step.icon];
  const stepNumber = MAIN_PATH.includes(stepId) ? progress + 1 : null;
  const listening = listener.state === "listening";

  return (
    <div className={`flow ${practice ? "flow-practice" : "flow-real"} ${embedded ? "flow-embedded" : ""}`}>
      {!embedded && (
      <header className="flow-top">
        <Link href="/" className="icon-btn" onClick={() => stopSpeaking()} aria-label={practice ? "Exit practice" : "Exit"}>
          <X aria-hidden />
        </Link>
        <ol className="progress" aria-label={`Step ${progress + 1} of ${MAIN_PATH.length}`}>
          {MAIN_PATH.map((id, i) => (
            <li key={id} className={i < progress ? "done" : i === progress ? "now" : ""} />
          ))}
        </ol>
        <button
          className={`icon-btn voice-btn ${voiceOn ? "on" : ""}`}
          onClick={() => {
            unlockAudio();
            if (voiceOn) {
              stopSpeaking();
              update({ voice: false });
            } else {
              update({ voice: true });
              // Read the step on screen straight away.
              setSpeaking(true);
              void speak(step.say, prefs.speechRate).finally(() => setSpeaking(false));
            }
          }}
          aria-pressed={voiceOn}
          aria-label={voiceOn ? "Voice on. Tap to mute." : "Voice off. Tap to have FREX read the steps aloud."}
        >
          {voiceOn ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
          <span className="voice-btn-text">{voiceOn ? "Voice on" : "Voice off"}</span>
        </button>
      </header>
      )}

      {practice && (
        <p className="practice-banner">
          <FlaskConical aria-hidden /> Practice: nothing is dialled or sent
        </p>
      )}

      <main className="flow-main" id="main">
        {!practice && !embedded && <AutoSos condition="Someone has collapsed." />}
        <div className="stack enter" key={stepId}>
          <div className="step-head">
            <span className={`badge-icon big ${step.icon === "done" ? "green" : "red"}`} aria-hidden>
              <StepIconC strokeWidth={1.9} />
            </span>
            <div className="step-meta">
              <span className="label">{stepNumber ? `Step ${stepNumber} of ${MAIN_PATH.length}` : "Side step"}</span>
              <span className="mute small">{practice ? "Practice run" : "Stay with them. FREX is with you."}</span>
            </div>
          </div>
          <h1 className="step-title" aria-live="assertive">
            {step.title}
          </h1>
          <ul className="step-points">
            {step.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>

        {step.timer && countdown > 0 && (
          <div className="countdown" aria-live="off">
            <span>{countdown}</span> seconds to check
          </div>
        )}

        {stepId === "cpr" && (
          <CprCoach practice={practice} sound={voiceOn} say={(t) => void say(t)} onStats={setRhythm} />
        )}

        {stepId === "call" && (
          <div className="stack">
            <CallButtons practice={practice} onCall={(n) => call(n)} />
            {!practice && !embedded && prefs.contacts.length > 0 && (
              <button className="btn btn-ghost" onClick={sendSms}>
                <span className="btn-text">
                  Text my emergency contacts
                  {smsState && <small>{smsState}</small>}
                </span>
                <span className="btn-ico" aria-hidden>
                  <Send />
                </span>
              </button>
            )}
          </div>
        )}

        {practice && step.practiceTip && (
          <p className="note note-green">
            <Lightbulb aria-hidden />
            {step.practiceTip}
          </p>
        )}

        <div className="btns">
          {(practice && stepId === "handover" ? [] : step.options).map((option) => (
            <button key={option.label} className={`btn ${OPTION_STYLE[option.tone ?? "neutral"]}`} onClick={() => choose(option)}>
              <span className="btn-text">{option.label}</span>
              <span className="btn-ico" aria-hidden>
                {option.effect === "call767" ? <Phone /> : <ArrowRight />}
              </span>
            </button>
          ))}
        </div>

        {stepId === "handover" && (
          <section className="panel">
            <span className="label">{practice ? "What you practised" : "Summary for the paramedic"}</span>
            <dl className="summary-grid">
              <dt>Started</dt>
              <dd className="num">{new Date(startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</dd>
              {cprStart && (
                <>
                  <dt>CPR</dt>
                  <dd className="num">
                    started {elapsed(cprStart)} after collapse, {Math.floor(cprSeconds / 60)} min {cprSeconds % 60} s
                  </dd>
                </>
              )}
              {practice && rhythm && (
                <>
                  <dt>Rhythm</dt>
                  <dd className="num">
                    {rhythm.avgRate}/min average, {rhythm.inTargetPct}% in the 100 to 120 zone ({rhythm.taps} pushes)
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
                    <span className="label">
                      Quick check {quizIndex + 1} / {QUIZ.length}
                    </span>
                    <p className="quiz-q">{QUIZ[quizIndex].q}</p>
                    <div className="btns">
                      {QUIZ[quizIndex].options.map((o, i) => (
                        <button
                          key={o}
                          disabled={quizPicked !== null}
                          className={`btn btn-dark ${quizPicked === null ? "" : i === QUIZ[quizIndex].answer ? "btn-right" : i === quizPicked ? "btn-wrong" : ""}`}
                          onClick={() => {
                            setQuizPicked(i);
                            if (i === QUIZ[quizIndex].answer) setQuizScore((s) => s + 1);
                            void say(QUIZ[quizIndex].why);
                          }}
                        >
                          <span className="btn-text">{o}</span>
                        </button>
                      ))}
                    </div>
                    {quizPicked !== null && (
                      <>
                        <p className={`note ${quizPicked === QUIZ[quizIndex].answer ? "note-green" : "note-red"}`}>
                          <Lightbulb aria-hidden />
                          {QUIZ[quizIndex].why}
                        </p>
                        <button
                          className="btn btn-light"
                          onClick={() => {
                            setQuizPicked(null);
                            setQuizIndex((i) => i + 1);
                          }}
                        >
                          <span className="btn-text">Next question</span>
                          <span className="btn-ico" aria-hidden>
                            <ArrowRight />
                          </span>
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <div className="stack">
                    <span className="label">Practice complete</span>
                    <p className="score num">
                      {quizScore}/{QUIZ.length}
                    </p>
                    <p className="mute">Saved on this phone. Practise again in a few weeks so it stays automatic.</p>
                    <div className="btns">
                      <Link className="btn btn-light" href="/">
                        <span className="btn-text">Back home</span>
                        <span className="btn-ico" aria-hidden>
                          <ArrowRight />
                        </span>
                      </Link>
                      <button className="btn btn-dark" onClick={() => window.location.reload()}>
                        <span className="btn-text">Practise again</span>
                        <span className="btn-ico" aria-hidden>
                          <RotateCcw />
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {alertNote && (
          <p className="note">
            <TriangleAlert aria-hidden />
            {alertNote}
          </p>
        )}

        {!practice && !embedded && incident && <DispatchPanel incidentId={incident.id} onAccepted={onAccepted} initiallyOpen={stepId !== "cpr"} />}

        {stepId !== "handover" && (
          <section className="panel voice-dock" aria-label="Talk to FREX">
            <div className="voice-state">
              {speaking ? (
                <span className="mic" aria-hidden>
                  <span className="wave on">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
              ) : (
                <span className={`mic ${listening ? "mic-on" : ""}`} aria-hidden>
                  {listener.state === "blocked" || listener.state === "unsupported" || !prefs.listen ? <MicOff /> : <Mic />}
                </span>
              )}
              <p aria-live="polite">
                {speaking ? (
                  <b>FREX is speaking</b>
                ) : listening ? (
                  listener.interim || heard ? (
                    <>
                      Heard <b>&ldquo;{listener.interim || heard}&rdquo;</b>
                    </>
                  ) : (
                    <>
                      <b>Listening.</b> Say {voiceHint}, or ask a question.
                    </>
                  )
                ) : listener.state === "blocked" ? (
                  "Microphone blocked. Use the buttons, or allow the microphone."
                ) : listener.state === "unsupported" ? (
                  "Voice answers need Chrome or Edge. The buttons work everywhere."
                ) : prefs.listen ? (
                  "Getting ready to listen…"
                ) : (
                  "Listening is off. Turn it on in Settings."
                )}
              </p>
            </div>
            {answer && (
              <div className="answer" aria-live="polite">
                <p className="answer-q">You asked: {answer.q}</p>
                <p className="answer-a">{answer.a}</p>
                <small className="dim">{answer.source === "ai" ? `Answered by AI (${config?.model})` : "Built-in answer"}</small>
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
              <button className="icon-btn on" disabled={asking || !typed.trim()} aria-label="Ask">
                <Send aria-hidden />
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
