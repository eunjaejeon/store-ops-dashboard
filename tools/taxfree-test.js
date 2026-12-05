/* 국내(Tax-Free N) vs 외국인(Tax-Free Y) 테스트
   1) 엔진 — tax-free 열 파싱 · 9요소(구버전) 하위 호환 · 병합 시 보존 · 집계 정확성
   2) 실제 index.html 렌더 — 전체/맨즈/우먼즈 전환, 사이즈·컬러 막대, 자동 요약
   3) tax-free 값이 없는 데이터에서는 안내 문구로 대체 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { withRealData } = require('./lib/test-html');

const root = path.join(__dirname, '..');
let failed = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) failed++;
}

/* ---------------------------------------------------------------
   1) 엔진 — vm 샌드박스에서 engine.js 만 읽는다
   --------------------------------------------------------------- */
const engineSrc = fs.readFileSync(path.join(root, 'js/engine.js'), 'utf8');
const sandbox = { console };
const vm = require('vm');
vm.createContext(sandbox);
vm.runInContext(engineSrc, sandbox);
const MS = sandbox.MS;

check('taxFreeOf Y/N', MS.taxFreeOf('Y') === 'Y' && MS.taxFreeOf('n') === 'N');
check('taxFreeOf 숫자·불리언', MS.taxFreeOf(1) === 'Y' && MS.taxFreeOf(0) === 'N' && MS.taxFreeOf(true) === 'Y');
check('taxFreeOf 빈 값', MS.taxFreeOf(undefined) === '' && MS.taxFreeOf('') === '' && MS.taxFreeOf('?') === '');

/* --- 판매 RAW 매트릭스 파싱 (tax-free 여부 열 포함) --- */
const header = ['판매일자', '판매시간', '영수증번호', '브랜드명', '상품명', '옵션명', '판매수량', '판매금액', '실결제금액', '정상가 합산', 'tax-free 여부'];
const matrix = [
  header,
  ['2026-11-01', '13:10', 'R1', '무신사 스탠다드', '[테스트] 맨즈 셔츠 [블랙]', 'L', 1, 30000, 30000, 40000, 'N'],
  ['2026-11-01', '13:10', 'R1', '무신사 스탠다드 우먼', '[테스트] 우먼즈 니트 [크림]', 'S', 1, 40000, 40000, 40000, 'Y'],
  ['2026-11-01', '14:02', 'R2', '무신사 스탠다드', '[테스트] 맨즈 셔츠 [블랙]', 'XL', 2, 60000, 60000, 80000, 'Y']
];
const dsCol = MS.fromMatrix(matrix, { source: '테스트' });
check('tax-free 열 인식', dsCol.meta.hasTaxFree === true && dsCol.meta.taxFreeRows === 3, JSON.stringify({ h: dsCol.meta.hasTaxFree, n: dsCol.meta.taxFreeRows }));
check('행 10번째 요소에 Y/N', dsCol.rows.length === 3 && dsCol.rows[0][9] === 'N' && dsCol.rows[1][9] === 'Y' && dsCol.rows[2][9] === 'Y', dsCol.rows.map(function (r) { return r[9]; }).join(','));

/* --- tax-free 열이 없는 예전 형식도 그대로 동작 --- */
const oldHeader = header.slice(0, 10);
const oldMatrix = [oldHeader].concat(matrix.slice(1).map(function (r) { return r.slice(0, 10); }));
const dsOld = MS.fromMatrix(oldMatrix, { source: '구형식' });
check('열 없는 파일 파싱', dsOld.rows.length === 3 && dsOld.meta.hasTaxFree === false, dsOld.meta.hasTaxFree);
check('열 없으면 값은 미기재', dsOld.rows.every(function (r) { return r[9] === ''; }));
const aOld = MS.analyze(dsOld);
check('열 없으면 available=false', aOld.taxFree.available === false);
check('열 없으면 안내 문구', /tax-free/.test(aOld.taxFree.insights.join(' ')), aOld.taxFree.insights[0]);

/* --- 9요소 시드(구버전 데이터) 하위 호환 --- */
const legacySeed = {
  meta: { source: '구시드', period: { from: '2026-10-31', to: '2026-10-31' }, days: 1, rows: 2, receipts: 1, styles: 2 },
  days: ['2026-10-31'],
  styles: [['A1', '[테스트] 맨즈 셔츠 [블랙]', '무신사 스탠다드', 40000], ['A2', '[테스트] 우먼즈 니트 [크림]', '무신사 스탠다드 우먼', 40000]],
  rows: [[0, 13, 0, 0, 'L', 1, 30000, 30000, 40000], [0, 13, 0, 1, 'S', 1, 30000, 30000, 40000]]
};
const dsLegacy = MS.fromSeed(legacySeed);
check('9요소 시드 로드', dsLegacy.rows.length === 2 && dsLegacy.rows[0].length === 10 && dsLegacy.rows[0][9] === '');
const aLegacy = MS.analyze(dsLegacy);
check('9요소 시드 분석 정상', aLegacy.kpi.qty === 2 && aLegacy.taxFree.available === false);

