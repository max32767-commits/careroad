"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { DEMO_REGIONS, SIDO_INFO } from "@/lib/regions";

const MapView = dynamic(() => import("./MapView"), { ssr: false });
import {
  UtensilsCrossed, Footprints, Car, Star, Sparkles,
  AlertTriangle, ShieldCheck, ChevronRight, ChevronDown, Clock,
  Database, Info, CheckCircle2, Home, MapPin, User,
  Siren, CalendarClock, Wind, X, Phone, Navigation,
  Pill, Cross, Stethoscope
} from "lucide-react";

/* =============================================
   CareRoad v3 - 만성질환자 안심여행
   2026 관광데이터 활용 공모전 (지정과제 5)

   [디자인 방향: 2026 트렌드 리서치 반영]
   1. 리퀴드 글래스: 반투명 블러 헤더/탭바 (iOS 26)
   2. 고채도 컬러: 헬스 민트-블루 그라디언트
   3. 마이크로 인터랙션: 탭/펼침 트랜지션, 게이지 링
   4. 인기앱 문법: 소프트 그레이 배경 + 흰 카드,
      이모지 스쿼클 아이콘, 큰 숫자 지표 (토스/트리플류)

   [데이터: 100% 무료 API]
   TourAPI(필수), 무장애여행, 두루누비, 연관관광지,
   카카오 로컬, 식약처, 기상청, 표준데이터(인증)
   ============================================= */

/* design.md v2.1 팔레트 - Soft Green 중심, 밝은 라이트 톤 고정
   (Calm · Modern · Medical · Travel · Premium · Minimal) */
const C = {
  primary: "#1F8A70",
  primaryHover: "#17715C",
  mint: "#1F8A70",
  grad: "linear-gradient(150deg, #5BC9A8 0%, #1F8A70 100%)",
  gradSoft: "rgba(31,138,112,0.09)",
  secondary: "#F0F7F4",
  bg: "#FBFCFA",
  card: "#FFFFFF",
  ink: "#1F2937",
  muted: "#6B7280",
  line: "#E5E7EB",
  cardLine: "#F0F2F0",
  danger: "#EF4444",
  dangerSoft: "#FEF1F1",
  safe: "#1F8A70",
  safeSoft: "#F0F7F4",
  warn: "#F59E0B",
  shadow: "0 4px 20px rgba(31,138,112,0.05)",
};

const FONT = "'Pretendard', -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";

/* 글래스 공통 스타일 (헤더·플로팅 내비) */
const GLASS = {
  background: "rgba(255,255,255,0.86)",
  backdropFilter: "blur(20px) saturate(1.4)",
  WebkitBackdropFilter: "blur(20px) saturate(1.4)",
};

/* 반응형: 1024px 이상이면 데스크톱 레이아웃 (와이드 셸 + 상단 내비 + 멀티컬럼)
   - SSR 첫 렌더는 모바일 기준 -> 마운트 후 매치 (하이드레이션 불일치 방지) */
function useIsWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const fn = () => setWide(mq.matches);
    fn();
    /* 일부 임베디드 브라우저에서 mq change 이벤트가 유실됨 -> resize 병행 */
    mq.addEventListener("change", fn);
    window.addEventListener("resize", fn);
    return () => { mq.removeEventListener("change", fn); window.removeEventListener("resize", fn); };
  }, []);
  return wide;
}

/* 하단 탭바(모바일) / 헤더 내비(데스크톱) 공용 탭 정의 */
const NAV_TABS = [
  { id: "home", label: "홈", Icon: Home },
  { id: "plan", label: "추천", Icon: CalendarClock },
  { id: "food", label: "맛집", Icon: UtensilsCrossed },
  { id: "walk", label: "산책", Icon: Footprints },
  { id: "drive", label: "드라이브", Icon: Car },
];

const DISEASES = [
  { id: "diabetes", label: "당뇨", emoji: "🩸", tag: "혈당" },
  { id: "hypertension", label: "고혈압", emoji: "❤️", tag: "나트륨" },
  { id: "lipid", label: "고지혈증", emoji: "🧈", tag: "지방" },
  { id: "kidney", label: "신장질환", emoji: "💧", tag: "칼륨" },
  { id: "heart", label: "심혈관", emoji: "🫀", tag: "심장" },
  { id: "resp", label: "호흡기", emoji: "🫁", tag: "미세먼지" },
  { id: "gout", label: "통풍", emoji: "🦶", tag: "퓨린" },
];

const ALLERGEN_GROUPS = [
  { group: "곡류 · 견과 · 두류", items: ["메밀", "밀", "땅콩", "호두", "잣", "대두"] },
  { group: "육류", items: ["돼지고기", "닭고기", "쇠고기"] },
  { group: "수산물", items: ["고등어", "게", "새우", "오징어", "조개류"] },
  { group: "기타", items: ["계란", "우유", "복숭아", "토마토", "아황산류"] },
];

const MOBILITY = [
  { id: "free", label: "제한 없음", emoji: "🏃", desc: "계단·경사 상관없이 잘 걸어요" },
  { id: "light", label: "천천히 조금만", emoji: "🚶", desc: "평지 위주의 짧은 코스가 좋아요" },
  { id: "barrier", label: "휠체어·지팡이 사용", emoji: "♿", desc: "보행보조기구를 사용해요 - 계단 없는 무장애 코스만 추천해요" },
];

/* 대상 지역 - TourAPI 법정동 코드 기반 전국 시도·시군구 선택 (lib/regions.js)
   강릉·경주·제주는 데모 데이터 내장 지역으로 유지 (심사 시연용 안전장치) */

/* 프로필 대상 - 본인 또는 동반 가족 (보호자 모드) */
const SUBJECTS = [
  { id: "self", label: "본인", emoji: "🙂" },
  { id: "parent", label: "부모님", emoji: "👨‍🦳" },
  { id: "spouse", label: "배우자", emoji: "💑" },
  { id: "child", label: "자녀", emoji: "🧒" },
];

/* 여행 스타일 (페이스 타입) */
const PACES = [
  { id: "loose", label: "루즈하게", emoji: "🐢", desc: "이동 최소 · 휴식 길게" },
  { id: "normal", label: "균형있게", emoji: "🚶", desc: "기본 페이스" },
  { id: "busy", label: "알차게", emoji: "⚡", desc: "명소 하나 더" },
];

/* 네이버 API는 미연동으로 제외 - 데모 데이터에 남은 'naver' 소스는 렌더링에서 필터링 */
const SOURCES = {
  tour: { label: "TourAPI", color: "#0072FF" },
  kakao: { label: "카카오", color: "#B8860B" },
  durunubi: { label: "두루누비", color: "#00A876" },
  barrier: { label: "무장애정보", color: "#7C3AED" },
  tmapOpen: { label: "연관관광지", color: "#FF6B6B" },
};

/* 공식 인증 (전부 무료 공공데이터) */
const CERTS = {
  model: { label: "모범음식점", emoji: "🏅", weight: 8 },
  ansim: { label: "안심식당", emoji: "✅", weight: 6 },
  hundred: { label: "백년가게", emoji: "🏛️", weight: 7 },
  safeplace: { label: "식품안심업소", emoji: "🧼", weight: 8 }, /* 구 위생등급 3단계 -> 별5개 단일등급 통합('26) */
  guide: { label: "미식가이드", emoji: "⭐", weight: 6 },
};

const CAT_EMOJI = { 한식: "🍚", 중식: "🥟", 일식: "🍣", 양식: "🥗", 카페: "☕", 기타: "🍽️" };
const catEmoji = (c) => CAT_EMOJI[c] || "🍽️";

/* 관광지 혼잡도 예측 - 한국관광공사 x 티맵모빌리티 개방 데이터(한국관광 데이터랩) 목업
   실서비스: 관광지 방문자 집중률·혼잡도 예측 데이터로 대체 */
const CONGESTION = {
  강릉: { high: [11, 12, 13, 18, 19], note: "주말 경포·초당 일대 혼잡 예측 높음" },
  경주: { high: [12, 13, 17, 18], note: "황리단길 일대 상시 혼잡 예측" },
  제주: { high: [12, 13, 16], note: "애월 카페거리 오후 혼잡 예측" },
};
/* 혼잡 예측 데이터가 없는 지역 - 일반적인 식사 피크 패턴 적용 */
const CONGESTION_DEFAULT = { high: [12, 13, 18], note: "점심·저녁 피크(12~13시·18시) 일반 혼잡 패턴 적용" };

/* 지금 가면? 신호등 - 확인된 영업시간·휴무일에 일반적인 식사 피크를 더해 안내
   영업시간을 모르면 한산하다고 단정하지 않음 (실데이터 식당은 카드를 펼치면 상세 영업시간이 채워짐) */
const RANGE_RE = /(\d{1,2}):(\d{2})\s*[~\-–]\s*(?:익일|다음\s?날)?\s*(\d{1,2}):(\d{2})/g;
const BREAK_RE = /(?:브레이크|준비\s?시간)[^\d]*(\d{1,2})(?::(\d{2}))?\s*(?:시)?\s*[~\-–]\s*(\d{1,2})(?::(\d{2}))?/;
const LABELED_BREAK_RE = /(?:브레이크\s?타임|브레이크|준비\s?시간)\s*\(([^)\d]*)\)\s*\d{1,2}:\d{2}\s*[~\-–]\s*\d{1,2}:\d{2}/g;
const DAY_RE = /평일|주중|주말|매일|공휴일|[월화수목금토일](?:요일)?\s*[~\-–]\s*[월화수목금토일](?:요일)?(?![가-힣])|[월화수목금토일]요일|(?:^|[^가-힣])[월화수목금토일](?=\s*\d{1,2}:)/g;
/* 쉬는날 문구의 요일: "월요일", "월, 화", "토~일". "월 2회"·"1일"·"당일"은 요일이 아님 */
const CLOSED_DAY_RE = /(?:^|[^가-힣\d])([월화수목금토일](?:요일)?(?:\s*~\s*[월화수목금토일](?:요일)?)?)(?![가-힣]|\s*(?:\d|중))/g;
const DAYS = "일월화수목금토";

/* 요일 표시(평일, 월~금, 토요일 등)가 오늘에 해당하는지 */
function coversDay(label, dow) {
  if (label === "매일") return true;
  if (label === "평일" || label === "주중") return dow >= 1 && dow <= 5;
  if (label === "주말") return dow === 0 || dow === 6;
  if (label === "공휴일") return false;
  const d = [...label.replace(/요일/g, "")].filter((c) => DAYS.includes(c)).map((c) => DAYS.indexOf(c));
  if (d.length === 1) return d[0] === dow;
  return d[0] <= d[1] ? dow >= d[0] && dow <= d[1] : dow >= d[0] || dow <= d[1]; /* 월~일처럼 한 주를 넘는 경우 */
}

/* "평일 11:00~14:30 / 주말 11:00~19:30"처럼 요일별로 다른 영업시간에서 오늘 몫만 고름 (모르면 null) */
function hoursOfDay(raw, dow) {
  if (/하절기|동절기|여름|겨울|\d\s*월/.test(raw)) return null;
  /* "준비시간(평일) 15:00~17:00"의 요일은 준비시간에만 해당 - 오늘이 아니면 지우고, 맞으면 요일 표시만 지움 */
  const hours = raw.replace(LABELED_BREAK_RE, (all, label) => {
    const days = [...label.matchAll(DAY_RE)];
    return !days.length || days.some((m) => coversDay(m[0], dow)) ? all.replace("(" + label + ")", "") : "";
  });
  const labels = [...hours.matchAll(DAY_RE)];
  if (!labels.length) return hours;
  let on = false;
  let picked = null;
  labels.forEach((m, i) => {
    const text = hours.slice(m.index + m[0].length, labels[i + 1] ? labels[i + 1].index : undefined);
    on = on || coversDay(m[0], dow);
    if (!/\d|휴무/.test(text)) return; /* "토요일, 일요일 11:00~"는 이름을 묶어서 봄 */
    if (on) picked = text;
    on = false;
  });
  return picked;
}

function visitStatus(info, regionName) {
  const now = new Date(Date.now() + 9 * 3600 * 1000); /* 한국 시각 */
  const min = now.getUTCHours() * 60 + now.getUTCMinutes();
  const at = (h, m) => Number(h) * 60 + Number(m || 0);
  const hours = (info && info.hours) || "";
  const closed = (info && info.closed) || "";
  const dow = now.getUTCDay();
  if (closed.includes(DAYS[dow] + "요일") || [...closed.matchAll(CLOSED_DAY_RE)].some((m) => coversDay(m[1], dow))) return { dot: "⚫", t: "오늘 쉬는 날일 수 있어요", color: "#6B7280" };
  const todayHours = hoursOfDay(hours, dow);
  if (!todayHours) return { dot: "⚪", t: "영업시간 확인 전", color: "#6B7280" };
  const b = todayHours.match(BREAK_RE);
  const ranges = [...todayHours.replace(BREAK_RE, "").matchAll(RANGE_RE)];
  const allDay = !ranges.length && /24\s*시간/.test(todayHours);
  if (!ranges.length && !allDay) return /휴무/.test(todayHours)
    ? { dot: "⚫", t: "오늘 쉬는 날일 수 있어요", color: "#6B7280" }
    : { dot: "⚪", t: "영업시간 확인 전", color: "#6B7280" };
  const isOpen = allDay || ranges.some((m) => { /* 점심·저녁으로 나뉜 영업시간도 봄 */
    const open = at(m[1], m[2]), close = at(m[3], m[4]);
    return close > open ? min >= open && min < close : min >= open || min < close; /* 자정을 넘기는 영업 */
  });
  if (!isOpen) return { dot: "⚫", t: "지금 영업시간 아님", color: "#6B7280" };
  if (b && min >= at(b[1], b[2]) && min < at(b[3], b[4])) return { dot: "🔴", t: "브레이크타임", color: "#EF4444" };
  const cong = CONGESTION[regionName] || CONGESTION_DEFAULT;
  if (cong.high.includes(now.getUTCHours())) return { dot: "🟡", t: "붐빌 시간 - 피크 회피 추천", color: "#F59E0B" };
  return { dot: "🟢", t: "보통 한산한 시간", color: "#1F8A70" };
}

/* ---------- 목업 데이터 ---------- */
const RESTAURANTS = [
  {
    id: 1, verified: "owner", name: "초당 순두부마을", lat: 37.791, lng: 128.917, info: { addr: "강릉시 초당순두부길 77", tel: "033-652-0001", hours: "07:00~19:30", closed: "둘째 화요일 휴무", price: "9,000~14,000원" }, cat: "한식", area: "초당동", dist: "1.2km", rating: 4.6,
    sources: ["tour", "kakao", "naver"], certs: ["model", "hundred", "safeplace"],
    features: ["저염 조리 요청 가능", "당뇨 식단 상담", "무장애 출입구"],
    menus: [
      { name: "순두부백반", allergens: ["대두"], sodium: "낮음", sugar: "낮음" },
      { name: "얼큰순두부", allergens: ["대두", "조개류"], sodium: "높음", sugar: "낮음" },
      { name: "감자전", allergens: [], sodium: "보통", sugar: "낮음" },
    ],
    walkId: 1,
  },
  {
    id: 2, verified: "crowd", name: "바다뜰 생선구이", lat: 37.772, lng: 128.951, info: { addr: "강릉시 창해로 210", tel: "033-653-1002", hours: "10:30~21:00 · 브레이크 15~17시", closed: "수요일 휴무", price: "12,000~18,000원" }, cat: "한식", area: "안목해변", dist: "3.4km", rating: 4.4,
    sources: ["kakao"], certs: ["ansim", "safeplace"],
    features: ["구이 위주 저당식", "개별 반찬 조절"],
    menus: [
      { name: "고등어구이 정식", allergens: ["고등어"], sodium: "보통", sugar: "낮음" },
      { name: "가자미조림", allergens: [], sodium: "높음", sugar: "보통" },
      { name: "새우튀김", allergens: ["새우", "밀", "계란"], sodium: "보통", sugar: "낮음" },
    ],
    walkId: 2,
  },
  {
    id: 3, verified: "owner", name: "그린테이블 샐러드키친", lat: 37.765, lng: 128.896, info: { addr: "강릉시 교동광장로 15", tel: "033-644-2003", hours: "10:00~20:00", closed: "연중무휴", price: "11,000~15,000원" }, cat: "양식", area: "교동", dist: "2.1km", rating: 4.7,
    sources: ["kakao", "naver"], certs: ["ansim", "safeplace"],
    features: ["영양성분 표기", "저당 드레싱", "알러지 커스텀"],
    menus: [
      { name: "닭가슴살 샐러드", allergens: ["닭고기"], sodium: "낮음", sugar: "낮음" },
      { name: "리코타 치즈 볼", allergens: ["우유", "밀"], sodium: "낮음", sugar: "보통" },
      { name: "두부 포케", allergens: ["대두"], sodium: "낮음", sugar: "낮음" },
    ],
    walkId: 4,
  },
  {
    id: 4, verified: "crowd", name: "송정 메밀막국수", lat: 37.771, lng: 128.933, info: { addr: "강릉시 송정길 33", tel: "033-655-3004", hours: "11:00~19:00", closed: "월요일 휴무", price: "8,000~12,000원" }, cat: "한식", area: "송정동", dist: "4.0km", rating: 4.3,
    sources: ["tour", "kakao"], certs: ["hundred"],
    features: ["비빔 / 물 선택", "면수 제공"],
    menus: [
      { name: "물막국수", allergens: ["메밀", "밀"], sodium: "보통", sugar: "보통" },
      { name: "수육", allergens: ["돼지고기"], sodium: "낮음", sugar: "낮음" },
      { name: "감자옹심이", allergens: [], sodium: "보통", sugar: "낮음" },
    ],
    walkId: 3,
  },
  {
    id: 5, verified: "owner", name: "카페 마루 무설탕 베이커리", lat: 37.752, lng: 128.892, info: { addr: "강릉시 경강로 2021", tel: "033-641-4005", hours: "09:00~21:00", closed: "연중무휴", price: "5,000~9,000원" }, cat: "카페", area: "명주동", dist: "0.8km", rating: 4.8,
    sources: ["kakao", "naver"], certs: ["safeplace"],
    features: ["무설탕 베이커리", "혈당지수 표기", "디카페인"],
    menus: [
      { name: "통밀 무설탕 스콘", allergens: ["밀", "우유", "계란"], sodium: "낮음", sugar: "낮음" },
      { name: "아몬드 크림라떼", allergens: ["우유"], sodium: "낮음", sugar: "보통" },
      { name: "무설탕 인절미", allergens: ["대두"], sodium: "낮음", sugar: "낮음" },
    ],
    walkId: 4,
  },
  {
    id: 6, verified: "owner", name: "한정식 소반", lat: 37.764, lng: 128.905, info: { addr: "강릉시 강릉대로 120", tel: "033-646-5006", hours: "11:30~21:00 · 예약 우선", closed: "일요일 휴무", price: "15,000~28,000원" }, cat: "한식", area: "포남동", dist: "2.9km", rating: 4.5,
    sources: ["tour"], certs: ["model", "ansim", "guide"],
    features: ["저염 한상 코스", "어르신 동반 좌석", "무장애 화장실"],
    menus: [
      { name: "저염 보리굴비 정식", allergens: [], sodium: "보통", sugar: "낮음" },
      { name: "들깨 버섯탕", allergens: [], sodium: "낮음", sugar: "낮음" },
      { name: "간장게장 추가", allergens: ["게"], sodium: "높음", sugar: "보통" },
    ],
    walkId: 1,
  },
  {
    id: 7, verified: "crowd", name: "만리향 강릉본점", lat: 37.757, lng: 128.898, info: { addr: "강릉시 옥천로 45", tel: "033-648-6007", hours: "11:00~20:30", closed: "화요일 휴무", price: "8,000~15,000원" }, cat: "중식", area: "옥천동", dist: "1.7km", rating: 4.2,
    sources: ["kakao"], certs: ["ansim"],
    features: ["기름 적게 조리 요청", "저염 소스 선택"],
    menus: [
      { name: "삼선짬뽕", allergens: ["조개류", "오징어", "새우", "밀"], sodium: "높음", sugar: "낮음" },
      { name: "고추잡채(밥)", allergens: ["돼지고기", "대두"], sodium: "보통", sugar: "낮음" },
      { name: "계란볶음밥", allergens: ["계란"], sodium: "보통", sugar: "낮음" },
    ],
    walkId: 4,
  },
  {
    id: 8, verified: "owner", name: "스시코우 강릉", lat: 37.768, lng: 128.9, info: { addr: "강릉시 하슬라로 88", tel: "033-642-7008", hours: "11:30~21:30 · 브레이크 15~17시", closed: "월요일 휴무", price: "13,000~35,000원" }, cat: "일식", area: "교동", dist: "2.4km", rating: 4.6,
    sources: ["tour", "kakao", "naver"], certs: ["safeplace", "guide"],
    features: ["저당 사리 선택", "간장 저염 옵션", "알러지 재료 제외 주문"],
    menus: [
      { name: "연어 사케동", allergens: [], sodium: "보통", sugar: "낮음" },
      { name: "모둠초밥 10P", allergens: ["새우", "고등어", "계란"], sodium: "보통", sugar: "보통" },
      { name: "냉우동", allergens: ["밀", "대두"], sodium: "높음", sugar: "보통" },
    ],
    walkId: 3,
  },
];

