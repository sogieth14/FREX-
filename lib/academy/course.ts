/**
 * FREX Academy course. Questions and first-aid text come from data.json, which was
 * generated from FREX's protocol library (IFRC 2020, WHO Basic Emergency Care, ILCOR).
 * The unit layout, item and tap exercises follow Sogi's FREX Academy prototype.
 */
import data from "./data.json";

export type Lang = "en" | "pcm";
type Pair = [string, string?];

interface ProtocolStep {
  x: Pair;
  i?: Pair;
  f?: number;
}
interface Protocol {
  t: Pair;
  s: Record<string, ProtocolStep>;
  d: Pair[];
  c: Pair[];
  src: string[];
}
interface QText {
  s: string;
  p: string;
  o: string[];
  e: string;
}
export interface Question {
  c: number;
  en: QText;
  pcm: QText;
  g: { protocol: string; steps?: string[]; donts?: number[]; callNowIf?: boolean }[];
}
interface LessonMeta {
  id: string;
  en: { title: string; summary: string };
  pcm: { title: string; summary: string };
  q: string[];
  src: { id: string; short: string; url: string }[];
}

export const D = data as unknown as { L: LessonMeta[]; Q: Record<string, Question>; P: Record<string, Protocol> };

export const pick = (pair: Pair | string, lang: Lang) => (Array.isArray(pair) ? (lang === "pcm" ? pair[1] ?? pair[0] : pair[0]) : pair);

/** A reference into the protocol library: steps, don'ts and "call now if". */
export interface Ref {
  p: string;
  s?: string[];
  d?: number[];
  c?: boolean;
}

export type Exercise =
  | { t: "watch"; anim: Anim; g: Ref[] }
  | { t: "mcq"; q: string; timed?: number }
  | { t: "order"; p: string; s: string[] }
  | { t: "item"; en: string; pcm: string; o: [string, string, string, number?][]; g: Ref[] }
  | { t: "tap"; view: "front" | "back" | "arm"; target: Target; en: string; pcm: string; g: Ref[] };

export type Anim = "headhold" | "recovery" | "press" | "backblow" | "cool" | "seizure" | "after" | "cpr";
export type Target = "head" | "chest" | "navel" | "blades" | "wound";

/** Each demo video is a run of 4.5-second segments; these are the library steps each segment shows. */
export const SEGMENT_S = 4.5;
type Frame = { p: string; s: string[]; imp?: boolean | "only" };
export const FRAMES: Record<Anim, Frame[]> = {
  cpr: [{ p: "cpr-adult", s: ["position"], imp: true }, { p: "cpr-adult", s: ["push"] }, { p: "cpr-adult", s: ["rate"], imp: true }],
  recovery: [{ p: "unresponsive-breathing", s: ["check"] }, { p: "unresponsive-breathing", s: ["recovery"] }, { p: "unresponsive-breathing", s: ["recovery"], imp: true }],
  after: [{ p: "seizure", s: ["after"] }, { p: "seizure", s: ["stay"] }],
  backblow: [{ p: "choking-adult-child", s: ["ask"] }, { p: "choking-adult-child", s: ["back"] }, { p: "choking-adult-child", s: ["thrust"] }],
  press: [{ p: "severe-bleeding", s: ["protect"], imp: true }, { p: "severe-bleeding", s: ["press"], imp: true }, { p: "severe-bleeding", s: ["hold", "layers"] }],
  cool: [{ p: "burns", s: ["cool"], imp: true }, { p: "burns", s: ["remove"] }, { p: "burns", s: ["cover"], imp: true }],
  seizure: [{ p: "seizure", s: ["time"], imp: true }, { p: "seizure", s: ["space"] }, { p: "seizure", s: ["head"], imp: true }],
  headhold: [{ p: "road-crash", s: ["safe"], imp: true }, { p: "road-crash", s: ["head"] }, { p: "road-crash", s: ["head"], imp: "only" }],
};

export function frameCaption(f: Frame, lang: Lang) {
  const p = D.P[f.p];
  const parts = f.s.map((id) => p.s[id]).filter(Boolean);
  const text = f.imp === "only" ? "" : parts.map((x) => pick(x.x, lang)).join(" ");
  const imp = f.imp ? parts.filter((x) => x.i).map((x) => pick(x.i as Pair, lang)).join(" ") : "";
  return { title: pick(p.t, lang), text, imp };
}

export interface Unit {
  id: string;
  color: string;
  icon: string;
  badgeIcon: string;
  badge: Record<Lang, [string, string]>;
  l1: Exercise[];
  l2: Exercise[];
  lesson: LessonMeta;
}

