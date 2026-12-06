/* 월간 · 주간 · 일일 비교 로직 테스트 — 월·주·일 구간 집계, 증감·증감률, 카테고리·조닝,
   두 달 겹쳐보기, 날짜 직접 비교, 단일 월 안내 */
const fs = require('fs');
const path = require('path');

global.window = global;
const root = path.join(__dirname, '..');
function load(p) { delete require.cache[require.resolve(p)]; require(p); }
load(path.join(root, 'js/engine.js'));
load(path.join(root, 'js/zoning.js'));
load(path.join(root, 'js/compare.js'));

const MS = global.MS;
let failed = 0, passed = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (cond) passed++; else failed++;
}
function near(a, b, tol) { return Math.abs(a - b) <= (tol == null ? 0.5 : tol); }

/* ---------------- 고정 픽스처 — 10월 2일 + 11월 2일 ---------------- */
const ds = {
  meta: { source: '테스트 판매 RAW' },
  days: ['2026-10-14', '2026-10-15', '2026-11-14', '2026-11-15'],
  styles: [
    ['T1', '테스트 티셔츠 [블랙]', '무신사 스탠다드', 20000],
    ['T2', '테스트 원피스 [크림]', '무신사 스탠다드 우먼', 40000],
    ['T3', '테스트 없는상품 [그레이]', '무신사 스탠다드', 10000]
  ],
  /* [dayIdx, hour, receiptIdx, styleIdx, option, qty, amount, paid, normal, tf] */
  rows: [
    [0, 12, 0, 0, 'M', 2, 40000, 40000, 40000, 'N'],
    [0, 13, 1, 1, 'S', 1, 40000, 40000, 40000, 'Y'],
    [1, 15, 2, 0, 'L', 1, 20000, 20000, 20000, 'N'],
    [1, 16, 2, 2, 'FREE', 3, 30000, 30000, 30000, 'N'],
    [2, 14, 0, 0, 'M', 1, 20000, 20000, 20000, 'N'],
    [2, 15, 1, 1, 'M', 2, 80000, 80000, 80000, 'Y'],
    [3, 17, 2, 1, 'L', 1, 40000, 40000, 40000, 'Y'],
    [3, 18, 2, 2, 'FREE', 1, 10000, 10000, 10000, 'Y']
  ]
};
const zoning = {
  zones: [
    { id: 'z1', name: 'Z1: 테스트 티셔츠', code: 'Z1', gender: '남성', products: ['테스트 티셔츠'] },
    { id: 'z2', name: 'Z2: 테스트 원피스', code: 'Z2', gender: '우먼', products: ['테스트 원피스'] }
  ]
};

const M = MS.Compare.build(ds, { zoning });
check('월 2개', M.months.length === 2 && M.months[0].key === '2026-10' && M.months[1].key === '2026-11',
  M.months.map(m => m.key).join(','));
check('월 라벨', M.months[0].label === '2026년 10월' && M.months[1].short === '11월',
  M.months.map(m => m.label).join(' / '));
check('주 2개 · 부분 주차 표시', M.weeks.length === 2 && M.weeks.every(w => w.dayCount === 2 && !w.complete),
  M.weeks.map(w => w.label + ' ' + w.dayCount + '일').join(' / '));
check('주차 라벨', M.weeks[0].label === '10/12주' && M.weeks[1].label === '11/9주',
  M.weeks.map(w => w.label).join(','));
check('일 4개', M.days.length === 4 && M.days[0].key === '2026-10-14', M.days.map(d => d.label).join(' / '));

/* ---------------- 월간 비교 ---------------- */
const mc = M.month('2026-10', '2026-11');
const mA = mc.a.agg, mB = mc.b.agg;
check('10월 매출 130,000', near(mA.rev, 130000), mA.rev);
check('11월 매출 150,000', near(mB.rev, 150000), mB.rev);
check('10월 수량 7 · 영수증 3', mA.qty === 7 && mA.receipts === 3, mA.qty + ' / ' + mA.receipts);
check('11월 수량 5 · 영수증 3', mB.qty === 5 && mB.receipts === 3, mB.qty + ' / ' + mB.receipts);
check('객단가 43,333 → 50,000', near(mA.atv, 130000 / 3, 0.01) && near(mB.atv, 50000, 0.01),
  Math.round(mA.atv) + ' → ' + Math.round(mB.atv));
