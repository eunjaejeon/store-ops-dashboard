/* 텍스트 덤프 — 렌더 결과를 눈으로 검토하기 위한 도구 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace('<script src="vendor/chart.umd.min.js"></script>',
  '<script>window.Chart = function () { return { destroy: function () {} }; };</script>');
html = html.replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');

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

const wait = () => new Promise((res) => {
  let n = 0;
  const t = setInterval(() => { if (document.documentElement.dataset.ready === '1' || ++n > 200) { clearInterval(t); res(); } }, 50);
});

function txt(sel) {
  const n = document.querySelector(sel);
  if (!n) return '(없음)';
  return n.textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

wait().then(() => {
  const out = [];
  out.push('=== 매출 탭 ===');
  out.push('[hero] ' + txt('.hero'));
  out.push('[KPI]');
  document.querySelectorAll('#kpiGrid .kpi').forEach((k) => {
    out.push('  · ' + k.textContent.replace(/\s+/g, ' ').trim());
  });
  out.push('[카테고리 범례] ' + txt('#categoryLegend').replace(/\n/g, ' | '));
  out.push('[동반구매 상품] ' + txt('#pairProducts').replace(/\n/g, ' | ').slice(0, 600));
  out.push('[동반구매 카테고리] ' + txt('#pairCategories').replace(/\n/g, ' | ').slice(0, 400));
  out.push('[추천]');
  document.querySelectorAll('#recGrid .rec').forEach((r) => out.push('  · ' + r.textContent.replace(/\s+/g, ' ').trim()));
  out.push('[히트맵] ' + txt('#heatTable').replace(/\n/g, ' ').slice(0, 500));
  out.push('[고객구성] ' + txt('#genderLegend').replace(/\n/g, ' | '));
  out.push('[사이즈 note] ' + txt('#sizeNote'));
  out.push('[컬러 note] ' + txt('#colorNote'));
  out.push('[basket tag] ' + txt('#basketTag'));
  out.push('[TOP 표] ' + txt('#topTable').replace(/\n/g, ' ').slice(0, 700));
  out.push('[데이터] ' + txt('#dataList').replace(/\n/g, ' | '));

  out.push('\n=== 스케줄 탭 ===');
  out.push('[주] ' + txt('#wkLabel'));
  out.push('[KPI]');
  document.querySelectorAll('#schedKpi .kpi').forEach((k) => out.push('  · ' + k.textContent.replace(/\s+/g, ' ').trim()));
  out.push('[경고] ' + txt('#schedAlert').replace(/\n/g, '\n    ').slice(0, 2200));
  out.push('[일별]');
  document.querySelectorAll('#dayStrip .day-card').forEach((d) => out.push('  · ' + d.textContent.replace(/\s+/g, ' ').trim()));
  out.push('[표 머리] ' + txt('#schedTable thead').replace(/\n/g, ' '));
  out.push('[표 앞 4행]');
  document.querySelectorAll('#schedTable tbody tr').forEach((tr, i) => { if (i < 4) out.push('  · ' + tr.textContent.replace(/\s+/g, ' ').trim()); });
  out.push('[표 합계행] ' + txt('#schedTable tfoot').replace(/\n/g, ' | '));
  out.push('[필요인원] ' + txt('#needList').replace(/\n/g, ' | '));
  out.push('[템플릿] ' + txt('#tplList').replace(/\n/g, ' | ').slice(0, 500));
  out.push('[직원표 머리] ' + txt('#staffTable thead').replace(/\n/g, ' | '));
  out.push('[직원 1행] ' + (document.querySelector('#staffTable tbody tr') || {}).textContent);

  if (errs.length) out.push('\nJS 오류: ' + errs.slice(0, 5).join(' / '));
  console.log(out.join('\n'));
});
