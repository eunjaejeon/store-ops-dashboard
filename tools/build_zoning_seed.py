#!/usr/bin/env python3
"""조닝맵 시드 생성 — 11월 인스토어 플랜_조닝맵(공유용) PDF → 존별 상품 목록

입력
  attachments/.../11월 인스토어 플랜_조닝맵(공유용)-*.pdf   (66페이지 원본)
    --pdf <path> 로 직접 지정할 수 있다. 없으면 work/zoning_doc_full.txt 를 쓴다.
출력
  data/zoning-seed.js          (내부 · 공개 저장소 제외)
  data/demo/zoning-demo.js     (공개용 데모 조닝 — 가상 상품명)

PDF 는 표의 한 칸이 한 상품명이다. 칸 폭 때문에 이름이 여러 줄로 잘려 있으므로
블록(칸) 단위로 읽어 줄바꿈을 이어 붙인다. 상품명은
  [태그] ... 상품명 [컬러]
형태이고, 태그·컬러를 분리해 name / color / tags 로 저장한다.

매칭(js/zoning.js)은 이 구조화된 목록을 쓴다:
  1) 상품명+컬러 완전 일치 → 2) 상품명 일치(컬러 무시) → 3) 성별로 후보 존 압축
  → 4) 유사도(바이그램) 보조 매칭.
"""
import sys, os, json, re, collections, datetime, unicodedata


def nfc(s):
    return unicodedata.normalize('NFC', s)


def argv_value(flag, default=''):
    args = sys.argv[1:]
    for i, a in enumerate(args):
        if a == flag and i + 1 < len(args):
            return args[i + 1]
        if a.startswith(flag + '='):
            return a.split('=', 1)[1]
    return default


def month_of_args():
    """--month 11|12 (기본 11). 자료 파일 이름의 '11월/12월' 과 맞춘다."""
    m = argv_value('--month', '')
    if m:
        return m.strip()[-2:].zfill(2)
    for a in sys.argv[1:]:
        if a.lower().endswith('.pdf'):
            n = nfc(os.path.basename(a))
            hit = re.search(r'(\d{1,2})\s*월', n)
            if hit:
                return hit.group(1).zfill(2)
    return '11'


def find_pdf(month='11'):
    for arg in sys.argv[1:]:
        if arg.lower().endswith('.pdf') and os.path.exists(arg):
            return arg
    # 파일명이 NFD(자모 분리)로 저장된 경우가 있어 디렉터리를 직접 훑는다.
    # 12월은 '조닝맵' 파일이 따로 없어 '인스토어 플랜' 전체본에서 조닝맵 구간을 읽는다.
    keys = ('조닝맵',) if month == '11' else ('인스토어 플랜', '조닝맵')
    for base in ('attachments', 'work', 'downloads'):
        if not os.path.isdir(base):
            continue
        for day in sorted(os.listdir(base), reverse=True):
            d = os.path.join(base, day)
            if not os.path.isdir(d):
                continue
            cands = []
            for fn in os.listdir(d):
                name = nfc(fn)
                if not name.lower().endswith('.pdf'):
                    continue
                if not any(k in name for k in keys):
                    continue
                if month != '11' and (month + '월') not in name:
                    continue
                cands.append(os.path.join(d, fn))
            if cands:
                return sorted(cands)[0]
    return ''


