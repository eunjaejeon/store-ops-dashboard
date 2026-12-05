/* 판매 RAW 날짜별 누적 병합 테스트
   1) 데모 상태에서 12/01 업로드 → 데모는 섞이지 않고 12/01만
   2) 이어서 12/02 업로드 → 12/01 + 12/02 누적
   3) 12/02 수정본 재업로드 → 12/02만 교체(중복 없음), 12/01 유지
   4) 새로고침(IndexedDB 복원) → 누적 상태 유지
   5) 실데이터 시드(11월) 위에 12/03 업로드 → 시드 + 12/03 누적
   6) 시드 기간(11/15) 파일 재업로드 → 그 날짜만 교체
*/
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const { withRealData } = require('./lib/test-html');

const root = path.join(__dirname, '..');
const fullHtml = withRealData(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));

// Chart.js·xlsx는 스텁 (jsdom에는 canvas가 없고, 로딩 시간을 줄인다)
function stubVendors(html) {
  return html.replace(
    '<script src="vendor/chart.umd.min.js"></script>',
    '<script>window.Chart = function (c, cfg) { this.cfg = cfg; return { destroy: function () {} }; };</script>'
  ).replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');
}

// 공개 페이지와 같은 상태 — 실데이터 스크립트 제거 (데모 데이터만)
const demoHtml = stubVendors(fullHtml
  .replace(/<script src="data\/(store-data|sales-seed|vm-data|zoning-seed|floorplan-data)\.js[^"]*"><\/script>/g, ''));

const realHtml = stubVendors(fullHtml);

function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) process.exitCode = 1;
}

/* ---------- 가짜 IndexedDB (persist-test와 동일) ---------- */
function makeFakeIndexedDB(disk) {
  function open() {
    const req = {};
    setTimeout(() => {
      if (!disk.stores) disk.stores = new Map();
      const stores = disk.stores;
      const db = {};
      db.objectStoreNames = { contains: (n) => stores.has(n) };
      db.createObjectStore = (n) => { if (!stores.has(n)) stores.set(n, new Map()); };
      db.close = () => {};
      db.transaction = (n) => {
        if (!stores.has(n)) throw new Error('NotFoundError: ' + n);
        const data = stores.get(n);
        const ops = [];
        const tx = { oncomplete: null, onerror: null, onabort: null };
        tx.objectStore = () => ({
          put(v, k) { ops.push(() => data.set(k, v)); return {}; },
          get(k) {
            const r = {};
            setTimeout(() => { r.result = data.get(k); if (r.onsuccess) r.onsuccess(); }, 0);
            return r;
          },
          delete(k) { ops.push(() => data.delete(k)); return {}; }
        });
        setTimeout(() => { ops.forEach((f) => f()); if (tx.oncomplete) tx.oncomplete(); }, 2);
        return tx;
      };
      req.result = db;
      if (!stores.has('datasets') && req.onupgradeneeded) req.onupgradeneeded();
      if (req.onsuccess) req.onsuccess();
    }, 1);
    return req;
  }
  return { open };
}

function openPage(html, disk) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(String(e.message))) errors.push('jsdomError: ' + e.message); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));
  vc.on('warn', () => {});
  const dom = new JSDOM(html, {
    url: 'file://' + path.join(root, 'index.html'),
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(w) {
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      if (!w.Blob.prototype.text) {
        w.Blob.prototype.text = function () {
          const blob = this;
          return new Promise((resolve, reject) => {
            const fr = new w.FileReader();
            fr.onload = () => resolve(String(fr.result));
            fr.onerror = () => reject(fr.error || new Error('파일을 읽지 못했습니다.'));
            fr.readAsText(blob);
          });
        };
      }
      if (disk) w.indexedDB = makeFakeIndexedDB(disk);
    }
  });
  const { window } = dom;
  const { document } = window;
  const ready = () => new Promise((resolve, reject) => {
    let n = 0;
    const t = setInterval(() => {
      if (document.documentElement.dataset.ready === '1') { clearInterval(t); resolve(); }
      else if (++n > 200) { clearInterval(t); reject(new Error('app ready timeout')); }
    }, 40);
  });
  return { window, document, errors, ready };
}

function waitFor(fn, ms = 6000) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const t = setInterval(() => {
      let v = false;
      try { v = fn(); } catch (e) { /* ignore */ }
      if (v) { clearInterval(t); resolve(); }
      else if (Date.now() - t0 > ms) { clearInterval(t); reject(new Error('timeout')); }
    }, 50);
  });
}

