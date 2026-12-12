// Generates the Yoruba, Hausa, Igbo and Pidgin voice files with Spitch.
// Reads SPITCH_API_KEY from .env.local (never printed) and the lines from
// lib/native-lines.json, and writes public/voice/<lang>--<id>.mp3.
// Run from the project folder:  node scripts/make-native-voice.mjs [lang ...]
// Existing files are skipped; pass --force to regenerate them.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
process.loadEnvFile(path.join(root, ".env.local"));
const key = process.env.SPITCH_API_KEY;
if (!key) {
  console.error("SPITCH_API_KEY is not set in .env.local");
  process.exit(1);
}

const args = process.argv.slice(2);
const force = args.includes("--force");
const only = args.filter((a) => !a.startsWith("--"));
const { languages } = JSON.parse(readFileSync(path.join(root, "lib", "native-lines.json"), "utf8"));

let made = 0;
for (const [lang, cfg] of Object.entries(languages)) {
  if (only.length && !only.includes(lang)) continue;
  for (const [id, text] of Object.entries(cfg.lines)) {
    const file = path.join(root, "public", "voice", `${lang}--${id}.mp3`);
    if (existsSync(file) && !force) continue;
    let res;
    // The free tier is rate limited: wait and retry instead of failing.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      res = await fetch("https://api.spitch.app/v1/speech", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ language: cfg.spitchLanguage, voice: cfg.voice, text, format: "mp3" }),
      });
      if (res.status !== 429) break;
      await new Promise((r) => setTimeout(r, 20_000));
    }
    await new Promise((r) => setTimeout(r, 1500));
    if (!res.ok) {
      console.log(`${lang} ${id} failed: ${res.status} ${(await res.text()).slice(0, 140)}`);
      continue;
    }
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    made += 1;
    console.log(`${lang} ${id} ok`);
  }
}
console.log(`made ${made} files`);
