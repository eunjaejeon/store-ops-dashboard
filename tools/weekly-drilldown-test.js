/* 주차별 드릴다운 테스트
   1) 맨즈·우먼즈 조닝별 주간 차트 데이터 분리
   2) 주차 클릭 시 전주 대비 상승/하락 상품 목록·등락률 계산 (판매 RAW 직접 집계와 대조)
   3) 원인 추정 요약 자동 생성 (첫 주차·부분 주차 포함)
   4) jsdom — 주차 칩·표 헤더·차트 클릭으로 패널 표시·전환·닫기, 데이터 교체 시 초기화 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { withRealData } = require('./lib/test-html');

const root = path.join(__dirname, '..');
global.window = global;
function load(p) { delete require.cache[require.resolve(p)]; require(p); }
load(path.join(root, 'data/sales-seed.js'));
load(path.join(root, 'data/vm-data.js'));
load(path.join(root, 'data/zoning-seed.js'));
load(path.join(root, 'data/floorplan-data.js'));
load(path.join(root, 'js/engine.js'));
load(path.join(root, 'js/zoning.js'));
load(path.join(root, 'js/floorplan.js'));
load(path.join(root, 'js/weekly.js'));

const MS = global.MS;
let failed = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) failed++;
}
function pad(n) { return (n < 10 ? '0' : '') + n; }
function keyOf(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
function weekStartOf(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  const t = new Date(y, m - 1, d);
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
  return keyOf(t.getFullYear(), t.getMonth() + 1, t.getDate());
}

const ds = MS.fromSeed(global.SEONGSUIRO_SEED);
const a = MS.analyze(ds);
const res = MS.Weekly.build(ds, a, { zoning: global.SEONGSUIRO_ZONING, vm: global.SEONGSUIRO_VM });
const zById = {};
global.SEONGSUIRO_ZONING.zones.forEach(z => { zById[z.id] = z; });
const completeWeeks = res.weeks.filter(w => w.complete);

/* ---------- 1. 맨즈 · 우먼즈 조닝 차트 데이터 분리 ---------- */
const men = MS.Weekly.zoneChart(res, '남성');
const women = MS.Weekly.zoneChart(res, '우먼');
check('드릴다운이 모든 주차에 생성', Object.keys(res.drilldowns).length === res.weeks.length,
  Object.keys(res.drilldowns).length + '/' + res.weeks.length);
check('맨즈 차트는 남성 조닝만', men.zones.length > 0 && men.zones.every(z => zById[z.id] && zById[z.id].gender === '남성'),
  men.zones.length + '개');
check('우먼즈 차트는 우먼 조닝만', women.zones.length > 0 && women.zones.every(z => zById[z.id] && zById[z.id].gender === '우먼'),
  women.zones.length + '개');
check('맨즈·우먼즈 조닝이 겹치지 않음',
  !men.zones.some(m => women.zones.some(w => w.id === m.id)));
check('공용 VP는 두 차트에서 제외하고 안내', men.shared.some(z => z.name === 'CITY LEISURE (VP)') &&
  !men.zones.some(z => z.id === 'vp') && !women.zones.some(z => z.id === 'vp'),
  men.shared.map(z => z.name).join(' '));
check('차트 주차 = 완전한 7일 주차', men.labels.length === completeWeeks.length && women.labels.length === completeWeeks.length,
  men.labels.join(','));
check('조닝 시리즈 길이 = 주차 수', men.zones.every(z => z.values.length === men.labels.length) &&
  women.zones.every(z => z.values.length === women.labels.length));
check('0원만 있는 조닝은 차트에서 제외', men.zones.every(z => z.values.some(v => v > 0)) &&
  women.zones.every(z => z.values.some(v => v > 0)));
check('맨즈 차트 합계 = 조닝 값 합', men.totals.every((t, i) =>
  Math.abs(t - men.zones.reduce((s, z) => s + z.values[i], 0)) < 1));
check('맨즈 차트에 M1~M5 · Heliot Emil · VP UTILITY',
  ['BALMACAAN COAT & VICTORIA WOOL (M1)', 'WORK WEAR 1 (M2)', 'NEO GRUNGE (M3)', 'ESSENTIAL DENIM (M4)',
    'NEW BASIC (M5)', 'Heliot Emil (F1)', 'UTILITY (VP)'].every(n => men.zones.some(z => z.name === n)),
  men.zones.map(z => z.name).join(' / '));
check('우먼즈 차트에 W1~W6 · F1 · F2 · POET GIRL',
  ['CITY LEISURE (W1)', 'DOWNTOWN GIRL (W2)', 'SOFT GRANOLA GIRL (W3)', 'BASIC ZONE (W4)',
    'GIRLISH PUNK (W5)', 'ESSENTIAL DENIM (W6)', 'PLUS LINE (F1)', 'CONTEMPORARY FORMAL (F2)', 'POET GIRL (VP)']
    .every(n => women.zones.some(z => z.name === n)),
  women.zones.map(z => z.name).join(' / '));
