/* =====================================================================
   매장 설정 — 구조(템플릿·직급) + 실데이터 로더
   · 실데이터(직원 명단·실제 WWS 주간표·12월 목표)는 암호화 번들
     (data/encrypted-bundle.json)을 비밀번호로 풀어 window.STORE_DATA 로 넣는다.
     (내부 자료 · 공개 저장소에는 암호문만 올라간다)
   · 번들을 풀지 않은 상태(또는 data/store-data.js 가 없을 때)에는
     데모 설정(data/demo/store-demo.js)으로 동작한다.
   · 잠금 해제 시 MS.applyStoreData() 로 다시 계산한다.
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};

  /* 시프트 템플릿 — 실제 DWS 실근무표 기준 (start/end 24시간, brk 휴게 분) */
  MS.TEMPLATES = [
    { id: 'open', name: '오픈', start: '07:30', end: '17:00', brk: 90 },
    { id: 'open6', name: '오픈 6시간', start: '07:30', end: '14:30', brk: 60 },
    { id: 'open10', name: '10시 오픈', start: '10:00', end: '19:30', brk: 90 },
    { id: 'late9', name: '09시 오픈', start: '09:00', end: '18:00', brk: 60 },
    { id: 'spt4', name: '오전 4시간', short: '오전4', start: '09:00', end: '13:30', brk: 30 },
    { id: 'middle', name: '미들', start: '11:00', end: '20:30', brk: 90 },
    { id: 'middle6', name: '미들 6시간', start: '11:00', end: '18:00', brk: 60 },
    { id: 'close', name: '마감', start: '13:30', end: '23:00', brk: 90 },
    { id: 'close6', name: '마감 6시간', start: '16:00', end: '23:00', brk: 60 },
    { id: 'close4', name: '마감 4시간', start: '18:30', end: '23:00', brk: 30 },
    { id: 'night', name: '야간(재고조사)', start: '22:00', end: '07:00', brk: 90, overnight: true }
  ];

  MS.OFF_CODES = [
    { id: 'off', name: '휴무', short: '휴무', off: true },
    { id: 'annual', name: '연차', short: '연차', off: true },
    { id: 'daehu', name: '대휴', short: '대휴', off: true },
    { id: 'edu', name: '교육/OJT', short: '교육', off: true },
    { id: 'sick', name: '병가', short: '병가', off: true }
  ];

  MS.ROLE_HOURS = { SM: 40, FM: 40, MMC: 40, LD: 40, FV: 40, VM: 40, FT: 40, PT30: 30, PT20: 20, SPT: 20 };
  MS.MANAGER_ROLES = ['SM', 'FM', 'MMC', 'LD'];
  /* 매일 오픈·마감에 최소 1명 있어야 하는 책임자 (LD는 제외) */
  MS.DUTY_MANAGERS = ['SM', 'MMC', 'FM'];

  /* 데모/실데이터가 브라우저 저장소에서 섞이지 않도록 키를 나눈다 */
  MS.storeKey = function (base) {
    return MS.DATA_MODE === 'demo' ? base + '.demo' : base;
  };

  /* 실데이터 파일이 하나도 없을 때의 최소 동작 */
  var MINIMAL = {
    weekStart: '',
    staffRows: [
      ['직원A', 'SM', '', '', [3, 6], null, '데모', false],
      ['직원B', 'FM', '', '', [4, 0], null, '데모', false],
      ['직원C', 'FT', '', '', [], null, '데모', false],
      ['직원D', 'FT', '', '', [], null, '데모', false],
      ['직원E', 'PT30', '', '', [1, 3], null, '데모', false],
      ['직원F', 'PT20', '', '', [2, 5], null, '데모', false]
    ],
    needs: [
      { open: 9, middle: 2, close: 10 }, { open: 9, middle: 2, close: 11 },
      { open: 8, middle: 3, close: 10 }, { open: 9, middle: 2, close: 11 },
      { open: 10, middle: 1, close: 10 }, { open: 11, middle: 2, close: 10 },
      { open: 10, middle: 0, close: 14 }
    ],
    decTargets: {},
    defaultWeek: {}
  };

  /* 데이터 한 벌(STORE_DATA)로 직원·필요인원·목표를 다시 계산한다.
     잠금 해제 직후처럼 앱 초기화 전에 몇 번이든 호출할 수 있다. */
  MS.applyStoreData = function (D) {
    if (!D) D = MINIMAL;
    MS.STORE_DATA = D;
    MS.DATA_MODE = D.isDemo ? 'demo' : 'real';

    MS.STAFF = (D.staffRows || []).map(function (r, i) {
      return {
        id: 's' + i, name: r[0], role: r[1], empNo: r[2], hired: r[3],
        fixedOff: r[4] || [], onlyDays: r[5] || null, memo: r[6] || '', maoAllowed: !!r[7],
        targetHours: MS.ROLE_HOURS[r[1]] || 40,
        maxHours: (MS.ROLE_HOURS[r[1]] || 40) + 8,
        allowed: { open: true, middle: true, close: true },
        reqOff: []
      };
    });

    MS.NEEDS = (D.needs || []).slice();
    while (MS.NEEDS.length < 7) MS.NEEDS.push({ open: 8, middle: 2, close: 10 });
    MS.DEC_TARGETS = D.decTargets || {};
    MS.DEFAULT_WEEK = { start: D.weekStart || '', assign: D.defaultWeek || {} };
    /* 주차별 기본 실제값 — data 주차 키({assign:{이름:[7]}}) 또는 {날짜:{이름:[7]}} 둘 다 받는다 */
    MS.DEFAULT_WEEKS = {};
    var weeks = D.weeks || {};
    Object.keys(weeks).forEach(function (w) {
      var rec = weeks[w];
      if (!rec || typeof rec !== 'object') return;
      var assign = rec.assign || rec;
      if (!assign || !Object.keys(assign).length) return;
      MS.DEFAULT_WEEKS[w] = {
        start: w,
        assign: assign,
        targets: rec.assign ? (rec.targets || null) : null
      };
    });
    if (MS.DEFAULT_WEEK.start && MS.DEFAULT_WEEK.assign &&
      Object.keys(MS.DEFAULT_WEEK.assign).length && !MS.DEFAULT_WEEKS[MS.DEFAULT_WEEK.start]) {
      MS.DEFAULT_WEEKS[MS.DEFAULT_WEEK.start] = MS.DEFAULT_WEEK;
    }
    return D;
  };

  MS.applyStoreData(global.STORE_DATA);
})(typeof window !== 'undefined' ? window : globalThis);