# 존 메타데이터 — 코드, 표시 이름, 성별, 종류, 카테고리, 용량, 비고
# kind: vp(입구 고정) / focus(전면) / base(기본 벽장) / cash(계산대)
ZONE_META = {
    'vp':       ('VP', 'CITY LEISURE', '공용', 'vp', ['아우터', '스웻·후드', '팬츠', '니트·가디건', '셔츠·블라우스'], 6, '입구 VP · 11월 고정 레이아웃'),
    'vp-ut':    ('VP', 'UTILITY', '남성', 'vp', ['아우터', '팬츠'], 4, '입구 VP · 유틸리티 고정'),
    'vp-poet':  ('VP', 'POET GIRL', '우먼', 'vp', ['아우터', '원피스·스커트', '니트·가디건'], 4, '우먼 VP · 고정'),
    'm1-al':    ('M1', 'ALESSANDRO', '남성', 'focus', ['아우터', '니트·가디건', '셔츠·블라우스'], 10, '컨템포러리'),
    'm1-coat':  ('M1', 'BALMACAAN COAT & VICTORIA WOOL', '남성', 'base', ['아우터', '니트·가디건'], 10, '코트·울'),
    'm2-ww1':   ('M2', 'WORK WEAR 1', '남성', 'base', ['아우터', '셔츠·블라우스', '팬츠', '데님'], 12, '워크웨어'),
    'm2-ww2':   ('M2', 'WORK WEAR 2', '남성', 'base', ['아우터', '스웻·후드', '니트·가디건'], 10, ''),
    'm3-ng':    ('M3', 'NEO GRUNGE', '남성', 'focus', ['아우터', '스웻·후드', '데님'], 8, ''),
    'm4-den':   ('M4', 'ESSENTIAL DENIM', '남성', 'base', ['데님', '팬츠'], 8, '12월 조닝맵: ESSENTIAL DENIM (& LEATHER JACKETS)'),
    'm5-nb':    ('M5', 'NEW BASIC', '남성', 'base', ['니트·가디건', '티셔츠', '이너웨어'], 10, ''),
    'f1-he':    ('F1', 'Heliot Emil', '남성', 'focus', ['아우터', '니트·가디건', '팬츠'], 6, '컬래버'),
    'f1-plus':  ('F1', 'PLUS LINE', '우먼', 'base', ['아우터', '니트·가디건', '팬츠'], 8, '플러스 사이즈'),
    'f1-cw':    ('F1', 'CITY WORKERS', '남성', 'base', ['아우터', '셔츠·블라우스', '팬츠'], 10, '남성 F1 (12월 조닝맵 p.49–52)'),
    'f1-cg':    ('F1', 'CORPORATE GIRL', '우먼', 'base', ['아우터', '니트·가디건', '팬츠'], 6, '도면·조닝맵 모두 상품 목록 없음(스타일링 섹션)'),
    'f2-wk':    ('F2', 'WASHABLE KNIT', '남성', 'base', ['니트·가디건'], 6, '남성 F2 (12월 조닝맵 p.53)'),
    'f2-cf':    ('F2', 'CONTEMPORARY FORMAL', '우먼', 'base', ['아우터', '원피스·스커트', '셔츠·블라우스'], 10, ''),
    'f2-ef':    ('F2', 'ESSENTIAL FORMAL', '공용', 'base', ['셔츠·블라우스', '아우터', '팬츠', '니트·가디건'], 10, '남성 F2(p.54–56) + 우먼 F2(p.85) 공용 존'),
    'w1-cl':    ('W1', 'CITY LEISURE', '우먼', 'focus', ['아우터', '스웻·후드', '팬츠'], 8, ''),
    'w2-dg':    ('W2', 'DOWNTOWN GIRL', '우먼', 'base', ['아우터', '니트·가디건'], 8, ''),
    'w2-knit':  ('W2', 'ESSENTIAL KNIT', '우먼', 'base', ['니트·가디건'], 8, ''),
    'w3-sg':    ('W3', 'SOFT GRANOLA GIRL', '우먼', 'focus', ['아우터', '스웻·후드', '팬츠'], 10, '다운·후리스'),
    'w4-basic': ('W4', 'BASIC ZONE', '우먼', 'base', ['티셔츠', '스웻·후드', '팬츠', '이너웨어'], 10, ''),
    'w5-gp':    ('W5', 'GIRLISH PUNK', '우먼', 'focus', ['아우터', '원피스·스커트', '니트·가디건'], 8, ''),
    'w6-den':   ('W6', 'ESSENTIAL DENIM', '우먼', 'base', ['데님', '원피스·스커트'], 8, ''),
    'w-cotton': ('', 'COTTON OUTER & COTTON PANTS', '우먼', 'base', ['아우터', '팬츠'], 8, '축소 존'),
}

