import { runtime as frex } from "@/lib/server/runtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Server-Sent Events for memory mode (laptop / tunnel). Each change is a tiny
 * "something changed" event; the browser then refetches what it shows.
 * In Supabase mode the browser uses Supabase Realtime instead.
 */
export function GET(request: Request) {
  const rt = frex();
  const encoder = new TextEncoder();
  let cleanup = () => undefined as void;

  const stream = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      const listener = (event: { scope: string; id: string; at: number }) =>
        send(`data: ${JSON.stringify(event)}\n\n`);
      rt.listeners.add(listener);
      const ping = setInterval(() => send(": ping\n\n"), 15_000);
      send(`retry: 2000\ndata: ${JSON.stringify({ scope: "hello", id: "", at: Date.now() })}\n\n`);
      cleanup = () => {
        clearInterval(ping);
        rt.listeners.delete(listener);
      };
      request.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
