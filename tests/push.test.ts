import { createPublicKey, randomBytes, verify } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { LAGOS_DEFAULT, offsetPoint } from "@/lib/geo";
import { ALERT_TIMEOUT_MS, PUSH_REPEAT_MS, advance, createIncident, respond, setPushSender } from "@/lib/server/dispatch";
import { MemoryStore } from "@/lib/server/store-memory";
import type { Responder } from "@/lib/types";

const T0 = 1_800_000_000_000;

function responder(id: string, meters: number, extra: Partial<Responder> = {}): Responder {
  const p = offsetPoint(LAGOS_DEFAULT, meters, 30);
  return { id, name: id, role: "Volunteer", lat: p.lat, lng: p.lng, available: true, lastSeen: T0, ...extra };
}

afterEach(() => setPushSender(null));

describe("lock-screen alerts", () => {
  it("keeps a responder with lock-screen alerts on call while the screen is off", async () => {
    const store = new MemoryStore();
    const hourAgo = Date.now() - 60 * 60_000;
    await store.saveResponder(responder("locked", 300, { lastSeen: hourAgo, push: true }));
    await store.saveResponder(responder("closed", 200, { lastSeen: hourAgo }));
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, T0);
    const alerts = await store.listAlerts(incident.id);
    expect(alerts.map((a) => a.responderId)).toEqual(["locked"]);
  });

  it("repeats alerts every 25 s until someone accepts, including after the 30 s timeout", async () => {
    const store = new MemoryStore();
    await store.saveResponder(responder("ada", 300));
    const sent: { id: string; at: number }[] = [];
    let clock = T0;
    setPushSender(async (_s, id) => {
      sent.push({ id, at: clock });
      return "sent";
    });
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, clock);
    expect(sent.length).toBe(1);
    for (const step of [10_000, PUSH_REPEAT_MS + 1_000, ALERT_TIMEOUT_MS + 5_000, 2 * PUSH_REPEAT_MS + 2_000]) {
      clock = T0 + step;
      await advance(store, incident.id, clock);
    }
    // At 0 s, 26 s and 52 s; 10 s and 35 s were too soon.
    expect(sent.map((s) => s.at - T0)).toEqual([0, PUSH_REPEAT_MS + 1_000, 2 * PUSH_REPEAT_MS + 2_000]);
    const [alert] = await store.listAlerts(incident.id);
    expect(alert.status).toBe("expired");
    expect(alert.pushes).toBe(3);

    // Timed out, but nobody is coming: the responder can still accept.
    expect(await respond(store, incident.id, "ada", "accept", T0 + 60_000)).toBeNull();
    expect((await store.getIncident(incident.id))?.status).toBe("accepted");
    await advance(store, incident.id, T0 + 120_000);
    expect(sent.length).toBe(3);
  });

  it("stands down a timed-out responder once someone else accepts", async () => {
    const store = new MemoryStore();
    await store.saveResponder(responder("ada", 300));
    const incident = await createIncident(store, { ...LAGOS_DEFAULT, simulate: false }, T0);
    await advance(store, incident.id, T0 + ALERT_TIMEOUT_MS + 1_000);
    await store.saveResponder(responder("bola", 400, { lastSeen: T0 + 40_000 }));
    await advance(store, incident.id, T0 + 45_000);
    expect(await respond(store, incident.id, "bola", "accept", T0 + 50_000)).toBeNull();
    const ada = (await store.listAlerts(incident.id)).find((a) => a.responderId === "ada");
    expect(ada?.status).toBe("stood_down");
    expect(await respond(store, incident.id, "ada", "accept", T0 + 55_000)).toMatch(/already/);
  });

  it("writes a lock-screen message with who, what, how far, which way and where", async () => {
    const { alertMessage } = await import("@/lib/server/alert-text");
    const store = new MemoryStore();
    const ada = responder("ada", 1_200);
    await store.saveResponder(ada);
    const incident = await createIncident(
      store,
      { ...LAGOS_DEFAULT, simulate: false, reporterName: "Tolu", condition: "[DEMO] From the video: Adult collapsed, not breathing" },
      T0,
    );
    incident.who = "other";
    incident.place = "Sabo, Yaba";
    const [alert] = await store.listAlerts(incident.id);
    const msg = alertMessage(incident, alert, ada, T0 + 2 * 60_000);
    expect(msg.title).toBe("DEMO · EMERGENCY · 1.2 km from you");
    expect(msg.body).toBe(
      "Tolu is with a person who needs help. Adult collapsed, not breathing. 1.2 km south-west of you, near Sabo, Yaba, about 5 min away. Nobody is on the way yet (2 min). Tap to accept or decline.",
    );
  });

  it("signs a VAPID header the push services can verify", async () => {
    process.env.VAPID_PRIVATE_KEY = randomBytes(32).toString("base64url");
    const { vapid, vapidHeader } = await import("@/lib/server/push");
    const keys = vapid();
    expect(keys).not.toBeNull();
    const header = vapidHeader("https://web.push.apple.com/abc123");
    const match = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
    expect(match).not.toBeNull();
    const [, h, c, sig, k] = match!;
    expect(k).toBe(keys!.publicKey);
    const claims = JSON.parse(Buffer.from(c, "base64url").toString());
    expect(claims.aud).toBe("https://web.push.apple.com");
    const pub = Buffer.from(k, "base64url");
    const key = createPublicKey({
      key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") },
      format: "jwk",
    });
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"))).toBe(true);
    delete process.env.VAPID_PRIVATE_KEY;
  });
});
