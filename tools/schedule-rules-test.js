/* WWS 스케줄 규칙 테스트
   1) 평일 4시간 고정(SPT) — 오전 4시간 템플릿·09:00+4시간 해석·평일만/월-금 문구
   2) 희망휴무 수기 입력·일괄 삭제
   3) 매일 오픈·마감에 관리자(SM·MMC·FM) 최소 1명 — 자동 생성·검증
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
function eqList(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function sameDays(a, b) { return JSON.stringify((a || []).slice().sort()) === JSON.stringify((b || []).slice().sort()); }

/* ================= 1. 오전 4시간 템플릿 ================= */
console.log('— 오전 4시간(SPT) 템플릿');
const tpl = S.tpl('spt4');
ok('spt4 템플릿 정의', !!tpl && tpl.start === '09:00' && tpl.end === '13:30' && tpl.brk === 30,
  tpl && [tpl.start, tpl.end, tpl.brk].join(' / '));
ok('spt4 실근무 4.0시간', S.hours('spt4') === 4, S.hours('spt4'));
ok('spt4는 오픈 계열로 집계', S.kindOf('spt4') === 'open', S.kindOf('spt4'));
ok('09:00 + 4시간 → spt4', S.parseShiftCell('09:00', { hours: 4 }) === 'spt4', S.parseShiftCell('09:00', { hours: 4 }));
ok('09:00 + 8시간 → late9', S.parseShiftCell('09:00', { hours: 8 }) === 'late9', S.parseShiftCell('09:00', { hours: 8 }));
ok('09:00 + 9시간 → late9', S.parseShiftCell('09:00', { hours: 9 }) === 'late9', S.parseShiftCell('09:00', { hours: 9 }));
ok('09:00 힌트 없음 → late9', S.parseShiftCell('09:00') === 'late9', S.parseShiftCell('09:00'));

/* WWS 표: 상세 블록 09:00–13:30·휴게 30분 → spt4 */
const HEAD = ['', '사번', '입사일', '고정휴무', '직급', '이름']; // [0..5]
HEAD[6] = '월'; HEAD[7] = '화'; HEAD[8] = '수'; HEAD[9] = '목'; HEAD[10] = '금'; HEAD[11] = '토'; HEAD[12] = '일';
const B0 = 14;
const hdr = HEAD.slice();
['월', '화', '수', '목', '금', '토', '일'].forEach((d, i) => {
  const b = B0 + i * 5;
  hdr[b] = '출근'; hdr[b + 1] = '퇴근'; hdr[b + 2] = '휴게'; hdr[b + 3] = '구분'; hdr[b + 4] = '시간';
});
function wwsRow(name, role, fixed, detail) {
  const r = [];
  r[1] = 'DEMO100'; r[2] = '2026-11-11'; r[3] = fixed; r[4] = role; r[5] = name;
  for (let i = 0; i < 7; i++) {
    const b = B0 + i * 5;
    if (detail[i]) {
      r[b] = detail[i][0]; r[b + 1] = detail[i][1]; r[b + 2] = detail[i][2];
      r[b + 3] = detail[i][3]; r[b + 4] = detail[i][4];
    }
  }
  return r;
}
const wws = [
  ['12월 07일 주 WWS'],
  ['2026. 12. 07 ~ 2026. 12. 13'],
  hdr,
  wwsRow('신하늘', 'SPT', '평일만 일해', Array.from({ length: 7 }, (_, i) =>
    i < 5 ? ['09:00', '13:30', '00:30', '오픈', '04:00'] : ['', '', '', '휴무', ''])),
  wwsRow('윤도윤', 'SPT', '월-금 4시간 5일 고정', Array.from({ length: 7 }, (_, i) =>
    i < 5 ? ['09:00', '13:30', '00:30', '오픈', '04:00'] : ['', '', '', '휴무', '']))
];
const parsed = S.parseWWSTable(wws, { year: 2026 });
const P = {};
parsed.staff.forEach((s) => { P[s.name] = s; });
ok('WWS 2명 인식', parsed.staff.length === 2, parsed.staff.length);
ok('09:00–13:30 → spt4 전부', (parsed.shifts['신하늘'] || []).filter((x) => x === 'spt4').length === 5,
  (parsed.shifts['신하늘'] || []).join(','));
