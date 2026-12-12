import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CPR_PROMPTS, QUIZ, STEPS } from "@/lib/scenario";
import { LINES, VOICE_LINES, voiceIdFor } from "@/lib/voice-lines";

describe("voice lines", () => {
  it("have unique, file-safe ids", () => {
    const ids = VOICE_LINES.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
  });

  it("cover every fixed line the scenario speaks", () => {
    const fixed = [...Object.values(STEPS).map((s) => s.say), ...CPR_PROMPTS.map((p) => p.text), ...QUIZ.map((q) => q.why), ...Object.values(LINES)];
    for (const text of fixed) expect(voiceIdFor(text), text).not.toBeNull();
  });

  it("matches regardless of spacing and case", () => {
    expect(voiceIdFor(`  ${STEPS.safety.say.toUpperCase()} `)).toBe("step-01-safety");
    expect(voiceIdFor("Something an AI said")).toBeNull();
  });

  // WRITE_VOICE_DOC=1 npx vitest run tests/voice-lines.test.ts  → refreshes docs/voice-lines.md
  it.runIf(process.env.WRITE_VOICE_DOC === "1")("writes docs/voice-lines.md", () => {
    const out: string[] = [
      "# FREX voice lines to record",
      "",
      `${VOICE_LINES.length} lines. Save each one in \`public/voice/\` with the file name shown (\`.mp3\`, \`.m4a\`, \`.wav\` or \`.ogg\`).`,
      "FREX plays your recording when it exists and falls back to the browser voice for anything missing.",
      "AI answers to free questions are different every time, so they always use the browser voice.",
      "Open **Settings → Recordings** (`/voice`) in the app to hear each line and see which are done.",
      "",
      "Tips: quiet room, phone about 20 cm away, calm and steady, half a second of silence at each end. Group 1 matters most.",
    ];
    let group = "";
    for (const line of VOICE_LINES) {
      if (line.group !== group) {
        group = line.group;
        out.push("", `## ${group}`, "", "| File | Say |", "| --- | --- |");
      }
      out.push(`| \`${line.id}.mp3\` | ${line.text.replace(/\|/g, "\\|")} |`);
    }
    writeFileSync("docs/voice-lines.md", `${out.join("\n")}\n`);
  });
});