/* --- 병합: 기존 행의 tax-free 가 유지되고, 새 파일 값이 더해진다 --- */
const merged = MS.mergeDatasets(dsLegacy, dsCol, { at: '2026-12-05 10:00' });
check('병합 후 tax-free 보존', merged.ds.rows.some(function (r) { return r[9] === 'Y'; }) &&
  merged.ds.rows.some(function (r) { return r[9] === ''; }), merged.ds.rows.map(function (r) { return r[9] || '-'; }).join(','));
check('병합 meta hasTaxFree', merged.ds.meta.hasTaxFree === true && merged.ds.meta.taxFreeRows === 3, merged.ds.meta.taxFreeRows);

/* --- 집계 정확성 (합성 데이터) --- */
const styles = [
  ['M1', '[테스트] 맨즈 셔츠 [블랙]', '무신사 스탠다드', 20000],
  ['W1', '[테스트] 우먼즈 니트 [크림]', '무신사 스탠다드 우먼', 20000]
];
const rows = [
  [0, 13, 0, 0, 'L', 100, 1000000, 1000000, 2000000, 'N'],   // 맨즈 국내
  [0, 13, 1, 0, 'XL', 50, 600000, 600000, 1000000, 'Y'],     // 맨즈 외국인
  [0, 14, 2, 1, 'S', 40, 400000, 400000, 800000, 'N'],       // 우먼즈 국내
  [0, 14, 3, 1, 'M', 60, 900000, 900000, 1200000, 'Y'],      // 우먼즈 외국인
  [0, 15, 4, 0, 'L', 10, 100000, 100000, 200000, '']         // 값 없음
];
const ds = {
  meta: { source: '합성', period: { from: '2026-11-01', to: '2026-11-01' }, days: 1, rows: rows.length, receipts: 5, styles: styles.length },
  days: ['2026-11-01'], styles: styles, rows: rows
};
const a = MS.analyze(ds);
const tf = a.taxFree;

check('taxFree available', tf.available === true);
check('전체 수량 140 / 110', tf.groups.all.qty.n === 140 && tf.groups.all.qty.y === 110, tf.groups.all.qty.n + '/' + tf.groups.all.qty.y);
check('전체 수량 비중 44.0%', Math.abs(tf.groups.all.qty.yShare - 0.44) < 1e-9, tf.groups.all.qty.yShare);
check('전체 매출 비중', Math.abs(tf.groups.all.revenue.yShare - 1500000 / 2900000) < 1e-9, tf.groups.all.revenue.yShare);
check('맨즈 100 / 50', tf.groups.men.qty.n === 100 && tf.groups.men.qty.y === 50);
check('우먼즈 40 / 60', tf.groups.women.qty.n === 40 && tf.groups.women.qty.y === 60);
check('값 없는 행은 분리', tf.missing.rows === 1 && tf.missing.qty === 10, JSON.stringify(tf.missing));

const menL = tf.groups.men.sizes.filter(function (r) { return r.key === 'L'; })[0];
const menXL = tf.groups.men.sizes.filter(function (r) { return r.key === 'XL'; })[0];
check('맨즈 국내 사이즈 L 100%', menL && menL.nQty === 100 && Math.abs(menL.nShare - 1) < 1e-9);
check('맨즈 외국인 사이즈 XL 100%', menXL && menXL.yQty === 50 && Math.abs(menXL.yShare - 1) < 1e-9);
const wS = tf.groups.women.sizes.filter(function (r) { return r.key === 'S'; })[0];
const wM = tf.groups.women.sizes.filter(function (r) { return r.key === 'M'; })[0];
check('우먼즈 국내 S · 외국인 M', wS && wS.nQty === 40 && wM && wM.yQty === 60);
check('컬러 분포', tf.groups.all.colors.some(function (c) { return c.key === '블랙' && c.nQty === 100 && c.yQty === 50; }) &&
  tf.groups.all.colors.some(function (c) { return c.key === '크림·아이보리' && c.nQty === 40 && c.yQty === 60; }),
  tf.groups.all.colors.map(function (c) { return c.key + ':' + c.nQty + '/' + c.yQty; }).join(','));

const ins = tf.insights.join(' | ');
check('요약 — 전체 비중', /44\.0%/.test(ins));
check('요약 — 우먼즈 vs 맨즈', /우먼즈/.test(ins) && /26\.7%p/.test(ins), ins);
check('요약 — XL 비중', /XL·2XL·3XL/.test(ins) && /100\.0%p/.test(ins), ins);
check('요약 — 1위 색', /모두 크림·아이보리/.test(ins), ins);

