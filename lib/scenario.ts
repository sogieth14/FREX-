/**
 * The one scenario FREX does end to end: someone has collapsed.
 * Based on the lay-rescuer adult basic life support sequence (ILCOR / Red
 * Cross / Resuscitation Council): danger, response, call for help, check
 * breathing, hands-only CPR. Written to be spoken aloud.
 *
 * The same script drives the real emergency flow and practice mode.
 */

export type StepId =
  | "safety"
  | "response"
  | "responsive"
  | "call"
  | "breathing"
  | "hands"
  | "cpr"
  | "recovery"
  | "handover";

export interface StepOption {
  label: string;
  /** Spoken words that pick this option. Matched as whole words. */
  voice: string[];
  next: StepId | "done";
  tone?: "primary" | "danger" | "neutral";
  /** Side effect the flow performs when chosen. */
  effect?: "call767" | "call112" | "raiseAlert" | "startCpr" | "stopCpr";
}

export type StepIcon = "safety" | "response" | "comfort" | "call" | "breathing" | "hands" | "cpr" | "recovery" | "done";

export interface Step {
  id: StepId;
  title: string;
  /** What FREX says out loud. */
  say: string;
  /** Short lines shown under the title. */
  points: string[];
  icon: StepIcon;
  /** Seconds to count down on screen (breathing check). */
  timer?: number;
  options: StepOption[];
  practiceTip?: string;
}

export const STEPS: Record<StepId, Step> = {
  safety: {
    id: "safety",
    title: "Is it safe to go closer?",
    icon: "safety",
    say: "Stay calm, I will guide you. First, look around. Is it safe to go closer? Watch for traffic, fire, or electric wires. Say yes when it is safe.",
    points: ["Look for traffic, fire, wires, or a crowd pushing in.", "If it is not safe, stay back and call 767."],
    options: [
      { label: "Yes, it is safe", voice: ["yes", "safe", "okay", "ok", "yeah"], next: "response", tone: "primary" },
      { label: "Not safe: call 767", voice: ["not safe", "danger", "no"], next: "call", tone: "danger", effect: "call767" },
    ],
    practiceTip: "Real rescuers get hurt when they skip this. Two seconds of looking is enough.",
  },
  response: {
    id: "response",
    title: "Do they respond?",
    icon: "response",
    say: "Kneel beside them. Tap both shoulders firmly and shout: are you okay? Do they answer or move? Say yes or no.",
    points: ["Tap both shoulders firmly.", "Shout: \"Are you okay?\"", "Watch for any answer, movement, or eye opening."],
    options: [
      { label: "No response", voice: ["no", "nothing", "not responding", "no response", "unresponsive"], next: "call", tone: "danger", effect: "raiseAlert" },
      { label: "Yes, they respond", voice: ["yes", "responding", "awake", "talking", "moving"], next: "responsive", tone: "neutral" },
    ],
  },
  responsive: {
    id: "responsive",
    title: "Stay with them",
    icon: "comfort",
    say: "Good. Keep them still and talk to them. Ask what happened and if they have pain. If they seem very unwell, call 767. If they stop responding, tell me.",
    points: ["Keep them still and comfortable.", "Ask what happened and where it hurts.", "Call 767 if they have chest pain, trouble breathing, or seem confused."],
    options: [
      { label: "They stopped responding", voice: ["stopped", "unresponsive", "not responding", "collapsed"], next: "call", tone: "danger", effect: "raiseAlert" },
      { label: "Call 767 for them", voice: ["call", "ambulance"], next: "responsive", tone: "neutral", effect: "call767" },
      { label: "They are okay now", voice: ["okay", "fine", "better", "done"], next: "handover", tone: "primary" },
    ],
  },
  call: {
    id: "call",
    title: "Call 767 now",
    icon: "call",
    say: "Call the ambulance now on 767, and put the phone on speaker. If someone is near you, point at them and tell them to call. I have also alerted the nearest FREX responders. Say done when the call is made.",
    points: [
      "Tap the big red button to call 767 (Lagos ambulance). 112 also works.",
      "Put the phone on speaker and keep it next to you.",
      "FREX is alerting the 3 nearest trained volunteers.",
    ],
    options: [
      { label: "Done: help is being called", voice: ["done", "called", "calling", "someone", "next", "ok", "okay"], next: "breathing", tone: "primary" },
    ],
    practiceTip: "In Lagos, 767 is the LASAMBUS ambulance line and 112 is the national emergency number. Save both in your phone today.",
  },
  breathing: {
    id: "breathing",
    title: "Are they breathing normally?",
    icon: "breathing",
    say: "Tilt the head back and lift the chin. Look at the chest, and listen at the mouth, for up to 10 seconds. Are they breathing normally? Gasping does not count. Say breathing, or not breathing.",
    points: ["Tilt the head back, lift the chin.", "Look, listen and feel for up to 10 seconds.", "Gasping or noisy, rare breaths are NOT normal breathing."],
    timer: 10,
    options: [
      { label: "Not breathing / only gasping", voice: ["not breathing", "no", "gasping", "nothing", "not"], next: "hands", tone: "danger" },
      { label: "Breathing normally", voice: ["breathing", "yes", "breathing normally"], next: "recovery", tone: "neutral" },
    ],
    practiceTip: "Gasping in the first minutes after a collapse is very common and tricks people. If unsure, start CPR.",
  },
  hands: {
    id: "hands",
    title: "Hands in the centre of the chest",
    icon: "hands",
    say: "Start CPR. Put the heel of one hand in the centre of the chest, put your other hand on top, and lock your elbows. Shoulders right above your hands. Say start when ready.",
    points: ["Heel of one hand in the centre of the chest.", "Other hand on top, fingers locked.", "Arms straight, shoulders above your hands."],
    options: [
      { label: "Start CPR", voice: ["start", "ready", "go", "yes", "ok", "okay"], next: "cpr", tone: "danger", effect: "startCpr" },
    ],
    practiceTip: "Practise on a firm cushion or a folded towel on the floor, never on a person.",
  },
  cpr: {
    id: "cpr",
    title: "Push hard and fast",
    icon: "cpr",
    say: "Push down hard, about five centimetres, and let the chest come back up. Follow my beat. Do not stop.",
    points: ["Push to the beat: about 2 per second.", "Down 5 to 6 cm, then let the chest rise.", "Do not stop until help takes over or they breathe normally."],
    options: [
      { label: "They are breathing now", voice: ["breathing", "awake", "moving"], next: "recovery", tone: "neutral", effect: "stopCpr" },
      { label: "Help has arrived", voice: ["arrived", "ambulance is here", "help is here", "paramedic"], next: "handover", tone: "primary", effect: "stopCpr" },
    ],
  },
  recovery: {
    id: "recovery",
    title: "Recovery position",
    icon: "recovery",
    say: "Roll them onto their side, with the top knee bent and the head tilted back so the airway stays open. Keep checking their breathing. If it stops, tell me and start CPR again.",
    points: ["Roll them onto their side.", "Bend the top knee to stop them rolling.", "Tilt the head back. Keep checking breathing."],
    options: [
      { label: "Breathing stopped: CPR", voice: ["stopped", "not breathing", "cpr"], next: "hands", tone: "danger" },
      { label: "Help has arrived", voice: ["arrived", "help", "ambulance", "done"], next: "handover", tone: "primary" },
    ],
  },
  handover: {
    id: "handover",
    title: "Hand over to help",
    icon: "done",
    say: "Well done. You did the right thing. Show this summary to the paramedic or responder.",
    points: ["Show the summary below to the paramedic.", "Wash your hands. It is normal to feel shaken: talk to someone."],
    options: [{ label: "Finish", voice: ["finish", "done", "end"], next: "done", tone: "primary" }],
  },
};

