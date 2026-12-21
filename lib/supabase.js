/* Supabase PostgREST 헬퍼 (서버 라우트 전용)
   - @supabase/supabase-js 의존성 없이 REST 직접 호출 (번들 최소화)
   - 접속 정보는 아래 상수로 고정 (Vercel 환경변수 미사용)
     DB를 옮기면 SB_URL / SB_ANON_KEY 두 값만 교체
   - anon 키는 공개용 키: reports 테이블 RLS 정책(조회·등록)만 허용됨 */
const SB_URL = "https://ldolqcrjamwnebzovvcm.supabase.co";
const SB_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imxkb2xxY3JqYW13bmViem92dmNtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4NDcxMTUsImV4cCI6MjExMzQyMzExNX0.MBAmAhB_ArNOcUHUNx03vEyB_TONjMlT-uRUB9Z0Rs0";

export function sbConfig() {
  if (!SB_URL || !SB_ANON_KEY) return null;
  return { url: SB_URL, key: SB_ANON_KEY };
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