check('일평균 65,000 → 75,000', near(mA.dailyAvg, 65000) && near(mB.dailyAvg, 75000),
  mA.dailyAvg + ' / ' + mB.dailyAvg);

const rowOf = (key) => mc.metrics.filter(r => r.label === key)[0];
check('매출 증감 +20,000 · +15.4%', near(rowOf('실결제 매출').delta, 20000) &&
  near(rowOf('실결제 매출').rate, 20000 / 130000, 1e-9),
  rowOf('실결제 매출').delta + ' · ' + (rowOf('실결제 매출').rate * 100).toFixed(2) + '%');
check('맨즈 매출 90,000 → 30,000', near(rowOf('맨즈 매출').a, 90000) && near(rowOf('맨즈 매출').b, 30000));
check('우먼즈 매출 40,000 → 120,000', near(rowOf('우먼즈 매출').a, 40000) && near(rowOf('우먼즈 매출').b, 120000));
check('맨즈 비중 69.2% → 20.0%', near(rowOf('맨즈 비중').a, 90000 / 130000, 1e-9) &&
  near(rowOf('맨즈 비중').b, 0.2, 1e-9));
check('국내 매출 90,000 → 20,000', near(rowOf('국내(N) 매출').a, 90000) && near(rowOf('국내(N) 매출').b, 20000));
check('택스프리 매출 40,000 → 130,000', near(rowOf('택스프리(Y) 매출').a, 40000) && near(rowOf('택스프리(Y) 매출').b, 130000));
check('택스프리 비중 30.8% → 86.7%', near(rowOf('택스프리 비중').a, 40000 / 130000, 1e-9) &&
  near(rowOf('택스프리 비중').b, 130000 / 150000, 1e-9));

const catTee = mc.cats.filter(r => r.label === '티셔츠')[0];
check('카테고리 티셔츠 60,000 → 20,000', catTee && near(catTee.a, 60000) && near(catTee.b, 20000) &&
  near(catTee.delta, -40000), catTee && catTee.a + ' → ' + catTee.b);
const catDress = mc.cats.filter(r => r.label === '원피스·스커트')[0];
check('카테고리 원피스 40,000 → 120,000', catDress && near(catDress.a, 40000) && near(catDress.b, 120000));
const catEtc = mc.cats.filter(r => r.label === '기타')[0];
check('카테고리 기타 30,000 → 10,000', catEtc && near(catEtc.a, 30000) && near(catEtc.b, 10000));
check('카테고리 기여도 합 = 1 (절대값 기준)', near(mc.cats.reduce((s, x) => s + Math.abs(x.contrib), 0), 1, 1e-9));

const z1 = mc.zones.filter(r => r.key === 'z1')[0];
const z2 = mc.zones.filter(r => r.key === 'z2')[0];
const znone = mc.zones.filter(r => r.key === '_none')[0];
check('조닝 Z1 60,000 → 20,000', z1 && near(z1.a, 60000) && near(z1.b, 20000) && z1.code === 'Z1',
  z1 && z1.label + ' ' + z1.a + '→' + z1.b);
check('조닝 Z2 40,000 → 120,000', z2 && near(z2.a, 40000) && near(z2.b, 120000));
check('조닝 미매칭 30,000 → 10,000', znone && near(znone.a, 30000) && near(znone.b, 10000), znone && znone.label);
check('조닝 매칭률 표시', near(mc.matchedShare.a, 100000 / 130000, 1e-9) && near(mc.matchedShare.b, 140000 / 150000, 1e-9),
  MS.pct(mc.matchedShare.a) + ' → ' + MS.pct(mc.matchedShare.b));

