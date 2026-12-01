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
ws = wb['판매 RAW']
it = ws.iter_rows(values_only=True)
header = [str(h).strip() if h is not None else '' for h in next(it)]
ix = {h: i for i, h in enumerate(header)}

def s(v):
    return '' if v is None else str(v).strip()

days, day_idx = [], {}
receipt_idx = {}
styles, style_idx = [], {}
rows = []
brands = []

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

    rows.append([
        di, hour, ri, si, opt,
        r[ix['판매수량']] or 0,
        r[ix['판매금액']] or 0,
        r[ix['실결제금액']] or 0,
        r[ix['정상가 합산']] or 0,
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
print('bytes', len(js.encode('utf-8')))
