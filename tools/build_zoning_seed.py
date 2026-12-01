#!/usr/bin/env python3
"""조닝맵 시드 생성 — 11월 인스토어 플랜 조닝맵 문서 → 존별 상품명 텍스트

입력
  work/zoning_doc_full.txt   11월 인스토어 플랜_조닝맵(공유용) 문서 텍스트
출력
  seongsuiro-system/data/zoning-seed.js          (내부 · 공개 저장소 제외)
  seongsuiro-system/data/demo/zoning-demo.js     (공개용 데모 조닝)

판매 RAW 의 상품명을 존별 상품명 텍스트에 부분 일치시켜 조닝별 매출을 계산한다.
상품명이 두 개 이상 존에 걸리면 모호(multi)로 두고 집계에서 제외한다.
"""
import sys, json, re, collections, datetime, os

DOC = sys.argv[1] if len(sys.argv) > 1 else 'work/zoning_doc_full.txt'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'seongsuiro-system/data/zoning-seed.js'
DEMO_OUT = 'seongsuiro-system/data/demo/zoning-demo.js'

HEADER = re.compile(r'\|\s*([^\n|]+?)\s*$')
CODE = re.compile(r'^((?:VP|M[1-5]|W[1-6]|F[1-2]))\s*:\s*(.+)$')

# 문서의 존 이름 → (id, 표시 이름, 성별)
# 순서가 중요: 더 긴 이름을 먼저 비교한다.
ZONE_TABLE = [
    ('BALMACAAN COAT & VICTORIA WOOL', 'm1-coat', 'M1 : BALMACAAN COAT & VICTORIA WOOL', '남성', 'M1'),
    ('ESSENTIAL DENIM (& LEATHER JACKETS)', 'm4-den', 'M4 : ESSENTIAL DENIM', '남성', 'M4'),
    ('CONTEMPORARY FORMAL', 'f2-cf', 'F2 : CONTEMPORARY FORMAL', '우먼', 'F2'),
    ('ESSENTIAL FORMAL', 'f2-ef', 'F2 : ESSENTIAL FORMAL', '우먼', 'F2'),
    ('SOFT GRANOLRA GIRL', 'w3-sg', 'W3 : SOFT GRANOLRA GIRL', '우먼', 'W3'),
    ('WORK WEAR 1', 'm2-ww1', 'M2 : WORK WEAR 1', '남성', 'M2'),
    ('WORK WEAR 2', 'm2-ww2', 'M2 : WORK WEAR 2', '남성', 'M2'),
    ('WORK WEAR', 'm2-ww', 'M2 : WORK WEAR', '남성', 'M2'),
    ('NEO GRUNGE', 'm3-ng', 'M3 : NEO GRUNGE', '남성', 'M3'),
    ('ESSENTIAL DENIM', 'm4-den', 'M4 : ESSENTIAL DENIM', '남성', 'M4'),
    ('NEW BASIC', 'm5-nb', 'M5 : NEW BASIC', '남성', 'M5'),
    ('DOWNTOWN GIRL', 'w2-dg', 'W2 : DOWNTOWN GIRL', '우먼', 'W2'),
    ('ESSENTIAL KNIT', 'w2-knit', 'W2 : ESSENTIAL KNIT', '우먼', 'W2'),
    ('ESSTENTIAL KNIT', 'w2-knit', 'W2 : ESSENTIAL KNIT', '우먼', 'W2'),
    ('CITY WORKERS', 'f1-cw', 'F1 : CITY WORKERS', '우먼', 'F1'),
    ('CORPORATE GIRL', 'f1-cg', 'F1 : CORPORATE GIRL', '우먼', 'F1'),
    ('PLUS LINE', 'f1-plus', 'F1 : PLUS LINE', '우먼', 'F1'),
    ('WASHABLE KNIT', 'f2-wk', 'F2 : WASHABLE KNIT', '우먼', 'F2'),
    ('BASIC ZONE', 'w4-basic', 'W4 : BASIC ZONE', '우먼', 'W4'),
    ('GIRLISH PUNK', 'w5-gp', 'W5 : GIRLISH PUNK', '우먼', 'W5'),
    ('CITY LEISURE', 'vp', 'VP : CITY LEISURE', '공용', 'VP'),
    ('ALESSANDRO', 'm1-al', 'M1 : ALESSANDRO', '남성', 'M1'),
    ('Heliot Emil', 'f1-he', 'F1 : Heliot Emil', '남성', 'F1'),
    ('UTILITY', 'vp-ut', 'VP : UTILITY', '남성', 'VP'),
    ('POET GIRL', 'vp-poet', 'VP : POET GIRL', '우먼', 'VP'),
]

ZONE_ORDER = ['vp', 'vp-ut', 'vp-poet', 'm1-al', 'm1-coat', 'm2-ww', 'm2-ww1', 'm2-ww2',
              'm3-ng', 'm4-den', 'm5-nb', 'f1-he', 'f1-plus', 'f1-cw', 'f1-cg',
              'f2-wk', 'f2-cf', 'f2-ef', 'w1-cl', 'w2-dg', 'w2-knit', 'w3-sg',
              'w4-basic', 'w5-gp', 'w6-den', 'w-cotton']


