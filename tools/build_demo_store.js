/* 공개용 데모 데이터 생성기 (node) */
const fs = require('fs');
const path = require('path').join(__dirname, '..');

global.window = global;

// 1) 데모 직원 12명
const staffRows = [
  ['김하늘', 'SM', 'DEMO001', '2025-03-02', [3, 6], null, '데모 매장', false],
  ['이도윤', 'FM', 'DEMO002', '2025-04-14', [4, 0], null, '데모 매장', false],
  ['박서준', 'MMC', 'DEMO003', '2026-01-05', [2, 6], null, '데모 매장', false],
  ['최지우', 'FT', 'DEMO004', '2025-08-01', [], null, '', false],
  ['정민재', 'FT', 'DEMO005', '2025-09-10', [], null, '', false],
  ['강예린', 'FT', 'DEMO006', '2026-02-20', [], null, '', false],
  ['윤서영', 'PT30', 'DEMO007', '2025-11-03', [1, 3, 6], null, '월수토 고정 휴무', false],
  ['임태호', 'PT30', 'DEMO008', '2026-03-16', [], null, '', false],
  ['한유진', 'PT30', 'DEMO009', '2026-05-07', [], null, '', false],
  ['오건우', 'PT20', 'DEMO010', '2025-12-01', [3], null, '수요일 불가', false],
  ['서지안', 'PT20', 'DEMO011', '2026-04-22', [], [5, 6, 0], '금토일 가능', false],
  ['문채원', 'PT20', 'DEMO012', '2026-06-15', [1, 4], null, '', false]
];

const needs = [
  { open: 9, middle: 2, close: 10 },
  { open: 9, middle: 2, close: 11 },
  { open: 8, middle: 3, close: 10 },
  { open: 9, middle: 2, close: 11 },
  { open: 10, middle: 1, close: 10 },
  { open: 11, middle: 2, close: 10 },
  { open: 10, middle: 0, close: 14 }
];

global.STORE_DATA = {
  weekStart: '2026-11-30',
  staffRows: staffRows,
  needs: needs,
  decTargets: {
    '2026-12-01': 35000000, '2026-12-02': 38000000, '2026-12-03': 30000000,
    '2026-12-04': 36000000, '2026-12-05': 47000000, '2026-12-06': 40000000
  },
  defaultWeek: {}
};

require(path + '/js/engine.js');
require(path + '/js/store-config.js');
require(path + '/js/schedule-logic.js');

const st = MS.Sched.defaultState();
st.weekStart = '2026-11-30';
// 목표 인원이 12명 데모 규모에 맞게 조정
st.needs = [
  { open: 2, middle: 0, close: 3 }, { open: 2, middle: 0, close: 4 },
  { open: 2, middle: 0, close: 4 }, { open: 2, middle: 0, close: 4 },
  { open: 2, middle: 0, close: 4 }, { open: 2, middle: 0, close: 5 },
  { open: 2, middle: 0, close: 4 }
];
let assign = null, bestErr = 99;
for (let attempt = 0; attempt < 60; attempt++) {
  const cand = MS.Sched.autoGenerate(st, '2026-11-30');
  const chk = MS.Sched.validate({ staff: st.staff, assign: cand, needs: st.needs }, '2026-11-30');
  if (chk.counts.error < bestErr) { bestErr = chk.counts.error; assign = cand; }
  if (chk.counts.error === 0) break;
}

const out = [];
out.push('/* 데모 매장 설정 — 공개 배포용. 실데이터가 없을 때만 사용됩니다. */');
out.push('window.STORE_DATA = window.STORE_DATA || {');
out.push("  weekStart: '2026-11-30',");
out.push('  isDemo: true,');
out.push('  staffRows: [');
staffRows.forEach(function (r) {
  out.push("    ['" + r[0] + "','" + r[1] + "','" + r[2] + "','" + r[3] + "',[" + r[4].join(',') + '],' +
    (r[5] ? '[' + r[5].join(',') + ']' : 'null') + ",'" + r[6] + "'," + r[7] + '],');
});
out.push('  ],');
out.push('  needs: [');
st.needs.forEach(function (n) {
  out.push('    { open: ' + n.open + ', middle: ' + n.middle + ', close: ' + n.close + ' },');
});
out.push('  ],');
out.push('  decTargets: {');
out.push("    '2026-12-01': 35000000, '2026-12-02': 38000000, '2026-12-03': 30000000,");
out.push("    '2026-12-04': 36000000, '2026-12-05': 47000000, '2026-12-06': 40000000");
out.push('  },');
out.push('  defaultWeek: {');
Object.keys(assign).forEach(function (name) {
  out.push("    '" + name + "': ['" + assign[name].join("','") + "'],");
});
out.push('  }');
out.push('};');

fs.mkdirSync(path + '/data/demo', { recursive: true });
fs.writeFileSync(path + '/data/demo/store-demo.js', out.join('\n') + '\n', 'utf8');
console.log('store-demo.js', out.join('\n').length, 'bytes');

const v = MS.Sched.validate({ staff: st.staff, assign: assign, needs: st.needs }, '2026-11-30');
console.log('demo week errors', v.counts.error, 'mao', v.counts.mao);
