/**
 * FREX's on-device first-aid library. Everything here works offline.
 *
 * Content follows standard lay first-aid guidance (IFRC / Red Cross First Aid
 * Guidelines, WHO Basic Emergency Care, ILCOR resuscitation consensus). No
 * figures here are invented: the only numbers are the standard ones those
 * guidelines give (compression rate and depth, 20 minutes of cooling, 5 back
 * blows and 5 abdominal thrusts).
 *
 * The AI picks a clip id for each step it writes; when there is no AI answer
 * the same steps come from CONDITIONS below.
 */

export const CLIP_IDS = [
  "safety",
  "call",
  "breathing",
  "cpr",
  "recovery",
  "bleeding",
  "fracture",
  "burn",
  "choking",
  "shock",
  "spine",
  "seizure",
  "stay",
] as const;
export type ClipId = (typeof CLIP_IDS)[number];

export interface Clip {
  id: ClipId;
  title: string;
  /** Silent captions that cycle under the animation, about 2.5 s each. */
  captions: string[];
}

export const CLIPS: Record<ClipId, Clip> = {
  safety: { id: "safety", title: "Make it safe", captions: ["Look around first", "Traffic, fire, wires, crowd?", "Only go in if it is safe"] },
  call: { id: "call", title: "Call for help", captions: ["Call 767 or 112", "Say where you are", "Put the phone on speaker"] },
  breathing: { id: "breathing", title: "Check breathing", captions: ["Tilt the head back", "Lift the chin", "Look at the chest for 10 seconds"] },
  cpr: { id: "cpr", title: "Hands-only CPR", captions: ["Heel of hand, centre of chest", "Push down 5 to 6 cm", "100 to 120 a minute", "Do not stop"] },
  recovery: { id: "recovery", title: "Recovery position", captions: ["Breathing but not awake", "Roll them onto their side", "Tilt the head back to keep the airway open"] },
  bleeding: { id: "bleeding", title: "Stop the bleeding", captions: ["Press hard on the wound", "Use a cloth or your hand", "Do not lift to look", "Bleeds through? Add more on top"] },
  fracture: { id: "fracture", title: "Broken bone", captions: ["Do not straighten it", "Keep it still", "Support it with rolled cloth"] },
  burn: { id: "burn", title: "Cool the burn", captions: ["Cool running water", "Keep cooling for 20 minutes", "Then cover with clean plastic"] },
  choking: { id: "choking", title: "Choking", captions: ["Lean them forward", "5 firm back blows", "Then 5 abdominal thrusts", "Repeat until it comes out"] },
  shock: { id: "shock", title: "Keep them warm", captions: ["Lay them down", "Cover them to keep warm", "Talk to them calmly"] },
  spine: { id: "spine", title: "Head or neck injury", captions: ["Do not move them", "Hold the head still", "Unless they are in danger"] },
  seizure: { id: "seizure", title: "Seizure", captions: ["Clear the space", "Cushion the head", "Do not hold them down", "Nothing in the mouth"] },
  stay: { id: "stay", title: "Stay with them", captions: ["Stay until help arrives", "Keep checking breathing", "Not breathing? Start CPR"] },
};

export const isClipId = (v: unknown): v is ClipId => typeof v === "string" && (CLIP_IDS as readonly string[]).includes(v);

export interface AidStep {
  /** One short sentence, shown huge. */
  text: string;
  /** One smaller line of detail. */
  detail?: string;
  clip: ClipId;
}

export const CONDITION_IDS = [
  "not_breathing",
  "unconscious",
  "bleeding",
  "choking",
  "head_neck",
  "burn",
  "fracture",
  "seizure",
] as const;
export type ConditionId = (typeof CONDITION_IDS)[number];

export interface Condition {
  id: ConditionId;
  label: string;
  hint: string;
  /** Lower comes first when several are picked. */
  priority: number;
  call: boolean;
  steps: AidStep[];
}

const SAFE: AidStep = { text: "Check it is safe to help.", detail: "Watch for traffic, fire, wires or falling things.", clip: "safety" };
const CALL: AidStep = { text: "Call 767 or 112 now.", detail: "Say where you are. Put the phone on speaker.", clip: "call" };
const STAY: AidStep = { text: "Stay with them until help arrives.", detail: "Keep checking they are breathing.", clip: "stay" };

