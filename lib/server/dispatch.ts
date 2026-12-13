import { RADIUS_LADDER_M, WAVE_SIZE, distanceMeters, formatDistance, moveToward, offsetPoint } from "@/lib/geo";
import type { Alert, Incident, IncidentView, PublicResponder, Responder, Severity } from "@/lib/types";
import type { Store } from "./store";
import { PUSH_REPEAT_MS, PUSH_WINDOW_MS, alertOpen } from "@/lib/alerts";

/**
 * FREX dispatch, following GoodSAM:
 *  1. Alert the 3 nearest available responders.
 *  2. Start at 500 m. If fewer than 3 are inside the circle, widen
 *     (1 km, 2 km, 5 km, up to 10 km for rural areas).
 *  3. A decline, or no answer within ALERT_TIMEOUT_MS, frees the slot and the
 *     next-nearest responder gets the alert (widening again if needed).
 *  4. First accept wins; the other pending alerts are stood down.
 *
 * The engine is stateless between calls: every call reads the store, moves
 * the incident forward to `now`, and writes it back. That is why it works the
 * same on one laptop process and on serverless (Vercel) functions.
 */

export const ALERT_TIMEOUT_MS = 30_000;
export { PUSH_REPEAT_MS, PUSH_WINDOW_MS, alertOpen };

/** Sends one lock-screen alert to a responder's phones; returns a short result. Set by the server runtime. */
export type PushSender = (store: Store, responderId: string) => Promise<string>;
let pushSender: PushSender | null = null;
export function setPushSender(sender: PushSender | null) {
  pushSender = sender;
}

/** Repeats lock-screen alerts to every responder who can still answer. */
async function notifyResponders(store: Store, incident: Incident, now: number) {
  if (!pushSender) return;
  if (incident.status !== "searching" && incident.status !== "exhausted") return;
  // Fresh read: never write an older copy over an answer that just arrived.
  const due = (await store.listAlerts(incident.id)).filter(
    (a) => !a.simulated && alertOpen(a, incident, now) && now - (a.lastPushAt ?? 0) >= PUSH_REPEAT_MS,
  );
  await Promise.all(
    due.map(async (alert) => {
      const result = await pushSender!(store, alert.responderId).catch((e: Error) => `error: ${e.message}`);
      const latest = (await store.listAlerts(incident.id)).find((a) => a.id === alert.id) ?? alert;
      await store.saveAlert({ ...latest, lastPushAt: now, pushes: (latest.pushes ?? 0) + 1, pushResult: result });
    }),
  );
}
/** How fast a simulated responder travels to the scene (m/s). */
const SIM_SPEED_MS = 9;
const EXHAUSTED_RETRY_MS = 10_000;

interface SimProfile {
  name: string;
  role: string;
  distanceM: number;
  bearing: number;
  decision: "accept" | "decline" | "ignore";
  delayMs: number;
}

/**
 * Demo responders placed around each new incident. The script shows every
 * rule: two within 500 m so the search widens to 1 km to reach three people,
 * the nearest declines so the next-nearest (1.3 km, needs 2 km) is alerted,
 * and that person accepts.
 */
export const SIM_PROFILES: SimProfile[] = [
  { name: "Tunde A.", role: "First-aid certified", distanceM: 260, bearing: 40, decision: "decline", delayMs: 5_000 },
  { name: "Amina B.", role: "Red Cross volunteer", distanceM: 430, bearing: 200, decision: "ignore", delayMs: 0 },
  { name: "Chidi O.", role: "Off-duty nurse", distanceM: 780, bearing: 310, decision: "ignore", delayMs: 0 },
  { name: "Ngozi E.", role: "Community health worker", distanceM: 1_300, bearing: 120, decision: "accept", delayMs: 6_000 },
  { name: "Ibrahim K.", role: "Estate security, CPR trained", distanceM: 1_900, bearing: 260, decision: "ignore", delayMs: 0 },
  { name: "Folake M.", role: "Medical student", distanceM: 3_600, bearing: 80, decision: "accept", delayMs: 7_000 },
  { name: "Emeka U.", role: "Paramedic, off duty", distanceM: 6_500, bearing: 170, decision: "accept", delayMs: 8_000 },
];

