/* 주간 조닝 분석 로직 테스트 — 주차 묶음·성별/상품군 집계·조닝 매칭·WoW·보고 요약 */
const fs = require('fs');
const path = require('path');

global.window = global;
const root = path.join(__dirname, '..');
function load(p) { delete require.cache[require.resolve(p)]; require(p); }
load(path.join(root, 'data/sales-seed.js'));
load(path.join(root, 'data/vm-data.js'));
load(path.join(root, 'data/zoning-seed.js'));
load(path.join(root, 'js/engine.js'));
load(path.join(root, 'js/weekly.js'));

const MS = global.MS;
let failed = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) failed++;
}
function man(v) { return Math.round(v / 10000); }

const ds = MS.fromSeed(global.SEONGSUIRO_SEED);
const a = MS.analyze(ds);
const res = MS.Weekly.build(ds, a, { zoning: global.SEONGSUIRO_ZONING, vm: global.SEONGSUIRO_VM });

const complete = res.weeks.filter(w => w.complete);
check('완전 주차 4개', complete.length === 4, complete.map(w => w.label).join(' '));
check('주차 라벨', complete.map(w => w.label).join(',') === '11/2주,11/9주,11/16주,11/23주', complete.map(w => w.label).join(','));
check('전체 주간 매출(만원)', complete.map(w => man(w.total)).join(',') === '24618,20861,27121,33069', complete.map(w => man(w.total)).join(','));
check('우먼즈 주간 매출(만원)', complete.map(w => man(w.groups['우먼즈'].rev)).join(',') === '11022,9181,11002,12722', complete.map(w => man(w.groups['우먼즈'].rev)).join(','));
check('맨즈+우먼즈+기타=전체', complete.every(w => {
  const s = w.groups['맨즈'].rev + w.groups['우먼즈'].rev + w.groups['기타'].rev;
  return Math.abs(s - w.total) < 1;
}));
check('최신 주 전주비 +21.9%', Math.abs(res.latest.wow - 0.219) < 0.002, (res.latest.wow * 100).toFixed(2) + '%');
check('맨즈 구성비 상승', res.latest.groups['맨즈'].share > complete[0].groups['맨즈'].share,
  MS.pct(complete[0].groups['맨즈'].share) + ' → ' + MS.pct(res.latest.groups['맨즈'].share));
check('상품군 4종', MS.Weekly.CAT_GROUPS.every(c => res.latest.cats['맨즈'][c] && res.latest.cats['우먼즈'][c]));
check('상품군 합 = 성별 매출', (() => {
  const sum = MS.Weekly.CAT_GROUPS.reduce((s, c) => s + res.latest.cats['맨즈'][c].rev, 0);
  return Math.abs(sum - res.latest.groups['맨즈'].rev) < 1;
})());

check('조닝 시드 로드', !!(global.SEONGSUIRO_ZONING && global.SEONGSUIRO_ZONING.zones.length >= 20),
  global.SEONGSUIRO_ZONING ? global.SEONGSUIRO_ZONING.zones.length + '개 존' : '없음');
check('조닝 매칭률 70% 이상', res.latest.coverage > 0.7, MS.pct(res.latest.coverage));
check('조닝 행 20개 이상', res.zoneRows.length >= 20, res.zoneRows.length);
const w1 = res.zoneRows.filter(z => z.name === 'W1 : CITY LEISURE')[0];
check('W1 최신 주 매출', w1 && Math.abs(man(w1.latest) - 2452) <= 2, w1 ? man(w1.latest) + '만' : '없음');
const vp = res.zoneRows.filter(z => z.id === 'vp')[0];
check('VP 시티레저 매칭', vp && man(vp.latest) > 2000, vp ? man(vp.latest) + '만' : '없음');

check('조닝 성장 기여 3개 이상', res.movers.zoneGrowth.filter(z => z.delta > 0).length >= 3);
check('급증 상품 존재', res.movers.up.length >= 3, res.movers.up.length);
const down1 = res.movers.down.filter(x => x.code === 'MMDDJAZ01')[0];
check('급락 대표 품번 MMDDJAZ01', down1 && down1.qtyPrev === 56 && down1.qtyNow === 16,
  down1 ? down1.qtyPrev + '→' + down1.qtyNow : '없음');
check('급락 확인 체크 문구', down1 && !!down1.cause, down1 ? down1.cause : '');
check('3주 연속 둔화 산출', res.movers.fade.length >= 1, res.movers.fade.length);

const pr = MS.Weekly.priorities(res);
check('우선순위 1·2·3순위', pr.length === 3 && pr[0].rank === 1 && pr[2].rank === 3, pr.map(t => t.label).join(' '));
check('1순위 실행안', pr[0].zones.length >= 3 && /성장|신규|유지|둔화/.test(pr[0].zones[0].action), pr[0].zones[0].action);
check('진열 형태 추천', pr[0].zones[0].items.length > 0 && !!pr[0].zones[0].items[0].form,
  pr[0].zones[0].items[0] ? pr[0].zones[0].items[0].form + ' · ' + pr[0].zones[0].items[0].method : '');

const text = MS.Weekly.reportText(res, pr);
check('보고 요약 길이', text.length > 300, text.length + '자');
check('보고 요약 항목', ['주간 매출 요약', '조닝 매출 성장 TOP3', '급증 품번', '급락', '차주 우선순위', '매칭'].every(k => text.indexOf(k) >= 0));
check('보고 요약에 최신 주차', text.indexOf('11/23주') >= 0);

console.log('');
console.log(failed ? 'FAILED ' + failed : 'ALL PASS');
process.exitCode = failed ? 1 : 0;
