/* =====================================================================
   잠금 화면 — 클라이언트 측 암호화(AES-256-GCM + PBKDF2) 해제
   · data/encrypted-bundle.json 만 공개 저장소에 올라간다 (암호문)
   · 비밀번호는 이 브라우저 안에서만 쓰이고 어디로도 전송되지 않는다.
   · 해제 후 파생 키는 sessionStorage(이번 탭)에, "기억하기"를 켜면
     localStorage(이 브라우저)에 남는다. 잠그면 둘 다 지운다.
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var L = MS.Lock = {};

  var BUNDLE_URL = 'data/encrypted-bundle.json';
  var SESSION_KEY = 'seongsuiro.lock.key';
  var PERSIST_KEY = 'seongsuiro.lock.key.persist';
  var ITERATIONS = 310000;          // PBKDF2-HMAC-SHA256 반복 횟수
  var REAL_KEYS = ['seongsuiro.schedule.v2', 'seongsuiro.vm.v1', 'seongsuiro.vm.uploads.v1'];

  var bootFn = null;
  var bundlePromise = null;
  var busy = false;

  L.iterations = ITERATIONS;
  L.unlocked = false;

  /* ---------------- base64 ---------------- */
  function b64ToBytes(b64) {
    var bin = global.atob(String(b64 || ''));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64(bytes) {
    var u8 = new Uint8Array(bytes), s = '';
    for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return global.btoa(s);
  }
  function joinBytes(a, b) {
    var out = new Uint8Array(a.length + b.length);
    out.set(a, 0);
    out.set(b, a.length);
    return out;
  }
  L.b64ToBytes = b64ToBytes;
  L.bytesToB64 = bytesToB64;

  /* ---------------- 번들 읽기 ---------------- */
  L.loadBundle = function () {
    if (global.__LOCK_BUNDLE) return Promise.resolve(global.__LOCK_BUNDLE);   // 테스트 주입
    if (bundlePromise) return bundlePromise;
    if (!global.fetch) return Promise.reject(new Error('fetch 없음'));
    bundlePromise = global.fetch(BUNDLE_URL, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('번들을 찾을 수 없습니다 (' + res.status + ')');
      return res.json();
    }).catch(function (err) {
      bundlePromise = null;   // 다음 시도에 다시 받는다
      throw err;
    });
    return bundlePromise;
  };

  /* ---------------- 키 유도 · 복호화 ---------------- */
  function subtle() {
    if (!global.crypto || !global.crypto.subtle) throw new Error('이 브라우저에서는 암호화를 지원하지 않습니다.');
    return global.crypto.subtle;
  }

  L.deriveKey = function (password, saltB64) {
    var enc = new TextEncoder().encode(String(password));
    return subtle().importKey('raw', enc, 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return subtle().deriveKey(
        { name: 'PBKDF2', salt: b64ToBytes(saltB64), iterations: ITERATIONS, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']
      );
    });
  };

  L.decryptWithKey = function (key, bundle) {
    var data = joinBytes(b64ToBytes(bundle.ciphertext), b64ToBytes(bundle.tag));
    return subtle().decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(bundle.iv), tagLength: 128 }, key, data
    ).then(function (buf) {
      return new TextDecoder().decode(buf);
    });
  };

  /* 비밀번호 → 복호화된 JSON 문자열. 실패는 { code: 'WRONG_PASSWORD' } */
  L.decryptBundle = function (bundle, password) {
    return L.deriveKey(password, bundle.salt).then(function (key) {
      return L.decryptWithKey(key, bundle).then(function (text) {
        return { key: key, text: text };
      });
    }).catch(function (err) {
      var e = new Error('비밀번호가 맞지 않습니다.');
      e.code = err && err.code === 'BUNDLE_INVALID' ? 'BUNDLE_INVALID' : 'WRONG_PASSWORD';
      throw e;
    });
  };

  /* ---------------- 복호화 결과 반영 ---------------- */
  L.applyPayload = function (payload) {
    if (typeof payload === 'string') payload = JSON.parse(payload);
    if (!payload || !payload.store || !payload.sales || !payload.vm) throw new Error('데이터 형식이 올바르지 않습니다.');
    global.STORE_DATA = payload.store;
    global.SEONGSUIRO_SEED = payload.sales;
    global.SEONGSUIRO_VM = payload.vm;
    if (MS.applyStoreData) MS.applyStoreData(payload.store);
    MS.DATA_MODE = 'real';
    L.unlocked = true;
    document.documentElement.dataset.mode = 'real';
    return payload;
  };

  /* ---------------- 저장된 키 ---------------- */
  async function exportKeyB64(key) {
    var raw = await subtle().exportKey('raw', key);
    return bytesToB64(new Uint8Array(raw));
  }
  function importKeyB64(b64) {
    return subtle().importKey('raw', b64ToBytes(b64), { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  }
  function readStoredKey() {
    try { return global.sessionStorage.getItem(SESSION_KEY) || global.localStorage.getItem(PERSIST_KEY) || null; }
    catch (e) { return null; }
  }
  function clearStoredKeys() {
    try { global.sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    try { global.localStorage.removeItem(PERSIST_KEY); } catch (e) {}
  }
  async function storeKey(key, remember) {
    var b64 = await exportKeyB64(key);
    try { global.sessionStorage.setItem(SESSION_KEY, b64); } catch (e) {}
    if (remember) { try { global.localStorage.setItem(PERSIST_KEY, b64); } catch (e) {} }
    else { try { global.localStorage.removeItem(PERSIST_KEY); } catch (e) {} }
  }

  /* 실데이터 흔적을 브라우저 저장소에서 지운다 (잠글 때) */
  function clearRealCaches() {
    REAL_KEYS.forEach(function (k) {
      try { global.localStorage.removeItem(k); } catch (e) {}
      try { global.sessionStorage.removeItem(k); } catch (e) {}
    });
    if (global.indexedDB) {
      try { global.indexedDB.deleteDatabase('seongsuiro-ops'); } catch (e) {}
    }
  }
  L.clearRealCaches = clearRealCaches;

  /* ---------------- 화면 ---------------- */
  function $id(id) { return document.getElementById(id); }

  function setBusy(on, text) {
    busy = !!on;
    var btn = $id('lockSubmit'), input = $id('lockPassword');
    if (btn) {
      btn.disabled = !!on;
      btn.textContent = on ? (text || '복호화 중…') : '잠금 해제';
    }
    if (input) input.disabled = !!on;
    var card = $id('lockCard');
    if (card) card.classList.toggle('busy', !!on);
  }

  function showError(msg) {
    var e = $id('lockError');
    if (!e) return;
    if (!msg) { e.hidden = true; e.textContent = ''; return; }
    e.textContent = msg;
    e.hidden = false;
  }

  function showScreen() {
    var s = $id('lockScreen');
    if (!s) return bootFail();
    s.hidden = false;
    document.body.classList.add('locked');
    setBusy(false);
    var input = $id('lockPassword');
    if (input) {
      input.value = '';
      setTimeout(function () { try { input.focus(); } catch (e) {} }, 60);
    }
  }

  function hideScreen() {
    var s = $id('lockScreen');
    if (s) s.hidden = true;
    document.body.classList.remove('locked');
  }

  function bootFail() {
    // 잠금 화면이 없는 예외 상황 — 데모로라도 화면이 뜨게 한다
    bootDemo();
  }

  function bootNow() {
    hideScreen();
    var lockBtn = $id('btnLock');
    if (lockBtn) lockBtn.hidden = MS.DATA_MODE !== 'real';
    if (!bootFn) return;
    var fn = bootFn;
    bootFn = null;
    try { fn(); } catch (e) { console.error(e); }
  }

  function bootDemo() {
    MS.DATA_MODE = 'demo';
    L.unlocked = false;
    document.documentElement.dataset.mode = 'demo';
    bootNow();
  }
  L.bootDemo = bootDemo;

  /* ---------------- 해제 흐름 ---------------- */
  async function unlockWithPayload(payload, key, remember) {
    L.applyPayload(payload);
    if (key) await storeKey(key, remember);
    bootNow();
  }

  async function tryAutoUnlock() {
    var stored = readStoredKey();
    if (!stored) return false;
    try {
      setBusy(true, '잠금 해제 중…');
      var bundle = await L.loadBundle();
      var key = await importKeyB64(stored);
      var text = await L.decryptWithKey(key, bundle);
      await unlockWithPayload(JSON.parse(text), key, !!global.localStorage.getItem(PERSIST_KEY));
      return true;
    } catch (e) {
      clearStoredKeys();
      setBusy(false);
      return false;
    }
  }

  async function submitPassword(ev) {
    if (ev) ev.preventDefault();
    if (busy) return;
    var input = $id('lockPassword');
    var pw = input ? input.value : '';
    if (!pw) { showError('비밀번호를 입력해 주세요.'); if (input) input.focus(); return; }
    var remember = !!($id('lockRemember') && $id('lockRemember').checked);
    showError('');
    setBusy(true, '복호화 중…');
    try {
      var bundle = await L.loadBundle();
      var res = await L.decryptBundle(bundle, pw);
      var payload = JSON.parse(res.text);
      if (input) input.value = '';
      await unlockWithPayload(payload, res.key, remember);
    } catch (e) {
      setBusy(false);
      if (e && e.code === 'WRONG_PASSWORD') {
        showError('비밀번호가 맞지 않습니다.');
        if (input) { input.value = ''; input.focus(); }
      } else {
        console.error('[lock]', e);
        showError(e && /번들|fetch|찾을 수/.test(String(e.message || ''))
          ? '데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
          : '잠금을 해제하지 못했습니다. ' + (e && e.message ? e.message : ''));
      }
    }
  }

  /* ---------------- 다시 잠그기 ---------------- */
  L.lock = function () {
    clearStoredKeys();
    clearRealCaches();
    try { global.location.reload(); } catch (e) { showScreen(); }
  };

  /* ---------------- 시작 ---------------- */
  L.start = function (boot) {
    bootFn = boot;

    // 1) 로컬에 실데이터 파일이 이미 있으면(개발·내부 사용) 그대로 연다
    if (MS.DATA_MODE === 'real') {
      var btn0 = $id('btnLock');
      if (btn0) btn0.hidden = false;
      document.documentElement.dataset.mode = 'real';
      L.unlocked = true;
      bootNow();
      return;
    }

    // 2) 암호화를 쓸 수 없는 환경(테스트·구형 브라우저)은 데모로 연다
    var canCrypto = !!(global.crypto && global.crypto.subtle && global.fetch);
    if (!canCrypto) {
      bootDemo();
      return;
    }

    // 3) 잠금 화면
    showScreen();
    document.documentElement.dataset.mode = 'locked';

    var form = $id('lockForm');
    if (form) form.addEventListener('submit', submitPassword);
    var demoBtn = $id('lockDemo');
    if (demoBtn) demoBtn.addEventListener('click', function (ev) {
      if (ev) ev.preventDefault();
      bootDemo();
    });
    var input = $id('lockPassword');
    if (input) input.addEventListener('input', function () { showError(''); });

    tryAutoUnlock();
  };
})(typeof window !== 'undefined' ? window : globalThis);
