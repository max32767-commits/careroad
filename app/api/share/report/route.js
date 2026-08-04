import { sbConfig, sbFetch } from "@/lib/supabase";

/* 이용자 안심정보 제보 등록 (익명)
   - 검증: 알러지는 식약처 19종만, 나트륨/당은 3단계만, 길이 제한
   - 크라우드 정보는 즉시 점수에 반영하지 않고 '교차 확인' 후 표시 (4단계 검증 체계) */

const ALLERGENS_19 = [
  "메밀", "밀", "땅콩", "호두", "잣", "대두",
  "돼지고기", "닭고기", "쇠고기",
  "고등어", "게", "새우", "오징어", "조개류",
  "계란", "우유", "복숭아", "토마토", "아황산류",
];
const LEVELS = ["낮음", "보통", "높음"];

export async function POST(request) {
  if (!sbConfig()) return Response.json({ ok: false, reason: "no-supabase" });
  try {
    const b = await request.json();
    const kind = b.kind === "feature" ? "feature" : "menu";
    const contentId = String(b.contentId || "").trim().slice(0, 40);
    const placeName = String(b.placeName || "").trim().slice(0, 60);
    if (!contentId || !placeName) return Response.json({ ok: false, reason: "bad-request" });

    const row = {
      content_id: contentId,
      place_name: placeName,
      region: String(b.region || "").slice(0, 30),
      kind,
    };
    if (kind === "menu") {
      row.menu_name = String(b.menuName || "").trim().slice(0, 40);
      if (!row.menu_name) return Response.json({ ok: false, reason: "no-menu-name" });
      row.allergens = Array.isArray(b.allergens)
        ? b.allergens.filter((a) => ALLERGENS_19.includes(a)).slice(0, 19)
        : [];
      row.sodium = LEVELS.includes(b.sodium) ? b.sodium : "보통";
      row.sugar = LEVELS.includes(b.sugar) ? b.sugar : "보통";
    } else {
      row.value = String(b.value || "").trim().slice(0, 80);
      if (!row.value) return Response.json({ ok: false, reason: "no-value" });
    }

    await sbFetch("/reports", { method: "POST", body: row });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ ok: false, reason: "insert-failed" });
  }
}