/* 남성 F1/F2(CITY WORKERS·WASHABLE KNIT)는 남성 차트, ESSENTIAL FORMAL(F2)은 남녀 공용 존 */
check('남성 F1/F2 조닝은 남성 차트', men.zones.some(z => z.name === 'CITY WORKERS (F1)') &&
  men.zones.some(z => z.name === 'WASHABLE KNIT (F2)'), men.zones.map(z => z.name).join(' / '));
check('공용 ESSENTIAL FORMAL(F2)은 공용으로 안내', men.shared.some(z => z.id === 'f2-ef') &&
  !men.zones.some(z => z.id === 'f2-ef') && !women.zones.some(z => z.id === 'f2-ef'),
  men.shared.map(z => z.name).join(' '));

/* ---------- 2. 전주 대비 상승/하락 상품 · 등락률 ---------- */
const KEY = '2026-11-23';
const PREV = '2026-11-16';
const d = res.drilldowns[KEY];
const wk = res.weeks.filter(w => w.key === KEY)[0];
const pv = res.weeks.filter(w => w.key === PREV)[0];

/* 판매 RAW 를 직접 주차로 묶어 독립 계산 */
const styleByCode = {};
ds.styles.forEach((s, i) => { styleByCode[s[0]] = i; });
const direct = {};   // code -> { weekStart: { rev, qty } }
const directTotal = {};
ds.rows.forEach(r => {
  const day = ds.days[r[0]];
  if (!day) return;
  const ws = weekStartOf(day);
  directTotal[ws] = (directTotal[ws] || 0) + (r[7] || 0);
  const style = ds.styles[r[3]];
  if (!style) return;
  const code = style[0];
  direct[code] = direct[code] || {};
  direct[code][ws] = direct[code][ws] || { rev: 0, qty: 0 };
  direct[code][ws].rev += r[7] || 0;
  direct[code][ws].qty += r[5] || 0;
});
const directDelta = {};
Object.keys(direct).forEach(code => {
  const now = (direct[code][KEY] || {}).rev || 0;
  const before = (direct[code][PREV] || {}).rev || 0;
  if (now !== before) directDelta[code] = now - before;
});
const topCode = Object.keys(directDelta).sort((x, y) => directDelta[y] - directDelta[x])[0];
const topDownCode = Object.keys(directDelta).sort((x, y) => directDelta[x] - directDelta[y])[0];

check('드릴다운 주차·전주 연결', d.hasPrev && d.prev.key === PREV, d.prev && d.prev.label);
check('전체 매출 = 판매 RAW 직접 집계', Math.abs(d.total.revNow - directTotal[KEY]) < 1 &&
  Math.abs(d.total.revPrev - directTotal[PREV]) < 1,
  Math.round(d.total.revNow / 10000) + '만 / ' + Math.round(d.total.revPrev / 10000) + '만');
check('증감액·증감률', d.total.delta === d.total.revNow - d.total.revPrev &&
  Math.abs(d.total.rate - d.total.delta / d.total.revPrev) < 1e-9, (d.total.rate * 100).toFixed(1) + '%');
check('상승 목록은 양수·증감액 내림차순', d.up.length > 0 && d.up.every(x => x.deltaRev > 0) &&
  d.up.every((x, i) => i === 0 || d.up[i - 1].deltaRev >= x.deltaRev));
check('하락 목록은 음수·감소액 내림차순', d.down.length > 0 && d.down.every(x => x.deltaRev < 0) &&
  d.down.every((x, i) => i === 0 || d.down[i - 1].deltaRev <= x.deltaRev));
check('목록 최대 15종', d.up.length <= 15 && d.down.length <= 15, d.up.length + ' / ' + d.down.length);
check('모든 항목 증감액 = 금주-전주', d.up.concat(d.down).every(x => x.deltaRev === x.revNow - x.revPrev));
check('상승률 = 증감액/전주', d.up.filter(x => !x.isNew).every(x => Math.abs(x.rate - x.deltaRev / x.revPrev) < 1e-9));
check('전주 0원은 신규 처리(등락률 없음)', d.up.filter(x => x.isNew).every(x => x.revPrev === 0 && x.rate === null));
check('하락률 -100% 미만 없음', d.down.every(x => x.rate == null || x.rate >= -1));
check('수량 변화 포함', d.up.concat(d.down).every(x => x.deltaQty === x.qtyNow - x.qtyPrev && typeof x.deltaQty === 'number'));
check('최대 상승 상품 = 직접 집계', d.up[0].code === topCode,
  d.up[0].code + ' ' + Math.round(d.up[0].deltaRev));
check('최대 하락 상품 = 직접 집계', d.down[0].code === topDownCode,
  d.down[0].code + ' ' + Math.round(d.down[0].deltaRev));
