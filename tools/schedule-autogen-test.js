/* 자동 생성 — 주 목표 시간 우선 · 직급별 시프트 조합 테스트
   1) 파싱: 메모의 '주말 마감 불가' · '목 16시 이후' · '월 1시 이후'
   2) 자동 생성(40명 데모 명단): 풀타이머 8×5(40h), PT30 8·8·8·6(30h),
      PT20 8·8·4 또는 8·6·6(20h), SPT 평일 4시간×5(20h)
   3) 하드 제약(고정휴무·희망휴무·가능요일·마감 불가·시작 시각·마오) 위반 0
   4) 매일 오픈·마감 관리자 1명, 수요일 오픈 FM 1명
   공개 저장소용 — 데모 이름만 사용한다. */
const path = require('path');
global.window = global;
const root = path.join(__dirname, '..');
require(path.join(root, 'js/engine.js'));
require(path.join(root, 'js/store-config.js'));
require(path.join(root, 'js/schedule-logic.js'));
const S = MS.Sched;

function ok(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) process.exitCode = 1;
}
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

/* ================= 1. 메모 조건 파싱 ================= */
console.log('— 메모 조건 파싱');
const c1 = S.parseConditionText('주말 마감 불가');
ok("'주말 마감 불가' → 토·일 마감 불가", c1.noCloseByDay[0] === true && c1.noCloseByDay[6] === true,
  JSON.stringify(c1.noCloseByDay));
const c2 = S.parseConditionText('주말 막차로 마감 X');
ok("'주말 막차로 마감 X' → 토·일 마감 불가", c2.noCloseByDay[0] === true && c2.noCloseByDay[6] === true,
  JSON.stringify(c2.noCloseByDay));
const c3 = S.parseConditionText('목 16시 이후');
ok("'목 16시 이후' → 목 16:00", c3.minStartByDay[4] === 16 * 60, JSON.stringify(c3.minStartByDay));
const c4 = S.parseConditionText('수목금 4시 이후/ 그 외 가능');
ok("'수목금 4시 이후' → 수·목·금 16:00",
  c4.minStartByDay[3] === 960 && c4.minStartByDay[4] === 960 && c4.minStartByDay[5] === 960,
  JSON.stringify(c4.minStartByDay));
const c5 = S.parseConditionText('월요일 1시 이후로 가능');
ok("'월요일 1시 이후' → 월 13:00", c5.minStartByDay[1] === 13 * 60, JSON.stringify(c5.minStartByDay));
const c6 = S.parseConditionText('월 1:30-마감 화 4:00 목 4:00/주말 막차로 마감 불가');
ok("'월 1:30-마감 화 4:00 목 4:00' → 월 13:30 · 화·목 16:00",
  c6.minStartByDay[1] === 810 && c6.minStartByDay[2] === 960 && c6.minStartByDay[4] === 960,
  JSON.stringify(c6.minStartByDay));
ok('같은 메모의 주말 마감 불가', c6.noCloseByDay[0] === true && c6.noCloseByDay[6] === true,
  JSON.stringify(c6.noCloseByDay));
const c7 = S.parseConditionText('평일 하루 4시간 마감 지각 인정');
ok("'평일 하루 4시간 …' 은 시작 시각 조건이 아님", Object.keys(c7.minStartByDay).length === 0,
  JSON.stringify(c7.minStartByDay));
const c8 = S.parseConditionText('월~금 09:00-13:30(휴게 30분) 4시간 고정');
ok("'월~금 09:00-13:30' 은 시작 시각 조건이 아님", Object.keys(c8.minStartByDay).length === 0,
  JSON.stringify(c8.minStartByDay));
ok('기존 가능 요일 해석 유지', eq(c8.onlyDays, [1, 2, 3, 4, 5]) && eq(c8.fixedOff.slice().sort(), [0, 6]),
  JSON.stringify(c8.onlyDays) + ' / ' + JSON.stringify(c8.fixedOff));

