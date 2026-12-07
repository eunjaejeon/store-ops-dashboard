/* 차주 레이아웃 VM 계획 — 조닝맵 기준 배치 회귀 테스트
   · 상품은 카테고리가 아니라 조닝맵(12월) 상품 목록으로 존이 정해진다
   · 알레산드로·헬리엇 에밀 같은 브랜드 전용 존에는 그 브랜드 상품만 들어간다
   · 조닝맵에서 존이 바뀌어도(11월→12월) 예전 존으로 끌려가지 않는다 */
const fs = require('fs');
const path = require('path');
global.window = global;
const root = path.join(__dirname, '..');
const REAL = ['data/sales-seed.js', 'data/store-data.js', 'data/vm-data.js'];
const hasReal = REAL.every((f) => fs.existsSync(path.join(root, f)));
require(path.join(root, 'data/zoning-seed.js'));
require(path.join(root, 'js/engine.js'));
require(path.join(root, 'js/zoning.js'));
require(path.join(root, 'js/vm.js'));
if (hasReal) REAL.forEach((f) => require(path.join(root, f)));
else require(path.join(root, 'data/demo/sales-demo.js'));

const MS = global.MS;
const V = MS.VM;
const zoning = global.SEONGSUIRO_ZONING;
const vmData = global.SEONGSUIRO_VM;

let failed = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) failed++;
}

if (!hasReal) {
  console.log('SKIP 실데이터(data/sales-seed.js·vm-data.js)가 없어 계획 배치 테스트를 건너뜁니다.');
  process.exit(0);
}

const ds = MS.fromSeed(global.SEONGSUIRO_SEED);
const a = MS.analyze(ds);
const state = V.defaultState(vmData);
const res = V.generate(state, a, vmData.items);
const zmap = {};
state.zones.forEach((z) => { zmap[z.id] = z; });
const planCodes = Object.keys(res.plan);

check('계획 생성', planCodes.length > 150, planCodes.length + '개');

/* 존별 상품 목록 (조닝맵) */
const productsOf = {}, productsNorm = {};
(zoning.zones || []).forEach((z) => {
  productsOf[z.id] = new Set(z.products || []);
  productsNorm[z.id] = new Set((z.products || []).map((p) => MS.Zoning.norm(p)));
});
const nameKey = (raw) => MS.Zoning.norm(MS.Zoning.split(raw).name);

/* 1) 조닝맵 매칭 정보가 계획 행마다 붙는다 */
const withZoning = planCodes.filter((c) => res.metrics[c] && res.metrics[c].zoning).length;
check('계획 행에 조닝맵 매칭 정보', withZoning / planCodes.length > 0.6,
  withZoning + '/' + planCodes.length);

/* 2) 전용 존(알레산드로·헬리엇 에밀)에는 그 브랜드 상품만 */
const exclusiveZones = (zoning.zones || []).filter((z) => z.exclusive);
check('전용 존 = ALESSANDRO · Heliot Emil',
  exclusiveZones.map((z) => z.id).sort().join(',') === 'f1-he,m1-al',
  exclusiveZones.map((z) => z.id + '(' + z.brandTag + ')').join(' / '));

exclusiveZones.forEach((z) => {
  const rows = planCodes.filter((c) => res.plan[c].zone === z.id);
  const wrong = rows.filter((c) => !productsNorm[z.id].has(nameKey(res.metrics[c].name || '')));
  check('전용 존 ' + z.label + ' — 다른 상품 없음', wrong.length === 0,
    rows.length + '개 중 ' + wrong.length + '개 이탈' +
    (wrong.length ? ': ' + wrong.slice(0, 3).map((c) => res.metrics[c].name).join(' / ') : ''));
});

/* 3) 알렉산드로가 아닌 상품이 ALESSANDRO 로 가지 않는다 (사용자 제보) */
const alRows = planCodes.filter((c) => res.plan[c].zone === 'm1-al');
check('ALESSANDRO 존에 알레산드로 외 상품 없음',
  alRows.every((c) => /아비스/.test(res.metrics[c].name || '')),
  alRows.length + '개');