ZONE_ORDER = ['vp', 'vp-ut', 'vp-poet', 'm1-al', 'm1-coat', 'm2-ww1', 'm2-ww2', 'm3-ng',
              'm4-den', 'm5-nb', 'f1-he', 'f1-plus', 'f1-cw', 'f1-cg', 'f2-wk', 'f2-cf',
              'f2-ef', 'w1-cl', 'w2-dg', 'w2-knit', 'w3-sg', 'w4-basic', 'w5-gp',
              'w6-den', 'w-cotton']

HEADER = re.compile(r'\|\s*([^|]+)$')

# 헤더 문자열 → 존 id. 위에서부터 먼저 맞는 것을 쓴다.
HEADER_MAP = [
    (re.compile(r'^VP\s*:\s*CITY\s*LEISURE', re.I), 'vp'),
    (re.compile(r'^VP\s*:\s*UTILITY', re.I), 'vp-ut'),
    (re.compile(r'^VP\s*:\s*POET\s*GIRL', re.I), 'vp-poet'),
    (re.compile(r'^M1\s*:\s*ALESSANDRO', re.I), 'm1-al'),
    (re.compile(r'^M1\s*:\s*BALMACAAN', re.I), 'm1-coat'),
    (re.compile(r'^M2\s*:\s*WORK\s*WEAR\s*1', re.I), 'm2-ww1'),
    (re.compile(r'^M2\s*:\s*WORK\s*WEAR\s*2', re.I), 'm2-ww2'),
    (re.compile(r'^M2\s*:\s*WORK\s*WEAR\s*$', re.I), ''),        # 구분 페이지 — 상품 없음
    (re.compile(r'^M3\s*:\s*NEO', re.I), 'm3-ng'),
    (re.compile(r'^M4\s*:\s*ESSENTIAL\s*DENIM', re.I), 'm4-den'),
    (re.compile(r'^M5\s*:\s*NEW', re.I), 'm5-nb'),
    (re.compile(r'^F1\s*:\s*HELIOT', re.I), 'f1-he'),
    (re.compile(r'^F1\s*:\s*PLUS', re.I), 'f1-plus'),
    (re.compile(r'^F1\s*:\s*CITY\s*WORKERS', re.I), 'f1-cw'),
    (re.compile(r'^F1\s*:\s*CORPORATE', re.I), 'f1-cg'),
    (re.compile(r'^F2\s*:\s*WASHABLE', re.I), 'f2-wk'),
    (re.compile(r'^F2\s*:\s*CONTEMPORARY', re.I), 'f2-cf'),
    (re.compile(r'^F2\s*:\s*ESSENTIAL\s*FORMAL', re.I), 'f2-ef'),
    (re.compile(r'^W1\s*:\s*CITY', re.I), 'w1-cl'),
    (re.compile(r'^W2\s*:\s*DOWNTOWN', re.I), 'w2-dg'),
    (re.compile(r'^W2\s*:\s*ES+TENTIAL\s*KNIT', re.I), 'w2-knit'),
    (re.compile(r'^W3\s*:\s*SOFT', re.I), 'w3-sg'),
    (re.compile(r'^W4\s*:\s*BASIC', re.I), 'w4-basic'),
    (re.compile(r'^W5\s*:\s*GIRLISH', re.I), 'w5-gp'),
    (re.compile(r'^W6\s*:\s*ESSENTIAL\s*DENIM', re.I), 'w6-den'),
    (re.compile(r'^COTTON\s*OUTER', re.I), 'w-cotton'),
]

SKIP_BLOCK = re.compile(r'IN-STORE\s*PLAN\s*GUIDE|오프라인사업실|VMD팀')
MARKER_ONLY = re.compile(r'^(특점|Large|축소|Small|\d+)$')
SECTION_ONLY = re.compile(r'^(카토준\s*스타일링|플러스\s*라인\s*니트|함께\s*매치.*|기타.*)$')


def clean_block(t):
    t = t.replace('\n', '')
    t = re.sub(r'\s+', ' ', t).strip()
    return t