/* ---------- 테스트용 판매 RAW ---------- */
const HEAD = '판매일자,판매시간,영수증번호,스타일코드,상품명,브랜드명,옵션명,판매수량,판매금액,실결제금액,정상가,결제구분';
function salesCsv(rows) {
  return [HEAD].concat(rows.map((r) => r.join(','))).join('\n');
}
const D1201 = [
  ['2026-12-01', '13:10', 'R001', 'ST001', '릴렉스드 핏 셔츠 [화이트]', '무신사 스탠다드', 'L', 2, 59800, 53820, 59800, '판매'],
  ['2026-12-01', '13:12', 'R001', 'ST002', '스트레이트 데님 [인디고]', '무신사 스탠다드', '30', 1, 39900, 35910, 39900, '판매']
];
const D1202 = [
  ['2026-12-02', '15:40', 'R002', 'ST001', '릴렉스드 핏 셔츠 [화이트]', '무신사 스탠다드', 'M', 1, 29900, 26910, 29900, '판매'],
  ['2026-12-02', '19:05', 'R003', 'ST003', '캐시미어 니트 [그레이]', '무신사 스탠다드', 'M', 1, 69900, 62910, 69900, '판매']
];
const D1202_FIX = [
  ['2026-12-02', '15:40', 'R902', 'ST001', '릴렉스드 핏 셔츠 [화이트]', '무신사 스탠다드', 'L', 2, 59800, 53820, 59800, '판매'],
  ['2026-12-02', '18:00', 'R903', 'ST004', '오버사이즈 후디 [블랙]', '무신사 스탠다드', 'XL', 1, 49900, 44910, 49900, '판매'],
  ['2026-12-02', '18:02', 'R903', 'ST002', '스트레이트 데님 [인디고]', '무신사 스탠다드', '32', 1, 39900, 35910, 39900, '판매']
];
const D1203 = [
  ['2026-12-03', '12:20', 'R011', 'ST005', '캐시미어 니트 [그레이]', '무신사 스탠다드', 'L', 1, 69900, 62910, 69900, '판매'],
  ['2026-12-03', '20:45', 'R012', 'ST006', '숏 패딩 [블랙]', '무신사 스탠다드', 'M', 1, 129000, 116100, 129000, '판매']
];
const D1115 = [
  ['2026-11-15', '14:00', 'R777', 'ST007', '테스트 니트 [크림]', '무신사 스탠다드', 'S', 2, 79800, 71820, 79800, '판매']
];

function dropCsv(p, csv, name) {
  const file = new p.window.File([csv], name, { type: 'text/csv' });
  const ev = new p.window.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { files: [file] } });
  p.document.querySelector('#dropZone').dispatchEvent(ev);
}

function dsOf(p) { return p.window.MS.Dashboard.getDataset(); }
function rowsOn(ds, date) {
  const di = ds.days.indexOf(date);
  if (di < 0) return 0;
  return ds.rows.filter((r) => r[0] === di).length;
}
function paidOn(ds, date) {
  const di = ds.days.indexOf(date);
  if (di < 0) return 0;
  return ds.rows.reduce((s, r) => (r[0] === di ? s + (r[7] || 0) : s), 0);
}
function badge(p) { return p.document.querySelector('#dataBadge').textContent; }

