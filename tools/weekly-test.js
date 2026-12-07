/* 주간 조닝 분석 로직 테스트 — 주차 묶음·성별/상품군 집계·조닝 매칭·WoW·보고 요약 */
const fs = require('fs');
const path = require('path');

global.window = global;
const root = path.join(__dirname, '..');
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
check('조닝 매칭률 80% 이상 (개선 후)', res.latest.coverage > 0.8, MS.pct(res.latest.coverage));
check('상품 매칭률 62% 이상', res.meta.styleZoneMatched / res.meta.styleCount > 0.62,
  res.meta.styleZoneMatched + '/' + res.meta.styleCount);
check('조닝 행 20개 이상', res.zoneRows.length >= 20, res.zoneRows.length);
check('존 표시 = 이름 + 코드', res.zoneRows.filter(z => z.code).every(z => / \([A-Z]{1,2}\d?\)$/.test(z.name)) &&
  res.zoneRows.some(z => z.name === 'NEO GRUNGE (M3)') && res.zoneRows.some(z => z.name === 'CITY LEISURE (VP)'),
  res.zoneRows.slice(0, 3).map(z => z.name).join(' / '));
const w1 = res.zoneRows.filter(z => z.id === 'w1-cl')[0];
/* 12월 조닝맵 반영 후 W1 CITY LEISURE 상품 목록이 바뀌어 최신 주 매출도 2519만 */
check('W1 CITY LEISURE 최신 주 매출', w1 && Math.abs(man(w1.latest) - 2519) <= 2, w1 ? man(w1.latest) + '만' : '없음');
const vp = res.zoneRows.filter(z => z.id === 'vp')[0];
check('VP 시티레저 매칭', vp && man(vp.latest) > 2000, vp ? man(vp.latest) + '만' : '없음');
check('VP 고정 존 3개', (res.meta.fixedZones || []).length === 3, (res.meta.fixedZones || []).join(' / '));
check('조닝 재고 합계', res.zoneRows.some(z => z.stock > 0 && z.stockItems > 0),
  res.zoneRows.filter(z => z.stock).slice(0, 2).map(z => z.name + ' ' + z.stock + '개').join(' / '));
check('매칭 품질 집계', res.meta.matchQuality && res.meta.matchQuality.exact > 1000,
  JSON.stringify(res.meta.matchQuality));
check('모호·미등록 구분', res.meta.ambiguous > 0 && res.meta.notInMap > 0,
  '모호 ' + res.meta.ambiguous + ' · 미등록 ' + res.meta.notInMap);

check('조닝 성장 기여 3개 이상', res.movers.zoneGrowth.filter(z => z.delta > 0).length >= 3);
check('급증 상품 존재', res.movers.up.length >= 3, res.movers.up.length);
check('급증·급락 상품명에 색상 없음', res.movers.up.concat(res.movers.down)
  .every(x => !/\[[^\[\]]{1,24}\]\s*$/.test(x.name)),
  res.movers.up.slice(0, 2).map(x => x.name).join(' / '));
const down1 = res.movers.down[0];
check('급락 대표 상품(색상 합산 수량)', down1 && down1.code === 'MWFUTBZ03' &&
  down1.qtyPrev === 54 && down1.qtyNow === 21,
  down1 ? down1.name + ' ' + down1.qtyPrev + '→' + down1.qtyNow : '없음');
check('급락 확인 체크 문구', down1 && !!down1.cause, down1 ? down1.cause : '');
check('3주 연속 둔화 산출', res.movers.fade.length >= 1, res.movers.fade.length);

/* 색상 제거 묶음 — 같은 품번의 여러 색상은 상품 1개 */
const mdz = res.products.filter(x => x.code === 'MMDDJAZ01')[0];
check('같은 품번 10색 → 상품 1개', mdz && mdz.styles === 10 && mdz.colorCount === 10 &&
  mdz.name === '[시티 레저] 후디드 라이트 다운 재킷', mdz && mdz.name + ' · ' + mdz.styles + '스타일');
const d23 = res.drilldowns['2026-11-23'];
const mdzItem = d23.down.filter(x => x.pi === mdz.pi)[0];
check('드릴 하락 목록도 색상 합산', mdzItem && mdzItem.qtyPrev === 99 && mdzItem.qtyNow === 80,
  mdzItem ? mdzItem.qtyPrev + '→' + mdzItem.qtyNow : '없음');
