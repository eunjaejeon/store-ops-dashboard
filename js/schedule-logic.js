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
  S.dowOf = function (k) { return S.parseKey(k).getDay(); };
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
      // 실제 WWS 주간 근무시간을 기본 목표로 사용 (자료가 있는 직원만)
      if (realHours > 0) {
        s.targetHours = Math.round(realHours);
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
    return dates.map(function (date, i) {
      var st = { date: date, dow: S.dowOf(date), open: 0, middle: 0, close: 0, total: 0, hours: 0, byShift: {} };
      state.staff.forEach(function (s) {
        var id = (state.assign[s.name] || [])[i];
        if (S.isOff(id)) return;
        var k = S.kindOf(id);
        st[k]++;
        st.total++;
        st.byShift[id] = (st.byShift[id] || 0) + 1;
        st.hours += S.hours(id);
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

      // 주 최대 근무시간
      if (total > s.maxHours + 0.01) {
        items.push({
          type: 'hours', severity: 'error', date: dates[0], dayIdx: -1, staff: s.name,
          message: s.name + ' · 주 ' + total.toFixed(1) + '시간 (최대 ' + s.maxHours + '시간 초과)'
        });
      } else if (total > s.targetHours + 0.01) {
        items.push({
          type: 'hours', severity: 'warn', date: dates[0], dayIdx: -1, staff: s.name,
          message: s.name + ' · 주 ' + total.toFixed(1) + '시간 (목표 ' + s.targetHours + '시간 초과)'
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
    });

    // 심각도 정렬
    var rank = { error: 0, warn: 1 };
    items.sort(function (a, b) { return (rank[a.severity] - rank[b.severity]) || (a.dayIdx - b.dayIdx); });

    var counts = { error: 0, warn: 0, mao: 0, fixed: 0, req: 0, coverage: 0, hours: 0, unavailable: 0, consecutive: 0 };
    items.forEach(function (it) {
      counts[it.severity]++;
      counts[it.type] = (counts[it.type] || 0) + 1;
    });
    return { items: items, counts: counts, dayStats: dayStats, staffStats: staffStats, dates: dates };
  };

  /* ---------- 자동 생성 ---------- */
  S.autoGenerate = function (state, weekStart, opts) {
    opts = opts || {};
    var dates = S.datesOf(weekStart);
    var assign = {};
    state.staff.forEach(function (s) { assign[s.name] = ['', '', '', '', '', '', '']; });

    var staff = state.staff;
    var used = {}; // name -> [hours, days]
    staff.forEach(function (s) { used[s.name] = { hours: 0, days: 0 }; });

    // 하루 최대 근무일수: 목표시간 / 8
    function maxDays(s) { return Math.max(1, Math.min(6, Math.round(s.targetHours / 8) + (s.targetHours < 24 ? 1 : 0))); }

    function cando(s, d, id) {
      var date = dates[d], dow = S.dowOf(date);
      if (s.fixedOff && s.fixedOff.indexOf(dow) >= 0) return false;
      if (s.onlyDays && s.onlyDays.length && s.onlyDays.indexOf(dow) < 0) return false;
      if (s.reqOff && s.reqOff.indexOf(date) >= 0) return false;
      if (s.allowed && s.allowed[S.kindOf(id)] === false) return false;
      var u = used[s.name];
      if (u.days >= maxDays(s)) return false;
      if (u.hours + S.hours(id) > s.maxHours + 0.01) return false;
      return true;
    }

    function score(s, d, id) {
      var kind = S.kindOf(id);
      var u = used[s.name];
      var deficit = s.targetHours - u.hours;
      var sc = deficit * 1.0;
      sc += (s.pref && s.pref[kind] ? s.pref[kind] : 0) * 0.9;
      // 마감 배정 시: 다음날 오픈에 꼭 필요한(오픈 선호가 강한) 직원은 감점
      if (kind === 'close') sc -= (s.pref && s.pref.open ? s.pref.open : 0) * 0.8;
      if (kind === 'open') sc -= (s.pref && s.pref.close ? s.pref.close : 0) * 0.8;
      // 남은 날 배분: 앞쪽에서 인원을 태우지 않고 주 후반까지 남겨 둔다
      sc -= u.days * (1 + (6 - d) * 0.35);
      sc += Math.random() * 0.6;
      return sc;
    }

    // 시프트 종류별 변형(짧은 근무 포함) — 남은 시간에 맞춰 고른다
    var VARIANTS = {
      open: ['open', 'late9', 'open10', 'open6'],
      middle: ['middle'],
      close: ['close', 'close6', 'close4']
    };

    function variantFor(s, kind) {
      var u = used[s.name];
      var rem = s.targetHours - u.hours;
      var list = VARIANTS[kind] || [kind];
      var best = null, bestDiff = 1e9;
      for (var i = 0; i < list.length; i++) {
        var id = list[i], h = S.hours(id);
        if (u.hours + h > s.maxHours + 0.01) continue;
        var diff = rem >= h ? (rem - h) * 0.6 : (h - rem) * 1.5;
        if (diff < bestDiff) { bestDiff = diff; best = id; }
      }
      if (!best) {
        var minH = 1e9;
        for (var j = 0; j < list.length; j++) {
          var hh = S.hours(list[j]);
          if (u.hours + hh <= s.maxHours + 0.01 && hh < minH) { minH = hh; best = list[j]; }
        }
      }
      return best;
    }

    for (var d = 0; d < 7; d++) {
      var dow = S.dowOf(dates[d]);
      var need = (state.needs && state.needs[dow]) || { open: 0, middle: 0, close: 0 };
      var prevClosed = {};
      if (d > 0) {
        staff.forEach(function (s) {
          if (S.kindOf(assign[s.name][d - 1]) === 'close') prevClosed[s.name] = 1;
        });
      }

      function fill(idKind, count, key) {
        for (var n = 0; n < count; n++) {
          var best = null, bestScore = -1e9, bestId = null;
          for (var i = 0; i < staff.length; i++) {
            var s = staff[i];
            if (assign[s.name][d]) continue;
            // 마오 방지: 어제 마감한 직원은 오늘 오픈 불가
            if (idKind === 'open' && prevClosed[s.name]) continue;
            if (key) { // 직급 지정(관리자)
              if (key.roles && key.roles.indexOf(s.role) < 0) continue;
              if (key.picked && key.picked[s.name]) continue;
            }
            if (!cando(s, d, idKind)) continue;
            var vid = variantFor(s, idKind, d);
            if (!vid) continue;
            var sc = score(s, d, idKind);
            if (sc > bestScore) { bestScore = sc; best = s; bestId = vid; }
          }
          if (!best) return;
          assign[best.name][d] = bestId;
          used[best.name].hours += S.hours(bestId);
          used[best.name].days += 1;
          if (key && key.picked) key.picked[best.name] = 1;
        }
      }

      var managers = { roles: MS.MANAGER_ROLES || ['SM', 'FM', 'MMC', 'LD'] };
      // 관리자 오픈 1명 + 마감 1명 먼저 확보
      var mgrOpen = { roles: managers.roles, picked: {} };
      var mgrClose = { roles: managers.roles, picked: {} };
      fill('open', 1, mgrOpen);
      if (need.close > 0) fill('close', 1, mgrClose);

      fill('open', Math.max(0, (need.open || 0) - 1), null);
      fill('close', Math.max(0, (need.close || 0) - 1), null);
      fill('middle', need.middle || 0, null);
    }

    // 마오 수리: 어제 마감 → 오늘 오픈인 직원을 교체/이동
    function repair() {
      for (var d = 1; d < 7; d++) {
        for (var i = 0; i < staff.length; i++) {
          var s = staff[i];
          if (S.kindOf(assign[s.name][d - 1]) !== 'close') continue;
          if (assign[s.name][d] !== 'open') continue;
          var fixed = false;
          for (var j = 0; j < staff.length && !fixed; j++) {
            var x = staff[j];
            if (x.name === s.name) continue;
            var cur = assign[x.name][d];
            if (cur !== 'middle' && cur !== '' && cur !== 'off') continue;
            if (S.kindOf(assign[x.name][d - 1]) === 'close') continue; // x는 오픈 가능해야
            if (!cando(x, d, 'open')) continue;
            var dowX = S.dowOf(dates[d]);
            if (x.fixedOff && x.fixedOff.indexOf(dowX) >= 0) continue;
            if (x.onlyDays && x.onlyDays.length && x.onlyDays.indexOf(dowX) < 0) continue;
            if (x.allowed && x.allowed.open === false) continue;
            // 교환: s ↔ x
            var before = cur;
            assign[s.name][d] = before || 'off';
            assign[x.name][d] = 'open';
            fixed = true;
          }
        }
      }
    }
    repair();

    // 빈칸은 off로 정리
    staff.forEach(function (s) {
      assign[s.name] = assign[s.name].map(function (id) { return id || 'off'; });
    });
    return assign;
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
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.MS;