type SimResponder = Responder & { simDecision?: SimProfile["decision"]; simDelayMs?: number };

const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

function log(incident: Incident, text: string, at = Date.now()) {
  incident.log.push({ at, text });
  if (incident.log.length > 60) incident.log.splice(0, incident.log.length - 60);
}

export interface CreateIncidentInput {
  lat: number;
  lng: number;
  accuracy?: number;
  reporterName?: string;
  severity?: Severity;
  condition?: string;
  transcript?: string;
  simulate?: boolean;
  /** DEMO setting: alert every phone on call, at any distance or with no location. */
  broadcast?: boolean;
  /** The reporter's own responder id (their phone may be on call too). */
  reporterResponderId?: string;
}

export async function createIncident(store: Store, input: CreateIncidentInput, now = Date.now()) {
  const incident: Incident = {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    lat: input.lat,
    lng: input.lng,
    accuracy: input.accuracy,
    reporterName: input.reporterName?.trim().slice(0, 40) || "A bystander",
    severity: input.severity ?? "High",
    condition: input.condition?.trim().slice(0, 300) || "Medical emergency",
    transcript: input.transcript?.trim().slice(0, 1000) || undefined,
    status: "searching",
    radiusIndex: 0,
    radiusM: RADIUS_LADDER_M[0],
    simulate: input.simulate !== false,
    acceptedBy: [],
    log: [],
    ...(input.broadcast ? { demoBroadcast: true } : {}),
    ...(input.reporterResponderId ? { reporterResponderId: input.reporterResponderId.slice(0, 80) } : {}),
  };
  log(incident, input.broadcast ? "Emergency raised. DEMO setting: alerting every phone on call." : "Emergency raised. Searching within 500 m.", now);

  // Real responders come first: if anyone real is on call within 10 km, no
  // pretend volunteers are added (they would answer first and stand them down).
  if (incident.simulate) {
    const real = incident.demoBroadcast
      ? await store.listOnCall(incident.reporterResponderId ? [incident.reporterResponderId] : [])
      : await store.nearby(incident, RADIUS_LADDER_M[RADIUS_LADDER_M.length - 1], incident.reporterResponderId ? [incident.reporterResponderId] : [], 1);
    if (real.length) {
      incident.simulate = false;
      log(incident, "Real FREX responders are on call nearby, so no demo responders were added.", now);
    }
  }

  if (incident.simulate) {
    for (const profile of SIM_PROFILES) {
      const point = offsetPoint(incident, profile.distanceM, profile.bearing);
      const sim: SimResponder = {
        id: `sim-${incident.id}-${profile.name.split(" ")[0].toLowerCase()}`,
        name: profile.name,
        role: profile.role,
        lat: point.lat,
        lng: point.lng,
        available: true,
        lastSeen: now,
        simulated: true,
        simIncidentId: incident.id,
        simDecision: profile.decision,
        simDelayMs: profile.delayMs,
      };
      await store.saveResponder(sim);
    }
  }

  await fill(store, incident, [], now);
  incident.updatedAt = now;
  await store.saveIncident(incident);
  await notifyResponders(store, incident, now);
  return incident;
}

