#!/usr/bin/env python3
"""구글 드라이브의 매일 입고정보 파일 → data/vm-data.js 입고 예정 갱신

드라이브에는 매장마다 `YYYY-MM-DD(요일)_<매장>_입고정보.xlsx` 파일이 하루 단위로 올라온다.
이 스크립트는 그중 성수이로점(파일명 `성수` / `성수이로`) 파일을 찾아 내려받고,
`스타일 컬러코드 · 요청수량 · 비고` 를 읽어 vm-data.js 의 inQty / inDate 를 다시 채운다.

사용
  python3 seongsuiro-system/tools/update_inbound_from_drive.py            # 오늘~+7일 파일
  python3 seongsuiro-system/tools/update_inbound_from_drive.py --days-back 0 --days-ahead 7
  python3 seongsuiro-system/tools/update_inbound_from_drive.py --dry-run  # 내려받기·갱신 없이 목록만
  python3 seongsuiro-system/tools/update_inbound_from_drive.py --file work/inbound/2026-12-04_성수_입고정보.xlsx
        (드라이브 없이 로컬 파일만 반영 — 테스트·수동 반영용)

동작
  1) `gog --readonly drive search --raw-query "name contains '입고정보'"` 로 파일 목록
  2) 파일명에서 날짜·매장을 읽어 성수이로점 + 기간 조건만 남김
  3) `gog drive download` 로 work/inbound/ 에 저장 (이미 있으면 재사용)
  4) 품번별 요청수량 합계·가장 이른 입고일을 계산해 vm-data.js 갱신
  5) 실데이터 파일이라 Git 에는 올리지 않는다 (.gitignore)
"""
import argparse
import datetime
import glob
import json
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
VM_PATH = os.path.join(ROOT, 'seongsuiro-system', 'data', 'vm-data.js')
INBOX = os.path.join(ROOT, 'work', 'inbound')

NAME_RX = re.compile(r'(?P<date>\d{4}-\d{2}-\d{2})(?:\((?P<dow>[월화수목금토일])\))?\s*_(?P<store>[^_]+)_입고정보\.xlsx$')
STORE_OK = ('성수', '성수이로')


def today_kst():
    return (datetime.datetime.utcnow() + datetime.timedelta(hours=9)).date()


def nfc(s):
    import unicodedata
    return unicodedata.normalize('NFC', s)


def run_gog(args, timeout=150):
    cmd = ['gog', '--readonly'] + args
    p = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout)
    out = p.stdout
    start = out.find('{')
    end = out.rfind('}')
    if start < 0 or end < 0:
        raise RuntimeError('gog output not JSON: ' + (p.stderr or out)[:300])
    data = json.loads(out[start:end + 1])
    if not data.get('ok'):
        raise RuntimeError('gog failed: ' + str(data.get('message'))[:300])
    return data


def list_drive_files(days_back, days_ahead, verbose=True):
    """성수이로점 입고정보 파일 목록 (기간 필터)."""
    q = "name contains '성수' and name contains '입고정보' and trashed = false"
    files = []
    token = ''
    for _ in range(5):
        args = ['drive', 'search', '--raw-query', q, '--max', '100', '--json']
        if token:
            args += ['--page', token]
        data = run_gog(args)
        block = data.get('data', {})
        if 'saved_to' in block:
            path = block['saved_to']
            if not os.path.isabs(path):
                path = os.path.join(ROOT, path)
            raw = open(path, encoding='utf-8').read()
            obj = json.loads(raw[raw.find('{'):raw.rfind('}') + 1])
            block = obj.get('data', block)
        fs = block.get('files', [])
        if isinstance(fs, dict):
            fs = fs.get('items', [])
        files.extend(fs)
        token = block.get('nextPageToken') or ''
        if not block.get('has_more') or not token:
            break

    today = today_kst()
    lo = today - datetime.timedelta(days=days_back)
    hi = today + datetime.timedelta(days=days_ahead)
    picked = []
    for f in files:
        name = nfc(f.get('name') or '')
        m = NAME_RX.search(name)
        if not m:
            continue
        if m.group('store').strip() not in STORE_OK:
            continue
        try:
            d = datetime.date.fromisoformat(m.group('date'))
        except ValueError:
            continue
        if not (lo <= d <= hi):
            continue
        picked.append({'id': f['id'], 'name': name, 'date': d.isoformat(), 'modified': f.get('modifiedTime', '')})
    picked.sort(key=lambda x: x['date'])
    if verbose:
        print('드라이브 입고정보 후보 %d개 (%s ~ %s)' % (len(picked), lo, hi))
        for p in picked:
            print('  ', p['date'], p['name'], p['id'])
    return picked


def download_file(f):
    os.makedirs(INBOX, exist_ok=True)
    safe = f['date'] + '_' + f['name']
    safe = re.sub(r'[\\/:*?"<>|]', '_', safe)
    out = os.path.join(INBOX, safe)
    if os.path.exists(out) and os.path.getsize(out) > 1000:
        return out
    run_gog(['drive', 'download', f['id'], '--out', os.path.relpath(out, ROOT)])
    if not os.path.exists(out):
        raise RuntimeError('다운로드 실패: ' + f['name'])
    return out


