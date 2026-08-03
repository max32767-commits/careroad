/* data.go.kr 서비스키 인코딩 헬퍼
   - 발급 키는 Encoding(이미 %-인코딩됨) / Decoding 두 종류가 있음
   - %XX 시퀀스가 있으면 이미 인코딩된 키로 보고 그대로, 아니면 인코딩해서 삽입
   - 이중 인코딩 시 "등록되지 않은 서비스키(30)" 에러가 나므로 반드시 이 헬퍼를 거칠 것 */
export function svcKey(key) {
  if (!key) return "";
  return /%[0-9A-Fa-f]{2}/.test(key) ? key : encodeURIComponent(key);
}
