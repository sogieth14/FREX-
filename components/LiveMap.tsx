"use client";

import { useEffect, useRef } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import { getConfig } from "@/lib/client/live";

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  kind: "incident" | "accepted" | "pending" | "declined" | "idle" | "me" | "place";
  label: string;
}

/**
 * OpenStreetMap tiles via Leaflet (no key needed), darkened to fit the app. Shows the scene, the current
 * search radius, and responders coloured by alert status.
 */
export function LiveMap({
  markers,
  radiusM,
  center,
  height = 260,
  label = "Map of the emergency and nearby responders",
}: {
  markers: MapMarker[];
  radiusM?: number;
  center: { lat: number; lng: number };
  height?: number;
  label?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const fittedRef = useRef<string>("");
  const leafletRef = useRef<typeof import("leaflet") | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([import("leaflet"), getConfig().catch(() => null)]).then(([L, config]) => {
      if (cancelled || !host.current || mapRef.current) return;
      leafletRef.current = L;
      const map = L.map(host.current, { zoomControl: false, attributionControl: true }).setView([center.lat, center.lng], 15);
      if (config?.integrations.maps) {
        // Geoapify dark tiles, through our server so the key stays private.
        L.tileLayer("/api/tiles/{z}/{x}/{y}", {
          maxZoom: 20,
          attribution:
            'Powered by <a href="https://www.geoapify.com/">Geoapify</a> | &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map);
      } else {
        // No Geoapify key: standard OpenStreetMap tiles, darkened in CSS.
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          className: "frex-tiles",
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(map);
      }
      L.control.zoom({ position: "bottomright" }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      draw();
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!L || !map || !layer) return;
    layer.clearLayers();
    if (radiusM) {
      L.circle([center.lat, center.lng], {
        radius: radiusM,
        color: "#d92d3a",
        weight: 1.5,
        dashArray: "6 6",
        fillColor: "#d92d3a",
        fillOpacity: 0.08,
      }).addTo(layer);
    }
    for (const m of markers) {
      const icon = L.divIcon({
        className: "",
        html: `<div class="pin pin-${m.kind}" title="${m.label.replace(/"/g, "")}"><span></span></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      L.marker([m.lat, m.lng], { icon, keyboard: false, title: m.label }).bindTooltip(m.label, { direction: "top", offset: [0, -12] }).addTo(layer);
    }
    const key = `${radiusM}-${markers.length}`;
    if (fittedRef.current !== key) {
      fittedRef.current = key;
      const pts = markers.map((m) => [m.lat, m.lng] as [number, number]);
      if (radiusM) {
        const bounds = L.latLng(center.lat, center.lng).toBounds(radiusM * 2.2);
        pts.push([bounds.getNorth(), bounds.getEast()], [bounds.getSouth(), bounds.getWest()]);
      }
      if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [24, 24], maxZoom: 16 });
      else map.setView([center.lat, center.lng], 15);
    }
  }

  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markers, radiusM, center.lat, center.lng]);

  return <div ref={host} className="map" style={{ height }} role="img" aria-label={label} />;
}
