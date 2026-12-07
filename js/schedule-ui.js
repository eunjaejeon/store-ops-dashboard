/* =====================================================================
   WWS · DWS 스케줄 UI
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var S = MS.Sched;
  var U = MS.ScheduleUI = {};
  var STORE_BASE = 'seongsuiro.schedule.v2';

  /* 데모 저장본과 실데이터 저장본은 키를 나눠 둔다 (잠금 해제 후 데모 12명이
     실데이터 41명을 덮어쓰지 않도록) */
  function storeKey() { return MS.storeKey ? MS.storeKey(STORE_BASE) : STORE_BASE; }

  function sameDataset(s) {
    var mode = MS.DATA_MODE || 'demo';
    if (s.dataMode && s.dataMode !== mode) return false;
    var demoEmp = (s.staff || []).some(function (st) { return /^DEMO/i.test(String(st.empNo || '').trim()); });
    if (demoEmp !== (mode === 'demo')) return false;
    if (s.dataMode) return true;
    /* 예전 저장본(dataMode 없음) — 직원 이름이 지금 명단과 겹치는지로 판단 */
    var names = {};
    (MS.STAFF || []).forEach(function (st) { names[st.name] = 1; });
    var arr = s.staff || [];
    if (!arr.length) return false;
    var hit = 0;
    arr.forEach(function (st) { if (names[st.name]) hit++; });
    return hit >= Math.max(1, Math.ceil(arr.length * 0.6));
  }

  var state = null;
  var viol = {};      // name|dayIdx -> 'error'|'warn'
  var popCtx = null;  // 현재 팝오버 컨텍스트

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  /* 희망휴무 입력칸 표시 — 실제로 입력된 날짜만 보이고, 없으면 빈 칸 */
  function reqOffText(s) {
    return (s.reqOff || []).map(function (d) { return d.slice(5).replace('-', '/'); }).join(', ');
  }

  /* ---------------- 상태 ---------------- */
  function load() {
    var key = storeKey();
    var candidates = key === STORE_BASE ? [STORE_BASE] : [key, STORE_BASE];
    for (var ci = 0; ci < candidates.length; ci++) {
      try {
        var raw = localStorage.getItem(candidates[ci]);
        if (!raw) continue;
        var s = JSON.parse(raw);
        if (s && s.staff && s.weeks && sameDataset(s)) {
          // 새로 추가된 기본값 보정
          s.staff.forEach(function (st) {
            if (!st.allowed) st.allowed = { open: true, middle: true, close: true };
            if (!st.reqOff) st.reqOff = [];
            if (st.empNo == null) st.empNo = '';
            if (st.hired == null) st.hired = '';
            if (st.targetHours == null) st.targetHours = 40;
            if (st.maxHours == null) st.maxHours = 48;
            // 메모에 적어 둔 시간대·마감 조건을 저장분에도 반영
            if (!st.minStartByDay || !st.noCloseByDay || !st.dayKinds) {
              var mc = S.parseConditionText(st.memo || '');
              if (!st.minStartByDay) st.minStartByDay = mc.minStartByDay || {};
              if (!st.noCloseByDay) st.noCloseByDay = mc.noCloseByDay || {};
              if (!st.dayKinds) st.dayKinds = mc.dayKinds || {};
            }
          });
          if (!s.targets) s.targets = Object.assign({}, MS.DEC_TARGETS || {});
          if (!s.importedWeeks) s.importedWeeks = {};
          // 새로 추가된 기본 시프트 템플릿(예: 오전 4시간)을 기존 저장분에도 반영
          if (!s.templates) s.templates = [];
          S.migrateTemplates(s.templates, MS.TEMPLATES);
          s.dataMode = MS.DATA_MODE;
          S.migrateViews(s);
          if (candidates[ci] !== key) {
            try { localStorage.setItem(key, JSON.stringify(s)); } catch (e2) {}
          }
          return s;
        }
      } catch (e) { /* ignore */ }
    }
    var d = S.defaultState();
    var fresh = {
      weekStart: d.weekStart,
      staff: d.staff,
      weeks: (function () { var w = {}; w[d.weekStart] = d.assign; return w; })(),
      needs: d.needs,
      targets: Object.assign({}, MS.DEC_TARGETS || {}),
      templates: MS.TEMPLATES.slice(),
      importedWeeks: {},
      views: {}
    };
    S.migrateViews(fresh);
    return fresh;
  }

  function save() {
    state.dataMode = MS.DATA_MODE;
    try { localStorage.setItem(storeKey(), JSON.stringify(state)); } catch (e) { /* 용량 초과 무시 */ }
  }

  U.state = function () { return state; };

  function currentAssign() {
    var w = state.weeks[state.weekStart];
    if (!w) {
      w = state.weeks[state.weekStart] = {};
      w._dirty = true;
      state.staff.forEach(function (s) { w[s.name] = ['', '', '', '', '', '', '']; });
      S.weekViews(state, state.weekStart);   // 새 주 — 실제값은 아직 미등록
    }
    state.staff.forEach(function (s) { if (!w[s.name]) w[s.name] = ['', '', '', '', '', '', '']; });
    return w;
  }

  function viewState() {
    return {
      staff: state.staff,
      assign: currentAssign(),
      needs: state.needs,
      templates: state.templates
    };
  }

  /* ---------------- 렌더 ---------------- */
  U.render = function () {
    var vs = viewState();
    var res = S.validate(vs, state.weekStart);
    var perf = S.performance(vs, state.weekStart, state.targets);
    viol = {};
    res.items.forEach(function (it) {
      if (it.dayIdx < 0 || !it.staff) return;
      var key = it.staff + '|' + it.dayIdx;
      if (it.severity === 'error' || !viol[key]) viol[key] = it.severity;
    });
    renderWeekLabel();
    renderViews();
    renderKpi(res, perf);
    renderAlerts(res);
    renderDayStrip(res, perf);
    renderGrid(res, perf);
    renderStaff();
    renderNeeds();
    renderTpl();
  };

  /* ---------------- 인시매상고 표시 ---------------- */
  function statusChip(st) {
    var map = { ok: ['ok', '적정'], high: ['high', '높음'], low: ['low', '낮음'] };
    var m = map[st] || ['', '—'];
    return '<span class="chip ' + m[0] + '">' + m[1] + '</span>';
  }

  function perfHtml(p) {
    if (!p) return '';
    var out = '<span class="ph">제외 인시 <b>' + p.hoursNet.toFixed(1) + 'h</b></span>';
    if (p.hourly != null) {
      out += '<span class="ph"><b>₩' + (p.hourly / 10000).toFixed(1) + '만</b>/h</span>' + statusChip(p.status);
    } else if (p.target > 0) {
      out += '<span class="chip">인시 없음</span>';
    }
    return out;
  }

  function perfCurrent() {
    return S.performance(viewState(), state.weekStart, state.targets);
  }

  /* 목표 매출만 바뀔 때 화면 전체를 다시 그리지 않고 숫자만 갱신 */
  function repaintPerf() {
    var perf = perfCurrent();
    var dates = S.datesOf(state.weekStart);
    document.querySelectorAll('[data-perf]').forEach(function (n) {
      var i = dates.indexOf(n.getAttribute('data-perf'));
      if (i >= 0) n.innerHTML = perfHtml(perf.days[i]);
    });
    var hv = document.getElementById('kpiHourlyV'), hf = document.getElementById('kpiHourlyF');
    if (hv) hv.innerHTML = perf.total.hourly != null ? '₩' + (perf.total.hourly / 10000).toFixed(1) + '<small>만/h</small>' : '—';
    if (hf) hf.textContent = 'VM·FV·SPT 제외 ' + Math.round(perf.total.hoursNet) + 'h';
    var tv = document.getElementById('kpiTargetV'), tf = document.getElementById('kpiTargetF');
    if (tv) tv.innerHTML = perf.total.target ? MS.wonShort(perf.total.target) + '<small>원</small>' : '—';
    if (tf) tf.textContent = '일 입력 ' + perf.days.filter(function (d) { return d.target; }).length + '/7일';
    document.querySelectorAll('td[data-foot]').forEach(function (td) {
      var p = perf.days[dates.indexOf(td.getAttribute('data-date'))];
      if (!p) return;
      var k = td.getAttribute('data-foot');
      if (k === 'target') td.innerHTML = p.target ? MS.wonShort(p.target) : '—';
      else if (k === 'net') td.innerHTML = p.hoursNet.toFixed(0) + '<span class="hrs">h</span>';
      else td.innerHTML = p.hourly != null ? '<span class="hrs">₩' + (p.hourly / 10000).toFixed(1) + '만</span>' + statusChip(p.status) : '—';
    });
  }

  function renderWeekLabel() {
    var dates = S.datesOf(state.weekStart);
    var a = S.parseKey(dates[0]), b = S.parseKey(dates[6]);
    $('wkLabel').textContent = (a.getMonth() + 1) + '/' + a.getDate() + ' – ' + (b.getMonth() + 1) + '/' + b.getDate();
    $('wkLabel').title = state.weekStart + ' 주';
    updateRestoreButton();
  }

  /* 「WWS 실제값」 버튼 — 이 주에 업로드본이 있으면 그 주의 업로드본을, 없으면 이 주의 기본 실제값(시드)을 안내한다 */
  function updateRestoreButton() {
    var btn = $('btnRestore');
    if (!btn) return;
    var imp = S.importedWeek(state, state.weekStart);
    var act = S.actualInfo(state, state.weekStart);
    var seed = S.seedOfWeek(state.weekStart);
    if (imp) {
      btn.textContent = S.label(state.weekStart) + ' 업로드본';
      btn.title = '이 주에 업로드한 WWS 원본' + (imp.sheet ? '「' + imp.sheet + '」' : '') + '을 그대로 다시 불러옵니다 (다른 주로 이동하지 않습니다)';
    } else if (seed) {
      btn.textContent = S.label(state.weekStart) + ' 실제값';
      btn.title = '이 주의 실제 WWS 스케줄(기본 자료)을 그대로 다시 불러옵니다 (다른 주로 이동하지 않습니다)';
    } else {
      var seeds = S.seedWeeks();
      btn.textContent = 'WWS 실제값';
      btn.title = act.exists
        ? '이 주에는 업로드본·기본 자료가 없습니다 — 누르면 ' + (seeds.length ? S.label(seeds[0]) + ' 주 실제값으로 이동합니다' : '안내만 합니다')
        : '이 주에는 실제값이 없습니다' + (seeds.length ? ' — 누르면 ' + S.label(seeds[0]) + ' 주 실제값으로 이동합니다' : '');
    }
  }

  /* ---------------- 보기 탭 (실제값 · 자동 대안 · 저장 대안) ---------------- */
  function viewLabel(r) {
    if (r.kind === 'actual') return r.exists ? '📌 실제값' : '📌 실제값(미등록)';
    return '✨ ' + r.label;
  }

  function viewTip(r) {
    if (r.kind === 'actual') {
      if (!r.exists) return '이 주의 실제값이 아직 없습니다';
      if (r.from === 'import') return '업로드한 WWS 원본' + (r.sheet ? ' 「' + r.sheet + '」' : '') + ' 그대로입니다';
      if (r.from === 'seed') return 'WWS ' + S.label(state.weekStart) + ' 주 실제 스케줄입니다';
      return '직접 관리하는 실제값입니다';
    }
    var s = r.summary;
    var parts = [];
    if (s) {
      parts.push('위반 ' + s.errors + '건 · 경고 ' + s.warns + '건');
      parts.push('총 ' + s.hours + 'h · 주 최소 미달 ' + s.shortStaff + '명');
      parts.push('일별 인원 편차 ' + s.gap + '명');
    }
    if (r.kind === 'saved') parts.push('저장 대안 — 고치면 이 대안이 바뀝니다');
    return parts.join(' · ');
  }

  function viewInfoText(act, list) {
    if (act.kind === 'actual') {
      if (!act.exists) {
        var sd = S.seedOfWeek(state.weekStart);
        return '이 주의 실제값이 아직 없습니다 — WWS 불러오기 또는 ' + (sd ? S.label(state.weekStart) + ' 실제값 버튼' : '실제값 불러오기') + '으로 등록하세요.';
      }
      if (act.from === 'import') return '업로드본' + (act.sheet ? ' 「' + act.sheet + '」' : '') + '을 그대로 보는 중입니다.';
      if (act.from === 'seed') return 'WWS ' + S.label(state.weekStart) + ' 주 실제 스케줄(기본 자료)입니다.';
      return '직접 관리하는 실제값입니다.';
    }
    var autoCount = list.filter(function (x) { return x.kind === 'auto'; }).length;
    var savedCount = list.filter(function (x) { return x.kind === 'saved'; }).length;
    var head = act.kind === 'saved'
      ? '저장 대안 — 고치면 이 대안이 바뀝니다(그대로 두려면 대안 저장).'
      : '자동 생성 대안 — 자유롭게 고쳐도 실제값은 그대로입니다.';
    return head + ' 자동 ' + autoCount + '안 / 저장 ' + savedCount + '개';
  }

  function renderViews() {
    var box = $('schedViewTabs'), info = $('schedViewInfo');
    if (!box) return;
    var week = state.weekStart;
    var v = S.weekViews(state, week);
    var list = S.viewList(state, week);
    var html = '';
    list.forEach(function (r) {
      var badge = '';
      if (r.kind === 'actual') {
        if (!r.exists) badge = '<span class="vbadge off">없음</span>';
      } else {
        var s = r.summary;
        if (s) {
          var cls = s.errors ? 'err' : (s.warns ? 'warn' : 'ok');
          badge = '<span class="vbadge ' + cls + '" title="' + esc(viewTip(r)) + '">' +
            (s.errors ? '!' + s.errors : (s.warns ? '~' + s.warns : '✓')) + '</span>';
        }
      }
      html += '<button data-view="' + esc(r.id) + '" class="' + (r.id === v.active ? 'on' : '') + '" title="' +
        esc(viewTip(r)) + '">' + esc(viewLabel(r)) + badge + '</button>';
    });
    box.innerHTML = html;
    var act = S.viewById(state, week, v.active);
    if (info) {
      info.textContent = act ? viewInfoText(act, list) : '';
      info.title = act ? viewTip(act) : '';
    }
    box.querySelectorAll('button[data-view]').forEach(function (b) {
      b.addEventListener('click', function () { selectView(b.dataset.view); });
    });
    /* 「실제값으로 적용」은 실제값을 보고 있지 않을 때만 눌리는 버튼 */
    var applyBtn = $('btnApplyActual');
    if (applyBtn) {
      var onActual = v.active === 'actual';
      applyBtn.disabled = onActual;
      applyBtn.textContent = onActual ? '지금 실제값' : '이 안을 실제값으로 확정';
      applyBtn.title = onActual
        ? '지금 실제값을 보고 있습니다. 1·2·3안·저장 대안을 볼 때만 실제값으로 확정할 수 있습니다.'
        : '지금 보고 있는 안을 이 주의 실제값으로 확정합니다 (보고 있던 실제값은 덮어씁니다)';
    }
  }

  function selectView(id) {
    var rec = S.selectView(state, state.weekStart, id);
    if (!rec) {
      if (id === 'actual') { MS.toast('이 주의 실제값이 아직 없습니다. 「WWS 불러오기」로 원본을 읽거나 「' + S.label(state.weekStart) + ' 실제값」 버튼을 눌러 등록하세요.'); return; }
      MS.toast('그 대안을 찾지 못했습니다.', 'bad');
      return;
    }
    save();
    U.render();
  }

  U.saveVariant = function () {
    var week = state.weekStart;
    var n = S.viewList(state, week).filter(function (x) { return x.kind === 'saved'; }).length;
    var label = prompt('저장할 대안 이름', '저장 #' + (n + 1));
    if (label === null) return;
    var rec = S.saveVariant(state, week, (label || '').trim() || null);
    save();
    U.render();
    MS.toast('「' + rec.label + '」 대안을 저장했습니다 · 자동 생성을 다시 돌려도 남아 있습니다.', 'good');
  };

  U.deleteVariant = function () {
    var week = state.weekStart;
    var v = S.weekViews(state, week);
    var act = S.viewById(state, week, v.active);
    if (!act || act.kind === 'actual') { MS.toast('실제값은 삭제할 수 없습니다.'); return; }
    if (!confirm('「' + act.label + '」 대안을 삭제할까요?')) return;
    S.deleteVariant(state, week, act.id);
    save();
    U.render();
    MS.toast('「' + act.label + '」 대안을 삭제했습니다.', 'good');
  };

  /* 지금 보고 있는 안을 그 주의 실제값으로 등록 */
  U.applyActual = function () {
    var week = state.weekStart;
    var v = S.weekViews(state, week);
    var act = S.viewById(state, week, v.active);
    if (!act) return;
    if (act.kind === 'actual') {
      MS.toast('지금은 실제값을 보고 있습니다. 1·2·3안이나 저장 대안을 열어 둔 뒤 「이 안을 실제값으로 확정」을 누르세요.');
      return;
    }
    if (!confirm(S.label(week) + ' 주 실제값을 「' + act.label + '」 내용으로 바꿀까요?\n지금 실제값은 덮어씁니다.')) return;
    S.setActual(state, week, S.cloneAssign(state.weeks[week] || {}), { from: 'manual' });
    S.selectView(state, week, act.id);   // 보던 안을 그대로 보여 준다
    save();
    U.render();
    MS.toast('실제값을 「' + act.label + '」 내용으로 바꿨습니다.', 'good');
  };

  function renderKpi(res, perf) {
    var vs = viewState();
    var stats = S.staffStats(vs, state.weekStart);
    var totalHours = stats.reduce(function (s, x) { return s + x.hours; }, 0);
    var totalSlots = res.dayStats.reduce(function (s, d) { return s + d.total; }, 0);
    var needSlots = res.dayStats.reduce(function (s, d) {
      var n = state.needs[d.dow] || {};
      return s + (n.open || 0) + (n.middle || 0) + (n.close || 0);
    }, 0);
    var emptyCells = 0;
    state.staff.forEach(function (s) {
      (vs.assign[s.name] || []).forEach(function (id) { if (!id) emptyCells++; });
    });
    var targetDays = perf.days.filter(function (d) { return d.target; }).length;

    var cards = [
      { label: '주간 연인원', value: MS.num(totalSlots) + '<small>명</small>', foot: '필요 ' + MS.num(needSlots) + '명' },
      { label: '주간 총 인시', value: Math.round(totalHours) + '<small>h</small>', foot: '일평균 ' + Math.round(totalHours / 7) + 'h' , dark: true },
      { label: '목표 매출', id: 'kpiTarget', value: perf.total.target ? MS.wonShort(perf.total.target) + '<small>원</small>' : '—', foot: '일 입력 ' + targetDays + '/7일' },
      { label: '인시매상고', id: 'kpiHourly', value: perf.total.hourly != null ? '₩' + (perf.total.hourly / 10000).toFixed(1) + '<small>만/h</small>' : '—', foot: 'VM·FV·SPT 제외 ' + Math.round(perf.total.hoursNet) + 'h' },
      { label: '위반', value: (res.counts.error || 0) + '<small>건</small>', foot: '경고 ' + (res.counts.warn || 0) + '건' },
      { label: '마오', value: (res.counts.mao || 0) + '<small>건</small>', foot: (res.counts.mao ? '즉시 수정 필요' : '없음') },
      { label: '고정·희망휴무 충돌', value: ((res.counts.fixed || 0) + (res.counts.req || 0)) + '<small>건</small>', foot: '가능요일 위반 ' + (res.counts.unavailable || 0) },
      { label: '빈 칸', value: MS.num(emptyCells) + '<small>칸</small>', foot: '미배정 셀' }
    ];
    var box = $('schedKpi');
    box.className = 'kpi-grid k5';
    box.innerHTML = '';
    cards.forEach(function (c) {
      var node = el('div', 'kpi' + (c.dark ? ' dark' : ''),
        '<div class="label">' + c.label + '</div><div class="value">' + c.value + '</div><div class="foot">' + c.foot + '</div>');
      if (c.id) {
        node.querySelector('.value').id = c.id + 'V';
        node.querySelector('.foot').id = c.id + 'F';
      }
      if (c.label === '마오' && res.counts.mao) node.querySelector('.value').style.color = 'var(--red)';
      if (c.label === '위반' && res.counts.error) node.querySelector('.value').style.color = 'var(--red)';
      box.appendChild(node);
    });
  }

  var TYPE_LABEL = { mao: '마오', fixed: '고정휴무', req: '희망휴무', coverage: '인원', hours: '시간', short: '최소', unavailable: '불가', consecutive: '연속', manager: '관리자', fm: 'FM' };

  /* 지금 화면의 보기가 실제값인지 대안인지 한 줄로 알린다 */
  function weekSourceNote() {
    var week = state.weekStart;
    var v = S.weekViews(state, week);
    var act = S.actualInfo(state, week);
    var cur = state.weeks[week] || {};
    if (v.active === 'actual') {
      if (!act.exists) return '이 주의 실제값이 아직 없습니다 — 「WWS 불러오기」나 「' + S.label(state.weekStart) + ' 실제값」 버튼으로 등록할 수 있습니다.';
      if (act.from === 'import' && cur._dirty !== true) {
        return 'WWS ' + S.label(week) + ' 주 업로드본' + (act.sheet ? '「' + act.sheet + '」' : '') + '을 그대로 불러온 상태입니다. 원본 시트에서 발견된 충돌을 표시합니다.';
      }
      if (act.from === 'seed' && cur._dirty !== true) {
        return 'WWS ' + S.label(week) + ' 주 실제 스케줄을 그대로 불러온 상태입니다. 원본 시트에서 발견된 충돌을 표시합니다.';
      }
      return '';
    }
    var rec = S.viewById(state, week, v.active);
    if (!rec) return '';
    return '지금은 「' + rec.label + '」 ' + (rec.kind === 'saved' ? '저장 대안' : '자동 생성 대안') +
      '을 보는 중입니다 — 실제값은 바뀌지 않습니다.';
  }

  function renderAlerts(res) {
    var box = $('schedAlert');
    var note = weekSourceNote();
    var noteHtml = note ? '<div class="alert-note">' + esc(note) + '</div>' : '';
    if (!res.items.length) {
      box.innerHTML = noteHtml + '<div class="alert green"><div class="head">✓ 충돌 없음</div><div style="font-size:12.5px;color:#1d6b46">마오·고정휴무·희망휴무·인원 부족 모두 통과했습니다.</div></div>';
      return;
    }
    var errors = res.items.filter(function (i) { return i.severity === 'error'; });
    var warns = res.items.filter(function (i) { return i.severity === 'warn'; });
    var html = noteHtml +
      '<div class="alert red"><div class="head">⚠ 즉시 확인 ' + errors.length + '건' +
      (warns.length ? ' <span style="font-weight:500;color:var(--ink-2)">· 경고 ' + warns.length + '건</span>' : '') + '</div><ul>';
    res.items.slice(0, 40).forEach(function (it) {
      html += '<li class="' + (it.severity === 'warn' ? 'warn' : '') + '" data-name="' + esc(it.staff || '') + '" data-day="' + it.dayIdx + '">' +
        '<span class="mark">' + (TYPE_LABEL[it.type] || '확인') + '</span><span>' + esc(it.message) + '</span></li>';
    });
    if (res.items.length > 40) html += '<li class="warn"><span class="mark">…</span><span>외 ' + (res.items.length - 40) + '건</span></li>';
    html += '</ul></div>';
    box.innerHTML = html;
    box.querySelectorAll('li[data-name]').forEach(function (li) {
      li.addEventListener('click', function () {
        var name = li.dataset.name, day = +li.dataset.day;
        var cell = document.querySelector('button.cell[data-name="' + CSS.escape(name) + '"][data-day="' + day + '"]');
        if (cell) {
          cell.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
          cell.focus({ preventScroll: true });
          cell.style.outline = '2px solid var(--red)';
          setTimeout(function () { cell.style.outline = ''; }, 1600);
        }
      });
    });
  }

  function renderDayStrip(res, perf) {
    var box = $('dayStrip');
    box.innerHTML = '';
    res.dayStats.forEach(function (st, i) {
      var need = state.needs[st.dow] || {};
      var p = perf.days[i];
      var node = el('div', 'day-card' + (st.dow === 0 || st.dow === 6 ? ' we' : ''));
      node.innerHTML =
        '<div class="dw">' + MS.WEEKDAY[st.dow] + '요일</div>' +
        '<div class="dt">' + S.label(st.date) + '</div>' +
        '<div class="nums">' +
        '<span>오픈 <b class="' + (st.open < (need.open || 0) ? 'short' : '') + '">' + st.open + '</b>/' + (need.open || 0) + '</span>' +
        '<span>미들 <b>' + st.middle + '</b>/' + (need.middle || 0) + '</span>' +
        '<span>마감 <b>' + st.close + '</b>/' + (need.close || 0) + '</span>' +
        '</div>' +
        '<label class="tgt-row">목표 <input type="number" min="0" step="100" data-tgt="' + st.date + '" value="' +
          (p && p.target ? Math.round(p.target / 10000) : '') + '" placeholder="만원">만원</label>' +
        '<div class="perf" data-perf="' + st.date + '">' + perfHtml(p) + '</div>';
      box.appendChild(node);
    });
    box.querySelectorAll('.short').forEach(function (n) { n.style.color = 'var(--red)'; });
    box.querySelectorAll('input[data-tgt]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var v = Math.max(0, Number(inp.value) || 0);
        state.targets[inp.getAttribute('data-tgt')] = Math.round(v) * 10000;
        save();
        repaintPerf();
      });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') inp.blur(); });
    });
  }

  function shiftClass(id) {
    if (!id) return '';
    if (id === 'off') return 'sh-off';
    if (id === 'annual') return 'sh-annual';
    if (id === 'daehu') return 'sh-daehu';
    if (id === 'edu') return 'sh-edu';
    if (id === 'sick') return 'sh-sick';
    return 'sh-' + id;
  }

  function renderGrid(res, perf) {
    var vs = viewState();
    var dates = S.datesOf(state.weekStart);
    var t = $('schedTable');
    var head = '<thead><tr><th style="text-align:left;padding-left:12px;min-width:118px">직원</th>';
    dates.forEach(function (d) {
      var dow = S.dowOf(d);
      var we = dow === 0 || dow === 6;
      var target = state.targets && state.targets[d];
      head += '<th class="' + (we ? 'we' : '') + '"><span class="d">' + S.label(d) + '</span>' +
        '<span class="n">' + MS.WEEKDAY[dow] + (target ? ' · ' + MS.wonShort(target) : '') + '</span></th>';
    });
    head += '</tr></thead>';

    var body = '<tbody>';
    state.staff.forEach(function (s) {
      var row = vs.assign[s.name] || [];
      var hrs = 0;
      row.forEach(function (id) { if (!S.isOff(id)) hrs += S.hours(id); });
      body += '<tr data-name="' + esc(s.name) + '">';
      body += '<td class="name-cell"><span class="nm">' + esc(s.name) + '</span><span class="role">' + esc(s.role) + '</span>' +
        (s.empNo ? '<span class="emp" title="사번">' + esc(s.empNo) + '</span>' : '') +
        '<span class="hrs ' + (hrs > s.maxHours + 0.01 ? 'over' : '') + '" title="주 최소 ' + (s.targetHours || 0) + '시간 이상">' +
        (hrs ? hrs.toFixed(1) + 'h' : '0h') + ' / 최소 ' + (s.targetHours || 0) + 'h</span></td>';
      row.forEach(function (id, i) {
        var dow = S.dowOf(dates[i]);
        var v = viol[s.name + '|' + i];
        var tdCls = v === 'error' ? 'err' : v === 'warn' ? 'warn' : '';
        var label = id ? S.shortName(id)
          : (s.fixedOff && s.fixedOff.indexOf(dow) >= 0 ? '고정휴무'
            : (s.onlyDays && s.onlyDays.indexOf(dow) < 0 ? '불가' : '—'));
        var cls = 'cell ' + shiftClass(id) + (!id ? ' empty-cell' : '');
        var mark = v ? '<span class="badge-mini ' + (v === 'warn' ? 'w' : '') + '">!</span>' : '';
        body += '<td class="' + tdCls + '"><button class="' + cls + '" data-name="' + esc(s.name) + '" data-day="' + i + '">' +
          esc(label) + mark + '</button></td>';
      });
      body += '</tr>';
    });
    body += '</tbody>';

    var foot = '<tfoot>';
    var rowsDef = [['open', '오픈'], ['middle', '미들'], ['close', '마감']];
    rowsDef.forEach(function (r) {
      foot += '<tr><td class="name-cell">' + r[1] + '</td>';
      res.dayStats.forEach(function (st) {
        var need = (state.needs[st.dow] || {})[r[0]] || 0;
        var short = st[r[0]] < need;
        foot += '<td class="cnt ' + (short ? 'short' : 'ok') + '">' + st[r[0]] + '/' + need + '</td>';
      });
      foot += '</tr>';
    });
    foot += '<tr><td class="name-cell">총원</td>';
    res.dayStats.forEach(function (st) {
      var need = state.needs[st.dow] || {};
      var needTotal = (need.open || 0) + (need.middle || 0) + (need.close || 0);
      foot += '<td class="cnt ' + (st.total < needTotal ? 'short' : '') + '">' + st.total + '<span class="hrs">' + st.hours.toFixed(0) + 'h</span></td>';
    });
    foot += '</tr>';
    foot += '<tr class="perf-foot"><td class="name-cell">목표 매출</td>';
    perf.days.forEach(function (p) {
      foot += '<td data-foot="target" data-date="' + p.date + '">' + (p.target ? MS.wonShort(p.target) : '—') + '</td>';
    });
    foot += '</tr><tr class="perf-foot"><td class="name-cell">제외 인시</td>';
    perf.days.forEach(function (p) {
      foot += '<td data-foot="net" data-date="' + p.date + '">' + p.hoursNet.toFixed(0) + '<span class="hrs">h</span></td>';
    });
    foot += '</tr><tr class="perf-foot"><td class="name-cell">인시매상고</td>';
    perf.days.forEach(function (p) {
      foot += '<td data-foot="hourly" data-date="' + p.date + '">' +
        (p.hourly != null ? '<span class="hrs">₩' + (p.hourly / 10000).toFixed(1) + '만</span>' + statusChip(p.status) : '—') + '</td>';
    });
    foot += '</tr></tfoot>';

    t.innerHTML = head + body + foot;

    t.querySelectorAll('button.cell').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        openPop(b, b.dataset.name, +b.dataset.day);
      });
      b.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        setCell(b.dataset.name, +b.dataset.day, pickNext(b.dataset.name, +b.dataset.day));
      });
    });
  }

  function pickNext(name, day) {
    // 우클릭: 다음 시프트로 순환
    var vs = viewState();
    var cur = (vs.assign[name] || [])[day] || '';
    var seq = S.templates().map(function (t) { return t.id; }).concat(['off', '']);
    var i = seq.indexOf(cur);
    return seq[(i + 1) % seq.length];
  }

  S.templates = function () { return (state && state.templates) || MS.TEMPLATES || []; };

  /* 메모에서 읽은 조건을 표에 함께 보여 준다 */
  function memoCondHtml(s) {
    var dayHead = { 0: '일', 1: '월', 2: '화', 3: '수', 4: '목', 5: '금', 6: '토' };
    var out = [];
    var ms = s.minStartByDay || {};
    Object.keys(ms).forEach(function (k) {
      out.push(dayHead[k] + ' ' + S.mmss(ms[k]) + '~');
    });
    var nc = s.noCloseByDay || {};
    if (nc[6] && nc[0]) out.push('주말 마감 불가');
    else {
      Object.keys(nc).forEach(function (k) { out.push(dayHead[k] + ' 마감 불가'); });
    }
    var dk = s.dayKinds || {};
    Object.keys(dk).forEach(function (k) {
      var r = dk[k] || {};
      var parts = [];
      if (r.kinds && r.kinds.length && r.kinds.length < 3) {
        parts.push(r.kinds.map(function (x) { return ({ open: '오픈', middle: '미들', close: '마감' })[x]; }).join('/'));
      }
      if (r.len) parts.push(r.len + '시간');
      if (parts.length) out.push(dayHead[k] + ' ' + parts.join(' '));
    });
    if (!out.length) return '';
    return '<div class="cap" style="margin-top:2px;color:var(--muted)">메모 조건: ' + esc(out.join(' · ')) + '</div>';
  }

  function renderStaff() {
    var t = $('staffTable');
    var dayHead = ['월', '화', '수', '목', '금', '토', '일'];
    var order = [1, 2, 3, 4, 5, 6, 0];
    var html = '<thead><tr>' +
      '<th style="min-width:86px">이름</th><th style="min-width:52px">직급</th>' +
      '<th>고정휴무</th><th>가능 요일</th><th style="min-width:104px">희망휴무</th>' +
      '<th style="min-width:104px">가능 시프트</th><th style="min-width:64px" title="주간 최소 근무시간 — 이 시간 이상 배정됩니다">주 최소</th><th style="min-width:64px">주 최대</th>' +
      '<th>마오</th><th style="min-width:150px">메모</th><th></th></tr></thead><tbody>';

    state.staff.forEach(function (s) {
      var fixed = s.fixedOff || [];
      var only = s.onlyDays;
      html += '<tr data-name="' + esc(s.name) + '">';
      html += '<td><input type="text" data-f="name" value="' + esc(s.name) + '"></td>';
      html += '<td><input type="text" data-f="role" value="' + esc(s.role) + '" style="width:48px"></td>';
      html += '<td><div class="daytog danger">' + order.map(function (d) {
        return '<button data-f="fixed" data-dow="' + d + '" class="' + (fixed.indexOf(d) >= 0 ? 'on' : '') + '">' + dayHead[d === 0 ? 6 : d - 1] + '</button>';
      }).join('') + '</div></td>';
      html += '<td><div class="daytog">' + order.map(function (d) {
        var on = !only || only.indexOf(d) >= 0;
        return '<button data-f="only" data-dow="' + d + '" class="' + (on ? 'on' : '') + '">' + dayHead[d === 0 ? 6 : d - 1] + '</button>';
      }).join('') + '</div></td>';
      html += '<td><input type="text" data-f="reqOff" value="' + esc(reqOffText(s)) + '" placeholder="없음" title="12/14 · 2026-12-14 처럼 날짜를 직접 적을 수 있습니다 (쉼표로 여러 날)"></td>';
      html += '<td><span class="chk"><input type="checkbox" data-f="al-open" ' + (s.allowed.open !== false ? 'checked' : '') + '>오픈</span>' +
        '<span class="chk" style="margin-left:4px"><input type="checkbox" data-f="al-middle" ' + (s.allowed.middle !== false ? 'checked' : '') + '>미들</span>' +
        '<span class="chk" style="margin-left:4px"><input type="checkbox" data-f="al-close" ' + (s.allowed.close !== false ? 'checked' : '') + '>마감</span></td>';
      html += '<td><input type="number" data-f="target" value="' + (s.targetHours || 0) + '" min="0" max="60" step="1"></td>';
      html += '<td><input type="number" data-f="max" value="' + (s.maxHours || 0) + '" min="0" max="80" step="1"></td>';
      html += '<td><input type="checkbox" data-f="mao" ' + (s.maoAllowed ? 'checked' : '') + '></td>';
      html += '<td><input type="text" data-f="memo" value="' + esc(s.memo || '') + '">' + memoCondHtml(s) + '</td>';
      html += '<td><button class="btn ghost small" data-f="del" title="직원 삭제" style="padding:2px 7px">×</button></td>';
      html += '</tr>';
    });
    html += '</tbody>';
    t.innerHTML = html;

    t.querySelectorAll('tr[data-name]').forEach(function (tr) {
      var name = tr.dataset.name;
      var s = state.staff.filter(function (x) { return x.name === name; })[0];
      if (!s) return;

      tr.querySelectorAll('button[data-f="fixed"], button[data-f="only"]').forEach(function (b) {
        b.addEventListener('click', function () {
          var dow = +b.dataset.dow;
          if (b.dataset.f === 'fixed') {
            s.fixedOff = s.fixedOff || [];
            var i = s.fixedOff.indexOf(dow);
            if (i >= 0) s.fixedOff.splice(i, 1); else s.fixedOff.push(dow);
          } else {
            if (!s.onlyDays) s.onlyDays = [0, 1, 2, 3, 4, 5, 6];
            var j = s.onlyDays.indexOf(dow);
            if (j >= 0) s.onlyDays.splice(j, 1); else s.onlyDays.push(dow);
            if (s.onlyDays.length === 7) s.onlyDays = null;
            if (s.onlyDays && s.onlyDays.length === 0) s.onlyDays = [dow];
          }
          save();
          U.render();
        });
      });

      tr.querySelectorAll('input[data-f]').forEach(function (inp) {
        var f = inp.dataset.f;
        if (f === 'del') {
          inp.addEventListener('click', function () {
            if (!confirm(s.name + ' 님을 목록에서 삭제할까요? (스케줄 배정도 함께 지워집니다)')) return;
            state.staff = state.staff.filter(function (x) { return x.name !== s.name; });
            Object.keys(state.weeks).forEach(function (w) { delete state.weeks[w][s.name]; });
            save(); U.render();
          });
          return;
        }
        inp.addEventListener('change', function () {
          if (f === 'name') {
            var nv = inp.value.trim();
            if (!nv || nv === s.name) { inp.value = s.name; return; }
            var old = s.name;
            s.name = nv;
            Object.keys(state.weeks).forEach(function (w) {
              if (state.weeks[w][old]) { state.weeks[w][nv] = state.weeks[w][old]; delete state.weeks[w][old]; }
            });
          } else if (f === 'role') {
            s.role = inp.value.trim().toUpperCase();
            if (MS.ROLE_HOURS[s.role]) { s.targetHours = MS.ROLE_HOURS[s.role]; s.maxHours = s.targetHours + 8; }
          } else if (f === 'target') {
            s.targetHours = Math.max(0, +inp.value || 0);
            if (s.maxHours < s.targetHours) s.maxHours = s.targetHours + 8;
          } else if (f === 'max') {
            s.maxHours = Math.max(0, +inp.value || 0);
          } else if (f === 'mao') {
            s.maoAllowed = inp.checked;
          } else if (f === 'memo') {
            s.memo = inp.value;
            // 메모에 적은 '주말 마감 불가', '목 16시 이후' 같은 조건을 바로 다시 읽는다
            var mc2 = S.parseConditionText(s.memo || '');
            s.minStartByDay = mc2.minStartByDay || {};
            s.noCloseByDay = mc2.noCloseByDay || {};
            s.dayKinds = mc2.dayKinds || {};
          } else if (f === 'reqOff') {
            s.reqOff = S.parseReqOffText(inp.value, state.weekStart);
            inp.value = reqOffText(s);
          } else if (f.indexOf('al-') === 0) {
            var k = f.slice(3);
            s.allowed[k] = inp.checked;
          }
          save();
          U.render();
        });
      });
    });
  }

  function renderNeeds() {
    var box = $('needList');
    var order = [1, 2, 3, 4, 5, 6, 0];
    var html = '<table class="data"><thead><tr><th>요일</th><th class="num">오픈</th><th class="num">미들</th><th class="num">마감</th><th class="num">합계</th></tr></thead><tbody>';
    order.forEach(function (d) {
      var n = state.needs[d] || { open: 0, middle: 0, close: 0 };
      html += '<tr data-dow="' + d + '"><td class="nm">' + MS.WEEKDAY[d] + '</td>' +
        '<td class="num"><input type="number" data-k="open" value="' + (n.open || 0) + '" style="width:52px;text-align:right;border:1px solid var(--line);border-radius:6px;padding:3px 5px"></td>' +
        '<td class="num"><input type="number" data-k="middle" value="' + (n.middle || 0) + '" style="width:52px;text-align:right;border:1px solid var(--line);border-radius:6px;padding:3px 5px"></td>' +
        '<td class="num"><input type="number" data-k="close" value="' + (n.close || 0) + '" style="width:52px;text-align:right;border:1px solid var(--line);border-radius:6px;padding:3px 5px"></td>' +
        '<td class="num">' + ((n.open || 0) + (n.middle || 0) + (n.close || 0)) + '</td></tr>';
    });
    html += '</tbody></table>';
    box.innerHTML = html;
    box.querySelectorAll('input[data-k]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var d = +inp.closest('tr').dataset.dow;
        state.needs[d] = state.needs[d] || { open: 0, middle: 0, close: 0 };
        state.needs[d][inp.dataset.k] = Math.max(0, +inp.value || 0);
        save(); U.render();
      });
    });
  }

  function renderTpl() {
    var box = $('tplList');
    var html = '<div class="tpl-row" style="font-size:10.5px;color:var(--muted);border-bottom:1px solid var(--line)">' +
      '<span>이름</span><span>출근</span><span>퇴근</span><span>휴게(분)</span><span>실근무</span><span></span></div>';
    state.templates.forEach(function (t) {
      html += '<div class="tpl-row" data-id="' + esc(t.id) + '">' +
        '<input type="text" data-k="name" value="' + esc(t.name) + '">' +
        '<input type="time" data-k="start" value="' + t.start + '">' +
        '<input type="time" data-k="end" value="' + t.end + '">' +
        '<input type="number" data-k="brk" value="' + (t.brk || 0) + '" step="10" min="0">' +
        '<span class="hrs">' + S.hours(t.id).toFixed(1) + 'h</span>' +
        '<span></span></div>';
    });
    html += '';
    box.innerHTML = html;
    box.querySelectorAll('.tpl-row[data-id]').forEach(function (row) {
      row.querySelectorAll('input[data-k]').forEach(function (inp) {
        inp.addEventListener('change', function () {
          var t = state.templates.filter(function (x) { return x.id === row.dataset.id; })[0];
          if (!t) return;
          var k = inp.dataset.k;
          if (k === 'brk') t.brk = Math.max(0, +inp.value || 0);
          else t[k] = inp.value;
          save(); U.render();
        });
      });
    });
  }

  /* ---------------- 팝오버 ---------------- */
  function openPop(anchor, name, day) {
    var pop = $('shiftPop');
    var vs = viewState();
    var cur = (vs.assign[name] || [])[day] || '';
    var date = S.datesOf(state.weekStart)[day];
    var s = state.staff.filter(function (x) { return x.name === name; })[0];

    var html = '<div class="who">' + esc(name) + ' · ' + S.label(date) + ' (' + MS.WEEKDAY[S.dowOf(date)] + ')' +
      (s ? ' <span style="opacity:.6">' + esc(s.role) + '</span>' : '') + '</div>';
    /* 그 요일의 조건을 먼저 알리고, 조건에 어긋나는 시프트는 이유를 달아 흐리게 */
    var dow = S.dowOf(date), dayWhy = '', condText = '';
    if (s) {
      if (!S.staffAvailableOn(s, date)) {
        dayWhy = (s.fixedOff && s.fixedOff.indexOf(dow) >= 0) ? '고정휴무'
          : (s.reqOff && s.reqOff.indexOf(date) >= 0) ? '희망휴무'
            : (s.onlyDays && s.onlyDays.length && s.onlyDays.indexOf(dow) < 0) ? '가능 요일 아님'
              : '근무 불가';
      } else {
        condText = S.dayCondText(s, dow);
      }
    }
    var blocked = {};
    state.templates.forEach(function (t) {
      var why = s ? S.shiftBlockReason(s, date, t.id) : '';
      if (why) blocked[t.id] = why;
    });
    var caption = dayWhy
      ? '이 날은 근무할 수 없습니다 — ' + dayWhy
      : (condText ? MS.WEEKDAY[dow] + '요일 조건 — ' + condText + '만 배정할 수 있습니다' : '');
    if (caption) html += '<div class="cond">' + esc(caption) + '</div>';
    state.templates.forEach(function (t) {
      var h = S.hours(t.id);
      var why = blocked[t.id];
      html += '<button data-id="' + esc(t.id) + '"' + (why ? ' class="blocked" title="' + esc(why) + '"' : '') + '>' +
        '<span>' + esc(t.name) + (why ? ' <span class="why">' + esc(why) + '</span>' : '') + '</span>' +
        '<span class="t">' + t.start + '–' + t.end + ' · ' + h.toFixed(1) + 'h</span></button>';
    });
    html += '<div class="sep"></div>';
    MS.OFF_CODES.forEach(function (o) {
      html += '<button data-id="' + esc(o.id) + '"><span>' + esc(o.name) + '</span><span class="t">근무 없음</span></button>';
    });
    html += '<div class="sep"></div><button data-id=""><span>지우기</span><span class="t">빈 칸</span></button>';
    pop.innerHTML = html;
    pop.classList.add('open');

    var r = anchor.getBoundingClientRect();
    var pw = pop.offsetWidth, ph = pop.offsetHeight;
    var left = Math.min(window.innerWidth - pw - 10, Math.max(10, r.left + r.width / 2 - pw / 2));
    var top = r.bottom + 6;
    if (top + ph > window.innerHeight - 10) top = Math.max(10, r.top - ph - 6);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';

    popCtx = { name: name, day: day };

    pop.querySelectorAll('button[data-id]').forEach(function (b) {
      b.addEventListener('click', function () {
        setCell(name, day, b.dataset.id);
        closePop();
      });
    });
  }

  function closePop() {
    $('shiftPop').classList.remove('open');
    popCtx = null;
  }

  function setCell(name, day, id) {
    var a = currentAssign();
    if (!a[name]) a[name] = ['', '', '', '', '', '', ''];
    a[name][day] = id;
    a._dirty = true;
    save();
    U.render();
  }

  /* ---------------- 동작 ---------------- */
  U.auto = function () {
    var week = state.weekStart;
    var vs = viewState();
    var list = S.autoVariants(vs, week, { count: 3 });
    S.replaceAutoVariants(state, week, list);
    var rescued = (S.weekViews(state, week).rescued || []).slice();
    S.selectView(state, week, 'auto1');
    save();
    U.render();
    var saved = S.viewList(state, week).filter(function (x) { return x.kind === 'saved'; }).length;
    var worst = list.reduce(function (a, x) { return Math.max(a, x.summary.errors); }, 0);
    var msg = '자동 생성 3안 완료 · 위반 ' + list[0].summary.errors + '/' + list[1].summary.errors + '/' + list[2].summary.errors + '건';
    if (rescued.length) msg += ' · 고쳐 둔 ' + rescued.join('·') + '은 수정본으로 저장';
    else if (saved) msg += ' · 저장한 대안 ' + saved + '개 유지';
    MS.toast(msg, worst === 0 ? 'good' : 'bad');
  };

  U.restore = function () {
    var week = state.weekStart;

    // 1) 이 주에 업로드한 원본이 있으면 — 그 주에서 그대로 다시 불러온다 (주를 옮기지 않는다)
    var imp = S.importedWeek(state, week);
    if (imp) {
      if (S.weekMatchesImport(state, week)) {
        MS.toast('이 주(' + S.label(week) + ')는 업로드본' + (imp.sheet ? ' 「' + imp.sheet + '」' : '') + ' 그대로입니다. 「실제값」 탭에서 보고 있습니다.', 'good');
        S.selectView(state, week, 'actual');
        save(); U.render();
        return;
      }
      if (S.hasAssign(state.weeks[week]) &&
        !confirm(S.label(week) + ' 주 배정을 업로드본' + (imp.sheet ? ' 「' + imp.sheet + '」' : '') + ' 값으로 되돌립니다.\n계속할까요?')) return;
      S.restoreWeek(state, week);
      save();
      U.render();
      MS.toast('WWS ' + S.label(week) + ' 주 업로드본을 「실제값」 탭에 불러왔습니다.', 'good');
      return;
    }

    // 2) 이 주에 기본 실제값(시드)이 있으면 시드로 되돌린다 — 다른 주로 이동하지 않는다
    var seed = S.seedOfWeek(week);
    if (seed) {
      if (!S.weekMatchesSeed(state, week) && S.hasAssign(state.weeks[week]) &&
        !confirm(S.label(week) + ' 주 배정을 실제 WWS(기본 자료) 값으로 되돌립니다.\n계속할까요?')) return;
      S.restoreWeek(state, week);
      save();
      U.render();
      MS.toast('WWS ' + S.label(week) + ' 주 실제 스케줄을 「실제값」 탭에 불러왔습니다.', 'good');
      return;
    }

    // 3) 이 주의 실제값이 이미 등록돼 있으면 — 이 주를 그대로 둔다
    if (S.actualInfo(state, week).exists) {
      MS.toast('이 주(' + S.label(week) + ')는 실제값으로 등록되어 있습니다. 「실제값」 탭에서 볼 수 있습니다.');
      S.selectView(state, week, 'actual');
      save(); U.render();
      return;
    }

    // 4) 아무것도 없으면 — 기본 실제값이 있는 주로 이동할지 먼저 물어본다
    var seeds = S.seedWeeks();
    if (!seeds.length) { MS.toast('WWS 실제값 자료가 없습니다.', 'bad'); return; }
    var goWeek = seeds[0];
    if (!confirm('이 주(' + S.label(week) + ')에는 업로드본·기본 자료가 없습니다.\n' +
      S.label(goWeek) + ' 주 실제값(기본 자료)으로 이동해 불러올까요?')) return;
    S.restoreWeek(state, goWeek);
    save();
    U.render();
    MS.toast('WWS ' + S.label(goWeek) + ' 주 실제 스케줄을 불러왔습니다.');
  };

  U.clear = function () {
    if (!confirm('이번 주 배정을 모두 비울까요?')) return;
    var week = state.weekStart;
    var map = {};
    state.staff.forEach(function (s) { map[s.name] = ['', '', '', '', '', '', '']; });
    map._dirty = true;
    var v = S.weekViews(state, week);
    var rec = S.viewById(state, week, v.active);
    if (rec) rec.assign = map;          // 지금 보고 있는 보기 자체를 비운다
    state.weeks[week] = map;
    save();
    U.render();
  };

  U.moveWeek = function (delta) {
    state.weekStart = S.addDays(state.weekStart, delta * 7);
    save();
    U.render();
  };

  /* ---------------- 내보내기 ---------------- */
  function download(name, mime, text, bom) {
    var blob = new Blob([(bom ? '\uFEFF' : '') + text], { type: mime });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 200);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); resolve(); } catch (e) { reject(e); }
      ta.remove();
    });
  }

  function weekName() {
    return '성수이로_WWS_' + state.weekStart.replace(/-/g, '');
  }

  U.exportAs = function (kind) {
    var vs = viewState();
    if (kind === 'tsv') {
      var tsv = S.toTSV(S.toMatrix(vs, state.weekStart));
      copyText(tsv).then(function () {
        MS.toast('WWS 표를 복사했습니다 · 시트에 그대로 붙여넣기 하세요', 'good');
      }).catch(function () {
        MS.toast('복사가 차단되었습니다. CSV로 내려받아 주세요.', 'bad');
      });
      return;
    }
    if (kind === 'csv') {
      download(weekName() + '.csv', 'text/csv;charset=utf-8', S.toCSV(S.toMatrix(vs, state.weekStart)), true);
      MS.toast('CSV를 내려받았습니다.');
      return;
    }
    if (kind === 'xlsx') {
      if (!global.XLSX) { MS.toast('XLSX 라이브러리가 없습니다.', 'bad'); return; }
      var wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(S.toMatrix(vs, state.weekStart)), 'WWS');
      var stats = S.staffStats(vs, state.weekStart);
      var sum = [['이름', '직급', '근무일수', '주 근무시간', '최소', '최대']];
      stats.forEach(function (x) {
        var s = state.staff.filter(function (y) { return y.name === x.name; })[0];
        sum.push([x.name, x.role, x.days, +x.hours.toFixed(1), s ? s.targetHours : '', s ? s.maxHours : '']);
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), '요약');
      XLSX.writeFile(wb, weekName() + '.xlsx');
      MS.toast('XLSX를 내려받았습니다.');
      return;
    }
    if (kind === 'dws') {
      openDatePop();
    }
  };

  function openDatePop() {
    var anchor = document.querySelector('#exportSeg button[data-export="dws"]');
    var pop = $('shiftPop');
    var dates = S.datesOf(state.weekStart);
    var html = '<div class="who">DWS 서식 — 날짜 선택</div>';
    dates.forEach(function (d, i) {
      html += '<button data-date="' + d + '"><span>' + (S.parseKey(d).getMonth() + 1) + '/' + S.parseKey(d).getDate() + '</span><span class="t">' + MS.WEEKDAY[S.dowOf(d)] + '요일</span></button>';
    });
    pop.innerHTML = html;
    pop.classList.add('open');
    var r = anchor.getBoundingClientRect();
    var pw = pop.offsetWidth;
    pop.style.left = Math.min(window.innerWidth - pw - 10, Math.max(10, r.left - pw + r.width)) + 'px';
    pop.style.top = (r.bottom + 6) + 'px';
    pop.querySelectorAll('button[data-date]').forEach(function (b) {
      b.addEventListener('click', function () {
        var vs = viewState();
        var rows = S.toDWS(vs, b.dataset.date);
        copyText(S.toTSV(rows)).then(function () {
          MS.toast(S.label(b.dataset.date) + ' DWS 표를 복사했습니다 (' + (rows.length - 1) + '명)', 'good');
        }).catch(function () {
          download('DWS_' + b.dataset.date + '.csv', 'text/csv;charset=utf-8', S.toCSV(rows), true);
          MS.toast('복사 대신 CSV로 내려받았습니다.');
        });
        closePop();
      });
    });
  }

  /* ---------------- WWS 불러오기 ---------------- */
  function readText(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result || '')); };
      fr.onerror = function () { reject(fr.error || new Error('read error')); };
      fr.readAsText(file, 'utf-8');
    });
  }
  function readBuffer(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error || new Error('read error')); };
      fr.readAsArrayBuffer(file);
    });
  }

  function applyWws(cand) {
    var year = S.parseKey(state.weekStart).getFullYear();
    var parsed = cand.parsed || S.parseWWSTable(cand.rows, { year: year });
    if (!parsed.staff.length) { MS.toast('시트에서 직원을 찾지 못했습니다.', 'bad'); return; }

    var week = cand.weekStart || parsed.weekStart || state.weekStart;
    var old = state.weeks[week] || {};
    var hasAssign = Object.keys(old).some(function (k) {
      return k.charAt(0) !== '_' && (old[k] || []).some(Boolean);
    });
    if (hasAssign && !confirm(S.label(week) + ' 주 배정을 파일 값으로 바꿉니다.\n' +
      '직원별 수기 설정(가능 시프트·고정휴무·희망휴무·가능 요일·주 최소·주 최대·메모·마감 불가·시작 시각)은 그대로 둡니다.\n계속할까요?')) return;

    // 명단(이름·사번·직급) · 이번 주 배정 · 매출 목표만 반영하고,
    // 기존 직원의 수기 설정은 그대로 둔다 (js/schedule-logic.js applyWwsImport)
    var res = S.applyWwsImport(state, parsed, {
      week: week,
      sheet: cand.name,
      file: cand.file || cand.name,
      at: new Date().toISOString()
    });
    save();
    U.render();

    var msg = '「' + cand.name + '」에서 ' + parsed.staff.length + '명 · ' +
      (res && res.week ? S.label(res.week) + ' 주' : '주차 미확인') +
      (res && res.targets ? ' · 목표 매출 ' + res.targets + '일' : '');
    if (res && res.added.length) msg += ' · 신규 ' + res.added.length + '명 추가';
    if (res && res.kept.length) msg += ' · 기존 ' + res.kept.length + '명 설정 유지';
    if (res && res.absent.length) msg += ' · 파일에 없는 ' + res.absent.length + '명은 그대로 둠';
    if (cand.otherSheets && cand.otherSheets.length) msg += ' · 다른 탭(' + cand.otherSheets.join(', ') + ')은 건너뜀';
    MS.toast(msg, 'good');
  }

  U.importFile = function (file) {
    if (!file) return Promise.resolve();
    MS.toast(file.name + ' 읽는 중…');
    var fail = function (e) { MS.toast('파일을 읽지 못했습니다: ' + ((e && e.message) || e), 'bad'); };
    if (/\.(csv|tsv|txt)$/i.test(file.name || '')) {
      return readText(file).then(function (text) {
        applyWws({ name: file.name, file: file.name, rows: S.parseDelimited(text) });
      }).catch(fail);
    }
    if (!global.XLSX) { MS.toast('XLSX 라이브러리를 찾지 못했습니다.', 'bad'); return Promise.resolve(); }
    return readBuffer(file).then(function (buf) {
      var wb = global.XLSX.read(new Uint8Array(buf), { type: 'array' });
      var sheets = wb.SheetNames.map(function (n) {
        return {
          name: n,
          rows: global.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', blankrows: true })
        };
      });
      var picked = S.pickWWSSheet(sheets, {
        year: S.parseKey(state.weekStart).getFullYear(),
        weekStart: state.weekStart
      });
      if (!picked) { MS.toast('이름·직급 헤더가 있는 WWS 시트를 찾지 못했습니다.', 'bad'); return; }
      picked.file = file.name;
      applyWws(picked);
    }).catch(fail);
  };

  /* ---------------- 여러 명 추가 ---------------- */
  function openPaste() {
    var m = $('pasteModal');
    if (!m) return;
    m.hidden = false;
    var ta = $('pasteText');
    if (ta) { ta.value = ''; ta.focus(); }
    updatePastePreview();
  }
  function closePaste() {
    var m = $('pasteModal');
    if (m) m.hidden = true;
  }
  function updatePastePreview() {
    var ta = $('pasteText'), box = $('pastePreview');
    if (!ta || !box) return;
    var text = ta.value || '';
    if (!text.trim()) { box.textContent = ''; return; }
    var res = S.parseStaffPaste(text, { year: S.parseKey(state.weekStart).getFullYear() });
    var names = res.staff.slice(0, 4).map(function (s) { return s.name + '(' + s.role + ')'; });
    box.textContent = res.staff.length + '명 인식' +
      (names.length ? ' · ' + names.join(', ') + (res.staff.length > 4 ? ' 외' : '') : '') +
      (res.errors.length ? ' · 확인 필요 ' + res.errors.length + '줄' : '');
  }
  function applyPaste() {
    var ta = $('pasteText');
    if (!ta) return;
    var res = S.parseStaffPaste(ta.value || '', { year: S.parseKey(state.weekStart).getFullYear() });
    if (!res.staff.length) { MS.toast('추가할 직원을 찾지 못했습니다. 이름이 들어갔는지 확인해 주세요.', 'bad'); return; }
    var merged = S.mergeStaffList(state.staff, res.staff, 'merge');
    state.staff = merged.staff;
    save();
    U.render();
    closePaste();
    MS.toast('직원 ' + merged.added.length + '명 추가' +
      (merged.updated.length ? ' · ' + merged.updated.length + '명 갱신' : ''), 'good');
  }

  /* 명단(실데이터)의 근무 조건을 다시 읽어 온다 — 메모·고정휴무 등 '명단에 적힌 조건'만 반영하고
     가능 시프트 체크·주 최소/주 최대 시간·희망휴무는 그대로 둔다. */
  U.syncRosterConditions = function () {
    var roster = MS.STAFF || [];
    if (!roster.length) { MS.toast('명단 정보를 찾지 못했습니다.'); return; }
    var byEmp = {}, byName = {};
    roster.forEach(function (s) { if (s.empNo) byEmp[s.empNo] = s; byName[s.name] = s; });
    var changed = [];
    (state.staff || []).forEach(function (s) {
      var src = (s.empNo && byEmp[s.empNo]) || byName[s.name];
      if (!src) return;
      var srcMemo = String(src.memo || '').trim();
      if (!srcMemo || srcMemo === String(s.memo || '').trim()) return;
      changed.push({ s: s, src: src, srcMemo: srcMemo });
    });
    if (!changed.length) { MS.toast('명단과 다른 근무 조건이 없습니다.'); return; }
    var lines = changed.slice(0, 8).map(function (x) { return '· ' + x.s.name + ': ' + x.srcMemo; });
    if (changed.length > 8) lines.push('· 외 ' + (changed.length - 8) + '명');
    if (!confirm('명단의 근무 조건을 다시 읽어 ' + changed.length + '명에게 반영합니다.\n' +
      lines.join('\n') +
      '\n\n가능 시프트 체크·주 최소/주 최대 시간·희망휴무는 그대로 둡니다. 계속할까요?')) return;
    changed.forEach(function (x) {
      var c = S.parseConditionText(x.srcMemo);
      x.s.memo = x.srcMemo;
      x.s.fixedOff = (x.src.fixedOff || c.fixedOff || []).slice();
      if (x.src.onlyDays && x.src.onlyDays.length) x.s.onlyDays = x.src.onlyDays.slice();
      x.s.dayKinds = c.dayKinds || {};
      x.s.noCloseByDay = c.noCloseByDay || {};
      x.s.minStartByDay = c.minStartByDay || {};
    });
    save();
    U.render();
    MS.toast('명단 조건 반영 — ' + changed.map(function (x) { return x.s.name; }).join(', '), 'good');
  };

  /* ---------------- 희망휴무 일괄 관리 ---------------- */
  function openReqModal() {
    var m = $('reqModal');
    if (!m) return;
    m.hidden = false;
    var ta = $('reqText');
    if (ta) { ta.value = ''; ta.focus(); }
    var rep = $('reqReplace');
    if (rep) rep.checked = false;
    updateReqPreview();
  }
  function closeReqModal() {
    var m = $('reqModal');
    if (m) m.hidden = true;
  }
  function reqReplaceChecked() {
    var rep = $('reqReplace');
    return !!(rep && rep.checked);
  }
  function reqPreviewResult() {
    var ta = $('reqText');
    var copy = state.staff.map(function (s) { return { name: s.name, reqOff: (s.reqOff || []).slice() }; });
    return S.applyReqOffText(copy, (ta && ta.value) || '', {
      weekStart: state.weekStart, replace: reqReplaceChecked()
    });
  }
  function updateReqPreview() {
    var ta = $('reqText'), box = $('reqPreview');
    if (!ta || !box) return;
    if (!String(ta.value || '').trim()) { box.textContent = ''; return; }
    var res = reqPreviewResult();
    var names = res.applied.slice(0, 3).map(function (a) {
      return a.name + ' ' + a.dates.map(function (d) { return d.slice(5).replace('-', '/'); }).join('·');
    });
    box.textContent = res.applied.length + '명 · ' + res.changed + '일 반영' +
      (names.length ? ' · ' + names.join(', ') + (res.applied.length > 3 ? ' 외' : '') : '') +
      (res.unknown.length ? ' · 이름 확인: ' + res.unknown.join(', ') : '') +
      (res.errors.length ? ' · 형식 확인 ' + res.errors.length + '줄' : '');
  }
  function applyReq() {
    var ta = $('reqText');
    if (!ta) return;
    var res = S.applyReqOffText(state.staff, ta.value || '', {
      weekStart: state.weekStart, replace: reqReplaceChecked()
    });
    if (!res.applied.length) {
      MS.toast('반영할 희망휴무가 없습니다. "이름: 12/14, 12/19" 형태로 적어 주세요.', 'bad');
      return;
    }
    save();
    U.render();
    closeReqModal();
    var msg = '희망휴무 반영 — ' + res.applied.length + '명 · ' + res.changed + '일';
    if (res.unknown.length) msg += ' · 이름 확인 ' + res.unknown.join(', ');
    if (res.errors.length) msg += ' · 형식 확인 ' + res.errors.length + '줄';
    MS.toast(msg, (res.unknown.length || res.errors.length) ? 'bad' : 'good');
  }

  U.clearReqOff = function () {
    var total = 0;
    state.staff.forEach(function (s) { total += (s.reqOff || []).length; });
    if (!total) { MS.toast('지울 희망휴무가 없습니다.'); return; }
    if (!confirm('직원 ' + state.staff.length + '명의 희망휴무 ' + total + '일을 모두 비웁니다. 계속할까요?')) return;
    var n = S.clearReqOff(state.staff);
    save();
    U.render();
    MS.toast('희망휴무 ' + n + '일을 비웠습니다.', 'good');
  };

  /* ---------------- 초기화 ---------------- */
  U.init = function () {
    state = load();
    save();   // 데모 저장본을 버리고 실데이터로 시작한 경우 바로 정리해 둔다
    U.render();

    $('wkPrev').addEventListener('click', function () { U.moveWeek(-1); });
    $('wkNext').addEventListener('click', function () { U.moveWeek(1); });
    $('btnThisWeek').addEventListener('click', function () {
      var t = S.toKey(new Date());
      state.weekStart = S.weekStartOf(t);
      save(); U.render();
    });
    $('btnAuto').addEventListener('click', U.auto);
    $('btnRestore').addEventListener('click', U.restore);
    $('btnClear').addEventListener('click', U.clear);
    if ($('btnSaveVariant')) $('btnSaveVariant').addEventListener('click', U.saveVariant);
    if ($('btnDeleteVariant')) $('btnDeleteVariant').addEventListener('click', U.deleteVariant);
    if ($('btnApplyActual')) $('btnApplyActual').addEventListener('click', U.applyActual);
    var importBtn = $('btnImportWws'), wwsFile = $('wwsFile');
    if (importBtn && wwsFile) {
      importBtn.addEventListener('click', function () { wwsFile.value = ''; wwsFile.click(); });
      wwsFile.addEventListener('change', function () {
        var f = wwsFile.files && wwsFile.files[0];
        if (f) U.importFile(f);
      });
    }
    if ($('btnAddMany')) $('btnAddMany').addEventListener('click', openPaste);
    if ($('btnSyncCond')) $('btnSyncCond').addEventListener('click', U.syncRosterConditions);
    if ($('pasteApply')) $('pasteApply').addEventListener('click', applyPaste);
    if ($('pasteCancel')) $('pasteCancel').addEventListener('click', closePaste);
    if ($('pasteClose')) $('pasteClose').addEventListener('click', closePaste);
    if ($('pasteText')) $('pasteText').addEventListener('input', updatePastePreview);
    if ($('pasteModal')) $('pasteModal').addEventListener('click', function (e) {
      if (e.target === $('pasteModal')) closePaste();
    });

    if ($('btnReqInput')) $('btnReqInput').addEventListener('click', openReqModal);
    if ($('btnReqClearAll')) $('btnReqClearAll').addEventListener('click', U.clearReqOff);
    if ($('reqApply')) $('reqApply').addEventListener('click', applyReq);
    if ($('reqCancel')) $('reqCancel').addEventListener('click', closeReqModal);
    if ($('reqClose')) $('reqClose').addEventListener('click', closeReqModal);
    if ($('reqText')) $('reqText').addEventListener('input', updateReqPreview);
    if ($('reqReplace')) $('reqReplace').addEventListener('change', updateReqPreview);
    if ($('reqModal')) $('reqModal').addEventListener('click', function (e) {
      if (e.target === $('reqModal')) closeReqModal();
    });

    $('btnAddStaff').addEventListener('click', function () {
      var name = prompt('추가할 직원 이름');
      if (!name) return;
      if (state.staff.some(function (s) { return s.name === name; })) { MS.toast('이미 있는 이름입니다.', 'bad'); return; }
      state.staff.push({
        id: 's' + Date.now(), name: name.trim(), role: 'PT20', empNo: '', hired: '',
        fixedOff: [], onlyDays: null, memo: '', maoAllowed: false,
        targetHours: 20, maxHours: 28,
        allowed: { open: true, middle: true, close: true }, reqOff: []
      });
      save(); U.render();
    });

    $('exportSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      [].forEach.call($('exportSeg').children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      U.exportAs(b.dataset.export);
    });

    document.addEventListener('click', function (e) {
      var pop = $('shiftPop');
      if (!pop.classList.contains('open')) return;
      if (pop.contains(e.target)) return;
      if (e.target.closest('button.cell')) return;
      if (e.target.closest('#exportSeg')) return;
      closePop();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closePop(); closePaste(); closeReqModal(); }
    });
    window.addEventListener('resize', closePop);

    $('gridScroll').addEventListener('scroll', closePop, { passive: true });
  };
})(window);
