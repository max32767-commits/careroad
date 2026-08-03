/* TourAPI(KorService2) areaBasedList2 프록시
   - contentTypeId=39(음식점) / 14(문화시설·실내코스) 등
   - 30분 캐시, 실패 시 { ok:false } -> 클라이언트는 데모/빈 상태 유지 */
export const revalidate = 1800;

/* 음식점 cat3 -> 앱 카테고리 매핑 */
const CAT3_MAP = {
  A05020100: "한식",
  A05020200: "양식",
  A05020300: "일식",
  A05020400: "중식",
  A05020700: "기타",
  A05020900: "카페",
};

export async function GET(request) {
  const key = process.env.TOUR_API_KEY || process.env.DATA_GO_KEY;
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const areaCode = searchParams.get("areaCode");
  const sigunguCode = searchParams.get("sigunguCode");
  const contentTypeId = searchParams.get("contentTypeId") || "39";
  const numOfRows = Math.min(Number(searchParams.get("numOfRows")) || 20, 50);
  if (!areaCode) return Response.json({ ok: false, reason: "no-area" });

  try {
    const url =
      `https://apis.data.go.kr/B551011/KorService2/areaBasedList2` +
      `?serviceKey=${encodeURIComponent(key)}&numOfRows=${numOfRows}&pageNo=1` +
      `&MobileOS=ETC&MobileApp=CareRoad&_type=json` +
      `&arrange=O&contentTypeId=${contentTypeId}&areaCode=${areaCode}` +
      (sigunguCode ? `&sigunguCode=${sigunguCode}` : "");
    const res = await fetch(url, { next: { revalidate: 1800 } });
    const json = await res.json();
    let items = json?.response?.body?.items?.item || [];
    if (!Array.isArray(items)) items = [items];

    const list = items
      .filter((it) => it && it.contentid && it.title)
      .map((it) => ({
        contentId: String(it.contentid),
        name: it.title,
        addr: [it.addr1, it.addr2].filter(Boolean).join(" ") || null,
        tel: it.tel || null,
        lat: Number(it.mapy) || null,
        lng: Number(it.mapx) || null,
        cat: CAT3_MAP[it.cat3] || "기타",
        image: it.firstimage || null,
      }));

    return Response.json({ ok: true, contentTypeId, count: list.length, list });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