/* ================= 2. 40명 데모 명단 자동 생성 ================= */
console.log('— 40명 명단 자동 생성');
const NEEDS = [
  { open: 9, middle: 2, close: 10 }, { open: 9, middle: 2, close: 11 },
  { open: 8, middle: 3, close: 10 }, { open: 9, middle: 2, close: 11 },
  { open: 10, middle: 1, close: 10 }, { open: 11, middle: 2, close: 10 },
  { open: 10, middle: 0, close: 14 }
];
function mk(name, role, o) {
  o = o || {};
  // 실제 불러오기와 같게: 메모의 시간대·마감 조건을 읽어 직원에 넣는다
  const cond = S.parseConditionText(o.memo || '');
  return S.makeStaff(Object.assign({
    name: name, role: role, targetHours: MS.ROLE_HOURS[role],
    minStartByDay: cond.minStartByDay, noCloseByDay: cond.noCloseByDay
  }, o));
}
const roster = [
  mk('김하늘', 'SM', { fixedOff: [3, 6] }),
  mk('전하준', 'MMC'),
  mk('이도윤', 'FM', { fixedOff: [4, 0] }),
  mk('박서연', 'FM', { fixedOff: [2, 5] }),
  mk('최지호', 'VM', { fixedOff: [6, 0] }),
  mk('정민수', 'LD'),
  mk('강예린', 'FT'), mk('김도현', 'FT'), mk('문지훈', 'FT'), mk('서하늘', 'FT'),
  mk('오세훈', 'FT', { fixedOff: [0] }), mk('윤재민', 'FT'), mk('이서준', 'FT'),
  mk('장예은', 'FT'), mk('한지우', 'FT'),
  mk('고은채', 'PT30', { fixedOff: [1, 3, 6] }), mk('권민재', 'PT30'),
  mk('김서영', 'PT30'), mk('박정훈', 'PT30', { fixedOff: [0] }),
  mk('신유진', 'PT30', { onlyDays: [4, 6, 0, 1], memo: '목, 토, 일, 월 고정 근무' }),
  mk('안소희', 'PT30'), mk('이준호', 'PT30'), mk('정하늘', 'PT30'),
  mk('하도경', 'PT20', { memo: '토일 무관, 평일 하루 4시간 마감 지각 인정' }),
  mk('서민아', 'PT20'), mk('고은비', 'PT20', { memo: '월 1:30-마감 화 4:00 목 4:00/주말 막차로 마감 불가' }),
  mk('장태윤', 'PT20', { fixedOff: [1, 3, 4], memo: '월수목 고정휴무, 화 4시 이후' }),
  mk('임세라', 'PT20', { fixedOff: [1, 2, 5], memo: '월화금 고정 휴무/ 목 16시 히후, 주말 무관' }),
  mk('노아라', 'PT20', { onlyDays: [6, 0, 1], memo: '토일월만 가능' }),
  mk('배주혁', 'PT20'), mk('심지아', 'PT20', { onlyDays: [3, 6, 0], memo: '수토일 고정' }),
  mk('최나래', 'PT20', { onlyDays: [5, 6, 0], memo: '금토일 무관' }),
  mk('문가온', 'PT20', { memo: '월금 가능, 화목 16~ 가능, 수 17~ 가능' }),
  mk('유하람', 'PT20', { fixedOff: [1, 2, 4], memo: '월화목 불가, 금 16시 이후 가능' }),
  mk('진서우', 'PT20', { onlyDays: [5, 6, 0, 1], memo: '금토일 풀 가능, 월요일 1시 이후로 가능' }),
  mk('황보라', 'PT20', { onlyDays: [5, 6, 0, 1] }),
  mk('남기훈', 'PT20', { memo: '수목금 4시 이후/ 그외 가능' }),
  mk('조은설', 'PT20'), mk('탁민호', 'PT20'), mk('팽소윤', 'PT20'),
  mk('백승호', 'SPT', { fixedOff: [0, 6], onlyDays: [1, 2, 3, 4, 5], memo: '토일 휴무 / 월~금 09:00-13:30(휴게 30분) 4시간 고정' })
];
ok('데모 명단 40명 이상', roster.length >= 40, roster.length + '명');

const state = { staff: roster, assign: {}, needs: NEEDS };
const week = '2026-12-07';
const asg = S.autoGenerate(state, week);
const view = { staff: roster, assign: asg, needs: NEEDS };
const dates = S.datesOf(week);

