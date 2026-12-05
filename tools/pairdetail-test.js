/* 카테고리 조합 → 상세 상품군 TOP 30 테스트
   1) 엔진 집계 (동반 건수·비중·정렬·30개 제한·영수증당 1회)
   2) 실제 index.html 렌더 — 클릭으로 패널 열기/접기, 닫기 버튼, 데이터 교체
   3) 공개 배포와 같은 상태(데모 판매 + 실제 조닝/도면)에서도 동작 */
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
   1) 엔진 — 합성 데이터로 정확한 값 검증
   --------------------------------------------------------------- */
const engineSrc = fs.readFileSync(path.join(root, 'js/engine.js'), 'utf8');
const sandbox = { console };
const vm = require('vm');
vm.createContext(sandbox);
vm.runInContext(engineSrc, sandbox);
const MS = sandbox.MS;

const styles = [
  ['S1', '테스트 다운 재킷', '무신사 스탠다드', 100000],
  ['S2', '테스트 슬랙스', '무신사 스탠다드', 50000],
  ['S3', '테스트 크루 넥 니트', '무신사 스탠다드', 60000],
  ['S4', '테스트 코트 재킷', '무신사 스탠다드', 120000]
];
let ri = 0;
const rows = [];
function rcpt(lines) {
  ri++;
  lines.forEach(function (l) {
    rows.push([0, 13, ri, l[0], l[1] || 'M', 1, 10000, 10000, 10000]);
  });
}
// ① 아우터+팬츠 3회 (같은 상품)
rcpt([[0], [1]]);
rcpt([[0], [1]]);
rcpt([[0, 'L'], [1, 'M']]);        // 같은 상품 다른 사이즈 = 1회로 센다
// ② 아우터+니트 2회
rcpt([[0], [2]]);
rcpt([[0], [1], [2]]);
// ③ 아우터2 + 팬츠 1회
rcpt([[3], [1]]);
const ds = {
  meta: { source: '테스트', period: { from: '2026-12-01', to: '2026-12-01' }, days: 1, rows: rows.length, receipts: ri, styles: styles.length },
  days: ['2026-12-01'], styles: styles, rows: rows
};
const a = MS.analyze(ds);
const details = a.basket.catPairDetails || {};
const key = '아우터|팬츠';
const pair = (a.basket.catPairs || []).filter(function (p) { return p.a + '|' + p.b === key; })[0];

check('catPairDetails 존재', !!details && Object.keys(details).length > 0, Object.keys(details).join(','));
check('카테고리 조합 아우터+팬츠 집계', !!pair && pair.count === 5, pair && pair.count);
const top = details[key] && details[key][0];
check('상세 1위 상품 쌍', !!top && top.a === '테스트 다운 재킷' && top.b === '테스트 슬랙스',
  top && (top.a + ' + ' + top.b));
check('상세 동반 건수 (영수증당 1회)', top && top.count === 4, top && top.count);
check('카테고리 조합 내 비중', top && Math.abs(top.share - 0.8) < 1e-9, top && top.share);
check('카테고리 정보 포함', top && top.aCat === '아우터' && top.bCat === '팬츠',
  top && (top.aCat + ' / ' + top.bCat));
check('A+B 순서 일관 (카테고리 키 순서)', top && top.aCat === key.split('|')[0], top && top.aCat);
check('존 정보 필드 존재', top && typeof top.aZone === 'string' && typeof top.bZone === 'string',
  top && (top.aZone + ' / ' + top.bZone));

const jackets = details[key] || [];
const sorted = jackets.every(function (r, i) { return i === 0 || jackets[i - 1].count >= r.count; });
check('동반 건수 내림차순', sorted, jackets.map(function (r) { return r.count; }).join(','));
const other = jackets.filter(function (r) { return r.a === '테스트 코트 재킷'; })[0];
check('다른 아우터 상품도 별도 집계', !!other && other.count === 1, other && other.count);

/* 30개 제한 — 아우터 40종 × 팬츠 1종 */
const s2 = [['P0', '테스트 슬랙스', '무신사 스탠다드', 50000]];
for (let i = 1; i <= 40; i++) s2.push(['P' + i, '테스트 아우터 ' + i + ' 재킷', '무신사 스탠다드', 100000]);
const rows2 = [];
for (let i = 1; i <= 40; i++) {
  rows2.push([0, 13, i, i, 'M', 1, 10000, 10000, 10000]);
  rows2.push([0, 13, i, 0, 'M', 1, 10000, 10000, 10000]);
}
const a2 = MS.analyze({
  meta: { source: 't', period: { from: '2026-12-01', to: '2026-12-01' }, days: 1, rows: rows2.length, receipts: 40, styles: s2.length },
  days: ['2026-12-01'], styles: s2, rows: rows2
});
const capped = a2.basket.catPairDetails['아우터|팬츠'] || [];
check('상세 최대 30개', capped.length === 30, capped.length);
check('상세 전체 개수 기록', a2.basket.catPairDetailCount['아우터|팬츠'] === 40,
  a2.basket.catPairDetailCount['아우터|팬츠']);