const WALKS = [
  { id: 1, name: "경포호 순환 산책로", emoji: "🌊", len: "4.3km", time: "65분", slope: "평지", barrierFree: true, detail: { lat: 37.795, lng: 128.908, start: "경포호 주차장 (무료 200면)", points: ["0.0km 출발 - 경포호 광장", "1.1km 벤치 쉼터·그늘막", "2.2km 공중화장실·매점", "3.4km 습지 데크 전망대", "4.3km 도착 - 출발점 복귀"], tip: "전 구간 평지 데크 - 휠체어 통행 가능" }, note: "식후 혈당 관리에 좋은 완전 평지 코스", src: "durunubi" },
  { id: 2, name: "안목 해변 데크길", emoji: "🏖️", len: "1.8km", time: "30분", slope: "평지", barrierFree: true, detail: { lat: 37.772, lng: 128.951, start: "안목커피거리 공영주차장", points: ["0.0km 커피거리 입구", "0.7km 공중화장실", "1.2km 해변 전망 벤치", "1.8km 도착 - 방파제"], tip: "전체 데크 - 바람 강한 날 체감온도 주의" }, note: "휠체어와 보행보조기 통행 가능한 데크", src: "barrier" },
  { id: 3, name: "송정 솔숲길", emoji: "🌲", len: "2.6km", time: "45분", slope: "완만", barrierFree: false, detail: { lat: 37.776, lng: 128.936, start: "송정해변 입구 (시내버스 202)", points: ["0.0km 솔숲 입구 (화장실 여기만)", "0.9km 흙길 구간 시작", "1.6km 벤치·그늘 쉼터", "2.6km 해변 출구"], tip: "우천 후 흙길 미끄럼 주의" }, note: "그늘 많은 흙길, 여름 산책 추천", src: "durunubi" },
  { id: 4, name: "명주동 골목 문화길", emoji: "🏘️", len: "1.2km", time: "25분", slope: "완만", barrierFree: true, detail: { lat: 37.752, lng: 128.891, start: "명주예술마당 앞", points: ["0.0km 명주예술마당", "0.4km 카페골목·약국", "0.8km 공중화장실", "1.2km 대도호부 관아"], tip: "중간 이탈이 쉬워 컨디션 따라 단축 가능" }, note: "카페와 약국 인접, 짧은 저강도 코스", src: "tour" },
];

const DRIVES = [
  { id: 1, name: "경포호 - 주문진 해안", emoji: "🌅", time: "왕복 1시간 20분", stops: ["경포호", "사천진 해변", "주문진 수산시장"], detail: { dist: "38km", stops: [{ name: "경포호", lat: 37.795, lng: 128.908, stay: "20분", note: "호수 전망·화장실" }, { name: "사천진 해변", lat: 37.84, lng: 128.879, stay: "30분", note: "해변 산책·카페" }, { name: "주문진 수산시장", lat: 37.892, lng: 128.83, stay: "40분", note: "시장 내 계단 있음" }], caution: "주말 오후 주문진 방면 정체 - 오전 출발 권장" }, note: "정차 지점마다 화장실과 휴게시설 확인됨", tags: ["free", "light", "barrier"] },
  { id: 2, name: "대관령 목장 힐링", emoji: "🐑", time: "왕복 2시간", stops: ["하늘목장", "삼양라운드힐", "횡계 시내"], detail: { dist: "52km", stops: [{ name: "하늘목장", lat: 37.687, lng: 128.754, stay: "60분", note: "셔틀 이용 시 도보 최소화" }, { name: "삼양라운드힐", lat: 37.66, lng: 128.71, stay: "40분", note: "완만한 산책로" }, { name: "횡계 시내", lat: 37.677, lng: 128.716, stay: "30분", note: "식사·약국" }], caution: "고도 700m - 급경사 도보 자제, 서늘한 겉옷 준비" }, note: "고도 변화 있음 - 심혈관 질환자는 무리한 도보 자제", tags: ["free", "light"] },
  { id: 3, name: "정동진 일출 로드", emoji: "🚂", time: "왕복 1시간 40분", stops: ["정동진역", "썬크루즈 전망대", "심곡 바다부채길"], detail: { dist: "46km", stops: [{ name: "정동진역", lat: 37.691, lng: 129.034, stay: "30분", note: "해변 바로 앞 승강장" }, { name: "썬크루즈 전망대", lat: 37.686, lng: 129.031, stay: "40분", note: "엘리베이터 있음" }, { name: "심곡 바다부채길 입구", lat: 37.674, lng: 129.043, stay: "20분", note: "전망만 - 부채길 도보는 별도 체력 필요" }], caution: "일출 시간대 공복 이동 - 간식·물 지참" }, note: "이른 아침 공복 이동 시 간식 지참 알림 제공", tags: ["free"] },
];

/* 안심 인프라 목업 - 심평원 병원약국 / E-Gen 응급의료 / 공중화장실 표준데이터 (전부 무료) */
const INFRA = {
  pharmacies: [
    { name: "온누리약국", dist: "0.4km", open: "~22:00", night: false },
    { name: "참사랑약국", dist: "1.1km", open: "24시간", night: true },
  ],
  er: { name: "강릉아산병원 응급의료센터", dist: "7.2km", open: "24시간" },
  dialysis: { name: "강릉동인병원 인공신장실", dist: "5.8km", open: "예약제 · 여행투석 가능" },
  toilets: 14,
};

/* 날씨 시나리오 - 실서비스: 기상청 단기예보 + 에어코리아 대기오염정보 (무료)
   격자좌표(nx,ny) 기반 getVilageFcst + getCtprvnRltmMesureDnsty 연동 지점 */
const WEATHER = {
  sunny: { label: "맑음", emoji: "☀️", outdoor: "all", tone: "safe", banner: "야외 활동 좋은 날이에요", tip: null },
  rain: { label: "비", emoji: "🌧️", outdoor: "none", tone: "primary", banner: "야외 산책 대신 실내 코스로 바꿨어요", tip: "☔ 빗길 낙상 주의 - 실내 위주 동선" },
  snow: { label: "눈", emoji: "🌨️", outdoor: "none", tone: "primary", banner: "야외 산책 대신 실내 코스로 바꿨어요", tip: "❄️ 눈길·빙판길 낙상 주의 - 실내 위주 동선" },
  sleet: { label: "비/눈", emoji: "🌨️", outdoor: "none", tone: "primary", banner: "야외 산책 대신 실내 코스로 바꿨어요", tip: "☔ 빗길·빙판길 낙상 주의 - 실내 위주 동선" },
  dust: { label: "미세먼지 나쁨", emoji: "😷", outdoor: "none", tone: "danger", banner: "호흡기 보호를 위해 실내 코스로 바꿨어요", tip: "😷 심혈관·호흡기 질환자는 외출 자제 권고" },
  cold: { label: "영하권 추위", emoji: "🥶", outdoor: "none", tone: "primary", banner: "추운 날이라 실내 코스로 바꿨어요", tip: "🧣 찬 공기에 혈압이 오를 수 있어요 - 외출은 짧게, 따뜻하게" },
  heat: { label: "폭염", emoji: "🥵", outdoor: "morning", tone: "warn", banner: "한낮 야외 활동을 피하도록 조정했어요", tip: "🥤 당뇨 환자 탈수 주의 - 수분 자주 보충" },
};

/* 우천·미세먼지 대체 실내 코스 - TourAPI 문화시설(14) 연동 지점 */
const INDOOR = [
  { name: "참소리 축음기·에디슨 박물관", emoji: "🎼", sub: "실내 관람 60분 · 계단 적음" },
  { name: "강릉 중앙시장 실내 장보기", emoji: "🧺", sub: "지붕 있는 시장 · 가벼운 걷기" },
  { name: "하슬라아트월드 실내관", emoji: "🖼️", sub: "실내 미술관 · 엘리베이터 있음" },
];

/* 비·눈·미세먼지가 없어도 낮 최고기온이 0도 이하면 추위로 봄 */
const tempNum = (t) => { const n = parseInt(t, 10); return Number.isNaN(n) ? null : n; };
const sceneOf = (day) => (day.w === "sunny" && tempNum(day.temp) != null && tempNum(day.temp) <= 0 ? "cold" : WEATHER[day.w] ? day.w : "sunny");

/* 에어코리아 PM2.5 등급 - 측정값을 받은 경우에만 표시 */
const PM_LABEL = { 1: "좋음", 2: "보통", 3: "나쁨", 4: "매우 나쁨" };

const TONE = {
  safe: { fg: "#1F8A70", bg: "#F0F7F4" },
  danger: { fg: "#EF4444", bg: "#FEF1F1" },
  warn: { fg: "#F59E0B", bg: "#FEF5E7" },
  primary: { fg: "#2E6FD8", bg: "#EDF3FC" }, /* 비 예보 전용 블루 */
};

/* 날짜별 예보 슬롯 - 3단계 예보 체계:
   [단기] D+0~3 : 기상청 단기예보 (시간 단위, 신뢰도 높음)
   [중기] D+4~10: 기상청 중기육상·중기기온예보
   [예보 전] D+11~ : 맑은 날 기준 잠정 일정 → 출발 3일 전 단기예보로 자동 재구성
   - ready: /api/live에서 실제 예보를 받은 날만 true. 아니면 '예보 준비 중'으로 표시하고
     맑은 날 기준 잠정 일정을 짬 (예시 날씨를 실제 예보처럼 보이지 않게)
   - base가 없으면 날짜 없이 생성 (SSR 정적 프리렌더와의 하이드레이션 불일치 방지, 마운트 후 오늘 기준으로 교체) */
function makeForecast(base) {
  const names = ["일", "월", "화", "수", "목", "금", "토"];
  return Array.from({ length: 14 }, (_, i) => {
    const d = base && new Date(base + 9 * 3600 * 1000 + i * 24 * 3600 * 1000);
    return {
      label: i === 0 ? "오늘" : i === 1 ? "내일" : i === 2 ? "모레" : "",
      date: d ? d.getUTCMonth() + 1 + "." + d.getUTCDate() + " " + names[d.getUTCDay()] : i < 3 ? "" : "D+" + i,
      w: "sunny",
      tier: i <= 3 ? "short" : i <= 10 ? "mid" : "avg",
      temp: null,
      ready: false,
    };
  });
}

/* 예보 단계별 신뢰도 표시 */
const TIER_INFO = {
  short: { name: "단기예보", conf: "신뢰도 높음", fg: "#1F8A70", bg: "#F0F7F4" },
  mid: { name: "중기예보", conf: "신뢰도 보통 · 출발 3일 전부터 단기예보로 바뀌어요", fg: "#F59E0B", bg: "#FEF5E7" },
  avg: { name: "예보 전", conf: "잠정 일정 · 예보가 나온 뒤 다시 열면 바뀌어요", fg: "#6B7280", bg: "#F1F2F0" },
};

/* 여행 뽑기 조합 이름 */
const COMBO_NAMES = [
  "🌊 바다 힐링 코스", "🍚 노포 미식 코스", "🌲 숲속 슬로우 코스",
  "🎨 감성 문화 코스", "🌅 로맨틱 뷰 코스", "🧘 완전 무리제로 코스",
];

/* ---------- 지역별 데모 데이터 (경주 / 제주) ---------- */
const GJ_RESTAURANTS = [
  {
    id: 101, verified: "owner", name: "교리김밥 본점", lat: 35.837, lng: 129.211, info: { addr: "경주시 첨성로 99", tel: "054-772-1009", hours: "08:00~18:00 · 재료 소진 시 마감", closed: "화요일 휴무", price: "4,500~7,000원" }, cat: "한식", area: "황남동", dist: "0.9km", rating: 4.5,
    sources: ["tour", "kakao"], certs: ["hundred", "ansim"],
    features: ["주문 시 재료 제외 가능", "가벼운 간편식 위주"],
    menus: [
      { name: "계란김밥", allergens: ["계란", "밀"], sodium: "보통", sugar: "낮음" },
      { name: "잔치국수", allergens: ["밀", "계란"], sodium: "높음", sugar: "낮음" },
      { name: "우엉김밥", allergens: ["밀", "대두"], sodium: "보통", sugar: "낮음" },
    ],
    walkId: 101,
  },
  {
    id: 102, verified: "crowd", name: "황남면옥", lat: 35.835, lng: 129.21, info: { addr: "경주시 포석로 120", tel: "054-773-2010", hours: "11:00~20:00", closed: "수요일 휴무", price: "9,000~14,000원" }, cat: "한식", area: "황남동", dist: "1.1km", rating: 4.4,
    sources: ["tour"], certs: ["model"],
    features: ["저염 육수 요청 가능", "좌식·입식 좌석 선택"],
    menus: [
      { name: "물냉면", allergens: ["메밀", "밀", "계란"], sodium: "보통", sugar: "보통" },
      { name: "수육", allergens: ["돼지고기"], sodium: "낮음", sugar: "낮음" },
      { name: "들기름 막국수", allergens: ["메밀"], sodium: "낮음", sugar: "낮음" },
    ],
    walkId: 102,
  },
  {
    id: 103, verified: "owner", name: "황리단길 티하우스", lat: 35.837, lng: 129.209, info: { addr: "경주시 사정로57번길 12", tel: "054-774-3011", hours: "10:30~21:00", closed: "연중무휴", price: "6,000~10,000원" }, cat: "카페", area: "황남동", dist: "0.7km", rating: 4.7,
    sources: ["kakao", "naver"], certs: ["safeplace"],
    features: ["무설탕 전통차", "혈당 부담 낮은 디저트"],
    menus: [
      { name: "무설탕 쌍화차", allergens: ["잣"], sodium: "낮음", sugar: "낮음" },
      { name: "대추라떼", allergens: ["우유"], sodium: "낮음", sugar: "보통" },
      { name: "현미 누룽지 스낵", allergens: [], sodium: "낮음", sugar: "낮음" },
    ],
    walkId: 101,
  },
];
const GJ_WALKS = [
  { id: 101, name: "대릉원 돌담길", emoji: "🏯", len: "1.6km", time: "30분", slope: "평지", barrierFree: true, detail: { lat: 35.838, lng: 129.209, start: "대릉원 정문 주차장", points: ["0.0km 정문 매표소", "0.6km 공중화장실", "1.0km 목련 포토스팟", "1.6km 후문 출구"], tip: "그늘 적음 - 모자와 물 필수" }, note: "고분 사이 완전 평지 - 그늘이 적어 모자 필수", src: "tour" },
  { id: 102, name: "동궁과 월지 수변길", emoji: "🌙", len: "1.2km", time: "25분", slope: "평지", barrierFree: true, detail: { lat: 35.835, lng: 129.226, start: "동궁과 월지 주차장", points: ["0.0km 매표소", "0.5km 연못 데크 구간", "1.2km 출구"], tip: "야간 개장 - 저녁 식후 산책 최적" }, note: "야간 조명이 예쁜 저녁 식후 산책 명소", src: "durunubi" },
  { id: 103, name: "남산 삼릉숲길", emoji: "🌲", len: "2.8km", time: "55분", slope: "완만", barrierFree: false, detail: { lat: 35.803, lng: 129.203, start: "삼릉 주차장 (시내버스 500)", points: ["0.0km 삼릉 입구·지팡이 대여", "1.3km 솔숲 벤치", "2.8km 삼불사 회차점"], tip: "완만한 오르막 - 무릎 불편 시 편도 후 회차 권장" }, note: "솔숲 흙길 - 입구에 지팡이 대여소 있음", src: "durunubi" },
];
const GJ_DRIVES = [
  { id: 101, name: "보문호수 순환", emoji: "🏞️", time: "왕복 50분", stops: ["보문정", "경주월드 앞", "보문호 전망쉼터"], detail: { dist: "17km", stops: [{ name: "보문정", lat: 35.842, lng: 129.283, stay: "20분", note: "호수 정자 전망" }, { name: "경주월드 앞", lat: 35.834, lng: 129.288, stay: "15분", note: "포토스팟" }, { name: "보문호 전망쉼터", lat: 35.849, lng: 129.29, stay: "20분", note: "화장실·매점" }], caution: "벚꽃철 주말 정체" }, note: "정차 쉼터마다 화장실 확인됨", tags: ["free", "light", "barrier"] },
  { id: 102, name: "감포 바다 드라이브", emoji: "🌊", time: "왕복 1시간 50분", stops: ["감은사지", "문무대왕릉", "감포항"], detail: { dist: "64km", stops: [{ name: "감은사지", lat: 35.741, lng: 129.47, stay: "30분", note: "평지 잔디" }, { name: "문무대왕릉", lat: 35.727, lng: 129.475, stay: "30분", note: "해변 자갈길 - 지팡이 권장" }, { name: "감포항", lat: 35.805, lng: 129.503, stay: "40분", note: "회센터·화장실" }], caution: "장거리 - 1시간마다 정차 스트레칭 권장" }, note: "장거리 - 중간 휴게 2회 권장", tags: ["free", "light"] },
];
const GJ_INFRA = {
  pharmacies: [
    { name: "황남온누리약국", dist: "0.5km", open: "~21:00", night: false },
    { name: "경주중앙약국", dist: "1.3km", open: "24시간", night: true },
  ],
  er: { name: "동국대 경주병원 응급의료센터", dist: "4.1km", open: "24시간" },
  dialysis: { name: "경주 프라임병원 인공신장실", dist: "3.6km", open: "예약제 · 여행투석 가능" },
  toilets: 11,
};
const GJ_INDOOR = [
  { name: "국립경주박물관", emoji: "🏺", sub: "실내 관람 90분 · 휠체어 대여" },
  { name: "경주솔거미술관", emoji: "🖼️", sub: "실내 미술관 · 계단 적음" },
  { name: "황리단길 실내 공방거리", emoji: "🧶", sub: "지붕 있는 골목 - 가벼운 걷기" },
];

