/* =====================================================================
   VM 에이전트 — 차주 레이아웃 계획 UI
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var V = MS.VM;
  var U = MS.VMUI = {};
  var KEY = 'seongsuiro.vm.v1';

  /* 데모/실데이터 저장본 분리 — 잠금 해제 후 데모 계획이 섞이지 않도록 */
  function storeKey() { return MS.storeKey ? MS.storeKey(KEY) : KEY; }

  var state = null;      // zones / rules / plan / weekStart
  var data = null;       // vm-data (items, zones, heroHub)
  var last = null;       // { plan, metrics, list }
  var filter = '';
  var weekly = null;     // MS.Weekly 분석 결과 (주간 조닝 추이)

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

  function load() {
    var base = V.defaultState(data);
    try {
      var raw = localStorage.getItem(storeKey());
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.zones && s.zones.length && (!s.dataMode || s.dataMode === MS.DATA_MODE)) {
          // 새 존이 추가되면 보강
          base.zones.forEach(function (z) {
            var ex = null;
            s.zones.forEach(function (x) { if (x.id === z.id) ex = x; });
            if (!ex) { s.zones.push(z); return; }
            ex.name = z.name; ex.label = z.label; ex.code = z.code; ex.fixed = z.fixed; ex.gender = z.gender;
            if (!ex.cats || !ex.cats.length) ex.cats = z.cats;
            if (ex.cap == null) ex.cap = z.cap;
          });
          s.rules = s.rules && s.rules.length ? s.rules : V.defaultRules();
          /* 새 원칙(재고 과다·VP 고정)이 추가되면 기존 저장값에도 보강 */
          V.defaultRules().forEach(function (r) {
            if (!s.rules.some(function (x) { return x.id === r.id; })) s.rules.push(r);
          });
          /* 조닝맵에서 빠진 존(이전 달 기준)은 정리 */
          var ids = {};
          base.zones.forEach(function (z) { ids[z.id] = 1; });
          s.zones = s.zones.filter(function (z) { return ids[z.id]; });
          s.plan = s.plan || {};
          Object.keys(s.plan).forEach(function (c) { if (!ids[s.plan[c].zone]) delete s.plan[c]; });
          /* 배치 규칙이 바뀌면(조닝맵 기준 배치) 이전 규칙으로 만든 계획을 버리고 다시 만든다 */
          if (s.planVersion !== V.PLAN_VERSION) s.plan = {};
          if (!s._items || !s._items.length) s._items = V.uploadedItems();
          if (!s.weekStart) s.weekStart = V.nextWeekStart();
          return s;
        }
      }
    } catch (e) { /* ignore */ }
    base.weekStart = V.nextWeekStart();
    return base;
  }

  function save() {
    state.dataMode = MS.DATA_MODE;
    try { localStorage.setItem(storeKey(), JSON.stringify(state)); } catch (e) {}
  }

  /* ---------------- 렌더 ---------------- */
  function analysis() {
    return MS.Dashboard && MS.Dashboard.state && MS.Dashboard.state.a;
  }

  function regenerate(silent) {
    var a = analysis();
    if (!a) return;
    last = V.generate(state, a, V.allItems(data.items));
    state.plan = {};
    Object.keys(last.plan).forEach(function (k) { state.plan[k] = last.plan[k]; });
    state.planVersion = V.PLAN_VERSION;
    state.updatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
    save();
    if (!silent && MS.toast) MS.toast('차주 레이아웃 계획을 생성했습니다 · ' + Object.keys(state.plan).length + '개 상품');
  }

  function uploadedItems() {
    return (state._items || []);
  }

  U.setData = function (d) { data = d; };

  function zoneMap() {
    var m = {};
    state.zones.forEach(function (z) { m[z.id] = z; });
    return m;
  }

  /* 조닝맵 존 메타 (전용 존·브랜드 태그·상품 수) */
  function zoningZone(id) {
    var zm = global.SEONGSUIRO_ZONING;
    var list = (zm && zm.zones) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* 조닝맵 열 — 상품이 어느 조닝으로 매칭됐는지 (계획 존과 다르면 표시) */
  function zoningCell(r) {
    var z = r.m && r.m.zoning;
    if (!z || !z.zone) return '<span class="sub">미매칭</span>';
    var same = r.p.zone === z.zone;
    var q = z.quality === 'exact' || z.quality === 'name' ? '' :
      ' <span class="tag">' + esc(V.qualityLabel(z.quality)) + '</span>';
    return '<div style="font-size:12px">' + esc(z.label) + q + '</div>' +
      (same ? '' : '<div class="sub"><span class="tag amber">계획 ' + esc((r.z && (r.z.label || r.z.name)) || r.p.zone) + '</span></div>');
  }

  function planRows() {
    if (!last) return [];
    var zm = zoneMap();
    var rows = [];
    Object.keys(state.plan).forEach(function (code) {
      var p = state.plan[code];
      var m = last.metrics[code];
      if (!m) return;
      if (filter && (m.name + code).toLowerCase().indexOf(filter) < 0) return;
      rows.push({ code: code, p: p, m: m, z: zm[p.zone] });
    });
    rows.sort(function (x, y) {
      var ix = state.zones.findIndex(function (z) { return z.id === x.p.zone; });
      var iy = state.zones.findIndex(function (z) { return z.id === y.p.zone; });
      if (ix !== iy) return ix - iy;
      return (x.p.rank || 0) - (y.p.rank || 0);
    });
    return rows;
  }

  function stockCls(m) {
    if (!m || m.stock == null) return 'none';
    if (m.stock <= 0) return 'out';
    if (m.cover != null && m.cover < 2) return 'risk';
    if (m.cover != null && m.cover < 4) return 'low';
    if (m.cover != null && m.cover >= 8) return 'over';
    return 'ok';
  }

  function tierChip(t) {
    var cls = t === 'HERO' ? 'red' : t === 'HERO SUB' ? 'amber' : t === '핵심' ? 'green' : t === 'RANK' ? 'blue' : '';
    return '<span class="tag ' + cls + '">' + esc(t) + '</span>';
  }

  /* 공개 페이지처럼 VM 데이터가 데모일 때는 실제 성수이로점 조닝맵의 존을 쓴다.
     (조닝맵은 공개 데이터 · VM·B200·재고는 데모) */
  function resolveData(d) {
    d = d || { zones: [], items: [], heroHub: [] };
    var zm = global.SEONGSUIRO_ZONING;
    var zs = zm && zm.zones;
    if (!zs || !zs.length) return d;
    var meta = d.meta || {};
    var demo = !d.meta || /데모/.test(String(meta.zoningSource || '')) || /데모/.test(String(meta.tierSource || ''));
    if (!demo) return d;
    var m2 = {};
    Object.keys(meta).forEach(function (k) { m2[k] = meta[k]; });
    m2.zoningSource = (zm.meta && zm.meta.source) || m2.zoningSource || '';
    return { meta: m2, zones: zs, items: d.items || [], heroHub: d.heroHub || [] };
  }

  U.render = function () {
    if (!data) data = resolveData(global.SEONGSUIRO_VM);
    if (!state) state = load();
    if (!last) regenerate(true);

    renderBar();
    renderKpi();
    renderZones();
    renderTiers();
    renderData();
    renderPlanTable();
    renderZonesEditor();
    renderRules();
    renderHero();
    renderStock();
    U.renderInsights(weekly);
  };


  /* ---------- 재고 · 입고 탭 ---------- */
  var stockMode = 'risk';
  function stockRows() {
    var items = (MS.VM && MS.VM.allItems) ? MS.VM.allItems((data && data.items) || []) : ((data && data.items) || []);
    return items.map(function (it) {
      var stock = it.stock != null ? it.stock : null;
      var s2w = it.s2w || 0;
      var weekly = s2w > 0 ? s2w / 2 : 0;
      var cover = stock == null ? null : (stock === 0 ? 0 : (weekly > 0 ? stock / weekly : null));
      return {
        code: it.code, name: it.name, tier: it.tier || '', category: it.category || '',
        stock: stock, cover: cover, inQty: it.inQty || 0, inDate: it.inDate || '',
        sellThrough: it.sellThrough
      };
    });
  }
  function isRisk(x) {
    return x.stock != null && (x.stock === 0 || (x.cover != null && x.cover < 2) || x.stock <= 3);
  }
  function stockKpi(list) {
    var box = $('stockKpi');
    if (!box) return;
    var withStock = list.filter(function (x) { return x.stock != null; });
    var risk = list.filter(isRisk);
    var over = list.filter(function (x) { return x.stock != null && x.cover != null && x.cover >= 8; });
    var inbound = list.filter(function (x) { return x.inQty > 0; });
    var inQty = inbound.reduce(function (a, x) { return a + x.inQty; }, 0);
    var m = (data && data.meta) || {};
    var cards = [
      ['재고 입력', MS.num(withStock.length) + '종', '미입력 ' + MS.num(list.length - withStock.length) + '종 · B200 ' + MS.num(list.length) + '종'],
      ['결품 · 2주 미만', MS.num(risk.length) + '종', '재고 0 포함 · 앞열·리필 우선'],
      ['재고 과다', MS.num(over.length) + '종', '8주 이상 · 후면·하단으로'],
      ['입고 예정', MS.num(inbound.length) + '종', MS.num(inQty) + '개' + (m.inboundDate ? ' · ' + m.inboundDate : '')]
    ];
    box.innerHTML = cards.map(function (c) {
      return '<div class="kpi"><div class="kpi-label">' + c[0] + '</div>' +
        '<div class="kpi-value">' + c[1] + '</div><div class="kpi-sub">' + esc(c[2]) + '</div></div>';
    }).join('');
    var tag = $('stockUpdatedTag');
    if (tag) tag.textContent = (state && state.lastInbound) || (m.inboundDate ? '입고 ' + m.inboundDate : '재고 ' + (m.stockSource || '-'));
  }
  function renderStock() {
    if (!$('stockTable')) return;
    var list = stockRows();
    stockKpi(list);
    var rows;
    if (stockMode === 'over') {
      rows = list.filter(function (x) { return x.stock != null && x.cover != null && x.cover >= 8; })
        .sort(function (a, b) { return b.cover - a.cover; });
    } else if (stockMode === 'inbound') {
      rows = list.filter(function (x) { return x.inQty > 0; })
        .sort(function (a, b) { return (b.inQty - a.inQty); });
    } else {
      rows = list.filter(isRisk)
        .sort(function (a, b) { return (a.stock - b.stock) || ((a.cover == null ? 99 : a.cover) - (b.cover == null ? 99 : b.cover)); });
    }
    var head = '<thead><tr><th style="width:34px">#</th><th>품번</th><th>품명</th><th>등급</th>' +
      '<th class="num">재고</th><th class="num">재고 주수</th><th class="num">입고 예정</th><th>입고일</th></tr></thead>';
    var body = rows.slice(0, 80).map(function (r, i) {
      var cls = r.stock === 0 ? 'zi-stock out' : (r.cover != null && r.cover < 2 ? 'zi-stock risk' : (r.cover != null && r.cover >= 8 ? 'zi-stock over' : 'zi-stock ok'));
      return '<tr><td>' + (i + 1) + '</td><td class="mono">' + esc(r.code) + '</td><td>' + esc(r.name || '') + '</td>' +
        '<td>' + esc(r.tier) + '</td>' +
        '<td class="num"><span class="' + cls + '">' + (r.stock == null ? '미입력' : MS.num(r.stock) + '개') + '</span></td>' +
        '<td class="num">' + (r.cover == null ? '—' : r.cover.toFixed(1) + '주') + '</td>' +
        '<td class="num">' + (r.inQty ? MS.num(r.inQty) + '개' : '—') + '</td>' +
        '<td>' + esc(r.inDate || '—') + '</td></tr>';
    }).join('');
    $('stockTable').innerHTML = head + '<tbody>' + (body || '<tr><td colspan="8" class="cap">해당 상품이 없습니다. 재고 파일을 올리면 채워집니다.</td></tr>') + '</tbody>';
  }
  U.setStockMode = function (mode) { stockMode = mode; renderStock(); U.renderInsights(weekly); };

  function renderBar() {
    var d = MS.Sched.parseKey(state.weekStart);
    var end = MS.Sched.parseKey(MS.Sched.addDays(state.weekStart, 6));
    $('vmWeek').textContent = (d.getMonth() + 1) + '/' + d.getDate() + ' – ' + (end.getMonth() + 1) + '/' + end.getDate();
    $('vmWeekSub').textContent = '차주 레이아웃 계획 · ' + state.weekStart + ' 주';
  }

  function renderKpi() {
    var zm = zoneMap();
    var count = Object.keys(state.plan).length;
    var tiers = { 'HERO': 0, 'HERO SUB': 0, '핵심': 0, 'RANK': 0, 'ORDER': 0 };
    var cap = 0, filled = 0;
    state.zones.forEach(function (z) { if (z.on !== false) cap += z.cap; });
    Object.keys(state.plan).forEach(function (c) {
      var p = state.plan[c];
      tiers[p.tier] = (tiers[p.tier] || 0) + 1;
      filled++;
    });
    var newIn = 0, risk = 0, noStock = 0, vpFixed = 0;
    Object.keys(state.plan).forEach(function (c) {
      var m = last.metrics[c];
      if (!m) return;
      if (m.inQty) newIn++;
      if (m.stock == null) { noStock++; }
      else if (m.qty >= 8 && (m.stock <= 0 || (m.cover != null && m.cover < 2))) risk++;
      if (state.plan[c].vpFixed) vpFixed++;
    });
    var cards = [
      { label: '배치 상품', value: count + '<small>개</small>', foot: '존 용량 ' + filled + '/' + cap, dark: true },
      { label: 'HERO / SUB', value: tiers['HERO'] + ' / ' + tiers['HERO SUB'], foot: 'B200 등급 기준' },
      { label: '핵심 / RANK', value: tiers['핵심'] + ' / ' + tiers['RANK'], foot: 'ORDER ' + tiers['ORDER'] + '개' },
      { label: 'VP 고정', value: vpFixed + '<small>개</small>', foot: '조닝맵 고정 · 추천 제외' },
      { label: '신상·입고 배치', value: newIn + '<small>개</small>', foot: '당주 입고분' },
      { label: '재고 리스크', value: risk + '<small>개</small>', foot: '2주 미만 ' + risk + ' · 재고 미입력 ' + noStock }
    ];
    var box = $('vmKpi');
    box.innerHTML = '';
    cards.forEach(function (c) {
      box.appendChild(el('div', 'kpi' + (c.dark ? ' dark' : ''),
        '<div class="label">' + c.label + '</div><div class="value">' + c.value + '</div><div class="foot">' + c.foot + '</div>'));
    });
  }

  function renderZones() {
    var box = $('vmZones');
    box.innerHTML = '';
    var byZone = {};
    Object.keys(state.plan).forEach(function (code) {
      var p = state.plan[code];
      (byZone[p.zone] = byZone[p.zone] || []).push(code);
    });
    state.zones.filter(function (z) { return z.on !== false; }).forEach(function (z) {
      var codes = (byZone[z.id] || []).sort(function (a, b) { return (state.plan[a].rank || 0) - (state.plan[b].rank || 0); });
      var card = el('div', 'zone-card' + (z.fixed ? ' fixed' : ''));
      var stockSum = 0, stockN = 0;
      codes.forEach(function (code) {
        var m = last.metrics[code];
        if (m && m.stock != null) { stockSum += m.stock; stockN++; }
      });
      var head = '<div class="zone-head"><div>' + (z.code ? '<span class="zone-code">' + esc(z.code) + '</span> ' : '') +
        '<b>' + esc(z.label || z.name) + '</b>' + (z.fixed ? ' <span class="tag dark">VP 고정</span>' : '') +
        ((zoningZone(z.id) || {}).exclusive ? ' <span class="tag">전용</span>' : '') +
        '</div><span class="zone-meta">' + esc(z.gender) + ' · ' + codes.length + '/' + z.cap +
        (stockN ? ' · 재고 ' + MS.num(stockSum) + '개' : (codes.length ? ' · 재고 미입력' : '')) + '</span></div>';
      var list = '<div class="zone-list">';
      if (!codes.length) {
        var zz = zoningZone(z.id);
        list += '<div class="zone-empty">' + (zz && zz.exclusive
          ? '조닝맵 전용 존(' + esc(zz.brandTag || '브랜드') + ') — 이번 계획에 해당 상품 없음 · 조닝맵 ' + MS.num((zz.products || []).length) + '종'
          : '배치 없음') + '</div>';
      }
      codes.forEach(function (code) {
        var p = state.plan[code], m = last.metrics[code];
        if (!m) return;
        var reason = V.reasons(m, z, state).slice(0, 3).join(' · ');
        var place = MS.Floorplan ? V.placeOf(m, z.id) : '';
        list += '<div class="zone-item" data-code="' + esc(code) + '">' +
          '<span class="zi-rank">' + (p.rank || '') + '</span>' +
          tierChip(p.tier) +
          '<span class="zi-name" title="' + esc(m.name) + '">' + esc(m.name) + '</span>' +
          '<span class="zi-stock ' + stockCls(m) + '">' + esc(V.stockLabel(m)) + '</span>' +
          (place ? '<span class="zi-place">' + esc(place) + '</span>' : '') +
          '<span class="zi-reason">' + esc(reason) + '</span></div>';
      });
      list += '</div>';
      card.innerHTML = head + list;
      box.appendChild(card);
    });
    box.querySelectorAll('.zone-item').forEach(function (n) {
      n.addEventListener('click', function () {
        filter = n.dataset.code.toLowerCase();
        $('vmSearch').value = n.dataset.code;
        renderPlanTable();
        $('vmPlanTable').scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
  }

  function renderTiers() {
    var a = analysis();
    var ref = { 'HERO': 0, 'HERO SUB': 0, '핵심': 0, 'RANK': 0, 'ORDER': 0 };
    (data.items || []).forEach(function (it) { ref[it.tier] = (ref[it.tier] || 0) + 1; });
    var box = $('vmTiers');
    var total = 0;
    Object.keys(ref).forEach(function (k) { total += ref[k]; });
    total = total || 1;
    var html = '';
    V.TIERS.forEach(function (t) {
      var share = ref[t] / total;
      html += '<div class="row" style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;padding:5px 0">' +
        tierChip(t) + '<span class="val">' + ref[t] + ' <span style="color:var(--muted);font-weight:400">(' + MS.pct(share, 0) + ')</span></span>' +
        '<div class="bar" style="grid-column:1/3"><i style="width:' + (share * 300) + '%"></i></div></div>';
    });
    html += '<p class="cap" style="margin-top:8px">B200 전체 스타일 ' + MS.num(total) + '종의 등급 구성입니다. 참고: 남성 HERO 7.5% · 여성 HERO 8.4%</p>';
    box.innerHTML = html;
  }

  function renderData() {
    var box = $('vmDataList');
    var m = (data && data.meta) || {};
    var zinfo = global.SEONGSUIRO_ZONING && global.SEONGSUIRO_ZONING.meta ? global.SEONGSUIRO_ZONING.meta : {};
    var rows = [
      ['조닝맵', ((zinfo.source || m.zoningSource || '기본값').split(' — ')[0]) + (zinfo.itemCount ? ' · ' + MS.num(zinfo.itemCount) + '건' : '')],
      ['존 표시', '조닝 이름 + 코드 (예: NEO GRUNGE (M3))'],
      ['등급', m.tierSource || 'B200'],
      ['재고', m.stockSource || '-'],
      ['재고 입력', MS.num((data.items || []).filter(function (x) { return x.stock != null; }).length) + '종 (미입력 ' + MS.num((data.items || []).filter(function (x) { return x.stock == null; }).length) + '종)'],
      ['입고', (m.inboundSource || '-') + (m.inboundDate ? ' · ' + m.inboundDate : '')],
      ['입고 예정', MS.num((data.items || []).filter(function (x) { return x.inQty; }).length) + '종'],
      ['도면', MS.Floorplan && MS.Floorplan.data() ? MS.Floorplan.data().meta.source : '-'],
      ['VP 고정', (function () {
        var fl = (global.SEONGSUIRO_ZONING && global.SEONGSUIRO_ZONING.zones || []).filter(function (z) { return z.fixed; });
        return fl.length ? fl.map(function (z) { return MS.Zoning ? MS.Zoning.label(z) : z.name; }).join(' · ') : '-';
      })()],
      ['B200 스타일', MS.num((data.items || []).length) + '종']
    ];
    if (state._items && state._items.length) rows.push(['업로드 반영', MS.num(state._items.length) + '종']);
    if (state.lastInbound) rows.push(['마지막 입고 업로드', state.lastInbound]);
    box.innerHTML = rows.map(function (r) {
      return '<div class="row"><span>' + r[0] + '</span><span>' + esc(r[1]) + '</span></div>';
    }).join('');
    $('vmUpdated').textContent = state.updatedAt || '-';
  }

  function renderPlanTable() {
    var t = $('vmPlanTable');
    var rows = planRows();
    var head = '<thead><tr><th style="width:34px">#</th><th>존</th><th>조닝맵</th><th>등급</th><th>품번</th><th>품명</th>' +
      '<th>성별</th><th class="num">4주</th><th class="num">재고</th><th class="num">입고</th><th>전개 위치(도면)</th><th>근거</th><th></th></tr></thead>';
    var body = '<tbody>';
    rows.forEach(function (r, i) {
      var m = r.m;
      var zoneOpts = state.zones.map(function (z) {
        return '<option value="' + esc(z.id) + '"' + (z.id === r.p.zone ? ' selected' : '') + '>' + esc(z.label || z.name) + '</option>';
      }).join('');
      var tierOpts = V.TIERS.map(function (x) {
        return '<option' + (x === r.p.tier ? ' selected' : '') + '>' + x + '</option>';
      }).join('');
      var place = MS.Floorplan ? V.placeOf(m, r.p.zone) : '';
      body += '<tr data-code="' + esc(r.code) + '">' +
        '<td class="sub">' + (i + 1) + (r.p.vpFixed ? ' <span class="tag dark">고정</span>' : '') + '</td>' +
        '<td><select data-f="zone" class="mini-select">' + zoneOpts + '</select></td>' +
        '<td style="max-width:190px">' + zoningCell(r) + '</td>' +
        '<td><select data-f="tier" class="mini-select">' + tierOpts + '</select></td>' +
        '<td class="sub">' + esc(r.code) + '</td>' +
        '<td><div class="nm">' + esc(m.name) + '</div><div class="sub">' + esc(m.item || '') + ' · ' + esc(m.season || '') + '</div></td>' +
        '<td class="sub">' + esc(m.gender) + '</td>' +
        '<td class="num">' + MS.num(m.qty) + '</td>' +
        '<td class="num ' + stockCls(m) + '">' + (m.stock != null ? '<b>' + MS.num(m.stock) + '</b>' + (m.cover != null ? '<span class="sub">' + m.cover.toFixed(1) + '주</span>' : '') : '<span class="sub">미입력</span>') + '</td>' +
        '<td class="num">' + (m.inQty ? MS.num(m.inQty) : '-') + '</td>' +
        '<td class="sub" style="max-width:190px">' + esc(place) + '</td>' +
        '<td class="sub" style="max-width:280px">' + esc(V.reasons(m, r.z, state).join(' · ')) + '</td>' +
        '<td><button class="btn ghost small" data-f="del" title="계획에서 빼기">×</button></td></tr>';
    });
    body += '</tbody>';
    t.innerHTML = head + body;
    if (!rows.length) t.innerHTML = head + '<tbody><tr><td colspan="13" class="empty">계획이 비어 있습니다. 상단의 ‘계획 생성’을 눌러 주세요.</td></tr></tbody>';

    t.querySelectorAll('tr[data-code]').forEach(function (tr) {
      var code = tr.dataset.code;
      tr.querySelector('select[data-f="zone"]').addEventListener('change', function (e) {
        state.plan[code].zone = e.target.value;
        state.plan[code].rank = 99;
        save(); U.render();
      });
      tr.querySelector('select[data-f="tier"]').addEventListener('change', function (e) {
        state.plan[code].tier = e.target.value;
        save(); U.render();
      });
      tr.querySelector('button[data-f="del"]').addEventListener('click', function () {
        delete state.plan[code];
        save(); U.render();
      });
    });
  }

  function renderZonesEditor() {
    var t = $('vmZonesTable');
    var head = '<thead><tr><th>켜기</th><th>존</th><th>성별</th><th>카테고리</th><th class="num">용량</th></tr></thead>';
    var body = '<tbody>';
    state.zones.forEach(function (z) {
      body += '<tr data-id="' + esc(z.id) + '">' +
        '<td><input type="checkbox" data-f="on" ' + (z.on !== false ? 'checked' : '') + '></td>' +
        '<td><div class="nm" style="font-size:12px">' + esc(z.label || z.name) + (z.fixed ? ' <span class="tag dark">VP 고정</span>' : '') + '</div><div class="sub">' + esc(z.kind) + '</div></td>' +
        '<td class="sub">' + esc(z.gender) + '</td>' +
        '<td class="sub" style="max-width:220px">' + esc(z.cats.join(', ')) + '</td>' +
        '<td class="num"><input type="number" data-f="cap" value="' + z.cap + '" min="0" max="40" style="width:52px;text-align:right;border:1px solid var(--line);border-radius:6px;padding:3px 5px"></td>' +
        '</tr>';
    });
    body += '</tbody>';
    t.innerHTML = head + body;
    t.querySelectorAll('tr[data-id]').forEach(function (tr) {
      var z = state.zones.filter(function (x) { return x.id === tr.dataset.id; })[0];
      tr.querySelector('input[data-f="on"]').addEventListener('change', function (e) {
        z.on = e.target.checked; save(); regenerate(true); U.render();
      });
      tr.querySelector('input[data-f="cap"]').addEventListener('change', function (e) {
        z.cap = Math.max(0, +e.target.value || 0); save(); regenerate(true); U.render();
      });
    });
  }

  function renderRules() {
    var box = $('vmRules');
    box.innerHTML = '';
    state.rules.forEach(function (r) {
      var row = el('label', 'rule-row');
      row.innerHTML = '<input type="checkbox" ' + (r.on ? 'checked' : '') + '> <span>' + esc(r.text) + '</span>';
      row.querySelector('input').addEventListener('change', function (e) {
        r.on = e.target.checked; save(); regenerate(true); U.render();
      });
      box.appendChild(row);
    });
  }

  function renderHero() {
    var box = $('vmHeroList');
    if (!box) return;
    var hub = (data.heroHub || []).slice(0, 6);
    if (!hub.length) { box.innerHTML = '<p class="empty">히어로 허브 데이터가 없습니다.</p>'; return; }
    box.innerHTML = hub.map(function (h) {
      return '<div class="pair"><div class="names">' + esc(h.name) + ' <span>' + esc(h.color) + '</span></div>' +
        '<div class="meta"><b>' + esc(h.offlineQty || h.qty) + '</b>' + esc(h.hubDate || '') + '</div></div>';
    }).join('');
  }

  /* ---------------- 차주 운영 우선순위 · 진열 추천 · 주간 보고 ---------------- */
  var priorities = [];

  function growthTag(g) {
    return g === '성장' ? '<span class="tag green">성장</span>'
      : g === '둔화' ? '<span class="tag red">둔화</span>'
        : g === '신규' ? '<span class="tag blue">신규</span>'
          : '<span class="tag">유지</span>';
  }

  function signedWon(v) {
    var s = MS.num(Math.round(Math.abs(v || 0) / 10000));
    return (v > 0 ? '+' : v < 0 ? '-' : '') + s + '만';
  }

  U.renderInsights = function (res) {
    if (res) weekly = res;
    if (!weekly) return;
    var box = $('vmPriorities');
    if (!box) return;
    priorities = MS.Weekly.priorities(weekly);
    renderPriorities();
    renderDisplayTable();
    renderReportBox();
    renderVpFixed();
    renderFloor();
    var basis = $('vmPriorityBasis');
    if (basis) basis.textContent = (weekly.meta.latest || '—') + ' 실적 기준';
  };

  function renderPriorities() {
    var box = $('vmPriorities');
    if (!box) return;
    if (!priorities.length) {
      box.innerHTML = '<p class="empty">주간 판매 데이터가 부족해 우선순위를 만들지 못했습니다.</p>';
      return;
    }
    var html = '';
    priorities.forEach(function (tier) {
      html += '<div class="prio-tier"><div class="prio-grade g' + tier.rank + '">' + tier.label + '</div><div class="prio-zones">';
      tier.zones.forEach(function (z) {
        var wowTxt = z.wow == null ? '신규' : (z.wow > 0 ? '+' : '') + (z.wow * 100).toFixed(1) + '%';
        html += '<div class="prio-card">' +
          '<div class="prio-top"><b>' + esc(z.name) + '</b>' + growthTag(z.growth) +
          '<span class="prio-val ' + (z.delta > 0 ? 'up' : z.delta < 0 ? 'down' : '') + '">' +
          signedWon(z.delta) + ' · ' + wowTxt + '</span></div>' +
          '<p class="prio-action">' + esc(z.action) + '</p>';
        if (z.items.length) {
          html += '<div class="prio-items">' + z.items.slice(0, 3).map(function (x) {
            return '<div class="pi"><span class="pi-name">' + esc(x.name) + '</span>' +
              '<span class="pi-qty">' + MS.num(x.qtyPrev) + '→' + MS.num(x.qtyNow) + '개</span>' +
              '<span class="pi-stock ' + esc(x.stockState || 'none') + '">' + esc(x.stockText || '재고 —') + '</span>' +
              '<span class="pi-form">' + esc(x.form) + ' · ' + esc(x.method) + '</span>' +
              (x.place ? '<span class="pi-place">' + esc(x.place) + '</span>' : '') + '</div>';
          }).join('') + '</div>';
        }
        html += '</div>';
      });
      html += '</div></div>';
    });
    box.innerHTML = html;
  }

  function renderDisplayTable() {
    var box = $('vmDisplay');
    if (!box) return;
    var rows = [];
    priorities.forEach(function (tier) {
      tier.zones.forEach(function (z) {
        z.items.slice(0, 2).forEach(function (x) { rows.push({ zone: z.name, item: x }); });
      });
    });
    if (!rows.length) {
      box.innerHTML = '<p class="empty">진열 추천을 만들 상품이 없습니다.</p>';
      return;
    }
    var html = '<p class="cap" style="margin-bottom:8px">' +
      '<b style="color:var(--ink)">점두 노출</b> = 입구·유리면 전면 · <b style="color:var(--ink)">행잉</b> = 벽면·아일랜드 행거 · ' +
      '<b style="color:var(--ink)">폴딩</b> = 테이블·집기 하단 · 재고 2주 미만은 앞열, 8주 이상은 후면·하단으로 내립니다. ' +
      '전개 위치는 성수이로점 평면도 집기 기준입니다.</p>';
    html += '<div class="tbl-wrap" style="max-height:460px"><table class="data"><thead><tr>' +
      '<th>조닝</th><th>상품</th><th class="num">판매(전주→금주)</th><th class="num">재고</th>' +
      '<th>추천 진열</th><th>전개 위치(도면)</th><th>근거</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var x = r.item;
      var formCls = x.form === '점두 노출' ? 'green' : x.form === '아일랜드' || x.form === '테이블' ? 'amber' : '';
      html += '<tr><td class="sub">' + esc(r.zone) + '</td>' +
        '<td><div class="nm">' + esc(x.name) + '</div><div class="sub">' + esc(x.code) + (x.tier ? ' · ' + esc(x.tier) : '') + '</div></td>' +
        '<td class="num">' + MS.num(x.qtyPrev) + '→' + MS.num(x.qtyNow) + '</td>' +
        '<td class="num ' + esc(x.stockState || 'none') + '"><b>' + (x.stock != null ? '재고 ' + MS.num(x.stock) + '개' : '—') + '</b>' + (x.cover != null ? '<span class="sub">' + x.cover.toFixed(1) + '주</span>' : '') + '</td>' +
        '<td><span class="tag ' + formCls + '">' + esc(x.form) + '</span> <span class="sub">' + esc(x.method) + '</span></td>' +
        '<td class="sub">' + esc(x.place || '') + '</td>' +
        '<td class="sub" style="max-width:240px">' + esc(x.why) + '</td></tr>';
    });
    html += '</tbody></table></div>';
    box.innerHTML = html;
  }

  /* ---------------- VP 고정 레이아웃 ---------------- */
  function renderVpFixed() {
    var box = $('vmVpFixed');
    if (!box) return;
    if (!state || !last) { box.innerHTML = '<p class="empty">레이아웃 계획을 만든 뒤 표시됩니다.</p>'; return; }
    var zoning = global.SEONGSUIRO_ZONING;
    var Z = MS.Zoning;
    if (!zoning || !Z) { box.innerHTML = '<p class="empty">조닝맵 데이터가 없습니다.</p>'; return; }
    var fixed = (zoning.zones || []).filter(function (z) { return z.fixed; });
    if (!fixed.length) { box.innerHTML = '<p class="empty">VP 고정 존이 없습니다.</p>'; return; }
    var byZone = {};
    Object.keys(state.plan).forEach(function (c) {
      var p = state.plan[c];
      if (p.vpFixed) (byZone[p.zone] = byZone[p.zone] || []).push(c);
    });
    var totalPins = 0;
    var html = '';
    fixed.forEach(function (z) {
      var label = Z.label(z);
      var codes = (byZone[z.id] || []).sort(function (a, b) {
        return (state.plan[a].rank || 0) - (state.plan[b].rank || 0);
      });
      totalPins += codes.length;
      var prods = z.products || [];
      html += '<div class="vp-card">' +
        '<div class="vp-head"><b>' + esc(label) + '</b>' +
        '<span class="sub">조닝맵 ' + MS.num(prods.length) + '상품 / ' + MS.num(z.itemCount || 0) + 'SKU</span></div>' +
        '<div class="vp-pins">';
      if (!codes.length) html += '<div class="zone-empty">계획에 고정된 품목 없음</div>';
      codes.forEach(function (c) {
        var m = last && last.metrics[c];
        if (!m) return;
        html += '<div class="vp-pin"><span class="zi-rank">' + state.plan[c].rank + '</span>' + tierChip(m.tier) +
          '<span class="zi-name">' + esc(m.name) + '</span>' +
          '<span class="zi-stock ' + stockCls(m) + '">' + esc(V.stockLabel(m)) + '</span>' +
          '<span class="sub">' + esc(m.code) + '</span></div>';
      });
      html += '</div>';
      html += '<details class="vp-all"><summary>조닝맵 고정 상품 ' + MS.num(prods.length) + '종 전체 보기</summary><div class="vp-prodlist">' +
        prods.map(function (p) { return '<span class="vp-prod">' + esc(p) + '</span>'; }).join('') + '</div></details>';
      html += '</div>';
    });
    var tag = $('vmVpTag');
    if (tag) tag.textContent = '고정 ' + totalPins + '개 · 추천 배치 제외';
    box.innerHTML = html;
  }

  /* ---------------- 도면 기반 구역별 집기 ---------------- */
  function renderFloor() {
    var box = $('vmFloorZones');
    if (!box) return;
    var d = MS.Floorplan && MS.Floorplan.data();
    if (!d) { box.innerHTML = '<p class="empty">도면 데이터가 없습니다.</p>'; return; }
    var src = $('vmFloorSource');
    if (src) src.textContent = d.meta.source;

    /* 최신 M/W 조닝 도면 블록 */
    var latest = '';
    var plans = MS.Floorplan.latestPlans();
    ['m', 'w'].forEach(function (pk) {
      var plan = plans[pk];
      if (!plan) return;
      var blocks = MS.Floorplan.latestRows(pk);
      latest += '<div class="plan-col"><div class="plan-head"><b>' + esc(plan.label) + '</b>' +
        '<span class="sub">입구 · ' + esc(plan.entrance || '') + '</span></div>' +
        '<div class="block-list">' + blocks.map(function (b) {
          return '<div class="blk"><span class="blk-order">' + (b.order || '') + '</span>' +
            '<div class="blk-body"><b>' + esc(b.label) + '</b>' +
            '<span class="sub">' + esc((b.fixtures || []).map(function (f) { return f.label; }).join(' + ')) + '</span>' +
            '<span class="blk-pos">' + esc(b.position || '') + '</span></div></div>';
        }).join('') + '</div></div>';
    });
    if (latest) {
      latest = '<div class="plan-grid">' + latest + '</div>' +
        '<p class="cap" style="margin:2px 0 12px">최신 조닝 도면(M·W)의 구역 순서 = 입구에서 안쪽으로. 아래 카드는 매장 전체 구역 집기 요약입니다.</p>';
    }
    var rows = MS.Floorplan.summaryRows();
    box.innerHTML = latest + rows.map(function (r) {
      var lis = r.fixtures.map(function (f) {
        return '<li><b>' + esc(f.label) + '</b>' +
          (f.hang ? ' <span class="tag green">행잉</span>' : '') +
          (f.fold ? ' <span class="tag amber">폴딩</span>' : '') +
          '<div class="sub">' + esc(f.note || '') + (f.evidence ? ' · 도면 ' + esc(f.evidence) : '') + '</div></li>';
      }).join('');
      return '<div class="floor-card"><div class="floor-head"><b>' + esc(r.label) + '</b>' +
        '<span class="sub">' + esc(r.gender) + ' · ' + esc(r.position) + '</span></div>' +
        '<ul class="floor-fixtures">' + lis + '</ul>' +
        (r.note ? '<p class="cap">' + esc(r.note) + '</p>' : '') + '</div>';
    }).join('');
    var note = $('vmFloorNote');
    if (note) {
      var st = d.store || {};
      var src = (MS.Floorplan.latestSources() || []).map(function (x) { return x.label; }).join(' · ');
      note.innerHTML = '면적 ' + esc(st.salesArea || '') + ' · 피팅룸 ' + esc(st.fittingRoom || '') + ' · 저장 ' + esc(st.storage || '') +
        (src ? '<br>최신 기준: ' + esc(src) : '') +
        '<br>※ ' + (d.assumptions || []).join(' ');
    }
  }

  function renderReportBox() {
    var pre = $('vmReport');
    if (!pre) return;
    pre.textContent = MS.Weekly.reportText(weekly, priorities);
  }

  function copyReport() {
    var pre = $('vmReport');
    if (!pre) return;
    var text = pre.textContent;
    function done() { MS.toast('주간 요약을 복사했습니다. Slack·Chat에 붙여넣으세요.', 'good'); }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        done();
      } catch (e) { MS.toast('복사하지 못했습니다. 직접 선택해 복사해 주세요.', 'bad'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else fallback();
  }

  /* ---------------- 업로드 ---------------- */
  function mergeItems(list) {
    state._items = (state._items || []).concat(list);
    // 중복 코드는 마지막 업로드 우선
    var byCode = {};
    state._items.forEach(function (it) { byCode[it.code] = Object.assign(byCode[it.code] || {}, it); });
    state._items = Object.keys(byCode).map(function (k) { return byCode[k]; });
    V.saveUploaded(state._items);
    regenerate(true);
    U.render();
  }

  function parseB200(matrix) {
    var hr = -1;
    for (var i = 0; i < Math.min(matrix.length, 30); i++) {
      var j = (matrix[i] || []).map(String).join('|');
      if (/HERO/.test(j) && /품명/.test(j)) { hr = i; break; }
    }
    if (hr < 0) throw new Error('B200 헤더(HERO·품명)를 찾지 못했습니다.');
    var hdr = matrix[hr].map(function (c) { return String(c == null ? '' : c).replace(/\s+/g, ' ').trim(); });
    function col(re) { for (var i = 0; i < hdr.length; i++) if (re.test(hdr[i])) return i; return -1; }
    var cHero = col(/^HERO$/), cSub = col(/HERO ?SUB/), cCore = col(/핵심/), cRank2 = col(/RANK\(2\)/), cRank = col(/RANK$/);
    var cCode = col(/대표품번/), cName = col(/품명/), cGender = col(/PDC1|성별/), cItem = col(/PDC3|아이템/),
      cSeason = col(/발매 ?시즌/), cPrice = col(/소비자가/), cType = col(/12월 ?점포타입/), cStock = col(/재고 ?주수/),
      cSell = col(/소진율/);
    if (cCode < 0 || cName < 0) throw new Error('B200 품번/품명 열을 찾지 못했습니다.');

    var out = [];
    for (var r = hr + 1; r < matrix.length; r++) {
      var row = matrix[r] || [];
      var code = String(row[cCode] == null ? '' : row[cCode]).trim();
      var name = String(row[cName] == null ? '' : row[cName]).trim();
      if (!code || code === '-' || !name) continue;
      var tier = 'ORDER';
      if (cHero >= 0 && String(row[cHero] || '').indexOf('HERO') >= 0) tier = 'HERO';
      else if (cSub >= 0 && String(row[cSub] || '').trim() && String(row[cSub]).trim() !== '-') tier = 'HERO SUB';
      else if (cCore >= 0 && String(row[cCore] || '').trim() && String(row[cCore]).trim() !== '-') tier = '핵심';
      else if ((cRank2 >= 0 && String(row[cRank2] || '').trim() !== '-') || (cRank >= 0 && String(row[cRank] || '').trim() !== '-')) tier = 'RANK';
      out.push({
        code: code, name: name, tier: tier,
        gender: cGender >= 0 ? String(row[cGender] || '').trim() : '',
        item: cItem >= 0 ? String(row[cItem] || '').trim() : '',
        season: cSeason >= 0 ? String(row[cSeason] || '').trim() : '',
        price: cPrice >= 0 ? (+String(row[cPrice] || 0).replace(/[^\d.]/g, '') || 0) : 0,
        storeType: cType >= 0 ? String(row[cType] || '').trim() : '',
        stockWeeks: cStock >= 0 ? (+String(row[cStock] || '').replace(/[^\d.]/g, '') || null) : null,
        sellThrough: cSell >= 0 ? (+String(row[cSell] || '').replace(/[^\d.]/g, '') || null) : null
      });
    }
    return out;
  }

  function noteDate(v) {
    var m = /(\d{1,2})\s*[\/.월]\s*(\d{1,2})/.exec(String(v == null ? '' : v));
    if (!m) return '';
    return '2026-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
  }

  function dateFromName(name) {
    var m = /(\d{4})[-_.]?(\d{2})[-_.]?(\d{2})/.exec(String(name || ''));
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    return '';
  }

  function parseGeneric(matrix, kind, date) {
    var hr = -1;
    for (var i = 0; i < Math.min(matrix.length, 20); i++) {
      var j = (matrix[i] || []).map(String).join('|');
      if (kind === 'inbound' ? /요청수량|매장명/.test(j) : /재고/.test(j)) { hr = i; break; }
    }
    if (hr < 0) throw new Error('헤더 행을 찾지 못했습니다.');
    var hdr = matrix[hr].map(function (c) { return String(c == null ? '' : c).replace(/\s+/g, ' ').trim(); });
    function col(re) { for (var i = 0; i < hdr.length; i++) if (re.test(hdr[i])) return i; return -1; }
    var cCode = col(kind === 'inbound' ? /스타일 ?컬러코드|품번|SKU/i : /품번|스타일코드|SKU/i);
    var cQty = col(kind === 'inbound' ? /요청수량|수량/ : /재고|수량/);
    var cName = col(/상품명|품명/);
    var noteCol = col(/비고|요청일|입고일/);
    var storeCol = col(/매장명/);
    if (cCode < 0 || cQty < 0) throw new Error('품번/수량 열을 찾지 못했습니다.');
    var out = {};
    for (var r = hr + 1; r < matrix.length; r++) {
      var row = matrix[r] || [];
      var code = String(row[cCode] == null ? '' : row[cCode]).trim();
      if (!code) continue;
      if (kind === 'inbound' && storeCol >= 0) {
        var st = String(row[storeCol] == null ? '' : row[storeCol]).trim();
        if (st && st.indexOf('성수') < 0) continue;   // 다른 매장 행 제외
      }
      if (kind === 'inbound') code = code.replace(/-[^-]*$/, '');
      var qty = +String(row[cQty] == null ? 0 : row[cQty]).replace(/[^\d.-]/g, '');
      if (!isFinite(qty)) continue;
      out[code] = out[code] || { code: code, name: cName >= 0 ? String(row[cName] || '').trim() : '' };
      if (kind === 'inbound') {
        out[code].inQty = (out[code].inQty || 0) + qty;
        var dt = noteDate(row[noteCol]) || date || '';
        if (dt && (!out[code].inDate || dt < out[code].inDate)) out[code].inDate = dt;
        if (!out[code].inName && cName >= 0) out[code].name = String(row[cName] || '').trim();
      } else out[code].stock = (out[code].stock || 0) + qty;
    }
    return Object.keys(out).map(function (k) { return out[k]; });
  }

  /* 파일 1개 읽기 → 항목 배열 (Promise) */
  function readFile(file, kind) {
    var lower = String(file.name || '').toLowerCase();
    var date = dateFromName(file.name);
    if (/\.(xlsx|xls)$/.test(lower)) {
      if (!global.XLSX) return Promise.reject(new Error('엑셀 라이브러리가 없습니다.'));
      return file.arrayBuffer().then(function (buf) {
        var wb = XLSX.read(new Uint8Array(buf), { cellDates: false });
        var best = null;
        for (var i = 0; i < wb.SheetNames.length; i++) {
          var m = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[i]], { header: 1, raw: true, defval: '', blankrows: false });
          try {
            var parsed = kind === 'b200' ? parseB200(m) : parseGeneric(m, kind, date);
            if (parsed.length && (!best || parsed.length > best.length)) best = parsed;
          } catch (e) { /* 다음 시트 */ }
        }
        if (!best) throw new Error('시트에서 해당 데이터를 찾지 못했습니다.');
        return best;
      });
    }
    return file.text().then(function (text) {
      var m = MS.parseDelimited(text);
      return kind === 'b200' ? parseB200(m) : parseGeneric(m, kind, date);
    });
  }

  /* 여러 파일(여러 날 입고정보)을 날짜 순으로 합쳐 반영 */
  function handleFiles(files, kind) {
    var arr = [].slice.call(files || []);
    if (!arr.length) return;
    arr.sort(function (a, b) { return String(dateFromName(a.name)).localeCompare(String(dateFromName(b.name))); });
    var merged = {}, failed = [], lastDate = '';
    var chain = Promise.resolve();
    arr.forEach(function (f) {
      chain = chain.then(function () {
        return readFile(f, kind).then(function (list) {
          list.forEach(function (it) {
            var cur = merged[it.code] = merged[it.code] || { code: it.code, name: it.name };
            if (kind === 'inbound') {
              cur.inQty = (cur.inQty || 0) + (it.inQty || 0);
              if (it.inDate && (!cur.inDate || it.inDate < cur.inDate)) cur.inDate = it.inDate;
            } else if (it.stock != null) {
              cur.stock = (cur.stock || 0) + it.stock;
            }
            if (it.name && !cur.name) cur.name = it.name;
          });
          var d = dateFromName(f.name);
          if (d && d > lastDate) lastDate = d;
        }).catch(function (e) { failed.push(f.name + ': ' + e.message); });
      });
    });
    chain.then(function () {
      var list = Object.keys(merged).map(function (k) { return merged[k]; });
      if (list.length) {
        mergeItems(list);
        if (kind === 'inbound') {
          state.lastInbound = lastDate || new Date().toISOString().slice(0, 10);
          save();
        }
      }
      U.render();
      if (list.length) {
        MS.toast(arr.length + '개 파일 반영 · ' + list.length + '개 품번' +
          (kind === 'inbound' && lastDate ? ' · 입고일 ' + lastDate : ''), 'good');
      }
      if (failed.length) MS.toast('일부 파일을 읽지 못했습니다: ' + failed[0], 'bad');
    });
  }

  /* ---------------- 내보내기 ---------------- */
  function download(name, mime, text) {
    var blob = new Blob(['\uFEFF' + text], { type: mime });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 200);
  }

  function rowsOut() {
    return V.toMatrix(state, state.plan, last.metrics, true);
  }

  U.exportAs = function (kind) {
    var rows = rowsOut();
    var name = '성수이로_차주레이아웃_' + state.weekStart.replace(/-/g, '');
    if (kind === 'tsv') {
      var tsv = MS.Sched.toTSV(rows);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(tsv).then(function () { MS.toast('레이아웃 계획을 복사했습니다.', 'good'); })
          .catch(function () { download(name + '.csv', 'text/csv;charset=utf-8', MS.Sched.toCSV(rows)); });
      } else {
        download(name + '.csv', 'text/csv;charset=utf-8', MS.Sched.toCSV(rows));
      }
      return;
    }
    if (kind === 'csv') {
      download(name + '.csv', 'text/csv;charset=utf-8', MS.Sched.toCSV(rows));
      MS.toast('CSV를 내려받았습니다.');
      return;
    }
    if (kind === 'xlsx') {
      if (!global.XLSX) { MS.toast('XLSX 라이브러리가 없습니다.', 'bad'); return; }
      var wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), '레이아웃계획');
      var zm = zoneMap(), sum = [['존', '성별', '용량', 'HERO', 'HERO SUB', '핵심', 'RANK', 'ORDER', '합계']];
      state.zones.forEach(function (z) {
        var c = { 'HERO': 0, 'HERO SUB': 0, '핵심': 0, 'RANK': 0, 'ORDER': 0 }, tot = 0;
        Object.keys(state.plan).forEach(function (code) {
          if (state.plan[code].zone !== z.id) return;
          c[state.plan[code].tier] = (c[state.plan[code].tier] || 0) + 1; tot++;
        });
        sum.push([z.name, z.gender, z.cap, c['HERO'], c['HERO SUB'], c['핵심'], c['RANK'], c['ORDER'], tot]);
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), '존 요약');
      XLSX.writeFile(wb, name + '.xlsx');
      MS.toast('XLSX를 내려받았습니다.');
    }
  };

  /* ---------------- 초기화 ---------------- */
  U.init = function () {
    data = resolveData(global.SEONGSUIRO_VM);
    state = load();

    $('vmGenerate').addEventListener('click', function () { regenerate(false); U.render(); });
    $('vmWeekPrev').addEventListener('click', function () {
      state.weekStart = MS.Sched.addDays(state.weekStart, -7); save(); regenerate(true); U.render();
    });
    $('vmWeekNext').addEventListener('click', function () {
      state.weekStart = MS.Sched.addDays(state.weekStart, 7); save(); regenerate(true); U.render();
    });
    $('vmReset').addEventListener('click', function () {
      if (!confirm('배치를 모두 지우고 다시 생성할까요?')) return;
      state.plan = {};
      regenerate(false); U.render();
    });
    $('vmSearch').addEventListener('input', function (e) {
      filter = e.target.value.trim().toLowerCase();
      renderPlanTable();
    });
    var sseg = $('stockSeg');
    if (sseg) sseg.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      [].forEach.call(sseg.children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      U.setStockMode(b.dataset.s);
    });
    $('vmExport').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      [].forEach.call($('vmExport').children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      U.exportAs(b.dataset.export);
    });

    ['b200', 'stock', 'inbound'].forEach(function (kind) {
      var drop = $('vmDrop-' + kind);
      var input = $('vmFile-' + kind);
      if (!drop || !input) return;
      drop.addEventListener('click', function () { input.click(); });
      input.addEventListener('change', function () {
        if (input.files && input.files.length) handleFiles(input.files, kind);
        input.value = '';
      });
      ['dragover', 'dragenter'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
      });
      drop.addEventListener('drop', function (e) {
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files, kind);
      });
    });

    regenerate(true);
    U.render();
    $('btnCopyReport').addEventListener('click', copyReport);
  };

  U.state = function () { return state; };
  /* 테스트용 — 입고/재고 행렬 파서와 파일명 날짜 */
  U.parseInbound = function (matrix, date) { return parseGeneric(matrix, 'inbound', date); };
  U.parseStock = function (matrix, date) { return parseGeneric(matrix, 'stock', date); };
  U.dateFromName = dateFromName;
})(window);
