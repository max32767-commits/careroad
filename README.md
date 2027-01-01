# 케어로드 (CareRoad)

만성질환자 안심여행 플랫폼 — 2026 관광데이터 활용 공모전 ②-2 부문 출품작.

## 1. 실행 방법 (5분)

```bash
bash setup.sh                # 설치 + .env.local 자동 생성
# .env.local 열어서 DATA_GO_KEY에 "재발급한" 인증키 입력
npm run dev                  # http://localhost:3000
```

- 키가 없어도 데모 데이터로 전체 기능이 동작합니다.
- 키를 넣으면 추천 탭의 날짜별 예보(D+0~3 단기 구간)가 기상청 실시간 데이터로 바뀝니다.
  (배너에 "기상청 실시간 연동됨" 표시로 확인)

## 2. 무료 배포 (한 줄)

```bash
bash deploy.sh               # 최초 1회 브라우저 로그인만 하면 끝
npx vercel env add DATA_GO_KEY production   # 키 등록 (최초 1회)
bash deploy.sh               # 키 반영 재배포
```

- Vercel 무료(Hobby) 티어로 충분합니다: 서버 비용 0원, https 주소 자동 발급 (careroad-xxx.vercel.app)
- 서울 리전(icn1) 고정 설정됨(vercel.json) — 국내 응답속도 최적
- 이후 코드 수정 시에도 `bash deploy.sh` 한 줄로 재배포. GitHub 연결까지 하면 push만으로 자동 배포

## 3. 구조

- `components/CareRoadApp.jsx` — 앱 전체 (5탭 + 온보딩 + SOS + 지역/뽑기). UI 정답지.
- `app/api/live/route.js` — 기상청 단기예보 + 에어코리아 프록시 (30분 캐시, 못 받은 날은 "예보 준비 중" 표시)
- `lib/grid.js` — 위경도 → 기상청 격자(nx, ny) 변환
- `CLAUDE.md` — 이후 개발 스펙 (Claude Code에서 "CLAUDE.md 읽고 P2부터 진행해줘")

## 4. 다음 단계 (CLAUDE.md P2~P4)

- P2: TourAPI/카카오/네이버 식당 실데이터 병합, 중기예보(D+4~10), 인프라 API
- P3: 인증 매칭 배치(모범음식점 CSV 등 3종 확보 완료), 사장님 등록, Supabase 프로필
- P4: 경주·제주 실데이터, PWA, 접근성, 기능심사 리허설

## 주의

- 인증키는 `.env.local`에만. 절대 커밋/공유 금지 (.gitignore 처리됨)
- 위생등급 표기는 '26년 개편된 "식품안심업소"(별 단일등급) 기준 반영됨