export const FIRST_STEP: StepId = "safety";
export const MAIN_PATH: StepId[] = ["safety", "response", "call", "breathing", "hands", "cpr", "handover"];

/** CPR beat: 110 compressions a minute, in the 100-120 target band. */
export const CPR_BPM = 110;
export const CPR_TARGET = { min: 100, max: 120 } as const;

/** Spoken coaching during CPR, by seconds since start. Repeats every 2 minutes. */
export const CPR_PROMPTS: { at: number; text: string }[] = [
  { at: 15, text: "Good. Push hard and fast. Let the chest come back up." },
  { at: 35, text: "You are doing well. Keep going." },
  { at: 60, text: "One minute. Keep your arms straight." },
  { at: 90, text: "Stay with the beat. Help is coming." },
  { at: 118, text: "Two minutes. If someone can take over, swap now. Don't stop for more than a few seconds." },
];

/** Matches a spoken phrase against an option's keywords (whole words, longest first). */
export function matchOption(heard: string, options: StepOption[]): StepOption | null {
  const text = ` ${heard.toLowerCase().replace(/[^a-z0-9' ]/g, " ").replace(/\s+/g, " ")} `;
  let best: { option: StepOption; length: number } | null = null;
  for (const option of options) {
    for (const word of option.voice) {
      if (text.includes(` ${word.toLowerCase()} `) && (!best || word.length > best.length)) {
        best = { option, length: word.length };
      }
    }
  }
  return best?.option ?? null;
}

export const QUIZ = [
  {
    q: "Someone collapses at a bus stop. What do you do first?",
    options: ["Start CPR straight away", "Check that it is safe to go closer", "Give them water"],
    answer: 1,
    why: "Check for danger first: traffic, fire, wires. You cannot help if you get hurt.",
  },
  {
    q: "They are not responding. When do you call 767?",
    options: ["Straight away, before checking breathing", "After 10 minutes of CPR", "Only if they start bleeding"],
    answer: 0,
    why: "Call early, on speaker. The sooner the ambulance leaves, the better the chances.",
  },
  {
    q: "They are making rare, noisy gasps. Is that normal breathing?",
    options: ["Yes, leave them", "No, start CPR"],
    answer: 1,
    why: "Gasping is common in cardiac arrest and is not normal breathing. Start CPR.",
  },
  {
    q: "How fast should you push?",
    options: ["About 1 push every 2 seconds", "About 2 pushes every second", "As fast as you possibly can"],
    answer: 1,
    why: "100 to 120 a minute: about 2 a second. FREX plays the beat for you.",
  },
  {
    q: "Do you have to give mouth-to-mouth breaths?",
    options: ["Yes, always", "No, hands-only CPR is fine for untrained helpers"],
    answer: 1,
    why: "Hands-only CPR is recommended for untrained bystanders and is much better than doing nothing.",
  },
];
