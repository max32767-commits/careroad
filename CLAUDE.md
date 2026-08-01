# CLAUDE.md — 케어로드 (CareRoad) 개발 스펙

만성질환자 안심여행 플랫폼. 2026 관광데이터 활용 공모전 ②-2 웹·앱 구현 부문 출품작.
지정과제 5: 맞춤형 식당 정보 부족으로 인한 만성질환자의 외식 불안감 발생 및 여행 만족도 저하.

## 0. 절대 원칙

1. **유료 API·LLM 호출 금지.** 모든 데이터는 무료 공공 API + 카카오/네이버 무료 쿼터. 추천은 규칙 기반.
2. **한국관광공사 OpenAPI(TourAPI) 필수 활용** — 심사 요건. 장식이 아니라 상세정보·실내코스·일정의 핵심 소스로 사용.
3. 건강정보(질환·알러지)는 외부로 전송하지 않는다. Supabase 내 저장, 서버사이드 판정.
4. 확정적 안전 보장 문구 금지. "판단 근거 제공" 톤 유지. 미검증 정보는 검증 상태를 투명 표시.
5. UI 정답지는 `careroad-prototype.jsx` (레포 루트 /reference 에 둠). 화면 구성·문구·로직을 그대로 따른다.

## 1. 기술 스택

- Next.js 14+ (App Router) + TypeScript + TailwindCSS + Zustand
- Supabase (PostgreSQL, Auth 익명/이메일, Edge Functions 배치)
- Vercel 배포 (무료 티어)
- 상태: 서버 데이터는 React Query, 클라이언트 프로필은 Zustand + Supabase 동기화
- 코드 품질: ESLint + Prettier, 전체 TS strict, 주니어가 유지보수 가능한 주석

## 2. 디자인 시스템 — "Quiet Confidence"

```ts
export const tokens = {
  primary: "#0E8A6D",      // 안심 그린 = 브랜드 = 세이프 (단일 의미 체계)
  grad: "linear-gradient(150deg,#128F6E 0%,#0A5C46 100%)",
  gradSoft: "rgba(14,138,109,0.09)",
  bg: "#F6F7F5", card: "#FFFFFF",
  ink: "#171B21", muted: "#79828D", line: "#EBEEEA",
  danger: "#E5484D", dangerSoft: "#FCEEEE",
  safe: "#0E8A6D", safeSoft: "#EAF5F0",
  warn: "#D97E00",
  rainBlue: "#2E6FD8",     // 비 예보 전용
};
```

- 폰트 Pretendard, 전역 letter-spacing -0.01em, 카드 radius 20, 최대폭 420 중앙정렬
- 신호등 의미론: 그린=안심 / 앰버=주의 / 코랄=위험. 이 외 컬러 사용 금지
- 이모지는 콘텐츠(코스·카테고리)에만, UI 크롬(섹션 제목·버튼)에는 금지
- 헤더·하단 탭바: 리퀴드 글래스 (rgba(255,255,255,0.72) + blur(20px))
- 시그니처: 안심점수 원형 게이지 링 (80+ 그린 / 65+ 잉크 / 미만 코랄)

## 3. 화면 구조 (5탭)

1. **홈** — 인사말(25px 시그니처), 프로필 칩, 오늘 날씨 칩, 히어로(오늘의 안심 맛집, 딥그린 그라디언트), 맞춤 추천 배너, 식후 산책/드라이브 카드, 안심 인프라(약국·응급실·인공신장실·화장실)
2. **추천** — 날짜 선택(14일, 3단계 예보) → 예보 판단 배너 → 페이스 칩 → 하루 일정 타임라인 → 여행 뽑기(가챠 애니메이션 + 조합명)
3. **맛집** — 안심 랭킹 (카테고리 6종 + 알러지 안심 필터), 카드 펼침: 기본정보(주소·영업시간·휴무·가격·전화/카카오맵/네이버 버튼) → 메뉴별 안심 정보 → 배려 포인트 → 소스·검증 배지 → 4단계 검증 블록 → 식후 산책 연결
4. **산책** — 코스 카드 펼침: 시작점, 구간 포인트(km별 화장실·벤치), 케어 팁, 길찾기
5. **드라이브** — 코스 카드 펼침: 총거리, 정차지별 체류시간·현장정보, 주의사항(앰버), 티맵 연결

공통: 헤더 SOS 버튼(응급 프로필 카드 바텀시트, 보호자 등록 표시), 지역 선택 바텀시트, 온보딩(대상[본인/가족]·닉네임·질환7·알러지19·보행3·스타일3)

## 4. DB 스키마 (Supabase)