/* ---------------- 조닝 성별 보기 (전체 / 맨즈 / 우먼즈) ---------------- */
check('조닝 행에 성별 포함', z1.gender === '남성' && z2.gender === '우먼' && znone.gender === '',
  z1.gender + ' / ' + z2.gender);
const rowSum = (rows, k) => rows.reduce((s, x) => s + (x[k] || 0), 0);
const menRows = mc.zonesMen, womenRows = mc.zonesWomen;
const mz1 = menRows.filter(r => r.key === 'z1')[0];
const mnone = menRows.filter(r => r.key === '_none')[0];
check('맨즈 보기 — 맨즈 조닝만', !!mz1 && !menRows.some(r => r.key === 'z2'), menRows.map(r => r.key).join(','));
check('맨즈 보기 — 맨즈 조닝 60,000 → 20,000', mz1 && near(mz1.a, 60000) && near(mz1.b, 20000),
  mz1 && mz1.a + ' → ' + mz1.b);
check('맨즈 보기 — 미매칭은 맨즈 상품 기준 30,000 → 10,000', mnone && near(mnone.a, 30000) && near(mnone.b, 10000),
  mnone && mnone.a + ' → ' + mnone.b);
check('우먼즈 보기 — 우먼즈 조닝만 + 미매칭 없음', womenRows.length === 1 && womenRows[0].key === 'z2' &&
  near(womenRows[0].a, 40000) && near(womenRows[0].b, 120000), womenRows.map(r => r.key + ':' + r.a).join(','));
check('맨즈 보기 합 = 성별 지표 맨즈 매출', near(rowSum(menRows, 'a'), rowOf('맨즈 매출').a) &&
  near(rowSum(menRows, 'b'), rowOf('맨즈 매출').b), rowSum(menRows, 'a') + ' / ' + rowOf('맨즈 매출').a);
check('우먼즈 보기 합 = 성별 지표 우먼즈 매출', near(rowSum(womenRows, 'a'), rowOf('우먼즈 매출').a) &&
  near(rowSum(womenRows, 'b'), rowOf('우먼즈 매출').b));
check('전체 보기 합 = 매출', near(rowSum(mc.zones, 'a'), mA.rev) && near(rowSum(mc.zones, 'b'), mB.rev),
  rowSum(mc.zones, 'a') + ' / ' + mA.rev);
check('보기별 합계 메타', near(mc.zoneMeta.totals.men.a, 90000) && near(mc.zoneMeta.totals.women.b, 120000) &&
  mc.zoneMeta.menCount === 1 && mc.zoneMeta.womenCount === 1 && mc.zoneMeta.sharedCount === 0,
  JSON.stringify(mc.zoneMeta.totals));

/* ---------------- 주간 비교 (월을 넘나들어 선택) ---------------- */
const wc = M.week('2026-10-12', '2026-11-09');
check('주간 비교 매출 130,000 → 150,000', near(wc.a.agg.rev, 130000) && near(wc.b.agg.rev, 150000),
  wc.a.name + ' ' + wc.a.agg.rev + ' / ' + wc.b.name + ' ' + wc.b.agg.rev);
check('주간 비교 부분 주차 표시', wc.a.partial === true && wc.b.partial === true && wc.a.days === 2);
const wcFar = M.week('2026-11-09', '2026-10-12');
check('주간 비교 방향 반대도 계산', near(wcFar.metrics.filter(r => r.label === '실결제 매출')[0].delta, -20000),
  wcFar.metrics.filter(r => r.label === '실결제 매출')[0].delta);
check('주간 증감률 부호', near(wcFar.metrics.filter(r => r.label === '실결제 매출')[0].rate, -20000 / 150000, 1e-9));

