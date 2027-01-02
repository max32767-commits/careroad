import { toGrid, REGION_GEO } from "@/lib/grid";
import { SIDO_INFO, midRegionOf } from "@/lib/regions";
import { svcKey } from "@/lib/apiKey";
import { midForecast, wetKind } from "@/lib/midForecast";

// 기상청 단기예보(D+0~3) + 중기예보(D+4~10) + 에어코리아 -> 시나리오(sunny/rain/snow/sleet/heat/dust) 매핑
// 키가 없거나 호출 실패 시 { ok:false } 반환 -> 클라이언트는 '예보 준비 중' 표시 (예시 날씨를 쓰지 않음)
export const revalidate = 1800; // 30분 캐시

const KST = () => new Date(Date.now() + 9 * 3600 * 1000);

function ymd(d) {
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}

function baseDate() {
  // 발표 기준: 02시 발표분을 안전하게 사용 (KST)
  const now = KST();
  if (now.getUTCHours() < 3) now.setUTCDate(now.getUTCDate() - 1);
  return ymd(now);
}

/* PTY(강수형태): 0 없음 · 1 비 · 2 비/눈 · 3 눈 · 4 소나기. ptys: 그날 시간대별 값 모음 */
function scenarioOf(ptys, tmp, pmBad) {
  if (pmBad) return "dust";
  const wet = wetKind([1, 2, 4].some((v) => ptys.has(v)), [2, 3].some((v) => ptys.has(v)));
  if (wet) return wet;
  if (tmp >= 33) return "heat";
  return "sunny";
}

export async function GET(request) {
  const key = svcKey(process.env.DATA_GO_KEY);
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const region = searchParams.get("region") || "강릉";
  // 전국화: lat/lon/sido 직접 전달 우선, 없으면 데모 지역명 매핑 폴백
  const fallback = REGION_GEO[region] || REGION_GEO["강릉"];
  const lat = Number(searchParams.get("lat")) || fallback.lat;
  const lon = Number(searchParams.get("lon")) || fallback.lon;
  const sido = searchParams.get("sido") || fallback.sido;
  let areaCode = Number(searchParams.get("areaCode")) || null;
  if (!areaCode) {
    const hit = Object.entries(SIDO_INFO).find(([, v]) => v.air === sido);
    areaCode = hit ? Number(hit[0]) : 32;
  }
  const { nx, ny } = toGrid(lat, lon);

  try {
    // 1) 단기예보 (D+0~3): 일별 PTY 종류, TMP 최대값 집계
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
      byDate[d] = byDate[d] || { ptys: new Set(), tmp: -99 };
      if (it.category === "PTY") byDate[d].ptys.add(Number(it.fcstValue) || 0);
      if (it.category === "TMP") byDate[d].tmp = Math.max(byDate[d].tmp, Number(it.fcstValue) || -99);
    }

    // 2) 에어코리아: 시도 실시간 PM2.5 등급 (3 이상 = 나쁨 계열)
    let pmGrade = null; /* 1 좋음 ~ 4 매우 나쁨, 못 받으면 null */
    try {
      const airUrl =
        `https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty` +
        `?serviceKey=${key}&returnType=json&numOfRows=1&pageNo=1&sidoName=${encodeURIComponent(sido)}&ver=1.0`;
      const airRes = await fetch(airUrl, { next: { revalidate: 1800 } });
      const airJson = await airRes.json();
      const grade = Number(airJson?.response?.body?.items?.[0]?.pm25Grade);
      if (grade >= 1 && grade <= 4) pmGrade = grade;
    } catch (_) {}
    const pmBad = pmGrade != null && pmGrade >= 3;

    /* 새벽 3시 전에는 어제 02시 발표분을 쓰므로 지난 날짜는 제외 (offset 0 = 오늘) */
    const today = ymd(KST());
    const dates = Object.keys(byDate).filter((d) => d >= today).sort().slice(0, 4);
    const days = dates.map((d, i) => ({
      offset: i,
      tier: "short",
      date: `${Number(d.slice(4, 6))}.${Number(d.slice(6, 8))}`,
      w: scenarioOf(byDate[d].ptys, byDate[d].tmp, pmBad),
      temp: byDate[d].tmp > -99 ? `${byDate[d].tmp}°` : null,
    }));

    // 3) 중기예보 (D+4~10): 받은 날만 추가, 실패해도 단기까지는 반환
    const { midLand, midTa } = midRegionOf(areaCode, searchParams.get("sigungu") || region);
    const mid = await midForecast({ key, midLand, midTa, kst: KST() }).catch((e) => ({ days: [], reason: e?.message || "error" }));
    days.push(...mid.days);

    return Response.json({ ok: true, region, days, pmBad, pmGrade, midOk: mid.days.length > 0, ...(mid.reason ? { midReason: mid.reason } : {}) });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