check('전체 상품 증감 합 = 전체 증감액', Math.abs(Object.keys(directDelta)
  .reduce((s, c) => s + directDelta[c], 0) - d.total.delta) < 1);
const topZone = d.zones.filter(z => z.id)[0];
const zoneRow = res.zoneRows.filter(z => z.id === topZone.id)[0];
check('조닝 기여 = 조닝 표 증감액', Math.abs(zoneRow.delta - topZone.delta) < 1,
  topZone.name + ' ' + Math.round(topZone.delta / 10000) + '만');

/* 조닝별 성장 기여도 + 조닝별 상품 TOP 10 */
const zm = d.zoneMovers;
const topKey = topZone.id;
check('조닝별 상품 데이터', Object.keys(zm).length >= 5 && Object.keys(zm).every(k => zm[k].up.length <= 10 && zm[k].down.length <= 10),
  Object.keys(zm).length + '개 조닝');
check('최상위 조닝 급증 상품은 그 조닝만', zm[topKey].up.length > 0 && zm[topKey].up.every(x => x.zone === topKey),
  zm[topKey].up.length + '종');
check('조닝 급증 상품 증감액 내림차순', zm[topKey].up.every((x, i) => i === 0 || zm[topKey].up[i - 1].deltaRev >= x.deltaRev));
check('조닝 하락 상품 감소액 내림차순', zm[topKey].down.every((x, i) => i === 0 || zm[topKey].down[i - 1].deltaRev <= x.deltaRev));
check('조닝별 매출 합 = 조닝 기여', Math.abs(zm[topKey].revNow - topZone.revNow) < 1 &&
  Math.abs(zm[topKey].revPrev - topZone.revPrev) < 1);
const zoneGross = d.zones.reduce((s, z) => s + Math.abs(z.delta), 0);
check('조닝 기여도 = 증감액/전체 변동', Math.abs(topZone.contrib - topZone.delta / zoneGross) < 1e-9,
  (topZone.contrib * 100).toFixed(1) + '%');
check('조닝 기여도 절대값 합 = 100%', Math.abs(d.zones.reduce((s, z) => s + Math.abs(z.contrib), 0) - 1) < 1e-9,
  d.zones.reduce((s, z) => s + Math.abs(z.contrib), 0).toFixed(4));
check('조닝 상품에 등락률 포함', zm[topKey].up.filter(x => !x.isNew).every(x => Math.abs(x.rate - x.deltaRev / x.revPrev) < 1e-9));

/* ---------- 3. 원인 추정 요약 ---------- */
/* 요약은 HTML 이스케이프된 조닝명을 담는다 (& → &amp;) */
const summary = d.summary.map(s => s.text).join('\n').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
check('요약: 해당 주·전주', summary.indexOf('11/23주') >= 0 && summary.indexOf('11/16주') >= 0);
check('요약: 전체 증감액·증감률', /[+−][\d,]+만원\([+\-−]?\d+\.\d%\)/.test(summary));
check('요약: 맨즈·우먼즈', /맨즈/.test(summary) && /우먼즈/.test(summary));
check('요약: 대표 상승 조닝 기여', summary.indexOf(topZone.name) >= 0, topZone.name);
const repUp = d.up.filter(x => x.zone === topZone.id)[0] || d.up[0];
check('요약: 대표 상승 상품명·등락률', summary.indexOf(repUp.name) >= 0 && /[+\-−]\d+(\.\d)?%|신규/.test(summary), repUp.name);
check('요약: 재고 해석 포함', /재고/.test(summary));
check('요약: 상승·하락 폭', /상승 상품/.test(summary) && /하락 상품/.test(summary));
check('요약: 신규 상품 언급', /신규 상품/.test(summary));
check('요약: 요약 문장 4개 이상', d.summary.length >= 4, d.summary.length);

const first = res.drilldowns['2026-10-26'];
check('첫 주차는 전주 비교 불가', first.hasPrev === false && first.prev === null);
check('첫 주차 안내 문구', /전주/.test(first.summary[0].text), first.summary[0].text);
check('첫 주차 상위 상품 표시', first.tops.length > 0 && first.tops.every(x => x.revNow > 0), first.tops.length + '종');
check('첫 주차 상승/하락 목록은 비움', first.up.length === 0 && first.down.length === 0);

const partial = res.drilldowns['2026-11-30'];
check('부분 주차 경고', partial.summary.some(s => s.kind === 'warn' && /1일/.test(s.text)),
  partial.week.days + '일');
check('부분 주차도 비교 목록 제공', partial.up.length > 0 && partial.down.length > 0);

