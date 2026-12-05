/* =====================================================================
   주간 조닝 추이 UI — 매출 탭의 주차별·조닝별·WoW Movers 섹션
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var U = MS.WeeklyUI = {};
  var state = {
    res: null, zoneFilter: 'all', catGender: '맨즈', selectedWeek: null, selectedZone: null,
    zoneChartInsts: {}, detailSeq: 0, details: {}
  };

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
  function won(v) {
    var a = Math.abs(v || 0);
    return a >= 10000 ? man(a) + '만' : MS.num(a) + '원';
  }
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

  /* ---------------- 바코드(색상·사이즈) 상세 ---------------- */
  /* 리스트 항목 ↔ 상세 데이터 연결 — 클릭할 때 처음 계산한다 */
  function regDetail(item, mode, drill) {
    var id = 'bc' + (++state.detailSeq);
    state.details[id] = { item: item, mode: mode, drill: drill };
    return id;
  }
  function dataFor(ref, dir) {
    if (!ref || !ref.item) return null;
    if (ref.mode === 'drill' && ref.drill) return ref.drill.barcodes(ref.item, dir);
    return state.res ? state.res.barcodes(ref.item, dir) : null;
  }
  /* 색상 → 점 색 (한눈에 구분) */
  function colorDot(c) {
    var s = String(c || '');
    if (/블랙|black|차콜|워시드|먹\b/i.test(s)) return '#111111';
    if (/화이트|white|아이보리|크림|에크루/i.test(s)) return '#f4f4ee';
    if (/그레이|gray|grey|멜란지/i.test(s)) return '#9a9a94';
    if (/브라운|brown|토프|모카|초코|카멜/i.test(s)) return '#8a6242';
    if (/베이지|beige|샌드|오트|택|머쉬룸/i.test(s)) return '#c8b394';
    if (/네이비|navy|인디고|indigo|블루|blue|스카이/i.test(s)) return '#2b4a8b';
    if (/그린|green|카키|khaki|올리브|olive|민트|mint|세이지/i.test(s)) return '#3f7a52';
    if (/레드|red|버건디|와인|체리|핑크|pink|로즈/i.test(s)) return '#c0392b';
    if (/옐로우|yellow|버터|머스터드|레몬/i.test(s)) return '#d4a72c';
    if (/퍼플|purple|라벤더|바이올렛|라일락|플럼/i.test(s)) return '#7a5cff';
    if (/실버|silver|골드|gold|메탈/i.test(s)) return '#b9b9b2';
    return '#c9c9c2';
  }
  function signOf(v) { return v > 0 ? '+' : v < 0 ? '−' : ''; }

  function detailHtml(data, dir) {
    if (!data || !data.rows.length) {
      return '<p class="empty" style="padding:4px 2px 6px">이 상품의 바코드별 판매 기록이 없습니다.</p>';
    }
    var t = data.total;
    var head = '<div class="bc-total">' +
      '<b>바코드 ' + MS.num(t.barcodes) + '개 · 색상 ' + MS.num(t.colors) + '개</b> · ' +
      '수량 <b>' + MS.num(t.qtyPrev) + ' → ' + MS.num(t.qtyNow) + '개</b> ' +
      '<span class="' + cls(t.deltaQty) + '">(' + signOf(t.deltaQty) + MS.num(Math.abs(t.deltaQty)) + ')</span> · ' +
      '매출 <b>' + won(t.revPrev) + ' → ' + won(t.revNow) + '</b> ' +
      '<span class="' + cls(t.deltaRev) + '">(' + signOf(t.deltaRev) + won(Math.abs(t.deltaRev)) + ')</span>' +
      (dir === 'down' ? ' · <b>수량이 가장 많이 줄어든 바코드부터</b>'
        : dir === 'up' ? ' · <b>수량이 가장 많이 늘어난 바코드부터</b>' : '') +
      '</div>';
    var chips = '<button type="button" class="bc-chip all on" data-color="">전체 ' + MS.num(t.barcodes) + '</button>' +
      data.colors.map(function (c) {
        return '<button type="button" class="bc-chip" data-color="' + esc(c.color) + '">' +
          '<i class="bc-dot" style="background:' + colorDot(c.color) + '"></i>' + esc(c.color) +
          ' <b class="' + cls(c.deltaQty) + '">' + signOf(c.deltaQty) + MS.num(Math.abs(c.deltaQty)) + '</b>' +
          '<span class="bc-n">' + MS.num(c.barcodes) + '종</span></button>';
      }).join('');
    var rows = data.rows.map(function (r) {
      return '<tr data-color="' + esc(r.color) + '">' +
        '<td class="l"><i class="bc-dot" style="background:' + colorDot(r.color) + '"></i>' + esc(r.color) + '</td>' +
        '<td class="l">' + esc(r.size) + '</td>' +
        '<td class="l bc-code">' + esc(r.code) + '</td>' +
        '<td>' + MS.num(r.qtyPrev) + '</td>' +
        '<td><b>' + MS.num(r.qtyNow) + '</b></td>' +
        '<td class="' + cls(r.deltaQty) + '"><b>' + signOf(r.deltaQty) + MS.num(Math.abs(r.deltaQty)) + '</b></td>' +
        '<td>' + won(r.revPrev) + '</td>' +
        '<td>' + won(r.revNow) + '</td>' +
        '<td class="' + cls(r.deltaRev) + '">' + signOf(r.deltaRev) + won(Math.abs(r.deltaRev)) + '</td>' +
        '</tr>';
    }).join('');
    return head +
      '<div class="bc-chips">' + chips + '</div>' +
      '<div class="bc-wrap"><table class="bc-table"><thead><tr>' +
      '<th class="l">색상</th><th class="l">사이즈</th><th class="l">스타일코드</th>' +
      '<th>전주</th><th>당주</th><th>수량 증감</th><th>전주 매출</th><th>당주 매출</th><th>매출 증감</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function bindChips(box) {
    var chips = box.querySelectorAll('.bc-chip');
    Array.prototype.forEach.call(chips, function (chip) {
      chip.addEventListener('click', function () {
        var color = chip.getAttribute('data-color') || '';
        Array.prototype.forEach.call(chips, function (c) { c.classList.toggle('on', c === chip); });
        Array.prototype.forEach.call(box.querySelectorAll('tbody tr'), function (tr) {
          tr.hidden = !!color && tr.getAttribute('data-color') !== color;
        });
      });
    });
  }

  /* 항목 클릭 → 바코드 상세 펼치기 / 접기 */
  function toggleDetail(el) {
    var ref = state.details[el.getAttribute('data-bc')];
    if (!ref) return;
    var dir = el.getAttribute('data-dir') || 'down';
    var isRow = el.tagName === 'TR';
    var host;
    if (isRow) {
      var next = el.nextElementSibling;
      if (next && next.classList.contains('bc-line')) {
        next.parentNode.removeChild(next);
        el.classList.remove('open');
        el.setAttribute('aria-expanded', 'false');
        return;
      }
      var tr = document.createElement('tr');
      tr.className = 'bc-line';
      var td = document.createElement('td');
      td.colSpan = el.children.length || 7;
      tr.appendChild(td);
      el.parentNode.insertBefore(tr, el.nextSibling);
      host = td;
    } else {
      host = el.querySelector('.bc-detail');
      if (!host) return;
      if (!host.hidden) {
        host.hidden = true;
        el.classList.remove('open');
        el.setAttribute('aria-expanded', 'false');
        return;
      }
    }
    host.innerHTML = '<div class="bc-detail-in">' + detailHtml(dataFor(ref, dir), dir) + '</div>';
    host.hidden = false;
    el.classList.add('open');
    el.setAttribute('aria-expanded', 'true');
    bindChips(host);
  }

  function bindDetailClicks(id) {
    var box = $(id);
    if (!box) return;
    box.addEventListener('click', function (e) {
      if (e.target.closest && (e.target.closest('.bc-detail') || e.target.closest('.bc-line'))) return;
      var t = e.target.closest ? e.target.closest('[data-bc]') : null;
      if (t) toggleDetail(t);
    });
    box.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      var t = e.target.closest ? e.target.closest('[data-bc]') : null;
      if (!t) return;
      e.preventDefault();
      toggleDetail(t);
    });
  }

  /* ---------------- 계산 ---------------- */
  U.build = function () {
    var D = MS.Dashboard;
    if (!D || !D.state || !D.state.a || !D.state.ds) return null;
    var vmBase = (global.SEONGSUIRO_VM && global.SEONGSUIRO_VM.items) || [];
    var vmItems = (MS.VM && MS.VM.allItems) ? MS.VM.allItems(vmBase) : vmBase;
    /* 데모 판매는 실제 조닝맵 상품이 아니므로 데모 조닝맵으로 매칭한다.
       (공개 페이지는 실제 조닝맵이 먼저 로드되지만 판매·재고는 데모)
       실제 RAW를 올린 뒤에는 실제 조닝맵을 쓴다. */
    var zoning = global.SEONGSUIRO_ZONING;
    if (MS.DATA_MODE === 'demo' && D.state.origin !== 'upload' && global.SEONGSUIRO_ZONING_DEMO) {
      zoning = global.SEONGSUIRO_ZONING_DEMO;
    }
    var res = MS.Weekly.build(D.state.ds, D.state.a, {
      zoning: zoning,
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
    renderWeekChips();
    if (!weeks.length) {
      $('weeklyTable').innerHTML = '<tbody><tr><td class="empty">완전한 7일 주차가 없습니다. 판매 기간이 2주 이상이어야 주간 비교가 됩니다.</td></tr></tbody>';
      $('weeklyLatest').textContent = '—';
      $('weeklyInsight').textContent = '';
      if ($('weeklyCats')) $('weeklyCats').innerHTML = '<p class="empty">주간 비교할 데이터가 없습니다.</p>';
      return;
    }
    $('weeklyLatest').textContent = latest.label + ' 기준';
    $('weeklyCap').textContent = '완전한 7일 주차(월–일)만 비교 · 실결제금액(반품 반영) · ' + weeks.length + '주 · 주차를 누르면 전주 대비 변동 분석';

    var head = '<thead><tr><th>구분</th>' + weeks.map(function (w) {
      return '<th class="num week-head' + (w === latest ? ' now' : '') + '" data-week="' + w.key + '" title="' +
        w.label + ' 전주 대비 상품 변동 보기">' + w.label +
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

    markWeekHeads();
    renderWeeklyChart(weeks);
    renderWeeklyCats();
  }

  /* ---------------- 주차 선택 칩 ---------------- */
  function renderWeekChips() {
    var box = $('weekChips');
    if (!box || !state.res) return;
    box.innerHTML = '<span class="week-chips-label">주차 선택</span>' +
      state.res.weeks.map(function (w) {
        var on = state.selectedWeek === w.key;
        return '<button type="button" class="week-chip' + (on ? ' on' : '') + '" data-week="' + w.key +
          '" aria-pressed="' + on + '"><b>' + w.label + '</b><span class="sub">' + dateSpan(w) +
          (w.complete ? '' : ' · ' + w.days + '일') + '</span></button>';
      }).join('') +
      '<span class="cap week-hint">주차·차트·표 헤더를 누르면 전주 대비 상품 변동이 열립니다</span>';
  }

  function markWeekHeads() {
    ['weeklyTable', 'zoneWeeklyTable'].forEach(function (id) {
      var t = $(id);
      if (!t) return;
      var ths = t.querySelectorAll('th[data-week]');
      for (var i = 0; i < ths.length; i++) {
        ths[i].classList.toggle('sel', ths[i].getAttribute('data-week') === state.selectedWeek);
      }
    });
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

  /* ---------------- 2. 주차 클릭 → 전주 대비 변동 분석 ---------------- */
  function rateTag(x) {
    if (x.isNew) return '<span class="tag green">신규</span>';
    if (x.rate == null) return '<span class="sub">—</span>';
    return '<span class="di-rate ' + cls(x.rate) + '">' + pct(x.rate) + '</span>';
  }
  function stockBadge(x) {
    if (x.stock == null) return '<span class="di-stock none">재고 미입력</span>';
    return '<span class="di-stock ' + x.stockState + '">' + esc(x.stockText) + '</span>';
  }
  function drillList(list, dir, emptyText, bcOf) {
    if (!list.length) return '<p class="empty">' + emptyText + '</p>';
    return list.map(function (x, i) {
      var sign = x.deltaRev >= 0 ? '+' : '−';
      var qtySign = x.deltaQty >= 0 ? '+' : '−';
      var id = bcOf ? bcOf(x) : '';
      return '<div class="drill-item ' + dir + (id ? ' clickable' : '') + '"' +
        (id ? ' data-bc="' + id + '" data-dir="' + dir + '" role="button" tabindex="0" aria-expanded="false"' : '') + '>' +
        '<div class="di-head"><span class="rank">' + (i + 1) + '</span><b>' + esc(x.name) + '</b>' +
        (x.colorCount > 1 ? '<span class="di-colors">' + x.colorCount + '색</span>' : '') +
        '<span class="di-val ' + dir + '">' + sign + won(x.deltaRev) + '</span></div>' +
        '<div class="di-nums">전주 ' + won(x.revPrev) + ' → <b>금주 ' + won(x.revNow) + '</b> ' + rateTag(x) +
        ' · 수량 ' + MS.num(x.qtyPrev) + '→' + MS.num(x.qtyNow) + '개 (' + qtySign + MS.num(Math.abs(x.deltaQty)) + ')</div>' +
        '<div class="di-meta">' + esc(x.code) + ' · ' + (x.zoneName ? esc(x.zoneName) : '조닝 미매칭') + ' · ' + stockBadge(x) +
        (id ? ' <span class="di-more">바코드 상세 ▾</span>' : '') + '</div>' +
        (id ? '<div class="bc-detail" hidden></div>' : '') +
        '</div>';
    }).join('');
  }
  function topList(list, total, bcOf) {
    if (!list.length) return '<p class="empty">이 주에 판매된 상품이 없습니다.</p>';
    return list.map(function (x, i) {
      var share = total ? x.revNow / total : 0;
      var id = bcOf ? bcOf(x) : '';
      return '<div class="drill-item top' + (id ? ' clickable' : '') + '"' +
        (id ? ' data-bc="' + id + '" data-dir="top" role="button" tabindex="0" aria-expanded="false"' : '') + '>' +
        '<div class="di-head"><span class="rank">' + (i + 1) + '</span><b>' + esc(x.name) + '</b>' +
        (x.colorCount > 1 ? '<span class="di-colors">' + x.colorCount + '색</span>' : '') +
        '<span class="di-val">' + won(x.revNow) + '</span></div>' +
        '<div class="di-nums">' + MS.num(x.qtyNow) + '개 판매 · 이 주 구성비 <b>' + MS.pct(share, 1) + '</b></div>' +
        '<div class="di-meta">' + esc(x.code) + ' · ' + (x.zoneName ? esc(x.zoneName) : '조닝 미매칭') + ' · ' + stockBadge(x) +
        (id ? ' <span class="di-more">바코드 상세 ▾</span>' : '') + '</div>' +
        (id ? '<div class="bc-detail" hidden></div>' : '') +
        '</div>';
    }).join('');
  }

  function zoneInfoOf(d, key) {
    if (!key) return null;
    return d.zones.filter(function (x) { return (x.id || '_none') === key; })[0] || null;
  }

  /* 조닝별 매출 성장 기여도 — 막대 + 기여도 %. 누르면 그 조닝 상품 TOP 10.
     전주가 없는 첫 주차는 성장 기여 대신 이 주 조닝 매출 구성으로 보여 준다. */
  function renderZoneContrib(d) {
    var box = $('weekDrillZoneList');
    if (!box) return;
    var list = d.zones.slice().sort(function (a, b) {
      return d.prev ? b.delta - a.delta : b.revNow - a.revNow;
    });
    if (!list.length) { box.innerHTML = '<p class="empty">조닝에 매칭된 매출이 없습니다.</p>'; return; }
    var noPrev = !d.prev;
    var totalRev = list.reduce(function (sum, z) { return sum + z.revNow; }, 0);
    var maxShare = list.reduce(function (m, z) { return Math.max(m, totalRev ? z.revNow / totalRev : 0); }, 0.0001);
    var maxContrib = list.reduce(function (m, z) { return Math.max(m, Math.abs(z.contrib)); }, 0.0001);
    box.innerHTML = list.map(function (z) {
      var key = z.id || '_none';
      var on = state.selectedZone === key;
      var share = totalRev ? z.revNow / totalRev : 0;
      var dir = noPrev ? 'flat' : (z.delta > 0 ? 'up' : z.delta < 0 ? 'down' : 'flat');
      var width = noPrev
        ? Math.max(2, Math.min(100, share / maxShare * 100))
        : Math.max(2, Math.min(100, Math.abs(z.contrib) / maxContrib * 100));
      var head = (z.code ? '<span class="zone-pill">' + esc(z.code) + '</span> ' : '') + esc(z.name) +
        '<span class="zc-g">' + esc(z.gender || '') + '</span>';
      var val = noPrev
        ? won(z.revNow)
        : (z.delta > 0 ? '+' : z.delta < 0 ? '−' : '') + won(Math.abs(z.delta));
      var meta = noPrev
        ? '조닝 상품 ' + MS.num(z.items) + '종'
        : '전주 ' + won(z.revPrev) + ' → 금주 ' + won(z.revNow) + ' · ' +
          (z.rate == null ? (z.revNow ? '신규' : '—') : pct(z.rate));
      var shareText = noPrev
        ? '조닝 매출의 <b>' + MS.pct(share, 1) + '</b>'
        : '전체 변동 대비 <b>' + pct(z.contrib) + '</b>';
      return '<button type="button" class="zc-row ' + dir + (on ? ' on' : '') + '" data-zone="' + key +
        '" aria-pressed="' + on + '">' +
        '<span class="zc-name">' + head + '</span>' +
        '<span class="zc-val ' + dir + '">' + val + '</span>' +
        '<span class="zc-meta">' + meta + '</span>' +
        '<span class="zc-share">' + shareText + '</span>' +
        '<span class="zc-bar"><i class="' + dir + '" style="width:' + width.toFixed(1) + '%"></i></span>' +
        '</button>';
    }).join('');
    /* 주차를 바꾸면 목록을 맨 위부터, 조닝을 고르면 그 행이 보이게 */
    box.scrollTop = 0;
    var onRow = box.querySelector('.zc-row.on');
    if (onRow && box.getBoundingClientRect) {
      var br = box.getBoundingClientRect(), rr = onRow.getBoundingClientRect();
      if (rr.top < br.top || rr.bottom > br.bottom) box.scrollTop += (rr.top - br.top) - 20;
    }
  }

  function renderDrill() {
    var card = $('weekDrillCard');
    if (!card) return;
    var res = state.res;
    var d = res && state.selectedWeek ? res.drilldowns[state.selectedWeek] : null;
    if (!d) { card.hidden = true; return; }
    card.hidden = false;
    var w = d.week, pv = d.prev;
    var zone = zoneInfoOf(d, state.selectedZone);
    var zm = zone ? (d.zoneMovers[state.selectedZone] || { up: [], down: [], tops: [], upCount: 0, downCount: 0, items: 0 }) : null;
    if (state.selectedZone && !zone) state.selectedZone = null;

    $('weekDrillTitle').textContent = zone
      ? w.label + ' · ' + zone.name
      : w.label + (pv ? ' 전주 대비 변동 분석' : ' 주간 상품 분석');
    $('weekDrillCap').textContent = pv
      ? pv.label + ' → ' + w.label + ' · ' + dateSpan(w) + ' · 실결제금액(반품 반영) 기준' +
        (zone ? ' · 조닝 상품 TOP 10' : '')
      : dateSpan(w) + ' · ' + w.days + '일 집계 · 실결제금액(반품 반영) 기준' + (zone ? ' · 조닝 매출 상위 10종' : '');
    var tag = $('weekDrillTag');
    if (tag) tag.textContent = zone ? '조닝 상세' : (pv ? '전주 대비' : '전주 비교 없음');
    var reset = $('weekDrillReset');
    if (reset) reset.hidden = !zone;

    $('weekDrillCause').innerHTML = '<div class="cap strong" style="margin-bottom:8px">원인 추정</div>' +
      '<ul class="drill-cause-list">' + d.summary.map(function (s) {
        return '<li class="' + s.kind + '">' + s.text + '</li>';
      }).join('') + '</ul>';
    var zt = $('weekDrillZoneTitle'), zh = $('weekDrillZoneHint');
    if (zt && zt.childNodes[0]) zt.childNodes[0].nodeValue = pv ? '조닝별 매출 성장 기여도 ' : '조닝별 매출 구성 ';
    if (zh) zh.textContent = pv ? '조닝을 누르면 해당 조닝 급증·하락 상품 TOP 10' : '조닝을 누르면 해당 조닝 상위 상품';
    renderZoneContrib(d);

    var upCol = $('weekDrillUpCol'), downCol = $('weekDrillDownCol');
    var upTitle = $('weekDrillUpTitle'), downTitle = $('weekDrillDownTitle');
    if (upCol && upCol.parentNode) upCol.parentNode.classList.toggle('single', !pv);
    /* 상품을 누르면 그 상품의 색상·사이즈(바코드)별 수량·매출 증감을 펼친다 */
    var bcOf = function (x) { return regDetail(x, 'drill', d); };
    if (zone) {
      if (!pv) {
        if (upTitle) upTitle.innerHTML = '이 주 매출 상위 상품 <span class="cap" style="font-weight:400">' + esc(zone.name) + ' · 최대 10종</span>';
        if (downCol) downCol.hidden = true;
        $('weekDrillUp').innerHTML = topList(zm.tops, zone.revNow, bcOf);
      } else {
        if (upTitle) upTitle.innerHTML = esc(zone.name) + ' 급증 상품 TOP 10 <span class="cap" style="font-weight:400">증감액 순 · ' + Math.min(10, zm.upCount) + '종</span>';
        if (downTitle) downTitle.innerHTML = esc(zone.name) + ' 하락 상품 TOP 10 <span class="cap" style="font-weight:400">감소액 순 · ' + Math.min(10, zm.downCount) + '종</span>';
        if (downCol) downCol.hidden = false;
        $('weekDrillUp').innerHTML = drillList(zm.up, 'up', '이 조닝에 전주보다 매출이 늘어난 상품이 없습니다.', bcOf);
        $('weekDrillDown').innerHTML = drillList(zm.down, 'down', '이 조닝에 전주보다 매출이 줄어든 상품이 없습니다.', bcOf);
      }
    } else if (!pv) {
      if (upTitle) upTitle.innerHTML = '이 주 매출 상위 상품';
      if (downCol) downCol.hidden = true;
      $('weekDrillUp').innerHTML = topList(d.tops, w.total, bcOf);
    } else {
      if (upTitle) upTitle.innerHTML = '매출 상승 기여 상품 TOP <span class="cap" style="font-weight:400">증감액 순 · ' + Math.min(d.maxItems, d.upCount) + '종</span>';
      if (downTitle) downTitle.innerHTML = '매출 하락 영향 상품 TOP <span class="cap" style="font-weight:400">감소액 순 · ' + Math.min(d.maxItems, d.downCount) + '종</span>';
      if (downCol) downCol.hidden = false;
      $('weekDrillUp').innerHTML = drillList(d.up, 'up', '전주보다 매출이 늘어난 상품이 없습니다.', bcOf);
      $('weekDrillDown').innerHTML = drillList(d.down, 'down', '전주보다 매출이 줄어든 상품이 없습니다.', bcOf);
    }

    var foot;
    if (zone && pv) {
      foot = zone.name + ' 상승 ' + MS.num(zm.upCount) + '종 중 ' + Math.min(10, zm.upCount) + '종 · 하락 ' + MS.num(zm.downCount) +
        '종 중 ' + Math.min(10, zm.downCount) + '종 · 조닝 상품 ' + MS.num(zm.items) + '종. 등락률은 전주 매출 대비이며 전주 0원은 신규입니다.';
    } else if (zone) {
      foot = zone.name + ' 매출 상위 10종 · 조닝 상품 ' + MS.num(zm.items) + '종. 조닝을 다시 누르면 전체로 돌아갑니다.';
    } else if (pv) {
      foot = '상승 ' + MS.num(d.upCount) + '종 중 ' + Math.min(d.maxItems, d.upCount) + '종 · 하락 ' + MS.num(d.downCount) + '종 중 ' +
        Math.min(d.maxItems, d.downCount) + '종 표시. 등락률은 전주 매출 대비이며 전주 0원은 신규입니다. 조닝은 상품명 매칭 기준입니다.';
    } else {
      foot = '비교할 전주가 없는 주차입니다. 해당 주 매출 상위 10종과 구성비를 표시합니다.';
    }
    foot += ' 상품명은 색상을 뺀 기본 상품명이고, 같은 상품의 여러 색상은 합산했습니다. 상품을 누르면 색상·사이즈(바코드)별 수량·매출 증감이 열립니다.';
    $('weekDrillFoot').textContent = foot;
  }

  U.selectWeek = function (key) {
    if (!state.res || !state.res.drilldowns[key]) return;
    if (state.selectedWeek === key) { U.closeDrill(); return; }
    state.selectedWeek = key;
    state.selectedZone = null;
    renderWeekChips();
    markWeekHeads();
    renderDrill();
    var card = $('weekDrillCard');
    if (card && card.scrollIntoView) {
      try { card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    }
  };

  /* 조닝 선택 — 같은 조닝을 다시 누르면 전체로 돌아간다 */
  U.selectZone = function (key) {
    if (!state.res) return;
    if (!state.selectedWeek) {
      var latest = state.res.latest || state.res.weeks[state.res.weeks.length - 1];
      if (!latest) return;
      state.selectedWeek = latest.key;
    }
    state.selectedZone = state.selectedZone === key ? null : key;
    renderWeekChips();
    markWeekHeads();
    renderDrill();
    var card = $('weekDrillCard');
    if (card && card.scrollIntoView) {
      try { card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    }
  };

  U.closeDrill = function () {
    state.selectedWeek = null;
    state.selectedZone = null;
    var card = $('weekDrillCard');
    if (card) card.hidden = true;
    renderWeekChips();
    markWeekHeads();
  };

  /* ---------------- 2-b. 맨즈 · 우먼즈 조닝별 주간 차트 ---------------- */
  var ZONE_COLORS = ['#111111', '#1f4fd8', '#1d6b46', '#d2292b', '#a9690a', '#7a5cff', '#0d7f7f',
    '#c2185b', '#5d4037', '#00838f', '#8d6e63', '#556b2f', '#b8860b', '#4a4a8a', '#9c27b0'];

  function chartNote(g) {
    var parts = [(g.gender === '남성' ? '맨즈' : '우먼즈') + ' 조닝 ' + g.zones.length + '개 · ' + g.weeks.length + '주'];
    if (g.fallback) parts.push('완전한 7일 주차가 없어 매출이 있는 주차로 표시');
    if (g.omitted.length) parts.push('차트 제외: ' + g.omitted.map(function (z) { return z.name; }).join(', ') + ' (완전 주차 판매 없음)');
    return parts.join(' · ');
  }

  function chartFallback(c, text) {
    var wrap = c.parentNode;
    if (!wrap) return;
    var old = wrap.querySelector('.chart-fallback');
    if (old) old.remove();
    var fb = document.createElement('div');
    fb.className = 'chart-fallback';
    fb.textContent = text;
    wrap.appendChild(fb);
  }

  function drawZoneChart(id, data, noteId) {
    var c = $(id);
    var note = $(noteId);
    if (note) note.textContent = chartNote(data);
    if (!c) return;
    if (state.zoneChartInsts[id]) {
      try { state.zoneChartInsts[id].destroy(); } catch (e) {}
      delete state.zoneChartInsts[id];
    }
    if (!data.weeks.length) { chartFallback(c, '완전한 7일 주차가 없습니다. 판매 기간이 2주 이상이어야 주간 추이가 됩니다.'); return; }
    if (!data.zones.length) { chartFallback(c, '이 구분에 매칭된 조닝 매출이 없습니다.'); return; }
    if (!global.Chart) { chartFallback(c, '차트를 불러오지 못했습니다. 아래 조닝 표에서 수치를 확인하세요.'); return; }
    var oldFb = c.parentNode && c.parentNode.querySelector('.chart-fallback');
    if (oldFb) oldFb.remove();
    var totals = data.totals;
    state.zoneChartInsts[id] = new global.Chart(c, {
      type: 'line',
      data: {
        labels: data.labels,
        datasets: data.zones.map(function (z, i) {
          var color = ZONE_COLORS[i % ZONE_COLORS.length];
          return {
            label: z.name, data: z.values, borderColor: color, backgroundColor: color,
            tension: 0.28, borderWidth: 1.8, pointRadius: 2.2, pointHoverRadius: 4.5,
            pointBorderWidth: 1, pointBackgroundColor: '#fff'
          };
        })
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        onClick: function (evt, els) {
          var pick = els && els[0];
          if (!pick && this.getElementsAtEventForMode) {
            var found = this.getElementsAtEventForMode(evt, 'index', { intersect: false }, true);
            pick = found && found[0];
          }
          if (pick && data.weeks[pick.index]) U.selectWeek(data.weeks[pick.index].key);
        },
        plugins: {
          legend: {
            display: true, position: 'bottom',
            labels: { boxWidth: 9, boxHeight: 9, usePointStyle: true, pointStyle: 'line', padding: 9, font: { size: 9.5 }, color: '#3a3a38' }
          },
          tooltip: {
            backgroundColor: '#111', padding: 10, cornerRadius: 8, displayColors: true,
            callbacks: {
              title: function (items) {
                var w = data.weeks[items[0].dataIndex];
                return w ? w.label + ' (' + dateSpan(w) + ')' : '';
              },
              label: function (ctx) {
                var v = ctx.parsed.y || 0;
                var tot = totals[ctx.dataIndex] || 0;
                return ctx.dataset.label + ' ' + man(v) + '만원 (' + MS.pct(v / (tot || 1), 1) + ')';
              }
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#82827c', font: { size: 10 } }, border: { color: '#e4e4df' } },
          y: { beginAtZero: true, grid: { color: '#f0f0ec' }, ticks: { color: '#82827c', font: { size: 10 }, callback: function (v) { return Math.round(v / 10000) + '만'; } }, border: { display: false } }
        }
      }
    });
  }

  function renderZoneTrends() {
    var res = state.res;
    var men = MS.Weekly.zoneChart(res, '남성');
    var women = MS.Weekly.zoneChart(res, '우먼');
    drawZoneChart('chartZoneMen', men, 'zoneMenNote');
    drawZoneChart('chartZoneWomen', women, 'zoneWomenNote');
    var sharedSeen = {};
    var shared = men.shared.concat(women.shared).filter(function (z) {
      if (sharedSeen[z.id]) return false;
      sharedSeen[z.id] = true;
      return true;
    });
    var cap = $('zoneTrendCap');
    if (cap) {
      var txt = '완전한 7일 주차(월–일) · ' + ((res.meta && res.meta.zoningSource) || '11월 조닝맵') +
        ' 상품명 매칭 기준 · 선을 누르면 해당 주차 변동 분석';
      if (shared.length) {
        txt += ' · 공용 VP(' + shared.map(function (z) { return z.name; }).join(', ') + ')는 맨즈·우먼즈 어느 쪽에도 넣지 않았습니다' +
          (shared[0].latest ? ' (최신 ' + man(shared[0].latest) + '만 · 조닝 매출의 ' + MS.pct(shared[0].share, 1) + ')' : '');
      }
      cap.textContent = txt;
    }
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
      return '<th class="num week-head' + (w === latest ? ' now' : '') + '" data-week="' + w.key + '" title="' +
        w.label + ' 전주 대비 상품 변동 보기">' + w.label + '</th>';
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
      body += '<tr class="zone-row" data-zone="' + z.id + '"><th class="rowlab">' + (pill ? '<span class="zone-pill">' + esc(pill) + '</span> ' : '') +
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
    $('zoningCap').textContent = '판매 RAW 상품명 ↔ ' + ((mt.zoningSource) || '11월 조닝맵') + ' 상품명 매칭 기준 · ' + latest.label;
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
    $('moversCap').textContent = (mv.from || '—') + ' → ' + (mv.to || '—') +
      ' · 실결제금액 기준 · 색상 제외 상품명(같은 상품 여러 색상 합산) · 상품을 누르면 색상·사이즈별 상세';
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
    up.innerHTML = !mv.up.length ? '<p class="empty">매출이 증가한 상품이 없습니다.</p>'
      : mv.up.slice(0, 8).map(function (x, i) {
      var id = regDetail(x, 'mover');
      return '<div class="mover clickable" data-bc="' + id + '" data-dir="up" role="button" tabindex="0" aria-expanded="false">' +
        '<div class="mv-top"><span class="rank">' + (i + 1) + '</span><b>' + esc(x.name) + '</b>' +
        (x.colorCount > 1 ? '<span class="di-colors">' + x.colorCount + '색</span>' : '') +
        '<span class="mv-val up">+' + man(x.deltaRev) + '만</span></div>' +
        '<div class="mv-meta">' + esc(x.code) + (x.zone ? ' · ' + esc(zoneName(res, x.zone)) : ' · 조닝 미매칭') +
        ' · ' + MS.num(x.qtyPrev) + '→' + MS.num(x.qtyNow) + '개' +
        ' · ' + (x.stock != null ? '재고 ' + MS.num(x.stock) + '개' : '재고 미입력') +
        (x.isNew ? ' · <span class="tag green">신규</span>' : '') +
        ' <span class="di-more">바코드 상세 ▾</span></div>' +
        '<div class="bc-detail" hidden></div></div>';
    }).join('');

    /* 급락 상품 — 행을 누르면 바로 아래에 바코드 상세가 열린다 */
    var head = '<thead><tr><th class="num">#</th><th>상품 · 품번</th><th>조닝</th><th class="num">전주→금주</th>' +
      '<th class="num">감소율</th><th class="num">재고 수량</th><th>확인 체크</th></tr></thead>';
    var body = '<tbody>';
    if (!mv.down.length) body += '<tr><td colspan="7" class="empty">전주 8개 이상 판매 후 50% 이상 감소한 상품이 없습니다.</td></tr>';
    mv.down.slice(0, 12).forEach(function (x, i) {
      var id = regDetail(x, 'mover');
      body += '<tr class="clickable" data-bc="' + id + '" data-dir="down" role="button" tabindex="0" aria-expanded="false"><td class="num sub">' + (i + 1) + '</td>' +
        '<td><div class="nm">' + esc(x.name) + (x.colorCount > 1 ? ' <span class="di-colors">' + x.colorCount + '색</span>' : '') +
        ' <span class="di-more">▾</span></div><div class="sub">' + esc(x.code) + (x.tier ? ' · ' + esc(x.tier) : '') + '</div></td>' +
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
    state.details = {};
    state.detailSeq = 0;
    state.res = U.build();
    state.selectedWeek = null;
    state.selectedZone = null;
    var drill = $('weekDrillCard');
    if (drill) drill.hidden = true;
    if (!state.res) return;
    renderWeekly();
    renderZone();
    renderMovers();
    renderZoneTrends();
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

    /* 주차 칩 · 표 헤더 클릭 → 변동 분석 패널 */
    var chips = $('weekChips');
    if (chips) {
      chips.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button.week-chip') : null;
        if (b) U.selectWeek(b.dataset.week);
      });
    }
    ['weeklyTable', 'zoneWeeklyTable'].forEach(function (id) {
      var t = $(id);
      if (!t) return;
      t.addEventListener('click', function (e) {
        var th = e.target.closest ? e.target.closest('th[data-week]') : null;
        if (th && th.dataset.week) U.selectWeek(th.dataset.week);
      });
    });
    var close = $('weekDrillClose');
    if (close) close.addEventListener('click', function () { U.closeDrill(); });

    /* 상품 클릭 → 색상·사이즈(바코드) 상세 */
    ['weekDrillUp', 'weekDrillDown', 'moversUp', 'moversDown'].forEach(bindDetailClicks);

    /* 조닝 기여도 행 → 해당 조닝 급증/하락 TOP 10 */
    var zlist = $('weekDrillZoneList');
    if (zlist) {
      zlist.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-zone]') : null;
        if (b && b.dataset.zone) U.selectZone(b.dataset.zone);
      });
    }
    var reset = $('weekDrillReset');
    if (reset) reset.addEventListener('click', function () {
      state.selectedZone = null;
      renderDrill();
    });
    /* 조닝 추이 표의 조닝 행 → 해당 조닝 상세 (주차가 없으면 최신 주차) */
    var ztable = $('zoneWeeklyTable');
    if (ztable) {
      ztable.addEventListener('click', function (e) {
        var th = e.target.closest ? e.target.closest('th[data-week]') : null;
        if (th) return;
        var tr = e.target.closest ? e.target.closest('tr[data-zone]') : null;
        if (tr && tr.dataset.zone) U.selectZone(tr.dataset.zone);
      });
    }
  };
})(window);
