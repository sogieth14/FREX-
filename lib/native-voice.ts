import data from "@/lib/native-lines.json";

/**
 * FREX can speak the core collapse and CPR lines in Nigerian languages.
 * The audio is made ahead of time with Spitch (scripts/make-native-voice.mjs)
 * and stored as public/voice/<lang>--<id>.mp3, so the app needs no key and
 * no network call to the voice service while someone is in an emergency.
 * Any line without a native file falls back to English.
 */
export type VoiceLang = "en" | "yo" | "ha" | "ig" | "pcm";

export const VOICE_LANGS: { id: VoiceLang; name: string }[] = [
  { id: "en", name: "English" },
  { id: "yo", name: "Yoruba" },
  { id: "ha", name: "Hausa" },
  { id: "ig", name: "Igbo" },
  { id: "pcm", name: "Pidgin" },
];

type Lines = Record<string, string>;
const LANGS = data.languages as Record<Exclude<VoiceLang, "en">, { name: string; voice: string; lines: Lines }>;

/** The recording id for a fixed line in the chosen language, if that line is translated. */
export function nativeVoiceId(lang: VoiceLang, id: string): string | null {
  if (lang === "en") return null;
  return LANGS[lang]?.lines[id] ? `${lang}--${id}` : null;
}

/** The translated text, for the screen or for checking. */
export function nativeText(lang: VoiceLang, id: string): string | null {
  if (lang === "en") return null;
  return LANGS[lang]?.lines[id] ?? null;
}