/* 합성 데이터 — 신규(전주 0원)·-100% 경계 */
const sdays = [];
for (let i = 0; i < 14; i++) {
  const t = new Date(2026, 10, 2 + i);
  sdays.push(keyOf(t.getFullYear(), t.getMonth() + 1, t.getDate()));
}
const sds = {
  meta: { source: '합성' }, days: sdays,
  styles: [
    ['T-A1', '테스트 크루 넥 니트', '무신사 스탠다드'],
    ['T-A2', '테스트 와이드 팬츠', '무신사 스탠다드'],
    ['T-A3', '테스트 후디드 스웻', '무신사 스탠다드'],
    ['T-A4', '우먼 테스트 미디 원피스', '무신사 스탠다드 우먼']
  ],
  rows: [
    [0, 13, 0, 0, 'M', 10, 100000, 100000, 100000],
    [1, 14, 0, 1, 'M', 5, 50000, 50000, 50000],
    [2, 15, 0, 3, 'S', 2, 20000, 20000, 20000],
    [7, 13, 0, 0, 'M', 12, 150000, 150000, 150000],
    [8, 14, 0, 2, 'M', 3, 30000, 30000, 30000],
    [9, 15, 0, 3, 'S', 1, 10000, 10000, 10000]
  ]
};
const sres = MS.Weekly.build(sds, {}, { zoning: { zones: [] }, vm: { items: [] } });
const sd = sres.drilldowns['2026-11-09'];
check('합성: 전체 증감', sd.total.delta === 20000 && Math.abs(sd.total.rate - 20000 / 170000) < 1e-9,
  sd.total.delta + '원');
check('합성: 상승은 신규·증가 순', sd.up.length === 2 && sd.up[0].code === 'T-A1' && sd.up[1].code === 'T-A3',
  sd.up.map(x => x.code).join(','));
const sNew = sd.up.filter(x => x.code === 'T-A3')[0];
check('합성: 전주 0원 → 신규', sNew && sNew.isNew && sNew.rate === null && sNew.revNow === 30000);
const sDown = sd.down.filter(x => x.code === 'T-A2')[0];
check('합성: 하락률 -100%', sDown && sDown.rate === -1 && sDown.revNow === 0, sDown && sDown.rate);
check('합성: 신규 상품 요약', /신규 상품/.test(sd.summary.map(s => s.text).join(' ')));

/* ---------- 데모 데이터 (실데이터 없는 공개 상태) ---------- */
function sandboxSet(files) {
  const sandbox = { console, Intl, Date, Math, JSON, Number, String, Object, Array, RegExp, parseFloat, isFinite };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  files.forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f }));
  return sandbox;
}
const demo = sandboxSet([
  'data/demo/sales-demo.js', 'data/demo/vm-demo.js', 'data/demo/zoning-demo.js', 'data/demo/floorplan-demo.js',
  'js/engine.js', 'js/zoning.js', 'js/floorplan.js', 'js/weekly.js'
]);
const dres = demo.MS.Weekly.build(demo.MS.fromSeed(demo.SEONGSUIRO_SEED), {}, {
  zoning: demo.SEONGSUIRO_ZONING, vm: demo.SEONGSUIRO_VM
});
const dMen = demo.MS.Weekly.zoneChart(dres, '남성');
const dWomen = demo.MS.Weekly.zoneChart(dres, '우먼');
check('데모: 맨즈·우먼즈 차트 데이터', dMen.zones.length > 0 && dWomen.zones.length > 0 &&
  dMen.labels.length > 0 && dWomen.labels.length > 0,
  dMen.zones.length + ' / ' + dWomen.zones.length + ' · ' + dMen.labels.join(','));
check('데모: 차트에 0원 시리즈 없음', dMen.zones.every(z => z.values.some(v => v > 0)) &&
  dWomen.zones.every(z => z.values.some(v => v > 0)));
const dLatest = dres.latest;
const dd = dres.drilldowns[dLatest.key];
check('데모: 최신 주차 드릴다운', dd && (dd.hasPrev ? dd.up.length > 0 : dd.tops.length > 0),
  dLatest.label + ' 상승 ' + (dd ? dd.up.length : 0) + ' · 하락 ' + (dd ? dd.down.length : 0));
check('데모: 원인 추정 문장', dd && dd.summary.length >= 2 && dd.summary.map(s => s.text).join(' ').length > 40);

