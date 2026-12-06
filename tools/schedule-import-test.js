/* WWS 불러오기 · + 여러 명 추가 · 인시매상고 테스트
   - WWS 시트(여러 탭 포함) 파서: 직원·고정휴무·요일별 시프트·매출목표
   - 붙여넣기(탭/공백 구분) 파서
   - VM·FV·SPT 제외 인시와 인시매상고 계산
   공개 저장소용 — 실데이터가 아닌 데모 이름만 사용한다. */
const path = require('path');
global.window = global;
const root = path.join(__dirname, '..');
require(path.join(root, 'js/engine.js'));
require(path.join(root, 'js/store-config.js'));
require(path.join(root, 'js/schedule-logic.js'));
const XLSX = require(path.join(root, 'vendor/xlsx.full.min.js'));
const S = MS.Sched;

function ok(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) process.exitCode = 1;
}
function eqList(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

/* ---------- 1207 시트 구조를 흉내 낸 표 ---------- */
const TARGETS = [28000000, 27000000, 29000000, 26000000, 32000000, 45000000, 39000000];
const DAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'];

function makeSheet(title, people, weekLine) {
  const rows = [];
  const row = () => { const r = []; rows.push(r); return r; };
  const set = (r, col, v) => { while (r.length <= col) r.push(''); r[col] = v; };

  const r0 = row(); set(r0, 1, title);
  const r1 = row(); set(r1, 1, weekLine);
  const r2 = row(); set(r2, 1, '매출목표');
  TARGETS.forEach((v, i) => set(r2, 17 + i * 5, '₩' + v.toLocaleString('en-US')));
  set(r2, 17 + 7 * 5, '₩' + TARGETS.reduce((a, b) => a + b, 0).toLocaleString('en-US'));
  row(); // 인시매상고 등 요약 행 자리

  const head = row();
  set(head, 1, '사번'); set(head, 2, '입사일'); set(head, 4, '고정휴무 (RQ, 금주변동사항 등 업데이트)');
  set(head, 5, '직급'); set(head, 6, '이름'); set(head, 7, '요청불가');
  DAY_LABELS.forEach((d, i) => set(head, 8 + i, d));
  set(head, 15, '연근');
  DAY_LABELS.forEach((d, i) => {
    const b = 17 + i * 5;
    set(head, b, '출근'); set(head, b + 1, '퇴근'); set(head, b + 2, '휴게');
    set(head, b + 3, '구분'); set(head, b + 4, '시간');
  });

  people.forEach((p) => {
    const r = row();
    set(r, 1, p.empNo || ''); set(r, 2, p.hired || ''); set(r, 4, p.fixed || '');
    set(r, 5, p.role); set(r, 6, p.name); set(r, 7, p.req || '');
    (p.days || []).forEach((v, i) => { if (v != null) set(r, 8 + i, v); });
    (p.detail || []).forEach((d, i) => {
      if (!d) return;
      const b = 17 + i * 5;
      set(r, b, d.s); set(r, b + 1, d.e); set(r, b + 2, d.br);
      set(r, b + 3, d.kind || ''); set(r, b + 4, d.h);
    });
  });
  return rows;
}

const PEOPLE = [
  {
    name: '김하늘', role: 'SM', empNo: 'DEMO001', hired: '2025-03-02', fixed: '수토',
    days: ['07:30', '07:30', 'OFF', '07:30', '07:30', 'OFF', '07:30'],
    detail: [null, { s: '07:30', e: '14:30', br: '01:00', kind: '고정', h: '06:00' }]
  },
  { name: '이도윤', role: 'FM', empNo: 'DEMO002', hired: '2025-04-14', fixed: '목일', days: ['OFF', '13:30', '13:30', 'OFF', '13:30', '13:30', 'OFF'] },
  {
    name: '문채원', role: 'MMC', empNo: 'DEMO003', hired: '2026-01-05', req: '12/14',
    fixed: '없음, 마오가능(건대입구) / 스탁리더 > 수일/월금 고정',
    days: ['13:30', 'OFF', '13:30', '13:30', '13:30', '13:30', 'OFF']
  },
  { name: '윤서영', role: 'PT30', empNo: 'DEMO007', hired: '2025-11-03', fixed: '월수토 고정 휴무', days: ['OFF', 'OFF', 'OFF', '13:30', '13:30', 'OFF', '18:30'] },
  { name: '서지안', role: 'PT20', empNo: 'DEMO011', hired: '2026-04-22', fixed: '금토일만 가능', days: ['OFF', 'OFF', 'OFF', 'OFF', '18:30', '13:30', '18:30'] },
  { name: '오건우', role: 'PT20', empNo: 'DEMO010', hired: '2025-12-01', fixed: '일요일 수업으로 고정 휴무', days: ['OFF', 'OFF', 'OFF', 'OFF', 'OFF', 'OFF', 'OFF'] },
  { name: '임태호', role: 'VM', empNo: 'DEMO008', hired: '2026-03-16', fixed: '', days: ['07:30', 'OFF', '07:30', '07:30', '07:30', 'OFF', '07:30'] },
  { name: '한유진', role: 'SPT', empNo: 'DEMO009', hired: '2026-05-07', fixed: '수목금 4시 이후/ 그 외 가능', days: ['09:00', '09:00', '09:00', '09:00', '09:00', 'OFF', 'OFF'] }
];

const ROWS = makeSheet('12월 07일 주 WWS', PEOPLE, '2026. 12. 07 ~ 2026. 12. 13');
const OLD_ROWS = makeSheet('11월 30일 주 WWS', PEOPLE.slice(0, 2), '2026. 11. 30 ~ 2026. 12. 06');

/* ================= 1. WWS 시트 파서 ================= */
console.log('— WWS 시트 파서');
const parsed = S.parseWWSTable(ROWS, { year: 2026 });
ok('헤더 인식', parsed.headerRow === 4, parsed.headerRow);
ok('주차 인식', parsed.weekStart === '2026-12-07', parsed.weekStart);
ok('직원 8명', parsed.staff.length === 8, parsed.staff.length);
ok('목표 매출 7일', eqList(S.datesOf(parsed.weekStart).map((d) => parsed.targets[d]), TARGETS),
  JSON.stringify(parsed.targets));

const byName = {};
parsed.staff.forEach((s) => { byName[s.name] = s; });
ok('사번·입사일', byName['김하늘'].empNo === 'DEMO001' && byName['김하늘'].hired === '2025-03-02',
  byName['김하늘'].empNo + ' / ' + byName['김하늘'].hired);
ok('직급 정규화', byName['윤서영'].role === 'PT30' && byName['한유진'].role === 'SPT',
  byName['윤서영'].role + '/' + byName['한유진'].role);
ok("'수토' → 고정휴무 수·토", eqList(byName['김하늘'].fixedOff, [3, 6]), JSON.stringify(byName['김하늘'].fixedOff));
ok("'목일' → 고정휴무 목·일", eqList(byName['이도윤'].fixedOff, [4, 0]), JSON.stringify(byName['이도윤'].fixedOff));
ok("'월수토 고정 휴무' → 월·수·토", eqList(byName['윤서영'].fixedOff, [1, 3, 6]), JSON.stringify(byName['윤서영'].fixedOff));
ok("'일요일 수업으로 고정 휴무' → 일만", eqList(byName['오건우'].fixedOff, [0]), JSON.stringify(byName['오건우'].fixedOff));
ok("'금토일만 가능' → 가능 요일", eqList(byName['서지안'].onlyDays, [5, 6, 0]), JSON.stringify(byName['서지안'].onlyDays));
ok('스탁리더 업무 메모는 요일 제약 아님', eqList(byName['문채원'].fixedOff, []) && !byName['문채원'].onlyDays,
  JSON.stringify(byName['문채원'].fixedOff) + ' / ' + JSON.stringify(byName['문채원'].onlyDays));
ok('마오가능 → maoAllowed', byName['문채원'].maoAllowed === true);
ok('요청불가 12/14', eqList(byName['문채원'].reqOff, ['2026-12-14']), JSON.stringify(byName['문채원'].reqOff));

const days = (n) => parsed.shifts[n] || [];
ok('요일 시프트 — 오픈/OFF', days('김하늘').join(',') === 'open,open6,off,open,open,off,open', days('김하늘').join(','));
ok('상세 시간 힌트로 6시간 오픈', days('김하늘')[1] === 'open6', days('김하늘')[1]);
ok('마감 4시간 매칭', days('서지안').filter((x) => x === 'close4').length === 2, days('서지안').join(','));
ok('주간 목표시간 = 실제 배치 시간', byName['김하늘'].targetHours === 38, byName['김하늘'].targetHours);

/* 간단 명단 표(이름·직급·고정휴무만) */
const SIMPLE = [
  ['이름', '직급', '고정휴무'],
  ['김하늘', 'SM', '수토'],
  ['서지안', 'PT20', '금토일만 가능']
];
const simple = S.parseWWSTable(SIMPLE, { year: 2026 });
ok('단순 명단 표 지원', simple.staff.length === 2 && eqList(simple.staff[0].fixedOff, [3, 6]),
  simple.staff.length + '명 / ' + JSON.stringify(simple.staff[0].fixedOff));
ok('단순 명단 주차 없음', simple.weekStart === '', simple.weekStart);

/* 여러 탭 → 최신 주차 */
console.log('— 여러 시트 선택');
const picked = S.pickWWSSheet([{ name: '1207', rows: ROWS }, { name: '1130', rows: OLD_ROWS }]);
ok('최신 주차 탭 선택', picked && picked.name === '1207' && picked.parsed.weekStart === '2026-12-07',
  picked && picked.name + ' / ' + picked.parsed.weekStart);
ok('다른 탭 목록', picked && picked.otherSheets.indexOf('1130') >= 0, JSON.stringify(picked && picked.otherSheets));
const picked2 = S.pickWWSSheet([{ name: '1130', rows: OLD_ROWS }, { name: '1207', rows: ROWS }]);
ok('탭 순서와 무관하게 최신', picked2 && picked2.name === '1207', picked2 && picked2.name);
ok('WWS 아닌 시트는 제외', S.pickWWSSheet([{ name: '메모', rows: [['안내'], ['없음']] }]) === null);

/* XLSX 파일 경로 (브라우저 업로드와 동일) */
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(OLD_ROWS), '1130');
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ROWS), '1207');
const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
const wb2 = XLSX.read(new Uint8Array(buf), { type: 'array' });
const sheets = wb2.SheetNames.map((n) => ({
  name: n,
  rows: XLSX.utils.sheet_to_json(wb2.Sheets[n], { header: 1, raw: true, defval: '', blankrows: true })
}));
const xp = S.pickWWSSheet(sheets, { year: 2026 });
ok('XLSX 업로드 경로', xp && xp.name === '1207' && xp.parsed.staff.length === 8,
  xp && xp.name + ' / ' + (xp && xp.parsed.staff.length) + '명');
