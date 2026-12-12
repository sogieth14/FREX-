import { describe, expect, it } from "vitest";
import { pickNearestHelp, type Facility } from "@/lib/facilities";
import { classify, geoapifyKind, parseElements, parseGeoapify } from "@/lib/server/nearby";

const place = (name: string, kind: Facility["kind"], distanceM: number): Facility => ({ id: name, name, kind, distanceM, lat: 6.5, lng: 3.37 });

describe("nearby help", () => {
  it("skips specialist hospitals when picking where to go", () => {
    const best = pickNearestHelp([
      place("Federal Psychiatric Hospital Yaba", "hospital", 233),
      place("HealthPlus Pharmacy", "pharmacy", 492),
      place("Randle General Hospital", "hospital", 1512),
    ]);
    expect(best?.name).toBe("Randle General Hospital");
  });

  it("prefers a hospital unless a clinic is much closer", () => {
    expect(pickNearestHelp([place("Clinic A", "clinic", 900), place("General Hospital", "hospital", 1200)])?.name).toBe("General Hospital");
    expect(pickNearestHelp([place("Clinic A", "clinic", 200), place("General Hospital", "hospital", 3000)])?.name).toBe("Clinic A");
  });

  it("reads Geoapify places: kinds, distance, phone, far places dropped", () => {
    const c = { lat: 6.5, lng: 3.37 };
    const list = parseGeoapify(
      [
        { properties: { place_id: "a", name: "General Hospital", lat: 6.501, lon: 3.37, categories: ["healthcare", "healthcare.hospital"], datasource: { raw: { phone: "+234 1 234" } } } },
        { properties: { place_id: "b", lat: 6.502, lon: 3.371, categories: ["service.police"] } },
        { properties: { place_id: "c", name: "Far Clinic", lat: 6.6, lon: 3.37, categories: ["healthcare.clinic_or_praxis.general"] } },
        { properties: { place_id: "d", name: "Shop", lat: 6.5, lon: 3.37, categories: ["commercial.supermarket"] } },
      ],
      c,
      3000,
    );
    expect(list.map((f) => [f.name, f.kind])).toEqual([
      ["General Hospital", "hospital"],
      ["Police station", "police"],
    ]);
    expect(list[0].phone).toBe("+234 1 234");
    expect(geoapifyKind(["healthcare.clinic_or_praxis.dentist"])).toBe("clinic");
  });

  it("classifies OpenStreetMap tags and drops duplicates and far places", () => {
    expect(classify({ amenity: "fire_station" })).toBe("fire");
    expect(classify({ emergency: "ambulance_station" })).toBe("ambulance");
    expect(classify({ shop: "bakery" })).toBeNull();
    const center = { lat: 6.5095, lng: 3.3711 };
    const list = parseElements(
      [
        { type: "node", id: 1, lat: 6.51, lon: 3.372, tags: { amenity: "hospital", name: "LUTH" } },
        { type: "way", id: 2, center: { lat: 6.5101, lon: 3.3721 }, tags: { amenity: "hospital", name: "LUTH" } },
        { type: "node", id: 3, lat: 7.5, lon: 3.37, tags: { amenity: "hospital", name: "Far away" } },
      ],
      center,
      3000,
    );
    expect(list.map((f) => f.name)).toEqual(["LUTH"]);
  });
});