/* ---------- 4. jsdom — 패널 표시·전환·닫기 ---------- */
(async function () {
  const { JSDOM, VirtualConsole } = require('jsdom');
  let html = withRealData(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
  html = html.replace(
    '<script src="vendor/chart.umd.min.js"></script>',
    '<script>window.__charts = []; window.Chart = function (c, cfg) { window.__charts.push({ canvas: c && c.id, cfg: cfg }); return { destroy: function () {} }; };</script>'
  );
  html = html.replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => {
    const msg = String(e && e.message || e);
    if (/Not implemented/.test(msg)) return;
    errors.push('jsdomError: ' + msg);
  });
  vc.on('error', (...args) => errors.push('console.error: ' + args.map(String).join(' ')));
  let dom;
  try {
    dom = new JSDOM(html, {
      url: 'file://' + path.join(root, 'index.html'),
      runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(window) {
        window.scrollTo = () => {};
        window.HTMLElement.prototype.scrollIntoView = () => {};
        window.alert = () => {};
      }
    });
  } catch (e) {
    check('jsdom 로드', false, e.message);
    return finish();
  }
  const { window } = dom;
  const { document } = window;
  await new Promise((resolve, reject) => {
    let n = 0;
    const t = setInterval(() => {
      if (document.documentElement.dataset.ready === '1') { clearInterval(t); resolve(); }
      else if (++n > 300) { clearInterval(t); reject(new Error('ready 타임아웃')); }
    }, 50);
  }).catch(e => check('앱 초기화', false, e.message));

  const q = s => document.querySelector(s);
  const qa = s => document.querySelectorAll(s);
  const click = el => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const open = () => !q('#weekDrillCard').hidden;

  check('주차 칩 = 전체 주차 수', qa('#weekChips .week-chip').length === 6, qa('#weekChips .week-chip').length);
  check('조닝 차트 2개 생성', window.__charts.filter(x => x.canvas === 'chartZoneMen' || x.canvas === 'chartZoneWomen').length === 2);
  const zoneCharts = window.__charts.filter(x => x.canvas === 'chartZoneMen' || x.canvas === 'chartZoneWomen');
  check('조닝 차트에 주차·시리즈', zoneCharts.length === 2 &&
    zoneCharts.every(x => x.cfg.data.labels.length === 4 && x.cfg.data.datasets.length >= 5),
    zoneCharts.map(x => (x.cfg.data.datasets.length + '개 시리즈')).join(' / '));
  check('맨즈/우먼즈 차트 분리', zoneCharts.length === 2 &&
    zoneCharts[0].cfg.data.datasets[0].label !== zoneCharts[1].cfg.data.datasets[0].label);
  check('차트 클릭 핸들러 연결', zoneCharts.every(x => typeof x.cfg.options.onClick === 'function'));
  check('공용 VP 안내', /공용 VP/.test(q('#zoneTrendCap').textContent), q('#zoneTrendCap').textContent.slice(0, 60));

  /* 주차 칩 클릭 → 패널 */
  const chip231 = q('#weekChips button[data-week="2026-11-23"]');
  click(chip231);
  check('칩 클릭 → 패널 열림', open());
  check('패널 제목 11/23주', /11\/23주/.test(q('#weekDrillTitle').textContent), q('#weekDrillTitle').textContent);
  const chipOn = q('#weekChips button[data-week="2026-11-23"]');
  check('칩 선택 표시', chipOn.classList.contains('on') && chipOn.getAttribute('aria-pressed') === 'true');
  check('원인 추정 문장 표시', qa('#weekDrillCause .drill-cause-list li').length >= 4,
    qa('#weekDrillCause li').length);
  check('상승 상품 목록', qa('#weekDrillUp .drill-item').length >= 5, qa('#weekDrillUp .drill-item').length);
  check('하락 상품 목록', qa('#weekDrillDown .drill-item').length >= 5, qa('#weekDrillDown .drill-item').length);
  check('상승 목록에 등락률·수량', /%/.test(q('#weekDrillUp').textContent) && /수량/.test(q('#weekDrillUp').textContent));
  check('하락 목록에 재고', /재고/.test(q('#weekDrillDown').textContent));

  /* 상품 클릭 → 색상·사이즈(바코드) 단위 상세 */
  const downItem = q('#weekDrillDown .drill-item.clickable');
  check('하락 상품은 클릭 가능', !!downItem && downItem.getAttribute('role') === 'button');
  check('목록 상품명에 색상 없음',
    Array.from(qa('#weekDrillDown .di-head b')).every(b => !/\[[^\[\]]{1,24}\]\s*$/.test(b.textContent)),
    (qa('#weekDrillDown .di-head b')[0] || {}).textContent);
  click(downItem);
  const bd = downItem.querySelector('.bc-detail');
  check('클릭 → 바코드 상세 열림', bd && !bd.hidden && downItem.getAttribute('aria-expanded') === 'true');
  check('상세 요약에 바코드·색상 수', /바코드 \d+개 · 색상 \d+개/.test(bd.textContent),
    (bd.querySelector('.bc-total') || {}).textContent);
  check('상세 요약에 수량·매출 증감', /수량 [\d,]+ → [\d,]+개/.test(bd.textContent) && /매출 [\d,]+만 → [\d,]+만/.test(bd.textContent));
  const bcHead = bd.querySelectorAll('table.bc-table thead th');
  check('상세 표 9열(색상·사이즈·스타일코드·전주·당주·수량증감·매출)', bcHead.length === 9 &&
    /색상/.test(bcHead[0].textContent) && /사이즈/.test(bcHead[1].textContent) && /스타일코드/.test(bcHead[2].textContent) &&
    /전주/.test(bcHead[3].textContent) && /당주/.test(bcHead[4].textContent) && /수량 증감/.test(bcHead[5].textContent) &&
    /전주 매출/.test(bcHead[6].textContent) && /당주 매출/.test(bcHead[7].textContent) && /매출 증감/.test(bcHead[8].textContent),
    bcHead.length + '열');
  const bcRows = Array.from(bd.querySelectorAll('tbody tr'));
  check('바코드 행 표시', bcRows.length > 0, bcRows.length + '행');
  function numOf(s) { return parseInt(String(s).replace(/−/g, '-').replace(/[^0-9-]/g, ''), 10) || 0; }
  const bcDeltas = bcRows.map(tr => numOf(tr.children[5].textContent));
  check('하락 상세는 수량 감소 큰 순', bcDeltas.every((v, i) => i === 0 || bcDeltas[i - 1] <= v),
    bcDeltas.slice(0, 5).join(','));
  const chips = bd.querySelectorAll('.bc-chip');
  check('색상 소계 칩', chips.length >= 2, chips.length + '개');
  const colorChip = bd.querySelector('.bc-chip[data-color]:not([data-color=""])');
  click(colorChip);
  const shown = Array.from(bd.querySelectorAll('tbody tr')).filter(tr => !tr.hidden);
  check('색상 칩 클릭 → 그 색상만', shown.length > 0 &&
    shown.every(tr => tr.getAttribute('data-color') === colorChip.getAttribute('data-color')), shown.length + '행');
  click(bd.querySelector('.bc-chip.all'));
  check('전체 칩 → 모든 바코드', Array.from(bd.querySelectorAll('tbody tr')).every(tr => !tr.hidden));
  click(downItem);
  check('다시 클릭 → 상세 접힘', downItem.querySelector('.bc-detail').hidden &&
    downItem.getAttribute('aria-expanded') === 'false');

  /* WoW 급락 표 행 클릭 → 바로 아래 상세 행 */
  const mvRow = q('#moversDown tbody tr.clickable');
  check('급락 표 행도 클릭 가능', !!mvRow && mvRow.getAttribute('role') === 'button');
  click(mvRow);
  const mvLine = q('#moversDown .bc-line');
  check('급락 행 클릭 → 상세 행 열림', !!mvLine && /색상/.test(mvLine.textContent) && /사이즈/.test(mvLine.textContent) &&
    mvRow.getAttribute('aria-expanded') === 'true');
  click(mvRow);
  check('다시 클릭 → 상세 행 닫힘', !q('#moversDown .bc-line') && !mvRow.classList.contains('open'));
  const mvUp = q('#moversUp .mover.clickable');
  click(mvUp);
  check('급증 상품 클릭 → 상세 열림', !mvUp.querySelector('.bc-detail').hidden);
  check('표 헤더 선택 표시', q('#weeklyTable th[data-week="2026-11-23"]').classList.contains('sel'));

  /* 조닝별 성장 기여도 → 조닝 급증/하락 TOP 10 */
  const zRows = qa('#weekDrillZoneList .zc-row');
  check('조닝별 성장 기여도 목록', zRows.length >= 5, zRows.length + '개');
  check('조닝 기여도에 전주→금주·기여도 %', /전주 [\d,]+만 → 금주 [\d,]+만/.test(zRows[0].textContent) &&
    /전체 변동 대비/.test(zRows[0].textContent), zRows[0].textContent.replace(/\s+/g, ' ').slice(0, 70));
  const firstZoneId = zRows[0].getAttribute('data-zone');
  const firstZoneName = d.zones.filter(z => (z.id || '_none') === firstZoneId)[0].name;
  click(zRows[0]);
  check('조닝 클릭 → 조닝 상세 제목', q('#weekDrillTitle').textContent.indexOf(firstZoneName) >= 0,
    q('#weekDrillTitle').textContent);
  check('조닝 클릭 → 기여도 행 선택', q('#weekDrillZoneList .zc-row.on') &&
    q('#weekDrillZoneList .zc-row.on').getAttribute('data-zone') === firstZoneId);
  const zUp = Array.from(qa('#weekDrillUp .drill-item'));
  const zDown = Array.from(qa('#weekDrillDown .drill-item'));
  check('조닝 급증 TOP 10 이하', zUp.length > 0 && zUp.length <= 10, zUp.length);
  check('조닝 하락 TOP 10 이하', zDown.length > 0 && zDown.length <= 10, zDown.length);
  check('조닝 급증 목록은 그 조닝 상품만', zUp.every(el => el.textContent.indexOf(firstZoneName) >= 0) &&
    q('#weekDrillUpTitle').textContent.indexOf(firstZoneName) >= 0);
  check('조닝 하락 목록은 그 조닝 상품만', zDown.every(el => el.textContent.indexOf(firstZoneName) >= 0));
  check('전체 보기 버튼 표시', q('#weekDrillReset').hidden === false);
  click(q('#weekDrillReset'));
  check('전체 보기 → 전체 목록 복귀', q('#weekDrillZoneList .zc-row.on') == null &&
    /전주 대비 변동 분석/.test(q('#weekDrillTitle').textContent) && q('#weekDrillReset').hidden === true);
  click(q('#weekDrillZoneList .zc-row'));
  click(q('#weekDrillZoneList .zc-row'));
  check('같은 조닝 다시 클릭 → 선택 해제', q('#weekDrillZoneList .zc-row.on') == null,
    q('#weekDrillTitle').textContent);

  /* 다른 주차로 전환 */
  click(q('#weekChips button[data-week="2026-11-16"]'));
  check('다른 주차 전환', /11\/16주/.test(q('#weekDrillTitle').textContent) &&
    q('#weekDrillCap').textContent.indexOf('11/9주') >= 0, q('#weekDrillCap').textContent);
  check('이전 칩 선택 해제', !q('#weekChips button[data-week="2026-11-23"]').classList.contains('on'));

  /* 같은 주차 다시 클릭 → 닫기 */
  click(q('#weekChips button[data-week="2026-11-16"]'));
  check('같은 주차 재클릭 → 닫힘', !open());

  /* 표 헤더 클릭 */
  click(q('#weeklyTable th[data-week="2026-11-09"]'));
  check('표 헤더 클릭 → 열림', open() && /11\/9주/.test(q('#weekDrillTitle').textContent));

  /* 조닝 표 헤더도 연동 */
  click(q('#zoneWeeklyTable th[data-week="2026-11-16"]'));
  check('조닝 표 헤더 클릭 → 전환', /11\/16주/.test(q('#weekDrillTitle').textContent));

  /* 조닝 추이 표의 조닝 행 클릭 → 그 조닝 상세 */
  const zTableRow = q('#zoneWeeklyTable tbody tr[data-zone]');
  const zTableId = zTableRow.getAttribute('data-zone');
  const zTableName = window.MS.WeeklyUI.result().zoneRows.filter(z => z.id === zTableId)[0].name;
  click(zTableRow);
  check('조닝 표 행 클릭 → 조닝 상세', open() && q('#weekDrillTitle').textContent.indexOf(zTableName) >= 0,
    q('#weekDrillTitle').textContent);
  check('조닝 표 행 → 기여도 행 선택', q('#weekDrillZoneList .zc-row.on') &&
    q('#weekDrillZoneList .zc-row.on').getAttribute('data-zone') === zTableId);

  /* 닫기 버튼 */
  click(q('#weekDrillClose'));
  check('닫기 버튼 → 닫힘', !open());
  check('닫으면 선택 해제', !q('#weekChips .week-chip.on'));

  /* 차트 포인트 클릭 → 주차 선택 */
  const menChart = zoneCharts.filter(x => x.canvas === 'chartZoneMen')[0];
  menChart.cfg.options.onClick.call({}, null, [{ index: 3 }]);
  check('차트 포인트 클릭 → 열림', open() && /11\/23주/.test(q('#weekDrillTitle').textContent));

  /* 데이터 교체 → 초기화 */
  window.MS.WeeklyUI.render();
  check('데이터 교체 시 초기화', !open() && !q('#weekChips .week-chip.on'));

  /* 첫 주차 */
  click(q('#weekChips button[data-week="2026-10-26"]'));
  check('첫 주차 패널', open() && /주간 상품 분석/.test(q('#weekDrillTitle').textContent),
    q('#weekDrillTitle').textContent);
  check('첫 주차 하락 열 숨김', q('#weekDrillDownCol').hidden === true);
  check('첫 주차 상위 상품 표시', qa('#weekDrillUp .drill-item').length === 10,
    qa('#weekDrillUp .drill-item').length);
  check('첫 주차 안내 문구', /전주/.test(q('#weekDrillCause').textContent));
  check('첫 주차 조닝은 매출 구성으로 표시', /조닝별 매출 구성/.test(q('#weekDrillZoneTitle').textContent) &&
    /조닝 매출의/.test(q('#weekDrillZoneList').textContent) && !/전주 0원/.test(q('#weekDrillZoneList').textContent),
    q('#weekDrillZoneTitle').textContent);
  click(q('#weekDrillZoneList .zc-row'));
  check('첫 주차 조닝 클릭 → 이 주 상위 상품', /매출 상위 상품/.test(q('#weekDrillUpTitle').textContent) &&
    qa('#weekDrillUp .drill-item').length > 0, q('#weekDrillUpTitle').textContent);

  /* 공개(데모) 모드 — 실제 조닝맵이 먼저 로드되고 판매·재고는 데모인 상태.
     데모 판매는 데모 조닝맵으로 매칭돼야 차트·드릴다운이 빈 화면이 되지 않는다. */
  const liveErrors = [];
  const lvc = new VirtualConsole();
  lvc.on('jsdomError', e => {
    const msg = String(e && e.message || e);
    if (!/Not implemented/.test(msg)) liveErrors.push(msg);
  });
  lvc.on('error', (...args) => liveErrors.push('console.error: ' + args.map(String).join(' ')));
  const liveHtml = html.replace(/\s*<script src="data\/(?:store-data|sales-seed|vm-data)\.js[^"]*"><\/script>/g, '');
  const ldom = new JSDOM(liveHtml, {
    url: 'file://' + path.join(root, 'index.html'),
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: lvc,
    beforeParse(w) {
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.alert = () => {};
    }
  });
  await new Promise((resolve, reject) => {
    let n = 0;
    const t = setInterval(() => {
      if (ldom.window.document.documentElement.dataset.ready === '1') { clearInterval(t); resolve(); }
      else if (++n > 300) { clearInterval(t); reject(new Error('공개 모드 ready 타임아웃')); }
    }, 50);
  }).catch(e => check('공개 모드 초기화', false, e.message));
  const L = ldom.window;
  const LD = L.document;
  const lq = s => LD.querySelector(s);
  const lclick = el => el && el.dispatchEvent(new L.MouseEvent('click', { bubbles: true }));
  check('공개 모드 = 데모 데이터', L.MS.DATA_MODE === 'demo', L.MS.DATA_MODE);
  check('공개 모드: 데모 조닝맵으로 매칭', /데모 조닝맵/.test(L.MS.WeeklyUI.result().meta.zoningSource || ''),
    L.MS.WeeklyUI.result().meta.zoningSource);
  check('공개 모드: 맨즈 조닝 차트 데이터', /맨즈 조닝 [1-9]/.test(lq('#zoneMenNote').textContent), lq('#zoneMenNote').textContent);
  check('공개 모드: 우먼즈 조닝 차트 데이터', /우먼즈 조닝 [1-9]/.test(lq('#zoneWomenNote').textContent), lq('#zoneWomenNote').textContent);
  check('공개 모드: 조닝 표에 데모 조닝', /남성 아우터|우먼 아우터|남성 팬츠/.test(lq('#zoneWeeklyTable').textContent));
  const lMenChart = L.__charts.filter(x => x.canvas === 'chartZoneMen')[0];
  check('공개 모드: 맨즈 차트 시리즈', !!lMenChart && lMenChart.cfg.data.datasets.length >= 3,
    lMenChart && lMenChart.cfg.data.datasets.length);
  lclick(lq('#weekChips button[data-week="2026-11-23"]'));
  check('공개 모드: 주차 클릭 패널', !lq('#weekDrillCard').hidden && lq('#weekDrillTitle').textContent.indexOf('11/23주') >= 0,
    lq('#weekDrillTitle').textContent);
  const lz = lq('#weekDrillZoneList .zc-row');
  check('공개 모드: 조닝 기여도 행', !!lz);
  if (lz) {
    const lzid = lz.getAttribute('data-zone');
    const ldemo = L.MS.WeeklyUI.result().drilldowns['2026-11-23'];
    const lzone = ldemo.zones.filter(z => (z.id || '_none') === lzid)[0];
    lclick(lz);
    check('공개 모드: 조닝 클릭 상세', lq('#weekDrillTitle').textContent.indexOf(lzone.name) >= 0,
      lq('#weekDrillTitle').textContent);
    const lItems = LD.querySelectorAll('#weekDrillUp .drill-item, #weekDrillDown .drill-item');
    check('공개 모드: 조닝 상품 목록', lItems.length > 0 && lItems.length <= 20, lItems.length);
  }
  const lItem = lq('#weekDrillUp .drill-item.clickable') || lq('#weekDrillDown .drill-item.clickable');
  if (lItem) {
    lclick(lItem);
    const lBd = lItem.querySelector('.bc-detail');
    check('공개 모드: 상품 클릭 → 바코드 상세', lBd && !lBd.hidden && /색상/.test(lBd.textContent) && /사이즈/.test(lBd.textContent),
      lBd ? lBd.textContent.slice(0, 40) : '');
  } else {
    check('공개 모드: 상품 클릭 → 바코드 상세', false, '상품 항목 없음');
  }
  check('공개 모드: JS 오류 없음', liveErrors.length === 0, liveErrors.slice(0, 3).join(' | '));
  ldom.window.close();

  check('JS 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
  dom.window.close();
  finish();
})();

function finish() {
  console.log('');
  console.log(failed ? 'FAILED ' + failed : 'ALL PASS');
  process.exitCode = failed ? 1 : 0;
}
