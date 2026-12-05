#!/usr/bin/env python3
"""공개용 데모 판매·VM 데이터 생성 (실데이터 대체용, 가상의 값)

출력
  seongsuiro-system/data/demo/sales-demo.js
  seongsuiro-system/data/demo/vm-demo.js
"""
import json, random, datetime, os

random.seed(20261201)
OUT = 'seongsuiro-system/data/demo'
os.makedirs(OUT, exist_ok=True)

# 주간(월–일) 비교가 보이도록 완전한 2주(11/16, 11/23)를 포함한다.
DAYS = ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15',
        '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22',
        '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29',
        '2026-11-30', '2026-12-01']

CATS = [
    ('아우터', ['데모 라이트 다운 재킷', '데모 숏 패딩', '데모 발마칸 코트', '데모 플리스 집업', '데모 바람막이']),
    ('니트·가디건', ['데모 크루 넥 니트', '데모 라운드 가디건', '데모 터틀 넥 니트']),
    ('팬츠', ['데모 커브드 팬츠', '데모 와이드 슬랙스', '데모 카고 팬츠']),
    ('데님', ['데모 스트레이트 데님', '데모 와이드 데님']),
    ('셔츠·블라우스', ['데모 옥스포드 셔츠', '데모 포플린 블라우스']),
    ('티셔츠', ['데모 크루 넥 티셔츠', '데모 롱슬리브 티셔츠']),
    ('이너웨어', ['데모 타이즈', '데모 언더셔츠']),
    ('양말·삭스', ['데모 크루 삭스']),
    ('액세서리', ['데모 레더 벨트', '데모 숄더백']),
    ('원피스·스커트', ['데모 미디 스커트', '데모 니트 원피스']),
    ('스웻·후드', ['데모 후디드 스웻 집업', '데모 스웻 팬츠'])
]
# 대부분의 카테고리를 맨즈·우먼즈 양쪽으로 만들어 데모에서도 성별 비교가 보이게 한다.
NO_WOMEN = ('액세서리', '양말·삭스')

styles = []   # [code, name, brand, normalPrice]
style_cat = {}
for ci, (cat, names) in enumerate(CATS):
    for ni, nm in enumerate(names):
        for gi, g in enumerate([''] if cat in NO_WOMEN else ['', '우먼즈 ']):
            code = 'DM%02d%02d%s' % (ci + 1, ni + 1, 'W' if g else 'M')
            color = random.choice(['블랙', '크림', '그레이', '브라운', '네이비'])
            price = random.choice([39900, 49900, 59900, 79900, 109900])
            styles.append([code, '[데모] %s%s [%s]' % (g, nm, color),
                           '무신사 스탠다드 우먼' if g else '무신사 스탠다드', float(price)])
            style_cat[code] = cat

rows = []
receipt_no = 0
for di, day in enumerate(DAYS):
    n_rec = random.randint(120, 180)
    for _ in range(n_rec):
        receipt_no += 1
        hour = random.choice([11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21])
        minute = random.randint(0, 59)
        items = 1 + (1 if random.random() < 0.35 else 0) + (1 if random.random() < 0.12 else 0)
        used = set()
        for _i in range(items):
            si = random.randrange(len(styles))
            if si in used:
                continue
            used.add(si)
            st = styles[si]
            qty = 1
            normal = st[3]
            rate = random.choice([0, 0, 0.1, 0.2, 0.3])
            paid = round(normal * (1 - rate))
            # tax-free 여부 — 우먼즈는 외국인 비중이 높고, 맨즈는 국내 비중이 높게(가상)
            is_women = '우먼' in st[2]
            tax_free = 'Y' if random.random() < (0.55 if is_women else 0.32) else 'N'
            if is_women:
                size = random.choices(['XS', 'S', 'M', 'L'],
                                      weights=[13, 26, 26, 17] if tax_free == 'N' else [9, 24, 27, 18], k=1)[0]
            else:
                size = random.choices(['S', 'M', 'L', 'XL', '2XL'],
                                      weights=[2, 20, 20, 17, 10] if tax_free == 'N' else [2, 23, 21, 14, 6], k=1)[0]
            rows.append([di, hour, receipt_no, si, size, qty,
                         paid, paid, normal, tax_free])

# 전주 대비 급락 상품이 보이도록 한 상품은 11/16주에만 몰아 판매한다 (가상 연출).
drop_day = DAYS.index('2026-11-18')
for k in range(90):
    receipt_no += 1
    st = styles[0]
    rows.append([drop_day, 15, receipt_no, 0, 'M', 1, st[3], st[3], st[3], 'N' if k % 3 else 'Y'])

