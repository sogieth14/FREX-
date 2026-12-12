"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, CircleQuestionMark, Clock, Flame, GripVertical, Heart, Layers, MousePointerClick, PackageOpen, Pause, Play, ShieldPlus, Ban, Target, Timer, X, Zap, Award } from "lucide-react";
import { D, FRAMES, SEGMENT_S, TARGETS, firstSentence, frameCaption, mcqRefs, pick, resolve, shuffle, type Lang, type Ref, type Unit } from "@/lib/academy/course";
import { finishLesson, loseHeart, type AcademyState, type Ex, type LessonN, type Result } from "@/lib/academy/state";
import { UI } from "@/lib/academy/ui";
import { haptic } from "@/lib/client/haptics";
import { AcIcon } from "./Icon";

let actx: AudioContext | null = null;
function beep(ok: boolean) {
  try {
    const W = window as unknown as { AudioContext: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    actx = actx ?? new (W.AudioContext || W.webkitAudioContext!)();
    const notes = ok ? [660, 880] : [220, 180];
    notes.forEach((f, i) => {
      const o = actx!.createOscillator();
      const g = actx!.createGain();
      const t0 = actx!.currentTime + i * 0.11;
      o.type = ok ? "triangle" : "sawtooth";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(ok ? 0.18 : 0.06, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      o.connect(g).connect(actx!.destination);
      o.start(t0);
      o.stop(t0 + 0.2);
    });
  } catch {}
}

export function GuideBox({ refs, lang }: { refs: Ref[]; lang: Lang }) {
  const t = UI[lang];
  return (
    <div className="ac-guide">
      {resolve(refs, lang).map((g, gi) => (
        <div key={gi}>
          <h4>
            <ShieldPlus aria-hidden size={18} /> {g.title}
          </h4>
          {g.steps.length > 0 && (
            <ol>
              {g.steps.map((s, i) => (
                <li key={i}>
                  <span className="ac-num">{i + 1}</span>
                  <div>
                    {s.text}
                    {s.imp && (
                      <span className="ac-nokit">
                        <b>{t.noKit}</b>
                        {s.imp}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
          {g.donts.length > 0 && (
            <div className="ac-donts">
              <b>{t.donts}</b>
              {g.donts.map((d) => (
                <div key={d} className="ac-dont">
                  <Ban aria-hidden size={16} />
                  <span>{d}</span>
                </div>
              ))}
            </div>
          )}
          {g.call.length > 0 && (
            <div className="ac-donts">
              <b>{t.callNow}</b>
              <ul>
                {g.call.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------- body drawing for "tap the spot" ---------- */
const VIEWBOX = { front: "0 0 200 350", back: "0 0 200 350", arm: "0 80 220 140" } as const;
function Body({ view }: { view: "front" | "back" | "arm" }) {
  if (view === "arm")
    return (
      <g>
        <rect x="10" y="140" width="180" height="44" rx="22" className="ac-dum" />
        <circle cx="188" cy="162" r="22" className="ac-dum" />
        <path d="M30 120 Q10 130 10 162 L-10 162 L-10 120Z" className="ac-dum" />
        <ellipse cx="96" cy="160" rx="16" ry="7" fill="#e5484d" />
        <circle cx="92" cy="176" r="3" fill="#e5484d" className="ac-drip" />
      </g>
    );
  return (
    <g>
      <circle cx="100" cy="42" r="26" className="ac-dum" />
      <rect x="90" y="64" width="20" height="14" className="ac-dum" strokeWidth="0" />
      <path d="M62 82 Q100 70 138 82 L134 196 Q100 206 66 196Z" className="ac-dum" />
      <rect x="34" y="84" width="22" height="118" rx="11" className="ac-dum" transform="rotate(8 45 84)" />
      <rect x="144" y="84" width="22" height="118" rx="11" className="ac-dum" transform="rotate(-8 155 84)" />
      <rect x="70" y="194" width="26" height="150" rx="13" className="ac-dum" />
      <rect x="104" y="194" width="26" height="150" rx="13" className="ac-dum" />
      {view === "front" ? (
        <>
          <path d="M84 100 q16 8 32 0" className="ac-dumline" />
          <circle cx="100" cy="166" r="2.5" fill="#6f7c85" />
        </>
      ) : (
        <>
          <path d="M100 82 V190" className="ac-dumline" strokeDasharray="3 4" />
          <path d="M74 96 q8 18 16 14 M126 96 q-8 18 -16 14" className="ac-dumline" />
          <path d="M78 30 q22 -16 44 0" className="ac-dumline" />
        </>
      )}
    </g>
  );
}

/* ---------- watch: demo video with step captions ---------- */
function Watch({ anim, lang }: { anim: keyof typeof FRAMES; lang: Lang }) {
  const t = UI[lang];
  const frames = FRAMES[anim];
  const ref = useRef<HTMLVideoElement>(null);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!failed) return;
    if (!playing) return;
    const id = setInterval(() => setI((x) => (x + 1) % frames.length), 7000);
    return () => clearInterval(id);
  }, [failed, playing, frames.length]);
  const go = (n: number) => {
    const k = (n + frames.length) % frames.length;
    setI(k);
    const v = ref.current;
    if (v) {
      try {
        v.currentTime = k * SEGMENT_S + 0.05;
      } catch {}
    }
  };
  const toggle = () => {
    const v = ref.current;
    if (v) (playing ? v.pause() : v.play().catch(() => {}));
    setPlaying(!playing);
  };
  const cap = frameCaption(frames[i], lang);
  return (
    <div className="ac-watch">
      <h2 className="ac-prompt">{cap.title}</h2>
      {!failed && (
        <div className="ac-stage">
          <video
            ref={ref}
            key={`${anim}-${lang}`}
            src={`/academy/videos/${anim}-${lang}.mp4`}
            muted
            playsInline
            autoPlay
            loop
            preload="auto"
            onError={() => setFailed(true)}
            onTimeUpdate={(e) => setI(Math.min(frames.length - 1, Math.floor(e.currentTarget.currentTime / SEGMENT_S)))}
          />
        </div>
      )}
      <div className="ac-wbar">
        <button className="ac-wbtn" onClick={() => go(i - 1)} aria-label="Previous step">
          <ChevronLeft aria-hidden />
        </button>
        <span className="ac-wstep">{t.stepOf(i + 1, frames.length)}</span>
        <div className="ac-wdots">
          {frames.map((_, k) => (
            <button key={k} className="ac-wdot" aria-current={k === i} aria-label={t.stepOf(k + 1, frames.length)} onClick={() => go(k)} />
          ))}
        </div>
        <button className="ac-wbtn" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
        </button>
        <button className="ac-wbtn" onClick={() => go(i + 1)} aria-label="Next step">
          <ChevronRight aria-hidden />
        </button>
        {!failed && (
          <button
            className="ac-wbtn ac-slow"
            aria-pressed={slow}
            onClick={() => {
              if (ref.current) ref.current.playbackRate = slow ? 1 : 0.5;
              setSlow(!slow);
            }}
          >
            0.5×
          </button>
        )}
      </div>
      <div className="ac-wcap" aria-live="polite">
        {cap.text}
        {cap.imp && (
          <span className="ac-nokit">
            <b>{t.noKit}</b>
            {cap.imp}
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------- the lesson ---------- */
interface Props {
  unit: Unit;
  n: LessonN;
  lang: Lang;
  state: AcademyState;
  exercises: Ex[];
  commit: (fn: (s: AcademyState) => void) => void;
  onExit: (outOfHearts: boolean) => void;
}

const fmtTime = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

export function Lesson({ unit, n, lang, state, exercises, commit, onExit }: Props) {
  const t = UI[lang];
  const [queue, setQueue] = useState<Ex[]>(exercises);
  const [i, setI] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [placed, setPlaced] = useState<string[]>([]);
  const [mark, setMark] = useState<{ x: number; y: number } | null>(null);
  const [checked, setChecked] = useState(false);
  const [ok, setOk] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const [left, setLeft] = useState(0);
  const [why, setWhy] = useState(false);
  const [shake, setShake] = useState(0);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [finish, setFinish] = useState<{ r: Result; secs: number; step: number } | null>(null);
  const tally = useRef({ earned: 0, graded: 0, wrongs: 0, retried: new Set<string>(), start: Date.now() });
  const footRef = useRef<HTMLButtonElement>(null);
  const e = queue[i];

  // Shuffled option order and order-bank, fixed per exercise.
  const optOrder = useMemo(() => {
    if (!e) return [];
    if (e.t === "mcq") return shuffle(D.Q[e.q][lang].o.map((_, k) => k));
    if (e.t === "item") return shuffle(e.o.map((_, k) => k));
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, queue]);
  const bank = useMemo(() => (e && e.t === "order" ? shuffle(e.s) : []), [i, queue]); // eslint-disable-line react-hooks/exhaustive-deps

  const doCheck = (forcedSel?: number) => {
    if (!e || checked) return;
    const s = forcedSel ?? sel;
    let right = false;
    if (e.t === "mcq") right = s === D.Q[e.q].c;
    else if (e.t === "item") right = !!(s != null && e.o[s] && e.o[s][3]);
    else if (e.t === "order") right = placed.length === e.s.length && placed.every((x, k) => x === e.s[k]);
    else if (e.t === "tap") right = s === 1;
    const T = tally.current;
    const key = e.t === "mcq" ? e.q : e.t === "order" ? e.p + e.s.join() : e.t === "watch" ? e.anim : e.en;
    T.graded++;
    if (right) {
      let gain = T.retried.has(key) ? 5 : 10;
      if (e.timed && left >= e.timed - 8) gain += 2;
      T.earned += gain;
    } else {
      T.wrongs++;
      commit((st) => loseHeart(st));
      const heartsLeft = state.hearts - 1;
      if (!T.retried.has(key) && heartsLeft > 0) {
        T.retried.add(key);
        setQueue((q) => [...q, { ...e }]);
      }
      setShake((x) => x + 1);
    }
    if (state.sound) beep(right);
    haptic(right ? "success" : "error");
    setOk(right);
    setChecked(true);
    setWhy(false);
  };

  // Timed drill countdown.
  useEffect(() => {
    if (!e || !e.timed || checked) return;
    setLeft(e.timed);
    setTimeUp(false);
    const id = setInterval(() => {
      setLeft((l) => {
        if (l <= 1) {
          clearInterval(id);
          setTimeUp(true);
          return 0;
        }
        return l - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, checked]);
  useEffect(() => {
    if (timeUp && !checked) doCheck(-1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp]);
  useEffect(() => {
    if (checked) footRef.current?.focus();
  }, [checked]);

  const next = () => {
    if (checked && !ok && state.hearts <= 0) {
      onExit(true);
      return;
    }
    if (i + 1 >= queue.length) {
      const T = tally.current;
      let r: Result | null = null;
      commit((st) => {
        r = finishLesson(st, unit, n, T.earned, T.graded, T.wrongs, lang);
      });
      setFinish({ r: r!, secs: Math.round((Date.now() - T.start) / 1000), step: 0 });
      haptic("arrived");
      return;
    }
    setI(i + 1);
    setSel(null);
    setPlaced([]);
    setMark(null);
    setChecked(false);
    setTimeUp(false);
  };

  /* ---------- finish screens ---------- */
  if (finish) {
    const { r, secs, step } = finish;
    const screens: React.ReactNode[] = [
      <div className="ac-finish" key="sum">
        <div className="ac-finish-mark">
          <Award aria-hidden size={56} strokeWidth={1.6} />
        </div>
        <h1 className="display">{t.done}</h1>
        <div className="ac-fstats">
          <div className="ac-fs amber">
            <span>{t.totalXp}</span>
            <b>
              <Zap aria-hidden /> {r.xp}
            </b>
          </div>
          <div className="ac-fs green">
            <span>{t.accuracy}</span>
            <b>
              <Target aria-hidden /> {r.accuracy}%
            </b>
          </div>
          <div className="ac-fs blue">
            <span>{t.time}</span>
            <b>
              <Clock aria-hidden /> {fmtTime(secs)}
            </b>
          </div>
        </div>
      </div>,
    ];
    if (r.streakUp)
      screens.push(
        <div className="ac-finish" key="streak">
          <div className="ac-finish-mark streak">
            <Flame aria-hidden size={64} strokeWidth={1.6} />
          </div>
          <h1 className="display">{t.streakDay(state.streak)}</h1>
          <p className="lead">{t.streakMsg}</p>
        </div>,
      );
    r.newBadges.forEach((b) =>
      screens.push(
        <div className="ac-finish" key={b.id}>
          <span className="ac-pill">
            <Award aria-hidden size={16} /> {t.newBadge}
          </span>
          <div className="ac-medal big" style={{ ["--uc" as string]: b.id.startsWith("u:") ? unit.color : "var(--accent)" }}>
            <AcIcon name={b.icon} size={56} strokeWidth={1.7} />
          </div>
          <h1 className="display">{b.name}</h1>
        </div>,
      ),
    );
    return (
      <div className="ac-lesson" role="dialog" aria-modal="true">
        <div className="ac-lbody">{screens[step]}</div>
        <div className="ac-lfoot">
          <div className="ac-foot-in">
            <span />
            <button
              className="btn btn-red"
              autoFocus
              onClick={() => (step + 1 < screens.length ? setFinish({ ...finish, step: step + 1 }) : onExit(false))}
            >
              <span className="btn-text">{t.cont}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!e) return null;

  /* ---------- question body ---------- */
  let tag: React.ReactNode;
  let body: React.ReactNode;
  if (e.timed)
    tag = (
      <span className="ac-qtag blue">
        <Timer aria-hidden size={15} /> {t.drill}
      </span>
    );
  if (e.t === "watch") {
    tag = (
      <span className="ac-qtag">
        <Play aria-hidden size={15} /> {t.watch}
      </span>
    );
    body = <Watch anim={e.anim} lang={lang} />;
  } else if (e.t === "mcq") {
    const q = D.Q[e.q];
    const x = q[lang];
    tag ??= (
      <span className="ac-qtag">
        <CircleQuestionMark aria-hidden size={15} /> {t.mcq}
      </span>
    );
    body = (
      <>
        {e.timed && (
          <div className={`ac-timer ${left <= 5 ? "low" : ""}`}>
            <Timer aria-hidden size={18} />
            <span className="ac-tb">
              <i style={{ width: `${(left / e.timed) * 100}%` }} />
            </span>
            <span>
              {left}
              {t.secs}
            </span>
          </div>
        )}
        <div className="ac-scene">{x.s}</div>
        <h2 className="ac-prompt">{x.p}</h2>
        <div className="ac-opts" role="radiogroup">
          {optOrder.map((oi, j) => {
            const cls = checked ? (oi === q.c ? "right" : oi === sel ? "wrong" : "") : "";
            return (
              <button key={oi} className={`ac-opt ${cls}`} role="radio" aria-checked={sel === oi} disabled={checked} onClick={() => { setSel(oi); haptic("tap"); }}>
                <span className="ac-n">{j + 1}</span>
                <span>{x.o[oi]}</span>
              </button>
            );
          })}
        </div>
      </>
    );
  } else if (e.t === "item") {
    tag = (
      <span className="ac-qtag amber">
        <PackageOpen aria-hidden size={15} /> {t.item}
      </span>
    );
    body = (
      <>
        <h2 className="ac-prompt">{e[lang]}</h2>
        <div className="ac-items" role="radiogroup">
          {optOrder.map((oi) => {
            const o = e.o[oi];
            const cls = checked ? (o[3] ? "right" : oi === sel ? "wrong" : "") : "";
            return (
              <button key={oi} className={`ac-opt ac-item ${cls}`} role="radio" aria-checked={sel === oi} disabled={checked} onClick={() => { setSel(oi); haptic("tap"); }}>
                <span className="ac-ico">
                  <AcIcon name={o[0]} size={26} />
                </span>
                <span>{lang === "pcm" ? o[2] : o[1]}</span>
              </button>
            );
          })}
        </div>
      </>
    );
  } else if (e.t === "order") {
    const p = D.P[e.p];
    tag = (
      <span className="ac-qtag purple">
        <Layers aria-hidden size={15} /> {t.order}
      </span>
    );
    body = (
      <>
        <h2 className="ac-prompt">{pick(p.t, lang)}</h2>
        <p className="dim small">{t.orderHint}</p>
        <div className="ac-order">
          {e.s.map((_, k) => {
            const sid = placed[k];
            if (!sid)
              return (
                <div key={k} className="ac-slot">
                  <span className="ac-num">{k + 1}</span>
                </div>
              );
            const cls = checked ? (sid === e.s[k] ? "right" : "wrong") : "";
            return (
              <button key={k} className={`ac-slot filled ${cls}`} disabled={checked} onClick={() => setPlaced(placed.filter((x) => x !== sid))}>
                <span className="ac-num">{k + 1}</span>
                <span>{firstSentence(pick(p.s[sid].x, lang))}</span>
              </button>
            );
          })}
        </div>
        <div className="ac-bank">
          {bank.map((sid) => (
            <button
              key={sid}
              className={`ac-opt ${placed.includes(sid) ? "used" : ""}`}
              disabled={checked || placed.includes(sid)}
              onClick={() => { setPlaced([...placed, sid]); haptic("tap"); }}
            >
              <GripVertical aria-hidden size={18} />
              <span>{firstSentence(pick(p.s[sid].x, lang))}</span>
            </button>
          ))}
        </div>
      </>
    );
  } else if (e.t === "tap") {
    const tg = TARGETS[e.target];
    tag = (
      <span className="ac-qtag blue">
        <MousePointerClick aria-hidden size={15} /> {t.tap}
      </span>
    );
    body = (
      <>
        <h2 className="ac-prompt">{e[lang]}</h2>
        <div className="ac-bodybox">
          <span className="ac-hint">
            {t.tapHint}
            {e.view === "back" ? ` · ${t.backView}` : ""}
          </span>
          <svg
            viewBox={VIEWBOX[e.view]}
            role="img"
            aria-label={t.tapHint}
            onClick={(ev) => {
              if (checked) return;
              const svg = ev.currentTarget;
              const m = svg.getScreenCTM();
              if (!m) return;
              const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
              const hit = Math.hypot(pt.x - tg.x, pt.y - tg.y) <= tg.r * 1.35;
              setMark({ x: pt.x, y: pt.y });
              haptic("tap");
              setSel(hit ? 1 : 0);
            }}
          >
            <Body view={e.view} />
            {mark && <circle cx={mark.x} cy={mark.y} r="7" className="ac-tapmark" />}
            {checked && <circle cx={tg.x} cy={tg.y} r={tg.r} className="ac-target" />}
          </svg>
        </div>
      </>
    );
  }

  /* ---------- footer ---------- */
  let foot: React.ReactNode;
  if (e.t === "watch")
    foot = (
      <div className="ac-foot-in">
        <span />
        <button className="btn btn-red" onClick={next}>
          <span className="btn-text">{t.gotit}</span>
        </button>
      </div>
    );
  else if (!checked) {
    const ready = e.t === "order" ? placed.length === e.s.length : sel !== null;
    foot = (
      <div className="ac-foot-in">
        <button className="btn btn-ghost btn-sm" style={e.timed ? { visibility: "hidden" } : undefined} onClick={() => doCheck(-1)}>
          <span className="btn-text">{t.skip}</span>
        </button>
        <button className="btn btn-red" disabled={!ready} onClick={() => doCheck()}>
          <span className="btn-text">{t.check}</span>
        </button>
      </div>
    );
  } else {
    let msg: React.ReactNode = null;
    let refs: Ref[] = [];
    if (e.t === "mcq") {
      const x = D.Q[e.q][lang];
      msg = (
        <>
          {!ok && (
            <>
              <b>{t.answer}</b> {x.o[D.Q[e.q].c]}
              <br />
            </>
          )}
          {x.e}
        </>
      );
      refs = mcqRefs(e.q);
    } else if (e.t === "item") {
      const c = e.o.find((o) => o[3])!;
      refs = e.g;
      if (!ok)
        msg = (
          <>
            <b>{t.answer}</b> {lang === "pcm" ? c[2] : c[1]}
          </>
        );
    } else if (e.t === "order") {
      const p = D.P[e.p];
      refs = [{ p: e.p, s: e.s }];
      if (!ok) msg = e.s.map((s, k) => <div key={s}>{`${k + 1}. ${firstSentence(pick(p.s[s].x, lang))}`}</div>);
    } else if (e.t === "tap") refs = e.g;
    if (e.t !== "mcq" && !msg) msg = resolve(refs, lang)[0]?.steps[0]?.text ?? "";
    const head = timeUp ? t.timeup : ok ? t.correct[tally.current.graded % t.correct.length] : t.wrong;
    foot = (
      <>
        <div className="ac-foot-in">
          <div className="ac-fb">
            <span className="ac-fi">{ok ? <Check aria-hidden /> : <X aria-hidden />}</span>
            <div>
              <h3>{head}</h3>
              <div className="ac-fbmsg">{msg}</div>
              <button className="ac-why" onClick={() => setWhy(!why)}>
                {why ? t.hideWhy : t.whySee}
              </button>
            </div>
          </div>
          <button ref={footRef} className={`btn ${ok ? "ac-btn-ok" : "ac-btn-bad"}`} onClick={next}>
            <span className="btn-text">{t.cont}</span>
          </button>
        </div>
        {why && <GuideBox refs={refs} lang={lang} />}
      </>
    );
  }

  return (
    <div className="ac-lesson" role="dialog" aria-modal="true" aria-label={unit.lesson[lang].title}>
      <div className="ac-lhead">
        <button className="ac-x" onClick={() => setConfirmQuit(true)} aria-label={t.quit}>
          <X aria-hidden />
        </button>
        <div className="ac-prog" aria-hidden>
          <i style={{ width: `${(i / queue.length) * 100}%`, background: unit.color }} />
        </div>
        <span className="ac-stat heart">
          <Heart aria-hidden size={18} fill="currentColor" />
          {state.hearts}
        </span>
      </div>
      <div className="ac-lbody">
        <div className={`ac-linner ${shake % 2 ? "shake" : shake ? "shake2" : ""}`} key={i}>
          {tag}
          {body}
        </div>
      </div>
      <div className={`ac-lfoot ${checked ? (ok ? "right" : "wrong") : ""}`}>{foot}</div>
      {confirmQuit && (
        <div className="ac-modal" onClick={() => setConfirmQuit(false)}>
          <div className="ac-mbox" role="alertdialog" aria-modal="true" onClick={(ev) => ev.stopPropagation()}>
            <h2>{t.quit}</h2>
            <p className="dim">{t.quitMsg}</p>
            <button className="btn btn-red" autoFocus onClick={() => setConfirmQuit(false)}>
              <span className="btn-text">{t.keep}</span>
            </button>
            <button className="btn btn-ghost" onClick={() => onExit(false)}>
              <span className="btn-text">{t.leave}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