/* ---------------------------------------------------------------
   2) 실제 페이지 — 클릭 · 접기 · 닫기 · 데이터 교체
   --------------------------------------------------------------- */
function boot(html) {
  const errs = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', function (e) { if (!/Not implemented/.test(String(e.message))) errs.push(String(e.message)); });
  vc.on('error', function () { errs.push([].map.call(arguments, String).join(' ')); });
  const dom = new JSDOM(html, {
    url: 'file://' + path.join(root, 'index.html'),
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse: function (w) {
      w.scrollTo = function () {};
      w.HTMLElement.prototype.scrollIntoView = function () {};
      w.alert = function () {};
    }
  });
  return { dom: dom, errs: errs };
}

function waitReady(document) {
  return new Promise(function (resolve) {
    let n = 0;
    const t = setInterval(function () {
      if (document.documentElement.dataset.ready === '1' || ++n > 200) { clearInterval(t); resolve(); }
    }, 50);
  });
}

function pageChecks(document, window, label) {
  const q = function (s) { return document.querySelector(s); };
  const qa = function (s) { return document.querySelectorAll(s); };
  document.querySelector('.nav button[data-tab="customer"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  const rows = qa('#pairCategories button.pair-btn');
  check(label + ' 카테고리 조합 행이 버튼', rows.length >= 1 && rows.length <= 7, rows.length);
  check(label + ' 안내 문구', /상세 상품군/.test(q('#pairCatHint').textContent), q('#pairCatHint').textContent);
  check(label + ' 패널 초기 닫힘', q('#catPairDetail').hidden === true);
  check(label + ' aria-expanded=false', rows[0] && rows[0].getAttribute('aria-expanded') === 'false');

  if (!rows.length) return null;
  const first = rows[0];
  const key = first.dataset.key;
  first.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check(label + ' 클릭 → 패널 열림', q('#catPairDetail').hidden === false);
  check(label + ' 선택 표시', first.classList.contains('on') || (q('#pairCategories button[data-key="' + key + '"]') || {}).classList.contains('on'));
  check(label + ' aria-expanded=true', (q('#pairCategories button[data-key="' + key + '"]') || {}).getAttribute('aria-expanded') === 'true');
  check(label + ' 제목에 조합 이름', / \+ / .test(q('#catDetailTitle').textContent), q('#catDetailTitle').textContent);
  check(label + ' 요약 문구', /동반 .*건/.test(q('#catDetailMeta').textContent), q('#catDetailMeta').textContent);

  const tr = qa('#catDetailBody tbody tr');
  check(label + ' 상세 표 1행 이상', tr.length >= 1, tr.length);
  check(label + ' 상세 최대 30행', tr.length <= 30, tr.length);
  const cells = tr[0] ? tr[0].querySelectorAll('td') : [];
  check(label + ' 표 열 구성 (# · A · B · 동반 · 비중)', cells.length === 5, cells.length);
  check(label + ' 동반 건수·비중 표시', /건/.test(tr[0] ? tr[0].textContent : '') && /%/.test(tr[0] ? tr[0].textContent : ''));
  check(label + ' 카테고리 표기', cells.length === 5 &&
    cells[1].textContent.indexOf(key.split('|')[0]) >= 0 && cells[2].textContent.indexOf(key.split('|')[1]) >= 0,
    cells[1] ? (cells[1].textContent + ' / ' + cells[2].textContent) : '');

  // 다시 클릭 → 접힘
  const again = q('#pairCategories button[data-key="' + key + '"]');
  again.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check(label + ' 다시 클릭 → 접힘', q('#catPairDetail').hidden === true);

  // 열고 닫기 버튼
  const third = q('#pairCategories button[data-key="' + key + '"]');
  third.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check(label + ' 재열기', q('#catPairDetail').hidden === false);
  q('#catDetailClose').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check(label + ' 닫기 버튼 → 접힘', q('#catPairDetail').hidden === true);
  check(label + ' 닫은 뒤 선택 해제', !q('#pairCategories .pair-btn.on'));
  return key;
}

function setSynthetic(document, window) {
  const st = [['D1', '업로드 테스트 다운 재킷', '무신사 스탠다드', 100000], ['D2', '업로드 테스트 슬랙스', '무신사 스탠다드', 50000]];
  const r = [];
  for (let i = 1; i <= 5; i++) {
    r.push([0, 13, i, 0, 'M', 1, 10000, 10000, 10000]);
    r.push([0, 13, i, 1, 'M', 1, 10000, 10000, 10000]);
  }
  const next = {
    meta: { source: '업로드 테스트', period: { from: '2026-12-01', to: '2026-12-01' }, days: 1, rows: r.length, receipts: 5, styles: 2 },
    days: ['2026-12-01'], styles: st, rows: r
  };
  window.MS.Dashboard.setDataset(next);
  const q = function (s) { return document.querySelector(s); };
  check('(데이터 교체) 이전 선택 패널 닫힘', q('#catPairDetail').hidden === true);
  const rows = document.querySelectorAll('#pairCategories button.pair-btn');
  check('(데이터 교체) 새 조합 행', rows.length === 1, rows.length);
  rows[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const txt = document.querySelector('#catDetailBody').textContent;
  check('(데이터 교체) 새 상품명 표시', /업로드 테스트 다운 재킷/.test(txt) && /업로드 테스트 슬랙스/.test(txt), txt.slice(0, 60));
}

(async function () {
  // 2-a) 로컬 실데이터 상태
  let html = withRealData(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))
    .replace('<script src="vendor/chart.umd.min.js"></script>',
      '<script>window.Chart = function () { return { destroy: function () {} }; };</script>')
    .replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');
  let env = boot(html);
  await waitReady(env.dom.window.document);
  pageChecks(env.dom.window.document, env.dom.window, '[실데이터]');
  setSynthetic(env.dom.window.document, env.dom.window);
  check('[실데이터] JS 오류 없음', env.errs.length === 0, env.errs.slice(0, 3).join(' / '));
  env.dom.window.close();

  // 2-b) 공개 배포와 같은 상태 — 판매·직원·VM 실데이터만 빼고 조닝·도면은 실제 파일
  let pubHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/<script src="data\/(store-data|sales-seed|vm-data)\.js[^"]*"><\/script>/g, '')
    .replace('<script src="vendor/chart.umd.min.js"></script>',
      '<script>window.Chart = function () { return { destroy: function () {} }; };</script>')
    .replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');
  env = boot(pubHtml);
  await waitReady(env.dom.window.document);
  pageChecks(env.dom.window.document, env.dom.window, '[공개 상태]');
  check('[공개 상태] 실제 조닝 시드 로드', !!(env.dom.window.SEONGSUIRO_ZONING && env.dom.window.SEONGSUIRO_ZONING.meta.zoneCount === 25),
    env.dom.window.SEONGSUIRO_ZONING && env.dom.window.SEONGSUIRO_ZONING.meta.zoneCount);
  check('[공개 상태] 실제 도면 데이터 로드', !!(env.dom.window.SEONGSUIRO_FLOORPLAN && env.dom.window.SEONGSUIRO_FLOORPLAN.latest),
    !!(env.dom.window.SEONGSUIRO_FLOORPLAN && env.dom.window.SEONGSUIRO_FLOORPLAN.latest));
  check('[공개 상태] 판매는 데모', env.dom.window.MS.DATA_MODE === 'demo', env.dom.window.MS.DATA_MODE);

  // 05 도면 · 조닝맵 — 실제 조닝맵·도면이 보이는지
  var pd = env.dom.window.document;
  pd.querySelector('.nav button[data-tab="ops"]').dispatchEvent(new env.dom.window.MouseEvent('click', { bubbles: true }));
  var zoneRows = pd.querySelectorAll('#vmZonesTable tbody tr');
  check('[공개 상태] 05 조닝맵 기준표 25개 존', zoneRows.length === 25, zoneRows.length);
  check('[공개 상태] 05 존 이름·코드 실제 조닝맵', /CITY LEISURE \(VP\)/.test(pd.querySelector('#vmZonesTable').textContent), '');
  var floorTxt = pd.querySelector('#vmFloorZones').textContent;
  check('[공개 상태] 05 실제 M/W 조닝 도면', /CITY LEISURE/.test(floorTxt) && /NEO GRUNGE/.test(floorTxt) && /POET GIRL/.test(floorTxt), '');
  check('[공개 상태] 05 도면 집기·면적', /아일랜드 행잉|유리면 행잉/.test(floorTxt) && /916\.48/.test(pd.querySelector('#vmFloorNote').textContent), '');
  check('[공개 상태] 05 도면 출처 표시', /평면도/.test(pd.querySelector('#vmFloorSource').textContent), pd.querySelector('#vmFloorSource').textContent);
  /* 공개 상태는 실제 조닝맵 + 데모 판매다. 01 주간 조닝은 데모 조닝맵으로 매칭해
     차트·표가 비지 않고, 05 조닝맵(실제)은 그대로 유지된다. */
  check('[공개 상태] 01 데모 판매는 데모 조닝맵으로 매칭',
    !/조닝맵 상품명과 매칭된 매출이 없습니다/.test(pd.querySelector('#zoneWeeklyTable').textContent) &&
    /남성 팬츠|우먼 니트/.test(pd.querySelector('#zoneWeeklyTable').textContent) &&
    pd.querySelectorAll('#zoneWeeklyTable tbody tr[data-zone]').length >= 5,
    pd.querySelectorAll('#zoneWeeklyTable tbody tr[data-zone]').length + '개 조닝');
  check('[공개 상태] JS 오류 없음', env.errs.length === 0, env.errs.slice(0, 3).join(' / '));
  env.dom.window.close();

  console.log('');
  console.log(failed ? 'FAILED ' + failed : 'ALL PASS');
  process.exitCode = failed ? 1 : 0;
})().catch(function (e) {
  console.error('TEST ERROR', e);
  process.exitCode = 1;
});
