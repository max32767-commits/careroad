"use client";

import { useEffect, useRef } from "react";

/* 무료 지도: Leaflet + OpenStreetMap (키 불필요)
   추후 카카오맵 JS SDK 발급 시 tileLayer만 교체하면 됨 */
export default function MapView({ center, zoom = 13, markers = [], line = false, height = 220 }) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      const L = mod.default || mod;
      if (cancelled || !boxRef.current) return;
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }

      const map = L.map(boxRef.current, { scrollWheelZoom: false, attributionControl: true })
        .setView(center, zoom);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors", maxZoom: 19,
      }).addTo(map);

      const pts = [];
      markers.forEach((m, i) => {
        if (m.lat == null || m.lng == null) return;
        const dot = L.circleMarker([m.lat, m.lng], {
          radius: 9, color: "#FFFFFF", weight: 2.5,
          fillColor: m.color || "#0E8A6D", fillOpacity: 1,
        }).addTo(map);
        const title = (m.order ? m.order + ". " : "") + m.label;
        dot.bindPopup("<b>" + title + "</b>" + (m.sub ? "<br/>" + m.sub : ""));
        pts.push([m.lat, m.lng]);
      });
      if (line && pts.length > 1) {
        L.polyline(pts, { color: "#0E8A6D", weight: 3, dashArray: "6 6", opacity: 0.85 }).addTo(map);
      }
      if (pts.length > 1) map.fitBounds(pts, { padding: [28, 28] });
      mapRef.current = map;
    });
    return () => {
      cancelled = true;
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
    };
  }, [JSON.stringify(markers), line]);

  return (
    <div
      ref={boxRef}
      style={{ height, borderRadius: 16, overflow: "hidden", isolation: "isolate", zIndex: 0, background: "#EBEEEA" }}
    />
  );
}
