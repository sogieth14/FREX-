"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Ambulance, Flame, Hospital, LocateFixed, Navigation, Phone, Pill, RefreshCw, Siren, Stethoscope } from "lucide-react";
import { CallButtons, Disclaimer } from "@/components/CallButtons";
import { LiveMap, type MapMarker } from "@/components/LiveMap";
import { Page } from "@/components/Nav";
import { getLocation } from "@/lib/client/live";
import { directionsLink, FACILITY_LABELS, pickNearestHelp, type Facility, type FacilityKind } from "@/lib/facilities";
import { formatDistance, type LatLng } from "@/lib/geo";

const ICONS: Record<FacilityKind, LucideIcon> = {
  hospital: Hospital,
  clinic: Stethoscope,
  ambulance: Ambulance,
  pharmacy: Pill,
  police: Siren,
  fire: Flame,
};

const FILTERS: { id: "medical" | FacilityKind | "all"; label: string }[] = [
  { id: "medical", label: "Hospitals and clinics" },
  { id: "pharmacy", label: "Pharmacies" },
  { id: "police", label: "Police" },
  { id: "fire", label: "Fire" },
  { id: "all", label: "All" },
];

const isMedical = (f: Facility) => f.kind === "hospital" || f.kind === "clinic" || f.kind === "ambulance";

export default function NearbyPage() {
  const [here, setHere] = useState<(LatLng & { approximate: boolean }) | null>(null);
  const [facilities, setFacilities] = useState<Facility[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("medical");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const fix = await getLocation();
    setHere(fix);
    try {
      const res = await fetch(`/api/nearby?lat=${fix.lat.toFixed(5)}&lng=${fix.lng.toFixed(5)}&radius=3000`, { cache: "no-store" });
      const data = (await res.json()) as { facilities?: Facility[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Map data is unavailable right now.");
      setFacilities(data.facilities ?? []);
    } catch (e) {
      setFacilities([]);
      setError((e as Error).message || "Map data is unavailable right now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const list = facilities ?? [];
    if (filter === "all") return list;
    if (filter === "medical") return list.filter(isMedical);
    return list.filter((f) => f.kind === filter);
  }, [facilities, filter]);

  const best = useMemo(() => pickNearestHelp(facilities ?? []), [facilities]);

  const markers: MapMarker[] = useMemo(() => {
    if (!here) return [];
    return [
      { id: "me", lat: here.lat, lng: here.lng, kind: "me", label: "You" },
      ...shown.slice(0, 25).map((f) => ({ id: f.id, lat: f.lat, lng: f.lng, kind: "place" as const, label: f.name })),
    ];
  }, [here, shown]);

  return (
    <Page title="Nearby">
      <section className="hero-copy">
        <h1 className="display">
          Help <em className="mark">near you</em>.
        </h1>
        <p className="lead">Real hospitals, pharmacies, police and fire stations within 3 km, from OpenStreetMap.</p>
      </section>

      <CallButtons compact />

      {here?.approximate && (
        <p className="note note-plain">
          <LocateFixed aria-hidden size={18} /> Location is off, so this shows Yaba, Lagos. Allow location to see places near you.
        </p>
      )}

      {best && here && (
        <section className="panel best-help" aria-label="Nearest place to take the patient">
          <span className="label">Nearest {FACILITY_LABELS[best.kind].toLowerCase()}</span>
          <strong className="best-name">{best.name}</strong>
          <span className="dim">{formatDistance(best.distanceM)} away, straight line</span>
          <div className={best.phone ? "btns-2" : "btns"}>
            <a className="btn btn-red btn-center" href={directionsLink(best, here)} target="_blank" rel="noreferrer">
              <Navigation aria-hidden size={20} />
              <span className="btn-text">Directions</span>
            </a>
            {best.phone && (
              <a className="btn btn-dark btn-center" href={`tel:${best.phone.replace(/[^\d+]/g, "")}`}>
                <Phone aria-hidden size={20} />
                <span className="btn-text">Call ahead</span>
              </a>
            )}
          </div>
        </section>
      )}

      {here && <LiveMap center={here} markers={markers} radiusM={3000} height={240} label="Map of nearby help" />}

      <div className="chips" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className={filter === f.id ? "chip chip-on" : "chip"} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {loading && !facilities && <p className="dim">Finding places near you…</p>}
      {error && <p className="note note-red">{error} Call 767 or 112 if you need help now.</p>}
      {facilities && !error && shown.length === 0 && <p className="dim">Nothing of this kind is mapped within 3 km.</p>}

      <ul className="place-list">
        {shown.map((f) => {
          const Icon = ICONS[f.kind];
          return (
            <li key={f.id} className="place">
              <span className="place-icon" aria-hidden>
                <Icon size={20} />
              </span>
              <span className="row-body">
                <strong>{f.name}</strong>
                <small>
                  {FACILITY_LABELS[f.kind]}, {formatDistance(f.distanceM)}
                </small>
              </span>
              {f.phone && (
                <a className="icon-btn" href={`tel:${f.phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${f.name}`}>
                  <Phone aria-hidden size={20} />
                </a>
              )}
              {here && (
                <a className="icon-btn" href={directionsLink(f, here)} target="_blank" rel="noreferrer" aria-label={`Directions to ${f.name}`}>
                  <Navigation aria-hidden size={20} />
                </a>
              )}
            </li>
          );
        })}
      </ul>

      <button type="button" className="btn btn-ghost btn-center" onClick={() => void load()} disabled={loading}>
        <RefreshCw aria-hidden size={18} />
        <span className="btn-text">{loading ? "Looking…" : "Look again"}</span>
      </button>

      <p className="small dim">Map data from OpenStreetMap contributors. Places may be missing or closed: if someone is seriously ill, call 767 or 112 first.</p>
      <Disclaimer />
    </Page>
  );
}