def zone_of_header(text):
    m = HEADER.search(text.strip())
    if not m:
        return None
    body = re.sub(r'\s+', ' ', m.group(1)).strip()
    body = re.sub(r'\s*\((?:Large|특점|축소)\)\s*$', '', body).strip()
    for rx, zid in HEADER_MAP:
        if rx.search(body):
            return zid
    return None


def split_merged(text):
    """한 칸에 두 상품이 붙어 나온 경우를 나눈다.

    '우먼즈 페이크 퍼 하이 넥 재킷 [웜 그레이][한소희 PICK] 우먼즈 슬림 핏 셔츠 [화이트]'
    → 두 개의 상품명
    """
    parts = []
    rest = text
    while True:
        m = re.search(r'\](?=\[[^\]]{1,16}\]\s*[가-힣A-Za-z])', rest)
        if not m:
            parts.append(rest)
            break
        cut = m.start() + 1
        parts.append(rest[:cut])
        rest = rest[cut:]
    return [p.strip() for p in parts if p.strip()]


TAG_RX = re.compile(r'^\s*\[([^\]]*)\]\s*')


def parse_item(text):
    """상품명 문자열 → {name, color, tags}"""
    t = text.strip()
    tags = []
    while True:
        m = TAG_RX.match(t)
        if not m:
            break
        # 뒤에 상품명이 남아 있을 때만 태그로 본다(상품명 자체가 [..] 인 경우 방지)
        if len(t) - m.end() < 4:
            break
        tags.append(m.group(1).strip())
        t = t[m.end():].strip()
    color = ''
    m = re.search(r'\[([^\[\]]{1,24})\]\s*$', t)
    if m and m.start() >= 2:
        color = m.group(1).strip()
        t = t[:m.start()].strip()
    name = re.sub(r'\s+', ' ', t).strip()
    name = name.replace('[', '').replace(']', '').strip()
    if len(name) < 2:
        return None
    # 'Large'·'특점' 같은 크기·구분 표시만 남은 칸은 상품이 아니다
    if re.fullmatch(r'(Large|Small|특점|축소|\d+)(\s*(Large|Small|특점|축소|\d+))*', name):
        return None
    return {'name': name, 'color': color, 'tags': tags}


def extract_pdf(path):
    import pymupdf
    doc = pymupdf.open(path)
    zones = collections.OrderedDict()
    cur = None
    pages = {}
    for pi, page in enumerate(doc):
        blocks = page.get_text('blocks')
        blocks.sort(key=lambda b: (round(b[1] / 4), round(b[0])))   # 행 우선, 같은 행은 왼쪽부터
        for b in blocks:
            txt = clean_block(b[4])
            if not txt:
                continue
            if '|' in txt[:80]:
                zid = zone_of_header(txt)
                if zid is not None:
                    cur = zid or None
                    if cur:
                        zones.setdefault(cur, {'items': [], 'pages': set()})
                        zones[cur]['pages'].add(pi + 1)
                    continue
            if SKIP_BLOCK.search(txt):
                continue
            if cur is None:
                continue
            if MARKER_ONLY.match(txt) or SECTION_ONLY.match(txt):
                continue
            for part in split_merged(txt):
                it = parse_item(part)
                if not it:
                    continue
                it['page'] = pi + 1
                zones[cur]['items'].append(it)
    return zones


def extract_doc_text(path):
    """PDF 가 없을 때 쓰는 보조 경로 — 문서 텍스트 덤프에서 상품명 줄을 모은다."""
    text = open(path, encoding='utf-8').read()
    zones = collections.OrderedDict()
    cur = None
    for line in text.split('\n'):
        ls = line.strip()
        if not ls:
            continue
        if ls.startswith('|'):
            zid = zone_of_header(ls)
            if zid is not None:
                cur = zid or None
                if cur:
                    zones.setdefault(cur, {'items': [], 'pages': set()})
            continue
        if cur is None or SKIP_BLOCK.search(ls) or MARKER_ONLY.match(ls):
            continue
        m = re.search(r'(\[[^\]]*\][^\[\]]*\[[^\]]*\])\s*$', ls)
        if not m:
            continue
        it = parse_item(m.group(1))
        if it:
            zones[cur]['items'].append(it)
    return zones


