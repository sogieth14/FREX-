import { distanceMeters, type LatLng } from "@/lib/geo";

/**
 * Nearby help: real hospitals, clinics, pharmacies, police, fire and ambulance
 * stations from OpenStreetMap. Brought over from the first FREX build.
 */
export type FacilityKind = "hospital" | "clinic" | "pharmacy" | "police" | "fire" | "ambulance";

export interface Facility extends LatLng {
  id: string;
  name: string;
  kind: FacilityKind;
  distanceM: number;
  phone?: string;
}

export const FACILITY_LABELS: Record<FacilityKind, string> = {
  hospital: "Hospital",
  clinic: "Clinic",
  pharmacy: "Pharmacy",
  police: "Police station",
  fire: "Fire station",
  ambulance: "Ambulance station",
};

/** Best place to take the patient: a hospital, unless a clinic is far closer. */
/** Specialist places that can't take a collapse or trauma case. */
const SPECIALIST = /psychiatr|mental|neuro-?psych|eye|ophthalm|optical|optic|dental|dentist|fertility|ivf|maternity|skin|derma|ent clinic|physio|diagnostic|laborator|scan/i;

export function pickNearestHelp(facilities: Facility[]): Facility | null {
  const medical = facilities.filter(
    (f) => (f.kind === "hospital" || f.kind === "ambulance" || f.kind === "clinic") && !SPECIALIST.test(f.name),
  );
  if (medical.length === 0) return null;
  const sorted = [...medical].sort((a, b) => a.distanceM - b.distanceM);
  const hospital = sorted.find((f) => f.kind !== "clinic");
  if (hospital && sorted[0].distanceM > hospital.distanceM / 3) return hospital;
  return sorted[0];
}

export function directionsLink(to: LatLng, from?: LatLng | null) {
  const origin = from ? `&origin=${from.lat.toFixed(6)},${from.lng.toFixed(6)}` : "";
  return `https://www.google.com/maps/dir/?api=1&destination=${to.lat.toFixed(6)},${to.lng.toFixed(6)}${origin}`;
}

export const distanceTo = (from: LatLng, to: LatLng) => Math.round(distanceMeters(from, to));