/* 4) 조닝맵 M1 BALMACAAN 목록에 있는 빅토리아 울 니트는 그 존으로 (알레산드로 아님) */
const victoria = planCodes.filter((c) => /^\[빅토리아 울\]/.test(res.metrics[c].name || '') && !res.plan[c].vpFixed);
const victoriaInMap = victoria.filter((c) => productsNorm['m1-coat'].has(nameKey(res.metrics[c].name || '')));
const vWrong = victoriaInMap.filter((c) => res.plan[c].zone !== 'm1-coat');
check('빅토리아 울(조닝맵 등재) 상품은 M1 BALMACAAN으로', victoriaInMap.length > 0 && vWrong.length === 0,
  victoriaInMap.length + '개 중 ' + vWrong.length + '개 이탈' +
  (vWrong.length ? ': ' + vWrong.slice(0, 3).map((c) => res.metrics[c].name + '→' + res.plan[c].zone).join(' / ') : ''));
check('빅토리아 울 상품이 ALESSANDRO로 가지 않음',
  victoria.every((c) => res.plan[c].zone !== 'm1-al'), victoria.length + '개');

/* 5) 조닝맵에서 정해진 존에 그대로 배치 (자리 부족으로 밀린 것 제외) */
const matched = planCodes.filter((c) => res.metrics[c].zoning && res.metrics[c].zoning.zone);
const same = matched.filter((c) => res.plan[c].zone === res.metrics[c].zoning.zone).length;
const moved = matched.length - same;
check('조닝맵 일치 상품은 그 존에 배치', matched.length > 100 && moved / matched.length < 0.35,
  same + '/' + matched.length + ' (다른 존 ' + moved + '개, 존 용량 초과분)');

/* 6) 카테고리 폴백 상품은 전용 존으로 가지 않는다 */
const fallbackInExclusive = planCodes.filter((c) =>
  exclusiveZones.some((z) => z.id === res.plan[c].zone) && !res.metrics[c].zoning);
check('미매칭 상품은 전용 존에 배치되지 않음', fallbackInExclusive.length === 0,
  fallbackInExclusive.length + '개');

/* 6-b) 성별 — 남성 F1/F2(CITY WORKERS·WASHABLE KNIT)는 남성 존, 배치도 성별에 맞게 */
const gz = {};
(zoning.zones || []).forEach((z) => { gz[z.id] = z.gender; });
check('남성 F1/F2 존 성별', gz['f1-cw'] === '남성' && gz['f2-wk'] === '남성', gz['f1-cw'] + ' / ' + gz['f2-wk']);
const genderBad = planCodes.filter((c) => {
  const z = zmap[res.plan[c].zone], g = res.metrics[c].gender;
  return z && z.gender !== '공용' && z.gender !== g;
});
check('배치 성별 일치(남성 상품은 남성 존)', genderBad.length === 0,
  genderBad.length + (genderBad.length ? ': ' + genderBad.slice(0, 3).map((c) => res.metrics[c].name + '→' + res.plan[c].zone).join(' / ') : ''));

/* 7) 존 용량 초과 없음 */
const over = Object.keys(res.fill).filter((zid) => {
  const z = zmap[zid];
  return z && res.fill[zid] > (z.kind === 'vp' ? Math.min(z.cap, 6) : z.cap);
});
check('존 용량 초과 없음', over.length === 0, over.join(','));

/* 8) 저장본 형식 — 규칙이 바뀌면 계획을 다시 만든다 */
check('계획 형식 버전', V.PLAN_VERSION >= 2, V.PLAN_VERSION);

/* 9) 조닝맵 출처가 계획 데이터에 반영 */
check('조닝맵 = 12월 자료', /12월/.test((zoning.meta && zoning.meta.source) || ''), zoning.meta.source);

console.log('');
console.log(failed ? 'FAILED ' + failed : 'ALL PASS');
process.exitCode = failed ? 1 : 0;