/* 직원별 근무시간·시프트 길이 */
const info = {};
roster.forEach(function (s) {
  const row = asg[s.name] || [];
  let hours = 0; const lens = []; const kinds = []; const days = [];
  row.forEach(function (id, i) {
    if (S.isOff(id)) return;
    hours += S.hours(id); lens.push(S.hours(id)); kinds.push(S.kindOf(id)); days.push(i);
  });
  info[s.name] = { hours: hours, lens: lens, kinds: kinds, days: days, role: s.role, target: s.targetHours };
});

/* 모든 직원이 주 최소 시간(targetHours)을 채웠는가 — 넘는 것은 문제 아님 */
const short = roster.filter(function (s) { return info[s.name].hours < s.targetHours - 0.01; });
ok('모든 직원이 주 최소 시간을 채움', short.length === 0,
  short.map(function (s) { return s.name + ' ' + info[s.name].hours + '/' + s.targetHours; }).join(', '));

/* 풀타이머는 목표가 32로 저장돼 있어도 40시간(5일) 이상 */
const lowSM = S.makeStaff({ name: '김하늘', role: 'SM', targetHours: 32, maxHours: 48 });
const lowNeeds = [
  { open: 0, middle: 0, close: 0 },
  { open: 1, middle: 0, close: 1 }, { open: 1, middle: 0, close: 1 },
  { open: 1, middle: 0, close: 1 }, { open: 1, middle: 0, close: 1 },
  { open: 1, middle: 0, close: 1 }, { open: 0, middle: 0, close: 0 }
];
const lowAsg = S.autoGenerate({ staff: [lowSM], assign: {}, needs: lowNeeds }, week);
const lowInfo = S.staffStats({ staff: [lowSM], assign: lowAsg }, week)[0];
ok('SM 목표 32h → 5일 40시간', lowInfo.hours >= 40 && lowInfo.days === 5,
  lowInfo.hours + 'h / ' + lowInfo.days + '일');

/* 풀타이머: 8시간 × 5일 */
const fullBad = roster.filter(function (s) {
  return ['SM', 'FM', 'MMC', 'LD', 'VM', 'FV', 'FT'].indexOf(s.role) >= 0 && s.targetHours === 40;
}).filter(function (s) {
  const x = info[s.name];
  return !(x.lens.length === 5 && x.lens.every(function (h) { return h === 8; }));
});
ok('풀타이머 = 8시간 × 5일 (40h)', fullBad.length === 0,
  fullBad.map(function (s) { return s.name + ' ' + JSON.stringify(info[s.name].lens); }).join(' / '));

/* PT30: 8·8·8·6 */
const pt30 = roster.filter(function (s) { return s.role === 'PT30' && s.targetHours === 30; });
const pt30Bad = pt30.filter(function (s) {
  const h = info[s.name].lens.slice().sort(function (a, b) { return b - a; });
  return !eq(h, [8, 8, 8, 6]);
});
ok('PT30 = 8·8·8·6 (30h)', pt30Bad.length === 0 && pt30.length >= 7,
  pt30Bad.map(function (s) { return s.name + ' ' + JSON.stringify(info[s.name].lens); }).join(' / '));

/* PT20: 8·8·4 또는 8·6·6 */
const pt20 = roster.filter(function (s) { return s.role === 'PT20' && s.targetHours === 20; });
const pt20Bad = pt20.filter(function (s) {
  const h = info[s.name].lens.slice().sort(function (a, b) { return b - a; });
  return !(eq(h, [8, 8, 4]) || eq(h, [8, 6, 6]));
});
ok('PT20 = 8·8·4 또는 8·6·6 (20h)', pt20Bad.length === 0,
  pt20Bad.map(function (s) { return s.name + ' ' + JSON.stringify(info[s.name].lens); }).join(' / '));

/* SPT: 평일 09:00–13:30 4시간 5일 */
const spt = roster.filter(function (s) { return s.role === 'SPT'; })[0];
const sptRow = asg[spt.name] || [];
ok('SPT = 평일 spt4 5일 (20h)',
  sptRow.filter(function (id) { return id === 'spt4'; }).length === 5 &&
  sptRow.every(function (id, i) { return i < 5 ? id === 'spt4' : S.isOff(id); }),
  sptRow.join(','));