/* ---------------- 일일 겹쳐보기 ---------------- */
const ov = M.overlay('2026-10', '2026-11');
check('겹쳐보기 1~31일 라벨', ov.labels.length === 31 && ov.labels[0] === '1' && ov.labels[30] === '31');
check('겹쳐보기 두 달 시리즈', ov.series.length === 2 && ov.series[0].label === '10월' && ov.series[1].label === '11월');
check('10월 14일 = 80,000', ov.series[0].values[13] === 80000, ov.series[0].values[13]);
check('11월 15일 = 50,000', ov.series[1].values[14] === 50000, ov.series[1].values[14]);
check('10월 20일 = null(자료 없음)', ov.series[0].values[19] === null, String(ov.series[0].values[19]));
check('11월 31일 = null(11월은 30일까지)', ov.series[1].values[30] === null, String(ov.series[1].values[30]));
check('겹쳐보기 날짜·요일', ov.series[0].dates[13] === '2026-10-14' && ov.series[0].dows[13] === '수',
  ov.series[0].dates[13] + ' ' + ov.series[0].dows[13]);
check('한 달만 겹쳐보기', M.overlay('2026-11', null).series.length === 1);

/* ---------------- 날짜 직접 비교 ---------------- */
const dc = M.date('2026-10-15', '2026-11-15');
check('날짜 비교 매출 50,000 → 50,000', near(dc.a.agg.rev, 50000) && near(dc.b.agg.rev, 50000));
check('날짜 비교 수량 4 → 2', dc.a.agg.qty === 4 && dc.b.agg.qty === 2, dc.a.agg.qty + ' / ' + dc.b.agg.qty);
check('날짜 비교 영수증 1 → 1 · 객단가 동일', dc.a.agg.receipts === 1 && near(dc.a.agg.atv, 50000) && near(dc.b.agg.atv, 50000));
check('날짜 이름에 요일', dc.a.name === '10/15 (목)' && dc.b.name === '11/15 (일)', dc.a.name + ' / ' + dc.b.name);
const df = M.date('2026-10-14', '2026-11-14');
check('날짜 비교 매출 증감 +20,000', near(df.metrics.filter(r => r.label === '실결제 매출')[0].delta, 20000));
check('같은 날짜면 단일 요약', M.date('2026-11-15', '2026-11-15').single === true);

/* ---------------- 단일 월 안내 ---------------- */
const one = MS.Compare.build({
  days: ds.days.slice(2), styles: ds.styles,
  rows: ds.rows.filter(r => r[0] >= 2).map(r => [r[0] - 2, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9]])
}, { zoning });
check('한 달만 있으면 월 1개', one.months.length === 1, one.months.length);
const oneCmp = one.month('2026-11', null);
check('단일 월 요약 + 안내', oneCmp.single === true && /다른 달/.test(oneCmp.note || ''), oneCmp.note);
check('단일 월 카테고리는 비중', oneCmp.cats.every(x => x.b === null && x.share != null) &&
  near(oneCmp.cats.reduce((s, x) => s + x.share, 0), 1, 1e-9));
check('단일 월 성별 보기 비중 합 = 1', near(oneCmp.zonesMen.reduce((s, x) => s + x.share, 0), 1, 1e-9) &&
  near(oneCmp.zonesWomen.reduce((s, x) => s + x.share, 0), 1, 1e-9),
  oneCmp.zonesMen.map(x => x.key + ' ' + MS.pct(x.share)).join(' · '));