def canon(header):
    """문서의 존 헤더 → (id, 표시 이름, 성별)"""
    n = re.sub(r'\s+', ' ', header).strip()
    n = re.sub(r'\s*(Large|특점|축소)\s*$', '', n).strip()
    n = re.sub(r'\s*\(\)\s*$', '', n).strip()
    m = CODE.match(n)
    if not m:
        if n.startswith('COTTON OUTER'):
            return 'w-cotton', 'COTTON OUTER & COTTON PANTS', '우먼'
        return None
    code, rest = m.group(1), m.group(2).strip()
    for base, zid, name, gender, _pfx in ZONE_TABLE:
        if rest.startswith(base):
            # 같은 이름이 남성/우먼에 모두 있는 존 구분
            if base == 'CITY LEISURE':
                if code == 'VP':
                    return 'vp', 'VP : CITY LEISURE', '공용'
                if code == 'W1':
                    return 'w1-cl', 'W1 : CITY LEISURE', '우먼'
            if base == 'ESSENTIAL DENIM' and code == 'W6':
                return 'w6-den', 'W6 : ESSENTIAL DENIM', '우먼'
            if base == 'ESSENTIAL KNIT' and code.startswith('W'):
                return 'w2-knit', 'W2 : ESSENTIAL KNIT', '우먼'
            return zid, name, gender
    return None


def norm(s):
    return re.sub(r'\s+', '', s)


def parse_doc(text):
    sections = []
    cur = None
    for line in text.split('\n'):
        ls = line.strip().lstrip('\ufeff')
        m = HEADER.search(ls)
        part = m.group(1).strip() if m else ''
        if m and (':' in part or part.upper().startswith('COTTON')):
            cur = {'zone': canon(part), 'buf': []}
            sections.append(cur)
        elif cur is not None:
            cur['buf'].append(line)
    zones = collections.OrderedDict()
    for s in sections:
        if not s['zone']:
            continue
        zid, name, gender = s['zone']
        rec = zones.setdefault(zid, {'id': zid, 'name': name, 'gender': gender, 'buf': []})
        rec['buf'].append('\n'.join(s['buf']))
    out = []
    for zid in ZONE_ORDER:
        if zid not in zones:
            continue
        z = zones[zid]
        out.append({'id': z['id'], 'name': z['name'], 'gender': z['gender'],
                    'text': norm(' '.join(z['buf']))})
    return out


def build_demo():
    """데모 판매·VM 데이터에서 가상의 조닝맵을 만든다 (공개 저장소용)."""
    def load(path, var):
        src = open(path, encoding='utf-8').read()
        m = re.search(r'window\.%s\s*=\s*(?:window\.%s\s*\|\|\s*)?(\{.*\});\s*$' % (var, var), src, re.S)
        return json.loads(m.group(1))

    sales = load('seongsuiro-system/data/demo/sales-demo.js', 'SEONGSUIRO_SEED')
    vm = load('seongsuiro-system/data/demo/vm-demo.js', 'SEONGSUIRO_VM')
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

    # 카테고리 판정은 앱과 같은 규칙을 쓰기 어렵기 때문에 VM 아이템의 item 값을 쓴다.
    by_code = {}
    for it in vm.get('items', []):
        by_code[it['code']] = it
    zones = []
    for z in vm.get('zones', []):
        zones.append({'id': z['id'], 'name': z['name'], 'gender': z['gender'], 'text': ''})
    texts = collections.defaultdict(list)
    for st in sales.get('styles', []):
        code, name = st[0], st[1]
        it = by_code.get(code) or {}
        cat = it.get('item') or ''
        gender = '남성' if '우먼' not in (it.get('gender') or '') + st[2] else '우먼'
        pick = None
        for z in vm.get('zones', []):
            if z['gender'] not in ('공용', gender):
                continue
            if cat and cat in z['cats']:
                pick = z['id']
                if z['kind'] == 'base':
                    break
        if not pick:
            pick = vm['zones'][0]['id'] if vm.get('zones') else 'vp'
        texts[pick].append(norm(name))
    out = []
    for z in zones:
        out.append({'id': z['id'], 'name': z['name'], 'gender': z['gender'],
                    'text': ''.join(texts.get(z['id'], []))})
    return out


def main():
    text = open(DOC, encoding='utf-8').read()
    zones = parse_doc(text)
    payload = {
        'meta': {
            'source': '11월 인스토어 플랜_조닝맵(공유용) · 존별 상품명',
            'generatedAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
            'zoneCount': len(zones),
        },
        'zones': zones,
    }
    body = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
    open(OUT, 'w', encoding='utf-8').write(
        '/* 조닝맵 시드 — 존별 상품명 텍스트 (build_zoning_seed.py). 내부 자료. */\n'
        'window.SEONGSUIRO_ZONING = window.SEONGSUIRO_ZONING || ' + body + ';\n')
    print('zones', len(zones), 'chars', sum(len(z['text']) for z in zones), 'bytes', len(body.encode()))
    print(' / '.join(z['name'] for z in zones))

    demo = build_demo()
    body2 = json.dumps({'meta': {'source': '데모 조닝맵 (가상)', 'zoneCount': len(demo)}, 'zones': demo},
                       ensure_ascii=False, separators=(',', ':'))
    open(DEMO_OUT, 'w', encoding='utf-8').write(
        '/* 데모 조닝맵 — 실데이터가 없을 때만 사용됩니다. */\n'
        'window.SEONGSUIRO_ZONING = window.SEONGSUIRO_ZONING || ' + body2 + ';\n')
    print('demo zones', len(demo), 'bytes', len(body2.encode()))


if __name__ == '__main__':
    main()
