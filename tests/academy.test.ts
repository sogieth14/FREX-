import { describe, expect, it } from "vitest";
import { D, FRAMES, UNITS, mcqRefs, resolve } from "@/lib/academy/course";
import { HEART_MS, addDays, buildLesson, dayStr, finishLesson, fresh, isOpen, lessonKeys, lessonXp, loseHeart, tick } from "@/lib/academy/state";
import { UNIT_FOR_CONDITION } from "@/lib/academy/links";
import { CONDITION_IDS } from "@/lib/first-aid";

describe("academy course data", () => {
  it("every exercise points at real questions, protocols and steps", () => {
    for (const u of UNITS) {
      expect(u.lesson, u.id).toBeTruthy();
      for (const e of [...u.l1, ...u.l2]) {
        if (e.t === "mcq") expect(D.Q[e.q], e.q).toBeTruthy();
        if (e.t === "order") for (const s of e.s) expect(D.P[e.p].s[s], `${e.p}.${s}`).toBeTruthy();
        if (e.t === "item") expect(e.o.filter((o) => o[3]).length).toBe(1);
        if (e.t === "item" || e.t === "tap" || e.t === "watch")
          for (const g of e.g) for (const s of g.s ?? []) expect(D.P[g.p]?.s[s], `${g.p}.${s}`).toBeTruthy();
      }
      for (const q of u.lesson.q) expect(resolve(mcqRefs(q), "pcm").length).toBeGreaterThan(0);
    }
    for (const frames of Object.values(FRAMES)) for (const f of frames) for (const s of f.s) expect(D.P[f.p].s[s]).toBeTruthy();
  });
  it("maps every FREX condition to a unit", () => {
    for (const id of CONDITION_IDS) expect(UNITS.some((u) => u.id === UNIT_FOR_CONDITION[id]), id).toBe(true);
  });
});

describe("academy progress", () => {
  it("unlocks lessons in order", () => {
    const s = fresh();
    expect(isOpen(s, lessonKeys[0])).toBe(true);
    expect(isOpen(s, lessonKeys[1])).toBe(false);
    expect(isOpen(s, "cpr:1")).toBe(true);
    expect(isOpen(s, "cpr:2")).toBe(false);
    finishLesson(s, UNITS[0], 1, 40, 4, 0, "en");
    expect(isOpen(s, lessonKeys[1])).toBe(true);
  });
  it("awards XP, a streak, badges and a 7-day review", () => {
    const s = fresh();
    tick(s);
    const ex = buildLesson(s, UNITS[0], 1);
    expect(lessonXp(ex)).toBe(4 * 10 + 5);
    const r = finishLesson(s, UNITS[0], 1, 40, 4, 0, "pcm");
    expect(r.xp).toBe(40 + 5 + 5);
    expect(r.perfect).toBe(true);
    expect(s.streak).toBe(1);
    expect(r.newBadges.map((b) => b.id)).toEqual(expect.arrayContaining(["first", "perfect", "pidgin"]));
    expect(s.reviews["road-crash"].due).toBe(addDays(dayStr(s), 7));
    const again = finishLesson(s, UNITS[0], 1, 40, 4, 1, "en");
    expect(again.xp).toBe(5);
    expect(s.streak).toBe(1);
  });
  it("breaks the streak after a missed day and refills hearts over time", () => {
    const s = fresh();
    finishLesson(s, UNITS[0], 1, 10, 1, 0, "en");
    s.offset = 2;
    expect(tick(s)).toBe(true);
    expect(s.streak).toBe(0);
    const t0 = Date.now();
    loseHeart(s, t0);
    loseHeart(s, t0);
    expect(s.hearts).toBe(3);
    tick(s, t0 + HEART_MS + 1000);
    expect(s.hearts).toBe(4);
  });
  it("builds a timed drill from the unit's questions", () => {
    const ex = buildLesson(fresh(), UNITS[5], 3);
    expect(ex.length).toBe(6);
    expect(ex.every((e) => e.t === "mcq" && e.timed === 25)).toBe(true);
  });
});