def parse_inbound(path):
    """xlsx → {styleCode: {qty, date, name}}"""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = None
    for sn in wb.sheetnames:
        if '입고' in sn:
            ws = wb[sn]
            break
    if ws is None:
        ws = wb[wb.sheetnames[0]]
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return {}
    hr = 0
    for i, r in enumerate(rows[:10]):
        joined = '|'.join(str(c or '') for c in r)
        if '요청수량' in joined or '스타일' in joined:
            hr = i
            break
    hdr = [str(c or '').replace('\n', ' ').strip() for c in rows[hr]]

    def col(rx):
        for i, h in enumerate(hdr):
            if re.search(rx, h):
                return i
        return -1

    c_code = col(r'스타일 ?컬러코드|품번|SKU')
    c_qty = col(r'요청수량|수량')
    c_name = col(r'상품명|품명')
    c_note = col(r'비고|요청일|입고일')
    c_store = col(r'매장명')
    if c_code < 0 or c_qty < 0:
        raise RuntimeError('입고정보 형식을 읽지 못했습니다: ' + os.path.basename(path))

    out = {}
    for r in rows[hr + 1:]:
        if not r:
            continue
        code = str(r[c_code] or '').strip()
        if not code:
            continue
        if c_store >= 0 and str(r[c_store] or '').strip() not in ('',) + STORE_OK:
            continue
        base = re.sub(r'-+$', '', code.rsplit('-', 1)[0]) if '-' in code else code
        try:
            qty = float(str(r[c_qty] or 0).replace(',', '').strip() or 0)
        except ValueError:
            continue
        rec = out.setdefault(base, {'qty': 0, 'date': '', 'name': ''})
        rec['qty'] += qty
        note = str(r[c_note] or '') if c_note >= 0 else ''
        m = re.search(r'(\d{1,2})\s*[/.월]\s*(\d{1,2})', note)
        if m:
            d = '2026-%02d-%02d' % (int(m.group(1)), int(m.group(2)))
            if not rec['date'] or d < rec['date']:
                rec['date'] = d
        if c_name >= 0 and not rec['name']:
            rec['name'] = str(r[c_name] or '').strip()
    return out


def load_vm():
    src = open(VM_PATH, encoding='utf-8').read()
    start = src.find('{')
    end = src.rfind('}')
    payload = json.loads(src[start:end + 1])
    return payload


def save_vm(payload):
    body = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
    open(VM_PATH, 'w', encoding='utf-8').write(
        '/* 성수이로 VM 시드 — 조닝맵 · B200 등급 · 재고 · 입고 · 히어로 허브 (build_vm_seed.py) */\n'
        'window.SEONGSUIRO_VM = ' + body + ';\n')


def main():
    global VM_PATH
    ap = argparse.ArgumentParser()
    ap.add_argument('--days-back', type=int, default=0)
    ap.add_argument('--days-ahead', type=int, default=7)
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--file', action='append', default=[], help='드라이브 대신 로컬 xlsx 반영')
    ap.add_argument('--vm', default=VM_PATH)
    args = ap.parse_args()

    VM_PATH = os.path.abspath(args.vm)

    if args.file:
        files = [os.path.abspath(f) for f in args.file]
        label = ', '.join(os.path.basename(f) for f in files)
    else:
        picked = list_drive_files(args.days_back, args.days_ahead)
        if not picked:
            print('기간 내 성수이로점 입고정보 파일이 없습니다. (--days-back/--days-ahead 로 범위 확대)')
            return 1
        files = [download_file(f) for f in picked]
        label = ', '.join(os.path.basename(os.path.normpath(f)) for f in files)

    merged = {}
    for path in files:
        part = parse_inbound(path)
        for code, rec in part.items():
            cur = merged.setdefault(code, {'qty': 0, 'date': '', 'name': ''})
            cur['qty'] += rec['qty']
            if rec['date'] and (not cur['date'] or rec['date'] < cur['date']):
                cur['date'] = rec['date']
            if not cur['name']:
                cur['name'] = rec['name']
        print('  %-70s %4d 품번' % (os.path.basename(path), len(part)))

    vm = load_vm()
    items = vm.get('items', [])
    hit = miss = cleared = 0
    for it in items:
        rec = merged.get(it.get('code'))
        if rec and rec['qty'] > 0:
            it['inQty'] = rec['qty']
            it['inDate'] = rec['date'] or ''
            hit += 1
        else:
            if it.pop('inQty', None) is not None:
                cleared += 1
            it.pop('inDate', None)
    missing = [c for c in merged if not any(it.get('code') == c for it in items)]
    miss = len(missing)

    dates = sorted({r['date'] for r in merged.values() if r['date']})
    vm.setdefault('meta', {})
    vm['meta']['inboundSource'] = label
    vm['meta']['inboundDate'] = (dates[0] + '~' + dates[-1]) if dates else ''
    vm['meta']['inboundUpdatedAt'] = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

    print('입고 반영: %d 품번 (새로 채움 %d, 비움 %d, B200에 없는 품번 %d)' % (len(merged), hit, cleared, miss))
    print('입고일:', ', '.join(dates) or '-')
    if missing[:5]:
        print('  B200에 없는 예:', ', '.join(missing[:5]))
    if args.dry_run:
        print('(dry-run — vm-data.js 를 쓰지 않았습니다)')
        return 0
    save_vm(vm)
    print('갱신:', os.path.relpath(VM_PATH, ROOT))
    return 0


if __name__ == '__main__':
    sys.exit(main())