ok('SPT 주간 20시간', P['신하늘'].targetHours === 20, P['신하늘'].targetHours);
ok("'평일만 일해' → 가능 요일 월~금", eqList(P['신하늘'].onlyDays, [1, 2, 3, 4, 5]), JSON.stringify(P['신하늘'].onlyDays));
ok("'평일만 일해' → 토일 고정휴무", sameDays(P['신하늘'].fixedOff, [0, 6]), JSON.stringify(P['신하늘'].fixedOff));
ok("'월-금 4시간 5일 고정' → 가능 요일 월~금", eqList(P['윤도윤'].onlyDays, [1, 2, 3, 4, 5]), JSON.stringify(P['윤도윤'].onlyDays));

/* 문구 해석 단위 검사 */
const c1 = S.parseConditionText('평일만');
ok("'평일만'", eqList(c1.onlyDays, [1, 2, 3, 4, 5]) && sameDays(c1.fixedOff, [0, 6]),
  JSON.stringify(c1.onlyDays) + ' / ' + JSON.stringify(c1.fixedOff));
const c2 = S.parseConditionText('월~금 09:00-13:30(휴게 30분) 4시간 고정');
ok("'월~금 09:00-13:30 4시간 고정'", eqList(c2.onlyDays, [1, 2, 3, 4, 5]) && sameDays(c2.fixedOff, [0, 6]),
  JSON.stringify(c2.onlyDays) + ' / ' + JSON.stringify(c2.fixedOff));
const c3 = S.parseConditionText('주중 고정');
ok("'주중 고정'", eqList(c3.onlyDays, [1, 2, 3, 4, 5]), JSON.stringify(c3.onlyDays));
const c4 = S.parseConditionText('토일 무관, 평일 하루 4시간 마감 지각 인정');
ok('시간대만 말하는 평일 문구는 가능 요일 제한 아님', c4.onlyDays === null && eqList(c4.fixedOff, []),
  JSON.stringify(c4.onlyDays) + ' / ' + JSON.stringify(c4.fixedOff));
const c5 = S.parseConditionText('평일 불가');
ok("'평일 불가' → 월~금 휴무", eqList(c5.fixedOff, [1, 2, 3, 4, 5]), JSON.stringify(c5.fixedOff));
const c6 = S.parseConditionText('수목금 4시 이후/ 그 외 가능');
ok('시간대 조건은 그대로(기존 동작 유지)', c6.onlyDays === null && eqList(c6.fixedOff, []),
  JSON.stringify(c6.onlyDays) + ' / ' + JSON.stringify(c6.fixedOff));

/* 저장된 상태(예전 템플릿 목록) → spt4 자동 보충 */
const oldTpls = MS.TEMPLATES.filter((t) => t.id !== 'spt4').map((t) => JSON.parse(JSON.stringify(t)));
oldTpls[0].name = '오픈(내가 바꿈)';   // 사용자가 바꿔 둔 값
const mig = S.migrateTemplates(oldTpls, MS.TEMPLATES);
const migIdx = mig.templates.findIndex((t) => t.id === 'spt4');
const late9Idx = mig.templates.findIndex((t) => t.id === 'late9');
ok('예전 저장분에 spt4 보충', mig.added.indexOf('spt4') >= 0 && mig.templates.length === MS.TEMPLATES.length,
  mig.added.join(',') + ' / ' + mig.templates.length);