```sql
-- 사용자 건강 프로필 (민감정보 - RLS 필수, row owner만 접근)
create table profiles (
  id uuid primary key references auth.users,
  nickname text,
  diseases text[] default '{}',      -- diabetes|hypertension|lipid|kidney|heart|resp|gout
  allergens text[] default '{}',     -- 식약처 19종 한글명
  subject text default 'self',       -- self|parent|spouse|child (보호자 모드)
  mobility text default 'light',     -- free|light|barrier
  pace text default 'normal',        -- loose|normal|busy
  updated_at timestamptz default now()
);

-- 식당 (TourAPI + 카카오/네이버 병합 캐시)
create table restaurants (
  id bigint generated always as identity primary key,
  tour_content_id text unique,       -- TourAPI contentId (없으면 null)
  kakao_place_id text, naver_place_id text,
  name text not null, cat text, area_code int, sigungu_code int,
  addr text, tel text, lat float8, lng float8,
  hours text, closed text, price text, rating numeric,
  sources text[] default '{}',       -- tour|kakao|naver
  features text[] default '{}',
  verified text default 'crowd',     -- official|owner|crowd
  updated_at timestamptz default now()
);

create table menus (
  id bigint generated always as identity primary key,
  restaurant_id bigint references restaurants on delete cascade,
  name text not null,
  allergens text[] default '{}',     -- 19종 매칭
  sodium text default '보통',        -- 낮음|보통|높음
  sugar text default '보통',
  source text default 'owner'        -- franchise|owner|crowd
);

-- 공공 인증 매칭 결과 (배치 생성)
create table certifications (
  restaurant_id bigint references restaurants on delete cascade,
  cert text,                         -- model|ansim|hundred|safeplace|guide
  matched_by text,                   -- 'name+addr' 정규화 매칭 근거
  primary key (restaurant_id, cert)
);

create table walks (
  id bigint generated always as identity primary key,
  name text, area_code int, len_km numeric, minutes int, slope text,
  barrier_free bool default false, note text, src text,
  start_point text, points jsonb, tip text, gpx_url text
);

create table drives (
  id bigint generated always as identity primary key,
  name text, area_code int, minutes int, dist_km numeric,
  stops jsonb,                       -- [{name, stay, note, lat, lng}]
  caution text, mobility_tags text[]
);

create table restaurant_walk_links (
  restaurant_id bigint references restaurants,
  walk_id bigint references walks,
  primary key (restaurant_id, walk_id)
);

-- 이용자 제보 (검증 4단계)
create table reports (
  id bigint generated always as identity primary key,
  restaurant_id bigint, menu_name text, field text, value text,
  user_id uuid, created_at timestamptz default now()
);
```

## 5. 외부 API 명세 (전부 무료)

서버사이드 프록시(`/app/api/*` route handlers)로만 호출. 키는 env로.

| env | API | 엔드포인트 | 용도 |
|---|---|---|---|
| TOUR_API_KEY | TourAPI 4.0 (KorService2) | apis.data.go.kr/B551011/KorService2/{areaBasedList2, searchKeyword2, detailCommon2, detailIntro2, detailImage2, locationBasedList2} | 식당(contentTypeId=39)·관광지(12)·문화시설(14, 실내코스), 상세(영업시간·쉬는날·주차) |
| TOUR_API_KEY | 무장애 여행정보 | B551011/KorWithService2 | 접근성 필드(휠체어·엘리베이터·장애인화장실) |
| TOUR_API_KEY | 두루누비 | B551011/Durunubi | 걷기길 코스·GPX |
| DATA_GO_KEY | 관광지별 연관 관광지 (티맵) | data.go.kr 해당 서비스 | 드라이브 연관지 (유형별 순위) |
| KMA_KEY | 기상청 단기예보 getVilageFcst | apis.data.go.kr/1360000/VilageFcstInfoService_2.0 | D+0~3: PTY(강수) TMP(기온) SKY, 위경도→격자 nx,ny 변환 유틸 필요 |
| KMA_KEY | 기상청 중기예보 getMidLandFcst + getMidTa | 1360000/MidFcstInfoService | D+4~10: 오전/오후 강수확률·하늘, 최고/최저기온 |
| AIR_KEY | 에어코리아 getCtprvnRltmMesureDnsty | B552584/ArpltnInforInqireSvc | PM10/PM2.5 등급 |
| HIRA_KEY | 심평원 병원·약국 | B551182 | 약국(야간), 병원, 인공신장실(진료과목 필터) |
| EGEN_KEY | E-Gen 응급의료기관 | B552657 | 응급실 실시간 |
| (파일) | 표준데이터: 모범음식점·안심식당·공중화장실 / 중기부 백년가게 / 문화빅데이터 KFOOD | data.go.kr 파일·API | 인증 매칭 배치, 화장실 좌표 |
| KAKAO_REST_KEY | 카카오 로컬 | dapi.kakao.com/v2/local/search/{keyword,category}.json (FD6, radius) | 커버리지 보강, 좌표 |
| NAVER_ID/SECRET | 네이버 지역검색 | openapi.naver.com/v1/search/local.json | 상호 보강 (일 25,000건) |