/* 한 사람이 주 내내 오픈만/마감만 타지 않는가 (하드 제약 없는 직원) */
function kindOptions(s) {
  let n = 0;
  ['open', 'middle', 'close'].forEach(function (k) {
    if (!S.canKind(s, k)) return;
    for (let d = 0; d < 7; d++) {
      if (!S.staffAvailableOn(s, dates[d])) continue;
      if (S.tplShift(s, dates[d], k, 8) || S.tplShift(s, dates[d], k, 6) || S.tplShift(s, dates[d], k, 4)) { n++; return; }
    }
  });
  return n;
}
const mono = roster.filter(function (s) {
  const x = info[s.name];
  if (x.days < 2 || kindOptions(s) < 2) return false;
  return !x.kinds.some(function (k) { return k !== x.kinds[0]; });
});
ok('오픈만/마감만 타는 직원 없음', mono.length === 0,
  mono.map(function (s) { return s.name + ' ' + info[s.name].kinds.join(','); }).join(' / '));

/* 오전 4시간(spt4)은 SPT·4시간 고정 직원만 */
const spt4Bad = roster.filter(function (s) {
  return !S.isFixed4(s) && (asg[s.name] || []).indexOf('spt4') >= 0;
});
ok('비-SPT 직원에게 오전 4시간(spt4) 없음', spt4Bad.length === 0,
  spt4Bad.map(function (s) { return s.name + ' ' + s.role; }).join(', '));

/* FT·FM·MMC — 금·토·일 중 하루는 휴무 (불가피하면 휴무 간격 3일 이상) */
const wkndBad = [];
roster.filter(function (s) { return ['FT', 'FM', 'MMC'].indexOf(s.role) >= 0; }).forEach(function (s) {
  const work = info[s.name].days;
  if (work.length < 5) return;
  const w3 = [4, 5, 6].filter(function (d) { return work.indexOf(d) >= 0; });
  if (w3.length < 3) return;
  const off = [0, 1, 2, 3, 4, 5, 6].filter(function (d) { return work.indexOf(d) < 0; });
  const gap = off.length >= 2 ? Math.min(Math.abs(off[0] - off[1]), 7 - Math.abs(off[0] - off[1])) : 0;
  if (gap < 3) wkndBad.push(s.name + ' ' + s.role + ' 휴무 간격 ' + gap);
});
ok('FT·FM·MMC는 금·토·일 중 하루 휴무 (불가피하면 휴무 간격 3일 이상)', wkndBad.length === 0,
  wkndBad.join(' / '));

/* 수요일 오픈 FM 1명 */
const fmWed = roster.filter(function (s) {
  return s.role === 'FM' && S.kindOf(asg[s.name][2]) === 'open';
});
ok('수요일 오픈에 FM 1명 이상', fmWed.length >= 1, fmWed.map(function (s) { return s.name; }).join(','));

/* 일별 필요 인원 */
const ds = S.dayStats(view, week);
const deficit = [];
ds.forEach(function (st) {
  const n = NEEDS[st.dow] || {};
  ['open', 'middle', 'close'].forEach(function (k) {
    if (st[k] < (n[k] || 0)) deficit.push(st.date + ' ' + k + ' ' + st[k] + '/' + (n[k] || 0));
  });
});
ok('일별 필요 인원 충족', deficit.length === 0, deficit.join(' / '));

/* 메모 조건 반영 */
const jeong = roster.filter(function (s) { return s.name === '고은비'; })[0];
const jeongRow = asg['고은비'].map(function (id, i) { return { i: i, id: id, dow: S.dowOf(dates[i]) }; });
ok('주말 마감 불가 — 토·일 마감 배정 없음',
  !jeongRow.some(function (x) { return (x.dow === 0 || x.dow === 6) && S.kindOf(x.id) === 'close'; }),
  jeongRow.filter(function (x) { return !S.isOff(x.id); }).map(function (x) { return x.dow + ':' + S.shortName(x.id); }).join(' '));
ok('시작 시각 조건 — 화·목은 16:00 이후 시작만',
  jeongRow.filter(function (x) { return (x.dow === 2 || x.dow === 4) && !S.isOff(x.id); })
    .every(function (x) { return S.minutesOf(S.tpl(x.id).start) >= 16 * 60; }),
  jeongRow.filter(function (x) { return x.dow === 2 || x.dow === 4; }).map(function (x) { return x.dow + ':' + S.shortName(x.id); }).join(' '));

