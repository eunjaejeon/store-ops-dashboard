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
    });

    // 심각도 정렬
    var rank = { error: 0, warn: 1 };
    items.sort(function (a, b) { return (rank[a.severity] - rank[b.severity]) || (a.dayIdx - b.dayIdx); });

    var counts = { error: 0, warn: 0, mao: 0, fixed: 0, req: 0, coverage: 0, hours: 0, unavailable: 0, consecutive: 0, manager: 0 };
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

    // 하루 최대 근무일수: 목표시간 / 8 (평일 4시간 고정 직원은 4시간씩)
    var FOUR_RE = /4\s*시간|09:00\s*[-~–]\s*13:30|9\s*[-~–]\s*13:30/;
    function fixed4(s) {
      return String(s.role || '').toUpperCase() === 'SPT' || FOUR_RE.test(s.memo || '');
    }
    function maxDays(s) {
      if (fixed4(s)) return Math.max(1, Math.min(6, Math.ceil((s.targetHours || 20) / 4)));
      return Math.max(1, Math.min(6, Math.round(s.targetHours / 8) + (s.targetHours < 24 ? 1 : 0)));
    }

    function cando(s, d, id) {
      var date = dates[d], dow = S.dowOf(date);
      if (fixed4(s) && (dow === 0 || dow === 6)) return false;   // 평일만 근무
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
      // 평일 4시간 고정(SPT)은 오전 자리에 먼저 넣는다
      if (fixed4(s) && kind === 'open') sc += 30;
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
      // 평일 4시간 고정(SPT) → 오전 4시간(spt4) · 마감 4시간(close4)
      if (fixed4(s)) {
        var want = kind === 'close' ? 'close4' : 'spt4';
        if (S.tpl(want) && u.hours + S.hours(want) <= s.maxHours + 0.01) return want;
      }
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

    /* (1) 관리자(SM·MMC·FM) 오픈·마감 슬롯을 먼저 확보한다.
       날마다 오픈 1명·마감 1명이 필요하므로, 한 사람이 몰리지 않게 하루씩 짜 보면서
       가장 많은 날을 채우는 배치를 고른다. 못 채운 날은 검증 경고로 남는다. */
    var DM = MS.DUTY_MANAGERS || ['SM', 'MMC', 'FM'];
    function isDM(s) { return DM.indexOf(String(s.role || '').toUpperCase()) >= 0; }
    function needOf(dd) {
      return (state.needs && state.needs[S.dowOf(dates[dd])]) || { open: 0, middle: 0, close: 0 };
    }
    function assignOne(s, dd, kind) {
      var vid = variantFor(s, kind);
      if (!vid) return false;
      assign[s.name][dd] = vid;
      used[s.name].hours += S.hours(vid);
      used[s.name].days += 1;
      return true;
    }

    var dms = staff.filter(isDM);
    var byName = {};
    staff.forEach(function (s) { byName[s.name] = s; });
    var mgrPlan = [], mgrLoad = {}, mgrBest = { score: -1, plan: null }, mgrNodes = 0;
    dms.forEach(function (s) { mgrLoad[s.name] = 0; });

    function mgrDfs(d, score, prevClose) {
      mgrNodes++;
      if (score > mgrBest.score) { mgrBest.score = score; mgrBest.plan = JSON.parse(JSON.stringify(mgrPlan)); }
      if (d >= 7 || mgrNodes > 30000) return;
      var n = needOf(d);
      var needOpen = (n.open || 0) > 0, needClose = (n.close || 0) > 0;
      if (!needOpen && !needClose) { mgrDfs(d + 1, score, ''); return; }

      var cand = dms.filter(function (s) {
        return mgrLoad[s.name] < maxDays(s) && (cando(s, d, 'open') || cando(s, d, 'close'));
      });
      // 남은 근무일수가 많은 사람부터
      cand.sort(function (a, b) {
        return (maxDays(b) - mgrLoad[b.name]) - (maxDays(a) - mgrLoad[a.name]);
      });
      var openList = needOpen
        ? cand.filter(function (s) { return cando(s, d, 'open') && s.name !== prevClose; })
        : [];
      if (!openList.length) openList = [null];

      for (var oi = 0; oi < openList.length; oi++) {
        var os = openList[oi];
        if (os) { mgrLoad[os.name]++; mgrPlan[d] = mgrPlan[d] || {}; mgrPlan[d].open = os.name; }
        var closeList = needClose
          ? cand.filter(function (t) {
            return cando(t, d, 'close') && (!os || t.name !== os.name) && mgrLoad[t.name] < maxDays(t);
          })
          : [null];
        if (!closeList.length) closeList = [null];
        for (var cj = 0; cj < closeList.length; cj++) {
          var cs = closeList[cj];
          if (cs) { mgrLoad[cs.name]++; mgrPlan[d].close = cs.name; }
          mgrDfs(d + 1, score + (os ? 1 : 0) + (cs ? 1 : 0), cs ? cs.name : '');
          if (cs) { mgrLoad[cs.name]--; delete mgrPlan[d].close; }
        }
        if (os) { mgrLoad[os.name]--; delete mgrPlan[d].open; }
      }
    }
    mgrDfs(0, 0, '');
    (mgrBest.plan || []).forEach(function (day, d) {
      if (!day) return;
      if (day.open && byName[day.open]) assignOne(byName[day.open], d, 'open');
      if (day.close && byName[day.close]) assignOne(byName[day.close], d, 'close');
    });

    for (var d = 0; d < 7; d++) {
      var dow = S.dowOf(dates[d]);
      var need = needOf(d);
      var prevClosed = {};
      if (d > 0) {
        staff.forEach(function (s) {
          if (S.kindOf(assign[s.name][d - 1]) === 'close') prevClosed[s.name] = 1;
        });
      }
      var haveOpen = 0, haveClose = 0;
      staff.forEach(function (s) {
        var k = S.kindOf(assign[s.name][d]);
        if (k === 'open') haveOpen++;
        else if (k === 'close') haveClose++;
      });

      function fill(idKind, count) {
        for (var n = 0; n < count; n++) {
          var best = null, bestScore = -1e9, bestId = null;
          for (var i = 0; i < staff.length; i++) {
            var s = staff[i];
            if (assign[s.name][d]) continue;
            // 평일 4시간 고정(SPT)은 오전 자리만
            if (fixed4(s) && idKind !== 'open') continue;
            // 마오 방지: 어제 마감한 직원은 오늘 오픈 불가
            if (idKind === 'open' && prevClosed[s.name]) continue;
            // 마오 방지: 내일 오픈이 잡힌 직원은 오늘 마감 불가
            if (idKind === 'close' && d < 6 && S.kindOf(assign[s.name][d + 1]) === 'open') continue;
            if (!cando(s, d, idKind)) continue;
            var vid = variantFor(s, idKind);
            if (!vid) continue;
            var sc = score(s, d, idKind);
            if (sc > bestScore) { bestScore = sc; best = s; bestId = vid; }
          }
          if (!best) return;
          assign[best.name][d] = bestId;
          used[best.name].hours += S.hours(bestId);
          used[best.name].days += 1;
        }
      }

      fill('open', Math.max(0, (need.open || 0) - haveOpen));
      fill('close', Math.max(0, (need.close || 0) - haveClose));
      fill('middle', need.middle || 0);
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
  var DAY_NOISE_RE = /수업|일정|일반|일시|휴일|평일|매일|익일|전일|당일|월급|수당|목적|금액|수입|일부|일대|월세/g;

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

  /* 고정휴무·근무조건 문구 해석
     '수토' / '토일 반고정' → 고정휴무, '금토일만 가능' → 가능 요일,
     '주말 마감 불가' → 메모(주 단위 조건은 모델 밖), '오픈만' → 가능 시프트 */
  S.parseConditionText = function (raw) {
    var memo = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    var out = {
      fixedOff: [], onlyDays: null,
      allowed: { open: true, middle: true, close: true },
      memo: memo, maoAllowed: /마오\s*가?능/.test(memo), lateStart: false
    };
    if (!memo) return out;

    var text = memo.replace(/\([^)]*\)/g, ' ');
    // '스탁리더 > 수일/월금 고정' 같은 업무 메모는 요일 제약이 아니다
    text = text.replace(/스탁\s*리더[^,;()]*(?:\/[^,;()]*)*/g, ' ');
    text = text.replace(/스탁\s*리필/g, ' ');

    var fixed = [], avail = [], only = false;
    var clauses = text.split(/[\/;·、\n]+/).map(function (t) { return t.trim(); }).filter(Boolean);

    clauses.forEach(function (clause) {
      if (/무관|상관\s*없|제한\s*없/.test(clause)) return;
      var clauseKind = condKind(clause);
      clause.split(',').map(function (t) { return t.trim(); }).filter(Boolean).forEach(function (part) {
        if (!part || /무관|상관\s*없|제한\s*없/.test(part)) return;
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
      var shifts = [], hours = 0;
      for (var i = 0; i < 7; i++) {
        var raw = cols.days.length ? row2[cols.days[i]] : '';
        var b = cols.detail >= 0 ? cols.detail + i * 5 : -1;
        var kind = b >= 0 ? row2[b + 3] : '';
        var dh = b >= 0 ? detailHours(row2, b) : 0;
        var id = S.parseShiftCell(b >= 0 ? row2[b] : '', { hours: dh, kind: kind, fallback: raw });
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

  /* 여러 시트 중 WWS 시트를 고르고, 여럿이면 가장 최신 주차 탭을 쓴다 */
  S.pickWWSSheet = function (sheets, opts) {
    var cands = [];
    (sheets || []).forEach(function (sh, i) {
      var rows = (sh && sh.rows) || [];
      if (!S.looksLikeWWS(rows)) return;
      var parsed = S.parseWWSTable(rows, opts);
      if (!parsed.staff.length) return;
      cands.push({ name: sh.name, rows: rows, parsed: parsed, index: i });
    });
    if (!cands.length) return null;
    cands.sort(function (a, b) {
      var ak = a.parsed.weekStart || '', bk = b.parsed.weekStart || '';
      if (ak !== bk) return ak < bk ? 1 : -1;
      return b.index - a.index;
    });
    var picked = cands[0];
    picked.otherSheets = cands.slice(1).map(function (c) { return c.name; });
    return picked;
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
        memo: memoText,
        maoAllowed: cond.maoAllowed,
        reqOff: S.parseReqOff(reqs.join(' '), year)
      }));
    });
    return out;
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
      cur.fixedOff = src.fixedOff;
      cur.onlyDays = src.onlyDays;
      cur.allowed = src.allowed;
      cur.memo = src.memo || cur.memo;
      cur.maoAllowed = src.maoAllowed;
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