def exclusive_flag(uniq):
    """브랜드·컬래버 전용 존 판별.

    존의 모든 상품이 같은 태그(예: [알레산드로 푼제티], [엘리엇 에밀 컬래버])를 달고 있으면
    그 존은 그 브랜드 상품만 진열하는 자리다. 이런 존에 카테고리만 보고 다른 상품을
    배치하면 '알렉산드로 아닌 상품이 알렉산드로 조닝으로' 들어가는 오매칭이 된다.
    """
    if not uniq:
        return False
    names = set(it['name'] for it in uniq)
    if len(names) > 20:          # 상품 종류가 많은 일반 존
        return False
    tag = None
    for it in uniq:
        tags = [t for t in it.get('tags', []) if t]
        if not tags:
            return False
        if tag is None:
            tag = tags[0]
        elif tag not in tags:
            return False
    return bool(tag)


def build_zones(raw):
    out = []
    for zid in ZONE_ORDER:
        if zid not in raw:
            continue
        code, name, gender, kind, cats, cap, note = ZONE_META[zid]
        items = raw[zid]['items']
        seen, uniq = set(), []
        for it in items:
            key = (it['name'], it['color'])
            if key in seen:
                continue
            seen.add(key)
            uniq.append({'name': it['name'], 'color': it['color'], 'tags': it['tags']})
        products = []
        for it in uniq:
            if it['name'] not in products:
                products.append(it['name'])
        # 표시 라벨: 'NEO GRUNGE (M3)'
        label = name + (' (' + code + ')' if code else '')
        out.append({
            'id': zid, 'code': code, 'name': name, 'label': label,
            'gender': gender, 'kind': kind, 'cats': cats, 'cap': cap, 'note': note,
            'fixed': kind == 'vp',
            'exclusive': exclusive_flag(uniq),
            'brandTag': (uniq[0]['tags'][0] if exclusive_flag(uniq) else ''),
            'pages': sorted(raw[zid]['pages']),
            'itemCount': len(uniq), 'products': products,
            'items': uniq,
        })
    return out


def build_demo(zones):
    """데모 판매·VM 데이터에서 가상의 조닝맵을 만든다 (공개 저장소용)."""
    def load(path, var):
        src = open(path, encoding='utf-8').read()
        m = re.search(r'window\.%s\s*=\s*(?:window\.%s\s*\|\|\s*)?(\{.*\});\s*$' % (var, var), src, re.S)
        return json.loads(m.group(1))

    sales = load('seongsuiro-system/data/demo/sales-demo.js', 'SEONGSUIRO_SEED')
    vm = load('seongsuiro-system/data/demo/vm-demo.js', 'SEONGSUIRO_VM')
    by_code = {}
    for it in vm.get('items', []):
        by_code[it.get('code')] = it
    texts = collections.defaultdict(list)
    zones = vm.get('zones', [])
    for si, st in enumerate(sales.get('styles', [])):
        code, name = st[0], st[1]
        it = by_code.get(code) or {}
        cat = it.get('item') or ''
        gender = '우먼' if '우먼' in ((it.get('gender') or '') + (st[2] or '')) else '남성'
        cands = [z for z in zones
                 if z['gender'] in ('공용', gender) and cat and cat in z['cats']]
        if not cands:
            cands = [z for z in zones if z['gender'] in ('공용', gender)] or zones[:1]
        pick = cands[si % len(cands)]['id'] if cands else None
        if not pick:
            continue
        m = re.match(r'^\s*((?:\[[^\]]*\]\s*)*)(.+?)\s*(\[[^\]]*\]\s*)?$', name)
        body = m.group(2) if m else name
        texts[pick].append({'name': body, 'color': (m.group(3) or '').strip(' []'), 'tags': []})

    out = []
    for z in vm.get('zones', []):
        items, seen = [], set()
        for it in texts.get(z['id'], []):
            k = (it['name'], it['color'])
            if k in seen:
                continue
            seen.add(k)
            items.append(it)
        products = []
        for it in items:
            if it['name'] not in products:
                products.append(it['name'])
        code = z['name'].split(' : ')[0] if ' : ' in z['name'] else ''
        nm = z['name'].split(' : ')[-1]
        out.append({
            'id': z['id'], 'code': code,
            'name': nm, 'label': nm + (' (' + code + ')' if code else ''),
            'gender': z['gender'], 'kind': z.get('kind', 'base'),
            'cats': z.get('cats', []), 'cap': z.get('cap', 8), 'note': z.get('note', ''),
            'fixed': z.get('kind') == 'vp',
            'pages': [], 'itemCount': len(items), 'products': products, 'items': items,
        })
    return out


