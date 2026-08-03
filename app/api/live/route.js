import { toGrid, REGION_GEO } from "@/lib/grid";

// 기상청 단기예보 + 에어코리아 -> 앱 시나리오(sunny/rain/heat/dust) 매핑
// 키가 없거나 호출 실패 시 { ok:false } 반환 -> 클라이언트는 데모 데이터 유지
export const revalidate = 1800; // 30분 캐시

function baseDate() {
  // 발표 기준: 02시 발표분을 안전하게 사용 (KST)
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  if (now.getUTCHours() < 3) now.setUTCDate(now.getUTCDate() - 1);
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function scenarioOf(pty, tmp, pmBad) {
  if (pmBad) return "dust";
  if (pty > 0) return "rain";
  if (tmp >= 33) return "heat";
  return "sunny";
}

export async function GET(request) {
  const key = process.env.DATA_GO_KEY;
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const region = searchParams.get("region") || "강릉";
  // 전국화: lat/lon/sido 직접 전달 우선, 없으면 데모 지역명 매핑 폴백
  const fallback = REGION_GEO[region] || REGION_GEO["강릉"];
  const lat = Number(searchParams.get("lat")) || fallback.lat;
  const lon = Number(searchParams.get("lon")) || fallback.lon;
  const sido = searchParams.get("sido") || fallback.sido;
  const { nx, ny } = toGrid(lat, lon);

  try {
    // 1) 단기예보 (D+0~3): 일별 PTY 최대값, TMP 최대값 집계
    const fcstUrl =
      `https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst` +
      `?serviceKey=${key}&numOfRows=900&pageNo=1&dataType=JSON` +
      `&base_date=${baseDate()}&base_time=0200&nx=${nx}&ny=${ny}`;
    const fcstRes = await fetch(fcstUrl, { next: { revalidate: 1800 } });
    const fcstJson = await fcstRes.json();
    const items = fcstJson?.response?.body?.items?.item || [];

    const byDate = {};
    for (const it of items) {
      const d = it.fcstDate;
      byDate[d] = byDate[d] || { pty: 0, tmp: -99 };
      if (it.category === "PTY") byDate[d].pty = Math.max(byDate[d].pty, Number(it.fcstValue) || 0);
      if (it.category === "TMP") byDate[d].tmp = Math.max(byDate[d].tmp, Number(it.fcstValue) || -99);
    }

    // 2) 에어코리아: 시도 실시간 PM2.5 등급 (2 이상 = 나쁨 계열)
    let pmBad = false;
    try {
      const airUrl =
        `https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty` +
        `?serviceKey=${key}&returnType=json&numOfRows=1&pageNo=1&sidoName=${encodeURIComponent(sido)}&ver=1.0`;
      const airRes = await fetch(airUrl, { next: { revalidate: 1800 } });
      const airJson = await airRes.json();
      const grade = Number(airJson?.response?.body?.items?.[0]?.pm25Grade || 1);
      pmBad = grade >= 3;
    } catch (_) {}

    const dates = Object.keys(byDate).sort().slice(0, 4);
    const days = dates.map((d) => ({
      date: `${Number(d.slice(4, 6))}.${Number(d.slice(6, 8))}`,
      w: scenarioOf(byDate[d].pty, byDate[d].tmp, pmBad),
      temp: byDate[d].tmp > -99 ? `${byDate[d].tmp}\u00B0` : null,
    }));

    return Response.json({ ok: true, region, days, pmBad });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