/** Sends alerts until WAVE_SIZE are outstanding, widening the radius as needed. */
async function fill(store: Store, incident: Incident, alerts: Alert[], now: number) {
  if (incident.status !== "searching") return;
  const alertedIds = alerts.map((a) => a.responderId);
  if (incident.reporterResponderId) alertedIds.push(incident.reporterResponderId);
  let need = WAVE_SIZE - alerts.filter((a) => a.status === "pending").length;

  if (incident.demoBroadcast && !incident.simulate) need = 0;
  if (incident.demoBroadcast && !incident.simulate && now - incident.createdAt < PUSH_WINDOW_MS) {
    // DEMO: everyone on call, near or far, with or without a location. Phones that
    // come on call later are added on the next tick, for the first 15 minutes.
    for (const responder of await store.listOnCall(alertedIds)) {
      const unknown = Boolean(responder.noLocation);
      const distanceM = unknown ? 0 : Math.round(distanceMeters(responder, incident));
      const alert: Alert = {
        id: `${incident.id}-${responder.id}`,
        incidentId: incident.id,
        responderId: responder.id,
        responderName: responder.name,
        responderRole: responder.role,
        distanceM,
        radiusM: incident.radiusM,
        status: "pending",
        sentAt: now,
        simulated: false,
        demoBroadcast: true,
        ...(unknown ? { distanceUnknown: true } : {}),
      };
      alerts.push(alert);
      alertedIds.push(alert.responderId);
      await store.saveAlert(alert);
      log(incident, `DEMO: alerted ${alert.responderName} (${unknown ? "location not shared yet" : `${formatDistance(distanceM)} away`}).`, now);
    }
  }

  while (need > 0) {
    const radius = RADIUS_LADDER_M[incident.radiusIndex];
    const hits = await store.nearby(incident, radius, alertedIds, need, incident.simulate ? incident.id : undefined);
    if (hits.length < need && incident.radiusIndex < RADIUS_LADDER_M.length - 1) {
      incident.radiusIndex += 1;
      incident.radiusM = RADIUS_LADDER_M[incident.radiusIndex];
      log(incident, `Not enough responders close by. Widened search to ${formatDistance(incident.radiusM)}.`, now);
      continue;
    }
    for (const hit of hits) {
      const sim = hit.responder as SimResponder;
      const alert: Alert = {
        id: `${incident.id}-${hit.responder.id}`,
        incidentId: incident.id,
        responderId: hit.responder.id,
        responderName: hit.responder.name,
        responderRole: hit.responder.role,
        distanceM: Math.round(hit.distanceM),
        radiusM: radius,
        status: "pending",
        sentAt: now,
        simulated: Boolean(sim.simulated),
        ...(sim.simulated && sim.simDecision !== "ignore"
          ? { simDecision: sim.simDecision, simDecideAt: now + (sim.simDelayMs ?? 5_000) }
          : sim.simulated
            ? { simDecision: "ignore" as const }
            : {}),
      };
      alerts.push(alert);
      alertedIds.push(alert.responderId);
      await store.saveAlert(alert);
      log(incident, `Alerted ${alert.responderName} (${formatDistance(alert.distanceM)} away).`, now);
    }
    need -= hits.length;
    break;
  }

  const pending = alerts.filter((a) => a.status === "pending").length;
  if (pending === 0 && incident.acceptedBy.length === 0) {
    incident.status = "exhausted";
    log(incident, incident.demoBroadcast && !incident.simulate ? "No responder on call has answered yet. Call 767 or 112 now." : "No responder available within 10 km. Call 767 or 112 now.", now);
  }
}

/**
 * DEMO setting: an SOS raised while nobody real was on call plays out with demo
 * responders. As soon as a real phone comes on call (in the first 15 minutes),
 * the demo responders stand down, even one that "accepted", and every real
 * phone on call is alerted instead. Otherwise a judge who goes on call a moment
 * after the SOS would never be alerted.
 */
async function switchToReal(store: Store, incident: Incident, alerts: Alert[], now: number) {
  if (!incident.demoBroadcast || !incident.simulate) return;
  if (now - incident.createdAt >= PUSH_WINDOW_MS) return;
  if (!["searching", "exhausted", "accepted"].includes(incident.status)) return;
  const real = await store.listOnCall(incident.reporterResponderId ? [incident.reporterResponderId] : []);
  if (!real.length) return;
  incident.simulate = false;
  for (const alert of alerts) {
    if (alert.simulated && alert.status !== "stood_down") {
      alert.status = "stood_down";
      alert.respondedAt = now;
      await store.saveAlert(alert);
    }
  }
  // While simulating, only demo responders can have accepted.
  incident.acceptedBy = [];
  incident.status = "searching";
  for (const responder of await store.listResponders()) {
    if (responder.simulated && responder.simIncidentId === incident.id) await store.removeResponder(responder.id);
  }
  log(incident, "A real FREX responder came on call, so the demo responders stood down. DEMO setting: alerting every phone on call.", now);
}

