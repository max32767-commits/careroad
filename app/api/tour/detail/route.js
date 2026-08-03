import { svcKey } from "@/lib/apiKey";

/* TourAPI(KorService2) 상세 프록시: detailCommon2 + detailIntro2
   - 음식점(39): 영업시간·쉬는날·주차·대표/취급메뉴
   - 1시간 캐시 (상세정보는 자주 안 바뀜) */
export const revalidate = 3600;

const strip = (s) => (s ? String(s).replace(/<br\s*\/?>/gi, " · ").replace(/<[^>]+>/g, "").trim() || null : null);

export async function GET(request) {
  const key = process.env.TOUR_API_KEY || process.env.DATA_GO_KEY;
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const contentId = searchParams.get("contentId");
  const contentTypeId = searchParams.get("contentTypeId") || "39";
  if (!contentId) return Response.json({ ok: false, reason: "no-id" });

  const base =
    `?serviceKey=${svcKey(key)}&MobileOS=ETC&MobileApp=CareRoad&_type=json` +
    `&contentId=${contentId}`;

  try {
    const [commonRes, introRes] = await Promise.all([
      fetch(`https://apis.data.go.kr/B551011/KorService2/detailCommon2${base}`, { next: { revalidate: 3600 } }),
      fetch(`https://apis.data.go.kr/B551011/KorService2/detailIntro2${base}&contentTypeId=${contentTypeId}`, { next: { revalidate: 3600 } }),
    ]);
    const commonJson = await commonRes.json().catch(() => null);
    const introJson = await introRes.json().catch(() => null);

    let common = commonJson?.response?.body?.items?.item || null;
    if (Array.isArray(common)) common = common[0] || null;
    let intro = introJson?.response?.body?.items?.item || null;
    if (Array.isArray(intro)) intro = intro[0] || null;
    if (!common && !intro) return Response.json({ ok: false, reason: "empty" });

    /* 취급메뉴: "메뉴A / 메뉴B" 류 문자열 -> 배열 */
    const treat = strip(intro?.treatmenu);
    const menus = treat
      ? treat.split(/[\/,·|]+/).map((m) => m.trim()).filter((m) => m && m.length <= 30).slice(0, 8)
      : [];

    return Response.json({
      ok: true,
      contentId,
      hours: strip(intro?.opentimefood || intro?.usetime),
      closed: strip(intro?.restdatefood || intro?.restdate),
      parking: strip(intro?.parkingfood || intro?.parking),
      firstMenu: strip(intro?.firstmenu),
      menus,
      tel: strip(intro?.infocenterfood) || strip(common?.tel),
      overview: strip(common?.overview),
    });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
