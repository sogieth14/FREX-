import { CPR_PROMPTS, QUIZ, STEPS, type StepId } from "@/lib/scenario";
import { DEFAULT_ANSWER, DEMO_ANSWERS } from "@/lib/demo-answers";
import { DEMO_CASES, GENERAL_CASE } from "@/lib/demo-cases";

/**
 * Every fixed line FREX says out loud, with the file name a human recording
 * of it should have. Drop recordings into public/voice/ named <id>.mp3
 * (.m4a, .wav and .ogg also work). FREX plays the recording when it exists
 * and falls back to the browser voice only for lines nobody has recorded yet,
 * plus AI answers, which are different every time.
 */

export interface VoiceLine {
  id: string;
  text: string;
  group: VoiceGroup;
}

export type VoiceGroup =
  | "1. Collapse scenario (core)"
  | "2. CPR coaching"
  | "3. Practice mode"
  | "4. Ask FREX answers"
  | "5. Responder"
  | "6. Other emergencies";

/** Fixed lines used by components. Keep the text here so the recording list stays in step with the app. */
export const LINES = {
  volunteerComing: "Good news. A FREX volunteer has accepted and is on the way. Keep going.",
  askFailed: "I could not answer that right now. Keep following the step on screen.",
  responderAlert: "Emergency nearby. Someone has collapsed. Say accept, or decline.",
  responderAccepted: "Accepted. Directions are on screen. The bystander is doing CPR.",
  callNow: "Call 767 or 112 now.",
  rhythmFaster: "Faster",
  rhythmSlower: "Slow down a little",
  rhythmGood: "Good rhythm",
  voiceTest: "This is how FREX sounds. Push hard and fast in the centre of the chest.",
} as const;

const STEP_ORDER: StepId[] = ["safety", "response", "responsive", "call", "breathing", "hands", "cpr", "recovery", "handover"];

function build(): VoiceLine[] {
  const lines: VoiceLine[] = [];
  const add = (id: string, text: string, group: VoiceGroup) => lines.push({ id, text, group });

  STEP_ORDER.forEach((id, i) => add(`step-${String(i + 1).padStart(2, "0")}-${id}`, STEPS[id].say, "1. Collapse scenario (core)"));
  add("volunteer-coming", LINES.volunteerComing, "1. Collapse scenario (core)");

  CPR_PROMPTS.forEach((p, i) => add(`cpr-${i + 1}`, p.text, "2. CPR coaching"));

  add("rhythm-faster", LINES.rhythmFaster, "3. Practice mode");
  add("rhythm-slower", LINES.rhythmSlower, "3. Practice mode");
  add("rhythm-good", LINES.rhythmGood, "3. Practice mode");
  QUIZ.forEach((q, i) => add(`quiz-${i + 1}`, q.why, "3. Practice mode"));

  DEMO_ANSWERS.forEach((a) => add(`answer-${a.id}`, a.answer, "4. Ask FREX answers"));
  add("answer-default", DEFAULT_ANSWER, "4. Ask FREX answers");
  add("answer-failed", LINES.askFailed, "4. Ask FREX answers");

  add("responder-alert", LINES.responderAlert, "5. Responder");
  add("responder-accepted", LINES.responderAccepted, "5. Responder");

  add("call-now", LINES.callNow, "6. Other emergencies");
  for (const c of [...DEMO_CASES, GENERAL_CASE]) {
    add(`guide-${c.id}-0`, c.condition, "6. Other emergencies");
    c.instructions.forEach((text, i) => add(`guide-${c.id}-${i + 1}`, text, "6. Other emergencies"));
  }
  add("voice-test", LINES.voiceTest, "6. Other emergencies");
  return lines;
}

export const VOICE_LINES: VoiceLine[] = build();

const BY_TEXT = new Map<string, string>();
for (const line of VOICE_LINES) {
  const key = normalise(line.text);
  if (!BY_TEXT.has(key)) BY_TEXT.set(key, line.id);
}

function normalise(text: string) {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/** The recording id for a line FREX is about to say, if it is a fixed line. */
export function voiceIdFor(text: string): string | null {
  return BY_TEXT.get(normalise(text)) ?? null;
}

export const VOICE_EXTENSIONS = ["mp3", "m4a", "wav", "ogg"] as const;
