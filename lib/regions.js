/* 전국 시도 정보 테이블
   - key: 앱 내부 시도 번호 (예전 TourAPI areaCode 값 유지)
   - ldong: TourAPI 법정동 시도 코드 (lDongRegnCd). 광주·전남은 통합돼 12를 같이 씀, 세종만 5자리
   - air: 에어코리아 sidoName
   - lat/lon: 시도 대표 좌표 (시군구 좌표 확보 전 날씨·인프라 폴백용)
   - midLand/midTa: 기상청 중기예보 구역코드 (육상 / 기온 대표지점) */
export const SIDO_INFO = {
  1:  { name: "서울", full: "서울", ldong: "11", air: "서울", lat: 37.5665, lon: 126.9780, midLand: "11B00000", midTa: "11B10101" },
  2:  { name: "인천", full: "인천", ldong: "28", air: "인천", lat: 37.4563, lon: 126.7052, midLand: "11B00000", midTa: "11B20201" },
  3:  { name: "대전", full: "대전", ldong: "30", air: "대전", lat: 36.3504, lon: 127.3845, midLand: "11C20000", midTa: "11C20401" },
  4:  { name: "대구", full: "대구", ldong: "27", air: "대구", lat: 35.8714, lon: 128.6014, midLand: "11H10000", midTa: "11H10701" },
  5:  { name: "광주", full: "광주", ldong: "12", air: "광주", lat: 35.1595, lon: 126.8526, midLand: "11F20000", midTa: "11F20501" },
  6:  { name: "부산", full: "부산", ldong: "26", air: "부산", lat: 35.1796, lon: 129.0756, midLand: "11H20000", midTa: "11H20201" },
  7:  { name: "울산", full: "울산", ldong: "31", air: "울산", lat: 35.5384, lon: 129.3114, midLand: "11H20000", midTa: "11H20101" },
  8:  { name: "세종", full: "세종특별자치시", ldong: "36110", air: "세종", lat: 36.4800, lon: 127.2890, midLand: "11C20000", midTa: "11C20404" },
  31: { name: "경기", full: "경기도", ldong: "41", air: "경기", lat: 37.2636, lon: 127.0286, midLand: "11B00000", midTa: "11B20601" },
  32: { name: "강원", full: "강원특별자치도", ldong: "51", air: "강원", lat: 37.8813, lon: 127.7298, midLand: "11D10000", midTa: "11D10301" },
  33: { name: "충북", full: "충청북도", ldong: "43", air: "충북", lat: 36.6424, lon: 127.4890, midLand: "11C10000", midTa: "11C10301" },
  34: { name: "충남", full: "충청남도", ldong: "44", air: "충남", lat: 36.6588, lon: 126.6728, midLand: "11C20000", midTa: "11C20104" },
  35: { name: "경북", full: "경상북도", ldong: "47", air: "경북", lat: 36.5684, lon: 128.7294, midLand: "11H10000", midTa: "11H10501" },
  36: { name: "경남", full: "경상남도", ldong: "48", air: "경남", lat: 35.2280, lon: 128.6811, midLand: "11H20000", midTa: "11H20301" },
  37: { name: "전북", full: "전북특별자치도", ldong: "52", air: "전북", lat: 35.8242, lon: 127.1480, midLand: "11F10000", midTa: "11F10201" },
  38: { name: "전남", full: "전라남도", ldong: "12", air: "전남", lat: 34.8161, lon: 126.4629, midLand: "11F20000", midTa: "21F20801" },
  39: { name: "제주", full: "제주특별자치도", ldong: "50", air: "제주", lat: 33.4996, lon: 126.5312, midLand: "11G00000", midTa: "11G00201" },
};

/* 통합된 시도 코드 12 안에서 광주를 구분하기 위한 자치구 이름 */
const GWANGJU_GU = ["동구", "서구", "남구", "북구", "광산구"];

/* 법정동 시군구 목록에서 해당 시도 몫만 남김 (광주·전남이 같은 코드를 쓰므로 이름으로 나눔) */
export function inSido(areaCode, sigunguName) {
  if (Number(areaCode) === 5) return GWANGJU_GU.includes(sigunguName);
  if (Number(areaCode) === 38) return !GWANGJU_GU.includes(sigunguName);
  return true;
}

/* TourAPI 지역 조건 쿼리 - areaCode/sigunguCode가 폐지 예정이라 법정동 코드로 조회
   - 세종은 시군구가 없어 시도 코드만 사용
   - 지원하지 않는 시도면 null */
export function ldongQuery(areaCode, sigunguCode) {
  const regn = SIDO_INFO[areaCode]?.ldong;
  if (!regn) return null;
  return `&lDongRegnCd=${regn}` +
    (sigunguCode && regn.length === 2 ? `&lDongSignguCd=${encodeURIComponent(sigunguCode)}` : "");
}

/* 강원 영동 시군구 - 중기예보 육상 구역이 영서(11D10000)와 다름 */
const GANGWON_YEONGDONG = ["강릉", "속초", "동해", "삼척", "태백", "고성", "양양"];

/* areaCode + 시군구명으로 중기예보 구역코드 결정 */
export function midRegionOf(areaCode, sigunguName) {
  const sido = SIDO_INFO[areaCode];
  if (!sido) return { midLand: "11B00000", midTa: "11B10101" };
  if (Number(areaCode) === 32 && GANGWON_YEONGDONG.some((n) => (sigunguName || "").startsWith(n))) {
    return { midLand: "11D20000", midTa: "11D20501" };
  }
  return { midLand: sido.midLand, midTa: sido.midTa };
}

/* 데모 지역 3곳 - 심사 시연용 안전장치 (데이터 100% 내장) */
export const DEMO_REGIONS = [
  { name: "강릉", full: "강원 강릉시", demo: true, areaCode: 32, sigunguCode: 150, lat: 37.7519, lon: 128.8761, sido: "강원" },
  { name: "경주", full: "경북 경주시", demo: true, areaCode: 35, sigunguCode: 130, lat: 35.8562, lon: 129.2247, sido: "경북" },
  { name: "제주", full: "제주 제주시", demo: true, areaCode: 39, sigunguCode: 110, lat: 33.4996, lon: 126.5312, sido: "제주" },
];
