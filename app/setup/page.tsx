"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  GraduationCap,
  Camera,
  Check,
  CheckCircle2,
  Download,
  FlaskConical,
  MapPin,
  MessageSquareText,
  Phone,
  Plus,
  Radio,
  Smartphone,
  Trash2,
  TriangleAlert,
  User,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { InstructionClip } from "@/components/InstructionClip";
import { usePrefs } from "@/lib/client/prefs";
import { isNativeApp, nativePermissions } from "@/lib/client/native";
import { useInstall } from "@/lib/client/pwa";
import { CONDITIONS, matchConditions, planFor } from "@/lib/first-aid";
import { VOICE_LANGS, type VoiceLang } from "@/lib/native-voice";
import { setVoiceLang } from "@/lib/client/voice";
import { haptic } from "@/lib/client/haptics";

/** Registration needs exactly this many emergency contacts. */
const REQUIRED_CONTACTS = 5;
const STEP_KEY = "frex.setup.step";

type Perm = "granted" | "denied" | "prompt" | "prompt-with-rationale" | "unknown";

const STORY = ["welcome", "press", "who", "steps", "offline", "quiz"] as const;
const SETUP = ["you", "contacts", "mode", "perms", "install", "done"] as const;
/** Demo build: onboarding is just two actions (your name, then permissions). The other screens stay in the code for later. */
const FLOW = ["you", "perms"] as const;
const SCREENS: readonly string[] = FLOW;
type Screen = (typeof STORY)[number] | (typeof SETUP)[number];

/* ------------------------------------------------------------------ demos */

function MiniPhone({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="mph" role="group" aria-label={label}>
      <div className="mph-screen">
        <div className="mph-bar">
          <img src="/logo.svg" alt="" width={14} height={14} /> FREX
        </div>
        {children}
      </div>
    </div>
  );
}

/** One press: the call, the texts and the responder alert start together. */
function PressDemo({ number, demo }: { number: string; demo: boolean }) {
  const [pressed, setPressed] = useState(false);
  return (
    <MiniPhone label="Try it: press SOS">
      {!pressed ? (
        <div className="mph-center">
          <button className="mph-sos" onClick={() => setPressed(true)} aria-label="Press SOS in the demo">
            SOS
          </button>
          <p className="mph-hint">Tap SOS</p>
        </div>
      ) : (
        <div className="mph-list" aria-live="polite">
          <div className="mph-row r1">
            <Phone aria-hidden />
            <span>{demo ? `Demo mode: would call ${number}` : `Calling ${number}`}</span>
          </div>
          <div className="mph-row r2">
            <MessageSquareText aria-hidden />
            <span>Texting your 5 contacts your location</span>
          </div>
          <div className="mph-row r3">
            <Radio aria-hidden />
            <span>Alerting FREX responders within 500 m</span>
          </div>
          <div className="mph-row r4 ok">
            <CheckCircle2 aria-hidden />
            <span>Tunde A. is on the way, 4 min</span>
          </div>
          <button className="mph-link" onClick={() => setPressed(false)}>
            Again
          </button>
        </div>
      )}
    </MiniPhone>
  );
}

