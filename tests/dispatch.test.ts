import { describe, expect, it } from "vitest";
import { cellsAround, distanceMeters, offsetPoint, LAGOS_DEFAULT } from "@/lib/geo";
import { ALERT_TIMEOUT_MS, advance, closeIncident, createIncident, respond } from "@/lib/server/dispatch";
import { MemoryStore } from "@/lib/server/store-memory";
import type { Responder } from "@/lib/types";

const T0 = 1_800_000_000_000;

function realResponder(id: string, meters: number, bearing = 0, now = T0): Responder {
  const p = offsetPoint(LAGOS_DEFAULT, meters, bearing);
  return { id, name: id, role: "Volunteer", lat: p.lat, lng: p.lng, available: true, lastSeen: now };
}

describe("geo", () => {
  it("offsetPoint and distance agree", () => {
    const p = offsetPoint(LAGOS_DEFAULT, 1234, 77);
    expect(Math.abs(distanceMeters(LAGOS_DEFAULT, p) - 1234)).toBeLessThan(1);
  });
  it("grid search covers the circle", () => {
    expect(cellsAround(LAGOS_DEFAULT, 500).length).toBeGreaterThan(4);
  });
});

describe("dispatch (GoodSAM rules)", () => {
  it("alerts the 3 nearest, widening from 500 m to reach three", async () => {
    const store = new MemoryStore();
    await store.saveResponder(realResponder("a", 200, 0));
    await store.saveResponder(realResponder("b", 450, 90));
    await store.saveResponder(realResponder("c", 900, 180));
    await store.saveResponder(realResponder("d", 1500, 270));
    await store.saveResponder(realResponder("far", 20_000, 0));
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, T0);
    const alerts = await store.listAlerts(incident.id);
    expect(alerts.map((a) => a.responderId)).toEqual(["a", "b", "c"]);
    expect(incident.radiusM).toBe(1000);
  });

  it("skips demo responders when a real responder is on call nearby", async () => {
    const store = new MemoryStore();
    await store.saveResponder(realResponder("ada", 3_000, 45));
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: true }, T0);
    expect(incident.simulate).toBe(false);
    const alerts = await store.listAlerts(incident.id);
    expect(alerts.map((a) => a.responderId)).toEqual(["ada"]);
    expect((await store.listResponders()).some((r) => r.simulated)).toBe(false);
  });

  it("still adds demo responders when no one real is on call", async () => {
    const store = new MemoryStore();
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: true }, T0);
    expect(incident.simulate).toBe(true);
    expect((await store.listAlerts(incident.id)).every((a) => a.simulated)).toBe(true);
  });

  it("a tick that overlaps an accept does not undo it", async () => {
    const store = new MemoryStore();
    await store.saveResponder(realResponder("ada", 300, 0));
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, T0);
    // The tick reads the incident, then the accept is saved before the tick writes.
    const realGet = store.getIncident.bind(store);
    let first = true;
    store.getIncident = async (id: string) => {
      const snapshot = await realGet(id);
      if (first && snapshot) {
        first = false;
        const copy = structuredClone(snapshot);
        await respond(store, incident.id, "ada", "accept", T0 + 1000);
        return copy;
      }
      return snapshot;
    };
    await advance(store, incident.id, T0 + ALERT_TIMEOUT_MS + 5000);
    store.getIncident = realGet;
    expect((await store.getIncident(incident.id))?.status).toBe("accepted");
  });

  it("a decline sends the alert to the next nearest", async () => {
    const store = new MemoryStore();
    for (const [id, m] of [["a", 100], ["b", 200], ["c", 300], ["d", 400]] as const) {
      await store.saveResponder(realResponder(id, m));
    }
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, T0);
    expect(await respond(store, incident.id, "a", "decline", T0 + 1000)).toBeNull();
    const alerts = await store.listAlerts(incident.id);
    expect(alerts.find((a) => a.responderId === "a")?.status).toBe("declined");
    expect(alerts.find((a) => a.responderId === "d")?.status).toBe("pending");
  });

  it("no answer in time widens and alerts the next ones; accept stands others down", async () => {
    const store = new MemoryStore();
    for (const [id, m] of [["a", 100], ["b", 200], ["c", 300], ["d", 3000]] as const) {
      await store.saveResponder(realResponder(id, m, 0, T0 + ALERT_TIMEOUT_MS));
    }
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, T0);
    const after = await advance(store, incident.id, T0 + ALERT_TIMEOUT_MS + 1);
    expect(after?.radiusM).toBe(10_000);
    const alerts = await store.listAlerts(incident.id);
    expect(alerts.filter((a) => a.status === "expired")).toHaveLength(3);
    expect(alerts.find((a) => a.responderId === "d")?.status).toBe("pending");
    await respond(store, incident.id, "d", "accept", T0 + ALERT_TIMEOUT_MS + 2000);
    expect((await store.getIncident(incident.id))?.status).toBe("accepted");
  });

  it("nobody within 10 km means exhausted (call 767/112)", async () => {
    const store = new MemoryStore();
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, T0);
    expect(incident.status).toBe("exhausted");
    expect(incident.radiusM).toBe(10_000);
  });

  it("demo mode plays out: decline, next nearest, accept", async () => {
    const store = new MemoryStore();
    const incident = await createIncident(store, { ...LAGOS_DEFAULT }, T0);
    const first = await store.listAlerts(incident.id);
    expect(first.map((a) => a.responderName)).toEqual(["Tunde A.", "Amina B.", "Chidi O."]);
    await advance(store, incident.id, T0 + 5_500);
    const second = await store.listAlerts(incident.id);
    expect(second.find((a) => a.responderName === "Tunde A.")?.status).toBe("declined");
    expect(second.find((a) => a.responderName === "Ngozi E.")?.status).toBe("pending");
    await advance(store, incident.id, T0 + 12_000);
    const done = await store.getIncident(incident.id);
    expect(done?.status).toBe("accepted");
    expect(done?.radiusM).toBe(2000);
    // Simulated responders are separate per incident and cleaned up on close.
    await closeIncident(store, incident.id, "resolved", T0 + 20_000);
    expect((await store.listResponders()).length).toBe(0);
  });

  it("stale real responders are skipped", async () => {
    const store = new MemoryStore();
    await store.saveResponder(realResponder("old", 100, 0, Date.now() - 10 * 60_000));
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, Date.now());
    expect((await store.listAlerts(incident.id)).length).toBe(0);
  });
});

