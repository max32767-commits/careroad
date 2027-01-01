import { svcKey } from "@/lib/apiKey";
import { ldongQuery } from "@/lib/regions";

/* TourAPI(KorService2) areaBasedList2 프록시
   - contentTypeId=39(음식점) / 14(문화시설·실내코스) 등
   - 30분 캐시, 실패 시 { ok:false } -> 클라이언트는 데모/빈 상태 유지 */
export const revalidate = 1800;

/* 음식점 분류 -> 앱 카테고리 매핑
   - 새 분류체계(lclsSystm3) 우선, 비어 있으면 예전 cat3 사용 */
function foodCat(it) {
  const c = it.lclsSystm3 || "";
  if (c.startsWith("FD01")) return "한식";
  if (c === "FD020100") return "중식";
  if (c === "FD020200") return "일식";
  if (c === "FD020300") return "양식";
  if (c.startsWith("FD05")) return "카페";
  return CAT3_MAP[it.cat3] || "기타";
}

const CAT3_MAP = {
  A05020100: "한식",
  A05020200: "양식",
  A05020300: "일식",
  A05020400: "중식",
  A05020700: "기타",
  A05020900: "카페",
};

/* 카카오 로컬 보강: 전화·최신 상호·상세 링크 (키 없으면 조용히 건너뜀)
   - 좌표 반경 500m 내 동일 상호 키워드 검색으로 매칭
   - 상호는 TourAPI명과 포함 관계일 때만 카카오 최신 상호로 교체 (오매칭 방지) */
async function kakaoEnrich(list, kakaoKey) {
  await Promise.all(
    list.slice(0, 10).map(async (it) => {
      try {
        const url =
          "https://dapi.kakao.com/v2/local/search/keyword.json?query=" + encodeURIComponent(it.name) +
          (it.lng && it.lat ? `&x=${it.lng}&y=${it.lat}&radius=500&sort=distance` : "");
        const res = await fetch(url, {
          headers: { Authorization: "KakaoAK " + kakaoKey },
          next: { revalidate: 1800 },
        });
        if (!res.ok) return;
        const docs = (await res.json())?.documents || [];
        /* 음식점(FD6)·카페(CE7)만 매칭 - 주차장 등 부속 장소 오매칭 방지 */
        const doc = docs.find((d) => d.category_group_code === "FD6" || d.category_group_code === "CE7");
        if (!doc) return;
        it.tel = it.tel || doc.phone || null;
        it.kakaoUrl = doc.place_url || null;
        const kn = (doc.place_name || "").trim();
        if (kn && (kn.includes(it.name) || it.name.includes(kn))) it.name = kn;
        it.kakao = true;
      } catch (_) {}
    })
  );
}

export async function GET(request) {
  const key = process.env.TOUR_API_KEY || process.env.DATA_GO_KEY;
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const areaCode = searchParams.get("areaCode");
  const sigunguCode = searchParams.get("sigunguCode");
  const contentTypeId = searchParams.get("contentTypeId") || "39";
  const numOfRows = Math.min(Number(searchParams.get("numOfRows")) || 20, 50);
  const areaQs = ldongQuery(areaCode, sigunguCode);
  if (!areaQs) return Response.json({ ok: false, reason: "no-area" });

  try {
    const url =
      `https://apis.data.go.kr/B551011/KorService2/areaBasedList2` +
      `?serviceKey=${svcKey(key)}&numOfRows=${numOfRows}&pageNo=1` +
      `&MobileOS=ETC&MobileApp=CareRoad&_type=json` +
      `&arrange=O&contentTypeId=${contentTypeId}` + areaQs;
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
        cat: foodCat(it),
        image: it.firstimage || null,
      }));

    /* 음식점 목록만 카카오 보강 (키 없으면 조용히 폴백) */
    const kakaoKey = process.env.KAKAO_REST_KEY;
    if (kakaoKey && contentTypeId === "39" && list.length) {
      await kakaoEnrich(list, kakaoKey);
    }

    return Response.json({ ok: true, contentTypeId, count: list.length, list });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
