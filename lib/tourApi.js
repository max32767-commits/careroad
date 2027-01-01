import { unstable_cache } from "next/cache";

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

/* 최종 응답은 CDN에만 짧게 보관 (정상 5분, 일부라도 실패하면 1분)
   -> 정말 결과가 없는 지역도 같은 주소는 5분에 한 번만 관광공사에 다시 물어봄 */
export function tourJson(data, failed) {
  return Response.json(data, { headers: { "Cache-Control": "public, s-maxage=" + (failed ? 60 : 300) } });
}
