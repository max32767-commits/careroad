/* 카카오 로컬 지오코딩 프록시: 시군구명 -> 중심좌표
   - KAKAO_REST_KEY 없으면 조용히 { ok:false } -> 클라이언트는 시도 대표좌표 유지
   - 주소 검색 우선, 실패 시 키워드 검색 폴백. 24시간 캐시 */
export const revalidate = 86400;

export async function GET(request) {
  const kakaoKey = process.env.KAKAO_REST_KEY;
  if (!kakaoKey) return Response.json({ ok: false, reason: "no-key" });

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("query") || "").trim();
  if (!query) return Response.json({ ok: false, reason: "no-query" });

  const headers = { Authorization: "KakaoAK " + kakaoKey };
  try {
    let doc = null;
    const addrRes = await fetch(
      "https://dapi.kakao.com/v2/local/search/address.json?query=" + encodeURIComponent(query),
      { headers, next: { revalidate: 86400 }, signal: AbortSignal.timeout(2500) }
    );
    if (addrRes.ok) doc = (await addrRes.json())?.documents?.[0] || null;

    if (!doc) {
      const kwRes = await fetch(
        "https://dapi.kakao.com/v2/local/search/keyword.json?query=" + encodeURIComponent(query),
        { headers, next: { revalidate: 86400 }, signal: AbortSignal.timeout(2500) }
      );
      if (kwRes.ok) doc = (await kwRes.json())?.documents?.[0] || null;
    }

    if (!doc || !doc.x || !doc.y) return Response.json({ ok: false, reason: "empty" });
    return Response.json({ ok: true, lat: Number(doc.y), lon: Number(doc.x) });
  } catch (e) {
    return Response.json({ ok: false, reason: "fetch-failed" });
  }
}
