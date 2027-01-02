import { svcKey } from "@/lib/apiKey";
import { tourItems, tourJson } from "@/lib/tourApi";

/* TourAPI(KorService2) 상세 프록시: detailCommon2 + detailIntro2
   - 음식점(39): 영업시간·쉬는날·주차·대표/취급메뉴
   - 1시간 캐시 (상세정보는 자주 안 바뀜, 빈 결과는 캐시하지 않음) */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
      tourItems(`https://apis.data.go.kr/B551011/KorService2/detailCommon2${base}`, 3600),
      tourItems(`https://apis.data.go.kr/B551011/KorService2/detailIntro2${base}&contentTypeId=${contentTypeId}`, 3600),
    ]);
    const failed = commonRes.failed || introRes.failed;
    const common = commonRes.items[0] || null;
    const intro = introRes.items[0] || null;
    if (!common && !intro) return tourJson({ ok: false, reason: failed ? "fetch-failed" : "empty" }, failed);

    /* 취급메뉴: "메뉴A / 메뉴B" 류 문자열 -> 배열 */
    const treat = strip(intro?.treatmenu);
    const menus = treat
      ? treat.split(/[\/,·|]+/).map((m) => m.trim()).filter((m) => m && m.length <= 30).slice(0, 8)
      : [];

    return tourJson({
      ok: true,
      contentId,
      hours: strip(intro?.opentimefood || intro?.usetime),
      closed: strip(intro?.restdatefood || intro?.restdate),
      parking: strip(intro?.parkingfood || intro?.parking),
      firstMenu: strip(intro?.firstmenu),
      menus,
      tel: strip(intro?.infocenterfood) || strip(common?.tel),
      overview: strip(common?.overview),
    }, failed);
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
