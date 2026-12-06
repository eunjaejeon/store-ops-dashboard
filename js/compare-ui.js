/* =====================================================================
   월간 · 주간 · 일일 비교 UI — MS.CompareUI
   01 매출 · 주간 조닝 탭의 '월간 · 주간 · 일일 비교' 카드.
   데이터·계산은 MS.Compare, 여기서는 선택·표·차트만 다룬다.
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var U = MS.CompareUI = {};

  var state = {
    tab: 'month',
    month: { a: null, b: null },
    week: { a: null, b: null },
    day: { a: null, b: null },
    overlay: { a: null, b: null },
    zoneView: 'all',
    cmps: { month: null, week: null, day: null },
    model: null,
    chart: null
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function won(v) {
    var a = Math.abs(v || 0);
    var sign = v < 0 ? '−' : '';
    if (a < 10000) return sign + MS.num(Math.round(a)) + '원';
    return sign + MS.num(Math.round(a / 10000)) + '만원';
  }
  function signedWon(v) {
    if (!v) return '0원';
    return (v > 0 ? '+' : '−') + won(Math.abs(v));
  }
  function rateText(r) {
    if (r == null) return '—';
    return (r > 0 ? '+' : '') + (r * 100).toFixed(1) + '%';
  }
  function clsOf(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'flat'; }

  function fmtUnit(unit, v) {
    if (v == null) return '—';
    if (unit === 'won') return won(v);
    if (unit === 'atv') return MS.num(Math.round(v)) + '원';
    if (unit === 'qty') return MS.num(v) + '개';
    if (unit === 'rc') return MS.num(v) + '건';
    if (unit === 'share') return MS.pct(v, 1);
    return MS.num(v);
  }
  function fmtDelta(unit, v) {
    if (v == null) return '—';
    if (unit === 'share') return (v >= 0 ? '+' : '−') + Math.abs(v * 100).toFixed(1) + '%p';
    var sign = v > 0 ? '+' : v < 0 ? '−' : '';
    if (unit === 'won') return sign + won(Math.abs(v));
    if (unit === 'atv') return sign + MS.num(Math.round(Math.abs(v))) + '원';
    if (unit === 'qty') return sign + MS.num(Math.abs(v)) + '개';
    if (unit === 'rc') return sign + MS.num(Math.abs(v)) + '건';
    return sign + MS.num(Math.abs(v));
  }

  /* 접힌 표 머리 — 기간 이름 + 기간 범위 */
  function periodHead(name, sub) {
    return '<b>' + esc(name) + '</b><span class="sub">' + esc(sub || '') + '</span>';
  }

  function compareBody(cmp) {
    if (!cmp) return '<p class="empty">비교할 기간이 없습니다.</p>';
    return headline(cmp) + metricTable(cmp) + breakdownGrid(cmp);
  }

  function headline(cmp) {
    if (cmp.single) return '';
    var A = cmp.a.agg, B = cmp.b.agg;
    var d = B.rev - A.rev, r = A.rev ? d / Math.abs(A.rev) : null;
    var partial = [];
    if (cmp.a.partial) partial.push(cmp.a.name + ' ' + cmp.a.days + '일');
    if (cmp.b.partial) partial.push(cmp.b.name + ' ' + cmp.b.days + '일');
    return '<div class="cmp-sum">' +
      '<div class="cmp-sum-main"><span class="cap">' + esc(cmp.b.name) + ' 실결제 매출</span>' +
      '<b>' + won(B.rev) + '</b>' +
      '<span class="' + clsOf(d) + '">' + esc(cmp.a.name) + ' 대비 ' + signedWon(d) +
      (r != null ? ' (' + rateText(r) + ')' : '') + '</span></div>' +
      '<div><span class="cap">객단가</span>' + MS.num(Math.round(A.atv)) + '원 → <b>' + MS.num(Math.round(B.atv)) + '원</b></div>' +
      (cmp.a.days === 1 && cmp.b.days === 1 ? '' :
        '<div><span class="cap">일평균 매출</span>' + won(A.dailyAvg) + ' → <b>' + won(B.dailyAvg) + '</b></div>') +
      (partial.length ? '<p class="cmp-warn">⚠ ' + esc(partial.join(' · ')) + ' 집계라 기간 길이가 다릅니다 — 총액보다 <b>일평균·객단가</b>로 보세요.</p>' : '') +
      '</div>';
  }

  function metricTable(cmp) {
    var single = cmp.single;
    var head = '<thead><tr><th>항목</th><th class="num">' + periodHead(cmp.a.name, cmp.a.sub) + '</th>' +
      (single ? '' :
        '<th class="num">' + periodHead(cmp.b.name, cmp.b.sub) + '</th>' +
        '<th class="num">증감</th><th class="num">증감률</th>') +
      '</tr></thead>';
    var body = '<tbody>';
    var lastGroup = null;
    cmp.metrics.forEach(function (r) {
      if (r.group && r.group !== lastGroup) {
        body += '<tr class="cmp-grp"><th colspan="' + (single ? 2 : 5) + '">' + esc(r.group) + '</th></tr>';
        lastGroup = r.group;
      }
      var noBase = r.b != null && r.a === 0 && r.b > 0;
      body += '<tr><th class="rowlab">' + esc(r.label) + '</th>' +
        '<td class="num">' + fmtUnit(r.unit, r.a) + '</td>' +
        (single ? '' :
          '<td class="num">' + fmtUnit(r.unit, r.b) + '</td>' +
          '<td class="num ' + clsOf(r.delta) + '">' + fmtDelta(r.unit, r.delta) + '</td>' +
          '<td class="num ' + clsOf(r.delta) + '"><b>' + (noBase ? '신규' : rateText(r.rate)) + '</b></td>') +
        '</tr>';
    });
    body += '</tbody>';
    return '<div class="tbl-wrap cmp-table' + (single ? ' single' : '') + '"><table class="data">' + head + body + '</table></div>';
  }

  function breakdownTable(cmp, rows, labelHead) {
    var single = cmp.single;
    var head = '<thead><tr><th>' + esc(labelHead) + '</th><th class="num">' + periodHead(cmp.a.name, cmp.a.sub) + '</th>' +
      (single ? '<th class="num">비중</th>' :
        '<th class="num">' + periodHead(cmp.b.name, cmp.b.sub) + '</th>' +
        '<th class="num">증감</th><th class="num">증감률</th><th class="num">기여도</th>') +
      '</tr></thead>';
    var body = '<tbody>';
    if (!rows.length) {
      body += '<tr><td colspan="' + (single ? 3 : 6) + '" class="empty" style="text-align:left">표시할 항목이 없습니다.</td></tr>';
    }
    rows.forEach(function (x) {
      var noBase = x.b != null && x.a === 0 && x.b > 0;
      var label = (x.code ? '<span class="zone-pill">' + esc(x.code) + '</span> ' : '') + esc(x.label);
      body += '<tr><th class="rowlab">' + label + '</th>' +
        '<td class="num">' + won(x.a) + '</td>' +
        (single
          ? '<td class="num"><b>' + MS.pct(x.share, 1) + '</b></td>'
          : '<td class="num">' + won(x.b) + '</td>' +
            '<td class="num ' + clsOf(x.delta) + '">' + signedWon(x.delta) + '</td>' +
            '<td class="num ' + clsOf(x.delta) + '"><b>' + (noBase ? '신규' : rateText(x.rate)) + '</b></td>' +
            '<td class="num ' + clsOf(x.contrib) + '">' + (x.contrib >= 0 ? '+' : '−') + Math.abs(x.contrib * 100).toFixed(1) + '%</td>') +
        '</tr>';
    });
    body += '</tbody>';
    return '<div class="tbl-wrap"><table class="data cmp-break">' + head + body + '</table></div>';
  }

  function breakdownGrid(cmp) {
    var cap = cmp.single
      ? '기여도 대신 이 기간 매출 비중을 표시합니다.'
      : '기여도 = 두 기간 증감 절대값 합 중 이 항목의 몫 (상승·하락이 섞이면 부호가 다를 수 있음).';
    var view = state.zoneView;
    return '<div class="grid grid-2 cmp-grid">' +
      '<div><h4 class="cap strong">카테고리별 매출 비교</h4>' +
      breakdownTable(cmp, cmp.cats, '카테고리') + '</div>' +
      '<div class="cmp-zone-card">' +
      '<div class="cmp-zone-head">' +
      '<h4 class="cap strong">조닝별 매출 비교 <span class="cap cmp-zone-src">11월 조닝맵 상품명 매칭 기준</span></h4>' +
      zoneSeg(view) +
      '</div>' +
      '<div class="cmp-zone-body">' + zoneViewBody(cmp, view) + '</div>' +
      '</div>' +
      '</div>' +
      '<p class="cap cmp-foot">' + cap +
      ' · 조닝 매칭률 ' + MS.pct(cmp.a.agg.rev ? cmp.a.agg.matchedRev / cmp.a.agg.rev : 0, 1) +
      (cmp.single ? '' : ' → ' + MS.pct(cmp.b.agg.rev ? cmp.b.agg.matchedRev / cmp.b.agg.rev : 0, 1)) +
      ' · 조닝맵에 없는 상품은 ‘조닝 미매칭’으로 묶었습니다.' +
      (cmp.hasTaxFree ? '' : ' · 이 데이터에는 tax-free 여부 값이 없습니다.') + '</p>';
  }

  /* ---------------- 조닝 성별 보기 (전체 / 맨즈 / 우먼즈) ---------------- */
  function zoneRowsOf(cmp, view) {
    if (view === 'men') return cmp.zonesMen || [];
    if (view === 'women') return cmp.zonesWomen || [];
    if (view === 'shared') return cmp.zonesShared || [];
    return cmp.zones || [];
  }
  function zoneSeg(view) {
    return '<div class="seg cmp-zone-seg" role="group" aria-label="조닝 성별 보기">' +
      [['all', '전체'], ['men', '맨즈'], ['women', '우먼즈'], ['shared', 'VP·공용']].map(function (p) {
        var on = view === p[0];
        return '<button type="button" data-cmpzone="' + p[0] + '" class="' + (on ? 'on' : '') +
          '" aria-pressed="' + (on ? 'true' : 'false') + '">' + p[1] + '</button>';
      }).join('') +
      '</div>';
  }
  function sharedZoneText(meta) {
    var list = (meta && meta.shared) || [];
    return list.map(function (z) {
      return z.label + (z.code ? ' (' + z.code + ')' : '');
    }).join(', ');
  }
  function zoneNote(cmp, view) {
    var meta = cmp.zoneMeta || {};
    var counts = {
      all: (meta.menCount || 0) + (meta.womenCount || 0) + (meta.sharedCount || 0),
      men: meta.menCount || 0,
      women: meta.womenCount || 0,
      shared: meta.sharedCount || 0
    };
    var rows = zoneRowsOf(cmp, view);
    var totals = (meta.totals && meta.totals[view]) || {};
    var un = (meta.unmatched && meta.unmatched[view]) || {};
    var sum = totals.a != null ? won(totals.a) : won(rows.reduce(function (s, x) { return s + x.a; }, 0));
    if (totals.b != null) sum += ' → ' + won(totals.b);

    if (!rows.length) {
      var who = view === 'men' ? '맨즈' : view === 'women' ? '우먼즈' : 'VP·공용';
      return who + ' 조닝 매출이 이 기간에 없습니다' +
        (view !== 'shared' && sharedZoneText(meta) ? ' — 공용 조닝 ' + sharedZoneText(meta) + '은 ‘VP·공용’에서 볼 수 있습니다.' : '.');
    }
    if (view === 'all') {
      return '조닝 ' + counts.all + '개(맨즈 ' + counts.men + ' · 우먼즈 ' + counts.women + ' · 공용 ' + counts.shared + ')' +
        ' · 합계 ' + sum + ' · 조닝맵에 없는 상품은 ‘조닝 미매칭’으로 묶었습니다.' +
        (counts.shared ? ' 공용 조닝 ' + sharedZoneText(meta) + ' ' + won((meta.totals.shared || {}).a || 0) + '은 맨즈·우먼즈 보기에서 빠집니다(‘VP·공용’에서 확인).' : '');
    }
    if (view === 'shared') {
      return 'VP·공용 조닝 ' + counts.shared + '개 · 합계 ' + sum +
        ' · 상품 성별이 섞여 있어 맨즈·우먼즈 보기에서는 뺐습니다.';
    }
    return (view === 'men' ? '맨즈' : '우먼즈') + ' 조닝 ' + counts[view] + '개 · 합계 ' + sum +
      ((un.a || 0) > 0 ? '(미매칭 ' + won(un.a) + ' 포함)' : '') +
      (counts.shared ? ' · 공용 조닝 ' + sharedZoneText(meta) + ' ' + won((meta.totals.shared || {}).a || 0) + '은 어느 쪽에도 넣지 않았습니다.' : '.');
  }
  function zoneViewBody(cmp, view) {
    var head = view === 'men' ? '조닝 (맨즈)' : view === 'women' ? '조닝 (우먼즈)' : view === 'shared' ? '조닝 (VP·공용)' : '조닝';
    return breakdownTable(cmp, zoneRowsOf(cmp, view), head) +
      '<p class="cap cmp-zone-note">' + esc(zoneNote(cmp, view)) + '</p>';
  }
  function updateZoneCard(pane, cmp) {
    if (!pane || !cmp) return;
    var card = pane.querySelector('.cmp-zone-card');
    if (!card) return;
    var seg = card.querySelector('.cmp-zone-seg');
    if (seg) {
      Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
        var on = b.dataset.cmpzone === state.zoneView;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    var body = card.querySelector('.cmp-zone-body');
    if (body) body.innerHTML = zoneViewBody(cmp, state.zoneView);
  }

  /* ---------------- 선택 바 ---------------- */
  function optionsOf(list, cur, fmt, exclude) {
    return list.map(function (it) {
      var dis = exclude && it.key === exclude ? ' disabled' : '';
      return '<option value="' + esc(it.key) + '"' + (it.key === cur ? ' selected' : '') + dis + '>' +
        esc(fmt(it)) + '</option>';
    }).join('');
  }
  function monthFmt(m) {
    return m.label + ' (' + m.dayCount + '일' + (m.complete ? '' : ' · 부분') + ')';
  }
  function weekFmt(w) {
    return w.label + ' (' + w.range + ' · ' + w.dayCount + '일' + (w.complete ? '' : ' · 부분') + ')';
  }
  function dayFmt(d) { return d.label; }

  function rangeNote(m) {
    if (!m.months.length) return '';
    var first = m.months[0], last = m.months[m.months.length - 1];
    return '<span class="cap cmp-range">쌓인 기간 ' + esc(first.range) + ' ~ ' + esc(last.range) +
      ' · ' + m.months.length + '개월 · ' + m.weeks.length + '주 · ' + m.days.length + '일</span>';
  }

  function pickOther(list, v) {
    for (var i = list.length - 1; i >= 0; i--) if (list[i].key !== v) return list[i].key;
    return null;
  }

  /* ---------------- 월간 비교 ---------------- */
  function renderMonth() {
    var m = state.model;
    var bar = $('cmpMonthBar'), body = $('cmpMonthBody');
    if (!bar || !body) return;
    if (!m || !m.months.length) {
      bar.innerHTML = '';
      body.innerHTML = '<p class="empty">판매 RAW가 없어 비교할 수 없습니다.</p>';
      return;
    }
    var months = m.months;
    if (months.length < 2) {
      var only = months[0];
      state.month = { a: only.key, b: null };
      bar.innerHTML = '<span class="cmp-chip">' + esc(only.label) + ' · ' + only.dayCount + '일</span>' + rangeNote(m);
      state.cmps.month = m.month(only.key, null);
      body.innerHTML = '<p class="cmp-hint">다른 달 판매 RAW를 추가로 올리면 월간 비교가 활성화됩니다 — 지금은 ' + esc(only.label) + ' 요약입니다.</p>' +
        compareBody(state.cmps.month);
      return;
    }
    if (!state.month.a || !months.some(function (x) { return x.key === state.month.a; })) state.month.a = months[months.length - 2].key;
    if (!state.month.b || !months.some(function (x) { return x.key === state.month.b; })) state.month.b = months[months.length - 1].key;
    if (state.month.a === state.month.b) state.month.b = pickOther(months, state.month.a);

    bar.innerHTML =
      '<label class="cmp-sel">기준 월 <select class="mini-select" id="cmpMonthA">' + optionsOf(months, state.month.a, monthFmt, null) + '</select></label>' +
      '<span class="cmp-arrow">→</span>' +
      '<label class="cmp-sel">비교 월 <select class="mini-select" id="cmpMonthB">' + optionsOf(months, state.month.b, monthFmt, state.month.a) + '</select></label>' +
      rangeNote(m);
    var cmp = m.month(state.month.a, state.month.b);
    state.cmps.month = cmp;
    body.innerHTML = compareBody(cmp);
  }

  /* ---------------- 주간 비교 ---------------- */
  function renderWeek() {
    var m = state.model;
    var bar = $('cmpWeekBar'), body = $('cmpWeekBody');
    if (!bar || !body) return;
    if (!m || !m.weeks.length) {
      bar.innerHTML = '';
      body.innerHTML = '<p class="empty">판매 RAW가 없어 비교할 수 없습니다.</p>';
      return;
    }
    var weeks = m.weeks;
    if (!state.week.a || !weeks.some(function (x) { return x.key === state.week.a; })) state.week.a = weeks[Math.max(0, weeks.length - 2)].key;
    if (!state.week.b || !weeks.some(function (x) { return x.key === state.week.b; })) state.week.b = weeks[weeks.length - 1].key;
    if (state.week.a === state.week.b) state.week.b = pickOther(weeks, state.week.a);
    if (weeks.length < 2) {
      state.week.b = null;
      bar.innerHTML = '<span class="cmp-chip">' + esc(weeks[0].label) + ' · ' + weeks[0].dayCount + '일</span>' + rangeNote(m);
      state.cmps.week = m.week(weeks[0].key, null);
      body.innerHTML = '<p class="cmp-hint">주차가 하나뿐입니다 — 판매 RAW를 더 쌓으면 주간 비교가 됩니다. 지금은 ' +
        esc(weeks[0].label) + ' 요약입니다.</p>' + compareBody(state.cmps.week);
      return;
    }
    bar.innerHTML =
      '<label class="cmp-sel">기준 주차 <select class="mini-select" id="cmpWeekA">' + optionsOf(weeks, state.week.a, weekFmt, null) + '</select></label>' +
      '<span class="cmp-arrow">→</span>' +
      '<label class="cmp-sel">비교 주차 <select class="mini-select" id="cmpWeekB">' + optionsOf(weeks, state.week.b, weekFmt, state.week.a) + '</select></label>' +
      '<span class="cap cmp-range">월을 넘나들어 고를 수 있습니다 · 부분 주차는 일평균으로 보세요</span>';
    var cmp = m.week(state.week.a, state.week.b);
    state.cmps.week = cmp;
    body.innerHTML = compareBody(cmp);
  }

  /* ---------------- 일일 비교 ---------------- */
  function chartFallback(canvas, text) {
    if (!canvas || !canvas.parentNode) return;
    var wrap = canvas.parentNode;
    var old = wrap.querySelector('.chart-fallback');
    if (old) old.remove();
    var fb = document.createElement('div');
    fb.className = 'chart-fallback';
    fb.textContent = text;
    wrap.appendChild(fb);
  }

  function drawOverlay() {
    var m = state.model;
    var c = $('cmpOverlayChart');
    if (!c || !m || !m.months.length) return;
    if (state.chart) {
      try { state.chart.destroy(); } catch (e) {}
      state.chart = null;
    }
    var aKey = state.overlay.a && m.months.some(function (x) { return x.key === state.overlay.a; })
      ? state.overlay.a : m.months[0].key;
    var bKey = state.overlay.b && m.months.some(function (x) { return x.key === state.overlay.b; }) && state.overlay.b !== aKey
      ? state.overlay.b : null;
    state.overlay.a = aKey;
    state.overlay.b = bKey;
    var data = m.overlay(aKey, bKey);
    var note = $('cmpOverlayNote');
    if (!data) return;
    if (note) {
      note.textContent = data.series.map(function (s) {
        return s.label + ' ' + s.days + '일치';
      }).join(' vs ') + ' · 1~31일을 겹쳐 봅니다 · 선에 마우스를 올리면 날짜와 요일이 나옵니다' +
        (bKey ? '' : ' · 비교할 다른 달이 없어 한 달만 표시');
    }
    if (!global.Chart) {
      chartFallback(c, '차트 라이브러리를 불러오지 못했습니다. 아래 날짜 직접 비교표에서 수치를 확인하세요.');
      return;
    }
    var oldFb = c.parentNode && c.parentNode.querySelector('.chart-fallback');
    if (oldFb) oldFb.remove();
    var COLORS = ['#111111', '#d2292b'];
    var series = data.series;
    state.chart = new global.Chart(c, {
      type: 'line',
      data: {
        labels: data.labels,
        datasets: series.map(function (s, i) {
          return {
            label: s.label,
            data: s.values,
            borderColor: COLORS[i % COLORS.length],
            backgroundColor: COLORS[i % COLORS.length],
            tension: 0.25,
            borderWidth: 1.8,
            pointRadius: 2,
            pointHoverRadius: 4.5,
            spanGaps: false,
            _dates: s.dates,
            _dows: s.dows
          };
        })
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: true, position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, usePointStyle: true, pointStyle: 'line', font: { size: 10.5 }, color: '#3a3a38' } },
          tooltip: {
            backgroundColor: '#111', padding: 10, cornerRadius: 8, displayColors: true,
            callbacks: {
              title: function (items) {
                return items.length ? items[0].label + '일' : '';
              },
              label: function (ctx) {
                var ds = series[ctx.datasetIndex];
                if (!ds) return '';
                var date = ds.dates[ctx.dataIndex];
                var v = ctx.parsed.y;
                if (v == null || !date) return ctx.dataset.label + ' · 판매 없음';
                return ctx.dataset.label + ' · ' + MS.Compare.dayLabel(date) + ' ' + MS.num(v) + '원';
              }
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#82827c', font: { size: 10 }, maxRotation: 0, autoSkip: true, autoSkipPadding: 6 }, border: { color: '#e4e4df' } },
          y: { grid: { color: '#f0f0ec' }, ticks: { color: '#82827c', font: { size: 10.5 }, callback: function (v) { return Math.round(v / 10000) + '만'; } }, border: { display: false } }
        }
      }
    });
  }

  function renderDay() {
    var m = state.model;
    var bar = $('cmpDayBar'), body = $('cmpDayBody');
    if (!bar || !body) return;
    if (!m || !m.days.length) {
      bar.innerHTML = '';
      body.innerHTML = '<p class="empty">판매 RAW가 없어 비교할 수 없습니다.</p>';
      return;
    }
    if (!state.overlay.a || !m.months.some(function (x) { return x.key === state.overlay.a; })) {
      state.overlay.a = m.months.length > 1 ? m.months[m.months.length - 2].key : m.months[0].key;
    }
    if (m.months.length < 2) {
      state.overlay.b = null;
    } else if (!state.overlay.b || !m.months.some(function (x) { return x.key === state.overlay.b; }) || state.overlay.b === state.overlay.a) {
      state.overlay.b = pickOther(m.months, state.overlay.a);
    }
    if (!state.day.a || !m.days.some(function (x) { return x.key === state.day.a; })) {
      state.day.a = m.days[Math.max(0, m.days.length - 2)].key;
    }
    if (!state.day.b || !m.days.some(function (x) { return x.key === state.day.b; })) {
      state.day.b = m.days[m.days.length - 1].key;
    }
    if (state.day.a === state.day.b && m.days.length > 1) state.day.b = pickOther(m.days, state.day.a);

    var twoMonths = m.months.length > 1;
    bar.innerHTML =
      '<label class="cmp-sel">기준 월 <select class="mini-select" id="cmpOverlayA" aria-label="겹쳐 볼 기준 월">' + optionsOf(m.months, state.overlay.a, monthFmt, null) + '</select></label>' +
      (twoMonths
        ? '<span class="cmp-arrow">vs</span><label class="cmp-sel">비교 월 <select class="mini-select" id="cmpOverlayB">' +
          optionsOf(m.months, state.overlay.b, monthFmt, state.overlay.a) + '</select></label>'
        : '<span class="cap cmp-range">다른 달 RAW를 올리면 두 달을 겹쳐 볼 수 있습니다</span>');
    body.innerHTML =
      '<div class="chart-wrap cmp-chart"><canvas id="cmpOverlayChart"></canvas></div>' +
      '<p class="cap" id="cmpOverlayNote"></p>' +
      '<div class="cmp-bar cmp-bar-sub">' +
        '<label class="cmp-sel">날짜 A <select class="mini-select" id="cmpDayA">' + optionsOf(m.days, state.day.a, dayFmt, null) + '</select></label>' +
        '<span class="cmp-arrow">vs</span>' +
        '<label class="cmp-sel">날짜 B <select class="mini-select" id="cmpDayB">' + optionsOf(m.days, state.day.b, dayFmt, null) + '</select></label>' +
        '<span class="cap cmp-range">같은 요일끼리(예: 지난달 같은 날) 비교하면 요일 효과를 뺄 수 있습니다</span>' +
      '</div>' +
      '<div id="cmpDayTables"></div>';
    drawOverlay();
    var tables = $('cmpDayTables');
    state.cmps.day = m.date(state.day.a, state.day.b);
    if (tables) tables.innerHTML = compareBody(state.cmps.day);
  }

  /* ---------------- 탭 ---------------- */
  function renderTabs() {
    var seg = $('compareSeg');
    if (!seg) return;
    Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
      var on = b.dataset.cmp === state.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    [['month', 'cmpMonth'], ['week', 'cmpWeek'], ['day', 'cmpDay']].forEach(function (p) {
      var pane = $(p[1]);
      if (pane) pane.hidden = p[0] !== state.tab;
    });
    var caps = {
      month: '월별 매출·객수·객단가·성별·국내/택스프리·카테고리·조닝을 나란히 비교합니다.',
      week: '데이터에 있는 아무 주차나 골라 비교합니다 — 월을 넘나들어도 됩니다.',
      day: '두 달의 1~31일을 겹쳐 보고, 특정 두 날짜를 직접 비교합니다.'
    };
    var cap = $('compareCap');
    if (cap) cap.textContent = caps[state.tab] || caps.month;
  }

  /* ---------------- 공개 API ---------------- */
  function zoningFor() {
    var D = MS.Dashboard;
    var zoning = global.SEONGSUIRO_ZONING;
    if (MS.DATA_MODE === 'demo' && D && D.state && D.state.origin !== 'upload' && global.SEONGSUIRO_ZONING_DEMO) {
      zoning = global.SEONGSUIRO_ZONING_DEMO;
    }
    return zoning;
  }

  U.build = function () {
    var D = MS.Dashboard;
    if (!D || !D.state || !D.state.ds) return null;
    return MS.Compare.build(D.state.ds, { zoning: zoningFor() });
  };

  U.render = function () {
    var m = U.build();
    state.model = m;
    if (!m) return;
    /* 데이터가 바뀌면(다른 달 RAW 업로드 등) 기본 선택으로 되돌린다 — 직전 월 vs 최신 월 */
    var sig = m.months.map(function (x) { return x.key; }).join(',') + '|' + m.days.length + '|' + m.weeks.length;
    if (sig !== state.sig) {
      state.sig = sig;
      var d = m.defaults();
      state.month = { a: d.month.a, b: d.month.b };
      state.week = { a: d.week.a, b: d.week.b };
      state.day = { a: d.day.a, b: d.day.b };
      state.overlay = { a: d.overlay.a, b: d.overlay.b };
    }
    renderTabs();
    renderMonth();
    renderWeek();
    renderDay();
  };

  U.init = function () {
    var card = $('compareCard');
    if (!card) return;
    card.addEventListener('click', function (e) {
      var zb = e.target.closest ? e.target.closest('button[data-cmpzone]') : null;
      if (zb && zb.dataset.cmpzone) {
        state.zoneView = zb.dataset.cmpzone;
        /* 숨은 탭까지 같이 맞춰 두어 탭을 바꿔도 선택한 성별 보기가 유지된다 */
        var panes = card.querySelectorAll('.cmp-pane');
        Array.prototype.forEach.call(panes, function (pane) {
          var paneKey = pane.id === 'cmpWeek' ? 'week' : pane.id === 'cmpDay' ? 'day' : 'month';
          updateZoneCard(pane, state.cmps[paneKey]);
        });
        return;
      }
      var b = e.target.closest ? e.target.closest('button[data-cmp]') : null;
      if (!b || !b.dataset.cmp) return;
      state.tab = b.dataset.cmp;
      renderTabs();
      if (state.tab === 'day') drawOverlay();
    });
    card.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || t.tagName !== 'SELECT') return;
      var v = t.value;
      var m = state.model;
      if (!m) return;
      if (t.id === 'cmpMonthA') {
        state.month.a = v;
        if (state.month.b === v) state.month.b = pickOther(m.months, v);
        renderMonth();
      } else if (t.id === 'cmpMonthB') {
        state.month.b = v;
        if (state.month.a === v) state.month.a = pickOther(m.months, v);
        renderMonth();
      } else if (t.id === 'cmpWeekA') {
        state.week.a = v;
        if (state.week.b === v) state.week.b = pickOther(m.weeks, v);
        renderWeek();
      } else if (t.id === 'cmpWeekB') {
        state.week.b = v;
        if (state.week.a === v) state.week.a = pickOther(m.weeks, v);
        renderWeek();
      } else if (t.id === 'cmpOverlayA') {
        state.overlay.a = v;
        if (state.overlay.b === v) state.overlay.b = pickOther(m.months, v);
        renderDay();
      } else if (t.id === 'cmpOverlayB') {
        state.overlay.b = v;
        if (state.overlay.a === v) state.overlay.a = pickOther(m.months, v);
        renderDay();
      } else if (t.id === 'cmpDayA') {
        state.day.a = v;
        if (state.day.b === v) state.day.b = pickOther(m.days, v);
        renderDay();
      } else if (t.id === 'cmpDayB') {
        state.day.b = v;
        if (state.day.a === v) state.day.a = pickOther(m.days, v);
        renderDay();
      }
    });
  };

  U.state = state;
})(window);