ok('spt4는 09시 오픈 다음에', migIdx === late9Idx + 1, migIdx + ' (late9 ' + late9Idx + ')');
ok('사용자가 바꾼 템플릿 이름 유지', mig.templates[0].name === '오픈(내가 바꿈)', mig.templates[0].name);
ok('두 번 보정해도 중복 없음', S.migrateTemplates(mig.templates, MS.TEMPLATES).added.length === 0,
  S.migrateTemplates(mig.templates, MS.TEMPLATES).added.join(','));

/* '요청불가' 칸이 빈 직원은 희망휴무가 비어 있어야 한다 */
const reqRows = [
  ['이름', '직급', '요청불가', '월', '화', '수', '목', '금', '토', '일'],
  ['김하늘', 'SM', '', 'OFF', '09:00', 'OFF', '09:00', 'OFF', 'OFF', 'OFF'],
  ['이도윤', 'FM', '12/14', 'OFF', 'OFF', '09:00', 'OFF', 'OFF', 'OFF', 'OFF'],
  ['박서준', 'MMC', '', 'OFF', 'OFF', 'OFF', '09:00', 'OFF', 'OFF', 'OFF']
];
const reqParsed = S.parseWWSTable(reqRows, { year: 2026 });
const RP = {};
reqParsed.staff.forEach((s) => { RP[s.name] = s; });
ok('요청불가 빈 칸 → 희망휴무 없음', eqList(RP['김하늘'].reqOff, []) && eqList(RP['박서준'].reqOff, []),
  JSON.stringify(RP['김하늘'].reqOff) + ' / ' + JSON.stringify(RP['박서준'].reqOff));
ok('요청불가 12/14 → 그 직원만', eqList(RP['이도윤'].reqOff, ['2026-12-14']), JSON.stringify(RP['이도윤'].reqOff));
ok('희망휴무 입력칸 표시값 — 빈 직원은 빈 문자열',
  S.parseReqOffText('', '2026-12-07').length === 0 && S.parseReqOffText('없음', '2026-12-07').length === 0);

/* ================= 2. 희망휴무 ================= */
console.log('— 희망휴무 수기 입력 · 일괄 삭제');
ok("'12/14, 2026-12-19' 해석", eqList(S.parseReqOffText('12/14, 2026-12-19', '2026-12-07'),
  ['2026-12-14', '2026-12-19']), JSON.stringify(S.parseReqOffText('12/14, 2026-12-19', '2026-12-07')));
ok("'12.14' 해석", eqList(S.parseReqOffText('12.14', '2026-12-07'), ['2026-12-14']));
ok('연말 주에서 가장 가까운 해', eqList(S.parseReqOffText('12/30', '2027-01-04'), ['2026-12-30']),
  JSON.stringify(S.parseReqOffText('12/30', '2027-01-04')));

const staff = [
  S.makeStaff({ name: '김하늘', role: 'SM' }),
  S.makeStaff({ name: '이도윤', role: 'FM' }),
  S.makeStaff({ name: '박서준', role: 'MMC' })
];
const ap = S.applyReqOffText(staff, '김하늘: 12/14, 12/19\n이도윤 2026-12-23\n없는사람: 12/24\n박서준 12/25', { weekStart: '2026-12-07' });
ok('3명 반영', ap.applied.length === 3, ap.applied.map((a) => a.name).join(','));
ok('이름 없는 직원은 unknown', ap.unknown.length === 1 && ap.unknown[0] === '없는사람', JSON.stringify(ap.unknown));
ok('김하늘 2일', eqList(staff[0].reqOff, ['2026-12-14', '2026-12-19']), JSON.stringify(staff[0].reqOff));
ok('이도윤 ISO 날짜', eqList(staff[1].reqOff, ['2026-12-23']), JSON.stringify(staff[1].reqOff));
ok('박서준 공백 구분', eqList(staff[2].reqOff, ['2026-12-25']), JSON.stringify(staff[2].reqOff));

