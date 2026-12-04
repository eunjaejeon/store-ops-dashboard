#!/bin/sh
# 공개 배포 전 점검 — 내부 자료가 저장소에 들어갔는지 확인합니다.
# 사용: sh tools/check_public.sh   (seongsuiro-system 폴더에서 실행)
set -e
cd "$(dirname "$0")/.."

# 1) 실데이터 파일이 추적되고 있지 않은지
#    (조닝맵·도면은 사용자 요청으로 공개 배포하므로 검사 대상에서 뺐다)
BAD="data/store-data.js data/sales-seed.js data/vm-data.js"
FOUND=0

for f in $BAD; do
  if [ -f "$f" ]; then
    if git ls-files --error-unmatch "$f" >/dev/null 2>&1; then
      echo "❌ 추적 중: $f  → git rm --cached $f"
      FOUND=1
    else
      echo "· 로컬에만 있음(무시됨): $f"
    fi
  fi
done

# 1-b) 공개 배포 대상인 조닝맵·도면 데이터가 빠지지 않았는지
for f in data/zoning-seed.js data/floorplan-data.js; do
  if [ -f "$f" ]; then
    if ! git ls-files --error-unmatch "$f" >/dev/null 2>&1; then
      echo "❌ 공개 대상인데 추적되지 않음: $f  → git add $f"
      FOUND=1
    else
      echo "· 공개 포함: $f ($(wc -c < "$f" | tr -d ' ') bytes)"
    fi
  else
    echo "❌ 공개 대상 파일이 없음: $f"
    FOUND=1
  fi
done

# 2) 업로드·작업 폴더가 추적되고 있지 않은지
for d in work uploads downloads; do
  if git ls-files "$d" 2>/dev/null | grep -q .; then
    echo "❌ 작업 폴더가 추적 중: $d"
    FOUND=1
  fi
done

# 3) 추적 중인 파일 안에 실데이터 흔적이 남아 있는지
#    (점검 스크립트 자신은 검사에서 제외)
FILES=$(git ls-files | grep -v '^tools/check_public.sh$' || true)
if [ -n "$FILES" ]; then
  HIT=$(printf '%s\n' "$FILES" | xargs grep -l -E 'sk-proj-|@musinsars\.com|무신사 메가스토어 성수|17SFz3B3|ST2028' 2>/dev/null || true)
  if [ -n "$HIT" ]; then
    echo "❌ 실데이터 문자열이 들어간 파일이 있습니다:"
    printf '%s\n' "$HIT"
    FOUND=1
  fi
fi

if [ "$FOUND" -eq 0 ]; then
  echo "✅ 공개해도 좋은 상태입니다 (조닝맵·도면 포함 · 판매 RAW·직원·재고는 제외)."
else
  echo ""
  echo "정리 후 다시 실행하세요. 데모 모드 확인: node tools/demo-test.js"
  exit 1
fi