export const CONDITIONS: Record<ConditionId, Condition> = {
  not_breathing: {
    id: "not_breathing",
    label: "Not breathing",
    hint: "Not awake, not breathing normally",
    priority: 1,
    call: true,
    steps: [
      SAFE,
      CALL,
      { text: "Check if they are breathing.", detail: "Tilt the head back, lift the chin, look for 10 seconds.", clip: "breathing" },
      { text: "Push hard and fast on the chest.", detail: "Centre of the chest, 5 to 6 cm deep, about 2 pushes a second.", clip: "cpr" },
      { text: "Do not stop pushing.", detail: "Swap with someone every 2 minutes if you can.", clip: "cpr" },
    ],
  },
  choking: {
    id: "choking",
    label: "Choking",
    hint: "Can't breathe, cough or speak",
    priority: 2,
    call: true,
    steps: [
      { text: "Give 5 firm back blows.", detail: "Lean them forward. Hit between the shoulder blades.", clip: "choking" },
      { text: "Then give 5 abdominal thrusts.", detail: "Fist above the navel, pull in and up. Repeat both.", clip: "choking" },
      CALL,
      { text: "If they collapse, start CPR.", detail: "Push hard and fast in the centre of the chest.", clip: "cpr" },
    ],
  },
  bleeding: {
    id: "bleeding",
    label: "Heavy bleeding",
    hint: "Blood flowing or spurting",
    priority: 3,
    call: true,
    steps: [
      SAFE,
      { text: "Press hard on the wound.", detail: "Use a clean cloth or your hand. Do not lift to look.", clip: "bleeding" },
      CALL,
      { text: "Keep pressing. Add cloth on top.", detail: "If blood soaks through, do not remove the first cloth.", clip: "bleeding" },
      { text: "Lay them down and keep them warm.", detail: "Talk to them calmly.", clip: "shock" },
    ],
  },
  unconscious: {
    id: "unconscious",
    label: "Not awake, breathing",
    hint: "Won't wake up but is breathing",
    priority: 4,
    call: true,
    steps: [
      SAFE,
      CALL,
      { text: "Roll them onto their side.", detail: "Tilt the head back so the airway stays open.", clip: "recovery" },
      STAY,
    ],
  },
  head_neck: {
    id: "head_neck",
    label: "Head or neck injury",
    hint: "A fall, crash or hit to the head",
    priority: 5,
    call: true,
    steps: [
      SAFE,
      CALL,
      { text: "Do not move them.", detail: "Hold the head still, in line with the body, unless they are in danger.", clip: "spine" },
      STAY,
    ],
  },
  burn: {
    id: "burn",
    label: "Burn",
    hint: "Fire, hot liquid, chemicals",
    priority: 6,
    call: true,
    steps: [
      SAFE,
      { text: "Cool the burn with running water.", detail: "Keep cooling for 20 minutes. No ice, oil or toothpaste.", clip: "burn" },
      { text: "Take off rings and tight clothes nearby.", detail: "Leave anything stuck to the skin.", clip: "burn" },
      { text: "Cover it loosely with clean plastic.", detail: "Cling film or a clean plastic bag.", clip: "burn" },
      CALL,
    ],
  },
  fracture: {
    id: "fracture",
    label: "Broken bone",
    hint: "Bent limb, swelling, can't move it",
    priority: 7,
    call: false,
    steps: [
      SAFE,
      { text: "Do not straighten it.", detail: "Keep the injured part still, as you found it.", clip: "fracture" },
      { text: "Support it with rolled cloth.", detail: "Pad around it so it cannot move.", clip: "fracture" },
      CALL,
      { text: "Keep them still and warm.", detail: "Talk to them calmly.", clip: "shock" },
    ],
  },
  seizure: {
    id: "seizure",
    label: "Seizure",
    hint: "Shaking, jerking, not responding",
    priority: 8,
    call: true,
    steps: [
      { text: "Clear the space around them.", detail: "Move hard or sharp things away.", clip: "seizure" },
      { text: "Cushion their head. Do not hold them down.", detail: "Put nothing in their mouth.", clip: "seizure" },
      CALL,
      { text: "When it stops, roll them onto their side.", detail: "Stay with them until they are fully awake.", clip: "recovery" },
    ],
  },
};

/**
 * Steps for everything the bystander ticked, most urgent first. Shared steps
 * (make it safe, call) appear once; CPR beats everything else.
 */