ok('XLSX 매출목표', xp && xp.parsed.targets['2026-12-12'] === 45000000, xp && xp.parsed.targets['2026-12-12']);

/* ================= 2. 붙여넣기 ================= */
console.log('— 붙여넣기 파서');
const pasteTab = [
  '사번\t입사일\t퇴사일\t고정휴무\t직급\t이름\t요청불가',
  'DEMO001\t2025-03-02\t\t수토\tSM\t김하늘\t12/14',
  'DEMO007\t2025-11-03\t\t월수토 고정 휴무\tPT30\t윤서영\t'
].join('\n');
const pt1 = S.parseStaffPaste(pasteTab, { year: 2026 });
ok('탭 구분 · 헤더 제외', pt1.staff.length === 2, pt1.staff.length + '명');
ok('탭 구분 — 직급·사번·요청불가', pt1.staff[0].role === 'SM' && pt1.staff[0].empNo === 'DEMO001' &&
  eqList(pt1.staff[0].reqOff, ['2026-12-14']),
  [pt1.staff[0].role, pt1.staff[0].empNo, JSON.stringify(pt1.staff[0].reqOff)].join(' / '));
ok('탭 구분 — 고정휴무 해석', eqList(pt1.staff[1].fixedOff, [1, 3, 6]), JSON.stringify(pt1.staff[1].fixedOff));

