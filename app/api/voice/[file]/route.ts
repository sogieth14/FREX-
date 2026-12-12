import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg" };

/**
 * Serves a recording from public/voice straight from disk, so recordings
 * added after the build play without rebuilding the app.
 */
export async function GET(_req: Request, { params }: { params: { file: string } }) {
  const match = /^([a-z0-9-]+)\.(mp3|m4a|wav|ogg)$/.exec(params.file);
  if (!match) return new Response("Not found", { status: 404 });
  try {
    const data = await readFile(path.join(process.cwd(), "public", "voice", params.file));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": TYPES[match[2]], "Cache-Control": "no-cache" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
