/* 데모 모드 테스트 — 실데이터 파일 없이 index.html 이 동작하는지 확인 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

// 실데이터 스크립트 제거 (공개 저장소에 올렸을 때와 같은 상태)
// — index.html 의 <script src="…?v=…"> 캐시 버스터가 바뀌어도 계속 잡히도록 정규식으로 지운다.
html = html
  .replace(/<script src="data\/(store-data|sales-seed|vm-data|zoning-seed|floorplan-data)\.js[^"]*"><\/script>/g, '')
  .replace('<script src="vendor/chart.umd.min.js"></script>',
    '<script>window.Chart = function () { return { destroy: function () {} }; };</script>')
  .replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');

const errs = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => { if (!/Not implemented/.test(String(e.message))) errs.push(String(e.message)); });
vc.on('error', (...a) => errs.push(a.map(String).join(' ')));

const dom = new JSDOM(html, {
  url: 'file://' + path.join(root, 'index.html'),
  runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) { w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = () => {}; }
});
const { window } = dom, { document } = window;

function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) process.exitCode = 1;
}

const wait = () => new Promise((res) => {
  let n = 0;
  const t = setInterval(() => { if (document.documentElement.dataset.ready === '1' || ++n > 200) { clearInterval(t); res(); } }, 50);
});

wait().then(() => {
  const q = (s) => document.querySelector(s);
  const qa = (s) => document.querySelectorAll(s);
  check('데모 모드', window.MS.DATA_MODE === 'demo', window.MS.DATA_MODE);
  check('데모 KPI', qa('#kpiGrid .kpi').length === 6);
  check('데모 추천', qa('#recGrid .rec').length >= 3, qa('#recGrid .rec').length);
  check('데모 스케줄', qa('#schedTable tbody tr').length === 12, qa('#schedTable tbody tr').length);
  check('데모 필요인원', qa('#needList tbody tr').length === 7);
  check('데모 주간 2주', qa('#weeklyTable thead th').length === 4, qa('#weeklyTable thead th').length);
  check('데모 상품군 추이', qa('#weeklyCats tbody tr').length === 4);
  check('데모 조닝 추이', qa('#zoneWeeklyTable tbody tr').length >= 5, qa('#zoneWeeklyTable tbody tr').length);
  check('데모 급락 상품', qa('#moversDown tbody tr').length >= 1, qa('#moversDown tbody tr').length);
  check('데모 보고 요약', /주간 매출 요약/.test(q('#vmReport').textContent));
  check('데모 국내 vs 택스프리', qa('#tfSplit .tf-crow').length === 3 && qa('#tfSplit .tf-side').length === 2);
  check('데모 택스프리 사이즈·컬러', qa('#tfSize .tf-row').length >= 3 && qa('#tfColor .tf-row').length >= 3,
    qa('#tfSize .tf-row').length + '/' + qa('#tfColor .tf-row').length);
  check('데모 택스프리 자동 요약', qa('#tfInsight li').length >= 2, qa('#tfInsight li').length);

  const vmBtn = document.querySelector('.nav button[data-tab="vm"]');
  vmBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('데모 VM 존', qa('#vmZones .zone-card').length === 9, qa('#vmZones .zone-card').length);
  check('데모 VM 계획', qa('#vmPlanTable tbody tr').length > 10, qa('#vmPlanTable tbody tr').length);
  check('데모 우선순위', qa('#vmPriorities .prio-card').length >= 3, qa('#vmPriorities .prio-card').length);

  if (errs.length) {
    console.log('\nJS 오류:');
    errs.slice(0, 10).forEach((e) => console.log('  ' + e.slice(0, 300)));
    process.exitCode = 1;
  } else {
    console.log('\nJS 오류 없음');
  }
}).catch((e) => { console.error('TEST ERROR', e); process.exitCode = 1; });