check('상품별 증감 합 = 주 전체 증감액', Object.keys(res.drilldowns).every(k => {
  const dd = res.drilldowns[k];
  return !dd.hasPrev || Math.abs(dd.posSum + dd.negSum - dd.total.delta) < 1;
}));

/* 바코드(색상·사이즈·스타일코드) 단위 상세 */
const bc = d23.barcodes(mdzItem, 'down');
check('바코드 상세 존재', bc.rows.length > 0 && bc.colors.length === 10,
  bc.rows.length + '개 바코드 · ' + bc.colors.length + '색');
check('바코드 행에 색상·사이즈·스타일코드', bc.rows.every(r => r.color && r.size && r.code === 'MMDDJAZ01'),
  bc.rows.slice(0, 3).map(r => r.color + ' ' + r.size).join(' / '));
check('바코드 수량 합 = 상품 수량', bc.total.qtyPrev === mdzItem.qtyPrev && bc.total.qtyNow === mdzItem.qtyNow,
  bc.total.qtyPrev + '→' + bc.total.qtyNow);
check('바코드 매출 합 = 상품 매출', Math.abs(bc.total.revPrev - mdzItem.revPrev) < 1 &&
  Math.abs(bc.total.revNow - mdzItem.revNow) < 1);
check('하락 상세는 수량 감소 큰 순', bc.rows.every((r, i) => i === 0 || bc.rows[i - 1].deltaQty <= r.deltaQty),
  bc.rows.slice(0, 3).map(r => r.color + ' ' + r.size + ' ' + r.deltaQty).join(' / '));
check('색상 소계 합 = 전체', bc.colors.reduce((s, c) => s + c.qtyNow, 0) === bc.total.qtyNow &&
  bc.colors.reduce((s, c) => s + c.barcodes, 0) === bc.rows.length);
const bcUp = res.barcodes(res.movers.up[0], 'up');
check('상승 상세는 수량 증가 큰 순', bcUp.rows.length > 0 &&
  bcUp.rows.every((r, i) => i === 0 || bcUp.rows[i - 1].deltaQty >= r.deltaQty),
  bcUp.rows.slice(0, 2).map(r => r.color + ' ' + r.size + ' ' + r.deltaQty).join(' / '));

const pr = MS.Weekly.priorities(res);
check('우선순위 1·2·3순위', pr.length === 3 && pr[0].rank === 1 && pr[2].rank === 3, pr.map(t => t.label).join(' '));
check('1순위 실행안', pr[0].zones.length >= 3 && /성장|신규|유지|둔화/.test(pr[0].zones[0].action), pr[0].zones[0].action);
check('진열 형태 추천', pr[0].zones[0].items.length > 0 && !!pr[0].zones[0].items[0].form,
  pr[0].zones[0].items[0] ? pr[0].zones[0].items[0].form + ' · ' + pr[0].zones[0].items[0].method : '');
var pi = pr[0].zones[0].items[0];
check('진열 추천에 재고 수량', !!pi.stockText && /재고/.test(pi.stockText), pi.stockText);
check('진열 추천에 도면 전개 위치', !!pi.place && /행잉|폴딩|테이블|선반|계산대/.test(pi.place), pi.place);
check('재고 상태 5단계', ['risk', 'low', 'ok', 'over', 'none', 'out', 'plain'].indexOf(MS.Weekly.stockState({ stock: 3, cover: 1.2 }).key) >= 0,
  MS.Weekly.stockState({ stock: 3, cover: 1.2 }).label);

const text = MS.Weekly.reportText(res, pr);
check('보고 요약 길이', text.length > 300, text.length + '자');
check('보고 요약 항목', ['주간 매출 요약', '조닝 매출 성장 TOP3', '급증 품번', '급락', '차주 우선순위', '매칭'].every(k => text.indexOf(k) >= 0));
check('보고 요약에 최신 주차', text.indexOf('11/23주') >= 0);
check('보고 요약에 매칭 품질·VP 고정', /복수 조닝 중복/.test(text) && /VP 고정 레이아웃/.test(text));
check('보고 요약에 재고 수량', /재고 \d+개/.test(text));

console.log('');
console.log(failed ? 'FAILED ' + failed : 'ALL PASS');
process.exitCode = failed ? 1 : 0;
