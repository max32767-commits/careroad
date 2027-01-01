import { svcKey } from "@/lib/apiKey";
import { ldongQuery } from "@/lib/regions";

/* 산책 코스 프록시: 두루누비(걷기길) + 자연 명소 + 무장애 여행정보
   - 두루누비 courseList는 전국 대표 트레일 152개뿐 (내륙 시군구 커버리지 낮음)
     -> 시군구 코스가 없으면 TourAPI 자연 관광지(NA)를 '가벼운 산책 명소'로 보충
   - 무장애 지점은 KorWithService2 (시군구 -> 시도 폴백, 지역명 표기) */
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
    /* Next 데이터 캐시 6시간 - 서버 인스턴스가 바뀌어도 원본 API 재호출 없이 즉시 응답 */
    const res = await fetch(url, { next: { revalidate: 21600 } });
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
  let sidoFallback = false; /* 두루누비: 시군구 코스 없음 -> 같은 시도 코스 (지역명 표기) */

  /* 공통: TourAPI areaBasedList2 (자연 명소 NA / 무장애) 조회 헬퍼 */
  const fetchArea = async (service, withSigungu, n, extraQs) => {
    const areaQs = ldongQuery(areaCode, withSigungu ? sigunguCode : "");
    if (!areaQs) return []; /* 지역을 모르면 전국 결과가 섞이지 않게 비움 */
    const url =
      `https://apis.data.go.kr/B551011/${service}/areaBasedList2` +
      `?serviceKey=${key}&numOfRows=${n}&pageNo=1&MobileOS=ETC&MobileApp=CareRoad&_type=json` +
      `&arrange=O&contentTypeId=12` + areaQs + (extraQs || "");
    const res = await fetch(url, { next: { revalidate: 21600 } });
    const json = await res.json().catch(() => null);
    let items = json?.response?.body?.items?.item || [];
    if (!Array.isArray(items)) items = [items];
    return items.filter((x) => x && x.title);
  };

  /* 1) 두루누비 걷기길 - 시군구명 매칭 (없으면 시도 매칭) */
  try {
    const all = await loadDurunubi(key);
    const walking = all.filter((it) => !it.brdDiv || it.brdDiv === "DNWW");
    let hit = sigungu ? walking.filter((it) => String(it.sigun || "").includes(sigungu)) : [];
    if (!hit.length && sido) { hit = walking.filter((it) => String(it.sigun || "").includes(sido)); sidoFallback = true; }
    hit.sort((a, b) => (Number(a.crsLevel) || 9) - (Number(b.crsLevel) || 9) || (parseFloat(a.crsDstnc) || 99) - (parseFloat(b.crsDstnc) || 99));
    for (const it of hit.slice(0, sidoFallback ? 4 : 6)) {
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

  /* 2) 시군구 자체 두루누비 코스가 없으면 - 지역 자연 명소(NA)를 산책지로 우선 보충 */
  if ((!walks.length || sidoFallback) && sigunguCode) {
    try {
      const items = await fetchArea("KorService2", true, 4, "&lclsSystm1=NA");
      const natureWalks = items.map((it) => ({
        id: "nt-" + it.contentid,
        name: it.title,
        emoji: "🌳",
        len: null, time: null, slope: null,
        barrierFree: false,
        note: "이 지역 자연 명소 - 가볍게 걷기 좋은 곳이에요",
        src: "tour",
        detail: {
          lat: Number(it.mapy) || null,
          lng: Number(it.mapx) || null,
          start: [it.addr1, it.addr2].filter(Boolean).join(" ") || null,
          points: [],
          tip: "방문 전 개방시간·경사 여부를 확인하세요",
        },
      }));
      walks.unshift(...natureWalks); /* 로컬 명소를 먼저 보여줌 */
    } catch (_) {}
  }

  /* 3) 무장애 여행정보 - 접근성 확인 지점 (시군구 -> 시도 폴백, 지역명 표기) */
  try {
    let bfItems = await fetchArea("KorWithService2", true, 4);
    let bfFallback = false;
    if (!bfItems.length && sigunguCode) { bfItems = await fetchArea("KorWithService2", false, 4); bfFallback = true; }
    for (const it of bfItems) {
      const regionLabel = bfFallback && it.addr1 ? "[" + it.addr1.split(" ").slice(0, 2).join(" ") + "] " : "";
      walks.push({
        id: "bf-" + it.contentid,
        name: it.title,
        emoji: "🌿",
        len: null, time: null, slope: null,
        barrierFree: true,
        note: regionLabel + "무장애 여행정보 등록 지점 - 접근성 시설 정보 확인됨",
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

  /* 4) 최종 폴백: 그래도 없으면 시도 단위 자연 명소 */
  if (!walks.length) {
    try {
      const items = await fetchArea("KorService2", false, 6, "&lclsSystm1=NA");
      for (const it of items) {
        walks.push({
          id: "nt-" + it.contentid,
          name: it.title,
          emoji: "🌳",
          len: null, time: null, slope: null,
          barrierFree: false,
          note: (it.addr1 ? "[" + it.addr1.split(" ").slice(0, 2).join(" ") + "] " : "") + "자연 명소 - 가볍게 걷기 좋은 곳이에요",
          src: "tour",
          detail: {
            lat: Number(it.mapy) || null,
            lng: Number(it.mapx) || null,
            start: [it.addr1, it.addr2].filter(Boolean).join(" ") || null,
            points: [],
            tip: "방문 전 개방시간·경사 여부를 확인하세요",
          },
        });
      }
    } catch (_) {}
  }

  if (!walks.length) return Response.json({ ok: false, reason: "empty" });
  return Response.json({ ok: true, count: walks.length, walks });
}
