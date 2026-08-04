import { svcKey } from "@/lib/apiKey";

/* 산책 코스 프록시: 두루누비(걷기길) + 무장애 여행정보(접근성 지점)
   - 두루누비 courseList는 지역 파라미터가 없어 전체 목록을 받아 시군구명으로 필터
     (전체 목록은 모듈 캐시 6시간 보관 - 매 요청 재다운로드 방지)
   - 무장애 지점은 KorWithService2 areaBasedList2(관광지 12) 사용 */
export const dynamic = "force-dynamic";

const strip = (s) => (s ? String(s).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() : "");

/* "강릉시"/"세종특별자치시" -> "강릉"/"세종" (두루누비 sigun 필드 매칭용) */
const shortName = (s) => String(s || "").replace(/(특별자치시|특별자치도|광역시|특별시|시|군|구|도)$/, "");

const fmtHour = (min) => {
  const n = Number(min) || 0;
  if (!n) return null;
  return n >= 60 ? Math.floor(n / 60) + "시간" + (n % 60 ? " " + (n % 60) + "분" : "") : n + "분";
};

/* 두루누비 전체 코스 목록 - 모듈 캐시 (서버 인스턴스당 6시간) */
let durunubiCache = { ts: 0, items: [] };

async function loadDurunubi(key) {
  if (durunubiCache.items.length && Date.now() - durunubiCache.ts < 6 * 3600 * 1000) return durunubiCache.items;
  const all = [];
  for (let page = 1; page <= 4; page++) {
    const url =
      `https://apis.data.go.kr/B551011/Durunubi/courseList` +
      `?serviceKey=${key}&numOfRows=1000&pageNo=${page}&MobileOS=ETC&MobileApp=CareRoad&_type=json`;
    const res = await fetch(url, { cache: "no-store" });
    const json = await res.json().catch(() => null);
    let items = json?.response?.body?.items?.item || [];
    if (!Array.isArray(items)) items = [items];
    all.push(...items.filter(Boolean));
    if (items.length < 1000) break;
  }
  if (all.length) durunubiCache = { ts: Date.now(), items: all };
  return all;
}

export async function GET(request) {
  const key = svcKey(process.env.TOUR_API_KEY || process.env.DATA_GO_KEY);
  if (!key) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const areaCode = searchParams.get("areaCode");
  const sigunguCode = searchParams.get("sigunguCode") || "";
  const sigungu = shortName(searchParams.get("sigungu"));
  const sido = shortName(searchParams.get("sido"));

  const walks = [];

  /* 1) 두루누비 걷기길 - 시군구명 매칭 (없으면 시도 매칭) */
  try {
    const all = await loadDurunubi(key);
    const walking = all.filter((it) => !it.brdDiv || it.brdDiv === "DNWW");
    let hit = sigungu ? walking.filter((it) => String(it.sigun || "").includes(sigungu)) : [];
    let sidoFallback = false; /* 시군구 내 코스 없음 -> 같은 시도 코스 (지역명 표기) */
    if (!hit.length && sido) { hit = walking.filter((it) => String(it.sigun || "").includes(sido)); sidoFallback = true; }
    /* 난이도 낮은(쉬운) 코스 우선, 최대 6개 */
    hit.sort((a, b) => (Number(a.crsLevel) || 9) - (Number(b.crsLevel) || 9) || (parseFloat(a.crsDstnc) || 99) - (parseFloat(b.crsDstnc) || 99));
    for (const it of hit.slice(0, 6)) {
      const level = Number(it.crsLevel) || 0;
      walks.push({
        id: "du-" + (it.crsIdx || it.crsKorNm),
        name: it.crsKorNm,
        emoji: "🚶",
        len: it.crsDstnc ? parseFloat(it.crsDstnc) + "km" : null,
        time: fmtHour(it.crsTotlRqrmHour),
        slope: level === 1 ? "쉬움" : level === 2 ? "보통" : level >= 3 ? "가파름" : null,
        barrierFree: false,
        note: (sidoFallback && it.sigun ? "[" + it.sigun + "] " : "") +
          ((strip(it.crsSummary) || strip(it.crsContents)).slice(0, 60) || "두루누비 등록 걷기여행길"),
        src: "durunubi",
        detail: {
          start: strip(it.travelerinfo).slice(0, 80) || null,
          points: [],
          tip: strip(it.crsTourInfo).slice(0, 90) || "두루누비 걷기여행길 - 출발 전 코스 상태 확인을 권해요",
          gpx: it.gpxpath || null,
        },
      });
    }
  } catch (_) {}

  /* 2) 무장애 여행정보 - 접근성 확인 지점 (휠체어·지팡이 프로필 대응) */
  try {
    const url =
      `https://apis.data.go.kr/B551011/KorWithService2/areaBasedList2` +
      `?serviceKey=${key}&numOfRows=4&pageNo=1&MobileOS=ETC&MobileApp=CareRoad&_type=json` +
      `&arrange=O&contentTypeId=12&areaCode=${areaCode}` +
      (sigunguCode ? `&sigunguCode=${sigunguCode}` : "");
    const res = await fetch(url, { next: { revalidate: 21600 } });
    const json = await res.json().catch(() => null);
    let items = json?.response?.body?.items?.item || [];
    if (!Array.isArray(items)) items = [items];
    for (const it of items.filter((x) => x && x.title)) {
      walks.push({
        id: "bf-" + it.contentid,
        name: it.title,
        emoji: "🌿",
        len: null, time: null, slope: null,
        barrierFree: true,
        note: "무장애 여행정보 등록 지점 - 접근성 시설 정보 확인됨",
        src: "barrier",
        detail: {
          lat: Number(it.mapy) || null,
          lng: Number(it.mapx) || null,
          start: [it.addr1, it.addr2].filter(Boolean).join(" ") || null,
          points: [],
          tip: "무장애 여행정보(한국관광공사) 등록 지점이에요",
        },
      });
    }
  } catch (_) {}

  if (!walks.length) return Response.json({ ok: false, reason: "empty" });
  return Response.json({ ok: true, count: walks.length, walks });
}