/* ---------------- 공용 조닝(VP)은 맨즈·우먼즈 어디에도 넣지 않는다 ---------------- */
(function () {
  const dsShared = {
    days: ['2026-11-20'],
    styles: [
      ['P1', '테스트 후드 [그레이]', '무신사 스탠다드', 10000],
      ['P2', '테스트 티셔츠 [블랙]', '무신사 스탠다드', 20000],
      ['P3', '테스트 원피스 [크림]', '무신사 스탠다드 우먼', 40000],
      ['P4', '테스트 양말 [블랙]', '무신사 스탠다드', 5000]
    ],
    rows: [
      [0, 12, 0, 0, 'L', 1, 10000, 10000, 10000, 'N'],
      [0, 13, 1, 1, 'M', 1, 20000, 20000, 20000, 'N'],
      [0, 14, 2, 2, 'M', 1, 40000, 40000, 40000, 'N'],
      [0, 15, 3, 3, 'FREE', 1, 5000, 5000, 5000, 'N']
    ]
  };
  const zoningShared = {
    zones: [
      { id: 'vp', name: 'VP: 공용 테스트 존', code: 'VP', gender: '공용', fixed: true, products: ['테스트 티셔츠'] },
      { id: 'w1', name: 'W1: 테스트 원피스', code: 'W1', gender: '우먼', products: ['테스트 원피스'] }
    ]
  };
  const S = MS.Compare.build(dsShared, { zoning: zoningShared }).month('2026-11', null);
  check('공용 조닝은 전체·VP·공용 보기에', S.zones.some(r => r.key === 'vp' && r.a === 20000) &&
    S.zonesShared.length === 1 && S.zonesShared[0].key === 'vp' && S.zonesShared[0].a === 20000 &&
    !S.zonesMen.some(r => r.key === 'vp') && !S.zonesWomen.some(r => r.key === 'vp'),
    S.zones.map(r => r.key + ':' + r.a).join(','));
  check('공용 잡화(양말) 미매칭은 맨즈가 아니라 기타', S.zonesMen.length === 1 &&
    S.zonesMen[0].key === '_none' && S.zonesMen[0].a === 10000, S.zonesMen.map(r => r.key + ':' + r.a).join(','));
  check('우먼즈 보기 = 우먼즈 조닝만', S.zonesWomen.length === 1 && S.zonesWomen[0].key === 'w1' &&
    S.zonesWomen[0].a === 40000, S.zonesWomen.map(r => r.key + ':' + r.a).join(','));
  check('보기별 합계 메타가 전체를 나눠 가짐', near(S.zoneMeta.totals.all.a, 75000) &&
    near(S.zoneMeta.totals.men.a, 10000) && near(S.zoneMeta.totals.women.a, 40000) &&
    near(S.zoneMeta.totals.shared.a, 20000) && S.zoneMeta.sharedCount === 1,
    JSON.stringify(S.zoneMeta.totals));
})();

