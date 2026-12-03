/* 입고·재고 파일 파싱 테스트 — 드라이브 매일 입고정보 형식(스타일컬러코드·요청수량·비고) */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let html = '<!DOCTYPE html><html><body></body></html>';
const vc = new VirtualConsole();
const errs = [];
vc.on('jsdomError', e => errs.push(String(e && e.message || e)));

const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://example.com/', virtualConsole: vc });
const w = dom.window;
global.window = w;
w.localStorage.clear();

require(path.join(root, 'js/engine.js'));
require(path.join(root, 'js/zoning.js'));
require(path.join(root, 'js/floorplan.js'));
require(path.join(root, 'js/vm.js'));
require(path.join(root, 'js/weekly.js'));
require(path.join(root, 'js/vm-ui.js'));

const MS = w.MS;
let failed = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) failed++;
}

const matrix = [
  ['스타일 컬러코드', '옵션', '상품명', '요청수량', '매장명', '비고'],
  ['MHFKD0A01-BK', '블랙', '포켓 텀블러 150ml [블랙]', '5', '성수', '12/04 매장발주'],
  ['MWFTL9A12-GR', 'L', '우먼즈 웜 브러쉬드 스트라이프 슬림 긴소매', 1, '성수', '12/04 매장발주'],
  ['MWFTL9A12-GR', 'M', '우먼즈 웜 브러쉬드 스트라이프 슬림 긴소매', 1, '성수', '12/04 매장발주'],
  ['MWFTL9A12-BK', 'L', '우먼즈 웜 브러쉬드 스트라이프 슬림 긴소매', 3, '성수', '12/03 매장발주'],
  ['MMFUBBZ01-BR', '2XL', '[힛탠다드] 타이즈 [브라운]', 2, '성수이로', '12/03 매장발주'],
  ['XOTHER0001-BK', 'M', '다른 매장 상품', 9, '한남', '12/04 매장발주']
];

const list = MS.VMUI.parseInbound(matrix, '2026-12-04');
const by = {};
list.forEach(x => { by[x.code] = x; });

check('품번 기준 합산 (컬러·옵션 제거)', by['MWFTL9A12'] && by['MWFTL9A12'].inQty === 5,
  by['MWFTL9A12'] && by['MWFTL9A12'].inQty);
check('입고일 = 비고의 가장 이른 날짜', by['MWFTL9A12'].inDate === '2026-12-03', by['MWFTL9A12'].inDate);
check('다른 매장 행 제외', !by['XOTHER0001'], Object.keys(by).join(','));
check('성수이로 표기 매장도 포함', !!by['MMFUBBZ01'], JSON.stringify(by['MMFUBBZ01']));
check('파일명 날짜 추출', MS.VMUI.dateFromName('2026-12-04(금)_성수_입고정보.xlsx') === '2026-12-04',
  MS.VMUI.dateFromName('2026-12-04(금)_성수_입고정보.xlsx'));
check('파일명 날짜 (성수이로·언더바 없음)', MS.VMUI.dateFromName('2026-11-28_성수이로_입고정보.xlsx') === '2026-11-28');

const stock = MS.VMUI.parseStock([
  ['품번', '재고수량'],
  ['MMFWLAA04', 12],
  ['MMFWLAA04', 3],
  ['MWFTL9A12', 7]
], '');
check('재고 합산', stock.filter(x => x.code === 'MMFWLAA04')[0].stock === 15, stock[0].stock);

console.log('');
console.log(errs.length ? 'JS 오류: ' + errs.join(' | ') : 'JS 오류 없음');
if (errs.length) failed++;
console.log(failed ? 'FAILED ' + failed : 'ALL PASS');
process.exitCode = failed ? 1 : 0;
