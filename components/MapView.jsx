"use client";

import { useEffect, useRef, useState } from "react";

/* 지도: 카카오맵 JS SDK 우선 (NEXT_PUBLIC_KAKAO_JS_KEY + 카카오 콘솔 웹 플랫폼 도메인 등록 필요)
   SDK 로드 실패(키 없음·도메인 미등록) 시 Leaflet + OpenStreetMap 폴백 (키 불필요) */

let kakaoLoader = null;
function loadKakao(jsKey) {
  if (window.kakao && window.kakao.maps && window.kakao.maps.Map) return Promise.resolve(window.kakao);
  if (!kakaoLoader) {
    kakaoLoader = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${jsKey}&autoload=false`;
      s.onload = () => window.kakao.maps.load(() => resolve(window.kakao));
      s.onerror = (e) => { kakaoLoader = null; reject(e); };
      document.head.appendChild(s);
    });
  }
  return kakaoLoader;
}

/* leaflet zoom(11~15 사용) -> kakao level 근사 변환 */
const kakaoLevel = (zoom) => Math.min(14, Math.max(1, 18 - zoom));

const dotHtml = (color, title) =>
  `<div title="${title}" style="width:18px;height:18px;border-radius:50%;background:${color};` +
  `border:2.5px solid #FFF;box-shadow:0 1px 5px rgba(0,0,0,.3);cursor:pointer;"></div>`;

const popupHtml = (title, sub) =>
  `<div style="background:#FFF;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.18);` +
  `padding:8px 12px;font-size:12px;font-weight:700;color:#171B21;white-space:nowrap;transform:translateY(-6px);">` +
  `${title}${sub ? `<div style="font-weight:600;color:#79828D;margin-top:2px;">${sub}</div>` : ""}</div>`;

export default function MapView({ center, zoom = 13, markers = [], line = false, height = 220 }) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);      /* leaflet 인스턴스 (폴백용) */
  const [engine, setEngine] = useState(null); /* "kakao" | "osm" */

  useEffect(() => {
    let cancelled = false;
    const jsKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;

    /* ---------- 카카오맵 ---------- */
    const drawKakao = (kakao) => {
      if (cancelled || !boxRef.current) return;
      boxRef.current.innerHTML = "";
      const map = new kakao.maps.Map(boxRef.current, {
        center: new kakao.maps.LatLng(center[0], center[1]),
        level: kakaoLevel(zoom),
      });
      const bounds = new kakao.maps.LatLngBounds();
      const pts = [];
      let openPopup = null;
      markers.forEach((m) => {
        if (m.lat == null || m.lng == null) return;
        const pos = new kakao.maps.LatLng(m.lat, m.lng);
        pts.push(pos);
        bounds.extend(pos);
        const title = (m.order ? m.order + ". " : "") + m.label;
        const el = document.createElement("div");
        el.innerHTML = dotHtml(m.color || "#0E8A6D", title);
        const dot = new kakao.maps.CustomOverlay({ position: pos, content: el, yAnchor: 0.5, zIndex: 2 });
        dot.setMap(map);
        const popup = new kakao.maps.CustomOverlay({
          position: pos, content: popupHtml(title, m.sub), yAnchor: 1.6, zIndex: 3,
        });
        el.firstChild.addEventListener("click", () => {
          if (openPopup === popup) { popup.setMap(null); openPopup = null; return; }
          if (openPopup) openPopup.setMap(null);
          popup.setMap(map);
          openPopup = popup;
        });
      });
      if (line && pts.length > 1) {
        new kakao.maps.Polyline({
          map, path: pts, strokeWeight: 3, strokeColor: "#0E8A6D", strokeOpacity: 0.85, strokeStyle: "shortdash",
        });
      }
      if (pts.length > 1) map.setBounds(bounds, 28, 28, 28, 28);
      setEngine("kakao");
    };

    /* ---------- OSM 폴백 ---------- */
    const drawOsm = () => {
      import("leaflet").then((mod) => {
        const L = mod.default || mod;
        if (cancelled || !boxRef.current) return;
        if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
        boxRef.current.innerHTML = "";

        const map = L.map(boxRef.current, { scrollWheelZoom: false, attributionControl: true })
          .setView(center, zoom);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap contributors", maxZoom: 19,
        }).addTo(map);

        const pts = [];
        markers.forEach((m) => {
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
        setEngine("osm");
      });
    };

    if (jsKey) loadKakao(jsKey).then(drawKakao).catch(drawOsm);
    else drawOsm();

    return () => {
      cancelled = true;
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
    };
  }, [JSON.stringify(markers), line]);

  return (
    <div style={{ position: "relative" }}>
      <div
        ref={boxRef}
        style={{ height, borderRadius: 16, overflow: "hidden", isolation: "isolate", zIndex: 0, background: "#EBEEEA" }}
      />
      {engine && (
        <div style={{
          position: "absolute", right: 8, bottom: 8, zIndex: 5, fontSize: 9.5, fontWeight: 700,
          color: "#79828D", background: "rgba(255,255,255,0.85)", borderRadius: 6, padding: "2px 6px",
        }}>
          {engine === "kakao" ? "카카오맵" : "OpenStreetMap"}
        </div>
      )}
    </div>
  );
}