const ap2 = S.applyReqOffText(staff, '김하늘: 12/20', { weekStart: '2026-12-07' });
ok('기본은 추가(병합)', eqList(staff[0].reqOff, ['2026-12-14', '2026-12-19', '2026-12-20']),
  JSON.stringify(staff[0].reqOff) + ' / changed ' + ap2.changed);
const ap3 = S.applyReqOffText(staff, '김하늘: 12/20', { weekStart: '2026-12-07', replace: true });
ok('교체 모드', eqList(staff[0].reqOff, ['2026-12-20']), JSON.stringify(staff[0].reqOff));
ok('형식이 틀린 줄은 오류', S.applyReqOffText(staff, '김하늘: 없음', { weekStart: '2026-12-07' }).errors.length === 1);

/* 검증에 반영 */
const vs = {
  staff: staff,
  assign: {
    '김하늘': ['', '', '', '', '', '', ''],
    '이도윤': ['', '', '', '', '', '', ''],
    '박서준': ['', '', '', '', '', '', '']
  },
  needs: [{ open: 1, middle: 0, close: 1 }]
};
staff[1].reqOff = ['2026-12-08'];
vs.assign['이도윤'][1] = 'open'; // 12/08 화요일 근무 ↔ 희망휴무
const vReq = S.validate(vs, '2026-12-07');
ok('희망휴무 충돌 검증', vReq.counts.req >= 1 && /희망휴무/.test(vReq.items.map((i) => i.message).join(' ')),
  vReq.counts.req);

const cleared = S.clearReqOff(staff);
ok('일괄 삭제 — 지운 날짜 수', cleared === 3, cleared);
ok('일괄 삭제 후 모두 빈 배열', staff.every((s) => s.reqOff.length === 0));

/* ================= 3. 매일 오픈·마감 관리자 ================= */
console.log('— 오픈·마감 관리자(SM·MMC·FM) 필수');
ok('DUTY_MANAGERS = SM·MMC·FM', eqList(MS.DUTY_MANAGERS, ['SM', 'MMC', 'FM']), JSON.stringify(MS.DUTY_MANAGERS));

function makeState() {
  return {
    staff: [
      S.makeStaff({ name: '가SM', role: 'SM', fixedOff: [0], targetHours: 40, maxHours: 48 }),
      S.makeStaff({ name: '나FM', role: 'FM', fixedOff: [4], targetHours: 40, maxHours: 48 }),
      S.makeStaff({ name: '다MMC', role: 'MMC', targetHours: 40, maxHours: 48 }),
      S.makeStaff({ name: '라LD', role: 'LD', targetHours: 40, maxHours: 48 }),
      S.makeStaff({ name: '마FT', role: 'FT', targetHours: 40, maxHours: 48 }),
      S.makeStaff({ name: '바FT', role: 'FT', targetHours: 40, maxHours: 48 }),
      S.makeStaff({ name: '사FT', role: 'FT', targetHours: 40, maxHours: 48 }),
      S.makeStaff({ name: '아SPT', role: 'SPT', targetHours: 20, maxHours: 28 })
    ],
    needs: [
      { open: 2, middle: 1, close: 3 }, { open: 2, middle: 1, close: 3 },
      { open: 2, middle: 1, close: 3 }, { open: 2, middle: 1, close: 3 },
      { open: 2, middle: 1, close: 3 }, { open: 2, middle: 0, close: 4 },
      { open: 2, middle: 0, close: 4 }
    ]
  };
}

