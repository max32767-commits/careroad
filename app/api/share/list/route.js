import { sbConfig, sbFetch } from "@/lib/supabase";

/* 식당별 공유 안심정보 집계
   - 메뉴: 이름별 그룹 (알러지 합집합, 나트륨/당 다수결, 2건 이상 = 교차 확인)
   - 배려 포인트: 문구별 건수
   - 제보 반영이 바로 보여야 하므로 캐시 없음 */
export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!sbConfig()) return Response.json({ ok: false, reason: "no-supabase" });
  const { searchParams } = new URL(request.url);
  const contentId = String(searchParams.get("contentId") || "").trim().slice(0, 40);
  if (!contentId) return Response.json({ ok: false, reason: "no-id" });

  try {
    const rows = await sbFetch(
      `/reports?content_id=eq.${encodeURIComponent(contentId)}&order=created_at.desc&limit=200`
    );

    const menuMap = {};
    const featMap = {};
    for (const r of rows) {
      if (r.kind === "menu" && r.menu_name) {
        const m = (menuMap[r.menu_name] = menuMap[r.menu_name] || {
          name: r.menu_name, allergens: new Set(), sodium: {}, sugar: {}, count: 0,
        });
        (r.allergens || []).forEach((a) => m.allergens.add(a));
        m.sodium[r.sodium || "보통"] = (m.sodium[r.sodium || "보통"] || 0) + 1;
        m.sugar[r.sugar || "보통"] = (m.sugar[r.sugar || "보통"] || 0) + 1;
        m.count += 1;
      } else if (r.kind === "feature" && r.value) {
        featMap[r.value] = (featMap[r.value] || 0) + 1;
      }
    }
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || "보통";
    const menus = Object.values(menuMap).map((m) => ({
      name: m.name,
      allergens: [...m.allergens],
      sodium: top(m.sodium),
      sugar: top(m.sugar),
      count: m.count,
      verified: m.count >= 2, /* 동일 메뉴 2건 이상 = 교차 확인 */
    }));
    const features = Object.entries(featMap)
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count);

    /* 데모 식당에 넣어둔 예시 데이터(is_sample) 포함 여부 - 화면에서 '예시 데이터'로 구분 표기 */
    const sample = rows.some((r) => r.is_sample);

    return Response.json({ ok: true, total: rows.length, menus, features, sample });
  } catch (e) {
    return Response.json({ ok: false, reason: e.message === "no-supabase" ? "no-supabase" : "fetch-failed" });
  }
}
