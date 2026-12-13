import { distanceMeters, etaMinutes, formatDistance } from "@/lib/geo";
import type { Alert, Incident, Responder } from "@/lib/types";

/**
 * The words on a responder's lock screen: who needs help, what happened,
 * how far, which way and which area. No map image: iPhones do not show
 * images in web notifications; tapping opens FREX with the map.
 */

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

export function direction(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(to.lng - from.lng)) * Math.cos(toRad(to.lat));
  const x = Math.cos(toRad(from.lat)) * Math.sin(toRad(to.lat)) - Math.sin(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.cos(toRad(to.lng - from.lng));
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return COMPASS[Math.round(deg / 45) % 8];
}

const GENERIC = [/^SOS pressed in FREX/i, /^The person who pressed SOS needs help/i, /^A bystander pressed SOS for someone/i];

/** What happened, without the demo marker and without FREX's placeholder lines. */
function whatHappened(condition: string) {
  const text = condition.replace(/^\[DEMO\]\s*/i, "").replace(/^(From the video|At the scene):\s*/i, "").trim();
  if (!text || GENERIC.some((re) => re.test(text))) return "";
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

export function alertMessage(incident: Incident, alert: Alert, responder: Responder | null, now = Date.now()) {
  const demo = /^\[DEMO\]/i.test(incident.condition) || Boolean(alert.demoBroadcast);
  const name = incident.reporterName && incident.reporterName !== "A bystander" ? incident.reporterName : "";
  const who =
    incident.who === "me"
      ? `${name || "Someone"} needs help.`
      : incident.who === "other"
        ? `${name || "Someone"} is with a person who needs help.`
        : `${name || "Someone near you"} pressed SOS.`;
  const unknown = Boolean(alert.distanceUnknown || responder?.noLocation);
  const meters = responder && !unknown ? distanceMeters(responder, incident) : alert.distanceM;
  const way = responder && meters > 40 ? ` ${direction(responder, incident)} of you` : " from you";
  const where = unknown
    ? `DEMO alert: FREX does not know where you are, so check the map in FREX${incident.place ? `. The scene is near ${incident.place}` : ""}.`
    : `${formatDistance(meters)}${way}${incident.place ? `, near ${incident.place}` : ""}, about ${etaMinutes(meters)} min away.`;
  const waiting = Math.max(0, Math.round((now - incident.createdAt) / 60_000));
  return {
    title: unknown ? "DEMO · EMERGENCY · FREX SOS" : `${demo ? "DEMO · " : ""}EMERGENCY · ${formatDistance(meters)} from you`,
    body: [who, whatHappened(incident.condition), where, `Nobody is on the way yet${waiting ? ` (${waiting} min)` : ""}. Tap to accept or decline.`]
      .filter(Boolean)
      .join(" "),
  };
}

/** Area name for the scene from OpenStreetMap (Nominatim), e.g. "Sabo, Yaba". Empty if unavailable. */
export async function lookUpPlace(lat: number, lng: number): Promise<string> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=en&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "FREX-first-responder/1.0 (+https://first-responder-mu.vercel.app)" },
      signal: AbortSignal.timeout(2_500),
    });
    if (!res.ok) return "";
    const a = ((await res.json()) as { address?: Record<string, string> }).address ?? {};
    const local = a.neighbourhood || a.suburb || a.quarter || a.road || "";
    const town = a.city_district || a.town || a.city || a.county || "";
    return [local, town].filter((v, i, all) => v && all.indexOf(v) === i).join(", ").slice(0, 60);
  } catch {
    return "";
  }
}
