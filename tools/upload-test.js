/* 업로드 경로 테스트: CSV / TSV / XLSX → 데이터셋 변환 */
const fs = require('fs');
const path = require('path');
global.window = global;
const root = path.join(__dirname, '..');
require(path.join(root, 'js/engine.js'));
const XLSX = require(path.join(root, 'vendor/xlsx.full.min.js'));

function ok(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) process.exitCode = 1;
}

// 1) CSV
const FIX = process.env.FIXTURES || path.join(root, 'work');
if (!fs.existsSync(path.join(FIX, 'test_full.csv'))) {
  console.log('SKIP 업로드 테스트 — FIXTURES 폴더에 test_full.csv / test_mixed.tsv / shinsang_fresh.xlsx 가 필요합니다.');
  process.exit(0);
}
const csvText = fs.readFileSync(path.join(FIX, 'test_full.csv'), 'utf8');
const m1 = MS.parseDelimited(csvText);
ok('CSV 헤더 인식', /판매일자/.test(String(m1[0][0])), m1[0].slice(0, 3).join('|'));
const ds1 = MS.fromMatrix(m1, { source: 'test_full.csv' });
const a1 = MS.analyze(ds1);
ok('CSV 행 수', ds1.meta.rows === 600, ds1.meta.rows);
ok('CSV 매출 계산', a1.kpi.revenue > 0, Math.round(a1.kpi.revenue));
ok('CSV 영수증', ds1.meta.receipts > 100, ds1.meta.receipts);
ok('CSV 카테고리', a1.category.length >= 5, a1.category.map(c => c.name).slice(0, 5).join(','));

// 2) TSV (열 순서 다름 + 제목 2줄 + 여분 열)
const tsvText = fs.readFileSync(path.join(FIX, 'test_mixed.tsv'), 'utf8');
const m2 = MS.parseDelimited(tsvText);
const ds2 = MS.fromMatrix(m2, { source: 'test_mixed.tsv' });
ok('TSV 행 수', ds2.meta.rows === 600, ds2.meta.rows);
const a2 = MS.analyze(ds2);
ok('TSV 매출 동일', Math.round(a2.kpi.revenue) === Math.round(a1.kpi.revenue), Math.round(a2.kpi.revenue) + ' vs ' + Math.round(a1.kpi.revenue));

// 3) XLSX (SheetJS 업로드 경로와 동일)
const buf = fs.readFileSync(path.join(FIX, 'shinsang_fresh.xlsx'));
const wb = XLSX.read(new Uint8Array(buf), { cellDates: false });
const matrix = XLSX.utils.sheet_to_json(wb.Sheets['판매 RAW'], { header: 1, raw: true, defval: '', blankrows: false });
const ds3 = MS.fromMatrix(matrix, { source: 'xlsx' });
const a3 = MS.analyze(ds3);
ok('XLSX 행 수', ds3.meta.rows > 22000, ds3.meta.rows);
ok('XLSX 매출', Math.round(a3.kpi.revenue) > 1000000000, Math.round(a3.kpi.revenue));
ok('XLSX 시간대', a3.hourly.filter(h => h.revenue > 0).length >= 10, a3.hourly.filter(h => h.revenue > 0).length);
ok('XLSX 기간', /2026-11/.test(ds3.meta.period.from + ds3.meta.period.to), JSON.stringify(ds3.meta.period));
console.log('  최종:', ds3.meta.rows, '행 /', ds3.meta.receipts, '영수증 / 매출', MS.num(a3.kpi.revenue));