const won = roster.filter(function (s) { return s.name === '남기훈'; })[0];
ok('수목금 16시 이후 조건 반영',
  asg['남기훈'].every(function (id, i) {
    const dow = S.dowOf(dates[i]);
    if (S.isOff(id)) return true;
    if ([3, 4, 5].indexOf(dow) < 0) return true;
    return S.minutesOf(S.tpl(id).start) >= 16 * 60;
  }),
  asg['남기훈'].join(','));

/* ================= 3. 가능 시프트(오픈만) 하드 제약 ================= */
console.log('— 가능 시프트(오픈만) 하드 제약');
function withAllowed(roles, allowed) {
  const list = JSON.parse(JSON.stringify(roster));
  list.forEach(function (s) { if (roles.indexOf(s.role) >= 0) s.allowed = allowed; });
  return list;
}
function kindViolations(list, asg2, kinds) {
  const bad = [];
  list.forEach(function (s) {
    (asg2[s.name] || []).forEach(function (id, i) {
      if (kinds.indexOf(S.kindOf(id)) >= 0) bad.push(s.name + '(' + s.role + ') ' + dates[i] + ' ' + S.shortName(id));
    });
  });
  return bad;
}

const openOnly = withAllowed(['SM', 'VM'], { open: true, middle: false, close: false });
const oa = S.autoGenerate({ staff: openOnly, assign: {}, needs: NEEDS }, week);
const oaBad = kindViolations(openOnly.filter(function (s) { return s.role === 'SM' || s.role === 'VM'; }), oa, ['middle', 'close']);
ok('SM·VM 오픈만 → 미들·마감 0건 (전 요일)', oaBad.length === 0, oaBad.slice(0, 6).join(' / '));
ok('오픈만 가능 직원에게 오픈은 배정됨',
  openOnly.filter(function (s) { return s.role === 'SM' || s.role === 'VM'; })
    .every(function (s) { return oa[s.name].some(function (id) { return S.kindOf(id) === 'open'; }); }),
  openOnly.filter(function (s) { return s.role === 'SM' || s.role === 'VM'; })
    .map(function (s) { return s.name + ':' + oa[s.name].map(function (id) { return S.shortName(id); }).join(' '); }).join(' / '));
ok('불가 시간대는 시프트 id 자체가 만들어지지 않음',
  S.tplShift(openOnly.filter(function (s) { return s.role === 'SM'; })[0], dates[0], 'middle', 8) === '' &&
  S.tplShift(openOnly.filter(function (s) { return s.role === 'VM'; })[0], dates[0], 'close', 8) === '');
const oaView = { staff: openOnly, assign: oa, needs: NEEDS };
const oaRes = S.validate(oaView, week);
ok('오픈만 직원 — 불가 시프트 배정 오류 0',
  oaRes.items.filter(function (it) { return it.type === 'unavailable'; }).length === 0,
  oaRes.items.filter(function (it) { return it.type === 'unavailable'; }).slice(0, 4).map(function (it) { return it.message; }).join(' / '));
ok('오픈만 직원 — 일별 필요 인원 충족',
  S.dayStats(oaView, week).every(function (st) {
    const n = NEEDS[st.dow] || {};
    return ['open', 'middle', 'close'].every(function (k) { return st[k] >= (n[k] || 0); });
  }), S.dayStats(oaView, week).map(function (st) { return st.date + ' ' + st.open + '/' + st.middle + '/' + st.close; }).join(' '));

const closeOnly = withAllowed(['SM', 'VM'], { open: false, middle: false, close: true });
const ca = S.autoGenerate({ staff: closeOnly, assign: {}, needs: NEEDS }, week);
const caBad = kindViolations(closeOnly.filter(function (s) { return s.role === 'SM' || s.role === 'VM'; }), ca, ['open', 'middle']);
ok('SM·VM 마감만 → 오픈·미들 0건', caBad.length === 0, caBad.slice(0, 6).join(' / '));

const midOnly = withAllowed(['SM', 'VM'], { open: false, middle: true, close: false });
const ma = S.autoGenerate({ staff: midOnly, assign: {}, needs: NEEDS }, week);
const maBad = kindViolations(midOnly.filter(function (s) { return s.role === 'SM' || s.role === 'VM'; }), ma, ['open', 'close']);
ok('SM·VM 미들만 → 오픈·마감 0건', maBad.length === 0, maBad.slice(0, 6).join(' / '));