let allDaysMgr = true, sptOk = true, sptWeekday = true, sample = '';
for (let attempt = 0; attempt < 25 && (allDaysMgr || sptOk); attempt++) {
  const st = makeState();
  const asg = S.autoGenerate(st, '2026-12-07');
  const stt = S.dayStats({ staff: st.staff, assign: asg }, '2026-12-07');
  stt.forEach((d) => {
    if (d.mgrOpen < 1 || d.mgrClose < 1) { allDaysMgr = false; sample += ' ' + d.date + ' o' + d.mgrOpen + '/c' + d.mgrClose; }
  });
  st.staff.forEach((s) => {
    if (s.role !== 'SPT') return;
    const row = asg[s.name] || [];
    row.forEach((id, i) => {
      if (S.isOff(id)) return;
      if (i === 5 || i === 6) sptWeekday = false;
      if (id !== 'spt4') sptOk = false;
    });
    if (row.filter((id) => id === 'spt4').length !== 5) sptOk = false;
  });
}
ok('자동 생성 — 매일 오픈에 관리자 1명 이상', allDaysMgr, sample.trim());
ok('자동 생성 — SPT는 평일만 · spt4 5일', sptOk && sptWeekday,
  'spt4=' + sptOk + ' weekday=' + sptWeekday);

/* 관리자 0명인 날 → 검증 경고 */
const emp = {
  staff: [S.makeStaff({ name: '가SM', role: 'SM', fixedOff: [0, 6] }),
    S.makeStaff({ name: '마FT', role: 'FT' })],
  assign: {
    '가SM': ['off', 'off', 'off', 'off', 'off', 'off', 'off'],
    '마FT': ['open', 'open', 'open', 'open', 'open', 'open', 'open']
  },
  needs: [{ open: 1, middle: 0, close: 0 }, { open: 1, middle: 0, close: 0 },
    { open: 1, middle: 0, close: 0 }, { open: 1, middle: 0, close: 0 },
    { open: 1, middle: 0, close: 0 }, { open: 1, middle: 0, close: 0 },
    { open: 1, middle: 0, close: 0 }]
};
const v2 = S.validate(emp, '2026-12-07');
const warns = v2.items.filter((i) => i.type === 'manager');
ok('관리자 미배치 경고', warns.length === 7 && /관리자\(SM·MMC·FM\) 미배치/.test(warns[0].message),
  warns.length + ' · ' + (warns[0] && warns[0].message));
ok('관리자 경고는 warn 등급', warns.every((w) => w.severity === 'warn'));
ok('마감 필요 없는 날은 마감 경고 없음', !warns.some((w) => w.shift === 'close'));

/* ================= 4. 요일별 시프트 종류·길이 ================= */
console.log('— 요일별 시프트 조건 (월화 오픈 6시간 · 수목금 8시간 · 주말 불가)');
const dc = S.parseConditionText('주말 불가 / 월화 오픈 6시간만 / 수목금 오미마 무관 8시간');
ok('주말 불가 → 토·일 고정휴무', sameDays(dc.fixedOff, [0, 6]), JSON.stringify(dc.fixedOff));
ok('월·화는 오픈만 · 6시간', dc.dayKinds[1] && dc.dayKinds[2] &&
  dc.dayKinds[1].kinds.join(',') === 'open' && dc.dayKinds[1].len === 6 && dc.dayKinds[2].len === 6,
  JSON.stringify(dc.dayKinds));
ok('수·목·금은 종류 무관 · 8시간', [3, 4, 5].every(function (d) {
  return dc.dayKinds[d] && dc.dayKinds[d].len === 8 && dc.dayKinds[d].kinds.length === 3;
}), JSON.stringify(dc.dayKinds));
const dc2 = S.parseConditionText('월화 오픈 6시간, 수목금 8시간');
ok('쉼표로만 적어도 같은 해석', dc2.dayKinds[1].len === 6 && dc2.dayKinds[5].len === 8, JSON.stringify(dc2.dayKinds));
ok('주말 마감 불가는 주말 근무를 막지 않음',
  S.parseConditionText('주말 마감 불가').fixedOff.length === 0 &&
  !S.parseConditionText('주말 마감 불가').dayKinds[6],
  JSON.stringify(S.parseConditionText('주말 마감 불가')));
