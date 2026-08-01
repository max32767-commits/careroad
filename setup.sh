#!/bin/bash
# 최초 1회 실행: bash setup.sh
set -e
echo "== 케어로드 설치 =="
npm install
if [ ! -f .env.local ]; then
  cp .env.example .env.local
  echo ""
  echo "[알림] .env.local 파일이 생성됐습니다."
  echo "       파일을 열어 DATA_GO_KEY에 재발급한 인증키를 넣어주세요."
fi
echo ""
echo "완료! 실행: npm run dev  ->  http://localhost:3000"