const pt2 = S.parseStaffPaste('김하늘 SM\n윤서영 PT30 월수토 고정 휴무\n서지안 PT20 금토일만 가능', { year: 2026 });
ok('공백 구분 3명', pt2.staff.length === 3, pt2.staff.length + '명');
ok('공백 구분 — 이름·직급', pt2.staff[0].name === '김하늘' && pt2.staff[0].role === 'SM',
  pt2.staff[0].name + ' / ' + pt2.staff[0].role);
ok('공백 구분 — 가능 요일', eqList(pt2.staff[2].onlyDays, [5, 6, 0]), JSON.stringify(pt2.staff[2].onlyDays));
ok('이름 없는 줄은 오류로', S.parseStaffPaste('PT30 월수토 고정 휴무').errors.length === 1);

const merged = S.mergeStaffList([S.makeStaff({ name: '김하늘', role: 'SM' })], pt1.staff, 'merge');
ok('이름 기준 병합', merged.added.length === 1 && merged.updated.length === 1,
  'added ' + merged.added.join(',') + ' / updated ' + merged.updated.join(','));
ok('병합 시 조건 갱신', eqList(merged.staff[0].fixedOff, [3, 6]), JSON.stringify(merged.staff[0].fixedOff));

/* ================= 3. 인시매상고 ================= */
console.log('— 인시매상고 (VM·FV·SPT 제외)');
const staff = [
  S.makeStaff({ name: '직원1', role: 'FT' }),
  S.makeStaff({ name: '직원2', role: 'VM' }),
  S.makeStaff({ name: '직원3', role: 'FV' }),
  S.makeStaff({ name: '직원4', role: 'SPT' }),
  S.makeStaff({ name: '직원5', role: 'PT20' })
];
const assign = {
  '직원1': ['open', 'off', 'off', 'off', 'off', 'open', 'off'],
  '직원2': ['open', 'off', 'off', 'off', 'off', 'off', 'off'],
  '직원3': ['close', 'off', 'off', 'off', 'off', 'off', 'off'],
  '직원4': ['close4', 'off', 'off', 'off', 'off', 'off', 'off'],
  '직원5': ['off', 'off', 'off', 'off', 'off', 'off', 'off']
};
const targets = { '2026-12-07': 1200000, '2026-12-12': 5600000 };
const perf = S.performance({ staff: staff, assign: assign }, '2026-12-07', targets);
const mon = perf.days[0], sat = perf.days[5];
ok('평일 제외 후 인시 (FT 8h만)', mon.hoursNet === 8, mon.hoursNet);
ok('VM·FV·SPT 인시 분리', mon.excludedHours === 20, mon.excludedHours);
ok('전체 인시 = 제외 + 잔여', mon.hoursAll === 28, mon.hoursAll);
ok('평일 인시매상고 = 목표 ÷ 제외 후 인시', Math.round(mon.hourly) === 150000, Math.round(mon.hourly));
ok('평일 기준 17~19만 → 낮음', mon.status === 'low', mon.status);
ok('주말 인시매상고', Math.round(sat.hourly) === 700000, Math.round(sat.hourly));
ok('주말 기준 25~28만 → 높음', sat.status === 'high', sat.status);
ok('목표 없는 날은 계산 안 함', perf.days[2].hourly === null && perf.days[2].status === 'none');
ok('주간 합계', perf.total.target === 6800000 && perf.total.hoursNet === 16 &&
  Math.round(perf.total.hourly) === 425000, JSON.stringify(perf.total));