(async function () {
  const disk = {};

  /* ================= A. 데모 상태에서 누적 ================= */
  const a1 = openPage(demoHtml, disk);
  await a1.ready();
  check('[데모] 처음에는 시드(데모) 데이터', a1.window.MS.Dashboard.state.origin === 'seed', dsOf(a1).meta.source);
  check('[데모] 처음 배지에 데모 표시', /데모 데이터/.test(badge(a1)), badge(a1));

  dropCsv(a1, salesCsv(D1201), 'sales_20261201.csv');
  await waitFor(() => dsOf(a1).meta.rows === 2 && /저장됨/.test(badge(a1)));
  let ds = dsOf(a1);
  check('[데모] 12/01 업로드 → 12/01만 남음(데모 미포함)',
    ds.meta.days === 1 && ds.days.length === 1 && ds.days[0] === '2026-12-01' && ds.meta.rows === 2,
    ds.days.join(',') + ' / ' + ds.meta.rows + '행');
  check('[데모] 데모 기간이 섞이지 않음', !ds.days.some((d) => d < '2026-12-01'),
    ds.meta.period.from + '~' + ds.meta.period.to);
  check('[데모] 배지에 누적 1일·파일명·행수·저장됨',
    /누적 1일/.test(badge(a1)) && /sales_20261201\.csv/.test(badge(a1)) && /2행/.test(badge(a1)) && /저장됨/.test(badge(a1)),
    badge(a1));

  dropCsv(a1, salesCsv(D1202), 'sales_20261202.csv');
  await waitFor(() => dsOf(a1).meta.days === 2 && dsOf(a1).meta.rows === 4 && /저장됨/.test(badge(a1)));
  ds = dsOf(a1);
  check('[누적] 12/02 업로드 → 12/01 + 12/02', ds.meta.days === 2 && ds.meta.rows === 4 &&
    rowsOn(ds, '2026-12-01') === 2 && rowsOn(ds, '2026-12-02') === 2, ds.days.join(', '));
  check('[누적] 기간 12/1~12/2', ds.meta.period.from === '2026-12-01' && ds.meta.period.to === '2026-12-02',
    ds.meta.period.from + '~' + ds.meta.period.to);
  check('[누적] 배지 누적 2일', /누적 2일/.test(badge(a1)), badge(a1));
  check('[누적] dataList 에 누적·최근 업로드 표시',
    /누적/.test(a1.document.querySelector('#dataList').textContent) &&
    /sales_20261202\.csv/.test(a1.document.querySelector('#dataList').textContent));

  const paid1201Before = paidOn(ds, '2026-12-01');
  dropCsv(a1, salesCsv(D1202_FIX), 'sales_20261202_fix.csv');
  await waitFor(() => /fix\.csv/.test(badge(a1)) && /저장됨/.test(badge(a1)));
  await waitFor(() => dsOf(a1).meta.rows === 5);
  ds = dsOf(a1);
  check('[교체] 12/02 수정본 → 12/02 행이 3개(중복 없음)', rowsOn(ds, '2026-12-02') === 3, rowsOn(ds, '2026-12-02'));
  check('[교체] 12/02 매출이 새 파일 값으로 교체', paidOn(ds, '2026-12-02') === (53820 + 44910 + 35910),
    paidOn(ds, '2026-12-02'));
  check('[교체] 12/01 그대로 유지(행·매출)', rowsOn(ds, '2026-12-01') === 2 && paidOn(ds, '2026-12-01') === paid1201Before,
    rowsOn(ds, '2026-12-01') + '행 ' + paidOn(ds, '2026-12-01') + '원');
  check('[교체] 총 5행 · 2일', ds.meta.rows === 5 && ds.meta.days === 2, ds.meta.rows + '행');
  check('[교체] meta.merge.replaced = 12/02', JSON.stringify(ds.meta.merge.replaced) === JSON.stringify(['2026-12-02']),
    JSON.stringify(ds.meta.merge.replaced));
  check('[교체] 토스트/배지 안내', /누적 2일/.test(badge(a1)), badge(a1));

  const saved = disk.stores.get('datasets').get('sales_raw');
  check('[저장] IndexedDB 에 누적본 저장', !!saved && saved.ds.meta.rows === 5 && saved.ds.meta.days === 2,
    saved ? saved.fileName + ' / ' + saved.ds.meta.rows + '행' : '없음');

  /* 4) 새로고침 복원 */
  const a2 = openPage(demoHtml, disk);
  await a2.ready();
  await waitFor(() => dsOf(a2).meta.rows === 5 && /저장됨/.test(badge(a2)));
  ds = dsOf(a2);
  check('[복원] 새로고침 후 12/01 + 12/02 유지', ds.meta.days === 2 && ds.meta.rows === 5 &&
    rowsOn(ds, '2026-12-01') === 2 && rowsOn(ds, '2026-12-02') === 3, ds.days.join(', ') + ' / ' + ds.meta.rows + '행');
  check('[복원] 출처가 업로드 누적', a2.window.MS.Dashboard.state.origin === 'upload' && !/데모/.test(ds.meta.source),
    ds.meta.source);
  check('[복원] 배지 누적 2일', /누적 2일/.test(badge(a2)), badge(a2));
  check('[복원] 페이지 JS 오류 없음', a2.errors.length === 0, a2.errors.slice(0, 3).join(' | '));

  /* 5) 복원 후 이어서 12/03 추가 */
  dropCsv(a2, salesCsv(D1203), 'sales_20261203.csv');
  await waitFor(() => dsOf(a2).meta.days === 3 && /저장됨/.test(badge(a2)));
  ds = dsOf(a2);
  check('[이어쓰기] 복원본 위에 12/03 추가 → 3일 7행', ds.meta.days === 3 && ds.meta.rows === 7 &&
    rowsOn(ds, '2026-12-03') === 2, ds.meta.days + '일 ' + ds.meta.rows + '행');
  check('[이어쓰기] 업로드 이력 4회', ds.meta.merge.uploads.length === 4, ds.meta.merge.uploads.length);

  /* 6) 기본 데이터로 복원 */
  a2.document.querySelector('#btnResetData').dispatchEvent(new a2.window.MouseEvent('click', { bubbles: true }));
  await waitFor(() => !disk.stores.get('datasets').has('sales_raw'));
  check('[초기화] IndexedDB 삭제·시드 복귀', a2.window.MS.Dashboard.state.origin === 'seed' &&
    /데모 데이터/.test(badge(a2)), badge(a2));

  /* ================= B. 실데이터 시드(11월) 위에 누적 ================= */
  if (!fs.existsSync(path.join(root, 'data/sales-seed.js'))) {
    console.log('SKIP 실데이터 시드 테스트 — data/sales-seed.js 없음 (공개 저장소 상태)');
  } else {
  const disk2 = {};
  const b1 = openPage(realHtml, disk2);
  await b1.ready();
  const seedRows = dsOf(b1).meta.rows;
  const seedDays = dsOf(b1).meta.days;
  check('[실데이터] 시드 11월 로드', b1.window.MS.Dashboard.state.origin === 'seed' && seedDays === 30,
    dsOf(b1).meta.period.from + '~' + dsOf(b1).meta.period.to + ' ' + seedRows + '행');

  dropCsv(b1, salesCsv(D1203), 'sales_20261203.csv');
  await waitFor(() => dsOf(b1).meta.days === seedDays + 1 && /저장됨/.test(badge(b1)));
  ds = dsOf(b1);
  check('[실데이터] 12/03 이 시드 위에 누적', ds.meta.rows === seedRows + 2 && ds.meta.period.to === '2026-12-03' &&
    rowsOn(ds, '2026-12-03') === 2, ds.meta.rows + '행 / ' + ds.meta.period.from + '~' + ds.meta.period.to);
  check('[실데이터] 시드가 기준 데이터로 기록됨', !!ds.meta.merge.baseline &&
    ds.meta.merge.baseline.rows === seedRows, ds.meta.merge.baseline ? ds.meta.merge.baseline.from + '~' + ds.meta.merge.baseline.to : '없음');
  check('[실데이터] dataList 에 기준 데이터 표시', /기준 데이터/.test(b1.document.querySelector('#dataList').textContent));

  const seed1115 = rowsOn(ds, '2026-11-15');
  const seed1114 = rowsOn(ds, '2026-11-14');
  const paid1114 = paidOn(ds, '2026-11-14');
  dropCsv(b1, salesCsv(D1115), 'sales_20261115_fix.csv');
  await waitFor(() => /1115_fix\.csv/.test(badge(b1)) && /저장됨/.test(badge(b1)));
  await waitFor(() => rowsOn(dsOf(b1), '2026-11-15') === 1);
  ds = dsOf(b1);
  check('[날짜 교체] 11/15 시드 행이 새 파일로 교체', seed1115 > 1 && rowsOn(ds, '2026-11-15') === 1,
    '기존 ' + seed1115 + '행 → ' + rowsOn(ds, '2026-11-15') + '행');
  check('[날짜 교체] 총 행 수 = 시드 - 11/15 + 새 11/15 + 12/03', ds.meta.rows === seedRows - seed1115 + 1 + 2, ds.meta.rows);
  check('[날짜 교체] 11/14 등 다른 날짜 그대로', rowsOn(ds, '2026-11-14') === seed1114 && paidOn(ds, '2026-11-14') === paid1114);
  check('[날짜 교체] 기간·일수 유지', ds.meta.days === seedDays + 1, ds.meta.days + '일');
  check('[날짜 교체] meta.merge.replaced = 11/15', JSON.stringify(ds.meta.merge.replaced) === JSON.stringify(['2026-11-15']),
    JSON.stringify(ds.meta.merge.replaced));
  check('[실데이터] 페이지 JS 오류 없음', b1.errors.length === 0, b1.errors.slice(0, 3).join(' | '));

  /* 7) 실데이터 새로고침 복원 */
  const b2 = openPage(realHtml, disk2);
  await b2.ready();
  await waitFor(() => /저장됨/.test(badge(b2)) && dsOf(b2).meta.isUserUpload);
  ds = dsOf(b2);
  check('[실데이터 복원] 누적 상태 유지', ds.meta.rows === seedRows - seed1115 + 3 && ds.meta.days === seedDays + 1,
    ds.meta.days + '일 ' + ds.meta.rows + '행');
  check('[실데이터 복원] 배지 누적 일수', /누적 31일/.test(badge(b2)), badge(b2));
  check('[실데이터 복원] JS 오류 없음', b2.errors.length === 0, b2.errors.slice(0, 3).join(' | '));
  }

  console.log('\n완료' + (process.exitCode ? ' (실패 있음)' : ''));
})();
