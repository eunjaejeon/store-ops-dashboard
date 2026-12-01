#!/usr/bin/env python3
"""VM 에이전트 시드 생성 — 조닝맵 · B200 등급 · 재고 · 입고 · 히어로 허브

입력
  work/b200_dec.xlsx            ● 상품컨트롤_12월 B200 (남성/여성/언더/제품 시트)
  work/x/shinsang.xlsx          시트4 : 성수이로 재고 / 2주매출 / 최종투입
  work/x/성수_입고정보_1202.xlsx  매장 발주(입고) 리스트
  work/hero.json                26FW 히어로 허브 회복 예정일 리스트
출력
  seongsuiro-system/data/vm-data.js  (window.SEONGSUIRO_VM)
"""
import sys, json, re, collections, datetime
import openpyxl

OUT = sys.argv[1] if len(sys.argv) > 1 else 'seongsuiro-system/data/vm-data.js'

# ---------------------------------------------------------------- 조닝맵
# 11월 인스토어 플랜_조닝맵(공유용) 의 존 코드/이름 그대로
ZONES = [
    ('vp',      'VP : CITY LEISURE',            '공용', ['아우터', '니트·가디건', '스웻·후드'], 6,  'vp',      '입구 VP · 시즌 테마'),
    ('m1-al',   'M1 : ALESSANDRO',              '남성', ['아우터', '니트·가디건', '셔츠·블라우스'], 10, 'focus', '컨템포러리'),
    ('m1-coat', 'M1 : BALMACAAN COAT & VICTORIA WOOL', '남성', ['아우터', '니트·가디건'], 10, 'base', '코트·울'),
    ('m2-ww1',  'M2 : WORK WEAR 1',             '남성', ['아우터', '셔츠·블라우스', '팬츠', '데님'], 12, 'base', '워크웨어'),
    ('m2-ww2',  'M2 : WORK WEAR 2',             '남성', ['아우터', '스웻·후드', '니트·가디건'], 10, 'base', ''),
    ('m2-ut',   'M2 : UTILITY',                 '남성', ['아우터', '팬츠'], 8,  'base', '유틸리티'),
    ('m3-ng',   'M3 : NEO GRUNGE',              '남성', ['아우터', '스웻·후드', '데님'], 8,  'focus', ''),
    ('m4-den',  'M4 : ESSENTIAL DENIM',         '남성', ['데님', '팬츠'], 8,  'base', ''),
    ('m5-nb',   'M5 : NEW BASIC',               '남성', ['니트·가디건', '티셔츠', '이너웨어'], 10, 'base', ''),
    ('w1-cl',   'W1 : CITY LEISURE',            '우먼', ['아우터', '스웻·후드', '팬츠'], 8,  'focus', ''),
    ('w2-dg',   'W2 : DOWNTOWN GIRL',           '우먼', ['아우터', '니트·가디건'], 8,  'base', ''),
    ('w2-knit', 'W2 : ESSENTIAL KNIT',          '우먼', ['니트·가디건'], 8,  'base', ''),
    ('w3-sg',   'W3 : SOFT GRANOLRA GIRL',      '우먼', ['아우터', '스웻·후드', '팬츠'], 10, 'focus', '다운·후리스'),
    ('w4-basic','W4 : BASIC ZONE',              '우먼', ['티셔츠', '스웻·후드', '팬츠', '이너웨어'], 10, 'base', ''),
    ('w5-gp',   'W5 : GIRLISH PUNK',            '우먼', ['아우터', '원피스·스커트', '니트·가디건'], 8,  'focus', ''),
    ('w6-den',  'W6 : ESSENTIAL DENIM',         '우먼', ['데님', '원피스·스커트'], 8,  'base', ''),
    ('f1-plus', 'F1 : PLUS LINE',               '우먼', ['아우터', '니트·가디건', '팬츠'], 8,  'base', '플러스 사이즈'),
    ('f1-cw',   'F1 : CITY WORKERS',            '우먼', ['아우터', '셔츠·블라우스', '팬츠'], 10, 'base', ''),
    ('f2-cf',   'F2 : CONTEMPORARY FORMAL',     '우먼', ['아우터', '원피스·스커트', '셔츠·블라우스'], 10, 'base', ''),
    ('f2-ef',   'F2 : ESSENTIAL FORMAL',        '우먼', ['셔츠·블라우스', '팬츠', '니트·가디건'], 10, 'base', ''),
    ('acc',     '잡화 (함께 매치)',              '공용', ['액세서리', '양말·삭스', '슈즈', '이너웨어'], 14, 'cash', '계산대·입구'),
    ('home',    '홈 · 뷰티',                     '공용', ['홈', '뷰티'], 6,  'base', '')
]

# ---------------------------------------------------------------- B200 등급
TIER_COLS = [(7, 'HERO'), (8, 'HERO SUB'), (9, '핵심'), (10, 'RANK'), (11, 'RANK')]
def tier_of(row):
    for ci, name in TIER_COLS:
        v = row[ci] if ci < len(row) else None
        if v is None:
            continue
        s = str(v).strip()
        if s and s not in ('-', '0', 'None'):
            return name
    return 'ORDER'

