/* =====================================================================
   주간 조닝 추이 UI — 매출 탭의 주차별·조닝별·WoW Movers 섹션
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var U = MS.WeeklyUI = {};
  var state = { res: null, zoneFilter: 'all', catGender: '맨즈' };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function man(v) { return MS.num(Math.round((v || 0) / 10000)); }
  function pct(v, d) {
    if (v == null || !isFinite(v)) return '—';
    var s = (v * 100).toFixed(d == null ? 1 : d);
    return (v > 0 ? '+' : '') + s + '%';
  }
  function pp(v) {
    if (v == null) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%p';
  }
  function cls(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'flat'; }
  function dateSpan(w) {
    return MS.Weekly.dateLabel(w.start) + '–' + MS.Weekly.dateLabel(w.end);
  }
  function completeWeeks(res) {
    return res.weeks.filter(function (w) { return w.complete; });
  }
  function zoneName(res, id) {
    if (!id) return '';
    var z = res.zoneRows.filter(function (r) { return r.id === id; })[0];
    return z ? z.name : '';
  }

  /* ---------------- 계산 ---------------- */
  U.build = function () {
    var D = MS.Dashboard;
    if (!D || !D.state || !D.state.a || !D.state.ds) return null;
    var vmBase = (global.SEONGSUIRO_VM && global.SEONGSUIRO_VM.items) || [];
    var vmItems = (MS.VM && MS.VM.allItems) ? MS.VM.allItems(vmBase) : vmBase;
    var res = MS.Weekly.build(D.state.ds, D.state.a, {
      zoning: global.SEONGSUIRO_ZONING,
      vm: { items: vmItems }
    });
    U._res = res;
    return res;
  };
  U.result = function () { return U._res; };

  /* ---------------- 1. 주차별 매출 추이 ---------------- */
  function renderWeekly() {
    var res = state.res;
    var weeks = completeWeeks(res);
    var latest = res.latest, prev = res.prev;
    if (!weeks.length) {
      $('weeklyTable').innerHTML = '<tbody><tr><td class="empty">완전한 7일 주차가 없습니다. 판매 기간이 2주 이상이어야 주간 비교가 됩니다.</td></tr></tbody>';
      $('weeklyLatest').textContent = '—';
      $('weeklyInsight').textContent = '';
      if ($('weeklyCats')) $('weeklyCats').innerHTML = '<p class="empty">주간 비교할 데이터가 없습니다.</p>';
      return;
    }
    $('weeklyLatest').textContent = latest.label + ' 기준';
    $('weeklyCap').textContent = '완전한 7일 주차(월–일)만 비교 · 실결제금액(반품 반영) · ' + weeks.length + '주';

    var head = '<thead><tr><th>구분</th>' + weeks.map(function (w) {
      return '<th class="num' + (w === latest ? ' now' : '') + '">' + w.label +
        '<span class="sub">' + dateSpan(w) + '</span></th>';
    }).join('') + '<th class="num">전주비' + (prev ? '<span class="sub">' + prev.label + '→' + latest.label + '</span>' : '') + '</th></tr></thead>';

    function row(label, pick, showShare, wowOf) {
      var cells = weeks.map(function (w) {
        var v = pick(w);
        var sub = showShare
          ? '<span class="sub">' + MS.pct(showShare(w), 1) + '</span>'
          : (wowOf ? '<span class="sub ' + cls(wowOf(w)) + '">' + pct(wowOf(w)) + '</span>' : '');
        return '<td class="num' + (w === latest ? ' now' : '') + '"><span class="amt">' + man(v) + '</span>' + sub + '</td>';
      }).join('');
      var wv = wowOf ? wowOf(latest) : null;
      return '<tr><th class="rowlab">' + label + '</th>' + cells +
        '<td class="num ' + cls(wv) + '"><b>' + pct(wv) + '</b></td></tr>';
    }

    var body = '<tbody>' +
      row('전체', function (w) { return w.total; }, null, function (w) { return w.wow; }) +
      row('맨즈', function (w) { return w.groups['맨즈'].rev; }, function (w) { return w.groups['맨즈'].share; }, function (w) { return w.groups['맨즈'].wow; }) +
      row('우먼즈', function (w) { return w.groups['우먼즈'].rev; }, function (w) { return w.groups['우먼즈'].share; }, function (w) { return w.groups['우먼즈'].wow; }) +
      row('기타', function (w) { return w.groups['기타'].rev; }, function (w) { return w.groups['기타'].share; }, function (w) { return w.groups['기타'].wow; }) +
      '</tbody>';
    $('weeklyTable').innerHTML = head + body;

    /* 핵심 변화 */
    var first = weeks[0];
    var menD = (latest.groups['맨즈'].share - first.groups['맨즈'].share) * 100;
    var womenD = (latest.groups['우먼즈'].share - first.groups['우먼즈'].share) * 100;
    var parts = [
      '맨즈 구성비 <b>' + MS.pct(first.groups['맨즈'].share) + ' → ' + MS.pct(latest.groups['맨즈'].share) + '</b> (' + pp(menD) + ')',
      '우먼즈 <b>' + MS.pct(first.groups['우먼즈'].share) + ' → ' + MS.pct(latest.groups['우먼즈'].share) + '</b> (' + pp(womenD) + ')' + (womenD < 0 ? ' · 이너·상의 연동 구매 점검' : ''),
      latest.label + ' 전체 <b>' + pct(latest.wow) + '</b>' +
      (latest.wow != null ? ' (맨즈 ' + pct(latest.groups['맨즈'].wow) + ' · 우먼즈 ' + pct(latest.groups['우먼즈'].wow) + ')' : '')
    ];
    $('weeklyInsight').innerHTML = parts.map(function (p) { return '<span>' + p + '</span>'; }).join('');
    $('weeklyInsight').className = 'insight';

    renderWeeklyChart(weeks);
    renderWeeklyCats();
  }

  function renderWeeklyChart(weeks) {
    var c = $('chartWeekly');
    if (!c) return;
    if (state.chart) { try { state.chart.destroy(); } catch (e) {} state.chart = null; }
    if (!global.Chart) {
      if (c.parentNode && !c.parentNode.querySelector('.chart-fallback')) {
        var fb = document.createElement('div');
        fb.className = 'chart-fallback';
        fb.textContent = '차트를 불러오지 못했습니다. 위 표에서 수치를 확인하세요.';
        c.parentNode.appendChild(fb);
      }
      return;
    }
    state.chart = new global.Chart(c, {
      type: 'bar',
      data: {
        labels: weeks.map(function (w) { return w.label; }),
        datasets: [
          { label: '맨즈', data: weeks.map(function (w) { return w.groups['맨즈'].rev; }), backgroundColor: '#111111', borderRadius: 3, maxBarThickness: 30 },
          { label: '우먼즈', data: weeks.map(function (w) { return w.groups['우먼즈'].rev; }), backgroundColor: '#c9c9c2', borderRadius: 3, maxBarThickness: 30 }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: true, position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, font: { size: 10.5 }, color: '#3a3a38' } },
          tooltip: {
            backgroundColor: '#111', padding: 10, cornerRadius: 8, displayColors: false,
            callbacks: {
              label: function (ctx) {
                var w = weeks[ctx.dataIndex];
                var v = ctx.parsed.y;
                return ctx.dataset.label + ' ' + man(v) + '만원 · ' + MS.pct(v / (w.total || 1), 1);
              }
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#82827c', font: { size: 10.5 } }, border: { color: '#e4e4df' } },
          y: { grid: { color: '#f0f0ec' }, ticks: { color: '#82827c', font: { size: 10.5 }, callback: function (v) { return Math.round(v / 10000) + '만'; } }, border: { display: false } }
        }
      }
    });
  }

  function renderWeeklyCats() {
    var res = state.res;
    var weeks = completeWeeks(res);
    var g = state.catGender;
    var box = $('weeklyCats');
    if (!box) return;
    var seg = $('weeklyCatSeg');
    if (seg) {
      seg.innerHTML = ['맨즈', '우먼즈'].map(function (x) {
        return '<button class="mini-toggle' + (x === g ? ' on' : '') + '" data-g="' + x + '">' + x + '</button>';
      }).join('');
      seg.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () { state.catGender = b.dataset.g; renderWeeklyCats(); });
      });
    }
    var latest = res.latest, prev = res.prev;
    var head = '<thead><tr><th>상품군</th>' + weeks.map(function (w) {
      return '<th class="num' + (w === latest ? ' now' : '') + '">' + w.label + '</th>';
    }).join('') + '<th class="num">전주비</th></tr></thead>';
    var body = '<tbody>';
    MS.Weekly.CAT_GROUPS.forEach(function (cg) {
      var cur = latest.cats[g][cg] || { rev: 0, share: 0 };
      body += '<tr><th class="rowlab">' + cg + '</th>' + weeks.map(function (w) {
        var c = w.cats[g][cg] || { rev: 0, share: 0 };
        return '<td class="num' + (w === latest ? ' now' : '') + '"><span class="amt">' + man(c.rev) + '</span><span class="sub">' + MS.pct(c.share, 0) + '</span></td>';
      }).join('') + '<td class="num ' + cls(cur.wow) + '"><b>' + pct(cur.wow) + '</b></td></tr>';
    });
    body += '</tbody>';
    box.innerHTML = '<table class="data week compact">' + head + body + '</table>' +
      '<p class="cap" style="line-height:1.6;margin-top:6px">상의 = 니트·가디건 · 스웻·후드 · 티셔츠 · 셔츠 · 이너웨어 / 하의 = 팬츠 · 데님 · 원피스·스커트 / 잡화·이너 = 액세서리·양말·슈즈·홈·뷰티</p>';
  }

  /* ---------------- 2. 조닝별 주간 추이 ---------------- */
  function renderZone() {
    var res = state.res;
    var weeks = completeWeeks(res);
    var latest = res.latest;
    var rows = res.zoneRows;
    if (state.zoneFilter !== 'all') rows = res.zoneGroups[state.zoneFilter] || [];
    rows = rows.slice().sort(function (x, y) { return (y.latest || 0) - (x.latest || 0); });

    var head = '<thead><tr><th>조닝</th>' + weeks.map(function (w) {
      return '<th class="num' + (w === latest ? ' now' : '') + '">' + w.label + '</th>';
    }).join('') + '<th class="num">전주비</th><th class="num">구성비</th><th class="num">재고</th></tr></thead>';
    var body = '<tbody>';
    if (!rows.length) {
      body += '<tr><td class="empty" colspan="' + (weeks.length + 4) + '" style="text-align:left">' +
        (res.zoneRows.length
          ? '선택한 구분에 매칭된 조닝 매출이 없습니다.'
          : '이 판매 데이터에서는 조닝맵 상품명과 매칭된 매출이 없습니다. 실제 POS <b>판매 RAW</b>를 올리면 조닝별 매출·재고가 표시됩니다.') +
        '</td></tr>';
    }
    rows.forEach(function (z) {
      var pill = z.code || '';
      var label = z.rawName || z.name;
      body += '<tr><th class="rowlab">' + (pill ? '<span class="zone-pill">' + esc(pill) + '</span> ' : '') +
        esc(label) + (z.fixed ? ' <span class="tag dark">VP 고정</span>' : '') + '</th>' +
        weeks.map(function (w, i) {
          var wIdx = res.weeks.indexOf(w);
          var v = z.weeks[wIdx] || 0;
          return '<td class="num' + (w === latest ? ' now' : '') + '"><span class="amt">' + man(v) + '</span>' +
            '<span class="sub">' + MS.num(z.qtys[wIdx] || 0) + '개</span></td>';
        }).join('') +
        '<td class="num ' + cls(z.wow) + '"><b>' + (z.prev === 0 && z.latest > 0 ? '신규' : pct(z.wow)) + '</b></td>' +
        '<td class="num"><b>' + MS.pct(z.share, 1) + '</b></td>' +
        '<td class="num">' + (z.stockItems ? '<b>' + MS.num(z.stock) + '</b><span class="sub">' + z.stockItems + '종</span>' : '<span class="sub">미입력</span>') + '</td></tr>';
    });
    body += '</tbody>';
    $('zoneWeeklyTable').innerHTML = head + body;

    var seg = $('zoneGenderSeg');
    seg.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.zg === state.zoneFilter);
    });

    var cov = latest.coverage;
    var mt = res.meta || {};
    $('zoningCap').textContent = '판매 RAW 상품명 ↔ 11월 조닝맵 상품명 매칭 기준 · ' + latest.label;
    var matched = latest.matchedRev;
    var mq = mt.matchQuality || {};
    $('zoneCoverage').innerHTML =
      '<b>조닝맵 매칭률 ' + MS.pct(cov, 1) + '</b> — ' + latest.label + ' 전체 매출 ' + man(latest.total) + '만원 중 ' +
      man(matched) + '만원이 단일 조닝에 매칭됐습니다. ' +
      '<span class="sub">(' + MS.num(mt.styleZoneMatched || 0) + '/' + MS.num(mt.styleCount || 0) + ' 상품 · ' +
      '상품명+컬러 일치 ' + MS.num(mq.exact || 0) + ' · 상품명 일치 ' + MS.num(mq.name || 0) + ' · 성별 보정 ' + MS.num(mq.gender || 0) + ' · 부분/유사 ' + MS.num((mq.partial || 0) + (mq.fuzzy || 0)) + ')</span><br>' +
      '같은 상품명이 여러 조닝에 있는 상품 ' + MS.num(mt.ambiguous || 0) + '종(' + man(mt.ambiguousRev || 0) + '만), ' +
      '조닝맵에 없는 상품 ' + MS.num(mt.notInMap || 0) + '종(' + man(mt.notInMapRev || 0) + '만)은 빠져 있어 ' +
      '<b>조닝 전체 실적이 아니라 확인된 전개 상품의 매출</b>로 봐야 합니다. 표의 개수는 순판매수량, 재고는 B200·재고 시트 기준입니다.';
  }

  /* ---------------- 3. WoW Movers ---------------- */
  function renderMovers() {
    var res = state.res;
    var mv = res.movers;
    $('moversCap').textContent = (mv.from || '—') + ' → ' + (mv.to || '—') + ' · 실결제금액 기준 · 조닝은 상품명 매칭 기준';
    if (!mv.from) {
      var cap0 = $('moversCap');
      if (cap0) cap0.textContent = '완전한 2개 주차가 필요합니다.';
      ['zoneGrowth', 'moversUp', 'moversDown', 'moversFade'].forEach(function (id) {
        var n = $(id);
        if (n) n.innerHTML = '<p class="empty">완전한 2개 주차가 필요합니다.</p>';
      });
      return;
    }

    /* 조닝 성장 기여 */
    var zg = mv.zoneGrowth.slice();
    var pos = zg.filter(function (z) { return z.delta > 0; }).slice(0, 5);
    var neg = zg.filter(function (z) { return z.delta < 0; }).slice(-2).reverse();
    var g = $('zoneGrowth');
    g.innerHTML = '';
    if (!pos.length && !neg.length) g.innerHTML = '<p class="empty">조닝 매칭 매출 변동이 없습니다.</p>';
    pos.forEach(function (z, i) {
      g.appendChild(el('div', 'mover', 
        '<div class="mv-top"><span class="rank">' + (i + 1) + '</span><b>' + esc(z.name) + '</b>' +
        '<span class="mv-val up">+' + man(z.delta) + '만</span></div>' +
        '<div class="mv-meta">' + (z.prev === 0 ? '신규 전개' : pct(z.wow) + ' · 전주 ' + man(z.prev) + '만') +
        ' · 판매 ' + MS.num(z.qtyPrev) + '→' + MS.num(z.qtyNow) + '개 (' + (z.qtyNow - z.qtyPrev >= 0 ? '+' : '') + MS.num(z.qtyNow - z.qtyPrev) + ')</div>'));
    });
    neg.forEach(function (z) {
      g.appendChild(el('div', 'mover down',
        '<div class="mv-top"><span class="rank">↓</span><b>' + esc(z.name) + '</b>' +
        '<span class="mv-val down">' + man(z.delta) + '만</span></div>' +
        '<div class="mv-meta">' + pct(z.wow) + ' · 판매 ' + MS.num(z.qtyPrev) + '→' + MS.num(z.qtyNow) + '개</div>'));
    });

    /* 급증 상품 */
    var up = $('moversUp');
    up.innerHTML = '';
    if (!mv.up.length) up.innerHTML = '<p class="empty">매출이 증가한 상품이 없습니다.</p>';
    mv.up.slice(0, 8).forEach(function (x, i) {
      up.appendChild(el('div', 'mover',
        '<div class="mv-top"><span class="rank">' + (i + 1) + '</span><b>' + esc(x.name) + '</b>' +
        '<span class="mv-val up">+' + man(x.deltaRev) + '만</span></div>' +
        '<div class="mv-meta">' + esc(x.code) + (x.zone ? ' · ' + esc(zoneName(res, x.zone)) : ' · 조닝 미매칭') +
        ' · ' + MS.num(x.qtyPrev) + '→' + MS.num(x.qtyNow) + '개' +
        ' · ' + (x.stock != null ? '재고 ' + MS.num(x.stock) + '개' : '재고 미입력') +
        (x.isNew ? ' · <span class="tag green">신규</span>' : '') + '</div>'));
    });

    /* 급락 상품 */
    var head = '<thead><tr><th class="num">#</th><th>상품 · 품번</th><th>조닝</th><th class="num">전주→금주</th>' +
      '<th class="num">감소율</th><th class="num">재고 수량</th><th>확인 체크</th></tr></thead>';
    var body = '<tbody>';
    if (!mv.down.length) body += '<tr><td colspan="7" class="empty">전주 8개 이상 판매 후 50% 이상 감소한 상품이 없습니다.</td></tr>';
    mv.down.slice(0, 12).forEach(function (x, i) {
      body += '<tr><td class="num sub">' + (i + 1) + '</td>' +
        '<td><div class="nm">' + esc(x.name) + '</div><div class="sub">' + esc(x.code) + (x.tier ? ' · ' + esc(x.tier) : '') + '</div></td>' +
        '<td class="sub">' + (x.zone ? esc(zoneName(res, x.zone)) : '—') + '</td>' +
        '<td class="num"><b>' + MS.num(x.qtyPrev) + '→' + MS.num(x.qtyNow) + '</b></td>' +
        '<td class="num down"><b>' + pct(x.declinePct) + '</b></td>' +
        '<td class="num">' + (x.stock != null ? MS.num(x.stock) + '개' + (x.cover != null ? '<span class="sub">' + x.cover.toFixed(1) + '주</span>' : '') : '<span class="sub">미입력</span>') + '</td>' +
        '<td class="sub" style="max-width:260px">' + esc(x.cause || '') + '</td></tr>';
    });
    body += '</tbody>';
    $('moversDown').innerHTML = head + body;

    /* 지속 둔화 */
    var fade = $('moversFade');
    if (mv.fade.length) {
      var html = '<h4 class="cap strong">3주 연속 판매 감소 상품</h4><div class="fade-list">';
      mv.fade.slice(0, 6).forEach(function (x) {
        html += '<div class="mover"><div class="mv-top"><b>' + esc(x.name) + '</b>' +
          '<span class="mv-val down">' + MS.num(x.qtyNow) + '개</span></div>' +
          '<div class="mv-meta">' + esc(x.code) + (x.zone ? ' · ' + esc(zoneName(res, x.zone)) : '') +
          ' · 4주 ' + (x.seq || []).join('→') + '개 · ' + (x.stock != null ? '재고 ' + MS.num(x.stock) + '개' : '재고 미입력') + '</div></div>';
      });
      html += '</div>';
      fade.innerHTML = html;
    } else {
      fade.innerHTML = '';
    }
  }

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  /* ---------------- 이벤트 · 렌더 ---------------- */
  U.render = function () {
    state.res = U.build();
    if (!state.res) return;
    renderWeekly();
    renderZone();
    renderMovers();
    if (MS.VMUI && MS.VMUI.renderInsights) {
      try { MS.VMUI.renderInsights(state.res); } catch (e) { console.error(e); }
    }
  };

  U.init = function () {
    var seg = $('zoneGenderSeg');
    if (seg) {
      seg.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        state.zoneFilter = b.dataset.zg;
        renderZone();
      });
    }
  };
})(window);
