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

# 4) 암호화 번들 — 암호문만 있어야 한다 (평문 직원명·비밀번호 금지)
BUNDLE=data/encrypted-bundle.json
if [ ! -f "$BUNDLE" ]; then
  echo "❌ 암호화 번들이 없음: $BUNDLE  → node tools/build_encrypted_bundle.mjs"
  FOUND=1
else
  if ! git ls-files --error-unmatch "$BUNDLE" >/dev/null 2>&1; then
    echo "❌ 공개 대상인데 추적되지 않음: $BUNDLE  → git add $BUNDLE"
    FOUND=1
  fi
  if ! python3 - "$BUNDLE" <<'PY'
import base64, json, os, re, sys

path = sys.argv[1]
raw = open(path, encoding='utf-8').read()
try:
    b = json.loads(raw)
except Exception as e:
    print('❌ 암호화 번들이 JSON 이 아닙니다:', e)
    sys.exit(1)

bad = []
if b.get('alg') != 'AES-256-GCM': bad.append('alg')
if b.get('kdf') != 'PBKDF2-HMAC-SHA256': bad.append('kdf')
try:
    if int(b.get('iterations', 0)) < 310000: bad.append('iterations')
except Exception:
    bad.append('iterations')
for k in ('salt', 'iv', 'tag', 'ciphertext'):
    if not b.get(k): bad.append(k)
if bad:
    print('❌ 암호화 번들 형식이 올바르지 않습니다:', ', '.join(sorted(set(bad))))
    sys.exit(1)

try:
    payload = base64.b64decode(b['ciphertext'], validate=False)
except Exception as e:
    print('❌ ciphertext base64 해독 실패:', e)
    sys.exit(1)

# 평문 직원명 — 로컬 실데이터가 있으면 전체 명단, 없으면 예시 이름
names = []
if os.path.exists('data/store-data.js'):
    src = open('data/store-data.js', encoding='utf-8').read()
    names = re.findall(r"\[\s*'([^']{2,10})'\s*,\s*'(?:SM|FM|MMC|LD|FV|VM|FT|PT30|PT20|SPT)'", src)
if not names:
    names = ['전은재', '한수미', '권영준']

leaks = [n for n in dict.fromkeys(names) if n.encode('utf-8') in payload]
for s in ('@musinsars.com', '17SFz3B3', 'ST2028', '무신사 메가스토어'):
    if s.encode('utf-8') in payload: leaks.append(s)
if leaks:
    print('❌ 암호문 안에 평문이 남아 있습니다:', ', '.join(leaks[:8]))
    sys.exit(1)

# 비밀번호 — 로컬에 있을 때만 대조 (커밋 금지 값이라 스크립트에 적지 않는다)
pw = os.environ.get('LOCK_PASSWORD') or ''
if not pw and os.path.exists('data/.lockpass'):
    pw = open('data/.lockpass', encoding='utf-8').read().strip()
if pw:
    hit_pw = pw.encode('utf-8') in payload or pw in raw
    if hit_pw:
        print('❌ 암호화 번들에 비밀번호 문자열이 들어 있습니다.')
        sys.exit(1)
    tracked_hit = []
    for f in os.popen('git ls-files').read().split('\n'):
        if not f or f == 'tools/check_public.sh':
            continue
        try:
            if pw in open(f, encoding='utf-8', errors='ignore').read():
                tracked_hit.append(f)
        except Exception:
            pass
    if tracked_hit:
        print('❌ 추적 중인 파일에 비밀번호가 들어 있습니다:', ', '.join(tracked_hit[:8]))
        sys.exit(1)
else:
    print('· 비밀번호 대조는 건너뜀 (LOCK_PASSWORD 또는 data/.lockpass 없음)')

print('· 암호화 번들: %d KB · PBKDF2 %s회 · 평문 흔적 없음' % (len(raw) // 1024, format(int(b['iterations']), ',')))
PY
  then
    FOUND=1
  fi
fi

if [ "$FOUND" -eq 0 ]; then
  echo "✅ 공개해도 좋은 상태입니다 (조닝맵·도면 포함 · 판매 RAW·직원·재고는 암호문으로만)."
else
  echo ""
  echo "정리 후 다시 실행하세요. 데모 모드 확인: node tools/demo-test.js"
  exit 1
fi
