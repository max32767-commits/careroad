#!/bin/bash
# 무료 배포 (Vercel): bash deploy.sh
# - 최초 1회만 브라우저 로그인 창이 뜹니다 (GitHub 계정으로 로그인)
# - 이후에는 이 스크립트 한 번이면 재배포 끝
set -e
echo "== 케어로드 무료 배포 (Vercel) =="
npx vercel --prod
echo ""
echo "환경변수(DATA_GO_KEY)를 아직 안 넣었다면:"
echo "  npx vercel env add DATA_GO_KEY production"
echo "입력 후 다시 bash deploy.sh 하면 실서비스에 반영됩니다."
