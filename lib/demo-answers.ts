/**
 * Built-in answers for "Ask FREX" (used with no API key, or if the AI fails).
 * Shared by the server (to answer) and the voice-line list (so each answer
 * can be recorded by a real person).
 */
export interface DemoAnswer {
  id: string;
  match: RegExp;
  answer: string;
}

export const DEMO_ANSWERS: DemoAnswer[] = [
  { id: "vomit", match: /vomit|throw(ing)? up|sick/i, answer: "Roll them onto their side so the vomit can drain, wipe the mouth, then roll them back and continue CPR." },
  { id: "tired", match: /tired|exhaust|can'?t continue|arms/i, answer: "Keep going as best you can. If anyone is nearby, ask them to take over on the count of thirty, and swap every two minutes." },
  { id: "ribs", match: /rib|crack|break|hurt them|bone/i, answer: "That can happen and it is okay. Broken ribs heal, but without CPR they will not survive. Keep pushing hard and fast." },
  { id: "breaths", match: /breath|mouth|kiss|rescue/i, answer: "You do not need to give breaths. Hands-only CPR works. Just keep pushing hard and fast in the centre of the chest." },
  { id: "speed", match: /fast|speed|rate|how quick|beat/i, answer: "About two pushes every second. Follow the beat FREX is playing." },
  { id: "depth", match: /deep|hard|how much|press/i, answer: "Push straight down about five centimetres, the length of your thumb, and let the chest come all the way back up." },
  { id: "aed", match: /aed|defib/i, answer: "If someone can fetch an AED, switch it on and follow its voice. Keep doing CPR until the pads are on." },
  { id: "child", match: /child|baby|kid|infant/i, answer: "For a child, use one hand and push about a third of the chest depth. For a baby, use two fingers. Call 767 now." },
  { id: "pregnant", match: /pregnan/i, answer: "Do CPR the same way. If you can, have someone push the belly gently to her left side while you continue." },
  { id: "ambulance", match: /ambulance|how long|when|coming|no answer|busy/i, answer: "Keep the phone on speaker and keep pushing. If 767 does not answer, call 112. FREX has also alerted nearby responders." },
  { id: "stop", match: /stop|when can i/i, answer: "Only stop if they start breathing normally, a trained person takes over, or it becomes unsafe for you." },
  { id: "waking", match: /moving|awake|groan|breathing now|cough/i, answer: "If they start breathing normally, stop CPR, roll them onto their side and keep watching their breathing." },
  { id: "scared", match: /scared|afraid|panic|can'?t do/i, answer: "You are doing the right thing. Anything you do is better than nothing. Push to the beat with me." },
];

export const DEFAULT_ANSWER =
  "Stay with the current step. If they are not breathing normally, keep pushing hard and fast in the centre of the chest, and make sure 767 or 112 has been called.";

export function demoAnswer(question: string) {
  return DEMO_ANSWERS.find((a) => a.match.test(question))?.answer ?? DEFAULT_ANSWER;
}