const JJ_RESTAURANTS = [
  {
    id: 201, verified: "crowd", name: "올레국수", lat: 33.489, lng: 126.498, info: { addr: "제주시 연북로 45", tel: "064-742-1012", hours: "09:00~19:00", closed: "일요일 휴무", price: "8,000~11,000원" }, cat: "한식", area: "제주시 연동", dist: "1.4km", rating: 4.5,
    sources: ["kakao"], certs: ["ansim"],
    features: ["면 적게 옵션", "국물 간 조절 가능"],
    menus: [
      { name: "고기국수", allergens: ["돼지고기", "밀"], sodium: "높음", sugar: "낮음" },
      { name: "비빔국수", allergens: ["밀", "대두"], sodium: "보통", sugar: "보통" },
      { name: "돔베고기(수육)", allergens: ["돼지고기"], sodium: "낮음", sugar: "낮음" },
    ],
    walkId: 201,
  },
  {
    id: 202, verified: "owner", name: "해녀의 밥상", lat: 33.556, lng: 126.796, info: { addr: "제주시 구좌읍 해맞이해안로 210", tel: "064-783-2013", hours: "10:00~20:00 · 예약 권장", closed: "둘째·넷째 월요일 휴무", price: "15,000~30,000원" }, cat: "한식", area: "구좌읍", dist: "6.2km", rating: 4.8,
    sources: ["tour", "naver"], certs: ["model", "guide"],
    features: ["해산물 알러지 사전 확인", "저염 해초 반찬"],
    menus: [
      { name: "전복 뚝배기", allergens: ["조개류"], sodium: "보통", sugar: "낮음" },
      { name: "옥돔구이 정식", allergens: [], sodium: "보통", sugar: "낮음" },
      { name: "성게미역국", allergens: [], sodium: "낮음", sugar: "낮음" },
    ],
    walkId: 202,
  },
  {
    id: 203, verified: "owner", name: "한담 오션뷰 티카페", lat: 33.464, lng: 126.31, info: { addr: "제주시 애월로1길 25", tel: "064-799-3014", hours: "10:00~20:00", closed: "연중무휴", price: "6,500~12,000원" }, cat: "카페", area: "애월읍", dist: "8.1km", rating: 4.6,
    sources: ["kakao", "naver"], certs: ["safeplace"],
    features: ["무설탕 한라봉차", "저당 디저트"],
    menus: [
      { name: "무설탕 한라봉차", allergens: [], sodium: "낮음", sugar: "낮음" },
      { name: "녹차라떼", allergens: ["우유"], sodium: "낮음", sugar: "보통" },
      { name: "오트밀 쿠키", allergens: ["밀"], sodium: "낮음", sugar: "보통" },
    ],
    walkId: 203,
  },
];
const JJ_WALKS = [
  { id: 201, name: "용두암 해안 산책로", emoji: "🌊", len: "1.1km", time: "20분", slope: "평지", barrierFree: true, detail: { lat: 33.516, lng: 126.512, start: "용두암 공영주차장", points: ["0.0km 용두암 전망대", "0.5km 공중화장실", "1.1km 용연구름다리"], tip: "짧은 코스 - 강풍 시 모자 고정" }, note: "짧고 평탄한 해안 데크 - 바람 강한 날 주의", src: "barrier" },
  { id: 202, name: "함덕 해변 데크길", emoji: "🏖️", len: "1.5km", time: "28분", slope: "평지", barrierFree: true, detail: { lat: 33.543, lng: 126.669, start: "함덕해수욕장 주차장", points: ["0.0km 해변 데크 시작", "0.7km 카페·화장실", "1.5km 서우봉 입구 회차"], tip: "서우봉 오르막 구간은 코스 제외 - 데크까지만 무장애" }, note: "에메랄드빛 바다를 따라 걷는 무장애 데크", src: "durunubi" },
  { id: 203, name: "애월 한담 해안산책로", emoji: "🌅", len: "1.8km", time: "35분", slope: "완만", barrierFree: false, detail: { lat: 33.464, lng: 126.309, start: "한담공원 주차장 (협소 - 오전 방문 권장)", points: ["0.0km 한담공원", "0.9km 계단 구간 주의", "1.8km 곽지 방면 전망 회차"], tip: "일부 계단 - 보행보조기 비권장" }, note: "노을 명소 - 일부 구간 계단 있음", src: "durunubi" },
];
const JJ_DRIVES = [
  { id: 201, name: "애월 해안도로", emoji: "🌅", time: "왕복 1시간", stops: ["용두암", "이호테우 해변", "애월 한담"], detail: { dist: "24km", stops: [{ name: "용두암", lat: 33.516, lng: 126.512, stay: "20분", note: "전망대 평지" }, { name: "이호테우 해변", lat: 33.498, lng: 126.453, stay: "30분", note: "목마등대 포토스팟" }, { name: "애월 한담", lat: 33.464, lng: 126.309, stay: "40분", note: "카페 휴식" }], caution: "주말 한담 주차 혼잡 - 오전 권장" }, note: "정차 포인트마다 카페와 화장실이 많아요", tags: ["free", "light", "barrier"] },
  { id: 202, name: "1100도로 숲 드라이브", emoji: "🌲", time: "왕복 1시간 40분", stops: ["어승생악 입구", "1100고지 습지", "서귀포 자연휴양림"], detail: { dist: "44km", stops: [{ name: "어승생악 입구", lat: 33.398, lng: 126.494, stay: "20분", note: "주차 후 전망만" }, { name: "1100고지 습지", lat: 33.357, lng: 126.463, stay: "30분", note: "습지 데크 평탄" }, { name: "서귀포 자연휴양림", lat: 33.312, lng: 126.459, stay: "60분", note: "무장애 데크 코스 있음" }], caution: "고도 1100m - 시내보다 5도 이상 낮음, 겉옷 필수" }, note: "고도 변화 큼 - 심혈관 질환자는 정차 시 급경사 도보 자제", tags: ["free"] },
];
const JJ_INFRA = {
  pharmacies: [
    { name: "연동 온누리약국", dist: "0.6km", open: "~22:00", night: false },
    { name: "제주 24시약국", dist: "2.0km", open: "24시간", night: true },
  ],
  er: { name: "제주대학교병원 응급의료센터", dist: "3.8km", open: "24시간" },
  dialysis: { name: "제주 한마음병원 인공신장실", dist: "4.5km", open: "예약제 · 여행투석 가능" },
  toilets: 18,
};
const JJ_INDOOR = [
  { name: "제주민속자연사박물관", emoji: "🗿", sub: "실내 관람 70분 · 엘리베이터 있음" },
  { name: "넥슨컴퓨터박물관", emoji: "🕹️", sub: "실내 체험형 - 앉아 쉬는 공간 많음" },
  { name: "아쿠아플라넷 제주", emoji: "🐠", sub: "대형 실내 수족관 - 휠체어 대여" },
];

/* 지역별 데이터 라우팅 - 실서비스: TourAPI areaCode 파라미터 하나로 대체 */
const REGION_DATA = {
  강릉: { restaurants: RESTAURANTS, walks: WALKS, drives: DRIVES, infra: INFRA, indoor: INDOOR },
  경주: { restaurants: GJ_RESTAURANTS, walks: GJ_WALKS, drives: GJ_DRIVES, infra: GJ_INFRA, indoor: GJ_INDOOR },
  제주: { restaurants: JJ_RESTAURANTS, walks: JJ_WALKS, drives: JJ_DRIVES, infra: JJ_INFRA, indoor: JJ_INDOOR },
};

const sodiumTone = (s) => (s === "높음" ? C.danger : s === "보통" ? C.warn : C.safe);

function calcSafety(r, profile) {
  const { allergens, diseases, mobility } = profile;
  /* 실데이터 식당(메뉴 안심정보 등록 전): 인증·기본정보 기반으로만 산출
     - 미검증 식당이 '안심(80+)' 구간에 오르지 않도록 75점 상한 */
  if (r.pending) {
    let score = 55;
    const reasons = [];
    (r.certs || []).forEach((c) => { score += CERTS[c].weight; });
    if (r.info && r.info.tel) score += 2;
    if (r.info && r.info.addr) score += 2;
    if ((r.certs || []).length) reasons.push("공공 인증 " + r.certs.length + "종 확인");
    reasons.push("메뉴 안심정보 등록 대기 - 기본정보 기반 점수예요");
    return { score: Math.min(score, 75), conflict: [], reasons, pending: true };
  }
  const conflict = r.menus.filter((m) => m.allergens.some((a) => allergens.includes(a)));
  let score = 55 + r.features.length * 6 + (r.menus.length - conflict.length) * 4;
  const reasons = [];
  if (conflict.length === 0 && allergens.length > 0) reasons.push("전 메뉴가 내 알러지와 무관해요");
  if (diseases.includes("hypertension")) {
    score -= r.menus.filter((m) => m.sodium === "높음").length * 7;
    if (r.features.find((f) => f.includes("저염"))) { score += 8; reasons.push("저염 조리에 대응할 수 있어요"); }
  }
  if (diseases.includes("diabetes")) {
    score += r.menus.filter((m) => m.sugar === "낮음").length * 2;
    if (r.features.some((f) => f.includes("당") || f.includes("혈당"))) reasons.push("혈당 친화 메뉴가 있어요");
  }
  if (diseases.includes("lipid")) {
    score -= r.menus.filter((m) => m.name.includes("튀김")).length * 6;
    if (r.features.some((f) => f.includes("구이"))) { score += 6; reasons.push("튀김 대신 구이 위주예요"); }
  }
  if (mobility === "barrier" && r.features.some((f) => f.includes("무장애"))) {
    score += 10; reasons.push("무장애 시설이 확인됐어요");
  }
  (r.certs || []).forEach((c) => { score += CERTS[c].weight; });
  if ((r.certs || []).length >= 2) reasons.push("공식 인증 " + r.certs.length + "종 보유");
  score = Math.max(35, Math.min(98, score - conflict.length * 10));
  return { score, conflict, reasons };
}

/* 보행 수준에 맞는 산책 코스만 고름
   - 거리를 아는 코스: 일정 한 칸(약 1시간 반)에 걸을 수 있는 거리까지만. '제한 없음'이 아니면 경사가 있는 코스도 제외
   - 거리를 모르는 곳: 무장애 확인 지점을 먼저. 산·오름일 수 있는 자연 명소는 다른 후보가 없을 때만 */
const WALK_MAX_KM = { free: 6, light: 4.5, barrier: 4.5 };
const walkKm = (w) => { const n = parseFloat(w.len); return Number.isNaN(n) ? null : n; };
const isHardWalk = (profile, w) =>
  (walkKm(w) != null && walkKm(w) > (WALK_MAX_KM[profile.mobility] || 4.5)) || (profile.mobility !== "free" && ["보통", "가파름"].includes(w.slope));
/* 거리도 접근성도 확인되지 않은 곳 (산·오름일 수 있음) */
const isVagueWalk = (w) => walkKm(w) == null && !w.barrierFree;

function easyWalks(profile, walks) {
  const ok = walks.filter((w) => !isHardWalk(profile, w) && (profile.mobility !== "barrier" || w.barrierFree));
  const known = ok.filter((w) => walkKm(w) != null).sort((a, b) => walkKm(a) - walkKm(b));
  const unknown = ok.filter((w) => walkKm(w) == null);
  const picked = [...known, ...unknown.filter((w) => w.barrierFree)];
  return picked.length ? picked : unknown;
}

function pickWalk(profile, walks) {
  const pool = easyWalks(profile, walks);
  if (profile.mobility !== "free") return pool[0];
  const known = pool.filter((w) => walkKm(w) != null);
  return known.length ? known[known.length - 1] : pool[0]; /* 잘 걷는 사람에겐 범위 안에서 긴 코스 */
}

/* 일정에 넣을 식당 - 알러지가 확인된 식당만. 2곳이 안 되면 전체에서 고르고 checked=false로 알림 */
function planFoods(scored) {
  const safe = scored.filter((r) => !r.safety.pending && r.safety.conflict.length === 0);
  return safe.length >= 2 ? { foods: safe, checked: true } : { foods: scored, checked: false };
}

/* 하루 풀코스 자동 생성 - 만성질환 페이스 원칙:
   하루 2~3곳 / 식사시간 고정(혈당) / 오후 휴식 슬롯 / 저강도 우선 */
function buildPlan(profile, scored, seed, wKey, pace, data) {
  const w = WEATHER[wKey];
  const { foods } = planFoods(scored);
  const mains = foods.filter((r) => r.cat !== "카페");
  if (!mains.length) return []; /* 실데이터 지역: 식당 로딩 전이면 일정 없음 */
  const lunch = mains[seed % mains.length];
  const dinnerPool = mains.filter((r) => r.id !== lunch.id);
  const dinner = dinnerPool[(seed + 1) % dinnerPool.length] || lunch;
  const cafes = foods.filter((r) => r.cat === "카페");
  const cafe = cafes.length ? cafes[seed % cafes.length] : null;
  const shortWalks = easyWalks(profile, data.walks);
  const morning = shortWalks.length ? shortWalks[seed % shortWalks.length] : null;
  const afterLunch = shortWalks.find((x) => x.id === lunch.walkId) || shortWalks.find((x) => x !== morning) || morning;
  const drivePool = data.drives.filter((d) => d.tags.includes(profile.mobility));
  const drive = data.drives.length
    ? (drivePool.length ? drivePool : data.drives)[seed % (drivePool.length || data.drives.length)]
    : null;
  const indoorA = data.indoor.length ? data.indoor[seed % data.indoor.length] : null;
  const indoorB = data.indoor.length ? data.indoor[(seed + 1) % data.indoor.length] : null;
  const foodSub = (r) => [r.area, "안심점수 " + r.safety.score + "점", r.safety.pending && "알러지 정보 미확인"].filter(Boolean).join(" · ");
  const sugarFree = cafe && [...cafe.features, ...cafe.menus.map((m) => m.name)].some((t) => t.includes("무설탕"));
  const phar = (data.infra && data.infra.pharmacies) || [];
  const nightPhar = phar.find((p) => p.night && p.open === "24시간"); /* 실데이터엔 운영시간이 없어 24시간으로 안내하지 않음 */

  /* 오전 슬롯: 날씨에 따라 야외 산책 <-> 실내 관람 (해당 데이터 없으면 슬롯 생략)
     실데이터 코스는 거리·시간이 없을 수 있어 있는 값만 이어붙임 */
  const walkSub = (x, extra) => [x.len, x.time, x.slope && "경사 " + x.slope, extra].filter(Boolean).join(" · ") || "거리·경사 확인 필요";
  /* 맞는 코스가 없거나 확인 안 된 곳뿐이면 실내로 (실내 자료도 없으면 확인 필요로 표시) */
  const useWalk = (x) => x && !(isVagueWalk(x) && profile.mobility !== "free" && indoorA);
  const noWalkNote = "보행 수준에 맞는 산책 코스가 확인되지 않아 실내로 잡았어요";
  const indoorSlot1 = indoorA && { time: "10:00", emoji: indoorA.emoji, title: "실내 관람 · " + indoorA.name, sub: indoorA.sub, note: w.tip || noWalkNote, bg: "#EAF3FF" };
  const indoorSlot3 = indoorB && { time: "12:40", emoji: indoorB.emoji, title: "실내 걷기 · " + indoorB.name, sub: indoorB.sub, note: "🩸 식후엔 실내에서라도 가볍게 걸어요", bg: "#EAF3FF" };
  const slot1 =
    w.outdoor === "all"
      ? (useWalk(morning) ? { time: "09:30", emoji: morning.emoji, title: (isVagueWalk(morning) ? "아침 산책 · " : "가벼운 아침 산책 · ") + morning.name, sub: walkSub(morning, morning.barrierFree ? "♿ 무장애" : null), note: data.infra && data.infra.toilets != null ? "🚻 코스 주변 공중화장실 표시됨" : null, bg: "#E9FAF4" } : indoorSlot1)
      : w.outdoor === "morning"
      ? (useWalk(morning) ? { time: "08:30", emoji: morning.emoji, title: "이른 아침 산책 · " + morning.name, sub: walkSub(morning, "폭염 전 이른 시간"), note: w.tip, bg: "#FFF4E8" } : indoorSlot1)
      : indoorSlot1;

  /* 식후 슬롯: 야외 불가 시 실내 걷기로 대체 */
  const slot3 =
    w.outdoor === "all"
      ? (useWalk(afterLunch) ? { time: "12:40", emoji: "🚶", title: "식후 산책 · " + afterLunch.name, sub: walkSub(afterLunch, afterLunch.barrierFree ? "♿ 무장애" : null), note: "🩸 식후 혈당 안정에 도움", bg: "#E9FAF4" } : indoorSlot3)
      : indoorSlot3;

  const pharNote = phar[0] ? " · 경로에 " + phar[0].name : "";
  const driveNote =
    wKey === "rain" ? "🌧️ 우천엔 차량 이동이 안전해요" + pharNote
    : wKey === "snow" || wKey === "sleet" ? "🌨️ 출발 전 도로 결빙 확인 - 무리한 운전은 피하세요" + pharNote
    : wKey === "heat" ? "❄️ 냉방 이동 - 차에서 수분 보충" + pharNote
    : phar[0] ? "💊 경로에 " + phar[0].name + " (" + phar[0].dist + ")" : null;

  let slots = [
    slot1,
    { time: "11:30", emoji: "🍽️", title: "점심 · " + lunch.name, sub: foodSub(lunch), note: "🚦 붐비는 12~13시를 피해 일찍 입장", bg: "#FFF4E8" },
    slot3,
    cafe
      ? { time: "14:30", emoji: "☕", title: "오후 휴식 · " + cafe.name, sub: [cafe.area, sugarFree ? "무설탕 메뉴 보유" : cafe.safety.pending && "메뉴·당 정보 미확인"].filter(Boolean).join(" · "), note: "😌 오후 휴식 슬롯 - 무리하지 않기", bg: "#F3EEFF" }
      : { time: "14:30", emoji: "😌", title: "오후 휴식", sub: "숙소 또는 가까운 카페에서 휴식", note: "오후 휴식 슬롯 - 무리하지 않기", bg: "#F3EEFF" },
    drive && { time: "15:30", emoji: drive.emoji, title: "드라이브 · " + drive.name, sub: drive.time + " · " + drive.stops.join(" → "), note: driveNote, bg: "#EAF3FF" },
    { time: "17:40", emoji: "🍚", title: "저녁 · " + dinner.name, sub: foodSub(dinner), note: "🚦 저녁 피크 전 입장 - 대기 부담 낮음", bg: "#FFF4E8" },
    { time: "19:30", emoji: "🌙", title: "복귀 및 휴식", sub: "하루 이동 총 2~3곳 - 무리 없는 페이스 완료", note: nightPhar ? "💊 야간 " + nightPhar.name + " 24시간 운영" : phar[0] ? "💊 가까운 약국 " + phar[0].name + " · 운영시간 전화 확인" : null, bg: "#F2F4F8" },
  ].filter(Boolean);
  /* 여행 스타일별 페이스 조정 */
  if (pace === "loose") {
    slots = slots.filter((s) => s.time !== "15:30"); /* 드라이브 제외 - 이동 최소화 */
    if (slot1) slots[0] = { ...slots[0], time: slots[0].time === "08:30" ? "09:30" : "10:30" };
    const rest = slots.find((s) => s.time === "14:30");
    if (rest) { rest.sub = "느긋하게 2시간 - 서두르지 않기"; rest.note = "🐢 루즈 모드 - 휴식이 일정의 절반"; }
    slots[slots.length - 1] = { ...slots[slots.length - 1], sub: "하루 2곳 · 이동 최소화 - 느긋한 페이스 완료" };
  }
  if (pace === "busy" && drive) {
    const extra = { time: "10:40", emoji: "📸", title: "명소 들르기 · " + drive.stops[0], sub: "가볍게 30분 - 사진 스팟", note: "⚡ 알차게 모드 - 질환 고려 하루 4곳 상한", bg: "#EAF3FF" };
    slots = slot1 ? [slots[0], extra, ...slots.slice(1)] : [extra, ...slots];
    slots[slots.length - 1] = { ...slots[slots.length - 1], sub: "알찬 하루 완료 - 그래도 무리 없는 상한 유지" };
  }
  return slots;
}

/* ---------- 공통 컴포넌트 ---------- */

/* 스쿼클 이모지 아이콘 (오늘의집/토스류) */
const Squircle = ({ emoji, size = 44, bg = C.bg }) => (
  <div style={{
    width: size, height: size, borderRadius: size * 0.32, background: bg,
    display: "flex", alignItems: "center", justifyContent: "center",
    fontSize: size * 0.5, flexShrink: 0,
  }}>
    {emoji}
  </div>
);

/* Lucide 아이콘 박스 (design.md: 이모지 대신 아이콘 카드) */
const IconBox = ({ Icon, tone = "g", size = 38 }) => {
  const tones = {
    g: { bg: C.gradSoft, fg: C.primary },
    r: { bg: C.dangerSoft, fg: C.danger },
    b: { bg: "#EDF5FC", fg: "#3B82F6" },
    y: { bg: "#FEF5E7", fg: C.warn },
  };
  const t = tones[tone] || tones.g;
  return (
    <div style={{
      width: size, height: size, borderRadius: size * 0.34, background: t.bg, color: t.fg,
      display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
    }}>
      <Icon size={size * 0.5} />
    </div>
  );
};