ok('시작 시각 조건은 요일 시프트 조건이 아님',
  Object.keys(S.parseConditionText('월 1:30-마감 화 4:00 목 4:00').dayKinds).length === 0,
  JSON.stringify(S.parseConditionText('월 1:30-마감 화 4:00 목 4:00').dayKinds));
ok('요일 범위 월~금 확장',
  S.expandDayRanges('월~금') === '월화수목금' && S.expandDayRanges('금-일') === '금토일');

const ansol = S.makeStaff({
  name: '안솔', role: 'PT30', targetHours: 30,
  fixedOff: dc.fixedOff, dayKinds: dc.dayKinds, memo: '주말 불가 / 월화 오픈 6시간만 / 수목금 오미마 무관 8시간'
});
const wk = '2026-12-07';
const dd = S.datesOf(wk);
ok('월요일 — 미들·마감 불가',
  S.tplShift(ansol, dd[0], 'middle', 8) === '' && S.tplShift(ansol, dd[0], 'close', 8) === '',
  [S.tplShift(ansol, dd[0], 'middle', 8), S.tplShift(ansol, dd[0], 'close', 8)].join('/'));
ok('월요일 — 오픈 6시간만',
  S.tplShift(ansol, dd[0], 'open', 6) === 'open6' && S.tplShift(ansol, dd[0], 'open', 8) === '',
  S.tplShift(ansol, dd[0], 'open', 8) || S.tplShift(ansol, dd[0], 'open', 6));
ok('수요일 — 8시간 오픈·미들·마감 모두 가능, 6시간 불가',
  !!S.tplShift(ansol, dd[2], 'middle', 8) && !!S.tplShift(ansol, dd[2], 'close', 8) &&
  S.tplShift(ansol, dd[2], 'close', 6) === '',
  [S.tplShift(ansol, dd[2], 'middle', 8), S.tplShift(ansol, dd[2], 'close', 8), S.tplShift(ansol, dd[2], 'close', 6)].join('/'));
ok('토·일은 근무 불가', !S.staffAvailableOn(ansol, dd[5]) && !S.staffAvailableOn(ansol, dd[6]));
ok('화요일 — 오픈 6시간만 · 미들·마감 불가',
  S.tplShift(ansol, dd[1], 'open', 6) === 'open6' && S.tplShift(ansol, dd[1], 'open', 8) === '' &&
  S.tplShift(ansol, dd[1], 'middle', 8) === '' && S.tplShift(ansol, dd[1], 'close', 8) === '',
  [S.tplShift(ansol, dd[1], 'open', 6), S.tplShift(ansol, dd[1], 'open', 8), S.tplShift(ansol, dd[1], 'middle', 8)].join('/'));
ok('요일 조건 문구 — 월·화 모두 오픈 6시간',
  (function (dow) { return [1, 2, 3].map(function (d) { return S.dayCondText(ansol, d); }).join(' / ') === '오픈 6시간 / 오픈 6시간 / 8시간' && S.dayCondText(ansol, 0) === ''; })(),
  [0, 1, 2, 3].map(function (d) { return S.dayCondText(ansol, d); }).join(' / '));
ok('시프트 선택 — 월·화 모두 오픈 6시간만 통과',
  S.shiftBlockReason(ansol, dd[0], 'open6') === '' && /오픈 6시간/.test(S.shiftBlockReason(ansol, dd[0], 'open')) &&
  S.shiftBlockReason(ansol, dd[1], 'open6') === '' && /오픈 6시간/.test(S.shiftBlockReason(ansol, dd[1], 'middle')) &&
  S.shiftBlockReason(ansol, dd[2], 'open') === '' && /8시간/.test(S.shiftBlockReason(ansol, dd[2], 'open6')),
  [dd[0], dd[1], dd[2]].map(function (d) { return S.shiftBlockReason(ansol, d, 'open') || 'ok'; }).join(' / '));