/** Moves an incident forward to `now`: simulated answers, timeouts, refills, movement. */
export async function advance(store: Store, incidentId: string, now = Date.now()) {
  const incident = await store.getIncident(incidentId);
  if (!incident) return null;
  if (incident.status === "resolved" || incident.status === "cancelled") return incident;
  const alerts = await store.listAlerts(incidentId);
  const before = JSON.stringify([incident.status, incident.radiusIndex, incident.log.length]);
  const startedAt = incident.updatedAt;
  const logStart = incident.log.length;

  await switchToReal(store, incident, alerts, now);

  // Simulated answers and timeouts.
  for (const alert of alerts) {
    if (alert.status !== "pending") continue;
    if (alert.simDecideAt && alert.simDecision && alert.simDecision !== "ignore" && now >= alert.simDecideAt) {
      await applyResponse(store, incident, alerts, alert, alert.simDecision, alert.simDecideAt);
    } else if (!alert.demoBroadcast && now - alert.sentAt >= ALERT_TIMEOUT_MS) {
      // (DEMO alerts go to everyone at once, so there is no next-nearest to pass to: they keep ringing.)
      alert.status = "expired";
      alert.respondedAt = now;
      await store.saveAlert(alert);
      log(incident, `${alert.responderName} did not answer in ${ALERT_TIMEOUT_MS / 1000}s. Trying the next nearest.`, now);
    }
  }

  if (incident.status === "exhausted" && now - incident.updatedAt > EXHAUSTED_RETRY_MS) {
    incident.status = "searching";
    incident.updatedAt = now;
    log(incident, "Searching again for anyone who has come on call.", now);
  }
  await fill(store, incident, alerts, now);

  // Simulated responders who accepted travel toward the scene.
  for (const responderId of incident.acceptedBy) {
    const responder = await store.getResponder(responderId);
    if (!responder?.simulated) continue;
    const distance = distanceMeters(responder, incident);
    if (distance <= 15) continue;
    const step = SIM_SPEED_MS * Math.min(10, Math.max(0, (now - responder.lastSeen) / 1000));
    const next = moveToward(responder, incident, step);
    await store.saveResponder({ ...responder, ...next, lastSeen: now });
    if (distanceMeters(next, incident) <= 15) log(incident, `${responder.name} has arrived at the scene.`, now);
  }

  const after = JSON.stringify([incident.status, incident.radiusIndex, incident.log.length]);
  if (before !== after) {
    // On serverless hosts an accept or an end can land while this tick runs:
    // never write an older "searching" over it.
    const latest = await store.getIncident(incidentId);
    if (latest && latest.updatedAt > startedAt && ["accepted", "resolved", "cancelled"].includes(latest.status) && !["accepted", "resolved", "cancelled"].includes(incident.status)) {
      const fresh = incident.log.slice(logStart);
      latest.log = [...latest.log, ...fresh];
      latest.updatedAt = now;
      await store.saveIncident(latest);
      return latest;
    }
    incident.updatedAt = now;
    await store.saveIncident(incident);
  }
  await notifyResponders(store, incident, now);
  return incident;
}

async function applyResponse(
  store: Store,
  incident: Incident,
  alerts: Alert[],
  alert: Alert,
  action: "accept" | "decline",
  now: number,
) {
  alert.respondedAt = now;
  if (action === "decline") {
    alert.status = "declined";
    await store.saveAlert(alert);
    log(incident, `${alert.responderName} declined. Alerting the next nearest responder.`, now);
    return;
  }
  if (incident.status !== "searching" && incident.status !== "exhausted") {
    // Someone already accepted: thank them, stand them down.
    alert.status = "stood_down";
    await store.saveAlert(alert);
    return;
  }
  alert.status = "accepted";
  await store.saveAlert(alert);
  incident.status = "accepted";
  if (!incident.acceptedBy.includes(alert.responderId)) incident.acceptedBy.push(alert.responderId);
  log(incident, `${alert.responderName} accepted and is on the way (${formatDistance(alert.distanceM)}).`, now);
  for (const other of alerts) {
    if ((other.status === "pending" || other.status === "expired") && other.id !== alert.id) {
      other.status = "stood_down";
      other.respondedAt = now;
      await store.saveAlert(other);
    }
  }
  const responder = await store.getResponder(alert.responderId);
  if (responder) await store.saveResponder({ ...responder, lastSeen: now });
}

export type ResponderAction = "accept" | "decline" | "cancel" | "arrived";