const band = S.performance({ staff: staff, assign: { '직원1': ['open', 'off', 'off', 'off', 'off', 'off', 'off'] } },
  '2026-12-07', { '2026-12-07': 1440000 });
ok('평일 적정 구간', band.days[0].status === 'ok', Math.round(band.days[0].hourly) + ' / ' + band.days[0].status);

/* ================= 4. WWS 불러오기 — 수기 설정 보존 ================= */
console.log('— WWS 불러오기: 매출목표·명단만 반영, 수기 설정 유지');
const manual = [
  S.makeStaff({
    name: '김하늘', role: 'SM', empNo: 'DEMO001',
    allowed: { open: true, middle: false, close: false },
    fixedOff: [1], reqOff: ['2026-12-14'], targetHours: 32, maxHours: 44,
    memo: '내가 적은 메모', noCloseByDay: { 0: true }, minStartByDay: { 4: 960 }, maoAllowed: true,
    dayKinds: { 1: { kinds: ['open'], len: 6 } }
  }),
  S.makeStaff({ name: '이다윤', role: 'FM', empNo: 'DEMO002', targetHours: 24, maxHours: 36, onlyDays: [1, 2, 3] }),
  S.makeStaff({ name: '옛직원', role: 'PT20', empNo: 'DEMO999', targetHours: 16, maxHours: 24 })
];
const state4 = {
  weekStart: '2026-11-30',
  staff: manual,
  weeks: {
    '2026-11-30': {
      '김하늘': ['open', 'open', 'off', 'open', 'open', 'off', 'open'],
      '이다윤': ['close', 'off', 'off', 'close', 'off', 'off', 'off'],
      '옛직원': ['close4', 'off', 'off', 'off', 'off', 'off', 'off']
    }
  },
  needs: [],
  targets: { '2026-11-30': 1000000 },
  // 사용자가 고친 템플릿(오픈 시작 07:00 · 야간 삭제) — 불러오기가 덮어쓰면 안 된다
  templates: MS.TEMPLATES.filter((t) => t.id !== 'night')
    .map((t) => Object.assign({}, t, t.id === 'open' ? { start: '07:00' } : {}))
};
const imp = S.applyWwsImport(state4, S.parseWWSTable(ROWS, { year: 2026 }));
const find4 = (n) => state4.staff.filter((s) => s.name === n)[0];
const hayul = find4('김하늘');
ok('기존 직원 유지 + 신규만 추가', imp.added.length === 6 && imp.kept.length === 2 && state4.staff.length === 9,
  'added ' + imp.added.length + ' / kept ' + imp.kept.length + ' / 전체 ' + state4.staff.length);
