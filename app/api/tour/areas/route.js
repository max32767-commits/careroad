import { svcKey } from "@/lib/apiKey";

/* TourAPI(KorService2) areaCode2 프록시
   - areaCode 미지정: 시도 목록 / 지정: 해당 시도의 시군구 목록
   - 지역코드는 사실상 고정이라 24시간 캐시 */
export const revalidate = 86400;

export async function GET(request) {
  const key = process.env.TOUR_API_KEY || process.env.DATA_GO_KEY;
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const areaCode = searchParams.get("areaCode") || "";

  try {
    const url =
      `https://apis.data.go.kr/B551011/KorService2/areaCode2` +
      `?serviceKey=${svcKey(key)}&numOfRows=50&pageNo=1` +
      `&MobileOS=ETC&MobileApp=CareRoad&_type=json` +
      (areaCode ? `&areaCode=${areaCode}` : "");
    const res = await fetch(url, { next: { revalidate: 86400 } });
    const json = await res.json();
    let items = json?.response?.body?.items?.item || [];
    if (!Array.isArray(items)) items = [items];

    const list = items
      .filter((it) => it && it.code)
      .map((it) => ({ code: Number(it.code), name: it.name }));
    if (!list.length) return Response.json({ ok: false, reason: "empty" });

    return Response.json({ ok: true, areaCode: areaCode || null, list });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
