import { svcKey } from "@/lib/apiKey";
import { SIDO_INFO, inSido } from "@/lib/regions";

/* 지역 목록 프록시 (TourAPI KorService2 ldongCode2 - 법정동 코드)
   - areaCode 미지정: 시도 목록(고정 테이블) / 지정: 해당 시도의 시군구 목록
   - 지역코드는 사실상 고정이라 24시간 캐시 */
export const revalidate = 86400;

export async function GET(request) {
  const key = process.env.TOUR_API_KEY || process.env.DATA_GO_KEY;
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const areaCode = searchParams.get("areaCode") || "";

  if (!areaCode) {
    const list = Object.entries(SIDO_INFO).map(([code, s]) => ({ code: Number(code), name: s.full }));
    return Response.json({ ok: true, areaCode: null, list });
  }
  const sido = SIDO_INFO[areaCode];
  if (!sido) return Response.json({ ok: false, reason: "no-area" });
  /* 세종은 시군구가 없음 -> 시 전체를 한 항목으로 */
  if (sido.ldong.length > 2) {
    return Response.json({ ok: true, areaCode, list: [{ code: Number(sido.ldong), name: sido.full }] });
  }

  try {
    const url =
      `https://apis.data.go.kr/B551011/KorService2/ldongCode2` +
      `?serviceKey=${svcKey(key)}&numOfRows=100&pageNo=1` +
      `&MobileOS=ETC&MobileApp=CareRoad&_type=json&lDongRegnCd=${sido.ldong}`;
    const res = await fetch(url, { next: { revalidate: 86400 } });
    const json = await res.json();
    let items = json?.response?.body?.items?.item || [];
    if (!Array.isArray(items)) items = [items];

    const list = items
      .filter((it) => it && it.code && inSido(areaCode, it.name))
      .map((it) => ({ code: String(it.code), name: it.name }));
    if (!list.length) return Response.json({ ok: false, reason: "empty" });

    return Response.json({ ok: true, areaCode, list });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
