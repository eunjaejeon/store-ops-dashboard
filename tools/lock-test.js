/* 잠금(암호화) 테스트
   A) 저장소에 올라가는 encrypted-bundle.json 이 암호문만 담고 있는지
   B) Node 로 만든 암호문을 브라우저(WebCrypto) 구현이 그대로 푸는지 (교차 검증)
   C) 잠금 화면 → 틀린 비밀번호 → 맞는 비밀번호 → 실데이터 부팅
   D) "데모 데이터로 둘러보기" → 데모 12명
   E) 예전 데모 저장본이 실데이터 직원 명단을 덮어쓰지 않는지
   E2) 이미 저장된 실데이터 스케줄은 그대로 유지되는지
   F) 기억하기(localStorage) → 다음 방문 자동 해제
   주의: 테스트용 비밀번호·가짜 데이터만 쓴다. 실제 비밀번호는 여기에 없다. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { JSDOM, VirtualConsole } = require('jsdom');
const { withRealData } = require('./lib/test-html');

const root = path.join(__dirname, '..');
const TEST_PW = 'lock-test-pass-9137';
let failed = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) failed++;
}

/* ---------------- Node 쪽 암호화 (build_encrypted_bundle.mjs 와 같은 형식) ---------------- */
function encryptPayload(payload, password, iterations = 310000) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return {
    v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-HMAC-SHA256', iterations,
    salt: salt.toString('base64'), iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'), ciphertext: ct.toString('base64')
  };
}

/* ---------------- 테스트용 데이터 (데모 모양 + 실데이터 표식) ---------------- */
function syntheticPayload() {
  global.window = global;
  delete require.cache[require.resolve(path.join(root, 'data/demo/store-demo.js'))];
  require(path.join(root, 'data/demo/store-demo.js'));
  require(path.join(root, 'data/demo/sales-demo.js'));
  require(path.join(root, 'data/demo/vm-demo.js'));
  const store = Object.assign({}, global.STORE_DATA, {
    isDemo: false,
    weekStart: '2026-12-01',
    staffRows: [
      ['테스트하나', 'SM', 'ST2099001', '2025-03-02', [3, 6], null, '테스트 매장', false],
      ['테스트둘', 'FM', 'ST2099002', '2025-03-02', [0, 4], null, '', false],
      ['테스트셋', 'FT', 'ST2099003', '2025-04-01', [], null, '메모 유지 확인', true]
    ]
  });
  return { v: 1, store, sales: global.SEONGSUIRO_SEED, vm: global.SEONGSUIRO_VM };
}

/* ---------------- 페이지 띄우기 ---------------- */
function buildHtml(opts = {}) {
  let html = opts.real
    ? withRealData(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))
    : fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  html = html.replace(
    '<script src="vendor/chart.umd.min.js"></script>',
    '<script>window.Chart = function () { return { destroy: function () {} }; };</script>'
  ).replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');
  return html;
}

/* jsdom 은 file:// 페이지에서 localStorage 를 막으므로 메모리 저장소로 대신한다 */
function makeStorage(seed) {
  const map = new Map(Object.entries(seed || {}));
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(String(k)); },
    clear: () => map.clear(),
    key: (i) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; }
  };
}

function openPage(html, bundle, opts = {}) {
  const errors = [];
  const fetches = [];
  const local = makeStorage(opts.localStorage);
  const session = makeStorage(opts.sessionStorage);
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(String(e.message))) errors.push('jsdomError: ' + e.message); });
  vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));

  const dom = new JSDOM(html, {
    url: 'file://' + path.join(root, 'index.html'),
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.alert = () => {};
      w.confirm = () => true;
      w.TextEncoder = TextEncoder;
      w.TextDecoder = TextDecoder;
      try { Object.defineProperty(w, 'crypto', { value: crypto.webcrypto, configurable: true }); }
      catch (e) { w.crypto = crypto.webcrypto; }
      w.fetch = (url) => {
        fetches.push(String(url));
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(bundle) });
      };
      Object.defineProperty(w, 'localStorage', { value: local, configurable: true });
      Object.defineProperty(w, 'sessionStorage', { value: session, configurable: true });
    }
  });
  return { dom, window: dom.window, document: dom.window.document, errors, fetches, local, session };
}

