#!/usr/bin/env python3
"""판매 RAW 엑셀 -> 웹앱 시드 데이터(sales-seed.js) 생성기.

입력: 구글 드라이브 '성수이로 신상 전개 체크' > '판매 RAW' 탭을 xlsx로 내려받은 파일
출력: data/sales-seed.js  (window.SEONGSUIRO_SEED = {...})
"""
import json
import os
import sys
import datetime
import openpyxl

SRC = sys.argv[1] if len(sys.argv) > 1 else 'work/shinsang_fresh.xlsx'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'seongsuiro-system/data/sales-seed.js'

wb = openpyxl.load_workbook(SRC, read_only=True, data_only=True)


def pick_sheet(wb):
    """'판매 RAW' 시트를 고른다 — '11월 판매 RAW' 처럼 앞에 기간이 붙어도 찾는다."""
    names = list(wb.sheetnames)
    if '판매 RAW' in names:
        return wb['판매 RAW']
    for nm in names:
        if nm.strip().upper().endswith('판매 RAW'):
            return wb[nm]
    for nm in names:
        if '판매 RAW' in nm:
            return wb[nm]
    raise SystemExit('판매 RAW 시트를 찾지 못했습니다: ' + ', '.join(names))


ws = pick_sheet(wb)
it = ws.iter_rows(values_only=True)
header = [str(h).strip() if h is not None else '' for h in next(it)]
ix = {h: i for i, h in enumerate(header)}


def find_col(candidates):
    for c in candidates:
        for h, i in ix.items():
            if h.strip().lower() == c.lower():
                return i
    for c in candidates:
        for h, i in ix.items():
            if c.lower() in h.strip().lower():
                return i
    return None


def s(v):
    return '' if v is None else str(v).strip()

# tax-free 여부 — 'Y'(외국인·택스프리) / 'N'(국내 회원). 열이 없으면 10번째 값을 비운다.
TF_IX = find_col(['tax-free 여부', 'taxfree', 'tax-free', 'tax free', '택스프리', '면세여부', '면세 여부'])


def tax_free(v):
    t = s(v).upper()
    if t in ('Y', '1', 'T', 'TRUE', 'YES', '예', '면세', '외국인'):
        return 'Y'
    if t in ('N', '0', 'F', 'FALSE', 'NO', '아니오', '국내'):
        return 'N'
    return ''

days, day_idx = [], {}
receipt_idx = {}
styles, style_idx = [], {}
rows = []
brands = []
tax_free_rows = 0

for r in it:
    d = r[ix['판매일자']]
    if not isinstance(d, datetime.datetime):
        continue
    day = d.strftime('%Y-%m-%d')
    if day not in day_idx:
        day_idx[day] = len(days)
        days.append(day)
    di = day_idx[day]

    t = r[ix['판매시간']]
    hour = -1
    if isinstance(t, datetime.time):
        hour = t.hour
    elif isinstance(t, datetime.datetime):
        hour = t.hour

    rc = s(r[ix['영수증번호']])
    key = day + '#' + rc
    if key not in receipt_idx:
        receipt_idx[key] = len(receipt_idx)
    ri = receipt_idx[key]

    code = s(r[ix['스타일코드']])
    name = s(r[ix['상품명']])
    brand = s(r[ix['브랜드명']])
    sk = code + '|' + name
    if sk not in style_idx:
        style_idx[sk] = len(styles)
        styles.append([code, name, brand, r[ix['정상가']]])
    si = style_idx[sk]

    opt = r[ix['옵션명']]
    if isinstance(opt, float) and opt.is_integer():
        opt = str(int(opt))
    else:
        opt = s(opt)

    tf = tax_free(r[TF_IX]) if TF_IX is not None else ''
    if tf:
        tax_free_rows += 1

    rows.append([
        di, hour, ri, si, opt,
        r[ix['판매수량']] or 0,
        r[ix['판매금액']] or 0,
        r[ix['실결제금액']] or 0,
        r[ix['정상가 합산']] or 0,
        tf,
    ])

payload = {
    'meta': {
        'source': '성수이로 신상 전개 체크 · 판매 RAW',
        'sheetId': os.environ.get('SALES_SHEET_ID', ''),
        'store': os.environ.get('STORE_NAME', '무신사 스탠다드'),
        'period': {'from': days[0], 'to': days[-1]},
        'days': len(days),
        'rows': len(rows),
        'receipts': len(receipt_idx),
        'styles': len(styles),
        'hasTaxFree': TF_IX is not None,
        'taxFreeRows': tax_free_rows,
        'generatedAt': datetime.datetime.now().strftime('%Y-%m-%d %H:%M'),
    },
    'days': days,
    'styles': styles,
    'rows': rows,
}

body = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
js = ('/* 성수이로점 판매 시드 데이터 — build_seed.py 로 생성. 직접 수정하지 마세요. */\n'
      'window.SEONGSUIRO_SEED = ' + body + ';\n')
with open(OUT, 'w', encoding='utf-8') as f:
    f.write(js)

print('days', len(days), days[0], '~', days[-1])
print('rows', len(rows), 'receipts', len(receipt_idx), 'styles', len(styles))
print('tax-free rows', tax_free_rows, '(column', ('tax-free' if TF_IX is not None else 'none') + ')')
print('bytes', len(js.encode('utf-8')))
