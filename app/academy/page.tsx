"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Award, CloudDownload, CircleCheck, Bell, BellRing, BookOpen, Check, Flame, Heart, HeartPulse, Lock, RotateCcw, Timer, Trophy, User, X, Zap, House, Shirt } from "lucide-react";
import { Page } from "@/components/Nav";
import { AcIcon } from "@/components/academy/Icon";
import { GuideBox, Lesson } from "@/components/academy/Lesson";
import { D, FRAMES, MILESTONES, UNITS, type Lang, type Unit } from "@/lib/academy/course";
import {
  HEART_MS, MAX_HEARTS, buildLesson, currentKey, dayStr, daysBetween, dueUnits, fresh, isDone, isOpen, lessonKeys, lessonXp, load,
  practisedToday, save, tick, unitDone, type AcademyState, type Ex, type LessonN,
} from "@/lib/academy/state";
import { UI } from "@/lib/academy/ui";
import { readPrefs } from "@/lib/client/prefs";

type Tab = "learn" | "badges" | "league" | "profile";
const LEAGUE: [string, number][] = [["Amaka O.", 312], ["Tunde B.", 268], ["Halima S.", 241], ["Chidi E.", 198], ["Funmi A.", 154], ["Ibrahim K.", 120], ["Ngozi U.", 86], ["Segun D.", 44]];
const LESSON_ICON = [BookOpen, Shirt, Timer];
const fmtDate = (ds: string, lang: Lang) => {
  const [y, m, d] = ds.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(lang === "pcm" ? "en-NG" : "en-GB", { day: "numeric", month: "short" });
};

function notifState() {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  try {
    return Notification.permission;
  } catch {
    return "unsupported";
  }
}