/* 검증 결과 — 하드 제약 위반 0 */
const res = S.validate(view, week);
const hard = res.items.filter(function (it) {
  return it.severity === 'error';
});
ok('검증 오류 0 (고정휴무·희망휴무·가능요일·마감 불가·시작 시각·인원)', hard.length === 0,
  hard.slice(0, 5).map(function (it) { return it.message; }).join(' / '));
ok('마오 0', res.counts.mao === 0, res.counts.mao);
ok('관리자 매일 오픈·마감 배치', ds.every(function (st) {
  const n = NEEDS[st.dow] || {};
  return ((n.open || 0) === 0 || st.mgrOpen > 0) && ((n.close || 0) === 0 || st.mgrClose > 0);
}), ds.map(function (st) { return st.date + ' o' + st.mgrOpen + '/c' + st.mgrClose; }).join(' '));

/* 관리자 0명인 날 → 경고 (기존 동작) */
const emp = {
  staff: [S.makeStaff({ name: '김하늘', role: 'SM', fixedOff: [0, 1, 2, 3, 4, 5, 6] })],
  assign: { '김하늘': ['off', 'off', 'off', 'off', 'off', 'off', 'off'] },
  needs: NEEDS
};
const v2 = S.validate(emp, week);
ok('관리자 미배치 경고', v2.items.some(function (it) { return it.type === 'manager'; }));

/* 목표 미달 → 경고 */
const sh = {
  staff: [mk('김하늘', 'FT')],
  assign: { '김하늘': ['open', 'off', 'off', 'off', 'off', 'off', 'off'] },
  needs: NEEDS
};
const v3 = S.validate(sh, week);
ok('목표 미달 경고', v3.items.some(function (it) { return it.type === 'short'; }),
  v3.items.filter(function (it) { return it.type === 'short'; }).map(function (it) { return it.message; })[0]);

/* 일별 필요 인원 초과는 오류가 아니다 */
const over = {
  staff: [mk('김하늘', 'FT'), mk('전하준', 'MMC')],
  assign: {
    '김하늘': ['open', 'open', 'open', 'open', 'open', 'off', 'off'],
    '전하준': ['open', 'open', 'open', 'open', 'open', 'off', 'off']
  },
  needs: [{ open: 0, middle: 0, close: 0 }, { open: 1, middle: 0, close: 0 }, { open: 1, middle: 0, close: 0 },
    { open: 1, middle: 0, close: 0 }, { open: 1, middle: 0, close: 0 }, { open: 1, middle: 0, close: 0 },
    { open: 0, middle: 0, close: 0 }]
};
const v4 = S.validate(over, week);
ok('필요 인원 초과는 오류 아님', v4.counts.coverage === 0, JSON.stringify(v4.counts));

/* 목표 시간 합이 필요 인원보다 적어도, 최소 인원은 채운다 (넘치는 인원 허용) */
const tightNeeds = [
  { open: 0, middle: 0, close: 0 },
  { open: 1, middle: 0, close: 1 }, { open: 1, middle: 0, close: 1 },
  { open: 1, middle: 0, close: 1 }, { open: 1, middle: 0, close: 1 },
  { open: 1, middle: 0, close: 1 }, { open: 0, middle: 0, close: 0 }
];
const tight = {
  staff: [mk('김하늘', 'SM', { targetHours: 32, maxHours: 48 }),
    mk('전하준', 'MMC', { targetHours: 32, maxHours: 48 })],
  assign: {},
  needs: tightNeeds
};
const tasg = S.autoGenerate(tight, week);
const tv = S.validate({ staff: tight.staff, assign: tasg, needs: tightNeeds }, week);
ok('목표가 모자라도 최소 인원은 채움 (넘치는 인원 허용)', tv.counts.coverage === 0,
  JSON.stringify(tv.counts));
ok('목표(최소)를 넘겨 배정해도 경고 없음', tv.counts.hours === 0 && tv.counts.short === 0,
  JSON.stringify(tv.counts));

console.log('\n' + (process.exitCode ? '일부 실패' : '전체 통과'));