/** "Who needs help?" with its 10 second default. */
function WhoDemo() {
  const [pick, setPick] = useState<"me" | "other" | null>(null);
  const [left, setLeft] = useState(10);
  useEffect(() => {
    if (pick) return;
    setLeft(10);
    const started = Date.now();
    const t = setInterval(() => {
      const l = 10 - Math.floor((Date.now() - started) / 1000);
      setLeft(Math.max(0, l));
      if (l <= 0) setPick("me");
    }, 250);
    return () => clearInterval(t);
  }, [pick]);
  return (
    <MiniPhone label="Try it: who needs help">
      {!pick ? (
        <div className="mph-who">
          <strong className="mph-q">Who needs help?</strong>
          <button className="mph-choice me" onClick={() => setPick("me")}>
            <User aria-hidden /> Me
          </button>
          <button className="mph-choice other" onClick={() => setPick("other")}>
            <Users aria-hidden /> Someone else
          </button>
          <div className="mph-count" aria-hidden>
            <i />
          </div>
          <small>No answer in {left}s means you</small>
        </div>
      ) : pick === "me" ? (
        <div className="mph-list">
          <strong className="mph-q">Help is coming</strong>
          <p className="mph-p">Your contacts have your location. Responders can see you on the map.</p>
          <div className="mph-row ok">
            <Check aria-hidden />
            <span>First-aid steps for yourself</span>
          </div>
          <button className="mph-link" onClick={() => setPick(null)}>
            Again
          </button>
        </div>
      ) : (
        <div className="mph-list">
          <div className="mph-cam">
            <span className="mph-rec">
              <i /> REC 8s, with sound
            </span>
            <Camera aria-hidden />
          </div>
          <p className="mph-p">FREX reads the video and picks the steps.</p>
          <button className="mph-link" onClick={() => setPick(null)}>
            Again
          </button>
        </div>
      )}
    </MiniPhone>
  );
}

/** The real step cards and clips, for heavy bleeding. */
function StepsDemo() {
  const steps = planFor(["bleeding"]);
  const [i, setI] = useState(0);
  const s = steps[i];
  return (
    <MiniPhone label="Try it: follow the steps">
      <div className="mph-steps">
        <span className="mph-count-text">
          Step {i + 1} of {steps.length}
        </span>
        <strong className="mph-step">{s.text}</strong>
        <div className="mph-clip">
          <InstructionClip id={s.clip} compact autoplay />
        </div>
        <button className="mph-next" onClick={() => setI((n) => (n + 1) % steps.length)}>
          {i < steps.length - 1 ? "Done, next step" : "Back to step 1"}
        </button>
      </div>
    </MiniPhone>
  );
}

/** Typing what you see, matched on the phone with no data. */
function OfflineDemo() {
  const samples = ["okada crash, e dey bleed for leg", "he is not breathing", "she is choking", "hot oil burn on arm"];
  const [text, setText] = useState(samples[0]);
  const found = matchConditions(text);
  return (
    <MiniPhone label="Try it: describe what you see">
      <div className="mph-list">
        <span className="mph-offline">
          <WifiOff aria-hidden /> Offline
        </span>
        <label className="mph-input">
          <span className="sr-only">Type what you see</span>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={80} />
        </label>
        <div className="mph-tags" aria-live="polite">
          {found.length ? found.map((id) => <span key={id}>{CONDITIONS[id].label}</span>) : <em>Keep typing, or tap what you see</em>}
        </div>
        <div className="mph-samples">
          {samples.map((s) => (
            <button key={s} onClick={() => setText(s)} aria-pressed={s === text}>
              {s}
            </button>
          ))}
        </div>
      </div>
    </MiniPhone>
  );
}

const QUIZ = [
  { q: "Lift him by the arms and carry him to the roadside", answer: false, why: "Do not lift or drag anyone by the arms or legs." },
  { q: "Pour some water into his mouth", answer: false, why: "Do not pour water or anything else into an injured person's mouth." },
  { q: "Kneel behind his head and hold it still", answer: true, why: "If the neck or back might be hurt, hold the head still, in line with the body, and tell them not to move." },
  { q: "Call 112 or 767 and say the nearest landmark", answer: true, why: "Say where you are, the nearest landmark, how many are hurt, and if anyone is trapped or not breathing." },
];

