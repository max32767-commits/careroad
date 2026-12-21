/* 안심 인프라 프록시: 심평원(병원·약국) + E-Gen(응급의료기관)
   - 좌표 반경 기반 조회, 30분 캐시
   - 일부 API는 XML만 지원 -> JSON 시도 후 XML 폴백 파싱
   - 실패 시 { ok:false } -> 클라이언트는 안내 문구 표시 */
export const revalidate = 1800;

import { svcKey } from "@/lib/apiKey";

/* 간단 XML <item> 파서 (외부 라이브러리 없이) */
function xmlItems(xml) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(xml))) {
    const obj = {};
    const fieldRe = /<([A-Za-z0-9_]+)>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/\1>/g;
    let f;
    while ((f = fieldRe.exec(m[1]))) obj[f[1]] = f[2].trim();
    items.push(obj);
  }
  return items;
}

/* JSON 우선, 실패 시 XML 폴백으로 item 배열 추출 */
async function fetchItems(url) {
  const res = await fetch(url, { next: { revalidate: 1800 } });
  const text = await res.text();
  try {
    const json = JSON.parse(text);
    let items = json?.response?.body?.items?.item || [];
    if (!Array.isArray(items)) items = [items];
    return items.filter(Boolean);
  } catch (_) {
    return xmlItems(text);
  }
}

/* 하버사인 거리 (km) */
function distKm(lat1, lon1, lat2, lon2) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const fmtDist = (km) => (km == null || Number.isNaN(km) ? null : km < 10 ? `${km.toFixed(1)}km` : `${Math.round(km)}km`);

export async function GET(request) {
  const key = svcKey(process.env.HIRA_KEY || process.env.EGEN_KEY || process.env.DATA_GO_KEY);
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));
  if (!lat || !lon) return Response.json({ ok: false, reason: "no-coord" });

  const infra = { pharmacies: [], er: null, dialysis: null, toilets: null };

  /* 1) 심평원 약국: 좌표 반경 5km (distance는 미터 단위로 반환됨) */
  try {
    const url =
      `https://apis.data.go.kr/B551182/pharmacyInfoService/getParmacyBasisList` +
      `?serviceKey=${key}&pageNo=1&numOfRows=3&_type=json` +
      `&xPos=${lon}&yPos=${lat}&radius=5000`;
    const items = await fetchItems(url);
    infra.pharmacies = items.slice(0, 2).map((it) => ({
      name: it.yadmNm,
      dist: it.distance != null ? fmtDist(Number(it.distance) / 1000) : fmtDist(distKm(lat, lon, Number(it.YPos), Number(it.XPos))),
      tel: it.telno || null,
      open: null, /* 심평원 기본목록엔 운영시간 없음 - UI에서 '전화 확인' 표시 */
      night: false,
    })).filter((p) => p.name);
  } catch (_) {}

  /* 2) E-Gen 응급의료기관: 위치기반 조회 (XML) */
  try {
    const url =
      `https://apis.data.go.kr/B552657/ErmctInfoInqireService/getEgytLcinfoInqire` +
      `?serviceKey=${key}&pageNo=1&numOfRows=1&WGS84_LON=${lon}&WGS84_LAT=${lat}`;
    const items = await fetchItems(url);
    const it = items[0];
    if (it && it.dutyName) {
      const eLat = Number(it.wgs84Lat || it.latitude), eLon = Number(it.wgs84Lon || it.longitude);
      infra.er = {
        name: it.dutyName,
        dist: it.distance != null ? fmtDist(Number(it.distance)) : fmtDist(distKm(lat, lon, eLat, eLon)),
        tel: it.dutyTel1 || null,
        open: "24시간",
      };
    }
  } catch (_) {}

  /* 3) 심평원 병원(내과) - 인공신장실 안내용. 보유 여부는 별도 데이터가 없어 전화 확인 안내 */
  try {
    const url =
      `https://apis.data.go.kr/B551182/hospInfoServicev2/getHospBasisList` +
      `?serviceKey=${key}&pageNo=1&numOfRows=1&_type=json` +
      `&xPos=${lon}&yPos=${lat}&radius=10000&dgsbjtCd=01`;
    if (searchParams.get("debug") === "1") {
      /* 임시 진단: 상위 API 상태만 노출 (키·개인정보 없음) */
      const r = await fetch(url, { cache: "no-store" });
      const t = await r.text();
      return Response.json({ debug: "hosp", status: r.status, head: t.replace(key, "***").slice(0, 400) });
    }
    const items = await fetchItems(url);
    const it = items[0];
    if (it && it.yadmNm) {
      infra.dialysis = {
        name: it.yadmNm,
        dist: it.distance != null ? fmtDist(Number(it.distance) / 1000) : fmtDist(distKm(lat, lon, Number(it.YPos), Number(it.XPos))),
        tel: it.telno || null,
        open: "내과 · 인공신장실 보유 여부 전화 확인",
      };
    }
  } catch (_) {}

  const ok = infra.pharmacies.length > 0 || infra.er != null;
  return Response.json(ok ? { ok: true, infra } : { ok: false, reason: "empty" });
}
