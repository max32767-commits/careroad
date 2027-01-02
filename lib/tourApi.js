import { unstable_cache } from "next/cache";
import { SIDO_INFO, ldongQuery } from "@/lib/regions";

/* 한국관광공사 API(B551011) 공용 조회
   - 관광공사는 장애 중에도 HTTP 200 + 빈 목록/오류 JSON을 줄 때가 있어, fetch 캐시를 쓰면
     빈 결과가 최대 24시간 남음 -> 목록이 있는 응답만 캐시하고 빈 결과·오류는 캐시하지 않음
   - 이미 캐시된 목록은 만료 뒤 재조회가 실패해도 그대로 보여줌 (unstable_cache 기본 동작) */
class EmptyResult extends Error {}

const TIMEOUT_MS = 10000;

async function fetchFilled(url) {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error("http-" + res.status);
  const json = await res.json(); /* 게이트웨이 오류(XML 등)는 여기서 throw */
  let items = json?.response?.body?.items?.item || [];
  if (!Array.isArray(items)) items = [items];
  items = items.filter(Boolean);
  if (items.length) return items;
  const code = json?.response?.header?.resultCode;
  if (Number(code) === 0) throw new EmptyResult("empty");
  throw new Error("upstream-" + code);
}

/* ttl(초) 동안 캐시되는 목록 조회. throw하지 않고 { items, failed }로 반환
   - failed: 오류·시간 초과 (정상 응답인데 결과가 없으면 false) */
export async function tourItems(url, ttl) {
  try {
    return { items: await unstable_cache(fetchFilled, ["tour-items"], { revalidate: ttl })(url), failed: false };
  } catch (e) {
    return { items: [], failed: !(e instanceof EmptyResult) };
  }
}

const HOST = "https://apis.data.go.kr/B551011";
const COMMON = "&MobileOS=ETC&MobileApp=CareRoad&_type=json";

/* 시도 안의 시군구 목록 (법정동 코드, 24시간 캐시) */
export function sigunguItems(key, areaCode) {
  return tourItems(`${HOST}/KorService2/ldongCode2?serviceKey=${key}&numOfRows=100&pageNo=1${COMMON}&lDongRegnCd=${SIDO_INFO[areaCode].ldong}`, 86400);
}

/* 지역 기반 관광정보 목록
   - 수원시처럼 구가 있는 시는 자료가 구 코드(수원시 팔달구 등)에만 있어 시 코드로는 비거나 적게 나옴
     -> 모자라면 그 시의 구를 함께 조회해 번갈아 합침 */
export async function areaItems({ service = "KorService2", key, areaCode, sigunguCode, rows, extra = "", ttl }) {
  const list = (code) => tourItems(`${HOST}/${service}/areaBasedList2?serviceKey=${key}&numOfRows=${rows}&pageNo=1${COMMON}&arrange=O${extra}${ldongQuery(areaCode, code)}`, ttl);
  const own = await list(sigunguCode);
  if (own.failed || !sigunguCode || own.items.length >= rows || SIDO_INFO[areaCode].ldong.length > 2) return own;
  const all = (await sigunguItems(key, areaCode)).items;
  const name = all.find((x) => String(x.code) === String(sigunguCode))?.name;
  const gu = name ? all.filter((x) => String(x.name).startsWith(name + " ")) : [];
  if (!gu.length) return own;
  const parts = [own, ...(await Promise.all(gu.map((x) => list(x.code))))];
  const items = [];
  for (let i = 0; i < rows; i++) for (const p of parts) if (p.items[i]) items.push(p.items[i]);
  return { items: items.slice(0, rows), failed: parts.some((p) => p.failed) };
}

/* 최종 응답은 CDN에만 짧게 보관 (정상 5분, 일부만 실패하면 1분)
   - 통째로 실패한 응답은 보관하지 않음 -> 화면이 잠시 뒤 다시 물으면 바로 새로 조회
   -> 정말 결과가 없는 지역도 같은 주소는 5분에 한 번만 관광공사에 다시 물어봄 */
export function tourJson(data, failed) {
  return Response.json(data, { headers: { "Cache-Control": failed && !data.ok ? "no-store" : "public, s-maxage=" + (failed ? 60 : 300) } });
}