def main():
    month = month_of_args()
    pdf = find_pdf(month)
    if pdf:
        raw = extract_pdf(pdf)
        source = os.path.basename(nfc(pdf))
    else:
        doc = 'work/zoning_doc_full.txt'
        raw = extract_doc_text(doc)
        source = doc
    zones = build_zones(raw)
    total_items = sum(z['itemCount'] for z in zones)
    source_label = ('12월 인스토어 플랜_조닝맵(공유용) · 85p PDF' if month != '11'
                    else '11월 인스토어 플랜_조닝맵(공유용) · 66p PDF')
    payload = {
        'meta': {
            'source': source_label,
            'sourceFile': source,
            'month': month,
            'generatedAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
            'zoneCount': len(zones),
            'itemCount': total_items,
            'fixedZones': [z['id'] for z in zones if z['fixed']],
            'exclusiveZones': [z['id'] for z in zones if z['exclusive']],
        },
        'zones': zones,
    }
    body = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
    month_txt = ('12월' if month != '11' else '11월')
    open('seongsuiro-system/data/zoning-seed.js', 'w', encoding='utf-8').write(
        '/* 조닝맵 시드 — 성수이로점 ' + month_txt + ' 조닝맵 존별 상품 목록 (build_zoning_seed.py로 생성). 공개 배포용. */\n'
        'window.SEONGSUIRO_ZONING = window.SEONGSUIRO_ZONING || ' + body + ';\n')
    print('zones', len(zones), 'items', total_items, 'products', sum(len(z['products']) for z in zones),
          'bytes', len(body.encode()), 'source', source)
    for z in zones:
        print('  %-10s %-34s %3d개 상품 / %3d 컬러  p.%s%s' %
              (z['id'], z['label'], len(z['products']), z['itemCount'], z['pages'],
               '  [전용:' + z['brandTag'] + ']' if z['exclusive'] else ''))

    demo = build_demo(zones)
    body2 = json.dumps({'meta': {'source': '데모 조닝맵 (가상)', 'zoneCount': len(demo),
                                 'itemCount': sum(z['itemCount'] for z in demo), 'fixedZones': []},
                        'zones': demo}, ensure_ascii=False, separators=(',', ':'))
    # 데모 조닝은 월별 실데이터와 무관하게 데모 판매·VM 데이터에서만 만든다.
    # weekly-ui·compare-ui 가 SEONGSUIRO_ZONING_DEMO 를 직접 읽으므로 별칭도 남긴다.
    if argv_value('--demo', '1') != '0':
        open('seongsuiro-system/data/demo/zoning-demo.js', 'w', encoding='utf-8').write(
            '/* 데모 조닝맵 — 실데이터가 없을 때만 사용됩니다. */\n'
            'window.SEONGSUIRO_ZONING_DEMO = window.SEONGSUIRO_ZONING_DEMO || ' + body2 + ';\n'
            'window.SEONGSUIRO_ZONING = window.SEONGSUIRO_ZONING || window.SEONGSUIRO_ZONING_DEMO;\n')
        print('demo zones', len(demo), 'bytes', len(body2.encode()))


if __name__ == '__main__':
    main()