function Quiz({ onDone }: { onDone: (score: number) => void }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<boolean | null>(null);
  const [score, setScore] = useState(0);
  if (i >= QUIZ.length)
    return (
      <div className="quiz-done enter">
        <span className="quiz-badge" aria-hidden>
          <Award />
        </span>
        <h2>
          {score} of {QUIZ.length}. Badge earned: First step.
        </h2>
        <p className="mute">You already know more than most of the crowd. Now let&rsquo;s set FREX up for you.</p>
      </div>
    );
  const item = QUIZ[i];
  const right = picked !== null && picked === item.answer;
  return (
    <div className="quiz">
      <p className="quiz-scene">A danfo crashes on Third Mainland Bridge. A man is hurt and a crowd is gathering. Would you do this?</p>
      <div className="quiz-dots" aria-hidden>
        {QUIZ.map((_, n) => (
          <i key={n} className={n < i ? "on" : n === i ? "cur" : ""} />
        ))}
      </div>
      <div className="quiz-card">
        <h2>{item.q}</h2>
        <div className="quiz-btns">
          <button
            className={`quiz-do ${picked === true ? "picked" : ""}`}
            disabled={picked !== null}
            onClick={() => {
              setPicked(true);
              haptic(item.answer ? "success" : "error");
              if (item.answer) setScore((s) => s + 1);
            }}
          >
            <Check aria-hidden /> Do it
          </button>
          <button
            className={`quiz-dont ${picked === false ? "picked" : ""}`}
            disabled={picked !== null}
            onClick={() => {
              setPicked(false);
              haptic(!item.answer ? "success" : "error");
              if (!item.answer) setScore((s) => s + 1);
            }}
          >
            <X aria-hidden /> Don&rsquo;t
          </button>
        </div>
        {picked !== null && (
          <div className={`quiz-fb ${right ? "ok" : "no"}`} aria-live="polite">
            <strong>{right ? "Right." : "Not quite."}</strong> {item.why}
          </div>
        )}
      </div>
      {picked !== null && (
        <button
          className="btn btn-light"
          onClick={() => {
            const n = i + 1;
            setPicked(null);
            setI(n);
            if (n >= QUIZ.length) onDone(score);
          }}
        >
          <span className="btn-text">{i < QUIZ.length - 1 ? "Next question" : "See my result"}</span>
          <span className="btn-ico" aria-hidden>
            <ArrowRight />
          </span>
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ page */

export default function SetupPage() {
  const router = useRouter();
  const { prefs, update, ready } = usePrefs();
  const { installed, canPrompt, install } = useInstall();
  const [screen, setScreen] = useState<Screen>("you");
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const [quizDone, setQuizDone] = useState(false);
  const [name, setName] = useState("");
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [error, setError] = useState("");
  const [native, setNative] = useState(false);
  const [perms, setPerms] = useState<{ sms: Perm; location: Perm; phone?: Perm; camera: Perm }>({ sms: "unknown", location: "unknown", phone: "unknown", camera: "unknown" });

  useEffect(() => {
    if (!ready) return;
    setName(prefs.name);
    const n = isNativeApp();
    setNative(n);
    const saved = sessionStorage.getItem(STEP_KEY);
    if (saved && SCREENS.includes(saved)) setScreen(saved as Screen);
    else if (prefs.onboarded) setScreen("you");
    if (n) void nativePermissions(false).then((p) => p && setPerms((s) => ({ ...s, ...p })));
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((p) => setPerms((s) => ({ ...s, location: s.location === "granted" ? "granted" : (p.state as Perm) })))
      .catch(() => {});
    navigator.permissions
      ?.query({ name: "camera" as PermissionName })
      .then((p) => setPerms((s) => ({ ...s, camera: p.state as Perm })))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const index = SCREENS.indexOf(screen);
  const go = useCallback((to: string, d: "fwd" | "back" = "fwd") => {
    setDir(d);
    setError("");
    setScreen(to as Screen);
    sessionStorage.setItem(STEP_KEY, to);
    window.scrollTo({ top: 0 });
  }, []);
  const next = () => go(SCREENS[Math.min(index + 1, SCREENS.length - 1)]);
  const back = () => go(SCREENS[Math.max(index - 1, 0)], "back");

  const missing = REQUIRED_CONTACTS - prefs.contacts.length;
  const firstName = (prefs.name || name).trim().split(/\s+/)[0];
  const ok = (p: Perm | undefined) => p === "granted";

  const addContact = () => {
    const phone = cPhone.trim();
    const digits = phone.replace(/\D/g, "");
    if (!cName.trim() || digits.length < 7) return setError("Enter a name and a full phone number.");
    if (prefs.contacts.some((c) => c.phone.replace(/\D/g, "").slice(-10) === digits.slice(-10))) return setError("That number is already on your list. Add a different person.");
    update({ contacts: [...prefs.contacts, { name: cName.trim(), phone }] });
    setCName("");
    setCPhone("");
    setError("");
  };

  /** In the app one Android prompt covers location, SMS and calls. */
  const askNative = async () => {
    const p = await nativePermissions(true);
    if (p) setPerms((s) => ({ ...s, ...p }));
  };
  const askLocation = async () => {
    if (native) return askNative();
    navigator.geolocation?.getCurrentPosition(
      () => setPerms((s) => ({ ...s, location: "granted" })),
      () => setPerms((s) => ({ ...s, location: "denied" })),
    );
  };
  const askCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setPerms((s) => ({ ...s, camera: "granted" }));
    } catch {
      setPerms((s) => ({ ...s, camera: "denied" }));
    }
  };

  const finish = (to = "/") => {
    sessionStorage.removeItem(STEP_KEY);
    update({ onboarded: true });
    router.replace(to);
  };

  const story = (STORY as readonly string[]).includes(screen);
  const storyIndex = (STORY as readonly string[]).indexOf(screen);
  const setupIndex = (FLOW as readonly string[]).indexOf(screen);
  const segIndex = story ? storyIndex : setupIndex;

  const nextBlocked = (screen === "you" && !name.trim()) || (screen === "contacts" && missing > 0) || (screen === "quiz" && !quizDone);

  const onNext = () => {
    if (screen === "you") {
      if (!name.trim()) return setError("Add your name. It goes at the start of your SOS text.");
      update({ name: name.trim() });
    }
    if (screen === "contacts" && missing > 0) return setError(`Add ${missing} more emergency contact${missing === 1 ? "" : "s"}. FREX needs ${REQUIRED_CONTACTS}.`);
    if (screen === "quiz" && !quizDone) return setError("Answer the 4 questions first, or tap Skip at the top.");
    if (screen === FLOW[FLOW.length - 1]) return finish();
    next();
  };

  const allowBtn = (onClick: () => void) => (
    <button className="btn btn-light btn-sm" onClick={onClick}>
      <span className="btn-text">Allow</span>
    </button>
  );

  return (
    <div className="ob">
      <header className="ob-top">
        {index > 0 ? (
          <button className="icon-btn" onClick={back} aria-label="Back">
            <ArrowLeft aria-hidden />
          </button>
        ) : (
          <img src="/logo.svg" alt="FREX" width={28} height={28} />
        )}
        <div className="ob-segs" role="progressbar" aria-valuemin={1} aria-valuemax={story ? STORY.length : FLOW.length} aria-valuenow={segIndex + 1} aria-label={story ? "How FREX works" : "Set up"}>
          {(story ? STORY : FLOW).map((s, n) => (
            <i key={s} className={n < segIndex ? "on" : n === segIndex ? "cur" : ""} />
          ))}
        </div>
        {story && (
          <button className="ob-skip" onClick={() => go("you")}>
            Skip
          </button>
        )}
      </header>

      <main className={`ob-main ${dir === "back" ? "ob-back" : ""}`} key={screen}>
        {screen === "welcome" && (
          <section className="ob-hello">
            <img className="ob-logo" src="/logo.svg" alt="" width={96} height={96} />
            <h1 className="ob-h">
              The first responder is <em>whoever is standing next to them</em>.
            </h1>
            <p className="lead">Most people at a crash say the same thing afterwards: &ldquo;I didn&rsquo;t know what to do.&rdquo; FREX makes sure you do, even with no data.</p>
          </section>
        )}

        {screen === "press" && (
          <section className="ob-story">
            <PressDemo number={prefs.emergencyNumber} demo={prefs.demoMode} />
            <h1 className="ob-h">
              <em>One press</em> starts everything
            </h1>
            <p className="lead">FREX calls {prefs.emergencyNumber}, texts your emergency contacts your location and alerts trained FREX responders nearby, all at once.</p>
          </section>
        )}

        {screen === "who" && (
          <section className="ob-story">
            <WhoDemo />
            <h1 className="ob-h">
              Then one question: <em>who needs help?</em>
            </h1>
            <p className="lead">Tap Me or Someone else. If you can&rsquo;t answer in 10 seconds, FREX treats it as you. Someone else opens the camera and microphone so FREX can see the scene.</p>
          </section>
        )}

        {screen === "steps" && (
          <section className="ob-story">
            <StepsDemo />
            <h1 className="ob-h">
              <em>Calm steps</em>, one at a time
            </h1>
            <p className="lead">Big words and a moving picture for every step, based on Red Cross, WHO and ILCOR first-aid guidance. Try the button.</p>
          </section>
        )}

        {screen === "offline" && (
          <section className="ob-story">
            <OfflineDemo />
            <h1 className="ob-h">
              Works with <em>no data</em>
            </h1>
            <p className="lead">Type what you see in English or Pidgin, or tap it. The steps are saved on your phone. Calls and texts use your SIM, not data.</p>
          </section>
        )}

        {screen === "quiz" && (
          <section className="ob-story">
            <h1 className="ob-h">
              <em>Try it</em>: the bridge crash
            </h1>
            <Quiz onDone={() => setQuizDone(true)} />
          </section>
        )}

        {screen === "you" && (
          <section className="ob-setup">
            <h1 className="ob-h">Let&rsquo;s set FREX up for you</h1>
            <label className="field">
              Your name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ada" maxLength={40} autoComplete="given-name" />
            </label>
            <p className="mute small">Your SOS text starts with it: &ldquo;SOS from {name.trim() || "Ada"} (via FREX)&rdquo;</p>
            <span className="label">Language FREX speaks in</span>
            <div className="ob-chips">
              {VOICE_LANGS.map((l) => (
                <button
                  key={l.id}
                  aria-pressed={prefs.voiceLang === l.id}
                  onClick={() => {
                    setVoiceLang(l.id as VoiceLang);
                    update({ voiceLang: l.id as VoiceLang });
                  }}
                >
                  {l.name}
                </button>
              ))}
            </div>
            <label className="toggle">
              <span>
                Read steps out loud
                <small>Your hands stay free</small>
              </span>
              <input type="checkbox" checked={prefs.voice} onChange={(e) => update({ voice: e.target.checked })} />
            </label>
            <label className="toggle">
              <span>
                Larger text
                <small>Easier to read in a hurry</small>
              </span>
              <input type="checkbox" checked={prefs.largeText} onChange={(e) => update({ largeText: e.target.checked })} />
            </label>
          </section>
        )}

        {screen === "contacts" && (
          <section className="ob-setup">
            <h1 className="ob-h">{firstName ? `${firstName}, who should know?` : "Who should know?"}</h1>
            <p className="lead">
              Add {REQUIRED_CONTACTS} people. When you press SOS, FREX {native ? "texts them your location from your SIM, no tap needed" : "texts them your location"}.
            </p>
            <div className="ob-meter">
              {Array.from({ length: REQUIRED_CONTACTS }, (_, n) => (
                <i key={n} className={n < prefs.contacts.length ? "on" : ""} />
              ))}
              <span>
                {prefs.contacts.length} of {REQUIRED_CONTACTS}
              </span>
            </div>
            {prefs.contacts.length > 0 && (
              <ul className="contacts">
                {prefs.contacts.map((c, i) => (
                  <li key={`${c.phone}-${i}`}>
                    <span className="grow">
                      <strong>{c.name}</strong> <span className="mute">{c.phone}</span>
                    </span>
                    <button className="icon-btn" aria-label={`Remove ${c.name}`} onClick={() => update({ contacts: prefs.contacts.filter((_, j) => j !== i) })}>
                      <Trash2 aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {missing > 0 && (
              <div className="panel ob-add">
                <label className="field">
                  Name
                  <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder={["e.g. Mum", "e.g. Tobi", "e.g. Aunty Ngozi", "e.g. Dad", "e.g. Emeka"][prefs.contacts.length] ?? "Name"} maxLength={40} />
                </label>
                <label className="field">
                  Phone number
                  <input type="tel" inputMode="tel" value={cPhone} onChange={(e) => setCPhone(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addContact()} placeholder="0803 123 4567" maxLength={24} />
                </label>
                <button className="btn btn-dark btn-sm" onClick={addContact}>
                  <span className="btn-text">Add contact {prefs.contacts.length + 1}</span>
                  <span className="btn-ico" aria-hidden>
                    <Plus />
                  </span>
                </button>
              </div>
            )}
          </section>
        )}

        {screen === "mode" && (
          <section className="ob-setup">
            <h1 className="ob-h">When you press SOS</h1>
            <span className="label">Number FREX calls</span>
            <div className="ob-nums">
              {(["112", "767"] as const).map((n) => (
                <button key={n} className="ob-num" aria-pressed={prefs.emergencyNumber === n} onClick={() => update({ emergencyNumber: n })}>
                  <b>{n}</b>
                  <small>{n === "112" ? "National, any network" : "Lagos State"}</small>
                </button>
              ))}
            </div>
            <label className="toggle ob-demo">
              <span>
                <span className="ob-demo-title">
                  <FlaskConical aria-hidden /> Demo mode
                </span>
                <small>
                  {prefs.demoMode
                    ? `On: SOS runs everything except ringing ${prefs.emergencyNumber}, and texts say [FREX DEMO]. Best for trying FREX out.`
                    : `Off: pressing SOS really calls ${prefs.emergencyNumber}.`}
                </small>
              </span>
              <input
                type="checkbox"
                checked={prefs.demoMode}
                onChange={(e) => {
                  if (!e.target.checked && !window.confirm(`Turn off demo mode? Pressing SOS will really call ${prefs.emergencyNumber}.`)) return;
                  update({ demoMode: e.target.checked });
                }}
              />
            </label>
            <div className="panel">
              <h2 className="section-title">What to say when they answer</h2>
              <p className="mute">Where you are, which direction, the nearest landmark, how many people are hurt, and whether anyone is trapped or not breathing. Put the phone on speaker so your hands stay free.</p>
            </div>
            <p className="dim small">For 112, Android only lets apps open the dialer with the number typed in: one tap rings it. FREX supports you; it does not replace emergency services.</p>
          </section>
        )}

        {screen === "perms" && (
          <section className="ob-setup">
            <h1 className="ob-h">Let FREX help fast</h1>
            <p className="lead">Allow these now, so nothing pops up in the middle of an emergency. Only used after you press SOS.</p>
            <ul className="perm-list">
              <li className={ok(perms.location) ? "on" : ""}>
                <MapPin aria-hidden />
                <span className="grow">
                  <strong>Location</strong>
                  <small>For your SOS text and nearby responders. GPS works without data.</small>
                </span>
                {ok(perms.location) ? <CheckCircle2 aria-label="Allowed" /> : allowBtn(() => void askLocation())}
              </li>
              <li className={ok(perms.camera) ? "on" : ""}>
                <Camera aria-hidden />
                <span className="grow">
                  <strong>Camera and microphone</strong>
                  <small>To film the scene when someone else is hurt. Nothing records in the background.</small>
                </span>
                {ok(perms.camera) ? <CheckCircle2 aria-label="Allowed" /> : allowBtn(() => void askCamera())}
              </li>
              {native && (
                <li className={ok(perms.sms) ? "on" : ""}>
                  <MessageSquareText aria-hidden />
                  <span className="grow">
                    <strong>Send SMS</strong>
                    <small>So FREX can text your contacts the moment you press SOS. Normal SMS charges apply.</small>
                  </span>
                  {ok(perms.sms) ? <CheckCircle2 aria-label="Allowed" /> : allowBtn(() => void askNative())}
                </li>
              )}
              {native && (
                <li className={ok(perms.phone) ? "on" : ""}>
                  <Phone aria-hidden />
                  <span className="grow">
                    <strong>Phone calls</strong>
                    <small>So SOS can start the emergency call straight away.</small>
                  </span>
                  {ok(perms.phone) ? <CheckCircle2 aria-label="Allowed" /> : allowBtn(() => void askNative())}
                </li>
              )}
            </ul>
            {(perms.sms === "denied" || perms.location === "denied" || perms.camera === "denied") && (
              <p className="mute small">Blocked? Open your phone&rsquo;s Settings, then Apps, FREX, Permissions.</p>
            )}
          </section>
        )}

        {screen === "install" && (
          <section className="ob-setup">
            <h1 className="ob-h">Put FREX one tap away</h1>
            {native || installed ? (
              <p className="note note-green">
                <CheckCircle2 aria-hidden />
                {native ? "You're in the FREX app. It opens straight to SOS and works offline." : "FREX is on your home screen."}
              </p>
            ) : (
              <>
                <p className="lead">In an emergency every second counts.</p>
                <a className="btn btn-red" href="/get">
                  <span className="btn-text">
                    Get FREX on my phone
                    <small>Easy steps with pictures, for Android and iPhone</small>
                  </span>
                  <span className="btn-ico" aria-hidden>
                    <Smartphone />
                  </span>
                </a>
                {canPrompt ? (
                  <button className="btn btn-dark" onClick={() => void install()}>
                    <span className="btn-text">Add this web app to the home screen</span>
                    <span className="btn-ico" aria-hidden>
                      <Download />
                    </span>
                  </button>
                ) : null}
              </>
            )}
          </section>
        )}

        {screen === "done" && (
          <section className="ob-hello">
            <span className="quiz-badge" aria-hidden>
              <Check />
            </span>
            <h1 className="ob-h">{firstName ? `You're ready, ${firstName}` : "You're ready"}</h1>
            <ul className="ob-sum">
              <li>
                <MessageSquareText aria-hidden /> {prefs.contacts.length} emergency contacts: {prefs.contacts.map((c) => c.name).join(", ")}
              </li>
              <li>
                <Phone aria-hidden /> SOS calls {prefs.emergencyNumber}
                {prefs.demoMode ? " (demo mode on: no real call)" : ""}
              </li>
              <li>
                <Radio aria-hidden /> Nearby FREX responders are alerted when you press SOS
              </li>
              <li>
                <CheckCircle2 aria-hidden /> Voice: {VOICE_LANGS.find((l) => l.id === prefs.voiceLang)?.name ?? "English"}
                {prefs.voice ? ", read aloud" : ", muted"}
              </li>
            </ul>
            <p className="dim small">Change any of this in Settings. FREX supports you; it does not replace 112 or 767.</p>
          </section>
        )}

        {error && (
          <p className="note note-red" role="alert">
            <TriangleAlert aria-hidden />
            {error}
          </p>
        )}
      </main>

      <footer className="ob-foot">
        {screen === "done" ? (
          <>
            <button className="btn btn-red" onClick={() => finish()}>
              <span className="btn-text">Go to FREX</span>
              <span className="btn-ico" aria-hidden>
                <ArrowRight />
              </span>
            </button>
            <button className="btn btn-ghost" onClick={() => finish("/academy")}>
              <span className="btn-text">
                Start my first lesson
                <small>FREX Academy: first aid in a few minutes a day</small>
              </span>
              <span className="btn-ico" aria-hidden>
                <GraduationCap />
              </span>
            </button>
          </>
        ) : (
          <button className={`btn ${screen === "welcome" ? "btn-red" : "btn-light"}`} onClick={onNext} aria-disabled={nextBlocked}>
            <span className="btn-text">
              {screen === "welcome"
                ? "Show me how it works"
                : screen === "quiz" && !quizDone
                  ? "Answer the 4 questions"
                  : screen === "contacts" && missing > 0
                    ? `Add ${missing} more to continue`
                    : screen === "install" && !native && !installed
                      ? "Later, continue"
                      : screen === FLOW[FLOW.length - 1]
                        ? "Go to FREX"
                        : "Next"}
            </span>
            <span className="btn-ico" aria-hidden>
              <ArrowRight />
            </span>
          </button>
        )}
      </footer>
    </div>
  );
}