const U: Omit<Unit, "lesson">[] = [
  {
    id: "road-crash", color: "#e5484d", icon: "bus", badgeIcon: "siren",
    badge: { en: ["Crash Scene Hero", "Keeps a road crash scene safe"], pcm: ["Accident Scene Hero", "Fit keep accident scene safe"] },
    l1: [
      { t: "watch", anim: "headhold", g: [{ p: "road-crash", s: ["safe", "head"] }] },
      { t: "mcq", q: "rc-safe" }, { t: "mcq", q: "rc-call" }, { t: "mcq", q: "rc-lift" },
      { t: "order", p: "road-crash", s: ["safe", "call", "talk", "breathing"] },
    ],
    l2: [
      { t: "item", en: "You have to let go of his head to help someone else. What keeps his head still?", pcm: "You need leave im head make you help another person. Wetin go hold im head make e no move?",
        o: [["shirt", "Rolled wrappers, bags or shoes on both sides of the head", "Wrapper wey you roll, bag or shoe for both side of im head", 1], ["glass-water", "Sachet water to pour in his mouth", "Pure water to pour for im mouth"], ["armchair", "A chair to sit him up", "Chair make e sidon"], ["car", "Your car, to drive him to hospital yourself", "Your motor, to carry am go hospital by yourself"]],
        g: [{ p: "road-crash", s: ["head"], d: [1] }, { p: "spine-injury", d: [1, 2] }] },
      { t: "tap", view: "front", target: "head", en: "He might have a neck injury. Where do you hold him?", pcm: "Im neck fit don injure. Where you go hold am?", g: [{ p: "road-crash", s: ["head"] }] },
      { t: "mcq", q: "rc-water" },
      { t: "watch", anim: "recovery", g: [{ p: "unresponsive-breathing", s: ["check", "recovery"] }] },
      { t: "mcq", q: "rc-breathing" }, { t: "mcq", q: "rc-vomit" }, { t: "mcq", q: "rc-crowd" },
    ],
  },
  {
    id: "severe-bleeding", color: "#d6336c", icon: "droplet", badgeIcon: "bandage",
    badge: { en: ["Bleeding Stopper", "Stops heavy bleeding with pressure"], pcm: ["Blood Stopper", "Fit stop bad bleeding with pressure"] },
    l1: [
      { t: "watch", anim: "press", g: [{ p: "severe-bleeding", s: ["press", "hold", "layers"] }] },
      { t: "mcq", q: "sb-1" },
      { t: "order", p: "severe-bleeding", s: ["protect", "press", "hold", "bandage"] },
    ],
    l2: [
      { t: "item", en: "Blood is pouring from a cut on her arm and there's no first-aid kit. What do you press on the wound?", pcm: "Blood dey pour from cut for her hand and no first-aid box. Wetin you go press for the wound?",
        o: [["shirt", "A folded shirt, wrapper or headtie", "Shirt, wrapper or headtie wey you fold", 1], ["mountain", "Sand to dry the blood", "Sand, make the blood dry"], ["coffee", "Coffee powder", "Coffee powder"], ["fuel", "Engine oil", "Engine oil"]],
        g: [{ p: "severe-bleeding", s: ["press"], d: [2] }] },
      { t: "tap", view: "arm", target: "wound", en: "Where do you press to stop the bleeding?", pcm: "Where you go press make the blood stop?", g: [{ p: "severe-bleeding", s: ["press", "hold"] }] },
      { t: "mcq", q: "sb-2" }, { t: "mcq", q: "sb-3" },
    ],
  },
  {
    id: "choking", color: "#f76b15", icon: "hand", badgeIcon: "hand-heart",
    badge: { en: ["Choking Rescuer", "Clears a blocked airway"], pcm: ["Choking Rescuer", "Fit clear person wey something hook for throat"] },
    l1: [
      { t: "watch", anim: "backblow", g: [{ p: "choking-adult-child", s: ["back", "thrust"] }] },
      { t: "mcq", q: "ch-cough" }, { t: "mcq", q: "ch-back" }, { t: "mcq", q: "ch-thrust" },
      { t: "order", p: "choking-adult-child", s: ["ask", "back", "thrust", "repeat"] },
    ],
    l2: [
      { t: "item", en: "Your friend is choking on meat and cannot cough. People offer things to 'push it down'. What helps?", pcm: "Meat hook your friend for throat and e no fit cough. People dey bring things make e 'push am go down'. Wetin go help?",
        o: [["hand", "Nothing to swallow. Give back blows instead", "Make e no swallow anything. Give am back blow", 1], ["glass-water", "Water", "Water"], ["sandwich", "Bread", "Bread"], ["wheat", "Garri", "Garri"]],
        g: [{ p: "choking-adult-child", s: ["back"], d: [0] }] },
      { t: "tap", view: "back", target: "blades", en: "Where do the back blows go?", pcm: "Where the back blow go land?", g: [{ p: "choking-adult-child", s: ["back"] }] },
      { t: "tap", view: "front", target: "navel", en: "Where does your fist go for abdominal thrusts?", pcm: "Where your fist go dey for belle push?", g: [{ p: "choking-adult-child", s: ["thrust"] }] },
      { t: "mcq", q: "ch-baby" }, { t: "mcq", q: "ch-unresponsive" }, { t: "mcq", q: "ch-after" },
    ],
  },
  {
    id: "burns", color: "#f5a524", icon: "flame", badgeIcon: "flame-kindling",
    badge: { en: ["Burn Cooler", "Cools burns the right way"], pcm: ["Burn Cooler", "Fit cool burn the correct way"] },
    l1: [
      { t: "watch", anim: "cool", g: [{ p: "burns", s: ["cool", "remove"] }] },
      { t: "mcq", q: "bu-fire" }, { t: "mcq", q: "bu-cool" }, { t: "mcq", q: "bu-notap" },
      { t: "order", p: "burns", s: ["stop", "cool", "cover"] },
    ],
    l2: [
      { t: "item", en: "Hot oil splashed on a child's hand and there's no tap. What do you cool it with?", pcm: "Hot oil splash for pikin hand and no tap. Wetin you go use cool am?",
        o: [["glass-water", "Sachet or bottled water, poured steadily", "Pure water or bottle water, pour am steady", 1], ["snowflake", "Ice", "Ice block"], ["droplets", "Palm oil", "Palm oil"], ["egg", "Raw egg", "Raw egg"]],
        g: [{ p: "burns", s: ["cool"], d: [0, 3] }] },
      { t: "item", en: "The burn is cooled. What do you cover it with?", pcm: "The burn don cool. Wetin you go use cover am?",
        o: [["package-open", "Clean cling film or a clean plastic bag, laid on loosely", "Clean cling film or clean nylon, put am loose", 1], ["cloud", "Cotton wool", "Cotton wool"], ["brush", "Toothpaste", "Toothpaste"], ["leaf", "Herbs", "Herbs (agbo leaf)"]],
        g: [{ p: "burns", s: ["cover"], d: [0] }] },
      { t: "mcq", q: "bu-jewellery" }, { t: "mcq", q: "bu-cover" }, { t: "mcq", q: "bu-hospital" },
    ],
  },
  {
    id: "seizure", color: "#8e4ec6", icon: "zap", badgeIcon: "shield-check",
    badge: { en: ["Seizure Safe", "Keeps someone safe during a fit"], pcm: ["Seizure Safe", "Fit keep person safe when e dey shake"] },
    l1: [
      { t: "watch", anim: "seizure", g: [{ p: "seizure", s: ["time", "space", "head"] }] },
      { t: "mcq", q: "se-first" }, { t: "mcq", q: "se-mouth" }, { t: "mcq", q: "se-wake" },
      { t: "order", p: "seizure", s: ["time", "space", "head", "after"] },
    ],
    l2: [
      { t: "item", en: "A man is having a fit on the floor. What do you put under his head?", pcm: "One man dey shake for ground. Wetin you go put under im head?",
        o: [["shirt", "A folded wrapper, jacket or bag", "Wrapper, jacket or bag wey you fold", 1], ["utensils", "A spoon to put in his mouth", "Spoon, put am for im mouth"], ["salad", "An onion to wake him up", "Onion, make e wake"], ["glass-water", "Water on his face", "Water for im face"]],
        g: [{ p: "seizure", s: ["head"], d: [0, 2, 3] }] },
      { t: "watch", anim: "after", g: [{ p: "seizure", s: ["after", "stay"] }] },
      { t: "mcq", q: "se-after" }, { t: "mcq", q: "se-call" }, { t: "mcq", q: "se-fever" },
    ],
  },
  {
    id: "cpr", color: "#d92d3a", icon: "heart-pulse", badgeIcon: "heart-handshake",
    badge: { en: ["CPR Hero", "Pushes hard and fast to keep blood moving"], pcm: ["CPR Hero", "Fit push chest hard and fast make blood dey waka"] },
    l1: [
      { t: "watch", anim: "cpr", g: [{ p: "cpr-adult", s: ["push", "rate"] }] },
      { t: "mcq", q: "cpr-gasp" }, { t: "mcq", q: "cpr-surface" }, { t: "mcq", q: "cpr-hands" },
      { t: "order", p: "cpr-adult", s: ["check", "call", "position", "push"] },
    ],
    l2: [
      { t: "tap", view: "front", target: "chest", en: "Where do your hands go for chest pushes?", pcm: "Where your hand go dey when you dey push chest?", g: [{ p: "cpr-adult", s: ["push"] }] },
      { t: "item", en: "She collapsed on a soft bed and isn't breathing. Where do you do CPR?", pcm: "She fall for soft bed and she no dey breathe. Where you go do CPR?",
        o: [["door-open", "On the floor, or a door slid under her", "For ground, or door wey you slide under her", 1], ["bed", "Stay on the soft bed", "Leave am for the soft bed"], ["sofa", "Move her to the sofa", "Carry am go sofa"], ["armchair", "Sit her up in a chair", "Make she sidon for chair"]],
        g: [{ p: "cpr-adult", s: ["position"], d: [2, 3] }] },
      { t: "mcq", q: "cpr-rate" }, { t: "mcq", q: "cpr-breaths" }, { t: "mcq", q: "cpr-swap" }, { t: "mcq", q: "cpr-baby" },
    ],
  },
];

