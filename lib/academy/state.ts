/** FREX Academy progress: XP, hearts, streak, lessons, badges and 7-day reviews. Kept on this phone. */
import { D, MILESTONES, UNITS, shuffle, type Exercise, type Lang, type Unit } from "./course";

export const KEY = "frex.academy.v1";
export const HEART_MS = 30 * 60 * 1000;
export const REVIEW_DAYS = 7;
export const MAX_HEARTS = 5;

export interface AcademyState {
  v: 1;
  xp: number;
  hearts: number;
  heartAt: number;
  streak: number;
  lastDay: string | null;
  days: string[];
  done: Record<string, { stars: number; at: string }>;
  badges: Record<string, string>;
  goal: number;
  today: { d: string | null; xp: number; perfect: number; drill: number };
  week: { w: string | null; xp: number };
  lang: Lang | null;
  sound: boolean;
  rem: { on: boolean; time: string; last: string | null };
  unlockAll: boolean;
  offset: number;
  reviews: Record<string, { due: string; last: string; count: number }>;
}

export const fresh = (now = Date.now()): AcademyState => ({
  v: 1, xp: 0, hearts: MAX_HEARTS, heartAt: now, streak: 0, lastDay: null, days: [], done: {}, badges: {}, goal: 30,
  today: { d: null, xp: 0, perfect: 0, drill: 0 }, week: { w: null, xp: 0 }, lang: null, sound: true,
  rem: { on: false, time: "19:00", last: null }, unlockAll: false, offset: 0, reviews: {},
});

export function load(): AcademyState {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return { ...fresh(), ...JSON.parse(raw) };
  } catch {}
  return fresh();
}
export function save(s: AcademyState) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const dayStr = (s: AcademyState, off = 0, now = new Date()) => {
  const d = new Date(now);
  d.setDate(d.getDate() + s.offset + off);
  return ymd(d);
};
export const addDays = (ds: string, n: number) => {
  const [y, m, d] = ds.split("-").map(Number);
  return ymd(new Date(y, m - 1, d + n));
};
export const daysBetween = (a: string, b: string) => {
  const [y, m, d] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((new Date(y2, m2 - 1, d2).getTime() - new Date(y, m - 1, d).getTime()) / 86400000);
};
const weekId = (s: AcademyState, now = new Date()) => {
  const d = new Date(now);
  d.setDate(d.getDate() + s.offset - d.getDay());
  return ymd(d);
};

/** Refill hearts (one every 30 minutes) and roll the day, week and streak. Returns true if a streak was lost. */
export function tick(s: AcademyState, now = Date.now()): boolean {
  if (s.hearts >= MAX_HEARTS) s.heartAt = now;
  else {
    const gained = Math.floor((now - s.heartAt) / HEART_MS);
    if (gained > 0) {
      s.hearts = Math.min(MAX_HEARTS, s.hearts + gained);
      s.heartAt += gained * HEART_MS;
    }
  }
  const date = new Date(now);
  const t = dayStr(s, 0, date);
  if (s.today.d !== t) s.today = { d: t, xp: 0, perfect: 0, drill: 0 };
  const w = weekId(s, date);
  if (s.week.w !== w) s.week = { w, xp: 0 };
  if (s.lastDay && s.lastDay !== t && s.lastDay !== dayStr(s, -1, date) && s.streak > 0) {
    s.streak = 0;
    return true;
  }
  return false;
}

export const practisedToday = (s: AcademyState) => s.lastDay === dayStr(s);

/* Lessons: unitId:1..3 */
export const lessonKeys = UNITS.flatMap((u) => [1, 2, 3].map((n) => `${u.id}:${n}`));
export const isDone = (s: AcademyState, k: string) => !!s.done[k];
export const isOpen = (s: AcademyState, k: string) => {
  const i = lessonKeys.indexOf(k);
  // Each unit's first lesson is always open (a topic can be learnt straight after an SOS); later lessons unlock in order.
  return s.unlockAll || k.endsWith(":1") || isDone(s, k) || (i > 0 && isDone(s, lessonKeys[i - 1]));
};
export const currentKey = (s: AcademyState) => lessonKeys.find((k) => !isDone(s, k));
export const unitDone = (s: AcademyState, u: Unit) => [1, 2, 3].every((n) => isDone(s, `${u.id}:${n}`));
export const dueUnits = (s: AcademyState) => UNITS.filter((u) => s.reviews[u.id] && s.reviews[u.id].due <= dayStr(s));