/* ---------------------------------------------------------------
   2) 실제 index.html 렌더 (실데이터가 있으면 실데이터, 없으면 데모)
   --------------------------------------------------------------- */
let html = withRealData(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
html = html.replace(
  '<script src="vendor/chart.umd.min.js"></script>',
  '<script>window.Chart = function () { this.destroy = function () {}; };</script>'
).replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');

const errs = [];
const vc = new VirtualConsole();
vc.on('jsdomError', function (e) { if (!/Not implemented/.test(String(e.message))) errs.push(String(e.message)); });
vc.on('error', function () { errs.push([].map.call(arguments, String).join(' ')); });

const dom = new JSDOM(html, {
  url: 'file://' + path.join(root, 'index.html'),
  runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse: function (w) { w.scrollTo = function () {}; w.HTMLElement.prototype.scrollIntoView = function () {}; }
});
const w = dom.window, d = w.document;
const q = function (s) { return d.querySelector(s); };
const qa = function (s) { return d.querySelectorAll(s); };

function waitReady() {
  return new Promise(function (resolve) {
    let n = 0;
    const t = setInterval(function () {
      if (d.documentElement.dataset.ready === '1' || ++n > 240) { clearInterval(t); resolve(); }
    }, 50);
  });
}

waitReady().then(function () {
  check('카드 존재', !!q('#taxFreeCard') && !!q('#tfSplit'));
  check('헤더 요약 2칸', qa('#tfSplit .tf-side').length === 2, qa('#tfSplit .tf-side').length);
  check('국내/택스프리 문구', /국내 회원/.test(q('#tfSplit').textContent) && /택스프리 외국인/.test(q('#tfSplit').textContent));
  check('전체·맨즈·우먼즈 비교행', qa('#tfSplit .tf-crow').length === 3, qa('#tfSplit .tf-crow').length);
  check('사이즈 막대', qa('#tfSize .tf-row').length >= 4, qa('#tfSize .tf-row').length);
  check('컬러 막대', qa('#tfColor .tf-row').length >= 3, qa('#tfColor .tf-row').length);
  check('자동 요약', qa('#tfInsight li').length >= 2, qa('#tfInsight li').length);
  check('비중 막대 폭', qa('#tfSplit .tf-stack i').length === 2 &&
    parseFloat(q('#tfSplit .tf-stack i').style.width) > 0, q('#tfSplit .tf-stack i').style.width);

  const before = q('#tfSize').textContent;
  const womenBtn = q('#tfSeg button[data-tf="women"]');
  womenBtn.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('우먼즈 전환 — 선택 표시', womenBtn.classList.contains('on') && !q('#tfSeg button[data-tf="all"]').classList.contains('on'));
  check('우먼즈 전환 — aria-pressed', womenBtn.getAttribute('aria-pressed') === 'true' &&
    q('#tfSeg button[data-tf="all"]').getAttribute('aria-pressed') === 'false');
  check('우먼즈 전환 — 분포 변경', q('#tfSize').textContent !== before, q('#tfSize').textContent.slice(0, 40));
  const womenRow = q('#tfSplit .tf-crow[data-tf="women"]');
  check('비교행 선택도 동기화', womenRow && womenRow.classList.contains('on'));

  const allRow = q('#tfSplit .tf-crow[data-tf="all"]');
  allRow.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  check('전체로 복귀', q('#tfSeg button[data-tf="all"]').classList.contains('on') && q('#tfSize').textContent === before);

  /* tax-free 값이 없는 데이터로 바꾸면 안내 문구 */
  const legacy = {
    meta: { source: '구형식 테스트', period: { from: '2026-11-01', to: '2026-11-01' }, days: 1, rows: 2, receipts: 1, styles: 2 },
    days: ['2026-11-01'],
    styles: [['A1', '[테스트] 맨즈 셔츠 [블랙]', '무신사 스탠다드', 40000], ['A2', '[테스트] 우먼즈 니트 [크림]', '무신사 스탠다드 우먼', 40000]],
    rows: [[0, 13, 0, 0, 'L', 1, 30000, 30000, 40000], [0, 13, 0, 1, 'S', 1, 30000, 30000, 40000]]
  };
  w.MS.Dashboard.setDataset(w.MS.fromSeed(legacy));
  check('값 없음 — 안내 문구', /tax-free 값이 없습니다|tax-free 값/.test(q('#tfSplit').textContent), q('#tfSplit').textContent.slice(0, 50));
  check('값 없음 — 막대 비움', qa('#tfSize .tf-row').length === 0 && qa('#tfInsight li').length === 0);

  check('JS 오류 없음', errs.length === 0, errs.join(' / '));

  console.log(failed ? '\n실패 ' + failed + '건' : '\nALL PASS');
  process.exitCode = failed ? 1 : 0;
  dom.window.close();
}).catch(function (e) {
  console.error(e);
  process.exitCode = 1;
});
