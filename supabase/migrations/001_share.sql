-- ============================================================
-- 케어로드 P3: 이용자 공유(제보) 테이블
-- 실행 방법: supabase.com > 프로젝트 > SQL Editor 에 붙여넣고 Run
-- ============================================================

-- 이용자 제보: 메뉴 안심정보(kind='menu') / 배려 포인트(kind='feature')
create table if not exists reports (
  id bigint generated always as identity primary key,
  content_id text not null,          -- TourAPI contentId (데모 식당은 'demo-<id>')
  place_name text not null,
  region text,
  kind text not null check (kind in ('menu', 'feature')),
  menu_name text,                    -- kind='menu' 전용
  allergens text[] default '{}',     -- 식약처 19종 한글명
  sodium text check (sodium in ('낮음', '보통', '높음')),
  sugar text check (sugar in ('낮음', '보통', '높음')),
  value text,                        -- kind='feature' 전용 (배려 포인트 텍스트)
  is_sample boolean not null default false, -- 데모 식당용 예시 데이터 (화면에 '예시 데이터' 표기)
  created_at timestamptz default now()
);

create index if not exists idx_reports_content on reports (content_id);

-- RLS: 서버(service_role)만 접근하지만, 향후 anon 클라이언트 대비 정책 정의
alter table reports enable row level security;

drop policy if exists "reports_insert" on reports;
create policy "reports_insert" on reports for insert with check (true);

drop policy if exists "reports_select" on reports;
create policy "reports_select" on reports for select using (true);