ok('시프트 선택 — 주말은 고정휴무로 막힘',
  S.shiftBlockReason(ansol, dd[5], 'open') === '고정휴무' && S.shiftBlockReason(ansol, dd[6], 'open') === '고정휴무',
  S.shiftBlockReason(ansol, dd[5], 'open'));

/* 자동 생성에서도 지켜지는가 */
const roster4 = [
  S.makeStaff({ name: '김하늘', role: 'SM', fixedOff: [3, 6] }),
  S.makeStaff({ name: '전하준', role: 'MMC' }),
  S.makeStaff({ name: '이도윤', role: 'FM' }),
  S.makeStaff({ name: '박서연', role: 'FT' }),
  S.makeStaff({ name: '최지호', role: 'FT' }),
  ansol
];
const needs4 = [
  { open: 2, middle: 1, close: 2 }, { open: 2, middle: 1, close: 2 },
  { open: 2, middle: 1, close: 2 }, { open: 2, middle: 1, close: 2 },
  { open: 2, middle: 1, close: 2 }, { open: 2, middle: 0, close: 2 },
  { open: 2, middle: 0, close: 2 }
];
const asg4 = S.autoGenerate({ staff: roster4, assign: {}, needs: needs4 }, wk);
const row4 = asg4['안솔'];
const bad4 = row4.map(function (id, i) {
  if (S.isOff(id)) return '';                        // 휴무는 허용
  const k = S.kindOf(id), h = Math.round(S.hours(id));
  if (i === 5 || i === 6) return '주말 근무 ' + id;
  if (i === 0 || i === 1) return (k === 'open' && h === 6) ? '' : '월화 ' + id;
  return h === 8 ? '' : '수목금 ' + id;
}).filter(Boolean);
ok('자동 생성 — 주말 없음 · 월화 open6 · 수목금 8시간', bad4.length === 0,
  bad4.join(', ') + ' / ' + row4.map(function (id) { return S.shortName(id); }).join(' '));
ok('자동 생성 — 조건 위에 주 최소 시간 채움',
  S.staffStats({ staff: roster4, assign: asg4 }, wk).filter(function (x) { return x.name === '안솔'; })[0].hours >= 24,
  S.staffStats({ staff: roster4, assign: asg4 }, wk).filter(function (x) { return x.name === '안솔'; })[0].hours + 'h');
const v4 = S.validate({ staff: roster4, assign: asg4, needs: needs4 }, wk);
ok('자동 생성 — 불가 시프트 오류 0', v4.items.filter(function (it) { return it.type === 'unavailable'; }).length === 0,
  v4.items.filter(function (it) { return it.type === 'unavailable'; }).slice(0, 3).map(function (it) { return it.message; }).join(' / '));

/* 손으로 어긴 경우 validate가 잡아내는가 */
const manual = { staff: [ansol], assign: { '안솔': ['middle', 'open', 'close', 'close', 'close', 'off', 'off'] }, needs: needs4 };
const v5 = S.validate(manual, wk);
ok('검증 — 월요일 미들 배정을 오류로 잡음',
  v5.items.some(function (it) { return it.staff === '안솔' && /월요일은 오픈 6시간만/.test(it.message); }),
  v5.items.filter(function (it) { return it.staff === '안솔'; }).slice(0, 2).map(function (it) { return it.message; }).join(' / '));
const v6 = S.validate({ staff: [ansol], assign: { '안솔': ['open6', 'open', 'off', 'off', 'off', 'off', 'off'] }, needs: needs4 }, wk);
ok('검증 — 화요일 오픈(8시간) 배정도 오류로 잡음',
  v6.items.some(function (it) { return it.staff === '안솔' && /화요일은 오픈 6시간만/.test(it.message); }),
  v6.items.filter(function (it) { return it.staff === '안솔'; }).map(function (it) { return it.message; }).join(' / '));

console.log('\n' + (process.exitCode ? '일부 실패' : '전체 통과'));