export type LessonN = 1 | 2 | 3 | "review";
export type Ex = Exercise & { timed?: number };

export function buildLesson(s: AcademyState, u: Unit, n: LessonN): Ex[] {
  if (n === "review") return shuffle(dueUnits(s).flatMap((x) => shuffle(x.lesson.q).slice(0, 3))).slice(0, 8).map((q) => ({ t: "mcq", q }));
  if (n === 3) return shuffle(u.lesson.q).slice(0, 6).map((q) => ({ t: "mcq", q, timed: 25 }));
  return (n === 1 ? u.l1 : u.l2).map((e) => ({ ...e }));
}
export const lessonXp = (ex: Ex[]) => ex.filter((e) => e.t !== "watch").length * 10 + 5;

export interface Result {
  xp: number;
  accuracy: number;
  perfect: boolean;
  stars: number;
  streakUp: boolean;
  newBadges: { id: string; name: string; icon: string }[];
}

/** Record a finished lesson. `earned` is the XP collected from answers; `graded` and `wrongs` count checks. */
export function finishLesson(s: AcademyState, u: Unit, n: LessonN, earned: number, graded: number, wrongs: number, lang: Lang): Result {
  const k = `${u.id}:${n}`;
  const accuracy = graded ? Math.round(((graded - wrongs) / graded) * 100) : 100;
  const perfect = wrongs === 0;
  const again = n !== "review" && isDone(s, k);
  const xp = again ? 5 + (perfect ? 5 : 0) : earned + 5 + (perfect ? 5 : 0);
  s.xp += xp;
  s.today.xp += xp;
  s.week.xp += xp;
  if (perfect) s.today.perfect++;
  if (n === 3) s.today.drill++;
  const stars = perfect ? 3 : accuracy >= 70 ? 2 : 1;
  const today = dayStr(s);
  if (n === "review") {
    dueUnits(s).forEach((x) => {
      s.reviews[x.id] = { due: addDays(today, REVIEW_DAYS), last: today, count: (s.reviews[x.id]?.count ?? 0) + 1 };
    });
  } else {
    s.done[k] = { stars: Math.max(stars, s.done[k]?.stars ?? 0), at: today };
    s.reviews[u.id] = { due: addDays(today, REVIEW_DAYS), last: today, count: s.reviews[u.id]?.count ?? 0 };
  }
  let streakUp = false;
  if (s.lastDay !== today) {
    s.streak = s.lastDay === dayStr(s, -1) ? s.streak + 1 : 1;
    s.lastDay = today;
    streakUp = true;
    if (!s.days.includes(today)) s.days.push(today);
  }
  const newBadges: Result["newBadges"] = [];
  const give = (id: string, name: string, icon: string) => {
    if (!s.badges[id]) {
      s.badges[id] = today;
      newBadges.push({ id, name, icon });
    }
  };
  const gm = (id: string) => {
    const m = MILESTONES.find((x) => x.id === id)!;
    give(id, m[lang][0], m.icon);
  };
  gm("first");
  if (n === "review") gm("review");
  if (perfect) gm("perfect");
  if (n === 3 && perfect) gm("drill");
  if (s.streak >= 3) gm("streak3");
  if (s.streak >= 7) gm("streak7");
  if (s.streak >= 30) gm("streak30");
  if (s.xp >= 100) gm("xp100");
  if (s.xp >= 500) gm("xp500");
  if (lang === "pcm") gm("pidgin");
  if (n !== "review" && unitDone(s, u)) give("u:" + u.id, u.badge[lang][0], u.badgeIcon);
  if (UNITS.every((x) => s.badges["u:" + x.id])) gm("grad");
  return { xp, accuracy, perfect, stars, streakUp, newBadges };
}

/** Lose a heart for a wrong answer. */
export function loseHeart(s: AcademyState, now = Date.now()) {
  if (s.hearts === MAX_HEARTS) s.heartAt = now;
  s.hearts = Math.max(0, s.hearts - 1);
}

export const questionCount = Object.keys(D.Q).length;
