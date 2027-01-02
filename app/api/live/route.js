import { toGrid, REGION_GEO } from "@/lib/grid";
import { SIDO_INFO, midRegionOf } from "@/lib/regions";
import { svcKey } from "@/lib/apiKey";
import { midForecast, wetKind } from "@/lib/midForecast";
import { unstable_cache } from "next/cache";

// 기상청 단기예보(D+0~3) + 중기예보(D+4~10) + 에어코리아 -> 시나리오(sunny/rain/snow/sleet/heat/dust) 매핑
// 키가 없거나 호출 실패 시 { ok:false } 반환 -> 클라이언트는 '예보 준비 중' 표시 (예시 날씨를 쓰지 않음)
// 받은 예보만 30분 캐시 - 오류 응답은 캐시하지 않음
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAY = 24 * 3600 * 1000;
const KST = () => new Date(Date.now() + 9 * 3600 * 1000);
const ymd = (d) => d.toISOString().slice(0, 10).replaceAll("-", "");

/* 쓸 수 있는 단기예보 발표 [날짜, 시각] 두 개 (최신 먼저)
   - 02시 발표는 3시부터 사용. 그 전에는 어제 23시 발표로 오늘 하루를 모두 봄 */
function issues(kst) {
  const yesterday = ymd(new Date(kst.getTime() - DAY));
  return kst.getUTCHours() >= 3 ? [[ymd(kst), "0200"], [yesterday, "2300"]] : [[yesterday, "2300"], [yesterday, "2000"]];
}

async function getItems(url, timeout) {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error("http-" + res.status);
  const body = (await res.json())?.response?.body; /* 게이트웨이 오류(XML)는 여기서 throw */
  const list = body?.items?.item || body?.items;
  if (!Array.isArray(list) || !list.length) throw new Error("empty");
  return list;
}

/* 단기예보를 날짜별로 요약 { 날짜: { ptys, tmp, last } }
   - 02시 발표는 900줄이 넘어 D+3 새벽에서 잘리므로 두 쪽으로 나눠 모두 받음 (둘째 쪽은 한 번 더 시도) */
const shortByDate = unstable_cache(async (base) => {
  const page = (n) => getItems(base + "&numOfRows=900&pageNo=" + n, 7000);
  const pages = await Promise.all([page(1), page(2).catch(() => page(2)).catch(() => [])]);
  const byDate = {};
  for (const it of pages.flat()) {
    const d = (byDate[it.fcstDate] = byDate[it.fcstDate] || { ptys: [], tmp: null, last: "" });
    const v = Number(it.fcstValue);
    if (it.category === "PTY" && !d.ptys.includes(v)) d.ptys.push(v || 0);
    if (it.category === "TMP" && !Number.isNaN(v)) { d.tmp = d.tmp == null ? v : Math.max(d.tmp, v); if (it.fcstTime > d.last) d.last = it.fcstTime; }
  }
  return byDate;
}, ["live-short"], { revalidate: 1800 });

/* 시도 실시간 PM2.5 등급 (1 좋음 ~ 4 매우 나쁨) - 첫 측정소가 점검 중이면 다음 측정소 */
const pmGradeOf = unstable_cache(async (url) => {
  const hit = (await getItems(url, 4000)).map((x) => Number(x.pm25Grade)).find((g) => g >= 1 && g <= 4);
  if (!hit) throw new Error("no-grade");
  return hit;
}, ["live-pm"], { revalidate: 1800 });

/* PTY(강수형태): 0 없음 · 1 비 · 2 비/눈 · 3 눈 · 4 소나기. ptys: 그날 나온 값 모음 */
function scenarioOf(ptys, tmp, pmBad) {
  if (pmBad) return "dust";
  const wet = wetKind([1, 2, 4].some((v) => ptys.includes(v)), [2, 3].some((v) => ptys.includes(v)));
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

  const kst = KST();

  /* 1) 단기예보 (D+0~3): 최신 발표를 못 받으면 바로 앞 발표로 */
  const short = (async () => {
    for (const [date, time] of issues(kst)) {
      try {
        return await shortByDate(
          `https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst` +
          `?serviceKey=${key}&dataType=JSON&base_date=${date}&base_time=${time}&nx=${nx}&ny=${ny}`);
      } catch (_) {}
    }
    return {};
  })();

  /* 2) 에어코리아: 오늘 측정값 (3 이상 = 나쁨 계열). 못 받으면 null */
  const air = pmGradeOf(
    `https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty` +
    `?serviceKey=${key}&returnType=json&numOfRows=10&pageNo=1&sidoName=${encodeURIComponent(sido)}&ver=1.0`).catch(() => null);

  /* 3) 중기예보 (D+4~10): 받은 날만. 셋은 서로 실패해도 나머지를 그대로 씀 */
  const { midLand, midTa } = midRegionOf(areaCode, searchParams.get("sigungu") || region);
  const [byDate, pmGrade, mid] = await Promise.all([
    short, air, midForecast({ key, midLand, midTa, kst }).catch((e) => ({ days: [], reason: e?.message || "error" })),
  ]);
  const pmBad = pmGrade != null && pmGrade >= 3;

  const days = [];
  for (let i = 0; i <= 3; i++) {
    const d = ymd(new Date(kst.getTime() + i * DAY));
    const v = byDate[d];
    if (!v || v.tmp == null || v.last < "1500") continue; /* 낮 기온까지 있는 날만 (새벽에서 끊긴 날은 제외) */
    days.push({
      offset: i,
      tier: "short",
      date: `${Number(d.slice(4, 6))}.${Number(d.slice(6, 8))}`,
      w: scenarioOf(v.ptys, v.tmp, pmBad && i === 0), /* 미세먼지는 오늘 측정값이라 오늘만 */
      temp: `${v.tmp}°`,
    });
  }
  days.push(...mid.days);
  if (!days.length) return Response.json({ ok: false, reason: "fetch-failed" });

  return Response.json({ ok: true, region, days, pmBad, pmGrade, shortOk: days.some((x) => x.tier === "short"), midOk: mid.days.length > 0, ...(mid.reason ? { midReason: mid.reason } : {}) });
}