export const UNITS: Unit[] = U.map((u) => ({ ...u, lesson: D.L.find((l) => l.id === u.id) as LessonMeta }));

export const MILESTONES: { id: string; icon: string; en: [string, string]; pcm: [string, string] }[] = [
  { id: "first", icon: "sparkles", en: ["First steps", "Finish your first lesson"], pcm: ["First step", "Finish your first lesson"] },
  { id: "perfect", icon: "target", en: ["Perfect lesson", "A lesson with no mistakes"], pcm: ["No mistake", "One lesson without mistake"] },
  { id: "drill", icon: "timer", en: ["Cool head", "Every answer right in a scene drill"], pcm: ["Cool head", "All correct for quick-quick drill"] },
  { id: "review", icon: "rotate-ccw", en: ["Memory keeper", "Finish your first 7-day review"], pcm: ["Memory keeper", "Finish your first 7-day review"] },
  { id: "streak3", icon: "flame", en: ["3 day streak", "Learn 3 days in a row"], pcm: ["3 day streak", "Learn 3 days back to back"] },
  { id: "streak7", icon: "flame", en: ["7 day streak", "Learn every day for a week"], pcm: ["7 day streak", "Learn every day for one week"] },
  { id: "streak30", icon: "crown", en: ["30 day streak", "A month of daily practice"], pcm: ["30 day streak", "One month of everyday practice"] },
  { id: "xp100", icon: "zap", en: ["100 XP", "Earn 100 XP"], pcm: ["100 XP", "Collect 100 XP"] },
  { id: "xp500", icon: "gem", en: ["500 XP", "Earn 500 XP"], pcm: ["500 XP", "Collect 500 XP"] },
  { id: "pidgin", icon: "languages", en: ["Pidgin power", "Finish a lesson in Pidgin"], pcm: ["Pidgin power", "Finish one lesson for Pidgin"] },
  { id: "grad", icon: "award", en: ["FREX Graduate", "Earn all 6 technique badges"], pcm: ["FREX Graduate", "Collect all 6 technique badge"] },
];