/** A real responder answers. Returns an error string or null. */
export async function respond(
  store: Store,
  incidentId: string,
  responderId: string,
  action: ResponderAction,
  now = Date.now(),
): Promise<string | null> {
  const incident = await store.getIncident(incidentId);
  if (!incident) return "Incident not found.";
  const alerts = await store.listAlerts(incidentId);
  const alert = alerts.find((a) => a.responderId === responderId);
  if (!alert) return "You were not alerted for this incident.";

  if (action === "accept" || action === "decline") {
    // A timed-out alert can still be answered while nobody is coming.
    if (!alertOpen(alert, incident, now)) {
      if (alert.status === "pending" || alert.status === "expired") return "Someone else is already on the way, or this emergency has ended. Thank you.";
      return `This alert is already ${alert.status.replace("_", " ")}.`;
    }
    await applyResponse(store, incident, alerts, alert, action, now);
    await fill(store, incident, alerts, now);
  } else if (action === "cancel") {
    if (alert.status !== "accepted") return "You have not accepted this incident.";
    alert.status = "declined";
    alert.respondedAt = now;
    await store.saveAlert(alert);
    incident.acceptedBy = incident.acceptedBy.filter((id) => id !== responderId);
    log(incident, `${alert.responderName} can no longer come. Searching again.`, now);
    if (incident.acceptedBy.length === 0 && incident.status === "accepted") {
      incident.status = "searching";
      await fill(store, incident, alerts, now);
    }
  } else if (action === "arrived") {
    log(incident, `${alert.responderName} has arrived at the scene.`, now);
  }
  incident.updatedAt = now;
  await store.saveIncident(incident);
  await notifyResponders(store, incident, now);
  return null;
}

/** New information from the scene (who needs help, the AI reading of the video), shown to responders. */
export async function updateIncident(
  store: Store,
  incidentId: string,
  patch: { condition?: string; severity?: Incident["severity"]; who?: Incident["who"]; place?: string },
  now = Date.now(),
) {
  const incident = await store.getIncident(incidentId);
  if (!incident) return null;
  if (incident.status === "resolved" || incident.status === "cancelled") return incident;
  if (patch.severity) incident.severity = patch.severity;
  if (patch.who) incident.who = patch.who;
  if (patch.place) incident.place = patch.place;
  if (patch.condition) {
    incident.condition = patch.condition;
    log(incident, `Update from the scene: ${patch.condition}`, now);
  }
  incident.updatedAt = now;
  await store.saveIncident(incident);
  return incident;
}

export async function closeIncident(store: Store, incidentId: string, status: "resolved" | "cancelled", now = Date.now()) {
  const incident = await store.getIncident(incidentId);
  if (!incident) return null;
  incident.status = status;
  incident.updatedAt = now;
  log(incident, status === "resolved" ? "Marked resolved. Thank you." : "Alert cancelled by the reporter.", now);
  for (const alert of await store.listAlerts(incidentId)) {
    if (alert.status === "pending") {
      alert.status = "stood_down";
      alert.respondedAt = now;
      await store.saveAlert(alert);
    }
  }
  await store.saveIncident(incident);
  for (const responder of await store.listResponders()) {
    if (responder.simulated && responder.simIncidentId === incidentId) await store.removeResponder(responder.id);
  }
  return incident;
}

export function toPublic(responder: Responder): PublicResponder {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { tokenHash, ...rest } = responder as SimResponder;
  const clean = { ...rest } as Record<string, unknown>;
  delete clean.simDecision;
  delete clean.simDelayMs;
  // Phone numbers stay private unless the responder has accepted (see incidentView).
  delete clean.phone;
  return clean as unknown as PublicResponder;
}

export async function incidentView(store: Store, incidentId: string): Promise<IncidentView | null> {
  const incident = await store.getIncident(incidentId);
  if (!incident) return null;
  const alerts = await store.listAlerts(incidentId);
  const ids = new Set(alerts.map((a) => a.responderId));
  const accepted = new Set(alerts.filter((a) => a.status === "accepted").map((a) => a.responderId));
  const responders = (await store.listResponders())
    .filter((r) => ids.has(r.id) || r.simIncidentId === incidentId)
    // Only a responder who accepted, and who opted in, can be phoned by the bystander.
    .map((r) => ({ ...toPublic(r), ...(accepted.has(r.id) && r.phone ? { phone: r.phone } : {}) }));
  return { incident, alerts, responders };
}