seed = {
    'meta': {
        'source': '데모 데이터 (가상의 판매값)',
        'sheetId': '',
        'store': '데모 매장',
        'period': {'from': DAYS[0], 'to': DAYS[-1]},
        'days': len(DAYS), 'rows': len(rows), 'receipts': receipt_no, 'styles': len(styles),
        'hasTaxFree': True, 'taxFreeRows': len(rows),
        'generatedAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    },
    'days': DAYS,
    'styles': styles,
    'rows': rows
}
body = json.dumps(seed, ensure_ascii=False, separators=(',', ':'))
open(OUT + '/sales-demo.js', 'w', encoding='utf-8').write(
    '/* 데모 판매 데이터 — 실데이터가 없을 때만 사용됩니다. */\n'
    'window.SEONGSUIRO_SEED = window.SEONGSUIRO_SEED || ' + body + ';\n')

# ---------------- VM 데모 ----------------
zones = [
    ('vp', 'VP : 시즌 테마', '공용', ['아우터', '니트·가디건'], 6, 'vp', '입구 VP'),
    ('m1', 'M1 : 남성 아우터', '남성', ['아우터'], 10, 'focus', ''),
    ('m2', 'M2 : 남성 상의', '남성', ['니트·가디건', '티셔츠', '스웻·후드', '셔츠·블라우스'], 10, 'base', ''),
    ('m3', 'M3 : 남성 팬츠', '남성', ['팬츠', '데님'], 10, 'base', ''),
    ('w1', 'W1 : 우먼 아우터', '우먼', ['아우터'], 10, 'focus', ''),
    ('w2', 'W2 : 우먼 니트', '우먼', ['니트·가디건', '원피스·스커트'], 10, 'base', ''),
    ('w3', 'W3 : 우먼 팬츠', '우먼', ['팬츠', '데님'], 10, 'base', ''),
    ('w4', 'W4 : 우먼 베이직', '우먼', ['티셔츠', '셔츠·블라우스', '스웻·후드'], 8, 'base', ''),
    ('acc', '잡화', '공용', ['액세서리', '양말·삭스', '이너웨어'], 10, 'cash', '계산대·입구')
]
items = []
for si, st in enumerate(styles):
    cat = style_cat[st[0]]
    tier = 'HERO' if si % 11 == 0 else 'HERO SUB' if si % 13 == 0 else '핵심' if si % 5 == 0 else 'RANK' if si % 3 == 0 else 'ORDER'
    items.append({
        'code': st[0], 'name': st[1],
        'gender': '여성' if '우먼' in st[2] else ('제품' if cat in ('액세서리', '양말·삭스', '홈', '뷰티') else '남성'),
        'item': cat, 'season': '26FW', 'price': st[3], 'tier': tier,
        'storeType': 'STD', 'stockWeeks': round(random.uniform(0.5, 8), 1),
        'sellThrough': round(random.uniform(0.05, 0.8), 2),
        'launch': '2026-11-01', 'colors': 3,
        'stock': random.randint(0, 120), 's2w': random.randint(0, 40),
        'inQty': random.choice([0, 0, 0, 3, 6, 12]),
        'inDate': '2026-12-01'
    })

vm = {
    'meta': {
        'zoningSource': '데모 조닝맵 (가상)',
        'tierSource': '데모 B200 등급 (가상)',
        'stockSource': '데모 재고', 'inboundSource': '데모 입고',
        'heroSource': '데모 히어로', 'inboundDate': '2026-12-01',
        'generatedAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
        'itemCount': len(items)
    },
    'zones': [{'id': z[0], 'name': z[1], 'gender': z[2], 'cats': z[3], 'cap': z[4], 'kind': z[5],
               'note': z[6], 'fixed': z[5] == 'vp'} for z in zones],
    'items': items,
    'heroHub': []
}
body2 = json.dumps(vm, ensure_ascii=False, separators=(',', ':'))
open(OUT + '/vm-demo.js', 'w', encoding='utf-8').write(
    '/* 데모 VM 데이터 — 실데이터가 없을 때만 사용됩니다. */\n'
    'window.SEONGSUIRO_VM = window.SEONGSUIRO_VM || ' + body2 + ';\n')

print('demo sales rows', len(rows), 'styles', len(styles), 'vm items', len(items))
print('bytes', len(body.encode()) + len(body2.encode()))
