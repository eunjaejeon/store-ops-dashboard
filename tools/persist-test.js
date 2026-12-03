/* 브라우저 저장(IndexedDB) 테스트 — 판매 RAW 업로드 → 새로고침 복원 → 기본 데이터 복원
   jsdom에는 IndexedDB가 없으므로, 같은 프로세스 안에서 살아남는 가짜 IndexedDB를 끼워
   '새로고침'을 새 JSDOM 인스턴스로 흉내 냅니다. */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

// 공개 페이지(데모 데이터)와 같은 상태로 맞춘다 — 업로드 파일이 기존 데이터를 대체하는 상태에서
// IndexedDB 저장·복원만 검사하기 위함. (실데이터 위 누적 병합은 merge-test.js가 검사한다.)
html = html.replace(/<script src="data\/(store-data|sales-seed|vm-data|zoning-seed|floorplan-data)\.js[^"]*"><\/script>/g, '');

// Chart.js·xlsx는 스텁 (jsdom에는 canvas가 없고, 로딩 시간을 줄인다)
html = html.replace(
  '<script src="vendor/chart.umd.min.js"></script>',
  '<script>window.Chart = function (c, cfg) { this.cfg = cfg; return { destroy: function () {} }; };</script>'
).replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');

function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) process.exitCode = 1;
}

/* ---------- 가짜 IndexedDB ---------- */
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

/* ---------- 페이지 열기 ---------- */
function openPage(disk) {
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
      /* jsdom의 Blob/File에는 text()가 없어 앱의 파일 읽기 경로를 위해 채워 준다 */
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

function waitFor(fn, ms = 4000) {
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

/* ---------- 업로드 파일(작은 판매 RAW) ---------- */
const csv = [
  '판매일자,판매시간,영수증번호,스타일코드,상품명,브랜드명,옵션명,판매수량,판매금액,실결제금액,정상가,결제구분',
  '2026-11-01,13:10,R001,ST001,릴렉스드 핏 셔츠 [화이트],무신사 스탠다드,L,2,59800,53820,59800,판매',
  '2026-11-01,13:12,R001,ST002,스트레이트 데님 [인디고],무신사 스탠다드,30,1,39900,35910,39900,판매',
  '2026-11-02,15:40,R002,ST001,릴렉스드 핏 셔츠 [화이트],무신사 스탠다드,M,1,29900,26910,29900,판매',
  '2026-11-03,19:05,R003,ST003,캐시미어 니트 [그레이],무신사 스탠다드,M,1,69900,62910,69900,판매'
].join('\n');

const expectedRows = 4;

const disk = {};

(async function () {
  // --- 1. 첫 방문: 업로드 → IndexedDB 저장 ---
  const p1 = openPage(disk);
  await p1.ready();
  const w1 = p1.window, d1 = p1.document;
  check('처음에는 저장된 판매 RAW 없음', !/저장됨/.test(d1.querySelector('#dataBadge').textContent),
    d1.querySelector('#dataBadge').textContent.trim());
  check('처음에는 기본(시드) 데이터', w1.MS.Dashboard.state.origin === 'seed');

  const file = new w1.File([csv], 'sales_upload_test.csv', { type: 'text/csv' });
  const drop = new w1.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
  d1.querySelector('#dropZone').dispatchEvent(drop);

  await waitFor(() => /저장됨/.test(d1.querySelector('#dataBadge').textContent));
  check('업로드 후 배지: 파일명·행 수·저장됨',
    /sales_upload_test\.csv/.test(d1.querySelector('#dataBadge').textContent) &&
    /4행/.test(d1.querySelector('#dataBadge').textContent) &&
    /저장됨/.test(d1.querySelector('#dataBadge').textContent),
    d1.querySelector('#dataBadge').textContent.trim());
  check('업로드 데이터 행 수', w1.MS.Dashboard.getDataset().meta.rows === expectedRows,
    w1.MS.Dashboard.getDataset().meta.rows);
  check('데이터 목록에 저장 상태', /브라우저에 저장됨/.test(d1.querySelector('#dataList').textContent),
    d1.querySelector('#dataList').textContent.slice(0, 80).replace(/\s+/g, ' '));

  const rec = disk.stores.get('datasets').get('sales_raw');
  check('IndexedDB sales_raw 저장', !!rec && !!rec.ds && rec.ds.rows.length === expectedRows,
    rec ? rec.fileName + ' / ' + rec.savedAt : '없음');
  check('저장된 meta 포함', !!rec && rec.ds.meta && rec.ds.meta.rows === expectedRows && !!rec.ds.meta.period);
  check('1차 페이지 JS 오류 없음', p1.errors.length === 0, p1.errors.slice(0, 3).join(' | '));

  // --- 2. 새로고침: IndexedDB에서 자동 복원 ---
  const p2 = openPage(disk);
  await p2.ready();
  const w2 = p2.window, d2 = p2.document;
  await waitFor(() => /저장됨/.test(d2.querySelector('#dataBadge').textContent));
  check('새로고침 후 자동 복원', w2.MS.Dashboard.getDataset().meta.rows === expectedRows,
    w2.MS.Dashboard.getDataset().meta.rows);
  check('복원 배지 표시', /sales_upload_test\.csv/.test(d2.querySelector('#dataBadge').textContent) &&
    /저장됨/.test(d2.querySelector('#dataBadge').textContent), d2.querySelector('#dataBadge').textContent.trim());
  check('복원 데이터 출처', /sales_upload_test\.csv/.test(d2.querySelector('#dataList').textContent));
  check('복원 후 차트/KPI 렌더', d2.querySelectorAll('#kpiGrid .kpi').length === 6);
  check('2차 페이지 JS 오류 없음', p2.errors.length === 0, p2.errors.slice(0, 3).join(' | '));

  // --- 3. 기본 데이터로 복원 → IndexedDB 삭제 ---
  d2.querySelector('#btnResetData').dispatchEvent(new w2.MouseEvent('click', { bubbles: true }));
  await waitFor(() => !disk.stores.get('datasets').has('sales_raw'));
  check('초기화 시 IndexedDB sales_raw 삭제', !disk.stores.get('datasets').has('sales_raw'));
  check('초기화 후 배지 기본 데이터', !/sales_upload_test/.test(d2.querySelector('#dataBadge').textContent) &&
    !/저장됨/.test(d2.querySelector('#dataBadge').textContent), d2.querySelector('#dataBadge').textContent.trim());
  check('초기화 후 데이터 시드 복귀', w2.MS.Dashboard.state.origin === 'seed');

  // --- 4. IndexedDB 없는 환경: 조용히 건너뛰기 ---
  const p3 = openPage(null);
  await p3.ready();
  const w3 = p3.window, d3 = p3.document;
  const file3 = new w3.File([csv], 'no_idb.csv', { type: 'text/csv' });
  const drop3 = new w3.Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(drop3, 'dataTransfer', { value: { files: [file3] } });
  d3.querySelector('#dropZone').dispatchEvent(drop3);
  await waitFor(() => w3.MS.Dashboard.getDataset().meta.rows === expectedRows);
  check('IndexedDB 없어도 업로드 적용', w3.MS.Dashboard.getDataset().meta.rows === expectedRows);
  check('IndexedDB 없으면 저장 표시 없음', !/저장됨/.test(d3.querySelector('#dataBadge').textContent),
    d3.querySelector('#dataBadge').textContent.trim());
  check('IndexedDB 없으면 오류 없음', p3.errors.length === 0, p3.errors.slice(0, 3).join(' | '));
})();