/* 안심점수 게이지 링 (마이크로 인터랙션 시그니처) */
const ScoreRing = ({ score, size = 56 }) => {
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const tone = score >= 80 ? C.safe : score >= 65 ? "#64748B" : C.danger;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.line} strokeWidth={5} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone} strokeWidth={5}
          strokeLinecap="round" strokeDasharray={circ}
          strokeDashoffset={circ * (1 - score / 100)}
          style={{ transition: "stroke-dashoffset .6s cubic-bezier(.22,1,.36,1)" }}
        />
      </svg>
      <div style={{
        position: "absolute", inset: 0, display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: "center",
      }}>
        <span style={{ fontSize: size * 0.32, fontWeight: 800, color: tone, lineHeight: 1 }}>{score}</span>
        <span style={{ fontSize: 8.5, fontWeight: 700, color: C.muted }}>안심</span>
      </div>
    </div>
  );
};

/* Chip - 선택 시 Primary(위험 항목은 Red), 미선택 시 흰 배경 + 테두리 (design.md) */
const Chip = ({ active, children, onClick, danger }) => (
  <button
    onClick={onClick}
    style={{
      fontFamily: FONT, fontSize: 14, fontWeight: 600, padding: "11px 17px",
      borderRadius: 999, cursor: "pointer", whiteSpace: "nowrap",
      border: "1px solid " + (active ? (danger ? C.danger : C.primary) : C.line),
      background: active ? (danger ? C.danger : C.primary) : C.card,
      color: active ? "#FFF" : C.ink,
      transition: "all .2s ease",
    }}
  >
    {children}
  </button>
);

const SourceBadge = ({ s }) => (
  <span style={{
    fontSize: 10, fontWeight: 700, color: SOURCES[s].color,
    background: SOURCES[s].color + "12", borderRadius: 7, padding: "3px 7px",
  }}>
    {SOURCES[s].label}
  </span>
);

const CertBadge = ({ c }) => (
  <span style={{
    fontSize: 11, fontWeight: 700, color: "#4A5361", background: "#FFFFFF",
    border: "1px solid " + C.line, borderRadius: 8, padding: "4px 8px",
    display: "inline-flex", alignItems: "center", gap: 3,
  }}>
    {CERTS[c].emoji} {CERTS[c].label}
  </span>
);

const Card = ({ children, style, onClick }) => (
  <div
    onClick={onClick}
    className="cr-card"
    style={{
      background: C.card, borderRadius: 24, padding: 24,
      border: "1px solid " + C.cardLine,
      boxShadow: C.shadow,
      cursor: onClick ? "pointer" : "default",
      ...style,
    }}
  >
    {children}
  </div>
);

const SectionTitle = ({ emoji, children, sub }) => (
  <div style={{ margin: "6px 2px 14px" }}>
    <div className="flex items-center gap-2">
      {emoji && (
        <span style={{
          width: 30, height: 30, borderRadius: 10, background: C.card,
          boxShadow: "0 1px 4px rgba(23,27,33,0.06)", flexShrink: 0,
          display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 15,
        }}>{emoji}</span>
      )}
      <span style={{ fontSize: 22, fontWeight: 700, color: C.ink, letterSpacing: "-0.02em" }}>{children}</span>
    </div>
    {sub && <div style={{ fontSize: 13, color: C.muted, marginTop: 7, lineHeight: 1.55 }}>{sub}</div>}
  </div>
);

/* 조회 공용: 공공 API가 잠시 막힌 경우에만 3초, 8초 뒤 다시 시도. 끝내 안 되면 마지막 응답(또는 null) */
async function getJson(url, alive = () => true, good = (d) => d.ok) {
  let last = null;
  for (const wait of [0, 3000, 8000]) {
    if (wait) await new Promise((done) => setTimeout(done, wait));
    if (!alive()) return last;
    try { last = (await (await fetch(url)).json()) || last; } catch (_) {}
    if (last && (good(last) || (!last.ok && last.reason !== "fetch-failed"))) return last;
  }
  return last;
}

/* 전화번호 칸에 번호가 여러 개면 첫 번호만 */
const firstTel = (s) => {
  const m = String(s || "").match(/\d{2,4}[)\-.\s]*\d{3,4}[\-.\s]*\d{4}|1\d{3}[\-\s]?\d{4}/);
  return m ? m[0].replace(/\D/g, "") : "";
};