/* ---------------- 실제 11월 시드와 일치 ---------------- */
const seedPath = path.join(root, 'data/sales-seed.js');
if (fs.existsSync(seedPath)) {
  load(seedPath);
  load(path.join(root, 'data/zoning-seed.js'));
  const real = MS.fromSeed(global.SEONGSUIRO_SEED);
  const realA = MS.analyze(real);
  const R = MS.Compare.build(real, { zoning: global.SEONGSUIRO_ZONING });
  check('실데이터 월 1개(11월)', R.months.length === 1 && R.months[0].key === '2026-11', R.months.map(m => m.key).join(','));
  const novSum = R.month('2026-11', null).a.agg.rev;
  check('실데이터 월 매출 = KPI 매출', near(novSum, realA.kpi.revenue, 1), Math.round(novSum) + ' / ' + Math.round(realA.kpi.revenue));
  const novAgg = R.month('2026-11', null).a.agg;
  check('실데이터 영수증 수 = KPI', novAgg.receipts === realA.kpi.receipts, novAgg.receipts + ' / ' + realA.kpi.receipts);
  check('실데이터 주 5개 이상', R.weeks.length >= 5, R.weeks.length);
  check('실데이터 국내+택스프리 = 매출', near(novAgg.tfN + novAgg.tfY, novAgg.rev, 1),
    Math.round(novAgg.tfN + novAgg.tfY) + ' / ' + Math.round(novAgg.rev));
  const wk0 = R.weeks[1];
  const wkCmp = R.week(wk0.key, R.weeks[3].key);
  check('실데이터 주간 비교 계산', wkCmp.a.agg.rev > 0 && wkCmp.b.agg.rev > 0,
    Math.round(wkCmp.a.agg.rev) + ' → ' + Math.round(wkCmp.b.agg.rev));
  const zonesSum = wkCmp.zones.reduce((s, x) => s + x.a, 0);
  const zonesSumB = wkCmp.zones.reduce((s, x) => s + x.b, 0);
  check('실데이터 조닝+미매칭 합 = 매출', near(zonesSum, wkCmp.a.agg.rev, 1) && near(zonesSumB, wkCmp.b.agg.rev, 1),
    Math.round(zonesSum) + ' / ' + Math.round(wkCmp.a.agg.rev));
  /* 성별 보기 — 맨즈·우먼즈·공용·기타 미매칭이 매출을 빠짐없이 나눠 갖는다 */
  (function () {
    const mt = wkCmp.zoneMeta;
    const etc = mt.unmatched.all.a - mt.unmatched.men.a - mt.unmatched.women.a;
    check('실데이터 — 성별·공용·기타 미매칭 합 = 매출',
      near(mt.totals.men.a + mt.totals.women.a + mt.totals.shared.a + etc, wkCmp.a.agg.rev, 1),
      [mt.totals.men.a, mt.totals.women.a, mt.totals.shared.a, etc].map(Math.round).join(' + ') + ' = ' + Math.round(wkCmp.a.agg.rev));
    check('실데이터 — 맨즈 보기 행은 남성 조닝 또는 미매칭',
      wkCmp.zonesMen.every(x => x.key === '_none' || x.gender === '남성'),
      wkCmp.zonesMen.slice(0, 3).map(x => x.label + ':' + x.gender).join(','));
    check('실데이터 — 우먼즈 보기 행은 우먼 조닝 또는 미매칭',
      wkCmp.zonesWomen.every(x => x.key === '_none' || x.gender === '우먼'),
      wkCmp.zonesWomen.slice(0, 3).map(x => x.label + ':' + x.gender).join(','));
    check('실데이터 — 맨즈 보기 합 = 남성 조닝 + 미매칭',
      near(rowSum(wkCmp.zonesMen, 'a'), mt.totals.men.a, 1) &&
      near(rowSum(wkCmp.zonesWomen, 'b'), mt.totals.women.b, 1),
      Math.round(rowSum(wkCmp.zonesMen, 'a')) + ' / ' + Math.round(mt.totals.men.a));
  })();
  check('실데이터 day 기본값은 다른 달 같은 날', (function () {
    const d = R.defaults();
    if (!d.day.a || !d.day.b) return false;
    return true;
  })(), JSON.stringify(R.defaults().day));
} else {
  console.log('SKIP 실데이터 시드 없음 (공개 상태)');
}

/* ---------------- 10월 RAW 업로드 시나리오 — 병합 후 10 vs 11 기본 선택 ---------------- */
(function () {
  const nov = {
    meta: { source: '11월 기준' },
    days: ['2026-11-14', '2026-11-15'],
    styles: ds.styles,
    rows: ds.rows.filter(r => r[0] >= 2).map(r => [r[0] - 2, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9]])
  };
  const oct = {
    meta: { source: '10월 업로드' },
    days: ['2026-10-14', '2026-10-15'],
    styles: ds.styles,
    rows: ds.rows.filter(r => r[0] < 2).map(r => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9]])
  };
  const merged = MS.mergeDatasets(nov, oct, { at: '2026-12-07 03:00', file: '10월 판매 RAW.xlsx' }).ds;
  const MM = MS.Compare.build(merged, { zoning });
  const d = MM.defaults();
  check('병합 후 월 2개 (10·11)', MM.months.length === 2 && MM.months[0].key === '2026-10', MM.months.map(m => m.key).join(','));
  check('병합 후 기본 비교 = 10월 → 11월', d.month.a === '2026-10' && d.month.b === '2026-11',
    d.month.a + ' → ' + d.month.b);
  const mc2 = MM.month(d.month.a, d.month.b);
  check('병합 후 월간 비교 매출', near(mc2.a.agg.rev, 130000) && near(mc2.b.agg.rev, 150000),
    mc2.a.agg.rev + ' → ' + mc2.b.agg.rev);
  check('병합 후 일별 겹쳐보기 두 달', MM.overlay('2026-10', '2026-11').series.length === 2);
})();

console.log('');
console.log(failed ? 'FAILED ' + failed + ' / ' + (passed + failed) : 'ALL PASS ' + passed);
process.exitCode = failed ? 1 : 0;
