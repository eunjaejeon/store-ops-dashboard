/* =====================================================================
   성수이로 STORE OPS — 스케줄 엔진 (WWS/DWS)
   순수 로직만 담는다. DOM 없이 Node에서 검증 가능.
   · 마오(마감 → 다음날 오픈) 차단/경고
   · 고정휴무 · 희망휴무 충돌
   · 일별 필요 인원 대비 인원 부족
   · 주 최대 근무시간 / 연속근무
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var S = MS.Sched = {};

  var WD = ['일', '월', '화', '수', '목', '금', '토'];

  /* ---------- 기본 유틸 ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  S.pad2 = pad2;

  S.toKey = function (d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  S.parseKey = function (k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
  S.addDays = function (k, n) { var d = S.parseKey(k); d.setDate(d.getDate() + n); return S.toKey(d); };
  var DOW_CACHE = {};
  S.dowOf = function (k) {
    var v = DOW_CACHE[k];
    if (v != null) return v;
    v = S.parseKey(k).getDay();
    DOW_CACHE[k] = v;
    return v;
  };
  S.weekStartOf = function (k) {
    var d = S.parseKey(k);
    var diff = (d.getDay() + 6) % 7; // 월요일 시작
    d.setDate(d.getDate() - diff);
    return S.toKey(d);
  };
  S.datesOf = function (weekStart) {
    var out = [];
    for (var i = 0; i < 7; i++) out.push(S.addDays(weekStart, i));
    return out;
  };
  S.label = function (k) { return (S.parseKey(k).getMonth() + 1) + '/' + S.parseKey(k).getDate(); };

  /* ---------- 시프트 ---------- */
  S.tpl = function (id) {
    var list = MS.TEMPLATES || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  };
  S.offCode = function (id) {
    var list = MS.OFF_CODES || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  };
  S.isOff = function (id) {
    if (!id) return true;
    if (S.offCode(id)) return true;
    return !S.tpl(id);
  };
  S.minutesOf = function (t) {
    var p = String(t).split(':');
    return (+p[0]) * 60 + (+(p[1] || 0));
  };
  S.hours = function (id) {
    var t = S.tpl(id);
    if (!t) return 0;
    var a = S.minutesOf(t.start), b = S.minutesOf(t.end);
    if (t.overnight || b <= a) b += 1440;
    return Math.max(0, (b - a - (t.brk || 0)) / 60);
  };
  S.kindOf = function (id) {
    if (S.isOff(id)) return 'off';
    if (id === 'spt4') return 'open';   // 오전 4시간 — 오픈 계열로 집계
    if (/open/.test(id)) return 'open';
    if (/close|night/.test(id)) return 'close';
    if (/middle|late/.test(id)) return 'middle';
    return 'middle';
  };
  S.shortName = function (id) {
    var t = S.tpl(id);
    if (t) return t.short || t.name;
    var o = S.offCode(id);
    return o ? o.short : '—';
  };

  /* ---------- 상태 ---------- */
  S.blankRow = function () { return ['', '', '', '', '', '', '']; };

  S.defaultState = function () {
    var staff = (MS.STAFF || []).map(function (s) {
      var c = JSON.parse(JSON.stringify(s));
      c.pref = { open: 0, middle: 0, close: 0 };
      c.history = { open: 0, middle: 0, close: 0 };
      // 메모에 적어 둔 시간대·마감 조건도 함께 읽는다 (없는 항목만 채움)
      var memoCond = S.parseConditionText(c.memo || '');
      if (!c.minStartByDay || !Object.keys(c.minStartByDay).length) c.minStartByDay = memoCond.minStartByDay || {};
      if (!c.noCloseByDay || !Object.keys(c.noCloseByDay).length) c.noCloseByDay = memoCond.noCloseByDay || {};
      if (!c.dayKinds || !Object.keys(c.dayKinds).length) c.dayKinds = memoCond.dayKinds || {};
      return c;
    });
    var assign = {};
    var dw = MS.DEFAULT_WEEK || { start: '', assign: {} };
    staff.forEach(function (s) {
      var row = dw.assign[s.name];
      assign[s.name] = row ? row.slice(0, 7) : S.blankRow();
      while (assign[s.name].length < 7) assign[s.name].push('');
      // 이력(선호 시프트) 계산
      var realHours = 0;
      assign[s.name].forEach(function (id) {
        var k = S.kindOf(id);
        if (k !== 'off') s.history[k]++;
        if (!S.isOff(id)) realHours += S.hours(id);
      });
      ['open', 'middle', 'close'].forEach(function (k) { s.pref[k] = s.history[k]; });
      // 실제 WWS 주간 근무시간을 기본 '최소' 시간으로 사용 (자료가 있는 직원만)
      // 풀타이머는 계약 40시간보다 낮추지 않는다
      if (realHours > 0) {
        var rh = Math.round(realHours);
        if (S.isFullRole(s.role)) rh = Math.max(rh, (MS.ROLE_HOURS && MS.ROLE_HOURS[s.role]) || 40);
        s.targetHours = rh;
        s.maxHours = s.targetHours + 8;
      }
    });
    return {
      weekStart: (MS.DEFAULT_WEEK && MS.DEFAULT_WEEK.start) || S.weekStartOf(S.toKey(new Date())),
      staff: staff,
      assign: assign,
      needs: JSON.parse(JSON.stringify(MS.NEEDS || [])),
      templates: JSON.parse(JSON.stringify(MS.TEMPLATES || []))
    };
  };

  /* ---------- 집계 ---------- */
  S.dayStats = function (state, weekStart) {
    var dates = S.datesOf(weekStart);
    var DM = (MS.DUTY_MANAGERS || ['SM', 'MMC', 'FM']);
    return dates.map(function (date, i) {
      var st = { date: date, dow: S.dowOf(date), open: 0, middle: 0, close: 0, total: 0, hours: 0, byShift: {}, mgrOpen: 0, mgrClose: 0 };
      state.staff.forEach(function (s) {
        var id = (state.assign[s.name] || [])[i];
        if (S.isOff(id)) return;
        var k = S.kindOf(id);
        st[k]++;
        st.total++;
        st.byShift[id] = (st.byShift[id] || 0) + 1;
        st.hours += S.hours(id);
        if (DM.indexOf(String(s.role || '').toUpperCase()) >= 0) {
          if (k === 'open') st.mgrOpen++;
          else if (k === 'close') st.mgrClose++;
        }
      });
      return st;
    });
  };

  S.staffStats = function (state, weekStart) {
    var dates = S.datesOf(weekStart);
    return state.staff.map(function (s) {
      var row = state.assign[s.name] || [];
      var hours = 0, days = 0, shifts = [];
      row.forEach(function (id, i) {
        if (S.isOff(id)) return;
        hours += S.hours(id); days++;
        shifts.push({ date: dates[i], id: id });
      });
      return { name: s.name, role: s.role, hours: hours, days: days, shifts: shifts };
    });
  };

  /* ---------- 검증 ---------- */
  S.validate = function (state, weekStart) {
    var dates = S.datesOf(weekStart);
    var items = [];
    var dayStats = S.dayStats(state, weekStart);
    var staffStats = {};

    state.staff.forEach(function (s) {
      var row = state.assign[s.name] || [];
      var total = 0, worked = 0, streak = 0, maxStreak = 0;

      row.forEach(function (id, i) {
        var date = dates[i], dow = S.dowOf(date);
        var off = S.isOff(id);

        // 고정휴무
        if (!off && s.fixedOff && s.fixedOff.indexOf(dow) >= 0) {
          items.push({
            type: 'fixed', severity: 'error', date: date, dayIdx: i, staff: s.name, shift: id,
            message: s.name + ' · ' + WD[dow] + '요일은 고정휴무인데 ' + S.shortName(id) + ' 근무가 배정됨'
          });
        }
        // 가능 요일 아님
        if (!off && s.onlyDays && s.onlyDays.length && s.onlyDays.indexOf(dow) < 0) {
          items.push({
            type: 'unavailable', severity: 'error', date: date, dayIdx: i, staff: s.name, shift: id,
            message: s.name + ' · ' + WD[dow] + '요일 근무 불가 직원(' + (s.memo || '가능 요일 제한') + ')'
          });
        }
        // 희망휴무
        if (!off && s.reqOff && s.reqOff.indexOf(date) >= 0) {
          items.push({
            type: 'req', severity: 'error', date: date, dayIdx: i, staff: s.name, shift: id,
            message: s.name + ' · ' + S.label(date) + ' 희망휴무와 근무가 충돌'
          });
        }
        // 가능 시프트
        if (!off && s.allowed) {
          var kind = S.kindOf(id);
          if (s.allowed[kind] === false) {
            items.push({
              type: 'unavailable', severity: 'error', date: date, dayIdx: i, staff: s.name, shift: id,
              message: s.name + ' · ' + S.shortName(id) + ' 불가 시프트로 배정됨'
            });
          }
        }
        // 메모 조건 — 그 요일 마감 불가
        if (!off && s.noCloseByDay && s.noCloseByDay[dow] && S.kindOf(id) === 'close') {
          items.push({
            type: 'unavailable', severity: 'error', date: date, dayIdx: i, staff: s.name, shift: id,
            message: s.name + ' · ' + WD[dow] + '요일은 마감 불가인데 ' + S.shortName(id) + ' 배정됨'
          });
        }
        // 메모 조건 — 그 요일만의 시프트 종류·길이 ('월화 오픈 6시간만', '수목금 8시간')
        if (!off && s.dayKinds && s.dayKinds[dow]) {
          var dr = s.dayKinds[dow];
          var rk = S.kindOf(id);
          var rLen = Math.round(S.hours(id));
          var noKind = dr.kinds && dr.kinds.length && dr.kinds.indexOf(rk) < 0;
          var noLen = dr.len && +dr.len !== rLen;
          if (noKind || noLen) {
            var want = [];
            if (dr.kinds && dr.kinds.length && dr.kinds.length < 3) {
              want.push(dr.kinds.map(function (k) { return ({ open: '오픈', middle: '미들', close: '마감' })[k]; }).join('/'));
            }
            if (dr.len) want.push(dr.len + '시간');
            items.push({
              type: 'unavailable', severity: 'error', date: date, dayIdx: i, staff: s.name, shift: id,
              message: s.name + ' · ' + WD[dow] + '요일은 ' + (want.join(' ') || '정해진 조건') +
                '만 가능한데 ' + S.shortName(id) + ' 배정됨'
            });
          }
        }
        // 메모 조건 — 그 요일은 정해진 시각 이후만 가능
        if (!off && s.minStartByDay && s.minStartByDay[dow] != null) {
          var _t = S.tpl(id);
          if (_t && S.minutesOf(_t.start) < s.minStartByDay[dow]) {
            items.push({
              type: 'unavailable', severity: 'error', date: date, dayIdx: i, staff: s.name, shift: id,
              message: s.name + ' · ' + WD[dow] + '요일 ' + S.mmss(s.minStartByDay[dow]) + ' 이후만 가능한데 ' +
                S.shortName(id) + '(' + _t.start + ') 배정됨'
            });
          }
        }
        if (!off) { total += S.hours(id); worked++; streak++; maxStreak = Math.max(maxStreak, streak); }
        else streak = 0;
      });

      // 마오 (마감 → 다음날 오픈)
      for (var i = 1; i < 7; i++) {
        var prev = row[i - 1], cur = row[i];
        if (S.kindOf(prev) === 'close' && S.kindOf(cur) === 'open' && !S.isOff(cur)) {
          var gap = 24 - S.hours(prev) - 8; // 대략 휴식 간격(시간)
          items.push({
            type: 'mao', severity: s.maoAllowed ? 'warn' : 'error', date: dates[i], dayIdx: i, staff: s.name, shift: cur,
            message: s.name + ' · 마오(마감→오픈): ' + S.label(dates[i - 1]) + ' ' + S.shortName(prev) + ' → ' +
              S.label(dates[i]) + ' ' + S.shortName(cur) + (s.maoAllowed ? ' (마오 허용 직원)' : '')
          });
        }
      }

      /* 주 최소 근무시간 — targetHours 는 '최소'다.
         그 주 가용일 안에서 채울 수 있는 최소(S.weekFloor)보다 적으면 알린다.
         목표를 넘겨 배정하는 것은 문제가 아니다. */
      var floorH = S.weekFloor(s, weekStart);
      if (total > (s.maxHours || 0) + 0.01 && total > floorH + 0.01) {
        items.push({
          type: 'hours', severity: 'error', date: dates[0], dayIdx: -1, staff: s.name,
          message: s.name + ' · 주 ' + total.toFixed(1) + '시간 (최대 ' + s.maxHours + '시간 초과)'
        });
      } else if (floorH > 0 && total + 0.01 < floorH) {
        items.push({
          type: 'short', severity: 'warn', date: dates[0], dayIdx: -1, staff: s.name,
          message: s.name + ' · 주 ' + total.toFixed(1) + '시간 (최소 ' + floorH + '시간 미달 ' +
            (floorH - total).toFixed(1) + '시간)'
        });
      }
      // 연속 근무
      if (maxStreak >= 7) {
        items.push({
          type: 'consecutive', severity: 'warn', date: dates[0], dayIdx: -1, staff: s.name,
          message: s.name + ' · ' + maxStreak + '일 연속 근무'
        });
      }
      staffStats[s.name] = { hours: total, days: worked };
    });

    // 인원 부족 / 과다
    dayStats.forEach(function (st, i) {
      var need = state.needs[st.dow] || {};
      ['open', 'middle', 'close'].forEach(function (k) {
        var want = need[k] || 0;
        if (st[k] < want) {
          items.push({
            type: 'coverage', severity: 'error', date: st.date, dayIdx: i, shift: k,
            message: S.label(st.date) + ' ' + WD[st.dow] + ' · ' + ({ open: '오픈', middle: '미들', close: '마감' })[k] +
              ' 인원 ' + st[k] + '/' + want + '명 (' + (want - st[k]) + '명 부족)'
          });
        }
      });
      // 오픈·마감에 책임자(SM·MMC·FM) 최소 1명
      var DM = (MS.DUTY_MANAGERS || ['SM', 'MMC', 'FM']);
      var dmText = DM.join('·');
      if ((need.open || 0) > 0 && st.mgrOpen === 0) {
        items.push({
          type: 'manager', severity: 'warn', date: st.date, dayIdx: i, shift: 'open',
          message: S.label(st.date) + ' ' + WD[st.dow] + ' · 오픈에 관리자(' + dmText + ') 미배치'
        });
      }
      if ((need.close || 0) > 0 && st.mgrClose === 0) {
        items.push({
          type: 'manager', severity: 'warn', date: st.date, dayIdx: i, shift: 'close',
          message: S.label(st.date) + ' ' + WD[st.dow] + ' · 마감에 관리자(' + dmText + ') 미배치'
        });
      }
      // 수요일 오픈에는 FM 1명
      if (st.dow === 3 && (need.open || 0) > 0) {
        var hasFM = state.staff.some(function (s) {
          if (!/^FM$/i.test(String(s.role || ''))) return false;
          var id = (state.assign[s.name] || [])[i];
          return !S.isOff(id) && S.kindOf(id) === 'open';
        });
        if (!hasFM) {
          items.push({
            type: 'fm', severity: 'warn', date: st.date, dayIdx: i, shift: 'open',
            message: S.label(st.date) + ' ' + WD[st.dow] + ' · 오픈에 FM 미배치'
          });
        }
      }
    });

    // 심각도 → 종류(고칠 것이 먼저, 목표 시간 안내는 뒤) → 날짜 순
    var rank = { error: 0, warn: 1 };
    var typeRank = { mao: 0, fixed: 1, req: 2, unavailable: 3, coverage: 4, manager: 5, fm: 6, consecutive: 7, hours: 8, short: 9 };
    items.sort(function (a, b) {
      return (rank[a.severity] - rank[b.severity]) ||
        ((typeRank[a.type] == null ? 5 : typeRank[a.type]) - (typeRank[b.type] == null ? 5 : typeRank[b.type])) ||
        (a.dayIdx - b.dayIdx);
    });

    var counts = { error: 0, warn: 0, mao: 0, fixed: 0, req: 0, coverage: 0, hours: 0, unavailable: 0, consecutive: 0, manager: 0, short: 0, fm: 0 };
    items.forEach(function (it) {
      counts[it.severity]++;
      counts[it.type] = (counts[it.type] || 0) + 1;
    });
    return { items: items, counts: counts, dayStats: dayStats, staffStats: staffStats, dates: dates };
  };

  /* ---------- 자동 생성 공통 규칙 ---------- */
  /* targetHours = '주간 최소 근무시간(minimum)'.
     · 풀타이머(SM·FM·MMC·LD·VM·FV·FT)는 계약 40시간을 최소로 본다 (가용일이 5일 미만이면 그만큼)
     · PT30·PT20·SPT는 targetHours 자체가 최소
     · 하드 제약 때문에 불가능하지 않은 한 targetHours 아래로 내리지 않는다
     · 주 목표를 넘는 것은 문제가 아니다 (인원이 모자라면 넘겨서라도 채운다) */
  var FULL_ROLES = ['SM', 'FM', 'MMC', 'LD', 'VM', 'FV', 'FT'];
  var FOUR_RE = /4\s*시간\s*(고정|근무)|09:00\s*[-~–]\s*13:30|9\s*[-~–]\s*13:30/;
  var KIND_ORDER = ['open', 'middle', 'close'];
  var SHIFT_TPL = {
    open: { 8: ['open', 'late9', 'open10'], 6: ['open6'], 4: ['spt4'] },
    middle: { 8: ['middle'], 6: [], 4: [] },
    close: { 8: ['close'], 6: ['close6'], 4: ['close4'] }
  };

  function roleOf(s) { return String((s && s.role) || '').toUpperCase(); }
  S.roleOf = roleOf;
  S.isFullRole = function (x) {
    return FULL_ROLES.indexOf(typeof x === 'string' ? x.toUpperCase() : roleOf(x)) >= 0;
  };
  S.isFixed4 = function (s) { return roleOf(s) === 'SPT' || FOUR_RE.test(s.memo || ''); };
  S.canKind = function (s, kind) { return !s.allowed || s.allowed[kind] !== false; };

  /* 그날 그 직원이 일할 수 있는지 (고정휴무·가능요일·희망휴무·SPT 평일) */
  S.staffAvailableOn = function (s, dateKey) {
    var dow = S.dowOf(dateKey);
    if (S.isFixed4(s) && (dow === 0 || dow === 6)) return false;
    if (s.fixedOff && s.fixedOff.indexOf(dow) >= 0) return false;
    if (s.onlyDays && s.onlyDays.length && s.onlyDays.indexOf(dow) < 0) return false;
    if (s.reqOff && s.reqOff.indexOf(dateKey) >= 0) return false;
    return true;
  };

  /* 그날 그 시간대·길이로 넣을 수 있는 시프트 id (없으면 '') */
  S.tplShift = function (s, dateKey, kind, len) {
    var dow = S.dowOf(dateKey);
    // 가능 시프트(오픈/미들/마감 체크)는 자동 생성의 모든 배치·보정 단계에 걸리는 하드 제약이다.
    // 여기 한 곳에서 막아 두면 fillSlot·topUp·fixSameDay·fixOtherDay·마오·다양성 스왑·weekendFix
    // 어디서 시프트 id를 만들든 불가 시간대는 나오지 않는다.
    if (!S.canKind(s, kind)) return '';
    // 그 요일만의 시프트 종류·길이 조건 ('월화 오픈 6시간만', '수목금 8시간')
    var dk = s.dayKinds && s.dayKinds[dow];
    if (dk) {
      if (dk.kinds && dk.kinds.length && dk.kinds.indexOf(kind) < 0) return '';
      if (dk.len && +dk.len !== +len) return '';
    }
    if (kind === 'close' && s.noCloseByDay && s.noCloseByDay[dow]) return '';
    if (S.isFixed4(s) && kind !== 'open') return '';
    // 오전 4시간(spt4)은 SPT·4시간 고정 직원만 — 그 외는 마감 4시간만 쓴다
    if (kind === 'open' && len === 4 && !S.isFixed4(s)) return '';
    var list = (SHIFT_TPL[kind] || {})[len] || [];
    var from = (s.minStartByDay && s.minStartByDay[dow] != null) ? s.minStartByDay[dow] : 0;
    for (var i = 0; i < list.length; i++) {
      var t = S.tpl(list[i]);
      if (!t) continue;
      if (S.minutesOf(t.start) < from - 0.01) continue;
      return list[i];
    }
    return '';
  };

  /* 그 요일에 그 직원에게 걸린 시프트 조건을 짧게 — '오픈 6시간', '8시간', '오픈', '마감 불가', '09:00 이후' */
  var KIND_WORD = { open: '오픈', middle: '미들', close: '마감' };
  S.dayCondText = function (s, dow) {
    if (!s) return '';
    var parts = [];
    var r = s.dayKinds && s.dayKinds[dow];
    if (r) {
      var kinds = (r.kinds || []).filter(Boolean);
      if (kinds.length && kinds.length < 3) parts.push(kinds.map(function (k) { return KIND_WORD[k] || k; }).join('/'));
      if (r.len) parts.push(r.len + '시간');
      if (parts.length) return parts.join(' ');
    }
    if (s.noCloseByDay && s.noCloseByDay[dow]) parts.push('마감 불가');
    if (s.minStartByDay && s.minStartByDay[dow] != null) parts.push(S.mmss(s.minStartByDay[dow]) + ' 이후');
    return parts.join(' · ');
  };

  /* 그 직원이 그 날 그 시프트를 쓸 수 없는 이유 (쓸 수 있으면 '') — 셀 선택 팝오버·검사 공용
     tplShift 와 같은 규칙을 시프트 단위로 풀어, 화면에서 '왜 안 되는지'를 보여 준다. */
  S.shiftBlockReason = function (s, dateKey, id) {
    if (!s || !id || S.isOff(id)) return '';
    var t = S.tpl(id);
    if (!t || !/^\d{1,2}:\d{2}$/.test(String(t.start))) return '';
    var dow = S.dowOf(dateKey), kind = S.kindOf(id), len = S.hours(id);
    if (!S.staffAvailableOn(s, dateKey)) {
      if (s.fixedOff && s.fixedOff.indexOf(dow) >= 0) return '고정휴무';
      if (s.onlyDays && s.onlyDays.length && s.onlyDays.indexOf(dow) < 0) return '가능 요일 아님';
      return '근무 불가';
    }
    if (!S.canKind(s, kind)) return '가능 시프트 아님';
    if (S.isFixed4(s) && !(kind === 'open' && len === 4)) return '평일 오전 4시간 고정';
    var dk = s.dayKinds && s.dayKinds[dow];
    if (dk) {
      if (dk.kinds && dk.kinds.length && dk.kinds.length < 3 && dk.kinds.indexOf(kind) < 0) {
        return S.dayCondText(s, dow) + '만 가능';
      }
      if (dk.len && +dk.len !== +len) return S.dayCondText(s, dow) + '만 가능';
    }
    if (kind === 'close' && s.noCloseByDay && s.noCloseByDay[dow]) return '마감 불가';
    if (kind === 'open' && len === 4 && !S.isFixed4(s)) return '오전 4시간은 SPT만';
    if (s.minStartByDay && s.minStartByDay[dow] != null && S.minutesOf(t.start) < s.minStartByDay[dow]) {
      return S.mmss(s.minStartByDay[dow]) + ' 이후만';
    }
    return '';
  };

  /* 그날 넣을 수 있는 가장 긴 시프트 (0이면 그날은 근무 불가) */
  S.staffMaxLenOn = function (s, dateKey) {
    if (!S.staffAvailableOn(s, dateKey)) return 0;
    var lens = S.isFixed4(s) ? [4] : [8, 6, 4];
    for (var li = 0; li < lens.length; li++) {
      for (var ki = 0; ki < KIND_ORDER.length; ki++) {
        if (S.tplShift(s, dateKey, KIND_ORDER[ki], lens[li])) return lens[li];
      }
    }
    return 0;
  };

  /* 주간 최소 근무시간 — 풀타이머는 40시간이 하한 */
  S.baseMinHours = function (s) {
    var r = roleOf(s);
    var T = +(s.targetHours != null ? s.targetHours
      : ((MS.ROLE_HOURS || {})[r] != null ? MS.ROLE_HOURS[r] : 40));
    if (!(T > 0)) return 0;
    if (S.isFullRole(r)) T = Math.max(T, 40);
    return T;
  };

  /* 목표(최소) 시간을 채우기 위한 시프트 길이 조합 — 그 주 가용일 안에서만 */
  S.planLengths = function (s, weekStart) {
    var T = S.baseMinHours(s);
    if (!(T > 0)) return [];
    var dates = S.datesOf(weekStart);
    var days = [];
    for (var i = 0; i < 7; i++) {
      var cap = S.staffMaxLenOn(s, dates[i]);
      if (cap > 0) days.push({ d: i, cap: cap });
    }
    if (!days.length) return [];
    days.sort(function (a, b) { return b.cap - a.cap || a.d - b.d; });

    if (S.isFixed4(s)) {   // SPT — 평일 4시간
      var n4 = Math.min(days.length, 5, Math.max(1, Math.round(T / 4)));
      var out4 = [];
      for (var i4 = 0; i4 < n4; i4++) out4.push(Math.min(4, days[i4].cap));
      return out4;
    }

    var full = S.isFullRole(s.role) || T >= 34;
    // 4시간 시프트를 쓸 수 있는 날이 있는지 (비-SPT는 마감 4시간만)
    var can4 = false;
    for (var c4 = 0; c4 < days.length && !can4; c4++) {
      for (var k4 = 0; k4 < KIND_ORDER.length; k4++) {
        if (S.tplShift(s, dates[days[c4].d], KIND_ORDER[k4], 4)) { can4 = true; break; }
      }
    }
    var lens = [], sum = 0, i2 = 0;
    var maxDays = full ? 6 : 7;
    while (sum + 0.01 < T && i2 < days.length && lens.length < maxDays) {
      lens.push(days[i2].cap); sum += days[i2].cap; i2++;
    }
    if (sum > T + 0.01) {
      if (full && T % 8) {
        // 풀타이머라도 목표가 8의 배수가 아니면(예: 44) 마지막 하루만 줄인다
        var tail = lens[lens.length - 1];
        if (tail === 8 && can4 && sum - 4 >= T) lens[lens.length - 1] = 4;
        else if (tail === 8 && sum - 2 >= T) lens[lens.length - 1] = 6;
      } else if (!full) {
        // PT — 계약 시간에 맞춰 8·6·4 조합으로 (목표 아래로는 내리지 않는다)
        var guard = 0, done = false;
        while (sum > T + 0.01 && guard++ < 60 && !done) {
          done = true;
          for (var i3 = lens.length - 1; i3 >= 0; i3--) {
            var L3 = lens[i3];
            if (L3 === 8 && sum - 2 >= T) { lens[i3] = 6; sum -= 2; done = false; break; }
            if (L3 > 4 && can4 && sum - (L3 - 4) >= T) { lens[i3] = 4; sum -= (L3 - 4); done = false; break; }
          }
        }
      }
    }
    return lens;
  };

  /* 그 주에 실제로 채울 수 있는 최소 시간 (가용일이 모자라면 그만큼) */
  S.weekFloor = function (s, weekStart) {
    var lens = S.planLengths(s, weekStart);
    var sum = 0;
    lens.forEach(function (L) { sum += L; });
    return sum;
  };

  /* ---------- 자동 생성 ---------- */
  /* 배치 우선순위
     ① 하드 제약 — 고정휴무·희망휴무·가능요일·가능시프트·메모 조건(시작 시각·마감 불가)·마오
     ② 매일 오픈·마감에 관리자(SM·MMC·FM) 1명, 수요일 오픈은 FM 1명
     ③ 직원별 주 최소 시간(targetHours) — 반드시 채운다
     ④ 일별 필요 인원 — 모자라지 않게. 넘치는 것은 허용하되,
        그날의 오픈:미들:마감 목표 비율에 맞춰 고르게 배분한다
     ⑤ 한 사람이 주 내내 오픈만/마감만 타지 않도록 시간대를 섞는다
     직급별 시프트 조합
       · 풀타이머(SM·FM·MMC·LD·VM·FV·FT) 8시간 × 5일 = 40시간
       · PT30 8·8·8·6 (4일 30시간) / PT20 8·8·4 또는 8·6·6 (3일 20시간)
       · SPT  평일 09:00–13:30 4시간 × 5일 = 20시간 */
  S.autoGenerate = function (state, weekStart, opts) {
    opts = opts || {};
    var dates = S.datesOf(weekStart);
    var needs = state.needs || [];
    var staff = (state.staff || []).slice();
    var DM = MS.DUTY_MANAGERS || ['SM', 'MMC', 'FM'];
    var DEC = MS.DEC_TARGETS || {};
    var rndSeed = ((+opts.seed || 20261207) % 2147483648) || 20261207;
    function rnd() { rndSeed = (rndSeed * 1103515245 + 12345) % 2147483648; return rndSeed / 2147483648; }

    /* 대안 성향 — 시드만 바꾸면 거의 같은 표가 나오므로, 시간대·휴무 선호를 조금씩 달리한다.
       하드 제약(가능 시프트·가능 요일·고정휴무·마오 등)은 그대로 지킨다. */
    var BIAS = [
      { kind: {}, weekend: 0 },                         // 1안 — 기본
      { kind: { open: 7, middle: 2 }, weekend: -1 },     // 2안 — 오픈·미들 쪽, 평일 근무 선호
      { kind: { close: 7, middle: 2 }, weekend: 3 }      // 3안 — 마감·주말 보강
    ][Math.max(0, Math.min(2, +opts.variant || 0))];

    var assign = {}, byName = {};
    staff.forEach(function (s) { assign[s.name] = ['', '', '', '', '', '', '']; byName[s.name] = s; });

    function isDM(s) { return DM.indexOf(roleOf(s)) >= 0; }
    function isFM(s) { return roleOf(s) === 'FM'; }
    function dowAt(d) { return S.dowOf(dates[d]); }
    function needOf(d) { return needs[dowAt(d)] || { open: 0, middle: 0, close: 0 }; }
    function availDay(s, d) { return S.staffAvailableOn(s, dates[d]); }
    function canKind(s, k) { return S.canKind(s, k); }
    function tplFor(s, d, k, len) { return S.tplShift(s, dates[d], k, len); }
    function lenOfId(id) {
      if (S.isOff(id)) return 0;
      var h = S.hours(id);
      return h >= 7 ? 8 : (h >= 5 ? 6 : Math.max(4, Math.round(h)));
    }
    function maoOk(s, d, kind) {
      if (kind === 'close') return !(d < 6 && S.kindOf(assign[s.name][d + 1]) === 'open');
      if (kind === 'open') return !(d > 0 && S.kindOf(assign[s.name][d - 1]) === 'close');
      return true;
    }
    function maoBlock(s, d, kind) { return !maoOk(s, d, kind); }
    function hoursOf(s) {
      var h = 0;
      assign[s.name].forEach(function (id) { if (!S.isOff(id)) h += S.hours(id); });
      return h;
    }
    function workedOf(s) {
      var w = { open: 0, middle: 0, close: 0 }, tot = 0;
      assign[s.name].forEach(function (id) {
        if (S.isOff(id)) return;
        var k = S.kindOf(id);
        if (w[k] == null) w[k] = 0;
        w[k]++; tot++;
      });
      return { w: w, tot: tot };
    }

    /* 시간대별 필요/배치 인원과 비율 차이 */
    function needTotals(d) { var nd = needOf(d); return (nd.open || 0) + (nd.middle || 0) + (nd.close || 0); }
    function dayTotals(d) { return cnt[d].open + cnt[d].middle + cnt[d].close; }
    function ratioGap(d, kind) {
      var nd = needOf(d), tot = needTotals(d) || 1;
      return ((nd[kind] || 0) / tot) * (dayTotals(d) + 1) - cnt[d][kind];
    }

    /* 하드 제약 때문에 한 시간대만 가능한 직원은 다양성 대상이 아니다 */
    function canDoKind(s, kind) {
      if (!canKind(s, kind)) return false;
      var lens = S.isFixed4(s) ? [4] : [8, 6, 4];
      for (var d = 0; d < 7; d++) {
        if (!availDay(s, d)) continue;
        for (var li = 0; li < lens.length; li++) if (tplFor(s, d, kind, lens[li])) return true;
      }
      return false;
    }
    var kindOpts = {}, flex = {};
    staff.forEach(function (s) {
      kindOpts[s.name] = KIND_ORDER.filter(function (k) { return canDoKind(s, k); });
      flex[s.name] = kindOpts[s.name].length >= 2;
    });
    function varietyScore(s, kind) {
      if (!flex[s.name]) return 0;
      var wk = workedOf(s);
      if (!wk.tot) return 0;
      if (!wk.w[kind]) return 8;              // 아직 안 해 본 시간대 우선
      if (wk.w[kind] === wk.tot) return -14;  // 지금까지 같은 시간대만 — 다른 시간대 우선
      return 0;
    }

    /* FT·FM·MMC — 금·토·일 중 하루는 쉬게 한다.
       (불가피하게 금·토·일을 다 나와야 하면 두 휴무일 간격을 3일 이상 벌린다) */
    var WEEKEND_IDX = [4, 5, 6];   // 월요일 시작 인덱스: 금·토·일
    function needsWeekendOff(s) {
      var r = roleOf(s);
      return r === 'FT' || r === 'FM' || r === 'MMC';
    }
    var offPref = {};
    staff.forEach(function (s) {
      offPref[s.name] = null;
      if (!needsWeekendOff(s)) return;
      var avail = [];
      for (var d = 0; d < 7; d++) if (availDay(s, d) && S.staffMaxLenOn(s, dates[d])) avail.push(d);
      if (avail.length <= 5) return;      // 쉴 날을 고를 여지가 없다 (예외 규칙으로 판단)
      var best = null, bestSc = -1e9;
      for (var i = 0; i < avail.length; i++) {
        for (var j = i + 1; j < avail.length; j++) {
          var a = avail[i], b = avail[j];
          if (b - a < 2) continue;
          var wknd = (WEEKEND_IDX.indexOf(a) >= 0 ? 1 : 0) + (WEEKEND_IDX.indexOf(b) >= 0 ? 1 : 0);
          var gap = Math.min(b - a, 7 - (b - a));
          var sc = 0;
          if (wknd >= 1) sc += 100; else sc -= 1000;    // 금·토·일 중 하루는 반드시 쉰다
          if (wknd === 1) sc += 30;                      // 주말은 하루만 쉬고 나머지는 평일
          sc += Math.min(gap, 4) * 12;
          if (gap < 3) sc -= 60;                         // 휴무 간격 3일 이상
          var fd = [S.dowOf(dates[a]), S.dowOf(dates[b])];
          if (s.fixedOff && fd.some(function (x) { return s.fixedOff.indexOf(x) >= 0; })) sc += 25;
          sc += rnd();
          if (sc > bestSc) { bestSc = sc; best = [a, b]; }
        }
      }
      if (best) offPref[s.name] = { pair: best, days: (function () { var m = {}; m[best[0]] = 1; m[best[1]] = 1; return m; })() };
    });
    function offDayPenalty(s, d) {
      var o = offPref[s.name];
      return (o && o.days[d]) ? -50 : 0;
    }

    /* 목표 시간 계획 (최소) */
    var plan = {}, floorH = {}, pos = {};
    staff.forEach(function (s) {
      plan[s.name] = S.planLengths(s, weekStart).slice();
      floorH[s.name] = plan[s.name].reduce(function (a, b) { return a + b; }, 0);
      pos[s.name] = { hours: 0, days: 0 };
    });
    var cnt = [];
    for (var di = 0; di < 7; di++) cnt.push({ open: 0, middle: 0, close: 0 });

    function put(s, d, kind, len) {
      if (assign[s.name][d]) return false;
      var id = tplFor(s, d, kind, len);
      if (!id) return false;
      var idx = -1;
      for (var i = plan[s.name].length - 1; i >= 0; i--) if (plan[s.name][i] === len) { idx = i; break; }
      if (idx < 0) return false;
      assign[s.name][d] = id;
      plan[s.name].splice(idx, 1);
      pos[s.name].days += 1;
      pos[s.name].hours += S.hours(id);
      cnt[d][kind] += 1;
      return true;
    }

    /* (1) 관리자 오픈·마감 — 수요일 오픈은 FM 우선, 시간대도 번갈아 */
    var mgr = staff.filter(isDM);
    var budget = {}, load = {}, used = {}, mgrPlan = [], mgrBest = null, nodes = 0;
    mgr.forEach(function (s) {
      budget[s.name] = plan[s.name].length;
      load[s.name] = 0;
      used[s.name] = { open: 0, close: 0 };
    });

    function mgrDfs(d, score, prevClose) {
      nodes++;
      if (!mgrBest || score > mgrBest.score) {
        mgrBest = { score: score, days: JSON.parse(JSON.stringify(mgrPlan)) };
      }
      if (d >= 7 || nodes > 120000) return;
      var nd = needOf(d);
      var wantOpen = (nd.open || 0) > 0, wantClose = (nd.close || 0) > 0;
      if (!wantOpen && !wantClose) { mgrDfs(d + 1, score, ''); return; }
      var pool = mgr.filter(function (s) { return load[s.name] < budget[s.name] && availDay(s, d); });
      var opens;
      if (wantOpen) {
        var base = (dowAt(d) === 3) ? pool.filter(isFM) : pool;
        function openers(list) {
          return list.filter(function (s) {
            return canKind(s, 'open') && tplFor(s, d, 'open', 8) && s.name !== prevClose;
          }).sort(function (a, b) {
            return ((offPref[a.name] && offPref[a.name].days[d] ? 1 : 0) - (offPref[b.name] && offPref[b.name].days[d] ? 1 : 0)) ||
              (used[a.name].open - used[b.name].open) ||
              ((budget[b.name] - load[b.name]) - (budget[a.name] - load[a.name])) ||
              a.name.localeCompare(b.name);
          });
        }
        opens = openers(base);
        if (!opens.length && base.length !== pool.length) opens = openers(pool);
      } else opens = [null];
      if (!opens.length) opens = [null];
      for (var oi = 0; oi < opens.length; oi++) {
        var os = opens[oi];
        if (os) { load[os.name]++; used[os.name].open++; mgrPlan[d] = mgrPlan[d] || {}; mgrPlan[d].open = os.name; }
        var closes;
        if (wantClose) {
          closes = pool.filter(function (s) {
            return canKind(s, 'close') && tplFor(s, d, 'close', 8) &&
              (!os || s.name !== os.name) && load[s.name] < budget[s.name];
          }).sort(function (a, b) {
            return ((offPref[a.name] && offPref[a.name].days[d] ? 1 : 0) - (offPref[b.name] && offPref[b.name].days[d] ? 1 : 0)) ||
              (used[a.name].close - used[b.name].close) ||
              ((budget[b.name] - load[b.name]) - (budget[a.name] - load[a.name])) ||
              a.name.localeCompare(b.name);
          });
        } else closes = [null];
        if (!closes.length) closes = [null];
        for (var ci = 0; ci < closes.length; ci++) {
          var cs = closes[ci];
          if (cs) { load[cs.name]++; used[cs.name].close++; mgrPlan[d] = mgrPlan[d] || {}; mgrPlan[d].close = cs.name; }
          mgrDfs(d + 1, score + (os ? 1 : 0) + (cs ? 1 : 0), cs ? cs.name : '');
          if (cs) { load[cs.name]--; used[cs.name].close--; delete mgrPlan[d].close; }
        }
        if (os) { load[os.name]--; used[os.name].open--; delete mgrPlan[d].open; }
      }
    }
    if (mgr.length) mgrDfs(0, 0, '');
    if (mgrBest) {
      mgrBest.days.forEach(function (day, d) {
        if (!day) return;
        if (day.open && byName[day.open]) put(byName[day.open], d, 'open', 8);
        if (day.close && byName[day.close]) put(byName[day.close], d, 'close', 8);
      });
    }

    /* (2) 일별 필요 인원 — 인원이 빠듯한 날·시간대부터 채운다 */
    function dayTightness(d) {
      var nd = needOf(d);
      var want = needTotals(d);
      var able = 0;
      staff.forEach(function (s) {
        if (!plan[s.name].length || assign[s.name][d] || !availDay(s, d)) return;
        if (!S.staffMaxLenOn(s, dates[d])) return;
        able++;
      });
      return want / Math.max(1, able);
    }
    var tight = [];
    for (var dt = 0; dt < 7; dt++) tight.push(dayTightness(dt));
    var slots = [];
    for (var dk = 0; dk < 7; dk++) {
      var ndk = needOf(dk);
      (function (d3, nd3) {
        // 시간대가 적은 미들을 먼저 채워, 한 사람이 마감/오픈만 타는 일을 줄인다
        ['middle', 'close', 'open'].forEach(function (k) {
          for (var i = cnt[d3][k]; i < (nd3[k] || 0); i++) slots.push({ d: d3, k: k });
        });
      })(dk, ndk);
    }
    slots.sort(function (a, b) { return a.d === b.d ? 0 : tight[b.d] - tight[a.d]; });

    function availLeft(s, d) {
      var left = 0;
      for (var i = d; i < 7; i++) if (!assign[s.name][i] && availDay(s, i)) left++;
      return left;
    }
    function urgency(s, d) {
      return plan[s.name].length / Math.max(1, availLeft(s, d));
    }
    /* 계획한 길이 중 그날 그 시간대로 넣을 수 있는 것 (긴 것부터) */
    function fitLens(s, d, kind) {
      var out = [];
      [8, 6, 4].forEach(function (L) {
        if (plan[s.name].indexOf(L) < 0) return;
        if (!tplFor(s, d, kind, L)) return;
        out.push(L);
      });
      return out;
    }
    function fillSlot(sl) {
      var bestS = null, bestLen = 0, bestSc = -1e9;
      staff.forEach(function (s) {
        if (assign[s.name][sl.d] || !availDay(s, sl.d)) return;
        var lens = fitLens(s, sl.d, sl.k);
        if (!lens.length) return;
        if (maoBlock(s, sl.d, sl.k)) return;
        var left = availLeft(s, sl.d), rem = plan[s.name].length;
        var sc = urgency(s, sl.d) * 100 + varietyScore(s, sl.k) + rnd() * 1.5 + (BIAS.kind[sl.k] || 0);
        // 남은 근무일수를 다 채워야 하는 직원, 가용 요일이 좁은 직원을 먼저
        if (rem >= left) sc += 60;
        else sc += (7 - left) * 4;
        sc += ((s.pref && s.pref[sl.k]) || 0) * 0.8;
        sc += offDayPenalty(s, sl.d);
        if (sc > bestSc) { bestSc = sc; bestS = s; bestLen = lens[0]; }
      });
      if (bestS) put(bestS, sl.d, sl.k, bestLen);
    }
    slots.forEach(fillSlot);

    /* (3) 남은 최소 시간 — 필요 인원이 찬 뒤에는 그날 비율과 여유를 보고 고른다 */
    function dayWeight(d) {
      var dow = dowAt(d);
      var w = (dow === 0 || dow === 6) ? 2 : 0;
      if (dow === 0 || dow === 6) w += BIAS.weekend;
      return w + ((+DEC[dates[d]] || 0) / 5e7);
    }
    function putExtra(s, len) {
      var pick = null, pickSc = -1e9;
      for (var d = 0; d < 7; d++) {
        if (assign[s.name][d] || !availDay(s, d)) continue;
        var kinds = kindOpts[s.name];
        for (var ki = 0; ki < kinds.length; ki++) {
          var kind = kinds[ki];
          if (!tplFor(s, d, kind, len)) continue;
          if (maoBlock(s, d, kind)) continue;
          var sc = ratioGap(d, kind) * 22
            + Math.min(4, needTotals(d) - dayTotals(d)) * 2
            + dayWeight(d) * 2
            + varietyScore(s, kind)
            + offDayPenalty(s, d)
            + (BIAS.kind[kind] || 0)
            + rnd();
          if (sc > pickSc) { pickSc = sc; pick = { d: d, kind: kind }; }
        }
      }
      if (!pick) return false;
      return put(s, pick.d, pick.kind, len);
    }
    staff.slice().sort(function (a, b) {
      return plan[b.name].length - plan[a.name].length || a.name.localeCompare(b.name);
    }).forEach(function (s) {
      var guard = 0;
      while (plan[s.name].length && guard++ < 14) {
        var len = plan[s.name][0];
        if (putExtra(s, len)) continue;
        break;   // 자리가 없으면 아래 보정 단계에서 채운다 (시프트를 깎지 않는다)
      }
    });

    /* (3-b) 다른 직원을 자기 빈 날로 옮겨 자리를 만든다 */
    function repairShortfall() {
      for (var pass = 0; pass < 3; pass++) {
        var moved = 0;
        staff.forEach(function (s) {
          if (hoursOf(s) + 0.01 >= floorH[s.name]) return;
          for (var d = 0; d < 7; d++) {
            if (assign[s.name][d] || !availDay(s, d)) continue;
            var done = false;
            for (var ki = 0; ki < kindOpts[s.name].length && !done; ki++) {
              var kind = kindOpts[s.name][ki];
              var sid = tplFor(s, d, kind, 8) || tplFor(s, d, kind, 6) || tplFor(s, d, kind, 4);
              if (!sid || maoBlock(s, d, kind)) continue;
              var x = null, xd = -1;
              for (var i = 0; i < staff.length && !x; i++) {
                var t = staff[i];
                if (t.name === s.name || isDM(t)) continue;
                var id = assign[t.name][d];
                if (S.isOff(id)) continue;
                var tlen = lenOfId(id), tkind = S.kindOf(id);
                for (var d2 = 0; d2 < 7; d2++) {
                  if (d2 === d || assign[t.name][d2] || !availDay(t, d2)) continue;
                  if (!tplFor(t, d2, tkind, tlen)) continue;
                  if (maoBlock(t, d2, tkind)) continue;
                  x = t; xd = d2;
                  break;
                }
              }
              if (!x) continue;
              var xlen = lenOfId(assign[x.name][d]), xkind = S.kindOf(assign[x.name][d]);
              var nid = tplFor(x, xd, xkind, xlen);
              if (!nid) continue;
              assign[x.name][xd] = nid;
              assign[x.name][d] = '';
              cnt[d][xkind]--;
              assign[s.name][d] = sid;
              cnt[d][kind]++;
              done = true;
              moved++;
            }
          }
        });
        if (!moved) break;
      }
    }
    repairShortfall();

    /* (3-c) 최소 시간 보장 — 자리가 없으면 그날 인원이 넘어도 넣는다 */
    function extendExisting(s, cap) {
      if (S.isFixed4(s)) return false;
      for (var d = 0; d < 7; d++) {
        var id = assign[s.name][d];
        if (S.isOff(id)) continue;
        var len = lenOfId(id);
        if (len >= 8) continue;
        var k = S.kindOf(id);
        var nid = tplFor(s, d, k, 8);
        if (!nid) continue;
        if (hoursOf(s) + (S.hours(nid) - S.hours(id)) > cap + 0.01) continue;
        assign[s.name][d] = nid;
        return true;
      }
      return false;
    }
    function addShift(s, cap) {
      var rem = floorH[s.name] - hoursOf(s);
      var best = null, bestSc = -1e9;
      for (var d = 0; d < 7; d++) {
        if (assign[s.name][d] || !availDay(s, d)) continue;
        var room = cap - hoursOf(s);
        var lens = [];
        [8, 6, 4].forEach(function (L) {
          if (S.isFixed4(s) && L !== 4) return;
          if (L > room + 0.01) return;
          lens.push(L);
        });
        if (!lens.length) continue;
        var cover = lens.filter(function (L) { return L >= rem - 0.01; });
        var len = cover.length ? Math.min.apply(null, cover) : Math.max.apply(null, lens);
        for (var ki = 0; ki < kindOpts[s.name].length; ki++) {
          var kind = kindOpts[s.name][ki];
          if (!tplFor(s, d, kind, len)) continue;
          if (maoBlock(s, d, kind)) continue;
          var sc = ratioGap(d, kind) * 8
            + Math.min(4, needTotals(d) - dayTotals(d)) * 2
            + dayWeight(d) * 2
            + varietyScore(s, kind)
            + offDayPenalty(s, d)
            + (BIAS.kind[kind] || 0)
            + rnd();
          if (sc > bestSc) { bestSc = sc; best = { d: d, kind: kind, len: len }; }
        }
      }
      if (!best) return false;
      var id = tplFor(s, best.d, best.kind, best.len);
      if (!id) return false;
      assign[s.name][best.d] = id;
      cnt[best.d][best.kind] += 1;
      return true;
    }
    staff.forEach(function (s) {
      var floor = floorH[s.name];
      if (!(floor > 0)) return;
      var cap = Math.max(+s.maxHours || 0, floor);
      var guard = 0;
      while (hoursOf(s) + 0.01 < floor && guard++ < 10) {
        if (extendExisting(s, cap)) continue;
        if (addShift(s, cap)) continue;
        break;
      }
    });

    /* (4) 인원 부족 보정 — 같은 날 과잉 시간대 ↔ 부족 시간대, 다른 날 여유 인원 이동 */
    function fixSameDay(d, k) {
      var nd = needOf(d);
      for (var i = 0; i < staff.length; i++) {
        var s = staff[i];
        if (isDM(s)) continue;
        var id = assign[s.name][d];
        if (S.isOff(id)) continue;
        var kx = S.kindOf(id);
        if (kx === k) continue;
        if (cnt[d][kx] <= (nd[kx] || 0)) continue;
        var len = lenOfId(id);
        if (!canKind(s, k)) continue;
        var nid = tplFor(s, d, k, len);
        if (!nid) continue;
        if (maoBlock(s, d, k)) continue;
        assign[s.name][d] = nid;
        cnt[d][kx]--; cnt[d][k]++;
        return true;
      }
      return false;
    }
    function fixOtherDay(d, k) {
      for (var d2 = 0; d2 < 7; d2++) {
        if (d2 === d) continue;
        var nd2 = needOf(d2);
        if (cnt[d2][k] <= (nd2[k] || 0)) continue;
        for (var i = 0; i < staff.length; i++) {
          var s = staff[i];
          if (isDM(s)) continue;
          if (S.kindOf(assign[s.name][d2]) !== k) continue;
          if (assign[s.name][d] || !availDay(s, d)) continue;
          var len = lenOfId(assign[s.name][d2]);
          var nid = tplFor(s, d, k, len);
          if (!nid) continue;
          if (maoBlock(s, d, k)) continue;
          assign[s.name][d] = nid;
          assign[s.name][d2] = '';
          cnt[d2][k]--; cnt[d][k]++;
          return true;
        }
      }
      return false;
    }
    for (var pass = 0; pass < 4; pass++) {
      var fixedCnt = 0;
      for (var df = 0; df < 7; df++) {
        var ndf = needOf(df);
        (function (d4, nd4) {
          ['open', 'middle', 'close'].forEach(function (k) {
            if (cnt[d4][k] >= (nd4[k] || 0)) return;
            if (fixSameDay(d4, k) || fixOtherDay(d4, k)) fixedCnt++;
          });
        })(df, ndf);
      }
      if (!fixedCnt) break;
    }

    /* (4-b) 그래도 자리가 비면 주 최대 시간 안에서 한 명 더 넣는다 */
    function topUp(d, k) {
      var pick = null, pickSc = -1e9;
      staff.forEach(function (s) {
        if (assign[s.name][d] || !availDay(s, d)) return;
        if (!canKind(s, k)) return;
        if (maoBlock(s, d, k)) return;
        var cap = Math.max(+s.maxHours || 0, floorH[s.name]);
        var room = cap - hoursOf(s);
        var len = 0;
        [8, 6, 4].forEach(function (L) {
          if (S.isFixed4(s) && L !== 4) return;
          if (!len && L <= room + 0.01 && tplFor(s, d, k, L)) len = L;
        });
        if (!len) return;
        var under = Math.max(0, floorH[s.name] - hoursOf(s));
        var over = Math.max(0, (hoursOf(s) + len) - floorH[s.name]);
        var sc = under * 3 - over * 2 - hoursOf(s) * 0.1 + offDayPenalty(s, d) + rnd();
        if (sc > pickSc) { pickSc = sc; pick = { s: s, len: len }; }
      });
      if (!pick) return false;
      var id = tplFor(pick.s, d, k, pick.len);
      if (!id) return false;
      assign[pick.s.name][d] = id;
      cnt[d][k]++;
      return true;
    }
    for (var pt = 0; pt < 2; pt++) {
      var added = 0;
      for (var dtp = 0; dtp < 7; dtp++) {
        var ndtp = needOf(dtp);
        (function (d5, nd5) {
          ['open', 'middle', 'close'].forEach(function (k) {
            if (cnt[d5][k] >= (nd5[k] || 0)) return;
            if (topUp(d5, k)) added++;
          });
        })(dtp, ndtp);
      }
      if (!added) break;
    }

    /* (5) 마오(마감 → 다음날 오픈) 보정 — 같은 날 미들 근무자와 자리를 맞바꾼다 */
    for (var pm = 0; pm < 3; pm++) {
      var swapped = false;
      for (var dm = 1; dm < 7; dm++) {
        for (var im = 0; im < staff.length; im++) {
          var sm = staff[im];
          if (S.kindOf(assign[sm.name][dm - 1]) !== 'close') continue;
          if (S.kindOf(assign[sm.name][dm]) !== 'open') continue;
          for (var jm = 0; jm < staff.length; jm++) {
            var xm = staff[jm];
            if (xm.name === sm.name) continue;
            if (S.kindOf(assign[xm.name][dm]) !== 'middle') continue;
            if (!canKind(xm, 'open') || !tplFor(xm, dm, 'open', 8)) continue;
            if (S.kindOf(assign[xm.name][dm - 1]) === 'close') continue;
            if (!canKind(sm, 'middle') || !tplFor(sm, dm, 'middle', 8)) continue;
            assign[xm.name][dm] = tplFor(xm, dm, 'open', 8);
            assign[sm.name][dm] = tplFor(sm, dm, 'middle', 8);
            swapped = true;
            break;
          }
          if (swapped) break;
        }
        if (swapped) break;
      }
      if (!swapped) break;
    }

    /* (6) 시간대 다양성 — 주 2일 이상이면서 2개 이상 시간대가 가능한 직원이
       오픈만/마감만 타지 않도록 같은 날 같은 길이의 동료와 자리를 맞바꾼다 */
    /* 그날 시간대만 바꿨을 때 그 직원이 몇 가지 시간대를 타게 되는지 */
    function kindsAfter(s, d, newKind) {
      var seen = {};
      assign[s.name].forEach(function (id, i) {
        if (S.isOff(id)) return;
        var k = (i === d) ? newKind : S.kindOf(id);
        seen[k] = 1;
      });
      return Object.keys(seen).length;
    }
    function swapForVariety(s, only, fixed) {
      fixed = fixed || {};
      for (var d = 0; d < 7; d++) {
        var id = assign[s.name][d];
        if (S.isOff(id) || S.kindOf(id) !== only) continue;
        var L = lenOfId(id);
        for (var i = 0; i < staff.length; i++) {
          var x = staff[i];
          if (x.name === s.name || fixed[x.name]) continue;
          if (isDM(s) !== isDM(x)) continue;           // 관리자 오픈·마감 커버리지 유지
          var xid = assign[x.name][d];
          if (S.isOff(xid)) continue;
          var k2 = S.kindOf(xid);
          if (k2 === only || lenOfId(xid) !== L) continue;
          if (!canKind(s, k2) || !canKind(x, only)) continue;
          if (only === 'open' && dowAt(d) === 3 && !isFM(x)) continue;   // 수요일 오픈 FM
          var sid = tplFor(s, d, k2, L), xid2 = tplFor(x, d, only, L);
          if (!sid || !xid2) continue;
          if (!maoOk(s, d, k2) || !maoOk(x, d, only)) continue;
          // 맞바꾼 뒤 서로 다른 시간대가 2가지 이상 남아야 한다 (되돌림·새 단조로움 방지)
          if (kindsAfter(s, d, k2) < 2) continue;
          if (flex[x.name] && kindsAfter(x, d, only) < 2) continue;
          assign[s.name][d] = sid;
          assign[x.name][d] = xid2;
          return x.name;
        }
      }
      return '';
    }
    /* 같은 날 맞바꿀 상대가 없으면, s 가 쉬는 날의 다른 시간대 시프트와 날짜를 맞바꾼다
       (예: 금요일 마감만 타는 직원 ↔ 일요일 미들 직원) */
    function swapAcrossDays(s, only, fixed) {
      for (var dw = 0; dw < 7; dw++) {
        var id = assign[s.name][dw];
        if (S.isOff(id) || S.kindOf(id) !== only) continue;
        var L = lenOfId(id);
        for (var df = 0; df < 7; df++) {
          if (df === dw || assign[s.name][df] || !availDay(s, df)) continue;
          for (var i = 0; i < staff.length; i++) {
            var x = staff[i];
            if (x.name === s.name || fixed[x.name]) continue;
            if (isDM(s) !== isDM(x)) continue;
            var xid = assign[x.name][df];
            if (S.isOff(xid)) continue;
            var k2 = S.kindOf(xid);
            if (k2 === only || lenOfId(xid) !== L) continue;
            if (assign[x.name][dw] || !availDay(x, dw)) continue;
            if (!canKind(s, k2) || !canKind(x, only)) continue;
            if (k2 === 'open' && dowAt(df) === 3 && !isFM(s)) continue;
            if (only === 'open' && dowAt(dw) === 3 && !isFM(x)) continue;
            var sid = tplFor(s, df, k2, L), xid2 = tplFor(x, dw, only, L);
            if (!sid || !xid2) continue;
            if (!maoOk(s, df, k2) || !maoOk(x, dw, only)) continue;
            if (kindsAfter(s, df, k2) < 2) continue;
            if (flex[x.name] && kindsAfter(x, dw, only) < 2) continue;
            assign[s.name][dw] = '';
            assign[x.name][df] = '';
            assign[s.name][df] = sid;
            assign[x.name][dw] = xid2;
            return x.name;
          }
        }
      }
      return '';
    }
    for (var pv = 0; pv < 8; pv++) {
      var changed = false;
      var fixed = {};   // 이번 패스에서 이미 손본 직원은 다시 건드리지 않는다 (자리 되돌림 방지)
      staff.forEach(function (s) {
        if (!flex[s.name] || fixed[s.name]) return;
        var wk = workedOf(s);
        if (wk.tot < 2) return;
        var only = '';
        KIND_ORDER.forEach(function (k) { if ((wk.w[k] || 0) === wk.tot) only = k; });
        if (!only) return;
        var partner = swapForVariety(s, only, fixed) || swapAcrossDays(s, only, fixed);
        if (partner) { changed = true; fixed[s.name] = 1; fixed[partner] = 1; }
      });
      if (!changed) break;
    }

    /* (7) FT·FM·MMC — 금·토·일을 다 나오는 경우를 피한다.
       불가피하게 다 나와야 하면 두 휴무일 간격이 3일 이상인지 확인한다 */
    function weekendFix() {
      for (var pass = 0; pass < 2; pass++) {
        var moved = 0;
        staff.forEach(function (s) {
          if (!needsWeekendOff(s)) return;
          var work = [];
          assign[s.name].forEach(function (id, d) { if (!S.isOff(id)) work.push(d); });
          if (work.length < 5) return;
          var w3 = WEEKEND_IDX.filter(function (d) { return work.indexOf(d) >= 0; });
          if (w3.length < 3) return;
          for (var wi = 0; wi < w3.length; wi++) {
            var dw = w3[wi];
            var id = assign[s.name][dw];
            var kind = S.kindOf(id), len = lenOfId(id);
            // 그날 그 시간대 인원이 필요 인원보다 많을 때만 옮긴다 (커버리지 유지)
            if (cnt[dw][kind] - 1 < (needOf(dw)[kind] || 0)) continue;
            for (var df = 0; df < 7; df++) {
              if (df === dw || assign[s.name][df] || !availDay(s, df)) continue;
              if (WEEKEND_IDX.indexOf(df) >= 0) continue;
              var nid = tplFor(s, df, kind, len);
              if (!nid || maoBlock(s, df, kind)) continue;
              if (dw > 0 && S.kindOf(assign[s.name][dw - 1]) === 'close' && kind === 'open') continue;
              assign[s.name][df] = nid;
              assign[s.name][dw] = '';
              cnt[dw][kind]--; cnt[df][kind]++;
              moved++;
              return;
            }
          }
        });
        if (!moved) break;
      }
    }
    weekendFix();

    staff.forEach(function (s) {
      assign[s.name] = assign[s.name].map(function (id) { return id || 'off'; });
    });
    return assign;
  };

  /* 저장된 스케줄 상태 보정 — 나중에 추가된 기본 템플릿을 기존 저장분에도 넣는다
     (사용자가 바꿔 둔 템플릿은 그대로 두고, 없는 것만 끼워 넣는다) */
  S.migrateTemplates = function (templates, base) {
    var list = templates || [];
    var src = base || MS.TEMPLATES || [];
    var added = [];
    src.forEach(function (t, ti) {
      if (list.some(function (x) { return x.id === t.id; })) return;
      var at = 0;
      if (ti > 0) {
        var prevId = src[ti - 1].id, found = -1;
        for (var i = 0; i < list.length; i++) if (list[i].id === prevId) { found = i; break; }
        at = found >= 0 ? found + 1 : list.length;
      }
      list.splice(at, 0, JSON.parse(JSON.stringify(t)));
      added.push(t.id);
    });
    return { templates: list, added: added };
  };

  /* ---------- 내보내기 ---------- */
  function cell(id) {
    if (!id || id === 'off') return '휴무';
    var o = S.offCode(id);
    if (o) return o.name;
    var t = S.tpl(id);
    return t ? t.name : id;
  }

  S.toMatrix = function (state, weekStart) {
    var dates = S.datesOf(weekStart);
    var head = ['이름', '직급'].concat(dates.map(function (d) {
      return S.label(d) + '(' + WD[S.dowOf(d)] + ')';
    })).concat(['주 근무시간']);
    var rows = [head];
    state.staff.forEach(function (s) {
      var row = state.assign[s.name] || [];
      var hrs = 0;
      var cells = row.map(function (id) { if (!S.isOff(id)) hrs += S.hours(id); return cell(id); });
      rows.push([s.name, s.role].concat(cells).concat([hrs ? hrs.toFixed(1) : '0']));
    });
    // 요약
    var stats = S.dayStats(state, weekStart);
    rows.push([]);
    rows.push(['구분'].concat(dates.map(function (d) { return S.label(d); })).concat(['합계']));
    ['open', 'middle', 'close'].forEach(function (k) {
      var label = k === 'open' ? '오픈' : k === 'middle' ? '미들' : '마감';
      var sum = 0;
      var cells = stats.map(function (st) { sum += st[k]; return st[k]; });
      rows.push([label].concat(cells).concat([sum]));
    });
    rows.push(['총원'].concat(stats.map(function (st) { return st.total; })).concat([stats.reduce(function (a, b) { return a + b.total; }, 0)]));
    rows.push(['총인시'].concat(stats.map(function (st) { return +st.hours.toFixed(1); })).concat([+stats.reduce(function (a, b) { return a + b.hours; }, 0).toFixed(1)]));
    return rows;
  };

  /* DWS 붙여넣기용: 특정 일자의 출퇴근 표 */
  S.toDWS = function (state, date) {
    var week = S.weekStartOf(date);
    var idx = S.datesOf(week).indexOf(date);
    var rows = [['순번', '직급', '이름', '출근시간', '퇴근시간', '휴게시간', '근무구분', '실근무시간']];
    var list = [];
    state.staff.forEach(function (s) {
      var id = (state.assign[s.name] || [])[idx];
      if (S.isOff(id)) return;
      list.push({ s: s, t: S.tpl(id), id: id });
    });
    list.sort(function (a, b) {
      return S.minutesOf(a.t.start) - S.minutesOf(b.t.start) || a.s.name.localeCompare(b.s.name);
    });
    list.forEach(function (x, i) {
      rows.push([i + 1, x.s.role, x.s.name, x.t.start, x.t.end,
        mmss(x.t.brk), x.t.name, S.hours(x.id).toFixed(1)]);
    });
    return rows;
  };

  function mmss(min) {
    return pad2(Math.floor(min / 60)) + ':' + pad2(min % 60);
  }
  S.mmss = mmss;

  S.toTSV = function (rows) {
    return rows.map(function (r) {
      return r.map(function (c) { return String(c == null ? '' : c); }).join('\t');
    }).join('\n');
  };
  S.toCSV = function (rows) {
    return rows.map(function (r) {
      return r.map(function (c) {
        var v = String(c == null ? '' : c);
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(',');
    }).join('\r\n');
  };

  /* =====================================================================
     가져오기 · 인시매상고 (DOM 없이 Node에서 검증)
     · 고정휴무·근무조건 문구 → fixedOff · onlyDays · allowed · maoAllowed
     · WWS 표(요일별 출근시간 + 일별 상세 블록) → 시프트 id
     · 매출목표 행 → 날짜별 목표 매출
     · 인시매상고 = 목표 매출 ÷ (VM·FV·SPT 제외) 실근무 인시
     ===================================================================== */
  var DAY_CHARS = ['일', '월', '화', '수', '목', '금', '토'];
  var ROLE_LIST = ['SM', 'FM', 'MMC', 'LD', 'FV', 'VM', 'FT', 'PT30', 'PT20', 'SPT'];
  // 근무 조건이 아니라 업무 메모인 문구 — 요일 제약으로 읽지 않는다
  var DUTY_RE = /스탁|리더|발주|DWS|교육|연수|응원|지원|인계|리필/;
  S.EXCLUDE_ROLES = ['VM', 'FV', 'SPT'];
  S.HOURLY_BAND = { weekday: { low: 170000, high: 190000 }, weekend: { low: 250000, high: 280000 } };

  function uniqDays(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (d) {
      d = +d;
      if (d < 0 || d > 6 || seen[d]) return;
      seen[d] = 1; out.push(d);
    });
    out.sort(function (a, b) { return ((a + 6) % 7) - ((b + 6) % 7); });
    return out;
  }
  S.uniqDays = uniqDays;

  // 요일 글자가 들어 있어도 요일이 아닌 낱말
  var DAY_NOISE_RE = /요일|수업|일정|일반|일시|휴일|평일|매일|익일|전일|당일|월급|수당|목적|금액|수입|일부|일대|월세/g;

  function dayCharsOf(text) {
    var seen = {}, out = [];
    String(text == null ? '' : text).replace(DAY_NOISE_RE, ' ').split('').forEach(function (ch) {
      var d = DAY_CHARS.indexOf(ch);
      if (d >= 0 && !seen[d]) { seen[d] = 1; out.push(d); }
    });
    return out;
  }
  S.dayCharsOf = dayCharsOf;

  S.normRole = function (v) {
    var s = String(v == null ? '' : v).toUpperCase().replace(/[\s_\-]/g, '');
    if (!s) return '';
    var m = s.match(/^(S?PT)(\d{2})$/);
    if (m) {
      if (m[1] === 'SPT') return 'SPT';
      var pt = 'PT' + m[2];
      if (ROLE_LIST.indexOf(pt) >= 0) return pt;
      return +m[2] >= 25 ? 'PT30' : 'PT20';
    }
    for (var i = 0; i < ROLE_LIST.length; i++) if (s === ROLE_LIST[i]) return s;
    if (/^S?PT/.test(s)) return 'SPT';
    return '';
  };

  function offCodeOfText(text) {
    var s = String(text == null ? '' : text).replace(/\s+/g, '').trim();
    if (!s) return '';
    if (/^(OFF|휴무|휴일|휴|X|x|－|-)$/.test(s)) return 'off';
    if (/연차/.test(s)) return 'annual';
    if (/대휴/.test(s)) return 'daehu';
    if (/교육|OJT/i.test(s)) return 'edu';
    if (/병가/.test(s)) return 'sick';
    return '';
  }
  S.offCodeOfText = offCodeOfText;

  /* 조건 문구의 성격 */
  function condKind(text) {
    var t = String(text || '');
    if (/반고정/.test(t)) return 'off';
    if (/휴무/.test(t)) return 'off';
    if (/불가|제외/.test(t)) return 'off';
    if (/만\s*(가능|근무)|고정\s*근무/.test(t)) return 'only';
    if (/가능/.test(t)) return 'avail';
    if (/고정/.test(t)) return 'only';
    return '';
  }

  /* 평일 전체를 가리키는 문구인지 ('평일만 일해', '주중', '월-금 4시간')
     '평일 하루 4시간 마감 지각 인정'처럼 시간대만 말하는 문구는 제외 */
  function isWeekdayScope(part) {
    var t = String(part || '');
    if (/주말\s*무관|상관\s*없|제한\s*없/.test(t)) return false;
    if (/월\s*[-~–]\s*금|월-금|월부터\s*금/.test(t)) return true;
    if (/주중/.test(t)) return true;
    if (/평일/.test(t)) return /평일\s*(만|은|는|고정|근무|출근|일해|일함|풀)/.test(t) ||
      !/\d\s*(시간|시)|이후|부터|이전|까지/.test(t);
    return false;
  }

  /* ---------- 메모에 적은 시간대·마감 조건 ---------- */
  var DOW_IDX = { '일': 0, '월': 1, '화': 2, '수': 3, '목': 4, '금': 5, '토': 6 };

  /* '4시' · '4:00' · '16시' · '09:00' → 시작 분. 오전으로 보기 어려운 1~9시는 오후로 읽는다 */
  function startMinutesOf(h, m) {
    var raw = String(h == null ? '' : h);
    var hh = +raw, mm = m ? +m : 0;
    if (!(hh >= 0 && hh <= 23) || !(mm >= 0 && mm <= 59)) return null;
    var leadingZero = /^0\d/.test(raw);
    if (!leadingZero && hh >= 1 && hh <= 9) hh += 12;   // 1시 → 13:00, 4시 → 16:00
    return hh * 60 + mm;
  }
  S.startMinutesOf = startMinutesOf;

  /* 메모에서 요일별 조건을 읽는다
     · '주말 마감 불가' / '주말 막차로 마감 X' → 토·일 마감 불가
     · '목 16시 이후' / '수목금 4시 이후' / '월요일 1시 이후로 가능' / '수 17~ 가능' → 그 요일은 그 시각 이후 시프트만
     · 요일 없이 '6시 이후' → 모든 요일 */
  /* '월~금' 같은 요일 범위를 '월화수목금'으로 편다 */
  function expandDayRanges(text) {
    var order = ['월', '화', '수', '목', '금', '토', '일'];
    return String(text || '').replace(/([월화수목금토일])\s*[~\-–]\s*([월화수목금토일])/g, function (m, a, b) {
      var i = order.indexOf(a), j = order.indexOf(b);
      if (i < 0 || j < 0 || j < i) return m;
      return order.slice(i, j + 1).join('');
    });
  }
  S.expandDayRanges = expandDayRanges;

  /* 요일별 시프트 종류·길이 조건
     '월화 오픈 6시간만' → 월·화는 오픈 6시간
     '수목금 8시간' → 수·목·금은 8시간(종류 무관)
     '수목금 오미마 상관없이 8시간' → 종류 제한 없이 8시간
     '토일 오픈만' → 토·일은 오픈(길이 무관) */
  function parseDayShiftRules(text, out) {
    String(text || '').split(/[\/;,·\n]+/).forEach(function (cl) {
      var c = String(cl || '').trim();
      if (!c) return;
      if (/이후|히후|부터|이전|까지|\d{1,2}:\d{2}|\d{1,2}\s*시(?!간)/.test(c)) return;   // 시작 시각 조건은 parseDayRules 몫
      if (/불가|안\s*됨|안됨|[Xx](?![A-Za-z])|제외/.test(c)) return;  // 불가 문구는 고정휴무·마감 불가 몫
      c = expandDayRanges(c);
      var days = dayCharsOf(c);
      if (!days.length) return;
      var kinds = [];
      if (/오미마|오\s*\/\s*미\s*\/\s*마/.test(c)) kinds = ['open', 'middle', 'close'];
      else {
        if (/오픈/.test(c)) kinds.push('open');
        if (/미들/.test(c)) kinds.push('middle');
        if (/마감|클로징/.test(c)) kinds.push('close');
      }
      if (/상관\s*없|무관|아무/.test(c)) kinds = ['open', 'middle', 'close'];
      var lm = c.match(/(\d{1,2})\s*시간/);
      var len = lm ? +lm[1] : 0;
      if (len && [4, 6, 8].indexOf(len) < 0) len = 0;
      if (!kinds.length && !len) return;
      days.forEach(function (d) {
        var cur = out.dayKinds[d];
        if (!cur) { out.dayKinds[d] = { kinds: kinds.slice(), len: len }; return; }
        // 문구가 겹치면 더 촘촘한 쪽을 남긴다
        if (kinds.length) {
          cur.kinds = cur.kinds.length
            ? cur.kinds.filter(function (k) { return kinds.indexOf(k) >= 0; })
            : kinds.slice();
        }
        if (len) cur.len = len;
      });
    });
  }

  function parseDayRules(text, out) {
    var t = String(text || '');

    // 주말 마감 불가 (막차로 마감 X 포함)
    if (/주말[^,;\/·\n]{0,12}(마감|막차)[^,;\/·\n]{0,12}(불가|[Xx](?![A-Za-z])|안\s*됨|안됨|못)/.test(t)) {
      out.noCloseByDay[0] = true;
      out.noCloseByDay[6] = true;
    }
    // 요일을 콕 집은 마감 불가 ('토 마감 불가', '일요일 마감 X')
    var nc = /([월화수목금토일])\s*(?:요일)?\s*(?:막차로\s*)?마감\s*(?:불가|[Xx](?![A-Za-z])|안\s*됨|안됨)/g, mn;
    while ((mn = nc.exec(t))) {
      var nd = DOW_IDX[mn[1]];
      if (nd != null) out.noCloseByDay[nd] = true;
    }

    function applyDays(dayText, min) {
      String(dayText).split('').forEach(function (ch) {
        var dw = DOW_IDX[ch];
        if (dw == null) return;
        if (out.minStartByDay[dw] == null || min > out.minStartByDay[dw]) out.minStartByDay[dw] = min;
      });
    }
    function maskAll(src, list) {
      var out2 = src;
      list.forEach(function (txt) { out2 = out2.split(txt).join(' '); });
      return out2;
    }

    // 요일 + 시각 이후
    var hit = [];
    var re = /([월화수목금토일]{1,7})\s*(?:요일)?\s*(\d{1,2})(?::(\d{2}))?\s*시?\s*(이후|히후|부터|이후로|까지|~|～|-)/g, m;
    while ((m = re.exec(t))) {
      var before = t.charAt(m.index - 1);
      if (before === '~' || before === '～' || before === '-') continue;   // '월~금' 같은 요일 범위
      var min = startMinutesOf(m[2], m[3]);
      if (min == null) continue;
      applyDays(m[1], min);
      out.lateStart = true;
      hit.push(m[0]);
    }
    // '화 4:00'처럼 시각만 적은 칸
    var masked = maskAll(t, hit);
    var hit2 = [];
    var re3 = /([월화수목금토일]{1,7})\s*(?:요일)?\s*(\d{1,2}):(\d{2})/g, m3;
    while ((m3 = re3.exec(masked))) {
      var before3 = masked.charAt(m3.index - 1);
      if (before3 === '~' || before3 === '～' || before3 === '-') continue;
      var min3 = startMinutesOf(m3[2], m3[3]);
      if (min3 == null) continue;
      applyDays(m3[1], min3);
      out.lateStart = true;
      hit2.push(m3[0]);
    }
    // 요일 없이 적은 'N시 이후' → 모든 요일
    var masked2 = maskAll(masked, hit2);
    var re2 = /(\d{1,2})(?::(\d{2}))?\s*시\s*(이후|히후|부터|이후로)/g, m2;
    while ((m2 = re2.exec(masked2))) {
      var min2 = startMinutesOf(m2[1], m2[2]);
      if (min2 == null) continue;
      for (var dw2 = 0; dw2 < 7; dw2++) {
        if (out.minStartByDay[dw2] == null || min2 > out.minStartByDay[dw2]) out.minStartByDay[dw2] = min2;
      }
      out.lateStart = true;
    }
  }

  /* 고정휴무·근무조건 문구 해석
     '수토' / '토일 반고정' → 고정휴무, '금토일만 가능' → 가능 요일,
     '주말 마감 불가' → 토·일 마감 불가, '목 16시 이후' → 목요일 16:00 이후만,
     '오픈만' → 가능 시프트 */
  S.parseConditionText = function (raw) {
    var memo = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    var out = {
      fixedOff: [], onlyDays: null,
      allowed: { open: true, middle: true, close: true },
      memo: memo, maoAllowed: /마오\s*가?능/.test(memo), lateStart: false,
      minStartByDay: {}, noCloseByDay: {}, dayKinds: {}
    };
    if (!memo) return out;

    var text = memo.replace(/\([^)]*\)/g, ' ');
    // '스탁리더 > 수일/월금 고정' 같은 업무 메모는 요일 제약이 아니다
    text = text.replace(/스탁\s*리더[^,;()]*(?:\/[^,;()]*)*/g, ' ');
    text = text.replace(/스탁\s*리필/g, ' ');

    // 요일별 마감 불가 · 시작 시각 조건 (메모 어디에 적어도 읽는다)
    parseDayRules(text, out);
    // 요일별 시프트 종류·길이 조건 ('월화 오픈 6시간만', '수목금 8시간')
    parseDayShiftRules(text, out);

    var fixed = [], avail = [], only = false;
    var clauses = text.split(/[\/;·、\n]+/).map(function (t) { return t.trim(); }).filter(Boolean);

    clauses.forEach(function (clause) {
      var clauseKind = condKind(clause);
      clause.split(',').map(function (t) { return t.trim(); }).filter(Boolean).forEach(function (part) {
        if (!part || /무관|상관\s*없|제한\s*없/.test(part)) return;
        // '주말 불가' → 토·일 고정휴무 (단, '주말 마감 불가'처럼 시간대를 집은 문구는 제외)
        if (/주말/.test(part) && !/마감|막차|오픈|미들|클로징/.test(part) &&
          /불가|안\s*됨|안됨|[Xx](?![A-Za-z])|제외|휴무|쉴/.test(part)) {
          fixed = fixed.concat([0, 6]);
          return;
        }
        if (DUTY_RE.test(part)) return;
        // '평일만', '주중', '월-금' → 월~금 근무 · 토일 고정휴무
        if (isWeekdayScope(part)) {
          if (/\d{1,2}:\d{2}|이후|부터|이전|까지/.test(part)) out.lateStart = true;
          var wk = condKind(part) || clauseKind;
          if (wk === 'off') fixed = fixed.concat([1, 2, 3, 4, 5]);
          else { avail = avail.concat([1, 2, 3, 4, 5]); only = true; fixed = fixed.concat([0, 6]); }
          return;
        }
        // '4시 이후', '1:30-마감' 같은 시간대 조건은 요일 제약으로 읽지 않는다
        if (/이후|부터|이전|까지|시\s*[~\-]|\d{1,2}:\d{2}/.test(part)) { out.lateStart = true; return; }
        // 요일 + 시프트 종류·길이('월화 오픈 6시간만', '수목금 8시간')는 dayKinds 몫이다
        var partDays = dayCharsOf(part).length > 0;
        var partShiftWord = /오픈|미들|마감|클로징/.test(part);
        if (partDays && (partShiftWord || /\d{1,2}\s*시간/.test(part))) return;   // 불가 문구도 parseDayRules 몫
        var days = dayCharsOf(part);
        var kind = condKind(part) || clauseKind;
        if (!days.length) {
          if (part.length > 24) return; // 설명 문장
          if (/오픈\s*만/.test(part)) { out.allowed.middle = false; out.allowed.close = false; }
          else if (/마감\s*만/.test(part)) { out.allowed.open = false; out.allowed.middle = false; }
          else if (/불가|제외/.test(part) && !/주말|공휴/.test(part)) {
            if (/마감/.test(part)) out.allowed.close = false;
            if (/오픈/.test(part)) out.allowed.open = false;
          }
          return;
        }
        if (kind === 'off') { fixed = fixed.concat(days); return; }
        if (kind === 'avail') { avail = avail.concat(days); return; }
        if (kind === 'only') { avail = avail.concat(days); only = true; return; }
        // 요일만 적힌 칸은 고정휴무로 읽는다 ('수토', '목일')
        if (/^[월화수목금토일\s]+$/.test(part)) fixed = fixed.concat(days);
      });
    });

    out.fixedOff = uniqDays(fixed);
    var open = uniqDays(avail).filter(function (d) { return out.fixedOff.indexOf(d) < 0; });
    if (only && open.length && open.length < 7) out.onlyDays = open;
    return out;
  };

  /* ---------- 시프트 셀 해석 ---------- */
  function cellMinutes(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && isFinite(v)) {
      if (v > 0 && v < 1) return Math.round(v * 1440);   // 엑셀 시간값(하루 비율)
      if (v >= 1 && v < 24) return Math.round(v * 60);
      return null;
    }
    var s = String(v).replace(/\s+/g, '').trim();
    if (!s) return null;
    var m = s.match(/^(\d{1,2})[:.](\d{2})$/);
    if (m) return (+m[1]) * 60 + (+m[2]);
    return null;
  }
  S.cellMinutes = cellMinutes;

  /* 출근시간(+실근무시간 힌트) → 가장 가까운 시프트 id */
  S.shiftByStart = function (minutes, hours) {
    if (minutes == null) return '';
    var list = MS.TEMPLATES || [];
    var best = '', bestScore = 1e9;
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      if (!/^\d{1,2}:\d{2}$/.test(String(t.start))) continue;
      var d = Math.abs(S.minutesOf(t.start) - minutes);
      if (d > 120) continue;
      var score = d + (hours > 0 ? Math.abs(S.hours(t.id) - hours) * 40 : 0);
      if (score < bestScore) { bestScore = score; best = t.id; }
    }
    if (!best) return '';
    return hours > 0 ? (bestScore < 300 ? best : '') : best;
  };

  /* 상세 블록(출근시간·구분) 또는 요일 칸 → 시프트 id
     WWS 시트의 일별 상세 블록이 실제 근무의 기준이고, 요일 칸은 어긋날 수 있어
     상세 블록을 먼저 보고 비어 있을 때만 요일 칸을 쓴다. */
  S.parseShiftCell = function (value, opt) {
    opt = opt || {};
    var kindText = String(opt.kind || '');
    // 대휴·연차·외근·응원은 인시에 넣지 않는다
    var kcode = offCodeOfText(kindText) || (/외근|응원/.test(kindText) ? 'off' : '');
    var s = String(value == null ? '' : value).replace(/\s+/g, '').trim();
    var vcode = offCodeOfText(s);
    if (/^(OFF|휴무|휴일|휴|X|x)$/.test(s)) return kcode || 'off';
    if (vcode) return vcode;
    if (kcode) return kcode;
    var start = cellMinutes(value);
    if (start != null) return S.shiftByStart(start, opt.hours || 0);

    var fb = opt.fallback;
    var fs = String(fb == null ? '' : fb).replace(/\s+/g, '').trim();
    if (/^(OFF|휴무|휴일|휴|X|x)$/.test(fs)) return offCodeOfText(fs) || 'off';
    var fcode = offCodeOfText(fs);
    if (fcode) return fcode;
    var fstart = cellMinutes(fb);
    if (fstart != null) return S.shiftByStart(fstart, 0);

    if (/오픈/.test(fs)) return 'open';
    if (/마감|클로징/.test(fs)) return 'close';
    if (/미들|중간/.test(fs)) return 'middle';
    if (/야간/.test(fs)) return 'night';
    return '';
  };

  /* '₩28,000,000' / 28,000,000 / '2,800만원' → 원 */
  S.parseSalesTarget = function (v) {
    if (typeof v === 'number' && isFinite(v)) return v > 0 ? Math.round(v) : 0;
    var s = String(v == null ? '' : v).replace(/[₩,\s]/g, '');
    if (!s) return 0;
    var man = /만/.test(s);
    s = s.replace(/만원?|원/g, '');
    var n = Number(s);
    if (!isFinite(n) || n <= 0) return 0;
    if (man) n *= 10000;
    else if (n < 100000) n *= 10000;   // '2800'처럼 만원 단위로 적힌 값
    return Math.round(n);
  };

  function pad2n(n) { return (n < 10 ? '0' : '') + n; }

  S.normDate = function (v) {
    if (v == null || v === '') return '';
    if (v instanceof Date && !isNaN(v.getTime())) return S.toKey(v);
    var s = String(v).trim();
    var m = s.match(/^(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})$/);
    if (!m) return s;
    return m[1] + '-' + pad2n(+m[2]) + '-' + pad2n(+m[3]);
  };

  /* '12/14, 12/23' → ['2026-12-14', ...] (가장 가까운 연도로 보정) */
  S.parseReqOff = function (text, year) {
    var base = +year || new Date().getFullYear();
    var out = [];
    String(text == null ? '' : text).split(/[,\s]+/).forEach(function (t) {
      var m = String(t).match(/^(\d{1,2})[\/.\-](\d{1,2})$/);
      if (!m) return;
      var d = new Date(base, +m[1] - 1, +m[2]);
      if (isNaN(d.getTime())) return;
      var key = S.toKey(d);
      if (out.indexOf(key) < 0) out.push(key);
    });
    return out;
  };

  /* 희망휴무 수기 입력 — '12/14', '2026-12-14', '12.14' 을 섞어서 적어도 읽는다.
     기준 주(weekStart)에서 가장 가까운 연도로 맞춘다. */
  S.parseReqOffText = function (text, base) {
    var bd = (base instanceof Date) ? base : S.parseKey(S.normDateToday(base));
    var re = /(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})|(\d{1,2})[.\-\/](\d{1,2})/g;
    var s = String(text == null ? '' : text);
    var out = [], m;
    while ((m = re.exec(s))) {
      var d;
      if (m[1]) {
        d = new Date(+m[1], +m[2] - 1, +m[3]);
      } else {
        d = new Date(bd.getFullYear(), +m[4] - 1, +m[5]);
        // 연말·연초 주에서도 가장 가까운 해를 고른다
        if (d - bd > 180 * 86400000) d = new Date(bd.getFullYear() - 1, +m[4] - 1, +m[5]);
        else if (bd - d > 180 * 86400000) d = new Date(bd.getFullYear() + 1, +m[4] - 1, +m[5]);
      }
      if (isNaN(d.getTime())) continue;
      var key = S.toKey(d);
      if (out.indexOf(key) < 0) out.push(key);
    }
    out.sort();
    return out;
  };

  function normDateToday(v) {
    if (v instanceof Date) return S.toKey(v);
    var s = String(v == null ? '' : v).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : S.toKey(new Date());
  }
  S.normDateToday = normDateToday;

  /* 모든 직원의 희망휴무를 비운다. 지운 날짜 수를 돌려준다. */
  S.clearReqOff = function (staff) {
    var n = 0;
    (staff || []).forEach(function (s) {
      n += (s.reqOff || []).length;
      s.reqOff = [];
    });
    return n;
  };

  /* 희망휴무 일괄 수기 입력
     '김하늘: 12/14, 12/19' 줄을 여러 개 받아 직원별 희망휴무로 반영한다.
     이름만 적힌 줄은 등록된 이름과 맞춰 본다. */
  S.applyReqOffText = function (staff, text, opts) {
    opts = opts || {};
    var list = staff || [];
    var byName = {};
    list.forEach(function (s) { byName[s.name] = s; });
    var base = normDateToday(opts.weekStart);
    var res = { applied: [], unknown: [], errors: [], changed: 0 };

    String(text == null ? '' : text).split(/\r?\n/).forEach(function (raw, idx) {
      var line = raw.trim();
      if (!line || /^#/.test(line)) return;
      var name = '', datesText = '';
      var m = line.match(/^([^:：]+)[:：]\s*(.*)$/);
      if (m) {
        name = m[1].trim();
        datesText = m[2];
      } else {
        // 이름을 먼저 떼어 낸다 (등록된 이름 중 가장 긴 것부터)
        var hit = '';
        Object.keys(byName).forEach(function (n) {
          if (line.indexOf(n) === 0 && n.length > hit.length) hit = n;
        });
        if (hit) { name = hit; datesText = line.slice(hit.length); }
        else {
          var parts = line.split(/\s+/);
          name = parts.shift() || '';
          datesText = parts.join(' ');
        }
      }
      var dates = S.parseReqOffText(datesText, base);
      if (!name || !dates.length) { res.errors.push({ line: idx + 1, text: line }); return; }
      var s = byName[name];
      if (!s) { res.unknown.push(name); return; }
      if (opts.replace) {
        s.reqOff = dates.slice();
      } else {
        var cur = (s.reqOff || []).slice();
        dates.forEach(function (d) { if (cur.indexOf(d) < 0) cur.push(d); });
        cur.sort();
        s.reqOff = cur;
      }
      res.changed += dates.length;
      res.applied.push({ name: name, dates: dates });
    });
    return res;
  };

  function cloneDayMap(m) {
    var out = {};
    if (!m) return out;
    Object.keys(m).forEach(function (k) { if (m[k]) out[k] = m[k]; });
    return out;
  }
  S.cloneDayMap = cloneDayMap;

  /* 요일별 시프트 종류·길이 조건 복사 */
  function cloneDayKinds(m) {
    var out = {};
    if (!m) return out;
    Object.keys(m).forEach(function (k) {
      var r = m[k];
      if (!r) return;
      out[k] = { kinds: (r.kinds || []).slice(), len: +r.len || 0 };
    });
    return out;
  }
  S.cloneDayKinds = cloneDayKinds;

  S.makeStaff = function (o) {
    o = o || {};
    var role = S.normRole(o.role) || 'FT';
    var allowed = o.allowed || {};
    var target = o.targetHours != null ? +o.targetHours
      : (MS.ROLE_HOURS && MS.ROLE_HOURS[role] != null ? MS.ROLE_HOURS[role] : 40);
    return {
      id: o.id || ('s' + Math.random().toString(36).slice(2, 8)),
      name: String(o.name || '').trim(),
      role: role,
      empNo: o.empNo == null ? '' : String(o.empNo).trim(),
      hired: o.hired == null ? '' : String(o.hired).trim(),
      fixedOff: uniqDays(o.fixedOff || []),
      onlyDays: (o.onlyDays && o.onlyDays.length && o.onlyDays.length < 7) ? uniqDays(o.onlyDays) : null,
      memo: o.memo == null ? '' : String(o.memo).trim(),
      maoAllowed: !!o.maoAllowed,
      targetHours: target,
      maxHours: o.maxHours != null ? +o.maxHours : target + 8,
      allowed: { open: allowed.open !== false, middle: allowed.middle !== false, close: allowed.close !== false },
      minStartByDay: cloneDayMap(o.minStartByDay),
      noCloseByDay: cloneDayMap(o.noCloseByDay),
      dayKinds: cloneDayKinds(o.dayKinds),
      reqOff: (o.reqOff || []).slice(),
      pref: o.pref || { open: 0, middle: 0, close: 0 },
      history: o.history || { open: 0, middle: 0, close: 0 }
    };
  };

  /* ---------- WWS 표 ---------- */
  S.findHeader = function (rows) {
    var limit = Math.min((rows || []).length, 60);
    for (var r = 0; r < limit; r++) {
      var row = rows[r] || [];
      for (var c = 0; c < row.length; c++) {
        var v = String(row[c] == null ? '' : row[c]).replace(/\s+/g, ' ').trim();
        if (v === '이름' || v === '성명') return { row: r, name: c };
      }
    }
    return null;
  };

  S.looksLikeWWS = function (rows) {
    var h = S.findHeader(rows);
    if (!h) return false;
    var cells = (rows[h.row] || []).map(function (c) { return String(c == null ? '' : c).trim(); });
    return cells.indexOf('직급') >= 0 || cells.some(function (c) { return /^고정\s*휴무/.test(c); });
  };

  S.mapColumns = function (header) {
    var out = { name: -1, role: -1, empNo: -1, hired: -1, fixed: -1, req: -1, days: [], detail: -1 };
    (header || []).forEach(function (cell, i) {
      var v = String(cell == null ? '' : cell).replace(/\s+/g, ' ').trim();
      if (!v) return;
      if (out.name < 0 && /^(이름|성명)$/.test(v)) out.name = i;
      else if (out.role < 0 && /^직급$/.test(v)) out.role = i;
      else if (out.empNo < 0 && /^사번$/.test(v)) out.empNo = i;
      else if (out.hired < 0 && /^입사일$/.test(v)) out.hired = i;
      else if (out.fixed < 0 && /^고정\s*휴무/.test(v)) out.fixed = i;
      else if (out.req < 0 && /^요청\s*불가$/.test(v)) out.req = i;
    });
    var seq = ['월', '화', '수', '목', '금', '토', '일'];
    for (var i = 0; i + 6 < (header || []).length; i++) {
      var ok = true;
      for (var k = 0; k < 7; k++) {
        if (String(header[i + k] == null ? '' : header[i + k]).trim() !== seq[k]) { ok = false; break; }
      }
      if (ok) { out.days = seq.map(function (d, k) { return i + k; }); break; }
    }
    // 일별 상세 블록(출근·퇴근·휴게·구분·시간 5칸 × 7일)
    var lastDay = out.days.length ? out.days[6] : -1;
    for (var c = lastDay + 1; c < (header || []).length; c++) {
      var v = String(header[c] == null ? '' : header[c]).trim();
      if (/^출근/.test(v)) { out.detail = c; break; }
    }
    return out;
  };

  /* 상세 블록(출근)과 요일 칸이 같은 날 같은 시각을 가리키는지 센다.
     요일 칸에 시각이 있는데 상세와 다르거나 상세가 비어 있으면 어긋난 것이다
     (지난 주 잔여값). 어긋난 날이 맞은 날보다 많으면 그 줄의 요일 칸은 쓰지 않는다. */
  function rowCellsTrustDetail(row, cols) {
    var agree = 0, disagree = 0, detailDays = 0, cellDays = 0;
    for (var i = 0; i < 7; i++) {
      var b = cols.detail + i * 5;
      var ds = cellMinutes(row[b]);                       // 상세 출근 시각
      var cs = cols.days.length ? cellMinutes(row[cols.days[i]]) : null;  // 요일 칸 시각
      if (ds != null) detailDays++;
      if (cs != null) cellDays++;
      if (ds != null && cs != null) { if (ds === cs) agree++; else disagree++; }
      else if (cs != null) disagree++;                    // 요일 칸만 시각이 있음 — 잔여값
    }
    if (!detailDays) return true;            // 상세를 아예 안 적은 줄 — 요일 칸이 근거
    if (!cellDays) return true;              // 요일 칸에 시각이 없으면 비교할 것이 없다
    if (detailDays < cellDays) return true;  // 요일 칸이 더 많은 줄 — 요일 칸이 근거
    return agree >= disagree;                // 상세가 더 많거나 같으면 어긋난 줄은 잔여값
  }

  function detailHours(row, b) {
    var h = cellMinutes(row[b + 4]);
    if (h != null && h > 0) return h / 60;
    var a = cellMinutes(row[b]), z = cellMinutes(row[b + 1]);
    if (a == null || z == null) return 0;
    if (z <= a) z += 1440;
    var br = cellMinutes(row[b + 2]) || 0;
    return Math.max(0, (z - a - br) / 60);
  }

  /* WWS 시트(2차원 배열) → 직원 · 이번 주 시프트 · 목표 매출 */
  S.parseWWSTable = function (rows, opts) {
    opts = opts || {};
    var res = { staff: [], shifts: {}, targets: {}, weekStart: '', title: '', warnings: [], headerRow: -1 };
    if (!rows || !rows.length) return res;
    var h = S.findHeader(rows);
    if (!h) return res;
    var cols = S.mapColumns(rows[h.row] || []);
    if (cols.name < 0) return res;
    res.headerRow = h.row;
    var year = +opts.year || S.parseKey(S.toKey(new Date())).getFullYear();

    // 주차 제목: '2026. 12. 07 ~ 2026. 12. 13' 또는 '12월 07일 주'
    for (var r = 0; r < h.row; r++) {
      var row = rows[r] || [];
      for (var c = 0; c < row.length; c++) {
        var v = String(row[c] == null ? '' : row[c]).trim();
        if (!v) continue;
        var m = v.match(/(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})\s*~/);
        if (m && !res.weekStart) {
          year = +m[1];
          res.weekStart = S.weekStartOf(m[1] + '-' + pad2n(+m[2]) + '-' + pad2n(+m[3]));
          res.title = v;
          continue;
        }
        var m2 = v.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일\s*주/);
        if (m2 && !res.weekStart) {
          res.title = v;
          res.weekStart = S.weekStartOf(year + '-' + pad2n(+m2[1]) + '-' + pad2n(+m2[2]));
          continue;
        }
        if (!res.title && /WWS/i.test(v)) res.title = v;
      }
    }

    // 매출목표: 요일 순서대로 7개 (주간 합계 칸은 버린다)
    for (var rt = 0; rt < rows.length; rt++) {
      var trow = rows[rt] || [];
      var isTarget = trow.some(function (cell) { return /^매출\s*목표$/.test(String(cell == null ? '' : cell).trim()); });
      if (!isTarget) continue;
      var vals = [];
      trow.forEach(function (cell) {
        if (typeof cell === 'number') { if (cell >= 10000) vals.push(Math.round(cell)); return; }
        var s = String(cell == null ? '' : cell).trim();
        if (!s) return;
        if (!/₩/.test(s) && !/\d{1,3}(,\d{3}){2,}/.test(s)) return;
        var n = S.parseSalesTarget(s);
        if (n >= 10000) vals.push(n);
      });
      if (vals.length > 7) vals = vals.slice(0, 7);
      if (vals.length === 7) {
        var wk = res.weekStart || S.weekStartOf(opts.base || S.toKey(new Date()));
        S.datesOf(wk).forEach(function (d, i) { res.targets[d] = vals[i]; });
      } else if (vals.length) {
        res.warnings.push('매출목표 값이 ' + vals.length + '개라 요일별로 읽지 않았습니다.');
      }
      break;
    }

    var seen = {};
    for (var r2 = h.row + 1; r2 < rows.length; r2++) {
      var row2 = rows[r2] || [];
      var name = String(row2[cols.name] == null ? '' : row2[cols.name]).trim();
      if (!name) continue;
      if (/^(이름|성명|합계|총계|구분|직원|인원)$/.test(name)) continue;
      if (name.length > 12) continue;
      if (seen[name]) { res.warnings.push('이름 중복 — ' + name); continue; }
      seen[name] = 1;

      var fixedText = String(cols.fixed >= 0 && row2[cols.fixed] != null ? row2[cols.fixed] : '').trim();
      var cond = S.parseConditionText(fixedText);
      /* 요일 칸(월~일)을 믿을 수 있는지 — 상세 블록과 요일 칸이 서로 맞으면
         상세가 비어 있는 날만 요일 칸으로 채운다. 많이 어긋나면 그 줄의 요일 칸은
         지난 주 잔여값이므로 쓰지 않는다 (상세가 비면 그날은 근무 없음). */
      var trustCells = cols.detail < 0 ? true : rowCellsTrustDetail(row2, cols);
      var shifts = [], hours = 0;
      for (var i = 0; i < 7; i++) {
        var raw = cols.days.length ? row2[cols.days[i]] : '';
        var b = cols.detail >= 0 ? cols.detail + i * 5 : -1;
        var kind = b >= 0 ? row2[b + 3] : '';
        var dh = b >= 0 ? detailHours(row2, b) : 0;
        var id = S.parseShiftCell(b >= 0 ? row2[b] : '', {
          hours: dh, kind: kind, fallback: trustCells ? raw : ''
        });
        if (!id && b >= 0 && !trustCells && cellMinutes(row2[b]) == null) id = 'off';
        shifts.push(id || '');
        if (!S.isOff(id)) hours += S.hours(id);
      }
      var staff = S.makeStaff({
        name: name,
        role: S.normRole(cols.role >= 0 ? row2[cols.role] : '') || opts.defaultRole || 'FT',
        empNo: cols.empNo >= 0 ? row2[cols.empNo] : '',
        hired: S.normDate(cols.hired >= 0 ? row2[cols.hired] : ''),
        fixedOff: cond.fixedOff,
        onlyDays: cond.onlyDays,
        allowed: cond.allowed,
        minStartByDay: cond.minStartByDay,
        noCloseByDay: cond.noCloseByDay,
        dayKinds: cond.dayKinds,
        memo: fixedText,
        maoAllowed: cond.maoAllowed,
        reqOff: S.parseReqOff(cols.req >= 0 ? row2[cols.req] : '', year)
      });
      if (hours > 0) { staff.targetHours = Math.round(hours); staff.maxHours = staff.targetHours + 8; }
      res.staff.push(staff);
      if (shifts.some(Boolean)) res.shifts[name] = shifts;
    }
    return res;
  };

  /* 시트 이름에서 주차를 읽는다 — '1207' · '12/07' · '2026-12-07' 같은 탭 이름 */
  S.sheetWeekKey = function (name, year) {
    var s = String(name == null ? '' : name).trim();
    if (!s) return '';
    var y = +year || S.parseKey(S.toKey(new Date())).getFullYear();
    var m = s.match(/^(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})$/);
    if (m) return S.weekStartOf(m[1] + '-' + pad2n(+m[2]) + '-' + pad2n(+m[3]));
    m = s.match(/^(\d{1,2})\s*[.\-/]\s*(\d{1,2})$/);
    if (m) return S.weekStartOf(y + '-' + pad2n(+m[1]) + '-' + pad2n(+m[2]));
    m = s.match(/^(\d{2})(\d{2})$/);
    if (m) return S.weekStartOf(y + '-' + pad2n(+m[1]) + '-' + pad2n(+m[2]));
    return '';
  };

  /* 여러 시트 중 WWS 시트를 고른다.
     opts.weekStart(지금 보고 있는 주차)와 같은 시트가 있으면 그것을 먼저 쓰고,
     없을 때만 가장 최신 주차 탭을 쓴다. */
  S.pickWWSSheet = function (sheets, opts) {
    opts = opts || {};
    var want = opts.weekStart || '';
    var year = +opts.year || S.parseKey(want || S.toKey(new Date())).getFullYear();
    var cands = [];
    (sheets || []).forEach(function (sh, i) {
      var rows = (sh && sh.rows) || [];
      if (!S.looksLikeWWS(rows)) return;
      var parsed = S.parseWWSTable(rows, opts);
      if (!parsed.staff.length) return;
      var wk = parsed.weekStart || S.sheetWeekKey(sh.name, year);
      var fill = 0;
      Object.keys(parsed.shifts || {}).forEach(function (n) {
        (parsed.shifts[n] || []).forEach(function (id) { if (id && !S.isOff(id)) fill++; });
      });
      cands.push({ name: sh.name, rows: rows, parsed: parsed, index: i, weekStart: wk, fill: fill });
    });
    if (!cands.length) return null;

    var picked = null, matched = false;
    if (want) {
      var digits = want.replace(/-/g, '').slice(4);   // '1207'
      var slash = digits.slice(0, 2) + '/' + digits.slice(2);
      var same = cands.filter(function (c) { return c.weekStart === want; });
      if (same.length) {
        same.sort(function (a, b) {
          var ae = (a.name === digits || a.name === slash) ? 1 : 0;
          var be = (b.name === digits || b.name === slash) ? 1 : 0;
          if (ae !== be) return be - ae;
          if (a.fill !== b.fill) return b.fill - a.fill;
          return a.index - b.index;
        });
        picked = same[0];
        matched = true;
      }
    }
    if (!picked) {
      cands.sort(function (a, b) {
        var ak = a.weekStart || '', bk = b.weekStart || '';
        if (ak !== bk) return ak < bk ? 1 : -1;
        return b.index - a.index;
      });
      picked = cands[0];
    }
    picked.otherSheets = cands.filter(function (c) { return c !== picked; }).map(function (c) { return c.name; });
    picked.matchedCurrentWeek = matched;
    return picked;
  };

  /* ---------- 주차별 보기 — 실제값 · 자동 대안 · 저장 대안 ----------
     state.weeks[주차]      : 지금 화면에서 고친 작업판 (기존 경로 그대로)
     state.views[주차].actual    : 그 주의 실제값 (업로드한 WWS · 11/30 시드 등)
     state.views[주차].variants  : 자동 생성 1~3안 + 사용자가 저장한 대안
     보기를 고르면 그 보기의 assign 객체를 state.weeks[주차]에 그대로 물려
     셀 수정이 그 보기에 반영되고, 자동 생성을 다시 돌려도 실제값·저장 대안은 남는다. */
  S.VIEW_KEEP = 24;

  S.cloneAssign = function (map) {
    var out = {};
    Object.keys(map || {}).forEach(function (k) {
      if (k.charAt(0) === '_') return;
      out[k] = (map[k] || []).slice(0, 7);
    });
    return out;
  };

  S.hasAssign = function (map) {
    return Object.keys(map || {}).some(function (k) {
      return k.charAt(0) !== '_' && (map[k] || []).some(Boolean);
    });
  };

  S.weekViews = function (state, week) {
    if (!state) return null;
    var w = week || state.weekStart;
    if (!w) return null;
    state.views = state.views || {};
    var v = state.views[w];
    if (!v) v = state.views[w] = { active: 'actual', actual: null, variants: [] };
    if (!Array.isArray(v.variants)) v.variants = [];
    if (!v.active) v.active = 'actual';
    return v;
  };

  S.actualOf = function (state, week) {
    var v = S.weekViews(state, week);
    var a = v && v.actual;
    if (!a || !a.assign) return null;
    return a;
  };

  /* 실제값 등록 여부 — 파일에서 불러왔거나(import·seed) 값이 들어 있으면 등록 */
  S.actualInfo = function (state, week) {
    var a = S.actualOf(state, week);
    if (!a) return { exists: false, from: '', sheet: '', at: '' };
    var exists = !!a.from || S.hasAssign(a.assign);
    return { exists: exists, from: a.from || '', sheet: a.sheet || '', file: a.file || '', at: a.at || '', assign: a.assign };
  };

  S.setActual = function (state, week, assign, meta) {
    meta = meta || {};
    var v = S.weekViews(state, week);
    v.actual = {
      assign: assign || {},
      from: meta.from || 'manual',
      sheet: meta.sheet || '',
      file: meta.file || '',
      at: meta.at || new Date().toISOString()
    };
    if (v.active !== 'actual') {
      v.active = 'actual';
    }
    state.weeks[week] = v.actual.assign;
    return v.actual;
  };

  /* 보기 목록 — 항상 실제값이 첫 번째, 그 뒤로 1안·2안·3안, 저장 대안 순 */
  S.viewList = function (state, week) {
    var v = S.weekViews(state, week);
    var info = S.actualInfo(state, week);
    var out = [{
      id: 'actual', kind: 'actual',
      label: info.exists ? '실제값' : '실제값(미등록)',
      exists: info.exists, from: info.from, sheet: info.sheet, at: info.at,
      assign: info.assign || null
    }];
    (v.variants || []).forEach(function (x) {
      out.push({
        id: x.id, kind: x.kind || 'auto', label: x.label || '대안',
        exists: true, at: x.at || '', assign: x.assign, summary: x.summary || null
      });
    });
    return out;
  };

  S.viewById = function (state, week, id) {
    if (!id) return null;
    var list = S.viewList(state, week);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  };

  S.activeViewId = function (state, week) {
    var v = S.weekViews(state, week);
    return v ? v.active : '';
  };

  /* 보기 전환 — 그 보기의 배정 객체를 작업판으로 그대로 쓴다 */
  S.selectView = function (state, week, id) {
    var w = week || state.weekStart;
    var rec = S.viewById(state, w, id);
    if (!rec || !rec.assign) return null;
    var v = S.weekViews(state, w);
    v.active = id;
    state.weeks[w] = rec.assign;
    state.weekStart = w;
    return rec;
  };

  S.assignSig = function (map) {
    var c = S.cloneAssign(map);
    return Object.keys(c).sort().map(function (k) { return k + ':' + (c[k] || []).join(','); }).join('|');
  };

  /* 자동 생성 대안 교체 — 저장한 대안(kind:'saved')은 그대로 두고,
     지난 안을 손봐 둔 것이 있으면 버리지 않고 '수정본' 저장 대안으로 남긴다. */
  S.replaceAutoVariants = function (state, week, list) {
    var v = S.weekViews(state, week);
    var at = new Date().toISOString();
    var d = new Date();
    var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    var kept = [], rescued = [];
    (v.variants || []).forEach(function (x) {
      if (x.kind === 'saved') { kept.push(x); return; }
      if (x.kind === 'auto' && x.sig && x.sig !== S.assignSig(x.assign) && S.hasAssign(x.assign)) {
        var rec = {
          id: 'saved' + x.id + d.getTime().toString(36),
          kind: 'saved', label: x.label + ' 수정본 (' + hh + ')',
          assign: S.cloneAssign(x.assign), at: at, from: x.id,
          summary: S.summaryOfAssign(state, week, x.assign)
        };
        kept.push(rec); rescued.push(x.label);
      }
    });
    var autos = (list || []).map(function (x, i) {
      return {
        id: 'auto' + (i + 1), kind: 'auto', label: (i + 1) + '안',
        assign: x.assign, summary: x.summary || null, at: x.at || at,
        sig: S.assignSig(x.assign)
      };
    });
    v.variants = autos.concat(kept);
    v.rescued = rescued;
    return v;
  };

  /* 지금 화면의 작업판을 저장 대안으로 보관 (스냅샷) */
  S.saveVariant = function (state, week, label, meta) {
    meta = meta || {};
    var w = week || state.weekStart;
    var v = S.weekViews(state, w);
    var n = (v.variants || []).filter(function (x) { return x.kind === 'saved'; }).length;
    var d = new Date();
    var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    var rec = {
      id: 'saved' + d.getTime().toString(36) + Math.floor(Math.random() * 1000).toString(36),
      kind: 'saved',
      label: label || ('저장 #' + (n + 1) + ' (' + hh + ')'),
      assign: S.cloneAssign(state.weeks[w] || {}),
      summary: null,
      from: v.active,
      at: meta.at || d.toISOString()
    };
    rec.summary = S.summaryOfAssign(state, w, rec.assign);
    v.variants.push(rec);
    var saved = v.variants.filter(function (x) { return x.kind === 'saved'; });
    if (saved.length > S.VIEW_KEEP) {
      var drop = saved.slice(0, saved.length - S.VIEW_KEEP).map(function (x) { return x.id; });
      v.variants = v.variants.filter(function (x) { return drop.indexOf(x.id) < 0; });
    }
    return rec;
  };

  S.deleteVariant = function (state, week, id) {
    var v = S.weekViews(state, week);
    var before = v.variants.length;
    v.variants = v.variants.filter(function (x) { return x.id !== id; });
    if (before !== v.variants.length && v.active === id) {
      v.active = 'actual';
      if (v.actual && v.actual.assign) state.weeks[week] = v.actual.assign;
    }
    return before !== v.variants.length;
  };

  /* 보기 요약 — 위반 수·인원 편차·총 시간 (탭 배지·비교용) */
  S.summaryOfAssign = function (state, week, assign) {
    var vs = {
      staff: state.staff || [], assign: assign || {},
      needs: state.needs || [], templates: state.templates || []
    };
    var res = S.validate(vs, week);
    var st = S.dayStats(vs, week);
    var hours = 0, shifts = 0, short = 0;
    (state.staff || []).forEach(function (s) {
      var h = 0;
      (assign[s.name] || []).forEach(function (id) { if (!S.isOff(id)) { h += S.hours(id); shifts++; } });
      hours += h;
      if (h + 0.01 < S.baseMinHours(s)) short++;
    });
    var gap = 0;
    var days = st.map(function (d) {
      var nd = (state.needs || [])[d.dow] || {};
      var needTotal = (nd.open || 0) + (nd.middle || 0) + (nd.close || 0);
      var diff = d.total - needTotal;
      gap += Math.abs(diff);
      return { date: d.date, total: d.total, need: needTotal, diff: diff, hours: +d.hours.toFixed(1) };
    });
    return {
      errors: res.counts.error, warns: res.counts.warn,
      hours: +hours.toFixed(1), shifts: shifts, shortStaff: short, gap: gap, days: days
    };
  };

  /* 자동 생성 3안 — 시드와 배치 성향만 달리해 서로 다른 대안을 만든다 */
  S.autoVariants = function (state, weekStart, opts) {
    opts = opts || {};
    var base = +opts.seed || 20261207;
    var n = Math.max(1, Math.min(5, opts.count || 3));
    var out = [];
    for (var i = 0; i < n; i++) {
      var assign = S.autoGenerate(state, weekStart, { seed: base + i * 7919, variant: i });
      assign._dirty = true;
      out.push({ assign: assign, summary: S.summaryOfAssign(state, weekStart, assign), variant: i });
    }
    return out;
  };

  /* 주차별 기본 실제값(시드) — MS.DEFAULT_WEEKS[주차] 를 먼저 보고,
     없으면 MS.DEFAULT_WEEK(기존 한 주 시드)를 본다.
     자료 모양은 { assign: {이름: [7]} } 또는 {이름: [7]} 둘 다 받는다. */
  function seedWeekOf(week) {
    if (!week) return null;
    var all = MS.DEFAULT_WEEKS || null;
    var rec = (all && all[week]) || null;
    if (!rec) {
      var dw = MS.DEFAULT_WEEK;
      if (dw && dw.start === week) rec = dw;
    }
    if (!rec) return null;
    var assign = rec.assign || rec;
    if (!assign || typeof assign !== 'object') return null;
    if (!Object.keys(assign).length) return null;
    return { start: week, assign: assign, targets: rec.assign ? (rec.targets || null) : null };
  }
  S.seedOfWeek = seedWeekOf;

  /* 시드 주차 목록 (최근 주가 앞) */
  S.seedWeeks = function () {
    var out = [];
    var all = MS.DEFAULT_WEEKS || {};
    Object.keys(all).forEach(function (w) { if (seedWeekOf(w)) out.push(w); });
    var dw = MS.DEFAULT_WEEK && MS.DEFAULT_WEEK.start;
    if (dw && seedWeekOf(dw) && out.indexOf(dw) < 0) out.push(dw);
    return out.sort().reverse();
  };

  /* 시드를 명단 전체 기준 배정 맵으로 — 시드에 없는 직원은 빈 칸 */
  function seedAssignMap(seed, staff) {
    var map = {};
    (staff || []).forEach(function (s) {
      map[s.name] = ((seed && seed.assign && seed.assign[s.name]) || []).slice(0, 7);
      while (map[s.name].length < 7) map[s.name].push('');
    });
    // 명단에 아직 없는 이름(파일에만 있는 직원)도 그대로 남긴다
    Object.keys((seed && seed.assign) || {}).forEach(function (n) {
      if (map[n]) return;
      map[n] = (seed.assign[n] || []).slice(0, 7);
    });
    return map;
  }
  S.seedAssignMap = seedAssignMap;

  /* 지금 작업판이 시드 그대로인지 */
  S.weekMatchesSeed = function (state, week) {
    var seed = seedWeekOf(week);
    if (!seed) return false;
    return S.assignSig(seedAssignMap(seed, state && state.staff)) === S.assignSig((state && state.weeks && state.weeks[week]) || {});
  };

  /* 저장본을 읽은 뒤 — 활성 보기의 배정을 작업판과 다시 이어 붙이고,
     보기 정보가 없는 예전 저장본은 지금 작업판을 실제값으로 옮겨 둔다 */
  S.migrateViews = function (state) {
    if (!state) return state;
    state.views = state.views || {};
    state.weeks = state.weeks || {};
    Object.keys(state.weeks).forEach(function (w) {
      var v = state.views[w];
      if (!v) {
        v = state.views[w] = { active: 'actual', actual: null, variants: [] };
        var imp = state.importedWeeks && state.importedWeeks[w];
        var from = imp ? 'import' : '';
        if (!from && seedWeekOf(w)) {
          // 기본 자료 그대로인 주만 'seed' — 자동 생성·수정을 거쳤으면 직접 관리한 실제값
          from = S.weekMatchesSeed(state, w) ? 'seed' : 'manual';
        }
        if (!from && S.hasAssign(state.weeks[w])) from = 'manual';
        v.actual = {
          assign: S.cloneAssign(state.weeks[w] || {}),
          from: from,
          sheet: (imp && imp.sheet) || '',
          file: (imp && imp.file) || '',
          at: (imp && imp.at) || ''
        };
      }
      if (!Array.isArray(v.variants)) v.variants = [];
      var rec = v.active === 'actual' ? v.actual
        : (v.variants || []).filter(function (x) { return x.id === v.active; })[0];
      if (rec && rec.assign) state.weeks[w] = rec.assign;
      else v.active = 'actual';
    });
    Object.keys(state.views).forEach(function (w) {
      var v = state.views[w];
      if (!state.weeks[w]) state.weeks[w] = (v.actual && v.actual.assign) || {};
    });
    return state;
  };

  /* 현재 주에 업로드된 원본이 있으면 그대로 다시 불러오고,
     없으면 시드(기본 실제값)가 있는 주에서만 불러온다. 주를 옮기지 않는다. */
  S.restoreWeek = function (state, week) {
    if (!state) return { source: 'none', week: '' };
    var w = week || state.weekStart;
    var rec = (state.importedWeeks && state.importedWeeks[w]) || null;
    if (rec) {
      var assign = {};
      var cur = state.weeks[w] || {};
      Object.keys(cur).forEach(function (k) {
        if (k.charAt(0) === '_' || rec.assign[k]) return;
        assign[k] = (cur[k] || []).slice(0, 7);
      });
      Object.keys(rec.assign || {}).forEach(function (k) { assign[k] = (rec.assign[k] || []).slice(0, 7); });
      assign._dirty = true;
      state.weeks[w] = assign;
      state.targets = state.targets || {};
      Object.keys(rec.targets || {}).forEach(function (d) { state.targets[d] = rec.targets[d]; });
      S.setActual(state, w, assign, { from: 'import', sheet: rec.sheet, file: rec.file, at: rec.at });
      state.weekStart = w;
      return { source: 'import', week: w, record: rec, assign: assign };
    }
    var seed = seedWeekOf(w);
    if (seed) {
      var map = seedAssignMap(seed, state.staff);
      S.setActual(state, w, map, { from: 'seed', at: new Date().toISOString() });
      if (seed.targets) {
        state.targets = state.targets || {};
        Object.keys(seed.targets).forEach(function (d) { state.targets[d] = seed.targets[d]; });
      }
      state.weekStart = w;
      return { source: 'seed', week: w, assign: map };
    }
    return { source: 'none', week: w };
  };

  /* ---------- 붙여넣기 ---------- */
  var PASTE_STOP = /^(고정|휴무|가능|불가|오픈|마감|미들|연차|대휴|교육|없음|요일|무관|이후|부터|만|근무|반고정|마오|리더|스탁|DWS)$/;

  function splitLine(line) {
    if (/\t/.test(line)) return line.split('\t');
    if (/,/.test(line)) return line.split(',');
    var parts = line.split(/\s{2,}/);
    if (parts.length > 1) return parts;
    return line.split(/\s+/);
  }
  S.splitLine = splitLine;

  S.parseStaffPaste = function (text, opts) {
    opts = opts || {};
    var year = +opts.year || S.parseKey(S.toKey(new Date())).getFullYear();
    var out = { staff: [], errors: [] };
    String(text || '').split(/\r?\n/).forEach(function (raw, idx) {
      var line = raw.trim();
      if (!line || /^#/.test(line)) return;
      var tokens = splitLine(line).map(function (t) {
        return String(t).replace(/^["']|[\"']$/g, '').trim();
      }).filter(Boolean);
      if (!tokens.length) return;
      // 헤더 줄
      if (tokens.some(function (t) { return /^(사번|입사일|퇴사일|직급|고정휴무|비고|이름|성명|요청불가)$/.test(t); })) return;

      var role = '', empNo = '', hired = '', memo = [], reqs = [];
      tokens.forEach(function (t) {
        if (!role) {
          var r = S.normRole(t);
          // PT20·PT30처럼 숫자가 붙은 직급도 인정 (날짜·사번은 normRole이 걸러낸다)
          if (r && t.length <= 6 && !/^[월화수목금토일]+$/.test(t)) { role = r; return; }
        }
        if (!empNo && /^[A-Za-z]{1,5}-?\d{3,}$/.test(t)) { empNo = t; return; }
        if (/^\d{4}[.\-/]\d{1,2}[.\-/]\d{1,2}$/.test(t)) { if (!hired) hired = S.normDate(t); return; }
        if (/^\d{1,2}[.\-/]\d{1,2}$/.test(t)) { reqs.push(t); return; }
        memo.push(t);
      });

      var name = memo.filter(function (t) {
        return /^[가-힣]{2,5}$/.test(t) && !PASTE_STOP.test(t) && !/^[월화수목금토일]+$/.test(t);
      })[0] || '';
      if (!name) { out.errors.push({ line: idx + 1, text: line }); return; }

      var memoText = memo.filter(function (t) { return t !== name; }).join(' ').trim();
      var cond = S.parseConditionText(memoText);
      out.staff.push(S.makeStaff({
        name: name,
        role: role || opts.defaultRole || 'FT',
        empNo: empNo,
        hired: hired,
        fixedOff: cond.fixedOff,
        onlyDays: cond.onlyDays,
        allowed: cond.allowed,
        minStartByDay: cond.minStartByDay,
        noCloseByDay: cond.noCloseByDay,
        dayKinds: cond.dayKinds,
        memo: memoText,
        maoAllowed: cond.maoAllowed,
        reqOff: S.parseReqOff(reqs.join(' '), year)
      }));
    });
    return out;
  };

  /* ---------- WWS 불러오기 — 명단만 반영, 수기 설정은 보존 ----------
     기존 직원은 사번(없으면 이름)으로 찾아 다음 '명단 정보'만 갱신한다.
       이름 · 사번 · 직급 · 입사일
     표에서 직접 맞춰 둔 근무 조건은 절대 건드리지 않는다.
       가능 시프트(allowed) · 고정휴무 · 희망휴무 · 가능요일 · 메모 · 주 최소/최대 시간
       (targetHours · minHours · maxHours) · 마감 불가 · 시작 시각 · 마오 허용 · 이력(pref/history)
     파일에만 있는 직원은 그 직원의 기본값으로 새로 추가한다. */
  var IMPORT_IDENTITY = ['empNo', 'hired', 'role'];
  S.mergeImportedStaff = function (current, incoming) {
    var list = (current || []).slice();
    var added = [], kept = [], renamed = [], byName = {}, byEmp = {};
    list.forEach(function (s) {
      byName[s.name] = s;
      if (s.empNo) byEmp[String(s.empNo)] = s;
    });
    var seen = {};
    (incoming || []).forEach(function (n) {
      var src = S.makeStaff(n);
      if (!src.name) return;
      var cur = (src.empNo && byEmp[String(src.empNo)]) || byName[src.name] || null;
      if (!cur) {                                   // 새 직원 — 파일 기본값으로 추가
        list.push(src);
        byName[src.name] = src;
        if (src.empNo) byEmp[String(src.empNo)] = src;
        added.push(src.name);
        seen[src.name] = 1;
        return;
      }
      seen[cur.name] = 1;
      var from = cur.name;
      IMPORT_IDENTITY.forEach(function (k) {
        if (src[k]) cur[k] = src[k];
      });
      if (src.name !== cur.name) {                  // 사번으로 찾았는데 이름이 바뀐 경우
        delete byName[from];
        cur.name = src.name;
        byName[src.name] = cur;
        renamed.push({ from: from, to: src.name });
        delete seen[from];
        seen[cur.name] = 1;
      }
      if (cur.empNo) byEmp[String(cur.empNo)] = cur;
      kept.push(cur.name);
    });
    var absent = list.filter(function (s) { return !seen[s.name]; }).map(function (s) { return s.name; });
    return { staff: list, added: added, kept: kept, renamed: renamed, absent: absent };
  };

  /* 업로드한 WWS 원본을 주차별로 보관 — 언제든 그 주 그대로 다시 불러올 수 있다 */
  S.IMPORT_KEEP = 12;
  S.rememberImportedWeek = function (state, parsed, meta) {
    meta = meta || {};
    if (!state || !parsed) return null;
    var week = parsed.weekStart || meta.week || state.weekStart;
    if (!week) return null;
    state.importedWeeks = state.importedWeeks || {};
    var src = (state.weeks && state.weeks[week]) || {};
    var targets = {};
    S.datesOf(week).forEach(function (d) {
      if (state.targets && state.targets[d] != null) targets[d] = state.targets[d];
    });
    var rec = {
      week: week,
      sheet: meta.sheet || '',
      file: meta.file || '',
      at: meta.at || new Date().toISOString(),
      staffCount: (parsed.staff || []).length,
      assign: S.cloneAssign(src),
      targets: targets
    };
    state.importedWeeks[week] = rec;
    var keys = Object.keys(state.importedWeeks).sort(function (a, b) {
      var aa = state.importedWeeks[a].at || '', bb = state.importedWeeks[b].at || '';
      if (aa !== bb) return aa < bb ? -1 : 1;
      return a < b ? -1 : 1;
    });
    while (keys.length > S.IMPORT_KEEP) delete state.importedWeeks[keys.shift()];
    return rec;
  };

  S.importedWeek = function (state, week) {
    if (!state || !state.importedWeeks) return null;
    var w = week || state.weekStart;
    return (w && state.importedWeeks[w]) || null;
  };

  /* 지금 작업판이 업로드본과 같은지 (같으면 복원해도 바뀌는 것이 없다) */
  S.weekMatchesImport = function (state, week) {
    var rec = S.importedWeek(state, week);
    if (!rec) return false;
    var cur = (state.weeks && state.weeks[week]) || {};
    var names = Object.keys(rec.assign || {});
    if (!names.length) return false;
    for (var i = 0; i < names.length; i++) {
      var a = (rec.assign[names[i]] || []).join('|');
      var b = (cur[names[i]] || []).join('|');
      if (a !== b) return false;
    }
    return true;
  };

  /* WWS 파일을 현재 상태에 적용한다 (UI·테스트 공용).
     반영: 매출 목표 · 직원 명단 · 이번 주 배정 · 빠진 기본 시프트 템플릿
     유지: 기존 직원의 수기 설정 전부, 파일에 없는 직원과 그 배정 */
  S.applyWwsImport = function (state, parsed, opts) {
    opts = opts || {};
    if (!state || !parsed) return null;
    state.weeks = state.weeks || {};
    state.targets = state.targets || {};
    var week = parsed.weekStart || opts.week || state.weekStart;
    var merge = S.mergeImportedStaff(state.staff || [], parsed.staff || []);

    // 이름이 바뀐 직원 — 모든 주차의 배정 키를 옮긴다
    merge.renamed.forEach(function (r) {
      Object.keys(state.weeks).forEach(function (w) {
        var wk = state.weeks[w];
        if (!wk || !wk[r.from]) return;
        if (!wk[r.to]) wk[r.to] = wk[r.from];
        delete wk[r.from];
      });
    });

    // 이번 주 배정 — 파일에 있는 직원만 파일 값으로 바꾸고, 나머지는 그대로 둔다
    var old = state.weeks[week] || {};
    var keep = {};
    merge.staff.forEach(function (s) { keep[s.name] = 1; });
    var map = {};
    Object.keys(old).forEach(function (k) {
      if (k.charAt(0) === '_' || !keep[k]) return;
      map[k] = old[k];
    });
    (parsed.staff || []).forEach(function (s) {
      var row = ((parsed.shifts || {})[s.name] || []).map(function (id) { return id || 'off'; });
      while (row.length < 7) row.push('off');
      map[s.name] = row.slice(0, 7);
    });
    map._dirty = true;

    state.staff = merge.staff;
    state.weekStart = week;
    state.weeks[week] = map;
    Object.keys(parsed.targets || {}).forEach(function (d) { state.targets[d] = parsed.targets[d]; });
    // 그 주의 실제값으로 등록하고, 업로드 원본도 함께 보관한다
    var at = opts.at || new Date().toISOString();
    S.setActual(state, week, map, { from: 'import', sheet: opts.sheet, file: opts.file, at: at });
    var imported = S.rememberImportedWeek(state, parsed, { week: week, sheet: opts.sheet, file: opts.file, at: at });

    // 시프트 템플릿 — 사용자가 고친 정의는 그대로 두고 빠진 기본 템플릿만 채운다
    var tplAdded = 0;
    if (Array.isArray(state.templates)) {
      var base = JSON.parse(JSON.stringify(MS.TEMPLATES || []));
      var before = state.templates.length;
      S.migrateTemplates(state.templates, base);
      tplAdded = state.templates.length - before;
      MS.TEMPLATES = state.templates;
    }

    return {
      week: week,
      added: merge.added,
      kept: merge.kept,
      absent: merge.absent,
      renamed: merge.renamed,
      targets: Object.keys(parsed.targets || {}).length,
      templatesAdded: tplAdded,
      imported: !!imported,
      actual: true
    };
  };

  /* 이름 기준 병합 — 새 이름은 추가, 같은 이름은 조건 갱신 */
  S.mergeStaffList = function (current, incoming, mode) {
    var list = current || [];
    var added = [], updated = [];
    if (mode === 'replace') {
      var replaced = (incoming || []).map(function (s) { return S.makeStaff(s); });
      return {
        staff: replaced, added: replaced.map(function (s) { return s.name; }), updated: [],
        replaced: (current || []).map(function (s) { return s.name; })
      };
    }
    var byName = {};
    list.forEach(function (s) { byName[s.name] = s; });
    (incoming || []).forEach(function (n) {
      var src = S.makeStaff(n);
      var cur = byName[src.name];
      if (!cur) { list.push(src); byName[src.name] = src; added.push(src.name); return; }
      cur.role = src.role;
      if (src.empNo) cur.empNo = src.empNo;
      if (src.hired) cur.hired = src.hired;
      // 줄에 근무 조건이 적혀 있을 때만 조건을 갱신한다.
      // 이름·직급만 적은 줄이면 표에서 수기로 맞춘 조건을 그대로 둔다.
      var hasCond = !!src.memo || src.fixedOff.length || (src.onlyDays && src.onlyDays.length) ||
        (src.reqOff && src.reqOff.length) ||
        src.allowed.open === false || src.allowed.middle === false || src.allowed.close === false;
      if (hasCond) {
        cur.fixedOff = src.fixedOff;
        cur.onlyDays = src.onlyDays;
        cur.allowed = src.allowed;
        cur.memo = src.memo || cur.memo;
        cur.maoAllowed = src.maoAllowed;
      }
      var merge = (cur.reqOff || []).slice();
      (src.reqOff || []).forEach(function (d) { if (merge.indexOf(d) < 0) merge.push(d); });
      cur.reqOff = merge;
      updated.push(src.name);
    });
    return { staff: list, added: added, updated: updated, replaced: [] };
  };

  /* CSV·TSV 텍스트 → 2차원 배열 (따옴표 처리) */
  S.parseDelimited = function (text) {
    var s = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var first = (s.split(/\r?\n/)[0] || '');
    var delim = first.split('\t').length > first.split(',').length ? '\t' : ',';
    var rows = [], row = [], cell = '', quoted = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (quoted) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
        } else cell += ch;
        continue;
      }
      if (ch === '"') { quoted = true; continue; }
      if (ch === delim) { row.push(cell); cell = ''; continue; }
      if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; continue; }
      if (ch === '\r') continue;
      cell += ch;
    }
    row.push(cell);
    rows.push(row);
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  };

  /* =====================================================================
     일별 목표 매출 · VM·FV·SPT 제외 인시 · 인시매상고
     ===================================================================== */
  S.performance = function (state, weekStart, targets, opts) {
    opts = opts || {};
    var exclude = (opts.exclude || S.EXCLUDE_ROLES).map(function (r) { return String(r).toUpperCase(); });
    var band = opts.band || S.HOURLY_BAND;
    var dates = S.datesOf(weekStart);
    var days = dates.map(function (date, i) {
      var target = +((targets || {})[date]) || 0;
      var net = 0, excl = 0, all = 0, cnt = 0;
      (state.staff || []).forEach(function (s) {
        var id = ((state.assign || {})[s.name] || [])[i];
        if (S.isOff(id)) return;
        var hrs = S.hours(id);
        all += hrs;
        if (exclude.indexOf(String(s.role || '').toUpperCase()) >= 0) { excl += hrs; return; }
        net += hrs; cnt++;
      });
      var dow = S.dowOf(date);
      var b = (dow === 0 || dow === 6) ? band.weekend : band.weekday;
      var hourly = (target > 0 && net > 0) ? target / net : null;
      var status = hourly == null ? 'none' : (hourly < b.low ? 'low' : (hourly > b.high ? 'high' : 'ok'));
      return {
        date: date, dow: dow, target: target, hoursAll: all, hoursNet: net, excludedHours: excl,
        staffNet: cnt, hourly: hourly, band: b, status: status
      };
    });
    var sum = { target: 0, hoursNet: 0, hoursAll: 0, excludedHours: 0 };
    days.forEach(function (d) {
      sum.target += d.target; sum.hoursNet += d.hoursNet;
      sum.hoursAll += d.hoursAll; sum.excludedHours += d.excludedHours;
    });
    sum.hourly = (sum.target > 0 && sum.hoursNet > 0) ? sum.target / sum.hoursNet : null;
    return { days: days, total: sum };
  };
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.MS;
