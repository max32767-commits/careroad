import { toGrid, REGION_GEO } from "@/lib/grid";
import { SIDO_INFO, midRegionOf } from "@/lib/regions";
import { svcKey } from "@/lib/apiKey";

// 기상청 단기예보(D+0~3) + 중기예보(D+4~10) + 에어코리아 -> 시나리오(sunny/rain/heat/dust) 매핑
// 키가 없거나 호출 실패 시 { ok:false } 반환 -> 클라이언트는 데모 데이터 유지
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

/* 중기예보 발표시각: 06시/18시 (발표 직후 반영 지연 고려해 10분 여유) */
function midTmFc() {
  const now = KST();
  const h = now.getUTCHours(), m = now.getUTCMinutes();
  if (h > 18 || (h === 18 && m >= 10)) return ymd(now) + "1800";
  if (h > 6 || (h === 6 && m >= 10)) return ymd(now) + "0600";
  now.setUTCDate(now.getUTCDate() - 1);
  return ymd(now) + "1800";
}

function scenarioOf(pty, tmp, pmBad) {
  if (pmBad) return "dust";
  if (pty > 0) return "rain";
  if (tmp >= 33) return "heat";
  return "sunny";
}

/* 중기 시나리오: 하늘상태 문구 + 강수확률 + 최고기온 */
function midScenarioOf(wf, rnSt, taMax) {
  const rainy = /비|소나기|눈/.test(wf || "") || (Number(rnSt) || 0) >= 60;
  if (rainy) return "rain";
  if ((Number(taMax) || 0) >= 33) return "heat";
  return "sunny";
}

const mmdd = (d) => `${d.getUTCMonth() + 1}.${d.getUTCDate()}`;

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

    // 2) 에어코리아: 시도 실시간 PM2.5 등급 (3 이상 = 나쁨 계열)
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
    const days = dates.map((d, i) => ({
      offset: i,
      tier: "short",
      date: `${Number(d.slice(4, 6))}.${Number(d.slice(6, 8))}`,
      w: scenarioOf(byDate[d].pty, byDate[d].tmp, pmBad),
      temp: byDate[d].tmp > -99 ? `${byDate[d].tmp}°` : null,
    }));

    // 3) 중기예보 (D+4~10): 육상(강수확률·하늘) + 기온(최고/최저), 실패해도 단기까지는 반환
    let midOk = false;
    try {
      const { midLand, midTa } = midRegionOf(areaCode, searchParams.get("sigungu") || region);
      const tmFc = midTmFc();
      const midBase = `?serviceKey=${key}&numOfRows=10&pageNo=1&dataType=JSON&tmFc=${tmFc}`;
      const [landRes, taRes] = await Promise.all([
        fetch(`https://apis.data.go.kr/1360000/MidFcstInfoService/getMidLandFcst${midBase}&regId=${midLand}`, { next: { revalidate: 1800 } }),
        fetch(`https://apis.data.go.kr/1360000/MidFcstInfoService/getMidTa${midBase}&regId=${midTa}`, { next: { revalidate: 1800 } }),
      ]);
      const landJson = await landRes.json().catch(() => null);
      const taJson = await taRes.json().catch(() => null);
      let land = landJson?.response?.body?.items?.item || null;
      if (Array.isArray(land)) land = land[0] || null;
      let ta = taJson?.response?.body?.items?.item || null;
      if (Array.isArray(ta)) ta = ta[0] || null;

      if (land || ta) {
        const today = KST();
        for (let n = 4; n <= 10; n++) {
          // n=4~7: 오전/오후 분리, n=8~10: 단일 값
          const wf = land ? (n <= 7 ? [land[`wf${n}Am`], land[`wf${n}Pm`]].filter(Boolean).join("/") : land[`wf${n}`]) : "";
          const rnSt = land
            ? (n <= 7 ? Math.max(Number(land[`rnSt${n}Am`]) || 0, Number(land[`rnSt${n}Pm`]) || 0) : Number(land[`rnSt${n}`]) || 0)
            : 0;
          const taMax = ta ? Number(ta[`taMax${n}`]) : null;
          const d = new Date(today);
          d.setUTCDate(d.getUTCDate() + n);
          days.push({
            offset: n,
            tier: "mid",
            date: mmdd(d),
            w: midScenarioOf(wf, rnSt, taMax),
            temp: taMax != null && !Number.isNaN(taMax) ? `${taMax}°` : null,
          });
        }
        midOk = true;
      }
    } catch (_) {}

    return Response.json({ ok: true, region, days, pmBad, midOk });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
