import { describe, expect, it } from "vitest";
import data from "@/lib/native-lines.json";
import { VOICE_LINES } from "@/lib/voice-lines";
import { nativeVoiceId, VOICE_LANGS } from "@/lib/native-voice";

const ids = new Set(VOICE_LINES.map((l) => l.id));

describe("native voice lines", () => {
  it("only translates lines the app actually says", () => {
    for (const [lang, cfg] of Object.entries(data.languages)) {
      for (const id of Object.keys(cfg.lines)) expect(ids.has(id), `${lang}: ${id}`).toBe(true);
    }
  });

  it("covers the whole core collapse and CPR path in every language", () => {
    const core = VOICE_LINES.filter((l) => l.id.startsWith("step-") || l.id.startsWith("cpr-")).map((l) => l.id);
    for (const lang of VOICE_LANGS.filter((l) => l.id !== "en")) {
      for (const id of core) expect(nativeVoiceId(lang.id, id), `${lang.id}: ${id}`).toBe(`${lang.id}--${id}`);
    }
  });

  it("keeps English on English recordings", () => {
    expect(nativeVoiceId("en", "step-01-safety")).toBeNull();
  });
});
