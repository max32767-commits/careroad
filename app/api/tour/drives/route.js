import { svcKey } from "@/lib/apiKey";

/* 드라이브 코스 프록시: 관광지별 연관 관광지(티맵 차량 이동 데이터, TarRlteTarService1)
   - 이 서비스는 법정동 코드(areaCd 2자리 + signguCd 5자리)를 사용
     -> 카카오 coord2regioncode로 지역 중심좌표를 법정동 코드로 변환
   - 기준 관광지별 연관 상위 관광지를 묶어 드라이브 코스로 조립
   - 카카오 키 없거나 실패 시 { ok:false } -> 클라이언트는 '준비 중' 유지 */
export const revalidate = 21600;

/* 데이터 반영 지연 고려: 2달 전 기준연월부터 시도 */
function baseYmCandidates() {
  const out = [];
  for (const back of [2, 4, 6]) {
    const d = new Date(Date.now() + 9 * 3600 * 1000);
    d.setUTCMonth(d.getUTCMonth() - back);
    out.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export async function GET(request) {
  const key = svcKey(process.env.TOUR_API_KEY || process.env.DATA_GO_KEY);
  const kakaoKey = process.env.KAKAO_REST_KEY;
  if (!key) return Response.json({ ok: false, reason: "no-key" });
  if (!kakaoKey) return Response.json({ ok: false, reason: "no-kakao" });

  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lon = Number(searchParams.get("lon"));
  if (!lat || !lon) return Response.json({ ok: false, reason: "no-coord" });

  try {
    /* 1) 좌표 -> 법정동 시군구 코드 */
    const geoRes = await fetch(
      `https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${lon}&y=${lat}`,
      { headers: { Authorization: "KakaoAK " + kakaoKey }, next: { revalidate: 86400 } }
    );
    if (!geoRes.ok) return Response.json({ ok: false, reason: "geo-failed" });
    const geoJson = await geoRes.json();
    const bcode = (geoJson?.documents || []).find((d) => d.region_type === "B")?.code;
    if (!bcode) return Response.json({ ok: false, reason: "no-bcode" });
    const areaCd = bcode.slice(0, 2);
    const signguCd = bcode.slice(0, 5);

    /* 2) 연관관광지 조회 (기준연월 폴백) */
    let items = [];
    for (const baseYm of baseYmCandidates()) {
      const url =
        `https://apis.data.go.kr/B551011/TarRlteTarService1/areaBasedList1` +
        `?serviceKey=${key}&numOfRows=60&pageNo=1&MobileOS=ETC&MobileApp=CareRoad&_type=json` +
        `&baseYm=${baseYm}&areaCd=${areaCd}&signguCd=${signguCd}`;
      const res = await fetch(url, { next: { revalidate: 21600 } });
      const json = await res.json().catch(() => null);
      let list = json?.response?.body?.items?.item || [];
      if (!Array.isArray(list)) list = [list];
      list = list.filter((it) => it && it.tAtsNm && it.rlteTatsNm);
      if (list.length) { items = list; break; }
    }
    if (!items.length) return Response.json({ ok: false, reason: "empty" });

    /* 3) 기준 관광지별로 연관지 묶어 코스 조립 (기준지 최대 3, 정차지 각 3) */
    const byBase = {};
    const order = [];
    for (const it of items) {
      if (!byBase[it.tAtsNm]) { byBase[it.tAtsNm] = []; order.push(it.tAtsNm); }
      byBase[it.tAtsNm].push(it);
    }
    const drives = order.slice(0, 3).map((base, i) => {
      const rel = byBase[base]
        .sort((a, b) => (Number(a.rlteRank) || 99) - (Number(b.rlteRank) || 99))
        .slice(0, 3);
      const stops = [base, ...rel.map((r) => r.rlteTatsNm)];
      return {
        id: "dr-" + i,
        name: base + " 연계 드라이브",
        emoji: "🚗",
        time: "정차 " + stops.length + "곳",
        stops,
        note: "실제 차량 이동 데이터(공사x티맵 연관관광지) 기반 - 함께 많이 방문한 코스예요",
        tags: ["free", "light", "barrier"],
        detail: {
          dist: null,
          stops: stops.map((name, j) => ({
            name,
            stay: j === 0 ? "60분" : "30~40분",
            note: j === 0 ? "기준 관광지" : "연관 방문 " + j + "위 · " + (rel[j - 1]?.rlteCtgryLclsNm || "관광지"),
          })),
          caution: "이동 1시간마다 정차·스트레칭을 권해요. 각 지점 운영시간은 방문 전 확인하세요.",
        },
      };
    });

    return Response.json({ ok: true, count: drives.length, drives });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
