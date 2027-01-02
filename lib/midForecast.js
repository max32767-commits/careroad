import { unstable_cache } from "next/cache";

/* 기상청 중기예보 (육상 getMidLandFcst + 기온 getMidTa)
   - 2026.11.26 이후 매일 18시 1회만 발표 (이전: 06시·18시). 06시 발표분을 요청하면 자료가 없음
   - 예보 항목 번호 n은 '발표일로부터 n일 뒤'라서, 어제 발표분이면 오늘 기준으로는 n-1일 뒤
   - 18시 발표는 5~10일 뒤를 다룸 -> 발표 직후에는 오늘+4일이 비므로 전날 발표분으로 채움
   - 자료가 없는 날은 넣지 않음 (추정값을 만들지 않음) */
const DAY = 24 * 3600 * 1000;
const ymd = (d) => d.toISOString().slice(0, 10).replaceAll("-", "");

/* 지금 쓸 수 있는 가장 최근 18시 발표가 며칠 전 것인지 (반영 지연 10분 여유). kst: KST 시각을 UTC 필드에 담은 Date */
export function latestIssueAge(kst) {
  return kst.getUTCHours() * 60 + kst.getUTCMinutes() >= 18 * 60 + 10 ? 0 : 1;
}

/* 받은 자료만 30분 캐시 (오류·빈 응답은 throw되어 캐시되지 않음) */
const fetchItem = unstable_cache(async (url) => {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error("http-" + res.status);
  const json = await res.json().catch(() => null);
  const code = json?.response?.header?.resultCode;
  const item = json?.response?.body?.items?.item;
  const first = Array.isArray(item) ? item[0] : item;
  if (!first) throw new Error(code != null ? "code-" + code : "no-json");
  return first;
}, ["mid-item"], { revalidate: 1800 });
const midItem = (op, query) => fetchItem(`https://apis.data.go.kr/1360000/MidFcstInfoService/${op}${query}`);

/* 비·눈 구분: 둘 다 있으면 sleet(비/눈), 하나면 rain 또는 snow, 없으면 null */
export function wetKind(rain, snow) {
  return rain && snow ? "sleet" : snow ? "snow" : rain ? "rain" : null;
}

/* 중기 시나리오: 하늘상태 문구 + 강수확률 + 최고기온 */
function midScenarioOf(wf, rnSt, taMax) {
  const wet = wetKind(/비|소나기/.test(wf), /눈/.test(wf)) || (rnSt >= 60 ? "rain" : null);
  if (wet) return wet;
  if (taMax != null && taMax >= 33) return "heat";
  return "sunny";
}

const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

/* 오늘+4 ~ 오늘+10일 중 실제로 받은 날만 반환 { days, reason } */
export async function midForecast({ key, midLand, midTa, kst }) {
  const found = new Map();
  let reason = null;
  const age = latestIssueAge(kst);
  for (const daysAgo of [age, age + 1]) {
    const q = `?serviceKey=${key}&numOfRows=10&pageNo=1&dataType=JSON&tmFc=${ymd(new Date(kst.getTime() - daysAgo * DAY))}1800`;
    const [land, ta] = await Promise.allSettled([
      midItem("getMidLandFcst", `${q}&regId=${midLand}`),
      midItem("getMidTa", `${q}&regId=${midTa}`),
    ]);
    if (land.status === "rejected") {
      reason = reason || land.reason?.message || "error";
    } else {
      for (let n = 4; n <= 10; n++) {
        const offset = n - daysAgo;
        if (offset < 4 || found.has(offset)) continue;
        /* 4~7일 뒤는 오전/오후로 나뉘고 8~10일 뒤는 하루 단위 */
        const pick = (name) => [land.value[name + n + "Am"], land.value[name + n + "Pm"], land.value[name + n]].filter((v) => v != null && v !== "");
        const wf = pick("wf").join("/");
        if (!wf) continue;
        const rnSt = Math.max(0, ...pick("rnSt").map((v) => num(v) || 0));
        const taMax = ta.status === "fulfilled" ? num(ta.value["taMax" + n]) : null;
        const d = new Date(kst.getTime() + offset * DAY);
        found.set(offset, {
          offset, tier: "mid", date: `${d.getUTCMonth() + 1}.${d.getUTCDate()}`,
          w: midScenarioOf(wf, rnSt, taMax), temp: taMax != null ? `${taMax}°` : null,
        });
      }
    }
    if (found.has(4)) break;
  }
  return { days: [...found.values()].sort((a, b) => a.offset - b.offset), reason: found.size ? null : reason || "empty" };
}
