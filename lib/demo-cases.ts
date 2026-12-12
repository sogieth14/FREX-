import type { TriageResult } from "@/lib/types";

/**
 * Built-in first-aid cards for "Other emergency" (no API key, or AI failure).
 * Picked from keywords in what the bystander said. Shared with the voice-line
 * list so each step can be recorded.
 */
export type DemoCase = Omit<TriageResult, "source" | "transcript" | "reason"> & { id: string; keywords: RegExp };

export const DEMO_CASES: DemoCase[] = [
  {
    id: "cardiac",
    keywords: /not breathing|no breath|isn'?t breathing|collapsed|unconscious|unresponsive|no pulse|cpr|heart attack|cardiac/i,
    severity: "Critical",
    condition: "Person may not be breathing normally. Possible cardiac arrest.",
    call_emergency: true,
    instructions: [
      "Make sure the area is safe, then tap their shoulders and shout to check if they respond.",
      "Call 767 or 112 now, or tell someone nearby to call and put it on speaker.",
      "Tilt the head back, lift the chin, and look for normal breathing for no more than 10 seconds.",
      "If they are not breathing normally, start hands-only CPR: push hard and fast in the centre of the chest, about 2 pushes per second.",
      "Push down about 5 centimetres and let the chest come all the way back up each time.",
      "Do not stop until help arrives, the person starts breathing, or you are too tired. Swap with someone if you can.",
    ],
    warnings: ["Do not give water or food.", "Do not leave them alone."],
  },
  {
    id: "choking",
    keywords: /chok|can'?t breathe|something stuck|swallowed/i,
    severity: "Critical",
    condition: "Possible choking: the airway may be blocked.",
    call_emergency: true,
    instructions: [
      "Ask: are you choking? If they can cough strongly, tell them to keep coughing.",
      "If they cannot cough, speak or breathe, stand behind them and lean them forward.",
      "Give up to 5 firm back blows between the shoulder blades with the heel of your hand.",
      "If that fails, give up to 5 abdominal thrusts: fist above the belly button, pull sharply in and up.",
      "Keep switching 5 back blows and 5 thrusts. Call 767 or 112.",
      "If they become unresponsive, lay them down and start CPR.",
    ],
    warnings: ["Do not put your fingers blindly into their mouth."],
  },
  {
    id: "burn",
    keywords: /burn|fire|scald|hot oil|flame/i,
    severity: "High",
    condition: "Burn injury.",
    call_emergency: true,
    instructions: [
      "Move away from the fire or heat source if it is safe.",
      "Cool the burn under cool running water for 20 minutes.",
      "Remove rings, watches and tight clothing near the burn, unless stuck to the skin.",
      "Cover loosely with cling film or a clean, non-fluffy cloth.",
      "Keep the person warm and call 767 or 112 for large or deep burns.",
    ],
    warnings: ["Do not apply butter, toothpaste, oil or ice.", "Do not burst blisters."],
  },
  {
    id: "seizure",
    keywords: /seizure|fit|convuls|shaking|epilep/i,
    severity: "High",
    condition: "Possible seizure.",
    call_emergency: true,
    instructions: [
      "Clear hard or sharp objects away from them.",
      "Cushion their head with something soft.",
      "Time the seizure. Call 767 or 112 if it lasts more than 5 minutes or they are injured.",
      "When the shaking stops, roll them onto their side with the head tilted back.",
      "Stay with them and talk calmly until they are fully awake.",
    ],
    warnings: ["Do not hold them down.", "Do not put anything in their mouth."],
  },
  {
    id: "bleeding",
    keywords: /bleed|blood|cut|stab|wound|okada|accident|crash|knife/i,
    severity: "High",
    condition: "Severe bleeding, possibly after an accident.",
    call_emergency: true,
    instructions: [
      "Check for danger such as traffic, then put on gloves or use a plastic bag over your hands if you can.",
      "Press firmly and directly on the wound with a clean cloth.",
      "If blood soaks through, add more cloth on top and keep pressing. Do not lift it to look.",
      "Keep the person still and lying down. Do not move them if a neck or back injury is possible.",
      "Keep them warm and talk to them. Watch their breathing until help arrives.",
    ],
    warnings: ["Do not remove soaked cloths.", "Do not give food or drink."],
  },
];

export const GENERAL_CASE: DemoCase = {
  id: "general",
  keywords: /.*/,
  severity: "High",
  condition: "Medical emergency. Details unclear, so start with the basics.",
  call_emergency: true,
  instructions: [
    "Check the scene is safe before you go closer.",
    "Tap the person's shoulders and ask loudly: are you okay?",
    "Call 767 or 112 now, or ask someone nearby to call.",
    "Check for normal breathing. If they are not breathing normally, start hands-only CPR.",
    "If they are breathing, roll them onto their side and stay with them.",
  ],
  warnings: ["Do not give food or drink."],
};