ok('가능 시프트(오픈만) 유지', hayul.allowed.open === true && hayul.allowed.middle === false && hayul.allowed.close === false,
  JSON.stringify(hayul.allowed));
ok('고정휴무 유지 (파일의 수·토로 덮지 않음)', eqList(hayul.fixedOff, [1]), JSON.stringify(hayul.fixedOff));
ok('희망휴무 유지', hayul.reqOff.indexOf('2026-12-14') >= 0, JSON.stringify(hayul.reqOff));
ok('주 최소 근무시간 유지 (파일 38h로 덮지 않음)', hayul.targetHours === 32, hayul.targetHours);
ok('주 최대 근무시간 유지', hayul.maxHours === 44, hayul.maxHours);
ok('메모 · 마감 불가 · 시작 시각 조건 유지',
  hayul.memo === '내가 적은 메모' && hayul.noCloseByDay[0] === true && hayul.minStartByDay[4] === 960 && hayul.maoAllowed === true,
  hayul.memo + ' / ' + JSON.stringify(hayul.noCloseByDay) + ' / ' + JSON.stringify(hayul.minStartByDay));
ok('요일별 시프트 조건(월 오픈 6시간) 유지',
  hayul.dayKinds[1] && hayul.dayKinds[1].len === 6 && hayul.dayKinds[1].kinds.join(',') === 'open',
  JSON.stringify(hayul.dayKinds));
ok('명단 정보(사번·입사일)는 파일 값 반영', hayul.empNo === 'DEMO001' && hayul.hired === '2025-03-02',
  hayul.empNo + ' / ' + hayul.hired);
const doyun = find4('이도윤');
ok('사번으로 짝지어 이름 갱신', doyun && !find4('이다윤') && imp.renamed.length === 1,
  imp.renamed.map((r) => r.from + '→' + r.to).join(','));
ok('이름이 바뀌어도 조건·시간 유지', doyun.targetHours === 24 && doyun.maxHours === 36 && eqList(doyun.onlyDays, [1, 2, 3]),
  doyun.targetHours + 'h / max ' + doyun.maxHours + ' / ' + JSON.stringify(doyun.onlyDays));