길찾기: API 아닌 URL 스킴 — kakaomap://route, nmap://route, tmap://route (비용 0).
날씨 3단계: short(D+0~3 단기) / mid(D+4~10 중기) / avg(D+11~ 월별 평년 상수 테이블). mid·avg 선택 시 "출발 3일 전 자동 재구성 알림" 노출.

## 6. 핵심 로직 (프로토타입과 동일하게)

### 안심점수
```
score = 55 + features수*6 + 안전메뉴수*4
  + [고혈압] 고나트륨 메뉴 -7/개, 저염 대응 +8
  + [당뇨] 저당 메뉴 +2/개
  + [고지혈증] '튀김' 메뉴 -6/개, 구이 위주 +6
  + [무장애 프로필] 무장애 시설 +10
  + 인증 가점 (safeplace/model +8, hundred +7, ansim/guide +6)
  - 알러지 충돌 메뉴 -10/개
clamp(35, 98)
```
추천 이유 문구는 프로토타입 reasons 그대로.

### 하루 일정 (buildPlan)
슬롯 템플릿: 아침 산책 → 12:00 점심(고정) → 식후 산책 → 14:30 휴식 → 15:30 드라이브 → 18:00 저녁(고정) → 복귀.
- 날씨: 비/미세먼지 → 야외 슬롯을 문화시설(14) 실내로 교체. 폭염 → 아침 08:30 앞당김 + 수분 노트. 호흡기 등록자 + 미세먼지 나쁨 → 외출 비권고 강화 문구.
- 페이스: loose(드라이브 제외, 10:30 시작, 휴식 확대) / normal / busy(오전 명소 1곳 추가, 하루 4곳 상한 명시)
- 알러지 안심 식당만 배치, 보행 수준별 코스 필터, 슬롯별 인프라 노트(경로 약국, 야간약국)
- 뽑기: seed 랜덤 + 조합명 6종, 1.1s 오버레이 애니메이션

### 인증 매칭 배치 (Edge Function, 일 1회)
표준데이터 CSV → 상호명 정규화(공백·법인표기 제거) + 주소 앞부분 매칭 → certifications upsert. 매칭 근거 저장.

## 7. 프로젝트 구조

```
/app
  /(main)/page.tsx            # 홈
  /(main)/plan /food /walk /drive
  /onboarding
  /api/tour/* /api/weather/* /api/local/* /api/infra/*   # 프록시
/components  (Card, Chip, ScoreRing, Squircle, CertBadge, SourceBadge, GlassBar, SosSheet, RegionSheet ...)
/lib (score.ts, plan.ts, weather.ts, grid.ts(기상청 격자변환), match.ts(인증 매칭))
/reference/careroad-prototype.jsx   # UI 정답지 (수정 금지)
supabase/ (migrations, functions/cert-match)
```

## 8. 개발 단계 (예비심사 후 ~9월)

1. **P1 골격** — 스캐폴드 + 온보딩 + 프로필 저장 + 강릉 시드 데이터로 5탭 전체 (프로토타입 이식)
2. **P2 실데이터** — TourAPI·카카오·네이버 병합 파이프라인, 날씨 3단계 실연동, 인프라 API
3. **P3 검증** — 인증 매칭 배치, 사장님 등록 백오피스(간단 폼+검증 배지), 제보 흐름
4. **P4 확장·안정화** — 경주·제주 실데이터, PWA(manifest, 오프라인 SOS 카드), 성능·접근성(WCAG AA), 기능심사 시나리오 리허설

## 9. 환경변수 (.env.local)

```
NEXT_PUBLIC_SUPABASE_URL= / NEXT_PUBLIC_SUPABASE_ANON_KEY= / SUPABASE_SERVICE_ROLE=
TOUR_API_KEY= DATA_GO_KEY= KMA_KEY= AIR_KEY= HIRA_KEY= EGEN_KEY=
KAKAO_REST_KEY= NAVER_CLIENT_ID= NAVER_CLIENT_SECRET=
```

## 10. 금지사항 재확인

- localStorage 의존 금지(프로필은 Supabase), 클라이언트 값 신뢰 금지(점수 계산 서버사이드)
- "완치·안전 보장" 류 의료적 단정 문구 금지, 진단 기능 금지
- 유료 지도 SDK 렌더링 금지 — 지도는 카카오맵 JS SDK(무료), 네이버는 검색+앱링크만
