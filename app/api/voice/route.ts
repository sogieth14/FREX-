import { readdir } from "node:fs/promises";
import path from "node:path";
import { VOICE_EXTENSIONS } from "@/lib/voice-lines";

export const dynamic = "force-dynamic";

/**
 * Lists the human recordings in public/voice, so the app knows which lines
 * to play from a file and which to speak with the browser voice.
 * Returns { files: { "<id>": "<id>.mp3" } }. On hosts where the public
 * folder can't be read, returns { files: null } and the app probes instead.
 */
export async function GET() {
  try {
    const names = await readdir(path.join(process.cwd(), "public", "voice"));
    const files: Record<string, string> = {};
    for (const name of names) {
      const ext = name.split(".").pop()?.toLowerCase() ?? "";
      if (!(VOICE_EXTENSIONS as readonly string[]).includes(ext)) continue;
      const id = name.slice(0, -(ext.length + 1));
      files[id] ??= name;
    }
    return Response.json({ files }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ files: null }, { headers: { "Cache-Control": "no-store" } });
  }
}