/** Saves every demo video for the chosen language, so lessons work with no signal. */
function OfflineSave({ lang }: { lang: Lang }) {
  const [st, setSt] = useState<"idle" | "busy" | "done" | "none">("idle");
  const urls = Object.keys(FRAMES).map((a) => `/academy/videos/${a}-${lang}.mp4`);
  useEffect(() => {
    let live = true;
    if (!("caches" in window) || !navigator.serviceWorker?.controller) {
      setSt("none");
      return;
    }
    Promise.all(urls.map((u) => caches.match(u))).then((hits) => live && setSt(hits.every(Boolean) ? "done" : "idle"));
    const onMsg = (e: MessageEvent) => e.data?.type === "cache-urls-done" && setSt("done");
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => {
      live = false;
      navigator.serviceWorker.removeEventListener("message", onMsg);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);
  if (st === "none") return null;
  const en = lang === "en";
  return (
    <div className="ac-offline">
      {st === "done" ? <CircleCheck aria-hidden size={22} /> : <CloudDownload aria-hidden size={22} />}
      <span>
        <b>{st === "done" ? (en ? "Lessons saved on this phone" : "Lessons don save for this phone") : en ? "Use lessons with no signal" : "Use lessons without network"}</b>
        <small>{st === "done" ? (en ? "Videos play offline too." : "Video go play even without network.") : en ? "Saves the 8 lesson videos, about 7 MB." : "E go save the 8 lesson video, about 7 MB."}</small>
      </span>
      {st !== "done" && (
        <button
          className="btn btn-ghost btn-sm"
          disabled={st === "busy"}
          onClick={() => {
            setSt("busy");
            navigator.serviceWorker.controller?.postMessage({ type: "cache-urls", cache: "videos", urls });
          }}
        >
          <span className="btn-text">{st === "busy" ? (en ? "Saving…" : "E dey save…") : en ? "Save" : "Save am"}</span>
        </button>
      )}
    </div>
  );
}

export default function AcademyPage() {
  const [s, setS] = useState<AcademyState | null>(null);
  const ref = useRef<AcademyState | null>(null);
  const [tab, setTab] = useState<Tab>("learn");
  const [pop, setPop] = useState<string | null>(null);
  const [lesson, setLesson] = useState<{ u: Unit; n: LessonN; ex: Ex[] } | null>(null);
  const [modal, setModal] = useState<"hearts" | "reset" | { guide: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [, force] = useState(0);

  const commit = useCallback((fn: (st: AcademyState) => void) => {
    const next = JSON.parse(JSON.stringify(ref.current ?? fresh())) as AcademyState;
    fn(next);
    save(next);
    ref.current = next;
    setS(next);
  }, []);

  // Load, roll the day, and handle ?unit= links from SOS and onboarding.
  useEffect(() => {
    const st = load();
    if (!st.lang) st.lang = readPrefs().voiceLang === "pcm" ? "pcm" : "en";
    const lost = tick(st);
    save(st);
    ref.current = st;
    setS(st);
    if (lost) setToast(UI[st.lang].streakLost);
    const unit = new URLSearchParams(window.location.search).get("unit");
    const u = unit && UNITS.find((x) => x.id === unit);
    if (u) {
      const k = [1, 2, 3].map((n) => `${u.id}:${n}`).find((k) => !isDone(st, k)) ?? `${u.id}:1`;
      setPop(k);
      setTimeout(() => document.getElementById(`u-${u.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 200);
    } else {
      const c = currentKey(st);
      if (c && c !== lessonKeys[0]) setTimeout(() => document.querySelector(`[data-node="${c}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 200);
    }
  }, []);

  // Hearts refill and the daily reminder, checked once a minute while the page is open.
  useEffect(() => {
    const id = setInterval(() => {
      if (!ref.current) return;
      commit((st) => {
        tick(st);
        const now = new Date();
        const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        const today = dayStr(st);
        if (st.rem.on && hm >= st.rem.time && st.rem.last !== today && !practisedToday(st)) {
          st.rem.last = today;
          const msg = UI[st.lang ?? "en"].remMsg(st.streak);
          setToast(msg);
          if (notifState() === "granted") new Notification("FREX Academy", { body: msg, icon: "/icon-192.png" });
        }
      });
    }, 60000);
    return () => clearInterval(id);
  }, [commit]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 5200);
    return () => clearTimeout(id);
  }, [toast]);

  if (!s) return <Page title="Academy">{null}</Page>;
  const lang: Lang = s.lang ?? "en";
  const t = UI[lang];

  const start = (k: string) => {
    if (s.hearts <= 0) {
      setModal("hearts");
      return;
    }
    const [uid, ns] = k.split(":");
    const u = UNITS.find((x) => x.id === uid) ?? UNITS[0];
    const n: LessonN = ns === "review" ? "review" : (Number(ns) as 1 | 2 | 3);
    setPop(null);
    setLesson({ u, n, ex: buildLesson(s, u, n) });
  };

  if (lesson)
    return (
      <Lesson
        unit={lesson.u}
        n={lesson.n}
        lang={lang}
        state={s}
        exercises={lesson.ex}
        commit={commit}
        onExit={(out) => {
          setLesson(null);
          if (out) setModal("hearts");
        }}
      />
    );

  const stats = (
    <div className="ac-stats">
      <button className={`ac-stat fire ${practisedToday(s) ? "" : "off"}`} onClick={() => setTab("profile")} title={t.streak}>
        <Flame aria-hidden size={18} />
        {s.streak}
      </button>
      <button className="ac-stat xp" onClick={() => setTab("profile")} title={t.xp}>
        <Zap aria-hidden size={18} />
        {s.xp}
      </button>
      <button className="ac-stat heart" onClick={() => setModal("hearts")} title={t.hearts}>
        <Heart aria-hidden size={18} fill="currentColor" />
        {s.hearts}
      </button>
    </div>
  );
  const langSwitch = (
    <div className="ac-lang" role="group" aria-label={t.language}>
      {(["en", "pcm"] as const).map((l) => (
        <button key={l} aria-pressed={lang === l} onClick={() => commit((st) => void (st.lang = l))}>
          {l === "en" ? "English" : "Pidgin"}
        </button>
      ))}
    </div>
  );

  const quests = () => {
    const q = s.today;
    const rows: [string, number, number, React.ReactNode][] = [
      [t.q1(s.goal), Math.min(q.xp, s.goal), s.goal, <Zap key="z" aria-hidden size={18} />],
      [t.q2, Math.min(q.perfect, 1), 1, <Check key="c" aria-hidden size={18} />],
      [t.q3, Math.min(q.drill, 1), 1, <Timer key="t" aria-hidden size={18} />],
    ];
    return (
      <div className="panel ac-quests">
        <span className="label">{t.quests}</span>
        {rows.map(([name, a, b, icon]) => (
          <div key={name} className={`ac-quest ${a >= b ? "done" : ""}`}>
            <span className="ac-qi">{icon}</span>
            <div className="ac-qmain">
              <b>{name}</b>
              <div className="ac-bar">
                <i style={{ width: `${(a / b) * 100}%` }} />
              </div>
            </div>
            <span className="ac-qn">
              {a}/{b}
            </span>
          </div>
        ))}
      </div>
    );
  };

  /* ---------------- Learn ---------------- */
  const learn = () => {
    const cur = currentKey(s);
    const due = dueUnits(s);
    const curUnit = cur ? UNITS.find((u) => cur.startsWith(u.id + ":")) : null;
    return (
      <>
        {due.length > 0 && (
          <div className="ac-rev">
            <RotateCcw aria-hidden size={26} />
            <div>
              <b>{t.revTitle}</b>
              <p>{t.revBody(Math.max(...due.map((u) => daysBetween(s.reviews[u.id].last, dayStr(s)))), due.map((u) => u.lesson[lang].title).join(", "))}</p>
              <button className="btn btn-red btn-sm" onClick={() => start(`${due[0].id}:review`)}>
                <span className="btn-text">{t.revStart}</span>
                <span className="btn-ico" aria-hidden>
                  <RotateCcw />
                </span>
              </button>
            </div>
          </div>
        )}
        {cur && curUnit && (
          <button className="ac-next" style={{ ["--uc" as string]: curUnit.color }} onClick={() => start(cur)}>
            <span className="ac-next-ico">
              <AcIcon name={curUnit.icon} size={28} />
            </span>
            <span className="ac-next-txt">
              <small>
                {t.continueAt} · {t.unit} {UNITS.indexOf(curUnit) + 1}
              </small>
              <b>{curUnit.lesson[lang].title}</b>
              <span>{[t.l1, t.l2, t.l3][Number(cur.split(":")[1]) - 1]}</span>
            </span>
            <ArrowRight aria-hidden />
          </button>
        )}
        {quests()}
        {UNITS.map((u, ui) => {
          const meta = u.lesson[lang];
          const ud = unitDone(s, u);
          const tk = `${u.id}:badge`;
          const reviewDue = s.reviews[u.id] && s.reviews[u.id].due <= dayStr(s);
          return (
            <section key={u.id} id={`u-${u.id}`} className="ac-unit" style={{ ["--uc" as string]: u.color }}>
              <div className="ac-ubanner">
                <div>
                  <span className="ac-k">
                    {t.unit} {ui + 1}
                    {reviewDue && <span className="ac-duepill">{t.revDue}</span>}
                  </span>
                  <h2>{meta.title}</h2>
                  <p>{meta.summary}</p>
                </div>
                <button className="ac-gb" onClick={() => setModal({ guide: u.id })}>
                  <BookOpen aria-hidden size={20} />
                  <span>{t.guide}</span>
                </button>
                <span className="ac-deco" aria-hidden>
                  <AcIcon name={u.icon} size={88} strokeWidth={1.3} />
                </span>
              </div>
              <div className="ac-nodes">
                {[1, 2, 3].map((n, idx) => {
                  const k = `${u.id}:${n}`;
                  const done = isDone(s, k);
                  const open = isOpen(s, k);
                  const isCur = k === cur;
                  const st = done ? "done" : isCur ? "current" : open ? "open" : "locked";
                  const name = [t.l1, t.l2, t.l3][n - 1];
                  const I = LESSON_ICON[n - 1];
                  return (
                    <div key={k} className={`ac-nrow off${idx}`}>
                      <button className={`ac-node ${st}`} data-node={k} aria-expanded={pop === k} aria-label={`${name}, ${st}`} onClick={() => setPop(pop === k ? null : k)}>
                        {isCur && <span className="ac-bubble">{t.start}</span>}
                        <span className="ac-face">{st === "locked" ? <Lock aria-hidden /> : done ? <Check aria-hidden /> : <I aria-hidden />}</span>
                        {done && (
                          <span className="ac-stars" aria-label={`${s.done[k].stars} of 3`}>
                            {[1, 2, 3].map((x) => (
                              <i key={x} className={x <= s.done[k].stars ? "on" : ""} />
                            ))}
                          </span>
                        )}
                      </button>
                      {pop === k && (
                        <div className={`ac-pop ${st === "locked" ? "locked" : ""}`}>
                          <h4>{name}</h4>
                          <p>
                            {st === "locked" ? t.lockedMsg : `${t.lessonOf(n, 3)} · ${[t.l1d, t.l2d, t.l3d][n - 1]}`}
                          </p>
                          {st === "locked" ? (
                            <button className="btn btn-ghost btn-sm" disabled>
                              <span className="btn-text">{t.locked}</span>
                            </button>
                          ) : (
                            <button className="btn btn-red btn-sm" onClick={() => start(k)}>
                              <span className="btn-text">{done ? t.again : t.startXp(lessonXp(buildLesson(s, u, n as 1 | 2 | 3)))}</span>
                              <span className="btn-ico" aria-hidden>
                                <ArrowRight />
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="ac-nrow off3">
                  <button className={`ac-node trophy ${ud ? "done" : "locked"}`} aria-label={t.unitBadge} aria-expanded={pop === tk} onClick={() => setPop(pop === tk ? null : tk)}>
                    <span className="ac-face">{ud ? <AcIcon name={u.badgeIcon} /> : <Trophy aria-hidden />}</span>
                  </button>
                  {pop === tk && (
                    <div className={`ac-pop ${ud ? "" : "locked"}`}>
                      <h4>{u.badge[lang][0]}</h4>
                      <p>{ud ? u.badge[lang][1] : t.unitBadgeMsg}</p>
                      {ud && (
                        <button className="btn btn-ghost btn-sm" onClick={() => setTab("badges")}>
                          <span className="btn-text">{t.viewBadge}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
              {u.id === "cpr" && (
                <Link href="/practice" className="ac-coach">
                  <HeartPulse aria-hidden size={28} />
                  <span>
                    <b>{t.cprCoach}</b>
                    <small>{t.cprCoachD}</small>
                  </span>
                  <ArrowRight aria-hidden />
                </Link>
              )}
            </section>
          );
        })}
        <OfflineSave lang={lang} />
        <p className="dim small center ac-draft">{t.draft}</p>
      </>
    );
  };

  /* ---------------- Badges ---------------- */
  const badge = (key: string, name: string, desc: string, icon: string, color: string, earned?: string) => (
    <div key={key} className={`ac-badge ${earned ? "" : "off"}`} style={{ ["--uc" as string]: color }}>
      <div className="ac-medal">
        <AcIcon name={icon} size={30} />
      </div>
      <b>{name}</b>
      <span>{earned ? t.earnedOn(fmtDate(earned, lang)) : desc}</span>
    </div>
  );
  const badges = () => (
    <>
      <div className="ac-row between">
        <h1 className="display ac-h1">{t.badges}</h1>
        <span className="ac-pill">
          <Award aria-hidden size={16} /> {Object.keys(s.badges).length} / {UNITS.length + MILESTONES.length}
        </span>
      </div>
      <span className="label">{t.techBadges}</span>
      <div className="ac-grid">{UNITS.map((u) => badge(u.id, u.badge[lang][0], u.badge[lang][1], u.badgeIcon, u.color, s.badges["u:" + u.id]))}</div>
      <span className="label">{t.mileBadges}</span>
      <div className="ac-grid">{MILESTONES.map((m) => badge(m.id, m[lang][0], m[lang][1], m.icon, "#d92d3a", s.badges[m.id]))}</div>
    </>
  );

  /* ---------------- League ---------------- */
  const league = () => {
    const rows = [...LEAGUE.map(([nm, xp]) => ({ nm, xp, me: false })), { nm: t.you, xp: s.week.xp, me: true }].sort((a, b) => b.xp - a.xp);
    return (
      <>
        <h1 className="display ac-h1">{t.lbTitle}</h1>
        <p className="dim small">
          {t.weekXp} · {t.lbNote}
        </p>
        <div className="panel ac-lb">
          {rows.map((r, k) => (
            <div key={r.nm} className={`ac-lbrow ${r.me ? "me" : ""}`}>
              <span className="ac-rk">{k + 1}</span>
              <span className="ac-av">{r.nm.slice(0, 1)}</span>
              <span className="ac-nm">{r.nm}</span>
              <span className="ac-px">{r.xp} XP</span>
            </div>
          ))}
        </div>
      </>
    );
  };

  /* ---------------- Profile & reminders ---------------- */
  const profile = () => {
    const ns = notifState();
    const base = new Date();
    base.setDate(base.getDate() + s.offset - base.getDay());
    return (
      <>
        <h1 className="display ac-h1">{t.profile}</h1>
        <div className="ac-statgrid">
          <div className="ac-sbox fire">
            <Flame aria-hidden />
            <b>{s.streak}</b>
            <span>{t.streak}</span>
          </div>
          <div className="ac-sbox xp">
            <Zap aria-hidden />
            <b>{s.xp}</b>
            <span>{t.xp}</span>
          </div>
          <div className="ac-sbox heart">
            <Heart aria-hidden />
            <b>
              {s.hearts}/{MAX_HEARTS}
            </b>
            <span>{t.hearts}</span>
          </div>
          <div className="ac-sbox ok">
            <BookOpen aria-hidden />
            <b>
              {Object.keys(s.done).length}/{lessonKeys.length}
            </b>
            <span>{t.lessonsDone}</span>
          </div>
        </div>
        <div className="panel ac-week">
          {[0, 1, 2, 3, 4, 5, 6].map((k) => {
            const d = new Date(base);
            d.setDate(base.getDate() + k);
            const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            return (
              <div key={k} className={`ac-day ${s.days.includes(ds) ? "on" : ""} ${ds === dayStr(s) ? "today" : ""}`}>
                <Flame aria-hidden size={20} />
                {t.week[k]}
              </div>
            );
          })}
        </div>
        {quests()}
        <div className="panel">
          <span className="label">{t.goalPick}</span>
          <div className="ac-chips">
            {[10, 20, 30, 50].map((g) => (
              <button key={g} className="ac-chip" aria-pressed={s.goal === g} onClick={() => commit((st) => void (st.goal = g))}>
                {t.goalNames[g]} · {g} XP
              </button>
            ))}
          </div>
        </div>
        <div className="panel">
          <span className="label">{t.remTitle}</span>
          <p className="dim small">{t.remSub}</p>
          <label className="ac-switchrow">
            <b>{t.remOn}</b>
            <input type="checkbox" className="ac-switch" checked={s.rem.on} onChange={(e) => commit((st) => void (st.rem.on = e.target.checked))} />
          </label>
          <label className="ac-switchrow">
            <b>{t.remAt}</b>
            <input type="time" className="ac-time" value={s.rem.time} onChange={(e) => commit((st) => void (st.rem.time = e.target.value || "19:00"))} />
          </label>
          <p className="small ac-ns">
            {ns === "granted" ? <BellRing aria-hidden size={18} /> : <Bell aria-hidden size={18} />}
            {t.remState[ns] ?? t.remState.default}
          </p>
          <div className="ac-row">
            {ns === "default" && (
              <button className="btn btn-ghost btn-sm" onClick={() => Notification.requestPermission().then(() => force((x) => x + 1))}>
                <span className="btn-text">{t.remAllow}</span>
              </button>
            )}
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                const msg = t.remMsg(s.streak);
                if (notifState() === "granted") new Notification("FREX Academy", { body: msg, icon: "/icon-192.png" });
                setToast(msg);
              }}
            >
              <span className="btn-text">{t.remTest}</span>
            </button>
          </div>
        </div>
        <div className="panel">
          <span className="label">{t.revSched}</span>
          <p className="dim small">{t.revHow}</p>
          {UNITS.filter((u) => s.reviews[u.id]).map((u) => {
            const r = s.reviews[u.id];
            const due = r.due <= dayStr(s);
            return (
              <div key={u.id} className="ac-revrow">
                <b>{u.lesson[lang].title}</b>
                <span className={due ? "due" : ""}>{due ? t.revDue : t.revOn(fmtDate(r.due, lang))}</span>
              </div>
            );
          })}
          {!Object.keys(s.reviews).length && <p className="dim small">{t.revNone}</p>}
        </div>
        <div className="panel">
          <div className="ac-switchrow">
            <b>{t.language}</b>
            {langSwitch}
          </div>
          <label className="ac-switchrow">
            <b>{t.sound}</b>
            <input type="checkbox" className="ac-switch" checked={s.sound} onChange={(e) => commit((st) => void (st.sound = e.target.checked))} />
          </label>
        </div>
        <div className="panel ac-demo">
          <span className="label">{t.demo}</span>
          <p className="dim small">{t.demoMsg}</p>
          <label className="ac-switchrow">
            <b>{t.unlockAll}</b>
            <input type="checkbox" className="ac-switch" checked={s.unlockAll} onChange={(e) => commit((st) => void (st.unlockAll = e.target.checked))} />
          </label>
          <div className="ac-row">
            <button className="btn btn-ghost btn-sm" onClick={() => commit((st) => ((st.hearts = MAX_HEARTS), (st.heartAt = Date.now())))}>
              <span className="btn-text">{t.refill}</span>
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => commit((st) => ((st.offset += 7), tick(st)))}>
              <span className="btn-text">{t.weekLater}</span>
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setModal("reset")}>
              <span className="btn-text">{t.reset}</span>
            </button>
          </div>
        </div>
        <p className="dim small center ac-draft">{t.draft}</p>
      </>
    );
  };

  /* ---------------- modals ---------------- */
  let modalBody: React.ReactNode = null;
  if (modal === "hearts") {
    const left = s.hearts >= MAX_HEARTS ? 0 : HEART_MS - (Date.now() - s.heartAt);
    const mm = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
    modalBody = (
      <>
        <h2>{s.hearts ? `${s.hearts} / ${MAX_HEARTS} ${t.hearts}` : t.outHearts}</h2>
        <div className="ac-hearts">
          {[1, 2, 3, 4, 5].map((k) => (
            <Heart key={k} aria-hidden fill="currentColor" style={{ opacity: k <= s.hearts ? 1 : 0.2 }} />
          ))}
        </div>
        <p className="dim">
          {t.outMsg}
          {s.hearts < MAX_HEARTS && (
            <>
              <br />
              {t.nextHeart(mm)}
            </>
          )}
        </p>
        <button className="btn btn-ghost" onClick={() => setModal(null)}>
          <span className="btn-text">{t.wait}</span>
        </button>
      </>
    );
  } else if (modal === "reset") {
    modalBody = (
      <>
        <h2>{t.resetQ}</h2>
        <p className="dim">{t.resetMsg}</p>
        <button className="btn btn-ghost" autoFocus onClick={() => setModal(null)}>
          <span className="btn-text">{t.cancel}</span>
        </button>
        <button
          className="btn btn-red"
          onClick={() => {
            commit((st) => {
              const f = fresh();
              Object.assign(st, f, { lang: st.lang });
            });
            setModal(null);
            setTab("learn");
          }}
        >
          <span className="btn-text">{t.reset}</span>
        </button>
      </>
    );
  } else if (modal && typeof modal === "object") {
    const u = UNITS.find((x) => x.id === modal.guide)!;
    const pids = [...new Set(u.lesson.q.flatMap((q) => D.Q[q].g.map((g) => g.protocol)))];
    const refs = pids.map((p) => ({ p, s: Object.keys(D.P[p].s), d: D.P[p].d.map((_, k) => k) }));
    modalBody = (
      <>
        <div className="ac-row between">
          <h2>{u.lesson[lang].title}</h2>
          <button className="ac-x" onClick={() => setModal(null)} aria-label={t.close}>
            <X aria-hidden />
          </button>
        </div>
        <GuideBox refs={refs} lang={lang} />
        <p className="small dim">
          <b>{t.sources}:</b>{" "}
          {u.lesson.src.map((x, k) => (
            <span key={x.id}>
              {k > 0 && " · "}
              <a href={x.url} target="_blank" rel="noopener noreferrer">
                {x.short}
              </a>
            </span>
          ))}
        </p>
        <button className="btn btn-light" onClick={() => setModal(null)}>
          <span className="btn-text">{t.close}</span>
        </button>
      </>
    );
  }

  const TABS: [Tab, string, React.ReactNode][] = [
    ["learn", t.learn, <House key="l" aria-hidden size={18} />],
    ["badges", t.badges, <Award key="b" aria-hidden size={18} />],
    ["league", t.league, <Trophy key="g" aria-hidden size={18} />],
    ["profile", t.profile, <User key="p" aria-hidden size={18} />],
  ];

  return (
    <Page title="Academy">
      <div className="ac-top">
        <div className="ac-brand">
          <b>FREX Academy</b>
          <small>{t.tagline}</small>
        </div>
        {stats}
      </div>
      <div className="ac-tabs" role="tablist">
        {TABS.map(([k, label, icon]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {icon}
            {label}
          </button>
        ))}
      </div>
      {tab === "learn" && <div className="ac-langrow">{langSwitch}</div>}
      <div className="ac-main enter" key={tab}>
        {tab === "learn" ? learn() : tab === "badges" ? badges() : tab === "league" ? league() : profile()}
      </div>
      {modalBody && (
        <div className="ac-modal" onClick={() => setModal(null)}>
          <div className={`ac-mbox ${typeof modal === "object" ? "wide" : ""}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            {modalBody}
          </div>
        </div>
      )}
      {toast && (
        <div className="ac-toast" role="status" onClick={() => setToast(null)}>
          <BellRing aria-hidden size={22} />
          <div>
            <b>FREX Academy</b>
            <p>{toast}</p>
          </div>
        </div>
      )}
    </Page>
  );
}