/* ================= 메인 앱 ================= */
export default function CareRoadApp() {
  const wide = useIsWide();
  const [step, setStep] = useState("onboard");
  const [tab, setTab] = useState("home");
  const [profile, setProfile] = useState({
    name: "", subject: "self", diseases: ["diabetes", "hypertension"], allergens: ["새우", "게"], mobility: "light", pace: "normal",
  });
  const [region, setRegion] = useState(DEMO_REGIONS[0]);
  const [regionSheet, setRegionSheet] = useState(false);
  /* 지역 시트 2단계 상태: 시도 목록 -> 시군구 목록 */
  const [sidoList, setSidoList] = useState([]);
  const [sheetSido, setSheetSido] = useState(null);
  const [sigunguList, setSigunguList] = useState([]);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [opening, setOpening] = useState(null); /* 좌표를 확인 중인 시군구 이름 */
  const sheetReq = useRef(0); /* 늦게 온 이전 선택의 응답을 버리기 위한 번호 */
  /* 실데이터 지역용 라이브 데이터 (P2 단계별로 채워짐) */
  const [live, setLiveData] = useState({ restaurants: [], walks: [], drives: [], indoor: [], infra: null, loading: false, failed: false });
  const [catFilter, setCatFilter] = useState("전체");
  const [openId, setOpenId] = useState(null);
  const [openWalk, setOpenWalk] = useState(null);
  const [showMap, setShowMap] = useState(false);
  const [openDrive, setOpenDrive] = useState(null);
  const [safeOnly, setSafeOnly] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [sos, setSos] = useState(false);
  const [planSeed, setPlanSeed] = useState(0);
  const [dayIdx, setDayIdx] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const [comboName, setComboName] = useState(null);
  const [fc, setFc] = useState(() => makeForecast());
  const [pmGrade, setPmGrade] = useState(null); /* 오늘 측정값 (1~4), 못 받으면 null */
  const wKey = fc[dayIdx].w;

  const set = (k, v) => setProfile((p) => ({ ...p, [k]: v }));
  const toggleIn = (k, v) =>
    setProfile((p) => ({ ...p, [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v] }));

  /* 데모 지역은 내장 데이터, 그 외 전국 지역은 API 라이브 데이터 */
  const data = region.demo ? (REGION_DATA[region.name] || REGION_DATA["강릉"]) : live;
  const scored = useMemo(
    () => data.restaurants.map((r) => ({ ...r, safety: calcSafety(r, profile) })).sort((a, b) => b.safety.score - a.safety.score),
    [profile, data]
  );
  const topPick = scored[0];
  const recWalk = useMemo(() => {
    const x = pickWalk(profile, data.walks);
    return x && isVagueWalk(x) && profile.mobility !== "free" ? null : x; /* 확인 안 된 곳은 추천하지 않음 */
  }, [profile, data]);
  const recDrive = useMemo(() => data.drives.find((d) => d.tags.includes(profile.mobility)) || data.drives[0], [profile, data]);
  const plan = useMemo(() => buildPlan(profile, scored, planSeed, wKey, profile.pace, data), [profile, scored, planSeed, wKey, data]);
  const wx = WEATHER[wKey];
  const wKeyToday = fc[0].w;
  const wxToday = WEATHER[wKeyToday];
  const fcDay = fc[dayIdx];

  /* 화면 전환 시 스크롤 최상단으로 - 온보딩에서 내린 스크롤이 홈으로 이어지는 문제 방지 */
  useEffect(() => { window.scrollTo(0, 0); }, [step, tab]);

  /* 실시간 예보: 단기(D+0~3) + 중기(D+4~10) 중 실제로 받은 날만 채움
     - 지역이 바뀌면 이전 지역 예보가 남지 않게 오늘 날짜 기준으로 다시 시작 */
  useEffect(() => {
    let alive = true;
    setFc(makeForecast(Date.now()));
    setPmGrade(null);
    const q = new URLSearchParams({
      region: region.name, lat: String(region.lat || ""), lon: String(region.lon || ""),
      sido: region.sido || "", areaCode: String(region.areaCode || ""), sigungu: region.name,
    });
    getJson("/api/live?" + q.toString(), () => alive, (d) => d.ok && d.shortOk !== false)
      .then((d) => {
        if (!alive || !d?.ok || !d.days?.length) return;
        setPmGrade(d.pmGrade || null);
        setFc((prev) => prev.map((slot, i) => {
          const day = d.days.find((x) => x.offset === i);
          if (!day || slot.tier === "avg") return slot;
          return { ...slot, w: sceneOf(day), temp: day.temp || null, ready: true };
        }));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [region]);

  /* 실데이터 지역: TourAPI 식당(39) + 실내 문화시설(14) + 안심 인프라 + 산책·드라이브 로드
     - 전체 완료를 기다리지 않고 도착하는 순서대로 병합 표시 (식당이 오면 즉시 로딩 해제)
       -> 가장 느린 API(두루누비·연관관광지)가 첫 화면을 막지 않음 */
  useEffect(() => {
    if (region.demo) return;
    let alive = true;
    setLiveData({ restaurants: [], indoor: [], infra: null, walks: [], drives: [], loading: true, failed: false });
    const base = "/api/tour/list?areaCode=" + region.areaCode + "&sigunguCode=" + (region.sigunguCode || "");
    const j = (u) => getJson(u, () => alive);

    /* 1) 식당 (핵심) - 도착 즉시 표시 */
    j(base + "&contentTypeId=39&numOfRows=20").then((food) => {
      if (!alive) return;
      const restaurants = (food && food.ok ? food.list : []).map((it) => ({
        id: it.contentId, pending: true, verified: "crowd",
        name: it.name, lat: it.lat, lng: it.lng,
        cat: it.cat, area: region.name, dist: null, rating: null,
        sources: it.kakao ? ["tour", "kakao"] : ["tour"], kakaoUrl: it.kakaoUrl || null,
        certs: [], features: [], menus: [], walkId: null,
        info: { addr: it.addr, tel: it.tel, hours: null, closed: null, price: null },
      }));
      setLiveData((p) => ({ ...p, restaurants, loading: false, failed: !(food && food.ok) }));
    });

    /* 2) 실내 문화시설 */
    j(base + "&contentTypeId=14&numOfRows=8").then((culture) => {
      if (!alive) return;
      const indoor = (culture && culture.ok ? culture.list : []).slice(0, 5).map((it) => ({
        name: it.name, emoji: "🏛️", sub: "실내 문화시설 · 비·눈 대체 코스",
      }));
      setLiveData((p) => ({ ...p, indoor }));
    });

    /* 3) 안심 인프라 - 실패 시 error 플래그 (타지역 데모 데이터로 속이지 않음) */
    j("/api/infra?lat=" + region.lat + "&lon=" + region.lon).then((infraRes) => {
      if (!alive) return;
      const infra = infraRes && infraRes.ok
        ? { ...infraRes.infra }
        : { pharmacies: [], er: null, dialysis: null, toilets: null, error: true };
      setLiveData((p) => ({ ...p, infra }));
    });

    /* 4) 산책 / 5) 드라이브 - 실패 시 빈 배열 -> '준비 중' 유지 */
    j("/api/tour/walks?areaCode=" + region.areaCode + "&sigunguCode=" + (region.sigunguCode || "") +
      "&sigungu=" + encodeURIComponent(region.name) + "&sido=" + encodeURIComponent(region.sido || "")
    ).then((walksRes) => {
      if (!alive) return;
      setLiveData((p) => ({ ...p, walks: walksRes && walksRes.ok ? walksRes.walks : [] }));
    });
    j("/api/tour/drives?lat=" + region.lat + "&lon=" + region.lon).then((drivesRes) => {
      if (!alive) return;
      setLiveData((p) => ({ ...p, drives: drivesRes && drivesRes.ok ? drivesRes.drives : [] }));
    });

    return () => { alive = false; };
  }, [region]);

  /* 실데이터 식당 상세(영업시간·쉬는날·주차·메뉴) - 카드 펼침 시 1회 로드 */
  const [detailMap, setDetailMap] = useState({});
  const loadDetail = (r) => {
    if (!r.pending || (detailMap[r.id] && !detailMap[r.id].failed)) return;
    getJson("/api/tour/detail?contentId=" + r.id + "&contentTypeId=39")
      .then((d) => setDetailMap((m) => ({ ...m, [r.id]: d && d.ok ? d : { failed: true } }))); /* 실패하면 카드를 다시 열 때 재조회 */
  };

  /* ---------- 이웃 공유 안심정보 (P3, Supabase) ----------
     - Supabase 미설정이면 첫 응답에서 감지해 공유 UI 전체를 조용히 숨김
     - 크라우드 정보는 점수에 즉시 반영하지 않고 표시만 (동일 정보 2건 이상 = 교차 확인) */
  const [shareOn, setShareOn] = useState(true);
  const [shareMap, setShareMap] = useState({});
  const [shareModal, setShareModal] = useState(null);   /* 대상 식당 객체 */
  const emptyShareForm = { kind: "menu", menuName: "", allergens: [], sodium: "보통", sugar: "보통", value: "" };
  const [shareForm, setShareForm] = useState(emptyShareForm);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareDone, setShareDone] = useState(false);
  const [shareErr, setShareErr] = useState(null);

  /* 공유 데이터 키: 실데이터는 TourAPI contentId, 데모는 'demo-<id>' */
  const shareId = (r) => (r.pending ? String(r.id) : "demo-" + r.id);

  const loadShare = (r, force) => {
    if (!shareOn) return;
    const id = shareId(r);
    if (!force && shareMap[id]) return;
    fetch("/api/share/list?contentId=" + encodeURIComponent(id))
      .then((res) => res.json())
      .then((d) => {
        if (!d) return;
        if (!d.ok) { if (d.reason === "no-supabase") setShareOn(false); return; }
        setShareMap((m) => ({ ...m, [id]: d }));
      })
      .catch(() => {});
  };

  /* 제보 모달 열기 - 모달 상태 전체 리셋 (재오픈 잔재 방지) */
  const openShareModal = (r) => {
    setShareForm(emptyShareForm);
    setShareDone(false);
    setShareErr(null);
    setShareBusy(false);
    setShareModal(r);
  };

  const submitShare = () => {
    if (shareBusy || !shareModal) return;
    const r = shareModal;
    if (shareForm.kind === "menu" && !shareForm.menuName.trim()) { setShareErr("메뉴 이름을 입력해 주세요."); return; }
    if (shareForm.kind === "feature" && !shareForm.value.trim()) { setShareErr("배려 포인트 내용을 입력해 주세요."); return; }
    setShareBusy(true);
    setShareErr(null);
    fetch("/api/share/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contentId: shareId(r), placeName: r.name, region: region.full,
        kind: shareForm.kind, menuName: shareForm.menuName, allergens: shareForm.allergens,
        sodium: shareForm.sodium, sugar: shareForm.sugar, value: shareForm.value,
      }),
    })
      .then((res) => res.json())
      .then((d) => {
        if (d && d.ok) { setShareDone(true); loadShare(r, true); }
        else setShareErr("등록에 실패했어요. 잠시 후 다시 시도해 주세요.");
      })
      .catch(() => setShareErr("등록에 실패했어요. 잠시 후 다시 시도해 주세요."))
      .finally(() => setShareBusy(false));
  };

  /* 지역 시트: 시도 목록 로드 (최초 1회) */
  useEffect(() => {
    if (!regionSheet || sidoList.length) return;
    setSheetLoading(true);
    getJson("/api/tour/areas")
      .then((d) => { if (d?.ok) setSidoList(d.list); })
      .finally(() => setSheetLoading(false));
  }, [regionSheet, sidoList.length]);

  /* 지역 시트: 시도 선택 -> 시군구 목록 로드 */
  const openSido = (s) => {
    const req = ++sheetReq.current;
    const mine = () => req === sheetReq.current;
    setSheetSido(s);
    setSigunguList([]);
    setOpening(null);
    setSheetLoading(true);
    getJson("/api/tour/areas?areaCode=" + s.code, mine)
      .then((d) => { if (mine() && d?.ok) setSigunguList(d.list); })
      .finally(() => { if (mine()) setSheetLoading(false); });
  };

  /* 시군구 확정 -> 실데이터 지역으로 전환
     지오코딩(보통 0.2~0.3초)을 먼저 끝내고 region을 한 번만 변경
     -> 좌표 정밀화로 인한 전체 API 이중 호출 제거 (지역 변경 체감속도 개선) */
  const selectSigungu = async (sg) => {
    const req = ++sheetReq.current;
    const sido = SIDO_INFO[sheetSido.code] || {};
    const full = sg.name === sheetSido.name ? sg.name : sheetSido.name + " " + sg.name; /* 세종은 시군구가 없음 */
    setOpening(sg.name);
    let lat = sido.lat, lon = sido.lon;
    try {
      /* 4초 제한 - 지오코딩이 늦으면 시도 대표좌표로 바로 진행 */
      const opts = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? { signal: AbortSignal.timeout(4000) } : {};
      const d = await fetch("/api/local/geocode?query=" + encodeURIComponent(full), opts).then((r) => r.json());
      if (d && d.ok) { lat = d.lat; lon = d.lon; }
    } catch (_) {}
    if (req !== sheetReq.current) return; /* 그사이 다른 지역을 골랐거나 창을 닫음 */
    closeSheet();
    setOpenId(null); setCatFilter("전체");
    setRegion({
      name: sg.name, full, demo: false,
      areaCode: sheetSido.code, sigunguCode: sg.code,
      lat, lon, sido: sido.air || sheetSido.name,
    });
  };

  const closeSheet = () => { sheetReq.current++; setRegionSheet(false); setSheetSido(null); setSigunguList([]); setOpening(null); setSheetLoading(false); };

  /* 내비 경로 열기: 모바일이면 티맵 앱 딥링크 시도 -> 미설치 시 카카오맵 웹 폴백, PC는 카카오맵
     dest: { name, lat?, lng? } (좌표 없으면 카카오맵 검색으로) */
  const openNav = (dest) => {
    if (!dest || !dest.name) return;
    const hasCoord = dest.lat != null && dest.lng != null;
    const kakaoUrl = hasCoord
      ? "https://map.kakao.com/link/to/" + encodeURIComponent(dest.name) + "," + dest.lat + "," + dest.lng
      : "https://map.kakao.com/link/search/" + encodeURIComponent(dest.name);
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile && hasCoord) {
      /* 티맵 앱 전환 시도 - 1.5초 내 화면 전환이 없으면(미설치) 카카오맵으로 폴백 */
      const timer = setTimeout(() => { window.location.href = kakaoUrl; }, 1500);
      const cancel = () => { if (document.hidden) clearTimeout(timer); };
      document.addEventListener("visibilitychange", cancel, { once: true });
      window.location.href =
        "tmap://route?goalname=" + encodeURIComponent(dest.name) + "&goalx=" + dest.lng + "&goaly=" + dest.lat;
    } else {
      window.open(kakaoUrl, "_blank");
    }
  };

  const drawPlan = () => {
    if (drawing) return;
    setDrawing(true);
    setTimeout(() => {
      const n = planSeed + 1 + Math.floor(Math.random() * 3);
      setPlanSeed(n);
      setComboName(COMBO_NAMES[n % COMBO_NAMES.length]);
      setDrawing(false);
    }, 1100);
  };

  const foodList = useMemo(() => {
    let r = scored;
    if (catFilter !== "전체") r = r.filter((x) => x.cat === catFilter);
    if (safeOnly) r = r.filter((x) => !x.safety.pending && x.safety.conflict.length === 0); /* 미확인 식당은 안심으로 보지 않음 */
    return r;
  }, [scored, catFilter, safeOnly]);

  const displayName = profile.name.trim() || "여행자";

  /* ---------- 온보딩 ---------- */
  if (step === "onboard") {
    return (
      <div style={{ fontFamily: FONT, background: C.bg, minHeight: "100vh", color: C.ink, letterSpacing: "-0.01em" }}>
        <div style={{ maxWidth: wide ? 640 : 420, margin: "0 auto", padding: "36px 20px 130px" }}>
          <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: "0.13em", color: C.ink }}>
            CARE<span style={{ color: C.primary }}>ROAD</span>
          </div>
          {/* Hero (design.md) - 산·해 일러스트 + 신뢰 배지 + 큰 타이포 */}
          <div style={{ position: "relative", overflow: "hidden" }}>
            <div style={{
              position: "absolute", right: -6, top: 12, width: 120, height: 120, borderRadius: 40,
              background: "linear-gradient(145deg, rgba(31,138,112,0.10), transparent 70%)",
              display: "flex", alignItems: "center", justifyContent: "center", color: C.primary, pointerEvents: "none",
            }}>
              <svg width="72" height="72" viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="17.5" cy="6" r="2.6" fill="#FBC258" stroke="none" opacity=".9" />
                <path d="m8 5 4 8 3-3 5 13H2L8 5z" stroke="currentColor" strokeWidth="1.6" />
                <path d="M4.14 16.08c2.62-1.57 5.24-1.43 7.86.42 2.74 1.94 5.49 2 8.23.19" stroke="currentColor" strokeWidth="1.6" />
              </svg>
            </div>
            <div className="flex items-center gap-1.5" style={{
              display: "inline-flex", background: C.gradSoft, color: C.primary,
              fontSize: 13, fontWeight: 700, borderRadius: 999, padding: "8px 15px", margin: "22px 0 14px",
            }}>
              <ShieldCheck size={14} /> 만성질환자 안심 여행 파트너
            </div>
            <h1 style={{ fontSize: 38, fontWeight: 700, lineHeight: 1.25, margin: "0 0 12px", letterSpacing: "-0.03em" }}>
              오늘도<br />안전한 여행
            </h1>
            <p style={{ fontSize: 16, color: C.muted, lineHeight: 1.7, marginBottom: 26 }}>
              건강 상태를 분석하여 당신에게<br />가장 편안한 여행을 추천합니다.
            </p>
          </div>

          <Card style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>누구를 위한 프로필인가요?</div>
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>가족을 선택하면 보호자 모드로 함께 준비해요</div>
            <div className="flex flex-wrap gap-2" style={{ marginBottom: 18 }}>
              {SUBJECTS.map((s) => (
                <Chip key={s.id} active={profile.subject === s.id} onClick={() => set("subject", s.id)}>
                  {s.emoji} {s.label}
                </Chip>
              ))}
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>닉네임</div>
            <input
              value={profile.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder="예: 홍길동"
              style={{
                width: "100%", boxSizing: "border-box", fontFamily: FONT, fontSize: 15,
                height: 56, padding: "0 18px", borderRadius: 16, border: "1px solid " + C.line,
                outline: "none", background: C.card,
              }}
            />
          </Card>

          <Card style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 12 }}>관리 중인 질환</div>
            <div className="flex flex-wrap gap-2">
              {DISEASES.map((d) => (
                <Chip key={d.id} active={profile.diseases.includes(d.id)} onClick={() => toggleIn("diseases", d.id)}>
                  {d.emoji} {d.label}
                </Chip>
              ))}
            </div>
          </Card>

          <Card style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>알러지</div>
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>식약처 고시 알레르기 유발물질 19종 기준</div>
            {ALLERGEN_GROUPS.map((g) => (
              <div key={g.group} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: C.muted, marginBottom: 8 }}>{g.group}</div>
                <div className="flex flex-wrap gap-2">
                  {g.items.map((a) => (
                    <Chip key={a} danger active={profile.allergens.includes(a)} onClick={() => toggleIn("allergens", a)}>
                      {a}
                    </Chip>
                  ))}
                </div>
              </div>
            ))}
          </Card>

          <Card style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 12 }}>보행 수준</div>
            <div className="flex flex-wrap gap-2">
              {MOBILITY.map((m) => (
                <Chip key={m.id} active={profile.mobility === m.id} onClick={() => set("mobility", m.id)}>
                  {m.emoji} {m.label}
                </Chip>
              ))}
            </div>
            <div style={{ fontSize: 11.5, color: C.muted, marginTop: 10 }}>
              {MOBILITY.find((m) => m.id === profile.mobility)?.desc}
            </div>
          </Card>

          <Card>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>여행 스타일</div>
            <div style={{ fontSize: 12, color: C.muted, marginBottom: 12 }}>일정의 밀도를 결정해요</div>
            <div className="flex flex-wrap gap-2">
              {PACES.map((p) => (
                <Chip key={p.id} active={profile.pace === p.id} onClick={() => set("pace", p.id)}>
                  {p.emoji} {p.label}
                </Chip>
              ))}
            </div>
            <div style={{ fontSize: 11.5, color: C.muted, marginTop: 10 }}>
              {PACES.find((p) => p.id === profile.pace)?.desc}
            </div>
          </Card>

          {/* 글래스 하단 CTA */}
          <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, ...GLASS, borderTop: "1px solid rgba(255,255,255,0.5)" }}>
            <div style={{ maxWidth: wide ? 640 : 420, margin: "0 auto", padding: 14 }}>
              <button
                onClick={() => { setStep("app"); setTab("home"); }}
                style={{
                  width: "100%", height: 52, borderRadius: 18, border: "none",
                  background: C.primary, color: "#FFF", fontFamily: FONT, fontSize: 16, fontWeight: 600,
                  cursor: "pointer", boxShadow: "0 8px 22px rgba(31,138,112,0.25)",
                }}
              >
                건강 프로필 만들기 →
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- 메인 ---------- */
  return (
    <div style={{ fontFamily: FONT, background: C.bg, minHeight: "100vh", color: C.ink, letterSpacing: "-0.01em" }}>
      <div style={{ maxWidth: wide ? 1160 : 420, margin: "0 auto", paddingBottom: wide ? 48 : 100 }}>

        {/* 글래스 헤더 - 72px sticky blur (design.md) */}
        <div style={{ position: "sticky", top: 0, zIndex: 10, ...GLASS, borderBottom: "1px solid " + C.cardLine }}>
          <div className="flex items-center justify-between" style={{ padding: "12px 20px", minHeight: 72, gap: 10 }}>
            {/* 좌측: 브랜드 + 지역 - 긴 지역명은 말줄임 처리 (우측 버튼 밀림 방지) */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: "0.13em", color: C.ink }}>
                CARE<span style={{ color: C.primary }}>ROAD</span>
              </div>
              <button
                onClick={() => setRegionSheet(true)}
                className="flex items-center gap-1"
                style={{ fontSize: 12, fontWeight: 700, color: C.ink, marginTop: 1, background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: FONT, maxWidth: "100%" }}
              >
                <MapPin size={11} color={C.primary} style={{ flexShrink: 0 }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{region.full} · 5km</span>
                <ChevronDown size={11} color={C.muted} style={{ flexShrink: 0 }} />
              </button>
            </div>
            {/* 데스크톱: 탭 내비를 헤더로 이동 */}
            {wide && (
              <div className="flex items-center gap-1" style={{ flexShrink: 0 }}>
                {NAV_TABS.map(({ id, label, Icon }) => {
                  const on = tab === id;
                  return (
                    <button
                      key={id}
                      onClick={() => setTab(id)}
                      className="flex items-center gap-1.5"
                      style={{
                        fontFamily: FONT, fontSize: 13.5, fontWeight: 800,
                        color: on ? C.primary : C.muted,
                        background: on ? C.gradSoft : "transparent",
                        border: "none", borderRadius: 999, padding: "9px 16px", cursor: "pointer",
                        transition: "all .18s cubic-bezier(.22,1,.36,1)",
                      }}
                    >
                      <Icon size={15} strokeWidth={on ? 2.4 : 2} /> {label}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex items-center gap-2" style={{ flexShrink: 0 }}>
              <button
                onClick={() => setSos(true)}
                className="flex items-center gap-1"
                style={{
                  fontSize: 12.5, fontWeight: 800, color: "#FFF", background: C.danger,
                  border: "none", borderRadius: 999, padding: "8px 13px", cursor: "pointer",
                  fontFamily: FONT, boxShadow: "0 4px 12px rgba(239,68,68,0.28)", whiteSpace: "nowrap",
                }}
              >
                <Siren size={13} /> SOS
              </button>
              <button
                onClick={() => setStep("onboard")}
                className="flex items-center gap-1"
                style={{
                  fontSize: 12.5, fontWeight: 700, color: C.ink, background: C.card,
                  border: "1px solid " + C.line, borderRadius: 999, padding: "8px 13px", cursor: "pointer",
                  fontFamily: FONT, whiteSpace: "nowrap",
                }}
              >
                <User size={13} color={C.primary} /> 내 정보
              </button>
            </div>
          </div>
        </div>

        {/* ---------- 홈 ---------- */}
        {tab === "home" && (
          <div style={{ padding: "18px 20px 0" }}>
            <h2 style={{ fontSize: wide ? 31 : 25, fontWeight: 800, margin: "2px 2px 4px", lineHeight: 1.32, letterSpacing: "-0.03em" }}>
              {profile.subject === "self"
                ? <>{displayName}님, 오늘도<br />안심하고 떠나볼까요?</>
                : <>{displayName}님, {SUBJECTS.find((s) => s.id === profile.subject)?.label}과<br />함께 안심 여행 떠나요</>}
            </h2>
            {/* 스토리 ①: 내 건강 정보 */}
            <div style={{ fontSize: 12.5, fontWeight: 800, color: C.primary, margin: "14px 2px 7px" }}>① 내 건강 프로필</div>
            <div className="flex flex-wrap gap-1.5" style={{ margin: "0 2px 16px" }}>
              {profile.subject !== "self" && (
                <span style={{ fontSize: 12, fontWeight: 700, color: C.primary, background: C.gradSoft, borderRadius: 999, padding: "5px 11px" }}>
                  👪 {SUBJECTS.find((s) => s.id === profile.subject)?.label} 프로필 · 보호자 모드
                </span>
              )}
              {profile.diseases.map((d) => {
                const info = DISEASES.find((x) => x.id === d);
                return (
                  <span key={d} style={{ fontSize: 12, fontWeight: 700, background: C.card, borderRadius: 999, padding: "5px 11px", boxShadow: "0 1px 4px rgba(25,31,40,0.05)" }}>
                    {info.emoji} {info.label}
                  </span>
                );
              })}
              {profile.allergens.length > 0 && (
                <span style={{ fontSize: 12, fontWeight: 700, color: C.danger, background: C.dangerSoft, borderRadius: 999, padding: "5px 11px" }}>
                  🚫 알러지 {profile.allergens.length}종
                </span>
              )}
              <span className="flex items-center gap-1" style={{ fontSize: 12, fontWeight: 700, color: TONE[wxToday.tone].fg, background: TONE[wxToday.tone].bg, borderRadius: 999, padding: "5px 11px" }}>
                {fc[0].ready ? [wxToday.emoji + " 오늘 " + wxToday.label, wKeyToday !== "dust" && pmGrade && "미세먼지 " + PM_LABEL[pmGrade], fc[0].temp].filter(Boolean).join(" · ") : "🌤 오늘 예보 준비 중"}
              </span>
            </div>

            {/* 스토리 ②: 어디로 떠날까 - 지역 선택을 홈 전면에 노출 */}
            <div style={{ fontSize: 12.5, fontWeight: 800, color: C.primary, margin: "0 2px 7px" }}>② 어디로 떠날까요?</div>
            <Card style={{ marginBottom: 18 }}>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3" style={{ minWidth: 0 }}>
                  <Squircle emoji="📍" bg={C.gradSoft} />
                  <div>
                    <div style={{ fontSize: 16.5, fontWeight: 800 }}>{region.full}</div>
                    <div style={{ fontSize: 11.5, color: C.muted, marginTop: 2 }}>
                      {region.demo ? "데모 데이터 지역 · 전 기능 체험" : "TourAPI 실데이터 지역"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {DEMO_REGIONS.map((r) => (
                    <Chip
                      key={r.name}
                      active={region.demo && region.name === r.name}
                      onClick={() => { setRegion(r); setOpenId(null); setCatFilter("전체"); }}
                    >
                      {r.name}
                    </Chip>
                  ))}
                  <button
                    onClick={() => setRegionSheet(true)}
                    style={{
                      fontFamily: FONT, fontSize: 14, fontWeight: 600, padding: "11px 17px",
                      borderRadius: 999, border: "none", cursor: "pointer", whiteSpace: "nowrap",
                      background: C.primary, color: "#FFF", boxShadow: "0 4px 12px rgba(31,138,112,0.22)",
                    }}
                  >
                    전국에서 찾기
                  </button>
                </div>
              </div>
            </Card>

            {/* 스토리 ③: 어떻게 즐길까 - 데스크톱: 좌(히어로·추천) / 우(안심 인프라) 2컬럼 */}
            <div style={{ fontSize: 12.5, fontWeight: 800, color: C.primary, margin: "0 2px 7px" }}>③ 오늘은 이렇게 즐겨보세요</div>
            <div style={wide ? { display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 22, alignItems: "start" } : undefined}>
            <div>
            {/* 히어로: 오늘의 안심 맛집 - 프리미엄 추천 카드 (사진 영역 + 플로팅 점수, design.md) */}
            {topPick && (
            <div className="cr-card" style={{
              background: C.card, borderRadius: 24, overflow: "hidden",
              border: "1px solid " + C.cardLine, boxShadow: C.shadow, marginBottom: 14,
            }}>
              <div style={{
                position: "relative", height: 172,
                background: "radial-gradient(110px 70px at 78% 24%, rgba(255,255,255,.4), transparent 60%), " + C.grad,
              }}>
                <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, transparent 46%, rgba(15,60,48,.34))" }} />
                <div className="flex items-center gap-1.5" style={{
                  position: "absolute", left: 20, top: 16, color: "#FFF", fontSize: 12.5, fontWeight: 700,
                  background: "rgba(255,255,255,0.18)", backdropFilter: "blur(8px)", borderRadius: 999, padding: "7px 13px",
                }}>
                  <Sparkles size={13} /> 오늘의 안심 맛집
                </div>
                <div style={{
                  position: "absolute", right: 16, top: 14, width: 62, height: 62, borderRadius: 20,
                  background: "rgba(255,255,255,0.94)", backdropFilter: "blur(8px)",
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
                }}>
                  <div style={{ fontSize: 22, fontWeight: 800, color: C.primary, lineHeight: 1 }}>{topPick.safety.score}</div>
                  <div style={{ fontSize: 9.5, fontWeight: 700, color: C.muted, marginTop: 3 }}>안심점수</div>
                </div>
                <div style={{ position: "absolute", left: 20, bottom: 14, right: 92, color: "#FFF" }}>
                  <div style={{ fontSize: 21, fontWeight: 700, letterSpacing: "-0.02em" }}>{topPick.name}</div>
                  <div style={{ fontSize: 13, opacity: 0.88, marginTop: 2 }}>
                    {[topPick.cat, topPick.area, topPick.dist].filter(Boolean).join(" · ")}
                  </div>
                </div>
              </div>
              <div style={{ padding: "18px 20px 20px" }}>
                <div className="flex flex-wrap gap-1.5" style={{ marginBottom: 12 }}>
                  {(topPick.certs || []).map((c) => (
                    <span key={c} style={{ fontSize: 12, fontWeight: 700, color: C.primary, background: C.gradSoft, borderRadius: 999, padding: "7px 12px" }}>
                      {CERTS[c].label}
                    </span>
                  ))}
                  {topPick.safety.reasons.slice(0, 2).map((r) => (
                    <span key={r} className="flex items-center gap-1" style={{ fontSize: 12, fontWeight: 700, color: C.primary, background: C.gradSoft, borderRadius: 999, padding: "7px 12px" }}>
                      <CheckCircle2 size={12} /> {r}
                    </span>
                  ))}
                </div>
                <button
                  onClick={() => { setTab("food"); setCatFilter("전체"); setSafeOnly(false); setOpenId(topPick.id); loadDetail(topPick); loadShare(topPick); }}
                  style={{
                    width: "100%", height: 52, borderRadius: 18, border: "none",
                    background: C.primary, color: "#FFF",
                    fontFamily: FONT, fontSize: 15, fontWeight: 600, cursor: "pointer",
                  }}
                >
                  {topPick.safety.pending ? "식당 기본정보 확인하기" : "메뉴별 알러지 확인하기"}
                </button>
              </div>
            </div>
            )}
            {!topPick && (
              <Card style={{ marginBottom: 14, textAlign: "center", padding: "28px 18px" }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: C.ink }}>
                  {live.loading ? "이 지역 식당을 불러오는 중..." : live.failed ? "식당 정보를 받지 못했어요" : "이 지역 식당 데이터를 준비 중이에요"}
                </div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 5 }}>{live.failed ? "잠시 뒤 지역을 다시 선택해 주세요" : "TourAPI 실데이터 연동 지역"}</div>
              </Card>
            )}

            {/* 맞춤 추천 배너 */}
            <Card style={{ marginBottom: 14 }} onClick={() => setTab("plan")}>
              <div className="flex items-center gap-3">
                <Squircle emoji="🗓️" bg={C.gradSoft} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: C.primary, marginBottom: 2 }}>맞춤 추천</div>
                  <div style={{ fontSize: 15.5, fontWeight: 800 }}>오늘 하루 일정, 자동으로 짜드려요</div>
                  <div style={{ fontSize: 12.5, color: C.muted, marginTop: 2 }}>아침 산책부터 저녁까지 · 무리 없는 페이스</div>
                </div>
                <ChevronRight size={18} color={C.muted} />
              </div>
            </Card>

            {/* 식후 산책 */}
            {recWalk && (
            <Card style={{ marginBottom: 14 }} onClick={() => setTab("walk")}>
              <div className="flex items-center gap-3">
                <Squircle emoji={recWalk.emoji} bg={C.safeSoft} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: C.safe, marginBottom: 2 }}>식후 산책 추천</div>
                  <div style={{ fontSize: 15.5, fontWeight: 800 }}>{recWalk.name}</div>
                  <div style={{ fontSize: 12.5, color: C.muted, marginTop: 2 }}>
                    {[recWalk.len, recWalk.time, recWalk.slope && "경사 " + recWalk.slope, recWalk.barrierFree && "♿ 무장애"].filter(Boolean).join(" · ") || "거리·경사 확인 필요"}
                  </div>
                </div>
                <ChevronRight size={18} color={C.muted} />
              </div>
            </Card>
            )}

            {/* 드라이브 */}
            {recDrive && (
            <Card onClick={() => setTab("drive")}>
              <div className="flex items-center gap-3">
                <Squircle emoji={recDrive.emoji} bg={C.gradSoft} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: C.primary, marginBottom: 2 }}>무리 없는 드라이브</div>
                  <div style={{ fontSize: 15.5, fontWeight: 800 }}>{recDrive.name}</div>
                  <div style={{ fontSize: 12.5, color: C.muted, marginTop: 2 }}>{recDrive.time}</div>
                </div>
                <ChevronRight size={18} color={C.muted} />
              </div>
            </Card>
            )}
            </div>

            {/* 안심 인프라 - 데스크톱에선 우측 사이드 컬럼 (제목을 카드 안에 넣어 히어로와 상단 정렬) */}
            <div style={{ marginTop: wide ? 0 : 24 }}>
            {!data.infra && (
              <Card style={{ textAlign: "center", padding: "26px 18px" }}>
                <div style={{ fontSize: 15.5, fontWeight: 800, letterSpacing: "-0.02em" }}>내 주변 안심 인프라</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: C.ink, marginTop: 10 }}>지역 인프라 정보를 불러오는 중이에요</div>
                <div style={{ fontSize: 11.5, color: C.muted, marginTop: 4 }}>심평원 병원·약국 / E-Gen 응급의료 연동</div>
              </Card>
            )}
            {data.infra && (
            <Card>
              <div style={{ fontSize: 15.5, fontWeight: 800, letterSpacing: "-0.02em", marginBottom: 8 }}>내 주변 안심 인프라</div>
              {data.infra.error && (
                <div style={{ fontSize: 12.5, color: C.muted, padding: "6px 0", lineHeight: 1.6 }}>
                  이 지역 인프라 정보를 불러오지 못했어요.<br />잠시 후 다시 시도해 주세요.
                </div>
              )}
              {data.infra.pharmacies.map((p) => (
                <div key={p.name} className="flex items-center gap-3" style={{ padding: "7px 0" }}>
                  <IconBox Icon={Pill} tone="g" />
                  <div style={{ flex: 1 }}>
                    <span style={{ fontSize: 14, fontWeight: 700 }}>{p.name}</span>
                    <span style={{ fontSize: 12, color: C.muted, marginLeft: 6 }}>{p.dist}</span>
                  </div>
                  <span style={{
                    fontSize: 11, fontWeight: 800, borderRadius: 8, padding: "4px 8px",
                    color: p.night ? C.safe : C.muted, background: p.night ? C.safeSoft : C.bg,
                  }}>
                    {p.open || "운영시간 전화 확인"}
                  </span>
                </div>
              ))}
              {data.infra.er && (
              <div className="flex items-center gap-3" style={{ padding: "7px 0" }}>
                <IconBox Icon={Cross} tone="r" />
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{data.infra.er.name}</span>
                  <span style={{ fontSize: 12, color: C.muted, marginLeft: 6 }}>{data.infra.er.dist}</span>
                </div>
                <span style={{ fontSize: 11, fontWeight: 800, color: C.danger, background: C.dangerSoft, borderRadius: 8, padding: "4px 8px" }}>{data.infra.er.open}</span>
              </div>
              )}
              {profile.diseases.includes("kidney") && data.infra.dialysis && (
                <div className="flex items-center gap-3" style={{ padding: "7px 0" }}>
                  <IconBox Icon={Stethoscope} tone="b" />
                  <div style={{ flex: 1 }}>
                    <span style={{ fontSize: 14, fontWeight: 700 }}>{data.infra.dialysis.name}</span>
                    <span style={{ fontSize: 12, color: C.muted, marginLeft: 6 }}>{data.infra.dialysis.dist}</span>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 800, color: C.primary, background: "#EAF3FF", borderRadius: 8, padding: "4px 8px", whiteSpace: "nowrap", flexShrink: 0 }}>{region.demo ? "여행투석" : "투석 여부 전화 확인"}</span>
                </div>
              )}
              {data.infra.toilets != null && (
              <div className="flex items-center gap-3" style={{ padding: "7px 0" }}>
                <IconBox Icon={MapPin} tone="y" />
                <div style={{ flex: 1, fontSize: 13, fontWeight: 600, color: C.ink }}>
                  반경 5km 공중화장실 <b>{data.infra.toilets}곳</b>
                  <div style={{ fontSize: 11.5, color: C.muted, marginTop: 1 }}>산책 · 드라이브 코스 위에 표시돼요</div>
                </div>
              </div>
              )}
              <div style={{ fontSize: 10.5, color: C.muted, marginTop: 8 }}>
                심평원 병원·약국 / E-Gen 응급의료 / 공중화장실 표준데이터{data.infra.pharmacies.some((p) => p.source === "kakao") || (profile.diseases.includes("kidney") && data.infra.dialysis?.source === "kakao") ? " / 카카오맵 병원·약국 검색" : ""} (전부 무료)
              </div>
            </Card>
            )}
            </div>
            </div>
          </div>
        )}

        {/* ---------- 맞춤 추천 (하루 일정) ---------- */}
        {tab === "plan" && (
          <div style={{ padding: "18px 20px 0", maxWidth: wide ? 760 : undefined, margin: wide ? "0 auto" : undefined }}>
            <SectionTitle emoji="🗓️" sub="내 건강 프로필에 맞춰 하루 일정을 자동으로 구성했어요.">
              {displayName}님의 오늘 추천
            </SectionTitle>

            {/* 날짜 선택 - 단기예보 연동 */}
            <div style={{ fontSize: 12, fontWeight: 800, color: C.muted, margin: "0 2px 8px" }}>언제 떠나세요? 예보에 맞춰 일정을 짜드려요</div>
            <div className="flex gap-2 overflow-x-auto" style={{ paddingBottom: 12 }}>
              {fc.map((f, i) => (
                <Chip key={i} active={dayIdx === i} onClick={() => setDayIdx(i)}>
                  {f.label ? f.label + " " : ""}{f.date} {f.ready ? WEATHER[f.w].emoji : "🌤?"}
                </Chip>
              ))}
            </div>

            {/* 여행 스타일 */}
            <div style={{ fontSize: 12, fontWeight: 800, color: C.muted, margin: "2px 2px 8px" }}>어떤 페이스로 다닐까요?</div>
            <div className="flex gap-2 overflow-x-auto" style={{ paddingBottom: 12 }}>
              {PACES.map((p) => (
                <Chip key={p.id} active={profile.pace === p.id} onClick={() => set("pace", p.id)}>
                  {p.emoji} {p.label}
                </Chip>
              ))}
            </div>

            {/* 선택 날짜의 예보 판단 (3단계 신뢰도) */}
            <div style={{ background: fcDay.ready ? TONE[wx.tone].bg : TIER_INFO.avg.bg, borderRadius: 16, padding: "13px 15px", marginBottom: 12 }}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5" style={{ fontSize: 13, fontWeight: 800, color: fcDay.ready ? TONE[wx.tone].fg : C.ink }}>
                  {/* 미세먼지는 오늘 측정값이라 오늘에만, 기온은 받은 값만 표시 */}
                  {fcDay.ready
                    ? [wx.emoji + " " + fcDay.date + " " + wx.label, dayIdx === 0 && wKey !== "dust" && pmGrade && "미세먼지 " + PM_LABEL[pmGrade], fcDay.temp].filter(Boolean).join(" · ")
                    : "🌤 " + (fcDay.date || fcDay.label) + (fcDay.tier === "avg" ? " 예보 확정 전" : " 예보 준비 중")}
                </div>
                <span style={{
                  fontSize: 10, fontWeight: 800, borderRadius: 7, padding: "3px 7px", flexShrink: 0,
                  color: fcDay.ready ? TIER_INFO[fcDay.tier].fg : TIER_INFO.avg.fg, background: "#FFFFFF",
                }}>
                  {fcDay.ready ? TIER_INFO[fcDay.tier].name : TIER_INFO.avg.name}
                </span>
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: C.ink, marginTop: 4, lineHeight: 1.5 }}>
                {fcDay.ready
                  ? (wKey === "sunny" && tempNum(fcDay.temp) != null && tempNum(fcDay.temp) <= 5
                      ? "야외 활동은 괜찮지만 쌀쌀해요 · 🧣 따뜻하게 입고 천천히 걸으세요"
                      : wx.banner + (wx.tip ? " · " + wx.tip : "")) +
                    (wKey === "dust" && profile.diseases.includes("resp") ? " · 🫁 호흡기 질환 등록자 - 이날 외출 비권고" : "")
                  : fcDay.tier === "avg"
                  ? "아직 예보가 나오지 않는 날이라, 맑은 날 기준으로 잠정 일정을 짰어요."
                  : "기상청 예보를 아직 받지 못해, 맑은 날 기준으로 잠정 일정을 짰어요."}
              </div>
              <div style={{ fontSize: 10.5, color: C.muted, marginTop: 6 }}>
                {fcDay.ready ? TIER_INFO[fcDay.tier].conf + " · 기상청 실시간 연동됨" : TIER_INFO.avg.conf}
              </div>
              {fcDay.tier !== "short" && (
                <div style={{ fontSize: 11.5, fontWeight: 700, color: C.primary, background: "#FFFFFF", borderRadius: 10, padding: "7px 10px", marginTop: 8 }}>
                  🔔 출발 3일 전부터 더 정확한 단기예보가 나와요. 그때 다시 열면 새 예보로 일정을 짜드려요
                </div>
              )}
            </div>

            {/* 페이스 원칙 (스타일별) */}
            <div style={{ background: C.gradSoft, borderRadius: 16, padding: "11px 15px", marginBottom: 14, fontSize: 12.5, fontWeight: 800, color: C.primary }}>
              {profile.pace === "loose" && "🐢 하루 2곳 · 이동 최소화 · 휴식 넉넉히 · 식사시간 고정"}
              {profile.pace === "normal" && "🚶 하루 2~3곳 · 식사시간 고정 · 오후 휴식 포함"}
              {profile.pace === "busy" && "⚡ 하루 최대 4곳 · 식사시간 고정 · 질환 고려 상한 적용"}
            </div>

            {/* 뽑기 결과 배너 */}
            {comboName && (
              <div style={{ background: C.grad, borderRadius: 16, padding: "13px 16px", marginBottom: 14, color: "#FFF", boxShadow: "0 8px 20px rgba(31,138,112,0.25)" }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, opacity: 0.9 }}>🎉 여행 뽑기 결과</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{comboName}</div>
              </div>
            )}

            {/* 타임라인 */}
            {plan.length === 0 && (
              <Card style={{ textAlign: "center", padding: "34px 18px" }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>
                  {live.loading ? "이 지역 데이터를 불러오는 중..." : "일정을 구성할 식당 데이터가 아직 없어요"}
                </div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 5 }}>식당 데이터가 준비되면 자동으로 일정이 구성돼요</div>
              </Card>
            )}
            <div>
              {plan.map((slot, i) => (
                <div key={slot.time} className="flex gap-3" style={{ position: "relative", paddingBottom: i < plan.length - 1 ? 16 : 0 }}>
                  {i < plan.length - 1 && (
                    <div style={{ position: "absolute", left: 21, top: 48, bottom: 0, width: 2, background: C.line }} />
                  )}
                  <Squircle emoji={slot.emoji} size={44} bg={slot.bg} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: C.primary, marginBottom: 4 }}>{slot.time}</div>
                    <Card style={{ padding: "13px 14px" }}>
                      <div style={{ fontSize: 14.5, fontWeight: 800, lineHeight: 1.4 }}>{slot.title}</div>
                      {slot.sub && <div style={{ fontSize: 12.5, color: C.muted, marginTop: 3, lineHeight: 1.4 }}>{slot.sub}</div>}
                      {slot.note && (
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: C.safe, background: C.safeSoft, borderRadius: 8, padding: "5px 9px", marginTop: 8, display: "inline-block" }}>
                          {slot.note}
                        </div>
                      )}
                    </Card>
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={drawPlan}
              disabled={drawing}
              style={{
                width: "100%", height: 52, marginTop: 18, borderRadius: 18, border: "none",
                background: C.primary, color: "#FFF", fontFamily: FONT, fontSize: 15.5, fontWeight: 600,
                cursor: "pointer", boxShadow: "0 8px 20px rgba(31,138,112,0.22)",
                opacity: drawing ? 0.7 : 1, transition: "transform .15s",
              }}
            >
              🎁 여행 뽑기 - 랜덤 조합 뽑아보기
            </button>
            <div style={{ fontSize: 11.5, color: C.muted, textAlign: "center", marginTop: 10, lineHeight: 1.5 }}>
              {planFoods(scored).checked ? "알러지 안심 식당만 배치" : region.demo ? "알러지 안심 식당이 부족해 다른 식당도 포함" : "식당 알러지 정보 미확인 - 방문 전 전화 확인"} · 보행 수준({MOBILITY.find((m) => m.id === profile.mobility)?.label}) 반영
            </div>
          </div>
        )}

        {/* ---------- 맛집 랭킹 ---------- */}
        {tab === "food" && (
          <div style={{ padding: "18px 20px 0" }}>
            <SectionTitle emoji="🏆" sub="내 건강 프로필 적합도 + 공식 인증 가점으로 산출한 순위예요.">
              안심 맛집 랭킹
            </SectionTitle>

            <div className="flex gap-2 overflow-x-auto" style={{ paddingBottom: 14 }}>
              {["전체", "한식", "중식", "일식", "양식", "카페"].map((c) => (
                <Chip key={c} active={catFilter === c} onClick={() => setCatFilter(c)}>
                  {c !== "전체" && CAT_EMOJI[c] + " "}{c}
                </Chip>
              ))}
              <Chip active={safeOnly} onClick={() => setSafeOnly(!safeOnly)}>🛡️ 알러지 안심만</Chip>
              <Chip active={showMap} onClick={() => setShowMap(!showMap)}>🗺️ 지도</Chip>
            </div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: C.muted, background: C.card, borderRadius: 12, padding: "8px 12px", marginBottom: 12, boxShadow: "0 1px 4px rgba(23,27,33,0.05)" }}>
              🚦 {(CONGESTION[region.name] || CONGESTION_DEFAULT).note}{CONGESTION[region.name] ? " · 데모 예시" : ""}
            </div>

            {showMap && (
              <div style={{ marginBottom: 14 }}>
                <MapView
                  center={[region.lat || 37.75, region.lon || 128.9]}
                  zoom={12}
                  height={300}
                  markers={foodList.filter((r) => r.lat).map((r) => ({
                    lat: r.lat, lng: r.lng, label: r.name,
                    sub: "안심점수 " + r.safety.score + "점 · " + r.cat,
                    color: r.safety.score >= 80 ? "#1F8A70" : r.safety.score >= 65 ? "#64748B" : "#EF4444",
                  }))}
                />
                <div style={{ fontSize: 10.5, color: C.muted, marginTop: 6, textAlign: "center" }}>
                  마커 색 = 안심점수 (초록 80+ · 짙은회색 65+ · 코랄 미만) · 지도: OpenStreetMap 무료
                </div>
              </div>
            )}

            <div
              className={wide ? undefined : "flex flex-col gap-3"}
              style={wide ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, alignItems: "start" } : undefined}
            >
              {foodList.map((r, idx) => {
                const open = openId === r.id;
                const { score, conflict } = r.safety;
                /* 실데이터 식당: TourAPI 상세(영업시간·쉬는날·주차·메뉴)와 병합 */
                const det = r.pending ? detailMap[r.id] : null;
                const info = r.info && {
                  ...r.info,
                  hours: r.info.hours || (det && det.hours),
                  closed: r.info.closed || (det && det.closed),
                  parking: det && det.parking,
                  tel: r.info.tel || (det && det.tel),
                };
                const st = visitStatus(info, region.name);
                return (
                  <Card key={r.id} onClick={() => { const next = open ? null : r.id; setOpenId(next); if (next) { loadDetail(r); loadShare(r); } }}>
                    <div className="flex items-center gap-3">
                      {/* 랭킹 번호 */}
                      <div style={{
                        fontSize: idx === 0 ? 22 : 16, fontWeight: 800, width: 28, textAlign: "center",
                        color: idx === 0 ? C.primary : idx <= 2 ? C.ink : C.muted, flexShrink: 0,
                      }}>
                        {idx + 1}
                      </div>
                      <Squircle emoji={catEmoji(r.cat)} size={46} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 16, fontWeight: 800 }}>{r.name}</div>
                        <div className="flex items-center gap-1.5" style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>
                          <span>{[r.area, r.dist].filter(Boolean).join(" · ")}</span>
                          {r.rating != null && (
                            <span className="flex items-center gap-0.5">
                              <Star size={10} fill={C.warn} color={C.warn} />{r.rating}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: 4, color: st.color }}>
                          {st.dot} {st.t}
                        </div>
                      </div>
                      <ScoreRing score={score} />
                    </div>

                    {/* 인증 배지 */}
                    {(r.certs || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5" style={{ marginTop: 12 }}>
                        {r.certs.map((c) => <CertBadge key={c} c={c} />)}
                      </div>
                    )}

                    {/* 알러지 상태 바 - 어떤 메뉴에 어떤 성분이 있는지까지 안내 */}
                    <div style={{
                      marginTop: 10, fontSize: 12.5, fontWeight: 700, borderRadius: 12, padding: "9px 12px",
                      color: r.pending ? C.warn : conflict.length ? C.danger : C.safe,
                      background: r.pending ? "#FEF5E7" : conflict.length ? C.dangerSoft : C.safeSoft,
                    }}>
                      <div className="flex items-center gap-1.5">
                        {r.pending
                          ? <><Info size={14} /> 안심정보 등록 대기 - 알러지 정보 미확인</>
                          : conflict.length
                          ? <><AlertTriangle size={14} /> 내 알러지 성분 포함 메뉴 {conflict.length}개</>
                          : <><ShieldCheck size={14} /> 전 메뉴 내 알러지 무관</>}
                        <ChevronDown size={14} style={{ marginLeft: "auto", flexShrink: 0, transform: open ? "rotate(180deg)" : "none", transition: "transform .25s" }} />
                      </div>
                      {conflict.length > 0 && (
                        <div style={{ fontSize: 11.5, fontWeight: 600, marginTop: 4, lineHeight: 1.55 }}>
                          {conflict.map((m) =>
                            m.name + " (" + m.allergens.filter((a) => profile.allergens.includes(a)).join(" · ") + ")"
                          ).join(", ")}
                        </div>
                      )}
                    </div>

                    {/* 펼침 상세 */}
                    {open && (
                      <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 14 }}>
                        {/* 기본 정보 - TourAPI detailCommon/detailIntro + 카카오 로컬 연동 지점 */}
                        {info && (
                          <div style={{ background: C.bg, borderRadius: 14, padding: "12px 13px", marginBottom: 12 }}>
                            {info.addr && (
                              <div className="flex items-start gap-2" style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.5 }}>
                                <MapPin size={13} color={C.muted} style={{ marginTop: 2, flexShrink: 0 }} />
                                <span>{info.addr}</span>
                              </div>
                            )}
                            {(info.hours || info.closed) && (
                              <div className="flex items-start gap-2" style={{ fontSize: 12.5, color: C.ink, marginTop: 6, lineHeight: 1.5 }}>
                                <Clock size={13} color={C.muted} style={{ marginTop: 2, flexShrink: 0 }} />
                                <span>
                                  {info.hours}
                                  {info.closed && <> {info.hours ? "· " : ""}<b style={{ color: C.danger, fontWeight: 700 }}>{info.closed}</b></>}
                                </span>
                              </div>
                            )}
                            {r.pending && !info.hours && !det && (
                              <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>영업시간·쉬는날 불러오는 중...</div>
                            )}
                            {r.pending && !info.hours && !info.closed && det && (
                              <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>{det.failed ? "영업시간 정보를 받지 못했어요" : "등록된 영업시간 정보가 없어요"} · 전화로 확인해 주세요</div>
                            )}
                            {info.parking && (
                              <div className="flex items-start gap-2" style={{ fontSize: 12.5, color: C.ink, marginTop: 6, lineHeight: 1.5 }}>
                                <Car size={13} color={C.muted} style={{ marginTop: 2, flexShrink: 0 }} />
                                <span>주차: {info.parking}</span>
                              </div>
                            )}
                            {info.price && (
                              <div className="flex items-center gap-2" style={{ fontSize: 12.5, color: C.ink, marginTop: 6 }}>
                                <span style={{ width: 13, textAlign: "center", color: C.muted, fontWeight: 700, flexShrink: 0 }}>₩</span>
                                <span>{info.price}</span>
                              </div>
                            )}
                            <div className="flex gap-2" style={{ marginTop: 11 }}>
                              <button
                                onClick={() => { if (firstTel(info.tel)) window.location.href = "tel:" + firstTel(info.tel); }}
                                className="flex-1 flex items-center justify-center gap-1"
                                style={{ height: 40, borderRadius: 12, border: "none", background: "#FFFFFF", fontFamily: FONT, fontSize: 12.5, fontWeight: 800, color: firstTel(info.tel) ? C.ink : C.muted, cursor: firstTel(info.tel) ? "pointer" : "default", boxShadow: "0 1px 4px rgba(23,27,33,0.06)" }}
                              >
                                <Phone size={13} color={C.primary} /> 전화
                              </button>
                              <button
                                onClick={() => window.open(r.kakaoUrl || "https://map.kakao.com/link/search/" + encodeURIComponent(r.name), "_blank")}
                                className="flex-1 flex items-center justify-center gap-1"
                                style={{ height: 40, borderRadius: 12, border: "none", background: "#FFFFFF", fontFamily: FONT, fontSize: 12.5, fontWeight: 800, color: "#B8860B", cursor: "pointer", boxShadow: "0 1px 4px rgba(23,27,33,0.06)" }}
                              >
                                <Navigation size={13} /> 카카오맵
                              </button>
                            </div>
                            <div style={{ fontSize: 10.5, color: C.muted, marginTop: 7, textAlign: "center" }}>
                              티맵 내비 연결 지원 · 전화로 알러지 문의 후 방문을 권해요
                            </div>
                          </div>
                        )}

                        <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>메뉴별 안심 정보</div>
                        {r.pending && (
                          <div style={{ background: "#FEF5E7", borderRadius: 14, padding: "12px 13px", marginBottom: 8 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 800, color: C.warn }}>안심정보 등록 대기</div>
                            <div style={{ fontSize: 12, color: C.ink, marginTop: 4, lineHeight: 1.6 }}>
                              메뉴별 알러지·나트륨·당 정보가 아직 등록되지 않았어요.
                              사장님 등록과 이용자 제보로 채워져요. 방문 전 전화로 알러지 문의를 권해요.
                            </div>
                            {det && det.menus && det.menus.length > 0 && (
                              <div className="flex flex-wrap gap-1.5" style={{ marginTop: 9 }}>
                                {det.menus.map((m) => (
                                  <span key={m} style={{ fontSize: 12, fontWeight: 700, color: C.ink, background: "#FFFFFF", borderRadius: 999, padding: "5px 11px" }}>
                                    {m} <span style={{ color: C.muted, fontWeight: 600 }}>· 미확인</span>
                                  </span>
                                ))}
                              </div>
                            )}
                            {det && det.firstMenu && (
                              <div style={{ fontSize: 11.5, color: C.muted, marginTop: 6 }}>대표 메뉴: {det.firstMenu} (TourAPI)</div>
                            )}
                          </div>
                        )}
                        <div className="flex flex-col gap-2">
                          {r.menus.map((m) => {
                            const hit = m.allergens.filter((a) => profile.allergens.includes(a));
                            return (
                              <div key={m.name} style={{
                                background: hit.length ? C.dangerSoft : C.bg,
                                borderRadius: 14, padding: "11px 13px",
                              }}>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-1" style={{ fontSize: 14, fontWeight: 700, color: hit.length ? C.danger : C.ink }}>
                                    {hit.length > 0 && <AlertTriangle size={13} />}{m.name}
                                  </span>
                                  <span style={{ fontSize: 11, fontWeight: 700, color: sodiumTone(m.sodium), flexShrink: 0 }}>
                                    나트륨 {m.sodium} · 당 {m.sugar}
                                  </span>
                                </div>
                                <div style={{ fontSize: 12, color: hit.length ? C.danger : C.muted, marginTop: 3 }}>
                                  {m.allergens.length
                                    ? "알러지: " + m.allergens.map((a) => (hit.includes(a) ? "⚠" + a : a)).join(", ")
                                    : "알러지 유발물질 없음"}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {r.features.length > 0 && (
                          <>
                            <div style={{ fontSize: 13.5, fontWeight: 800, margin: "12px 0 8px" }}>배려 포인트</div>
                            <div className="flex flex-wrap gap-1.5">
                              {r.features.map((f) => (
                                <span key={f} style={{ fontSize: 12, fontWeight: 700, color: C.safe, background: C.safeSoft, borderRadius: 999, padding: "5px 11px" }}>
                                  {f}
                                </span>
                              ))}
                            </div>
                          </>
                        )}

                        <div className="flex flex-wrap gap-1.5" style={{ marginTop: 12 }}>
                          {r.sources.filter((s) => SOURCES[s]).map((s) => <SourceBadge key={s} s={s} />)}
                          {r.verified === "owner" && (
                            <span style={{ fontSize: 10, fontWeight: 700, color: C.safe, background: C.safeSoft, borderRadius: 7, padding: "3px 7px" }}>
                              사장님 검증
                            </span>
                          )}
                        </div>

                        {/* 이웃 공유 안심정보 (P3) - 크라우드 제보, 2건 이상 일치 시 교차 확인 배지 */}
                        {shareOn && shareMap[shareId(r)] && shareMap[shareId(r)].total > 0 && (
                          <div style={{ marginTop: 12 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 800, marginBottom: 8 }}>
                              🤝 이웃이 공유한 안심정보 <span style={{ color: C.muted, fontWeight: 700 }}>{shareMap[shareId(r)].total}건</span>
                              {shareMap[shareId(r)].sample && (
                                <span style={{ fontSize: 10, fontWeight: 800, borderRadius: 6, padding: "2px 6px", marginLeft: 6, color: C.warn, background: "#FEF5E7" }}>
                                  예시 데이터
                                </span>
                              )}
                            </div>
                            <div className="flex flex-col gap-2">
                              {shareMap[shareId(r)].menus.map((m) => {
                                const hit = m.allergens.filter((a) => profile.allergens.includes(a));
                                return (
                                  <div key={m.name} style={{ background: hit.length ? C.dangerSoft : C.bg, borderRadius: 14, padding: "11px 13px" }}>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="flex items-center gap-1 flex-wrap" style={{ fontSize: 14, fontWeight: 700, color: hit.length ? C.danger : C.ink }}>
                                        {hit.length > 0 && <AlertTriangle size={13} />}{m.name}
                                        <span style={{
                                          fontSize: 10, fontWeight: 800, borderRadius: 6, padding: "2px 6px", marginLeft: 4,
                                          color: m.verified ? C.safe : C.warn, background: m.verified ? C.safeSoft : "#FEF5E7",
                                        }}>
                                          {m.verified ? "✓ 교차 확인 " + m.count + "건" : "제보 " + m.count + "건 · 확인 중"}
                                        </span>
                                      </span>
                                      <span style={{ fontSize: 11, fontWeight: 700, color: sodiumTone(m.sodium), flexShrink: 0 }}>
                                        나트륨 {m.sodium} · 당 {m.sugar}
                                      </span>
                                    </div>
                                    <div style={{ fontSize: 12, color: hit.length ? C.danger : C.muted, marginTop: 3 }}>
                                      {m.allergens.length
                                        ? "알러지: " + m.allergens.map((a) => (hit.includes(a) ? "⚠" + a : a)).join(", ")
                                        : "알러지 유발물질 없음 (제보 기준)"}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                            {shareMap[shareId(r)].features.length > 0 && (
                              <div className="flex flex-wrap gap-1.5" style={{ marginTop: 8 }}>
                                {shareMap[shareId(r)].features.map((f) => (
                                  <span key={f.value} style={{ fontSize: 12, fontWeight: 700, color: C.safe, background: C.safeSoft, borderRadius: 999, padding: "5px 11px" }}>
                                    {f.value}{f.count >= 2 ? " ✓" + f.count : ""}
                                  </span>
                                ))}
                              </div>
                            )}
                            <div style={{ fontSize: 10.5, color: C.muted, marginTop: 6 }}>
                              {shareMap[shareId(r)].sample
                                ? "데모 지역 체험용 예시 데이터가 포함돼 있어요. 실제 이용자 제보가 아니니 방문 전 식당에 직접 확인해 주세요."
                                : "이용자 공유 정보예요. 같은 정보가 2건 이상 모이면 교차 확인 표시가 붙고, 안심점수에는 검증 후 반영돼요."}
                            </div>
                          </div>
                        )}

                        {/* 4단계 정보 검증 체계 - "검증된 안심 식당" 근거 */}
                        <div style={{ marginTop: 12, background: C.bg, borderRadius: 14, padding: "11px 13px" }}>
                          <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 6 }}>이 정보, 어떻게 검증됐나요?</div>
                          <div style={{ fontSize: 11.5, color: "#4A5361", lineHeight: 1.8 }}>
                            {r.certs.length > 0 && <div>✓ 공식 인증 {r.certs.length}종 - 공공데이터 대조 완료</div>}
                            {r.pending && <div>✓ 기본정보(상호·주소·영업시간) - 한국관광공사 TourAPI 실데이터</div>}
                            <div>
                              {r.pending
                                ? "◌ 메뉴·알러지 정보 - 등록 대기 (사장님 등록 · 이용자 제보로 채워져요)"
                                : r.verified === "owner"
                                ? "✓ 메뉴·알러지 정보 - 사장님 직접 등록 (검증 배지)"
                                : "◌ 메뉴·알러지 정보 - 이용자 제보, 교차 검증 진행 중"}
                            </div>
                          </div>
                        </div>

                        {/* 안심정보 공유 (P3) - Supabase 미설정 시 숨김 */}
                        {shareOn && (
                          <button
                            onClick={() => openShareModal(r)}
                            className="flex items-center justify-center gap-1.5"
                            style={{
                              width: "100%", height: 46, marginTop: 14, borderRadius: 14,
                              border: "1.5px dashed " + C.primary, background: "#FFFFFF",
                              fontFamily: FONT, fontSize: 14, fontWeight: 800, color: C.primary, cursor: "pointer",
                            }}
                          >
                            🤝 이웃에게 안심정보 공유하기
                          </button>
                        )}

                        {data.walks.find((w) => w.id === r.walkId) && (
                        <button
                          onClick={() => setTab("walk")}
                          className="flex items-center justify-center gap-1.5"
                          style={{
                            width: "100%", height: 46, marginTop: 14, borderRadius: 14, border: "none",
                            background: C.gradSoft, fontFamily: FONT, fontSize: 14, fontWeight: 800,
                            color: C.primary, cursor: "pointer",
                          }}
                        >
                          🚶 식후 산책: {data.walks.find((w) => w.id === r.walkId)?.name} <ChevronRight size={14} />
                        </button>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
              {foodList.length === 0 && (
                <div style={{ textAlign: "center", padding: 40, color: C.muted, fontSize: 14 }}>
                  {!region.demo && live.loading
                    ? <>TourAPI에서 이 지역 식당을 불러오는 중...</>
                    : !region.demo && live.failed
                    ? <>식당 정보를 받지 못했어요.<br />잠시 뒤 지역을 다시 선택해 주세요.</>
                    : safeOnly && !region.demo
                    ? <>알러지 정보가 확인된 식당이 아직 없어요.<br />필터를 끄면 미확인 식당을 볼 수 있어요.</>
                    : <>조건에 맞는 식당이 없어요.<br />필터를 조정해 보세요.</>}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ---------- 산책 ---------- */}
        {tab === "walk" && (
          <div style={{ padding: "18px 20px 0" }}>
            <SectionTitle emoji="🚶" sub={"두루누비 GPX + 무장애 정보 기반 · 내 보행 수준(" + MOBILITY.find((m) => m.id === profile.mobility)?.label + ") 반영"}>
              식후 산책 코스
            </SectionTitle>
            {data.walks.length === 0 && (
              <Card style={{ textAlign: "center", padding: "34px 18px" }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>이 지역 산책 코스를 아직 받지 못했어요</div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 5, lineHeight: 1.6 }}>
                  잠시 뒤에도 비어 있으면 등록된 코스가 없는 지역이에요<br />강릉 · 경주 · 제주 데모 지역에서 체험할 수 있어요
                </div>
              </Card>
            )}
            {profile.mobility === "barrier" && data.walks.length > 0 && !data.walks.some((w) => w.barrierFree) && (
              <Card style={{ textAlign: "center", padding: "34px 18px" }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>무장애로 확인된 산책 코스가 아직 없어요</div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 5, lineHeight: 1.6 }}>추천 탭에서 실내 코스를 확인해 보세요</div>
              </Card>
            )}
            {wxToday.outdoor !== "all" && (
              <div style={{ background: TONE[wxToday.tone].bg, borderRadius: 14, padding: "11px 14px", marginBottom: 14, fontSize: 12.5, fontWeight: 700, color: TONE[wxToday.tone].fg, lineHeight: 1.5 }}>
                {wxToday.emoji} 오늘은 {wxToday.label} - 야외 산책보다 실내 걷기를 권해요. 추천 탭에서 실내 대체 코스를 확인하세요.
              </div>
            )}
            <div
              className={wide ? undefined : "flex flex-col gap-3"}
              style={wide ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, alignItems: "start" } : undefined}
            >
              {(profile.mobility === "barrier" ? data.walks.filter((w) => w.barrierFree) : data.walks)
                .slice().sort((a, b) => isHardWalk(profile, a) - isHardWalk(profile, b)) /* 무리한 코스는 뒤로 */
                .map((w) => {
                const wOpen = openWalk === w.id;
                return (
                <Card key={w.id} onClick={() => setOpenWalk(wOpen ? null : w.id)}>
                  <div className="flex items-center gap-3">
                    <Squircle emoji={w.emoji} bg={C.safeSoft} />
                    <div style={{ flex: 1 }}>
                      <div className="flex items-center gap-2">
                        <span style={{ fontSize: 15.5, fontWeight: 800 }}>{w.name}</span>
                        {w.barrierFree && (
                          <span style={{ fontSize: 10.5, fontWeight: 800, color: C.safe, background: C.safeSoft, borderRadius: 7, padding: "3px 7px" }}>♿ 무장애</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5" style={{ fontSize: 12.5, color: C.muted, marginTop: 3 }}>
                        {w.len && <span className="flex items-center gap-1"><Footprints size={12} />{w.len}</span>}
                        {w.time && <span className="flex items-center gap-1"><Clock size={12} />{w.time}</span>}
                        {w.slope && <span>경사 {w.slope}</span>}
                        {!w.len && !w.time && !w.slope && <span>{w.barrierFree ? "접근성 확인 지점" : "거리·경사 정보 없음"}</span>}
                      </div>
                    </div>
                    <ChevronDown size={16} color={C.muted} style={{ transform: wOpen ? "rotate(180deg)" : "none", transition: "transform .25s", flexShrink: 0 }} />
                  </div>
                  <p style={{ fontSize: 13, color: C.ink, margin: "10px 0 8px", lineHeight: 1.5 }}>{w.note}</p>
                  {isHardWalk(profile, w) && (
                    <p style={{ fontSize: 12.5, fontWeight: 700, color: "#B45309", margin: "0 0 8px" }}>⚠️ 내 보행 수준에는 길거나 경사가 있는 코스예요</p>
                  )}
                  <SourceBadge s={w.src} />

                  {wOpen && w.detail && (
                    <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 12, background: C.bg, borderRadius: 14, padding: "12px 13px" }}>
                      <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 8 }}>코스 정보</div>
                      {w.detail.start && (
                        <div className="flex items-start gap-2" style={{ fontSize: 12.5, color: C.ink, lineHeight: 1.5 }}>
                          <MapPin size={13} color={C.muted} style={{ marginTop: 2, flexShrink: 0 }} />
                          <span>시작: {w.detail.start}</span>
                        </div>
                      )}
                      {w.detail.lat && (
                        <div style={{ marginTop: 10 }}>
                          <MapView
                            center={[w.detail.lat, w.detail.lng]} zoom={15} height={170}
                            markers={[{ lat: w.detail.lat, lng: w.detail.lng, label: w.name, sub: w.len ? "시작점 · " + w.len : "위치" }]}
                          />
                        </div>
                      )}
                      {w.detail.points.length > 0 && (
                        <div style={{ marginTop: 8, borderLeft: "2px solid " + C.line, paddingLeft: 11, marginLeft: 5 }}>
                          {w.detail.points.map((p) => (
                            <div key={p} style={{ fontSize: 12, color: "#4A5361", lineHeight: 2 }}>{p}</div>
                          ))}
                        </div>
                      )}
                      {w.detail.tip && (
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: C.safe, background: C.safeSoft, borderRadius: 8, padding: "6px 10px", marginTop: 9, display: "inline-block" }}>
                          {w.detail.tip}
                        </div>
                      )}
                      <button
                        onClick={() => openNav({ name: w.name, lat: w.detail.lat, lng: w.detail.lng })}
                        className="flex items-center justify-center gap-1.5"
                        style={{ width: "100%", height: 42, marginTop: 11, borderRadius: 12, border: "none", background: "#FFFFFF", fontFamily: FONT, fontSize: 13, fontWeight: 800, color: C.primary, cursor: "pointer", boxShadow: "0 1px 4px rgba(23,27,33,0.06)" }}
                      >
                        <Navigation size={13} /> 시작점 길찾기
                      </button>
                    </div>
                  )}
                </Card>
                );
              })}
            </div>
          </div>
        )}

        {/* ---------- 드라이브 ---------- */}
        {tab === "drive" && (
          <div style={{ padding: "18px 20px 0" }}>
            <SectionTitle emoji="🚗" sub="실제 차량 이동 데이터(연관관광지·티맵) 또는 주변 명소 동선으로 구성한 코스예요.">
              무리 없는 드라이브
            </SectionTitle>
            {data.drives.length === 0 && (
              <Card style={{ textAlign: "center", padding: "34px 18px" }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>이 지역 드라이브 코스를 아직 받지 못했어요</div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 5, lineHeight: 1.6 }}>
                  잠시 뒤에도 비어 있으면 등록된 코스가 없는 지역이에요<br />강릉 · 경주 · 제주 데모 지역에서 체험할 수 있어요
                </div>
              </Card>
            )}
            <div
              className={wide ? undefined : "flex flex-col gap-3"}
              style={wide ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, alignItems: "start" } : undefined}
            >
              {data.drives.map((d) => {
                const dOpen = openDrive === d.id;
                return (
                <Card key={d.id} onClick={() => setOpenDrive(dOpen ? null : d.id)}>
                  <div className="flex items-center gap-3">
                    <Squircle emoji={d.emoji} bg={C.gradSoft} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 15.5, fontWeight: 800 }}>{d.name}</div>
                      <div className="flex items-center gap-2" style={{ fontSize: 12.5, color: C.muted, marginTop: 3 }}>
                        <span className="flex items-center gap-1"><Clock size={12} /> {d.time}</span>
                        {d.detail && d.detail.dist && <span>총 {d.detail.dist}</span>}
                      </div>
                    </div>
                    <ChevronDown size={16} color={C.muted} style={{ transform: dOpen ? "rotate(180deg)" : "none", transition: "transform .25s", flexShrink: 0 }} />
                  </div>
                  <div className="flex items-center flex-wrap gap-1" style={{ marginTop: 12 }}>
                    {d.stops.map((s, i) => (
                      <span key={s} className="flex items-center gap-1" style={{ fontSize: 12, fontWeight: 700 }}>
                        <span style={{ background: C.bg, borderRadius: 999, padding: "5px 11px" }}>{s}</span>
                        {i < d.stops.length - 1 && <ChevronRight size={12} color={C.muted} />}
                      </span>
                    ))}
                  </div>
                  <p className="flex items-start gap-1.5" style={{ fontSize: 12.5, color: C.ink, margin: "11px 0 8px", lineHeight: 1.5 }}>
                    <Info size={13} color={C.primary} style={{ marginTop: 2, flexShrink: 0 }} /> {d.note}
                  </p>
                  <SourceBadge s={d.src && SOURCES[d.src] ? d.src : "tmapOpen"} />

                  {dOpen && d.detail && (
                    <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 12, background: C.bg, borderRadius: 14, padding: "12px 13px" }}>
                      <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 8 }}>정차지 정보</div>
                      {d.detail.stops?.[0]?.lat && (
                        <div style={{ marginBottom: 10 }}>
                          <MapView
                            center={[d.detail.stops[0].lat, d.detail.stops[0].lng]} zoom={11} height={190} line
                            markers={d.detail.stops.map((s, i) => ({
                              lat: s.lat, lng: s.lng, label: s.name, order: i + 1, sub: "체류 " + s.stay,
                            }))}
                          />
                        </div>
                      )}
                      <div className="flex flex-col gap-2">
                        {d.detail.stops.map((s, i) => (
                          <div key={s.name} className="flex items-start gap-2.5" style={{ background: "#FFFFFF", borderRadius: 12, padding: "10px 12px" }}>
                            <span style={{
                              width: 22, height: 22, borderRadius: 999, background: C.safeSoft, color: C.safe,
                              fontSize: 11.5, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginTop: 1,
                            }}>{i + 1}</span>
                            <div style={{ flex: 1 }}>
                              <div className="flex items-center justify-between">
                                <span style={{ fontSize: 13.5, fontWeight: 800 }}>{s.name}</span>
                                <span style={{ fontSize: 11.5, fontWeight: 700, color: C.primary }}>체류 {s.stay}</span>
                              </div>
                              <div style={{ fontSize: 11.5, color: C.muted, marginTop: 2 }}>{s.note}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                      {d.detail.caution && (
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: C.warn, background: "#FEF5E7", borderRadius: 8, padding: "7px 10px", marginTop: 9, lineHeight: 1.5 }}>
                          {d.detail.caution}
                        </div>
                      )}
                      <button
                        onClick={() => {
                          const stops = d.detail.stops || [];
                          const s = stops[stops.length - 1];
                          if (s) openNav({ name: s.name, lat: s.lat, lng: s.lng });
                        }}
                        className="flex items-center justify-center gap-1.5"
                        style={{ width: "100%", height: 42, marginTop: 11, borderRadius: 12, border: "none", background: "#FFFFFF", fontFamily: FONT, fontSize: 13, fontWeight: 800, color: C.primary, cursor: "pointer", boxShadow: "0 1px 4px rgba(23,27,33,0.06)" }}
                      >
                        <Navigation size={13} /> 내비로 경로 열기 (티맵 · 카카오맵)
                      </button>
                    </div>
                  )}
                </Card>
                );
              })}
            </div>
          </div>
        )}

        {/* 데이터 출처 */}
        <div style={{ padding: "22px 20px 0" }}>
          <button
            onClick={() => setShowSources(!showSources)}
            className="flex items-center gap-1.5"
            style={{ fontSize: 12.5, fontWeight: 700, color: C.muted, background: "none", border: "none", cursor: "pointer", padding: 0, fontFamily: FONT }}
          >
            <Database size={13} /> 데이터 출처 (전체 무료 API)
            <ChevronDown size={13} style={{ transform: showSources ? "rotate(180deg)" : "none", transition: "transform .25s" }} />
          </button>
          {showSources && (
            <Card style={{ marginTop: 10, fontSize: 12, color: C.muted, lineHeight: 2 }}>
              <div><b style={{ color: SOURCES.tour.color }}>TourAPI 4.0</b> · 음식점, 관광지 기본정보 <span style={{ color: C.primary, fontWeight: 800 }}>*공모전 필수</span></div>
              <div><b style={{ color: SOURCES.barrier.color }}>무장애 여행정보</b> · 경사로, 접근성 시설</div>
              <div><b style={{ color: SOURCES.durunubi.color }}>두루누비</b> · 걷기길 GPX 코스</div>
              <div><b style={{ color: SOURCES.tmapOpen.color }}>연관관광지·혼잡도 예측</b> · 공사x티맵 이동 데이터 (공공데이터포털·데이터랩)</div>
              <div><b style={{ color: SOURCES.kakao.color }}>카카오 로컬</b> · 반경 검색, 좌표·최신 상호 보강 (무료 쿼터)</div>
              <div><b>기상청</b> · 단기예보(+3일) + 중기예보(+4~10일) / <b>에어코리아</b> · 대기질</div>
              <div><b>식약처</b> · 알레르기 19종, 영양성분, 위생등급제</div>
              <div><b>전국 표준데이터</b> · 모범음식점, 안심식당</div>
              <div><b>중소벤처기업부</b> · 백년가게 / <b>문화빅데이터</b> · KFOOD 미식가이드</div>
              <div style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid " + C.line }}>
                <b>4단계 검증 체계</b> · ①공공 인증 대조 ②프랜차이즈 공시 영양성분 ③사장님 등록(검증 배지) ④이용자 제보 교차확인
              </div>
            </Card>
          )}
        </div>
      </div>

      {/* 지역 선택 바텀시트 - 시도 -> 시군구 2단계 (TourAPI 법정동 코드) */}
      {regionSheet && (
        <div
          onClick={closeSheet}
          style={{
            position: "fixed", inset: 0, zIndex: 55, background: "rgba(25,31,40,0.5)",
            backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
            display: "flex", alignItems: wide ? "center" : "flex-end", justifyContent: "center",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: wide ? 560 : 420, background: "#FFF", borderRadius: wide ? 24 : "28px 28px 0 0", padding: "22px 22px 30px", fontFamily: FONT, maxHeight: "80vh", overflowY: "auto" }}
          >
            {!sheetSido ? (
              <>
                <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>어디로 떠나세요?</div>
                <p style={{ fontSize: 12.5, color: C.muted, marginBottom: 14 }}>
                  지역을 바꾸면 맛집 · 산책 · 인프라가 해당 지역 기준으로 바뀌어요.
                </p>

                {/* 데모 데이터 보기 - 심사 시연용 (전 기능 내장 데이터) */}
                <div style={{ fontSize: 12, fontWeight: 800, color: C.muted, margin: "0 2px 8px" }}>데모 데이터 보기 · 전 기능 체험</div>
                <div className="flex gap-2" style={{ marginBottom: 16 }}>
                  {DEMO_REGIONS.map((r) => (
                    <button
                      key={r.name}
                      onClick={() => { setRegion(r); closeSheet(); setOpenId(null); setCatFilter("전체"); }}
                      style={{
                        flex: 1, padding: "12px 8px", borderRadius: 14, border: "none",
                        background: region.demo && region.name === r.name ? C.gradSoft : C.bg,
                        fontFamily: FONT, cursor: "pointer", textAlign: "center",
                      }}
                    >
                      <div style={{ fontSize: 15, fontWeight: 800, color: region.demo && region.name === r.name ? C.primary : C.ink }}>{r.name}</div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: C.primary, marginTop: 2 }}>데모 체험</div>
                    </button>
                  ))}
                </div>

                {/* 전국에서 찾기 - TourAPI 시도 목록 */}
                <div style={{ fontSize: 12, fontWeight: 800, color: C.muted, margin: "0 2px 8px" }}>전국에서 찾기 · TourAPI 실데이터</div>
                {sheetLoading && !sidoList.length && (
                  <div style={{ textAlign: "center", padding: 20, color: C.muted, fontSize: 13 }}>시도 목록 불러오는 중...</div>
                )}
                {!sheetLoading && !sidoList.length && (
                  <div style={{ textAlign: "center", padding: 20, color: C.muted, fontSize: 12.5, lineHeight: 1.6 }}>
                    지역 목록을 불러오지 못했어요.<br />위 데모 지역으로 체험해 보세요.
                  </div>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {sidoList.map((s) => (
                    <button
                      key={s.code}
                      onClick={() => openSido(s)}
                      style={{
                        padding: "12px 6px", borderRadius: 14, border: "none",
                        background: !region.demo && region.areaCode === s.code ? C.gradSoft : C.bg,
                        fontFamily: FONT, fontSize: 13.5, fontWeight: 800, cursor: "pointer",
                        color: !region.demo && region.areaCode === s.code ? C.primary : C.ink,
                      }}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: C.muted, marginTop: 12, lineHeight: 1.5 }}>
                  * 전국 지역은 TourAPI 실데이터로 열려요. 메뉴 안심정보가 아직 등록되지 않은 식당은 &quot;등록 대기&quot;로 정직하게 표시됩니다.
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2" style={{ marginBottom: 14 }}>
                  <button
                    onClick={() => { sheetReq.current++; setSheetSido(null); setSigunguList([]); setOpening(null); setSheetLoading(false); }}
                    style={{ background: C.bg, border: "none", borderRadius: 999, width: 32, height: 32, cursor: "pointer", fontFamily: FONT, fontSize: 15, fontWeight: 800, color: C.ink }}
                  >
                    ←
                  </button>
                  <div>
                    <div style={{ fontSize: 17, fontWeight: 800 }}>{sheetSido.name}</div>
                    <div style={{ fontSize: 11.5, color: C.muted }}>{opening ? opening + " 여는 중..." : "시·군·구를 선택하세요"}</div>
                  </div>
                </div>
                {sheetLoading && (
                  <div style={{ textAlign: "center", padding: 20, color: C.muted, fontSize: 13 }}>시군구 목록 불러오는 중...</div>
                )}
                {!sheetLoading && !sigunguList.length && (
                  <div style={{ textAlign: "center", padding: 20, color: C.muted, fontSize: 12.5, lineHeight: 1.6 }}>
                    시군구 목록을 받지 못했어요.<br />
                    <button onClick={() => openSido(sheetSido)} style={{ marginTop: 10, padding: "10px 16px", borderRadius: 12, border: "none", background: C.gradSoft, color: C.primary, fontFamily: FONT, fontSize: 13, fontWeight: 800, cursor: "pointer" }}>다시 불러오기</button>
                  </div>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {sigunguList.map((sg) => (
                    <button
                      key={sg.code}
                      onClick={() => selectSigungu(sg)}
                      style={{
                        padding: "12px 6px", borderRadius: 14, border: "none",
                        background: !region.demo && region.areaCode === sheetSido.code && region.sigunguCode === sg.code ? C.gradSoft : C.bg,
                        fontFamily: FONT, fontSize: 13, fontWeight: 700, cursor: "pointer",
                        color: !region.demo && region.areaCode === sheetSido.code && region.sigunguCode === sg.code ? C.primary : C.ink,
                      }}
                    >
                      {sg.name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 뽑기 애니메이션 오버레이 */}
      <style>{"@keyframes crShake{0%,100%{transform:rotate(-10deg) scale(1)}50%{transform:rotate(10deg) scale(1.2)}}@keyframes crPop{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:translateY(0)}}"}</style>
      {drawing && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 60, background: "rgba(25,31,40,0.6)",
          backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)",
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16,
        }}>
          <div style={{ fontSize: 68, animation: "crShake .45s ease-in-out infinite" }}>🎁</div>
          <div style={{ color: "#FFF", fontFamily: FONT, fontSize: 15, fontWeight: 800, animation: "crPop .4s ease-out" }}>
            {displayName}님의 여행 조합을 뽑는 중...
          </div>
        </div>
      )}

      {/* SOS 응급 프로필 카드 */}
      {sos && (
        <div
          onClick={() => setSos(false)}
          style={{
            position: "fixed", inset: 0, zIndex: 50, background: "rgba(25,31,40,0.55)",
            backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
            display: "flex", alignItems: wide ? "center" : "flex-end", justifyContent: "center",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%", maxWidth: wide ? 520 : 420, background: "#FFF",
              borderRadius: wide ? 24 : "28px 28px 0 0", padding: "22px 22px 32px", fontFamily: FONT,
              maxHeight: "85vh", overflowY: "auto",
            }}
          >
            <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
              <div className="flex items-center gap-2" style={{ fontSize: 18, fontWeight: 800, color: C.danger }}>
                <Siren size={20} /> 응급 프로필 카드
              </div>
              <button onClick={() => setSos(false)} style={{ background: C.bg, border: "none", borderRadius: 999, width: 32, height: 32, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <X size={16} color={C.muted} />
              </button>
            </div>
            <p style={{ fontSize: 13, color: C.muted, marginBottom: 16 }}>
              식당 직원이나 구급대원에게 이 화면을 보여주세요.
              {profile.subject !== "self" &&
                " 대상: " + SUBJECTS.find((s) => s.id === profile.subject)?.label + " (보호자가 등록한 프로필)"}
            </p>

            {profile.allergens.length > 0 && (
              <div style={{ background: C.dangerSoft, borderRadius: 18, padding: "16px 18px", marginBottom: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: C.danger, marginBottom: 4 }}>🚫 음식 알러지</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: C.danger, lineHeight: 1.4 }}>
                  {profile.allergens.join(" · ")}
                </div>
                <div style={{ fontSize: 13, color: C.ink, marginTop: 6, fontWeight: 600 }}>
                  위 재료가 들어간 음식은 먹을 수 없습니다.
                </div>
              </div>
            )}

            <div style={{ background: C.bg, borderRadius: 18, padding: "16px 18px", marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: C.ink, marginBottom: 8 }}>🏥 등록한 질환</div>
              {profile.diseases.map((d) => {
                const info = DISEASES.find((x) => x.id === d);
                return (
                  <div key={d} className="flex items-center justify-between" style={{ padding: "5px 0" }}>
                    <span style={{ fontSize: 16, fontWeight: 800 }}>{info.emoji} {info.label}</span>
                  </div>
                );
              })}
              {profile.diseases.length === 0 && (
                <div style={{ fontSize: 14, color: C.muted }}>등록된 질환 없음</div>
              )}
              {/* 복용약은 입력받지 않으므로 질환만 보고 짐작해 적지 않음 */}
              <div style={{ fontSize: 13, color: C.ink, marginTop: 8, lineHeight: 1.5 }}>
                💊 복용약은 등록되어 있지 않아요. 본인이나 보호자에게 확인해 주세요.
              </div>
            </div>

            <button
              onClick={() => { window.location.href = "tel:119"; }}
              style={{
                width: "100%", height: 52, borderRadius: 18, border: "none",
                background: C.danger, color: "#FFF", fontFamily: FONT, fontSize: 17, fontWeight: 700,
                cursor: "pointer", boxShadow: "0 8px 20px rgba(239,68,68,0.28)",
              }}
            >
              📞 119 전화 연결
            </button>
            {data.infra && data.infra.er && (
              <div style={{ fontSize: 11, color: C.muted, textAlign: "center", marginTop: 10 }}>
                가까운 응급실: {data.infra.er.name} ({data.infra.er.dist})
              </div>
            )}
          </div>
        </div>
      )}

      {/* 안심정보 공유 모달 (P3) */}
      {shareModal && (
        <div
          onClick={() => setShareModal(null)}
          style={{
            position: "fixed", inset: 0, zIndex: 70, background: "rgba(25,31,40,0.55)",
            backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
            display: "flex", alignItems: wide ? "center" : "flex-end", justifyContent: "center",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%", maxWidth: wide ? 560 : 420, background: "#FFF",
              borderRadius: wide ? 24 : "28px 28px 0 0", padding: "22px 22px 30px",
              fontFamily: FONT, maxHeight: "85vh", overflowY: "auto",
            }}
          >
            <div className="flex items-center justify-between" style={{ marginBottom: 4 }}>
              <div style={{ fontSize: 18, fontWeight: 800 }}>🤝 안심정보 공유</div>
              <button onClick={() => setShareModal(null)} style={{ background: C.bg, border: "none", borderRadius: 999, width: 32, height: 32, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <X size={16} color={C.muted} />
              </button>
            </div>
            <p style={{ fontSize: 13, color: C.muted, marginBottom: 14 }}>
              <b style={{ color: C.ink }}>{shareModal.name}</b>에 대해 알고 있는 정보를 이웃과 나눠주세요.
            </p>

            {shareDone ? (
              <div style={{ textAlign: "center", padding: "24px 0 8px" }}>
                <div style={{ fontSize: 40 }}>💚</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 8 }}>공유해 주셔서 감사해요!</div>
                <div style={{ fontSize: 12.5, color: C.muted, marginTop: 6, lineHeight: 1.6 }}>
                  같은 정보가 2건 이상 모이면 교차 확인 표시가 붙고,<br />검증 후 안심점수에 반영돼요.
                </div>
                <button
                  onClick={() => setShareModal(null)}
                  style={{ width: "100%", height: 52, marginTop: 16, borderRadius: 18, border: "none", background: C.primary, color: "#FFF", fontFamily: FONT, fontSize: 14.5, fontWeight: 600, cursor: "pointer" }}
                >
                  확인
                </button>
              </div>
            ) : (
              <>
                <div className="flex gap-2" style={{ marginBottom: 14 }}>
                  <Chip active={shareForm.kind === "menu"} onClick={() => setShareForm((f) => ({ ...f, kind: "menu" }))}>🍽️ 메뉴 안심정보</Chip>
                  <Chip active={shareForm.kind === "feature"} onClick={() => setShareForm((f) => ({ ...f, kind: "feature" }))}>💚 배려 포인트</Chip>
                </div>

                {shareForm.kind === "menu" ? (
                  <>
                    <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>메뉴 이름</div>
                    <input
                      value={shareForm.menuName}
                      onChange={(e) => setShareForm((f) => ({ ...f, menuName: e.target.value }))}
                      placeholder="예: 순두부백반"
                      maxLength={40}
                      style={{ width: "100%", boxSizing: "border-box", fontFamily: FONT, fontSize: 14.5, height: 56, padding: "0 18px", borderRadius: 16, border: "1px solid " + C.line, outline: "none", background: C.card, marginBottom: 14 }}
                    />
                    <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>이 메뉴에 들어가는 알러지 유발물질</div>
                    <div style={{ fontSize: 11.5, color: C.muted, marginBottom: 10 }}>아는 것만 선택해도 괜찮아요 (식약처 19종)</div>
                    {ALLERGEN_GROUPS.map((g) => (
                      <div key={g.group} style={{ marginBottom: 10 }}>
                        <div className="flex flex-wrap gap-1.5">
                          {g.items.map((a) => (
                            <Chip
                              key={a} danger
                              active={shareForm.allergens.includes(a)}
                              onClick={() => setShareForm((f) => ({ ...f, allergens: f.allergens.includes(a) ? f.allergens.filter((x) => x !== a) : [...f.allergens, a] }))}
                            >
                              {a}
                            </Chip>
                          ))}
                        </div>
                      </div>
                    ))}
                    <div className="flex gap-4" style={{ marginTop: 6, marginBottom: 4, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>나트륨(짠 정도)</div>
                        <div className="flex gap-1.5">
                          {["낮음", "보통", "높음"].map((l) => (
                            <Chip key={l} active={shareForm.sodium === l} onClick={() => setShareForm((f) => ({ ...f, sodium: l }))}>{l}</Chip>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>당(단 정도)</div>
                        <div className="flex gap-1.5">
                          {["낮음", "보통", "높음"].map((l) => (
                            <Chip key={l} active={shareForm.sugar === l} onClick={() => setShareForm((f) => ({ ...f, sugar: l }))}>{l}</Chip>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>배려 포인트</div>
                    <input
                      value={shareForm.value}
                      onChange={(e) => setShareForm((f) => ({ ...f, value: e.target.value }))}
                      placeholder="예: 저염 조리 요청 가능 / 휠체어 출입 편해요"
                      maxLength={80}
                      style={{ width: "100%", boxSizing: "border-box", fontFamily: FONT, fontSize: 14.5, height: 56, padding: "0 18px", borderRadius: 16, border: "1px solid " + C.line, outline: "none", background: C.card }}
                    />
                  </>
                )}

                {shareErr && (
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: C.danger, background: C.dangerSoft, borderRadius: 10, padding: "9px 12px", marginTop: 12 }}>
                    {shareErr}
                  </div>
                )}

                <button
                  onClick={submitShare}
                  disabled={shareBusy}
                  style={{
                    width: "100%", height: 52, marginTop: 16, borderRadius: 18, border: "none",
                    background: C.primary, color: "#FFF", fontFamily: FONT, fontSize: 15, fontWeight: 600,
                    cursor: "pointer", opacity: shareBusy ? 0.7 : 1,
                  }}
                >
                  {shareBusy ? "등록 중..." : "익명으로 공유하기"}
                </button>
                <div style={{ fontSize: 10.5, color: C.muted, textAlign: "center", marginTop: 8, lineHeight: 1.5 }}>
                  개인정보 없이 익명으로 저장돼요 · 같은 정보 2건 이상 = 교차 확인 배지
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 플로팅 하단 내비 - 모바일 전용 (design.md: 부유형 + blur + 활성 초록 원형) */}
      {!wide && (
      <div style={{
        position: "fixed", bottom: 14, left: "50%", transform: "translateX(-50%)", zIndex: 45,
        width: "min(92%, 430px)", borderRadius: 24, padding: "8px 12px",
        ...GLASS, border: "1px solid " + C.cardLine,
        boxShadow: "0 10px 34px rgba(31,138,112,0.12)",
      }}>
        <div className="flex">
          {NAV_TABS.map(({ id, label, Icon }) => {
            const on = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className="flex-1 flex flex-col items-center gap-1"
                style={{ padding: "4px 0", background: "none", border: "none", cursor: "pointer", fontFamily: FONT }}
              >
                <div style={{
                  width: 42, height: 42, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center",
                  background: on ? C.primary : "transparent",
                  transition: "all .2s ease",
                }}>
                  <Icon size={20} color={on ? "#FFFFFF" : C.muted} strokeWidth={on ? 2.3 : 2} />
                </div>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: on ? C.primary : C.muted }}>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}