function waitFor(fn, ms = 6000) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const t = setInterval(() => {
      let ok = false;
      try { ok = fn(); } catch (e) { ok = false; }
      if (ok) { clearInterval(t); resolve(); }
      else if (Date.now() - t0 > ms) { clearInterval(t); reject(new Error('waitFor timeout')); }
    }, 40);
  });
}

function submitPassword(p, value) {
  const d = p.document, w = p.window;
  d.getElementById('lockPassword').value = value;
  d.getElementById('lockForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
}

/* ---------------- A. 저장소 번들 위생 점검 ---------------- */
function partA() {
  const file = path.join(root, 'data/encrypted-bundle.json');
  check('A1 암호화 번들 존재', fs.existsSync(file));
  if (!fs.existsSync(file)) return;
  const raw = fs.readFileSync(file, 'utf8');
  let b = null;
  try { b = JSON.parse(raw); } catch (e) {}
  check('A2 번들이 JSON', !!b);
  if (!b) return;
  check('A3 AES-256-GCM', b.alg === 'AES-256-GCM' && b.kdf === 'PBKDF2-HMAC-SHA256');
  check('A4 PBKDF2 310,000회', Number(b.iterations) === 310000, b.iterations);
  const salt = Buffer.from(b.salt || '', 'base64');
  const iv = Buffer.from(b.iv || '', 'base64');
  const tag = Buffer.from(b.tag || '', 'base64');
  check('A5 salt 16B · iv 12B · tag 16B', salt.length === 16 && iv.length === 12 && tag.length === 16,
    [salt.length, iv.length, tag.length].join('/'));
  const ct = Buffer.from(b.ciphertext || '', 'base64');
  check('A6 암호문 크기(>500KB)', ct.length > 500 * 1024, (ct.length / 1024 | 0) + 'KB');
  /* 평문 흔적 — 로컬 실데이터가 있으면 직원 이름까지, 없으면 JSON 표식만 대조한다 */
  let names = [];
  try {
    const src = fs.readFileSync(path.join(root, 'data/store-data.js'), 'utf8');
    names = [...src.matchAll(/\[\s*'([^']{2,10})'\s*,\s*'(?:SM|FM|MMC|LD|FV|VM|FT|PT30|PT20|SPT)'/g)]
      .map((m) => m[1]);
  } catch (e) { /* 공개 클론에는 실데이터가 없다 */ }
  const plainBits = ['무신사', '"staffRows"', '"sales"', '"store"'].concat(names.slice(0, 30));
  const leaked = plainBits.filter((s) => raw.includes(s) || ct.includes(Buffer.from(s, 'utf8')));
  check('A7 평문(직원명·JSON 표식) 없음', leaked.length === 0, leaked.join(', '));
  check('A8 알 수 없는 비밀번호로는 열리지 않음', (() => {
    try {
      const key = crypto.pbkdf2Sync('wrong-password', salt, b.iterations, 32, 'sha256');
      const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
      d.setAuthTag(tag);
      Buffer.concat([d.update(ct), d.final()]);
      return false;
    } catch (e) { return true; }
  })());
}

/* ---------------- B~F. 브라우저 흐름 ---------------- */
async function partB() {
  const payload = syntheticPayload();
  const bundle = encryptPayload(payload, TEST_PW);

  /* B) 교차 검증 — 잠금 화면만 있는 페이지에서 MS.Lock.decryptBundle 사용 */
  {
    const p = openPage(buildHtml(), bundle);
    await waitFor(() => p.window.MS && p.window.MS.Lock);
    const res = await p.window.MS.Lock.decryptBundle(bundle, TEST_PW);
    const json = JSON.parse(res.text);
    check('B1 Node 암호문 → 브라우저 복호화', json.store.staffRows.length === 3 && json.sales.meta.rows > 0);
    let wrong = null;
    try { await p.window.MS.Lock.decryptBundle(bundle, 'nope'); } catch (e) { wrong = e; }
    check('B2 틀린 비밀번호는 거부', wrong && wrong.code === 'WRONG_PASSWORD');
    p.dom.window.close();
  }

  /* C) 잠금 화면 → 오답 → 정답 */
  {
    const p = openPage(buildHtml(), bundle);
    const d = p.document;
    await waitFor(() => d.getElementById('lockScreen') && !d.getElementById('lockScreen').hidden);
    check('C1 잠금 화면 표시', !d.getElementById('lockScreen').hidden, '');
    check('C2 잠금 전 앱 미초기화', d.getElementById('kpiGrid').children.length === 0);
    check('C3 잠금 전 데모 직원 12명 준비', p.window.MS.STAFF.length === 12, p.window.MS.STAFF.length);

    submitPassword(p, '1111');
    await waitFor(() => !d.getElementById('lockError').hidden);
    check('C4 틀린 비밀번호 안내', d.getElementById('lockError').textContent === '비밀번호가 맞지 않습니다.',
      d.getElementById('lockError').textContent);
    check('C5 틀린 뒤에도 잠금 유지', !d.getElementById('lockScreen').hidden && p.window.MS.DATA_MODE === 'demo');

    submitPassword(p, TEST_PW);
    await waitFor(() => p.window.MS.DATA_MODE === 'real' && d.documentElement.dataset.ready === '1', 12000);
    check('C6 맞는 비밀번호로 해제', d.getElementById('lockScreen').hidden, '');
    check('C7 실데이터 직원 3명 반영', p.window.MS.STAFF.length === 3 && p.window.MS.STAFF[0].name === '테스트하나',
      p.window.MS.STAFF.map((s) => s.name).join(','));
    check('C8 잠금 해제 후 앱 렌더', d.querySelectorAll('#kpiGrid .kpi').length === 6);
    check('C9 잠금 버튼 노출', !d.getElementById('btnLock').hidden);
    check('C10 세션에 키 보관', !!p.session.getItem('seongsuiro.lock.key'));
    check('C11 기억하기 꺼짐 → localStorage 키 없음', !p.local.getItem('seongsuiro.lock.key.persist'));
    check('C12 번들 1회만 요청', p.fetches.filter((u) => /encrypted-bundle/.test(u)).length === 1, p.fetches.length);
    check('C13 JS 오류 없음', p.errors.length === 0, p.errors.slice(0, 3).join(' / '));
    p.dom.window.close();
  }

  /* D) 데모로 둘러보기 */
  {
    const p = openPage(buildHtml(), bundle);
    const d = p.document;
    await waitFor(() => d.getElementById('lockScreen') && !d.getElementById('lockScreen').hidden);
    d.getElementById('lockDemo').dispatchEvent(new p.window.MouseEvent('click', { bubbles: true }));
    await waitFor(() => d.documentElement.dataset.ready === '1');
    check('D1 데모로 열기', p.window.MS.DATA_MODE === 'demo' && d.getElementById('lockScreen').hidden);
    check('D2 데모 직원 12명', p.window.MS.STAFF.length === 12, p.window.MS.STAFF.length);
    check('D3 데모에서는 잠금 버튼 숨김', d.getElementById('btnLock').hidden);
    check('D4 데모 KPI 렌더', d.querySelectorAll('#kpiGrid .kpi').length === 6);
    check('D5 JS 오류 없음', p.errors.length === 0, p.errors.slice(0, 3).join(' / '));
    p.dom.window.close();
  }

  /* E) 예전 데모 저장본 → 실데이터 41명(테스트 3명)으로 교체 */
  {
    const demoState = {
      weekStart: '2026-11-30',
      staff: [
        { id: 's0', name: '김하늘', role: 'SM', empNo: 'DEMO001', fixedOff: [3, 6], memo: '데모' },
        { id: 's1', name: '이도윤', role: 'FM', empNo: 'DEMO002', fixedOff: [], memo: '데모' }
      ],
      weeks: { '2026-11-30': { 김하늘: ['open', 'open', 'open', 'open', 'open', 'off', 'off'], 이도윤: ['close', 'close', 'close', 'close', 'close', 'off', 'off'] } },
      needs: [],
      targets: {}
    };
    const p = openPage(buildHtml(), bundle, {
      localStorage: { 'seongsuiro.schedule.v2': JSON.stringify(demoState) }
    });
    const d = p.document;
    await waitFor(() => d.getElementById('lockScreen') && !d.getElementById('lockScreen').hidden);
    submitPassword(p, TEST_PW);
    await waitFor(() => d.documentElement.dataset.ready === '1', 12000);
    const names = p.window.MS.ScheduleUI.state().staff.map((s) => s.name);
    check('E1 데모 저장본이 실데이터를 덮지 않음', names.length === 3 && names.indexOf('김하늘') < 0, names.join(','));
    check('E2 실데이터 저장본으로 다시 저장', /테스트하나/.test(p.local.getItem('seongsuiro.schedule.v2') || ''));
    p.dom.window.close();
  }

  /* E2) 이미 저장된 실데이터 스케줄은 유지 */
  {
    const realState = {
      dataMode: 'real',
      weekStart: '2026-11-30',
      staff: [
        { id: 's0', name: '테스트하나', role: 'SM', empNo: 'ST2099001', fixedOff: [3, 6], memo: 'KEEP-ME' },
        { id: 's1', name: '테스트둘', role: 'FM', empNo: 'ST2099002', fixedOff: [], memo: '' },
        { id: 's2', name: '테스트셋', role: 'FT', empNo: 'ST2099003', fixedOff: [], memo: '' }
      ],
      weeks: { '2026-11-30': { 테스트하나: ['open', 'open', 'open', 'open', 'open', 'off', 'off'] } },
      needs: [], targets: {}
    };
    const p = openPage(buildHtml(), bundle, {
      localStorage: { 'seongsuiro.schedule.v2': JSON.stringify(realState) }
    });
    const d = p.document;
    await waitFor(() => d.getElementById('lockScreen') && !d.getElementById('lockScreen').hidden);
    submitPassword(p, TEST_PW);
    await waitFor(() => d.documentElement.dataset.ready === '1', 12000);
    const st = p.window.MS.ScheduleUI.state();
    const one = st.staff.filter((s) => s.name === '테스트하나')[0];
    check('E3 실데이터 저장본 유지', one && one.memo === 'KEEP-ME', one && one.memo);
    check('E4 저장된 배정 유지', st.weeks['2026-11-30'] && st.weeks['2026-11-30']['테스트하나'][0] === 'open');
    p.dom.window.close();
  }

  /* F) 기억하기 → 다음 방문 자동 해제 */
  {
    const p1 = openPage(buildHtml(), bundle);
    await waitFor(() => p1.document.getElementById('lockScreen') && !p1.document.getElementById('lockScreen').hidden);
    p1.document.getElementById('lockRemember').checked = true;
    submitPassword(p1, TEST_PW);
    await waitFor(() => p1.window.MS.DATA_MODE === 'real' && p1.document.documentElement.dataset.ready === '1', 12000);
    const saved = p1.local.getItem('seongsuiro.lock.key.persist');
    check('F1 기억하기 → localStorage 키', !!saved);
    p1.dom.window.close();

    const p2 = openPage(buildHtml(), bundle, { localStorage: { 'seongsuiro.lock.key.persist': saved } });
    await waitFor(() => p2.document.documentElement.dataset.ready === '1', 12000);
    check('F2 다음 방문 자동 해제', p2.window.MS.DATA_MODE === 'real' && p2.document.getElementById('lockScreen').hidden);
    check('F3 자동 해제도 직원 3명', p2.window.MS.STAFF.length === 3);
    p2.dom.window.close();
  }

  /* G) 잘못된 저장 키는 버리고 잠금 화면 유지 */
  {
    const p = openPage(buildHtml(), bundle, { sessionStorage: { 'seongsuiro.lock.key': 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=' } });
    await waitFor(() => p.document.getElementById('lockScreen') && !p.document.getElementById('lockScreen').hidden);
    await new Promise((r) => setTimeout(r, 400));
    check('G1 잘못된 키는 폐기', !p.session.getItem('seongsuiro.lock.key'));
    check('G2 잠금 화면 유지', !p.document.getElementById('lockScreen').hidden && p.window.MS.DATA_MODE === 'demo');
    check('G3 JS 오류 없음', p.errors.length === 0, p.errors.slice(0, 3).join(' / '));
    p.dom.window.close();
  }
}

(async function () {
  try {
    partA();
    await partB();
  } catch (e) {
    console.error('TEST ERROR', e);
    process.exitCode = 1;
  }
  if (failed) { console.log('\n실패 ' + failed + '건'); process.exitCode = 1; }
  else console.log('\n모든 잠금 테스트 통과');
})();