describe("DEMO setting: alert every phone on call", () => {
  it("alerts far-away and no-location responders, and keeps them ringing past 30 s", async () => {
    const store = new MemoryStore();
    await store.saveResponder(realResponder("far", 20_000, 0));
    await store.saveResponder({ ...realResponder("nowhere", 0), noLocation: true });
    await store.saveResponder({ ...realResponder("off", 100), available: false });
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: true, broadcast: true }, T0);
    expect(incident.simulate).toBe(false);
    expect(incident.demoBroadcast).toBe(true);
    const alerts = await store.listAlerts(incident.id);
    expect(alerts.map((a) => a.responderId).sort()).toEqual(["far", "nowhere"]);
    expect(alerts.find((a) => a.responderId === "nowhere")?.distanceUnknown).toBe(true);
    // Keep both on call (fresh check-ins), then move past the normal 30 s timeout.
    const later = T0 + ALERT_TIMEOUT_MS + 5_000;
    for (const r of await store.listResponders()) await store.saveResponder({ ...r, lastSeen: later });
    await advance(store, incident.id, later);
    expect((await store.listAlerts(incident.id)).every((a) => a.status === "pending")).toBe(true);
  });

  it("without the setting, no-location responders are never alerted", async () => {
    const store = new MemoryStore();
    await store.saveResponder({ ...realResponder("nowhere", 0), noLocation: true });
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, T0);
    expect(await store.listAlerts(incident.id)).toEqual([]);
  });
});

describe("the reporter's own phone", () => {
  it("is not alerted for its own SOS, even with the DEMO setting", async () => {
    const store = new MemoryStore();
    await store.saveResponder(realResponder("me", 0));
    await store.saveResponder(realResponder("judge", 50_000));
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: true, broadcast: true, reporterResponderId: "me" }, T0);
    expect((await store.listAlerts(incident.id)).map((a) => a.responderId)).toEqual(["judge"]);
  });
});

describe("DEMO setting: a judge who goes on call after the SOS", () => {
  it("replaces the demo responders, even after one accepted, and gets the alert", async () => {
    const store = new MemoryStore();
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: true, broadcast: true }, T0);
    expect(incident.simulate).toBe(true);
    // The scripted demo volunteer accepts within seconds.
    for (let t = T0 + 2_500; t <= T0 + 40_000; t += 2_500) await advance(store, incident.id, t);
    expect((await store.getIncident(incident.id))?.status).toBe("accepted");
    // A judge goes on call with no location, then the SOS screen ticks.
    const t2 = T0 + 60_000;
    await store.saveResponder({ ...realResponder("judge", 0, 0, t2), noLocation: true });
    const after = await advance(store, incident.id, t2);
    expect(after?.simulate).toBe(false);
    expect(after?.status).toBe("searching");
    const alerts = await store.listAlerts(incident.id);
    expect(alerts.find((a) => a.responderId === "judge")?.status).toBe("pending");
    expect(alerts.filter((a) => a.simulated).every((a) => a.status === "stood_down")).toBe(true);
    expect((await store.listResponders()).some((r) => r.simulated)).toBe(false);
    // The judge can accept.
    expect(await respond(store, incident.id, "judge", "accept", t2 + 5_000)).toBeNull();
    expect((await store.getIncident(incident.id))?.status).toBe("accepted");
  });
});
