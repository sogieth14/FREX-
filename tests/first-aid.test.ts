import { describe, expect, it } from "vitest";
import { CLIPS, CLIP_IDS, CONDITIONS, CONDITION_IDS, matchConditions, planFor, smsLink, sosMessage } from "@/lib/first-aid";

describe("first-aid library", () => {
  it("every clip id has captions and every step points at a real clip", () => {
    for (const id of CLIP_IDS) expect(CLIPS[id].captions.length).toBeGreaterThan(0);
    for (const id of CONDITION_IDS) for (const s of CONDITIONS[id].steps) expect(CLIP_IDS).toContain(s.clip);
  });

  it("puts the life threat first when injuries are combined", () => {
    const plan = planFor(["fracture", "bleeding"]);
    const firstBleed = plan.findIndex((s) => s.clip === "bleeding");
    const firstFracture = plan.findIndex((s) => s.clip === "fracture");
    expect(firstBleed).toBeGreaterThan(-1);
    expect(firstBleed).toBeLessThan(firstFracture);
    expect(plan[0].clip).toBe("safety");
  });

  it("CPR beats everything and shared steps appear once", () => {
    const plan = planFor(["burn", "not_breathing", "bleeding"]);
    expect(plan.findIndex((s) => s.clip === "cpr")).toBeLessThan(plan.findIndex((s) => s.clip === "bleeding"));
    expect(plan.filter((s) => s.clip === "call")).toHaveLength(1);
    expect(plan.filter((s) => s.clip === "safety")).toHaveLength(1);
  });

  it("calls for help early, before slow steps", () => {
    const plan = planFor(["burn"]);
    expect(plan.findIndex((s) => s.clip === "call")).toBeLessThanOrEqual(1);
  });

  it("gives general steps when nothing is picked", () => {
    expect(planFor([]).map((s) => s.clip)).toEqual(["safety", "call", "stay"]);
  });

  it("matches typed descriptions on the phone, including Pidgin", () => {
    expect(matchConditions("he is bleeding a lot from his leg and the bone is broken")).toEqual(expect.arrayContaining(["bleeding", "fracture"]));
    expect(matchConditions("e no dey breathe, he collapsed")).toContain("not_breathing");
    expect(matchConditions("my baby is choking, can't breathe")).toEqual(["choking"]);
    expect(matchConditions("hot oil burn her hand")).toEqual(["burn"]);
    expect(matchConditions("okada crash, he fell on his head")).toContain("head_neck");
    expect(matchConditions("she is fitting and jerking")).toContain("seizure");
    expect(matchConditions("bleeding from the arm")).not.toContain("fracture");
    expect(matchConditions("")).toEqual([]);
  });

  it("builds an SOS text with a map link and an sms: link", () => {
    const body = sosMessage({ name: "Ada", condition: "Heavy bleeding", lat: 6.50951, lng: 3.37112, accuracy: 12.4 });
    expect(body).toContain("https://maps.google.com/?q=6.50951,3.37112");
    expect(body).toContain("within 12 m");
    expect(body).toContain("767");
    const link = smsLink(["0803 123 4567", "+234 805-000-0000"], body);
    expect(link.startsWith("sms:08031234567,+2348050000000?&body=")).toBe(true);
    expect(decodeURIComponent(link.split("body=")[1])).toBe(body);
  });
});
