/* Supabase PostgREST 헬퍼 (서버 라우트 전용)
   - @supabase/supabase-js 의존성 없이 REST 직접 호출 (번들 최소화)
   - 키 미설정이면 null -> 라우트는 { ok:false, reason:"no-supabase" } 응답
     -> 클라이언트는 공유 기능 UI를 조용히 숨김 */
export function sbConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ""), key };
}

export async function sbFetch(path, { method = "GET", body } = {}) {
  const cfg = sbConfig();
  if (!cfg) throw new Error("no-supabase");
  const res = await fetch(`${cfg.url}/rest/v1${path}`, {
    method,
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      "Content-Type": "application/json",
      ...(method === "POST" ? { Prefer: "return=minimal" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) throw new Error("supabase-" + res.status);
  if (res.status === 204 || method === "POST") return [];
  return res.json();
}
