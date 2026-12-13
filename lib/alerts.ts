import type { Alert, Incident } from "@/lib/types";

/** Lock-screen alerts repeat this often while help is still needed. */
export const PUSH_REPEAT_MS = 25_000;
/** ...for at most this long after the first alert. */
export const PUSH_WINDOW_MS = 15 * 60_000;

/**
 * An alert the responder can still answer: waiting, or timed out (the next
 * nearest was alerted too) while the emergency still has nobody coming.
 * Shared by the server (dispatch, push) and the responder screen.
 */
export function alertOpen(alert: Alert, incident: Pick<Incident, "status"> | null | undefined, now = Date.now()) {
  if (!incident || (incident.status !== "searching" && incident.status !== "exhausted")) return false;
  // An SOS nobody ended stops ringing after the window.
  if (now - alert.sentAt >= PUSH_WINDOW_MS) return false;
  if (alert.status === "pending") return true;
  return alert.status === "expired" && now - alert.sentAt < PUSH_WINDOW_MS;
}
