import { svcKey } from "@/lib/apiKey";
import { areaItems, tourItems, tourJson } from "@/lib/tourApi";
import { ldongQuery } from "@/lib/regions";

/* 산책 코스 프록시: 두루누비(걷기길) + 자연 명소 + 무장애 여행정보
   - 두루누비 courseList는 전국 대표 트레일 152개뿐 (내륙 시군구 커버리지 낮음)
     -> 시군구 코스가 없으면 TourAPI 자연 관광지(NA)를 '가벼운 산책 명소'로 보충
   - 무장애 지점은 KorWithService2 (시군구 -> 시도 폴백, 지역명 표기)
   - 6시간 캐시 (빈 결과는 캐시하지 않음) */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const strip = (s) => (s ? String(s).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() : "");

/* 두루누비 sigun은 "강원 강릉시"처럼 시도 약칭 + 시군구명
   - 시도까지 맞춰 봄: "동구"·"서구"·"고성군"처럼 여러 시도에 있는 이름이 섞이지 않게
   - "수원시 팔달구"는 시 이름으로 봄. 서울로 등록된 DMZ 길은 실제로는 강원 코스라 제외 */
const inSidoOf = (it, sido) => {
  const at = String(it.sigun || "").trim().split(/\s+/)[0];
  return at.includes(sido) && !(sido === "서울" && /DMZ/.test(it.crsKorNm || ""));
};
const inSigunguOf = (it, sigungu) => String(it.sigun || "").trim().split(/\s+/)[1] === sigungu.split(" ")[0];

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
    const { items } = await tourItems(url, 21600);
    all.push(...items);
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
  const sigungu = (searchParams.get("sigungu") || "").trim();
  const sido = (searchParams.get("sido") || "").trim();

  const walks = [];
  let failed = false; /* 하위 조회가 하나라도 실패하면 최종 응답을 1분만 보관 */
  let sidoFallback = false; /* 두루누비: 시군구 코스 없음 -> 같은 시도 코스 (지역명 표기) */

  /* 공통: TourAPI areaBasedList2 (자연 명소 NA / 무장애) 조회 헬퍼 */
  const fetchArea = async (service, withSigungu, n, extraQs) => {
    if (!ldongQuery(areaCode)) return []; /* 지역을 모르면 전국 결과가 섞이지 않게 비움 */
    const res = await areaItems({
      service, key, areaCode, sigunguCode: withSigungu ? sigunguCode : "", rows: n, extra: "&contentTypeId=12" + (extraQs || ""), ttl: 21600,
    });
    failed = failed || res.failed;
    /* 실패는 '자료 없음'이 아니므로 throw -> 이 단계의 시도 폴백까지 건너뜀 */
    if (res.failed && !res.items.length) throw new Error("upstream");
    return res.items.filter((x) => x.title);
  };

  /* 1) 두루누비 걷기길 - 시군구명 매칭 (없으면 시도 매칭) */
  try {
    const all = await loadDurunubi(key);
    if (!all.length) failed = true; /* 전국 목록이 빌 수는 없음 */
    const walking = sido ? all.filter((it) => (!it.brdDiv || it.brdDiv === "DNWW") && inSidoOf(it, sido)) : [];
    let hit = sigungu ? walking.filter((it) => inSigunguOf(it, sigungu)) : [];
    if (!hit.length) { hit = walking; sidoFallback = true; }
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
        note: "이 지역 자연 명소 - 거리·경사 정보는 아직 없어요",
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
  if (!walks.length && !failed) {
    try {
      const items = await fetchArea("KorService2", false, 6, "&lclsSystm1=NA");
      for (const it of items) {
        walks.push({
          id: "nt-" + it.contentid,
          name: it.title,
          emoji: "🌳",
          len: null, time: null, slope: null,
          barrierFree: false,
          note: (it.addr1 ? "[" + it.addr1.split(" ").slice(0, 2).join(" ") + "] " : "") + "자연 명소 - 거리·경사 정보는 아직 없어요",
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

  if (!walks.length) return tourJson({ ok: false, reason: failed ? "fetch-failed" : "empty" }, failed);
  return tourJson({ ok: true, count: walks.length, walks }, failed);
}