items = {}
wb = openpyxl.load_workbook('work/b200_dec.xlsx', read_only=True, data_only=True)
for sn in ['남성', '여성', '언더', '제품']:
    ws = wb[sn]
    rows = list(ws.iter_rows(values_only=True))
    for r in rows[7:]:
        if not r or len(r) < 30:
            continue
        code = str(r[14] or '').strip()
        name = str(r[18] or '').strip()
        if not code or not name or code == '-':
            continue
        rec = items.setdefault(code, {
            'code': code, 'name': name,
            'gender': str(r[5] or '').strip(),
            'item': str(r[26] or '').strip(),
            'season': str(r[19] or '').strip(),
            'price': r[20] if isinstance(r[20], (int, float)) else 0,
            'tier': tier_of(r),
            'storeType': str(r[24] or '').strip(),
            'stockWeeks': r[29] if isinstance(r[29], (int, float)) else None,
            'sellThrough': r[28] if isinstance(r[28], (int, float)) else None,
            'launch': str(r[32])[:10] if isinstance(r[32], datetime.datetime) else '',
            'colors': 0, 'src': sn
        })
        rec['colors'] += 1
        # 첫 행의 등급을 대표로 쓰되, 더 높은 등급이 있으면 갱신
        order = {'HERO': 0, 'HERO SUB': 1, '핵심': 2, 'RANK': 3, 'ORDER': 4}
        t = tier_of(r)
        if order.get(t, 9) < order.get(rec['tier'], 9):
            rec['tier'] = t

# ---------------------------------------------------------------- 재고/2주매출
wb2 = openpyxl.load_workbook('work/x/shinsang.xlsx', read_only=True, data_only=True)
ws2 = wb2['시트4']
for r in list(ws2.iter_rows(values_only=True))[6:]:
    if not r or len(r) < 30:
        continue
    code = str(r[8] or '').strip()
    if not code:
        continue
    rec = items.get(code)
    if not rec:
        continue
    for key, ci in (('stock', 21), ('s2w', 65)):
        v = r[ci] if ci < len(r) else None
        if isinstance(v, (int, float)):
            rec[key] = rec.get(key, 0) + v

# ---------------------------------------------------------------- 입고
wb3 = openpyxl.load_workbook('work/x/성수_입고정보_1202.xlsx', read_only=True, data_only=True)
inbound = {}
for r in list(wb3['매장별 입고리스트 양식'].iter_rows(values_only=True))[1:]:
    if not r or not r[0]:
        continue
    sku = str(r[0]).strip()
    base = sku.rsplit('-', 1)[0]
    note = str(r[5] or '')
    m = re.search(r'(\d{1,2})/(\d{1,2})', note)
    date = '2026-%s-%s' % (m.group(1).zfill(2), m.group(2).zfill(2)) if m else ''
    rec = inbound.setdefault(base, {'qty': 0, 'date': date, 'name': str(r[2] or '')})
    rec['qty'] += (r[3] or 0)

for code, rec in items.items():
    ib = inbound.get(code)
    if ib:
        rec['inQty'] = ib['qty']
        rec['inDate'] = ib['date']

# ---------------------------------------------------------------- 히어로 허브
hero = []
try:
    raw = json.load(open('work/hero.json', encoding='utf-8'))
    vals = raw['data']['values']
    for r in vals[4:]:
        if not r or len(r) < 8:
            continue
        sku = str(r[3] or '').strip()
        if not sku:
            continue
        hero.append({
            'group': str(r[0] or ''), 'name': str(r[1] or ''), 'color': str(r[2] or ''),
            'sku': sku, 'code': sku.rsplit('-', 1)[0],
            'qty': str(r[4] or ''), 'offlineQty': str(r[6] or ''),
            'hubDate': str(r[7] or ''), 'releaseDate': str(r[8] or '')
        })
except Exception as e:
    print('hero parse skip', e)

zones = [{'id': z[0], 'name': z[1], 'gender': z[2], 'cats': z[3], 'cap': z[4],
          'kind': z[5], 'note': z[6]} for z in ZONES]

payload = {
    'meta': {
        'zoningSource': '11월 인스토어 플랜_조닝맵(공유용)',
        'tierSource': '● 상품컨트롤_12월 B200 (남성·여성·언더·제품 시트: HERO/HERO SUB/핵심/RANK)',
        'stockSource': '성수이로 신상 전개 체크 · 시트4 (성수이로 열)',
        'inboundSource': '성수_입고정보_1202.xlsx (성수 매장발주)',
        'heroSource': '26FW 히어로 허브 회복 예정일 리스트',
        'inboundDate': '2026-12-02',
        'generatedAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
        'itemCount': len(items),
    },
    'zones': zones,
    'items': list(items.values()),
    'heroHub': hero,
}

body = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
open(OUT, 'w', encoding='utf-8').write(
    '/* 성수이로 VM 시드 — 조닝맵 · B200 등급 · 재고 · 입고 · 히어로 허브 (build_vm_seed.py) */\n'
    'window.SEONGSUIRO_VM = ' + body + ';\n')

cnt = collections.Counter(i['tier'] for i in items.values())
print('items', len(items), 'tiers', dict(cnt), 'hero rows', len(hero), 'bytes', len(body.encode()))
print('zones', len(zones), 'with stock', sum(1 for i in items.values() if i.get('stock')),
      'with inbound', sum(1 for i in items.values() if i.get('inQty')))