export function planFor(ids: ConditionId[]): AidStep[] {
  const picked = [...new Set(ids)].map((id) => CONDITIONS[id]).sort((a, b) => a.priority - b.priority);
  if (!picked.length) return [SAFE, CALL, STAY];
  const seen = new Set<string>();
  const out: AidStep[] = [];
  for (const c of picked) {
    for (const step of c.steps) {
      // One "keep them warm" step is enough, whatever the injuries.
      const key = step.clip === "shock" ? "clip:shock" : step.text;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(step);
    }
  }
  // Calling help always comes before the slow steps (splints, covering burns).
  const callAt = out.indexOf(CALL);
  if (callAt > 2) {
    out.splice(callAt, 1);
    out.splice(out[0] === SAFE ? 1 : 0, 0, CALL);
  }
  if (!out.includes(STAY)) out.push(STAY);
  return out;
}

export function sosMessage(input: { name?: string; condition?: string; lat?: number; lng?: number; accuracy?: number }) {
  const who = input.name?.trim() ? `${input.name.trim()} (via FREX)` : "FREX";
  const where =
    input.lat !== undefined && input.lng !== undefined
      ? `Location: https://maps.google.com/?q=${input.lat.toFixed(5)},${input.lng.toFixed(5)}${input.accuracy ? ` (within ${Math.round(input.accuracy)} m)` : ""}`
      : "Location not available yet. Call me.";
  const what = input.condition?.trim() ? ` ${input.condition.trim()}` : "";
  return `SOS from ${who}: emergency happening now.${what} ${where} Please call 767 or 112 and come or call me.`;
}

/** An sms: link that opens the phone's messaging app, pre-filled. Works with no data. */
export function smsLink(phones: string[], body: string) {
  const to = phones.map((p) => p.replace(/[^\d+]/g, "")).filter(Boolean).join(",");
  return `sms:${to}?&body=${encodeURIComponent(body)}`;
}

/**
 * Typed description to conditions, on the phone, with no data. English plus
 * common Nigerian Pidgin phrasing. Generous on purpose: a wrong extra tick only
 * adds steps, a missed one could leave someone without help.
 */
const MATCHERS: Record<ConditionId, RegExp> = {
  not_breathing: /not breath|no breath|stopped breath|isn'?t breathing|not breating|no dey breathe|no fit breathe|no pulse|heart (stop|attack)|cardiac|turn(ed|ing)? blue|lifeless|dead|collaps|cpr/i,
  unconscious: /unconscious|passed out|pass out|faint|won'?t wake|not waking|not respond|unresponsive|knocked out|no dey wake|no dey answer|blackout|black out/i,
  bleeding: /bleed|blood|cut|stab|wound|gash|bullet|shot|machete|knife|glass|deep cut|e dey bleed|plenty blood/i,
  choking: /chok|can'?t breathe|cannot breathe|something (in|stuck in) (his|her|their)? ?throat|swallow|hold(ing)? (his|her|their)? ?throat|food stuck|fish bone|chocking/i,
  head_neck: /head|neck|spine|back injur|fell from|fall from|fell off|crash|accident|okada|keke|danfo|hit by|knocked down|motorbike|car hit|pedestrian/i,
  burn: /burn|fire|scald|hot water|hot oil|boiling|flame|electric|shock|acid|chemical|gas explo|explosion|e burn/i,
  fracture: /broke|broken|fractur|bone|bent|twisted|dislocat|crack|can'?t move (his|her|their|my)? ?(leg|arm|hand)|swollen (leg|arm|ankle|wrist)|leg (is )?(broken|bent|twisted)|arm (is )?(broken|bent|twisted)/i,
  seizure: /seiz|\bfitting\b|having a fit|convuls|shaking|jerking|epilep|foam(ing)? (at|for) (the )?mouth/i,
};

export function matchConditions(text: string): ConditionId[] {
  const t = text.trim();
  if (!t) return [];
  const hits = CONDITION_IDS.filter((id) => MATCHERS[id].test(t));
  // "Can't breathe" while awake is choking, not cardiac arrest.
  if (hits.includes("choking") && hits.includes("not_breathing") && !/collaps|unconscious|cpr|no pulse|heart/i.test(t)) {
    return hits.filter((id) => id !== "not_breathing");
  }
  return hits;
}