/** Tap-the-spot targets, in the body drawing's units. */
export const TARGETS: Record<Target, { x: number; y: number; r: number }> = {
  head: { x: 100, y: 42, r: 30 },
  chest: { x: 100, y: 116, r: 20 },
  navel: { x: 100, y: 156, r: 17 },
  blades: { x: 100, y: 106, r: 20 },
  wound: { x: 96, y: 160, r: 22 },
};


export interface Guide {
  title: string;
  steps: { text: string; imp: string | null }[];
  donts: string[];
  call: string[];
}

export function resolve(refs: Ref[], lang: Lang): Guide[] {
  return refs
    .filter((r) => D.P[r.p])
    .map((r) => {
      const p = D.P[r.p];
      return {
        title: pick(p.t, lang),
        steps: (r.s ?? []).filter((id) => p.s[id]).map((id) => ({ text: pick(p.s[id].x, lang), imp: p.s[id].i ? pick(p.s[id].i as Pair, lang) : null })),
        donts: (r.d ?? []).filter((i) => p.d[i]).map((i) => pick(p.d[i], lang)),
        call: r.c ? p.c.map((c) => pick(c, lang)) : [],
      };
    });
}

export const mcqRefs = (qid: string): Ref[] => D.Q[qid].g.map((g) => ({ p: g.protocol, s: g.steps, d: g.donts, c: g.callNowIf }));

export const shuffle = <T,>(a: T[]): T[] => {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

export const firstSentence = (s: string) => s.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? s;