ok('이름이 바뀌면 지난 주 배정도 따라감',
  !!state4.weeks['2026-11-30']['이도윤'] && !state4.weeks['2026-11-30']['이다윤'],
  JSON.stringify(Object.keys(state4.weeks['2026-11-30'])));
const absent = find4('옛직원');
ok('파일에 없는 직원은 지우지 않음', !!absent && absent.targetHours === 16 && absent.maxHours === 24, imp.absent.join(','));
ok('파일에 없는 직원의 배정도 유지', eqList(state4.weeks['2026-11-30']['옛직원'], ['close4', 'off', 'off', 'off', 'off', 'off', 'off']),
  JSON.stringify(state4.weeks['2026-11-30']['옛직원']));
ok('매출 목표 반영', state4.targets['2026-12-07'] === 28000000 && state4.targets['2026-12-12'] === 45000000 &&
  state4.targets['2026-11-30'] === 1000000, JSON.stringify(state4.targets));
ok('불러온 주로 이동', state4.weekStart === '2026-12-07' && imp.week === '2026-12-07', state4.weekStart);
ok('이번 주 배정은 파일 값', eqList(state4.weeks['2026-12-07']['김하늘'], ['open', 'open6', 'off', 'open', 'open', 'off', 'open']),
  (state4.weeks['2026-12-07']['김하늘'] || []).join(','));
ok('신규 직원은 파일 기본값', eqList((find4('윤서영') || {}).fixedOff, [1, 3, 6]) && find4('윤서영').targetHours > 0,
  JSON.stringify((find4('윤서영') || {}).fixedOff) + ' / ' + (find4('윤서영') || {}).targetHours + 'h');
const shapes = S.parseWWSTable([['이름', '직급', '고정휴무'], ['김하늘', 'PT30', '주말 불가 / 월화 오픈 6시간만 / 수목금 8시간']], { year: 2026 });
ok('불러오기 — 메모의 요일별 시프트 조건도 읽음',
  shapes.staff[0].dayKinds[1].len === 6 && shapes.staff[0].dayKinds[2].len === 6 &&
  (shapes.staff[0].dayKinds[3].kinds.length === 0 || shapes.staff[0].dayKinds[3].kinds.length === 3) &&
  shapes.staff[0].dayKinds[3].len === 8 && shapes.staff[0].dayKinds[5].len === 8 &&
  eqList(shapes.staff[0].fixedOff.slice().sort(), [0, 6]),
  JSON.stringify(shapes.staff[0].dayKinds) + ' / ' + JSON.stringify(shapes.staff[0].fixedOff));
const tplOpen = state4.templates.filter((t) => t.id === 'open')[0];
ok('수기로 고친 템플릿은 유지', tplOpen && tplOpen.start === '07:00', tplOpen && tplOpen.start);
ok('빠진 기본 템플릿만 보충', imp.templatesAdded === 1 && !!state4.templates.filter((t) => t.id === 'night')[0],
  '추가 ' + imp.templatesAdded);

/* 같은 이름을 다시 불러와도 수기 설정은 그대로 */
const again = S.applyWwsImport(state4, S.parseWWSTable(ROWS, { year: 2026 }));
ok('두 번 불러와도 주 최소 시간 32h 그대로', find4('김하늘').targetHours === 32 && again.added.length === 0,
  find4('김하늘').targetHours + 'h / 신규 ' + again.added.length);

/* 붙여넣기(여러 명 추가)에서도 이름·직급만 적힌 줄은 조건을 지우지 않는다 */
const bare = S.mergeStaffList(
  [S.makeStaff({ name: '김하늘', role: 'SM', allowed: { open: true, middle: false, close: false }, fixedOff: [1], targetHours: 32 })],
  [S.makeStaff({ name: '김하늘', role: 'SM' })], 'merge');
ok('이름·직급만 붙여넣으면 조건 유지',
  bare.staff[0].allowed.middle === false && eqList(bare.staff[0].fixedOff, [1]) && bare.staff[0].targetHours === 32,
  JSON.stringify(bare.staff[0].allowed) + ' / ' + JSON.stringify(bare.staff[0].fixedOff));

console.log('\n' + (process.exitCode ? '일부 실패' : '전체 통과'));
