#!/usr/bin/env node
/* =====================================================================
   실데이터 암호화 번들 생성 — tools/build_encrypted_bundle.mjs

   data/store-data.js · data/sales-seed.js · data/vm-data.js 를 읽어
   PBKDF2-HMAC-SHA256(310,000회) + AES-256-GCM 으로 암호화한
   data/encrypted-bundle.json 을 만든다. (공개 저장소에는 이 암호문만 올라간다)

   사용:
     LOCK_PASSWORD=... node tools/build_encrypted_bundle.mjs
     node tools/build_encrypted_bundle.mjs --password-file data/.lockpass
     (파일을 안 주면 환경변수 → data/.lockpass 순서로 찾는다. 비밀번호는 커밋 금지.)
   ===================================================================== */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { createContext, runInContext } from 'node:vm';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ITERATIONS = 310000;
const FILES = [
  { file: 'data/store-data.js', name: 'STORE_DATA', key: 'store' },
  { file: 'data/sales-seed.js', name: 'SEONGSUIRO_SEED', key: 'sales' },
  { file: 'data/vm-data.js', name: 'SEONGSUIRO_VM', key: 'vm' }
];

/* 실데이터 JS 파일은 `window.X = {...}` 한 줄이므로 sandbox 에서 실행해 꺼낸다 */
export function loadDataFile(relPath, globalName) {
  const src = readFileSync(join(ROOT, relPath), 'utf8');
  const sandbox = { window: {} };
  sandbox.globalThis = sandbox.window;
  const ctx = createContext(sandbox);
  runInContext(src, ctx, { filename: relPath });
  const value = sandbox.window[globalName];
  if (!value || typeof value !== 'object') {
    throw new Error(`${relPath} 에서 window.${globalName} 을(를) 읽지 못했습니다.`);
  }
  return value;
}

export function readPassword(argv = process.argv.slice(2)) {
  const i = argv.indexOf('--password-file');
  const fromFileArg = i >= 0 ? argv[i + 1] : null;
  const pw = process.env.LOCK_PASSWORD
    || (fromFileArg && existsSync(resolve(fromFileArg)) ? readFileSync(resolve(fromFileArg), 'utf8') : null)
    || (existsSync(join(ROOT, 'data/.lockpass')) ? readFileSync(join(ROOT, 'data/.lockpass'), 'utf8') : null);
  return pw ? String(pw).replace(/\r?\n$/, '') : '';
}

export function encryptPayload(payload, password, iterations = ITERATIONS) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = pbkdf2Sync(String(password), salt, iterations, 32, 'sha256');
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64')
  };
}

export function decryptBundle(bundle, password) {
  const key = pbkdf2Sync(String(password), Buffer.from(bundle.salt, 'base64'), bundle.iterations, 32, 'sha256');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(bundle.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(bundle.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(bundle.ciphertext, 'base64')),
    decipher.final()
  ]).toString('utf8');
}

function main() {
  const password = readPassword();
  if (!password) {
    console.error('❌ 비밀번호가 없습니다. LOCK_PASSWORD 환경변수나 data/.lockpass 파일로 전달하세요.');
    process.exit(2);
  }

  const payload = { v: 1, builtAt: new Date().toISOString().slice(0, 19).replace('T', ' ') };
  FILES.forEach(({ file, name, key }) => {
    if (!existsSync(join(ROOT, file))) throw new Error(`${file} 이(가) 없습니다 — 실데이터 폴더에서 실행하세요.`);
    payload[key] = loadDataFile(file, name);
  });

  const bundle = encryptPayload(payload, password);
  const out = join(ROOT, 'data/encrypted-bundle.json');
  const json = JSON.stringify(bundle);
  writeFileSync(out, json + '\n');

  // 1) 실제로 다시 풀리는지
  const round = JSON.parse(decryptBundle(bundle, password));
  const ok = round.store && round.sales && round.vm
    && round.sales.meta && round.sales.meta.rows === payload.sales.meta.rows;
  if (!ok) throw new Error('복호화 검증에 실패했습니다.');

  // 2) 암호문에 평문(직원명·비밀번호)이 섞이지 않았는지
  const leaks = [];
  if (json.includes(password)) leaks.push('비밀번호');
  (payload.store.staffRows || []).slice(0, 8).forEach((r) => {
    if (r[0] && json.includes(r[0])) leaks.push('직원명 ' + r[0]);
  });
  ['무신사', '"staffRows"', '"sales"'].forEach((s) => { if (json.includes(s)) leaks.push(s); });
  if (leaks.length) throw new Error('암호문에 평문 흔적: ' + leaks.join(', '));

  const kb = (Buffer.byteLength(json) / 1024).toFixed(0);
  console.log('✅ data/encrypted-bundle.json 생성');
  console.log(`   직원 ${payload.store.staffRows.length}명 · 판매 ${payload.sales.meta.rows}행 · VM ${payload.vm.items.length}품번`);
  console.log(`   PBKDF2 ${bundle.iterations.toLocaleString()}회 · AES-256-GCM · ${kb} KB`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (e) { console.error('❌', e.message); process.exit(1); }
}
