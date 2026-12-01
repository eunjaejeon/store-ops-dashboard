/* =====================================================================
   VM 에이전트 — 차주 레이아웃 계획 UI
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var V = MS.VM;
  var U = MS.VMUI = {};
  var KEY = 'seongsuiro.vm.v1';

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
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.zones && s.zones.length) {
          // 새 존이 추가되면 보강
          base.zones.forEach(function (z) {
            if (!s.zones.some(function (x) { return x.id === z.id; })) s.zones.push(z);
          });
          s.rules = s.rules && s.rules.length ? s.rules : V.defaultRules();
          s.plan = s.plan || {};
          if (!s.weekStart) s.weekStart = V.nextWeekStart();
          return s;
        }
      }
    } catch (e) { /* ignore */ }
    base.weekStart = V.nextWeekStart();
    return base;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---------------- 렌더 ---------------- */
  function analysis() {
    return MS.Dashboard && MS.Dashboard.state && MS.Dashboard.state.a;
  }

  function regenerate(silent) {
    var a = analysis();
    if (!a) return;
    last = V.generate(state, a, data.items.concat(uploadedItems()));
    state.plan = {};
    Object.keys(last.plan).forEach(function (k) { state.plan[k] = last.plan[k]; });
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

  function tierChip(t) {
    var cls = t === 'HERO' ? 'red' : t === 'HERO SUB' ? 'amber' : t === '핵심' ? 'green' : t === 'RANK' ? 'blue' : '';
    return '<span class="tag ' + cls + '">' + esc(t) + '</span>';
  }

  U.render = function () {
    if (!data) data = global.SEONGSUIRO_VM || { zones: [], items: [], heroHub: [] };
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
    U.renderInsights(weekly);
  };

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
    var newIn = 0, risk = 0;
    Object.keys(state.plan).forEach(function (c) {
      var m = last.metrics[c];
      if (!m) return;
      if (m.inQty) newIn++;
      if (m.cover != null && m.cover < 2) risk++;
    });
    var cards = [
      { label: '배치 상품', value: count + '<small>개</small>', foot: '존 용량 ' + filled + '/' + cap, dark: true },
      { label: 'HERO / SUB', value: tiers['HERO'] + ' / ' + tiers['HERO SUB'], foot: 'B200 등급 기준' },
      { label: '핵심 / RANK', value: tiers['핵심'] + ' / ' + tiers['RANK'], foot: 'ORDER ' + tiers['ORDER'] + '개' },
      { label: '신상·입고 배치', value: newIn + '<small>개</small>', foot: '당주 입고분' },
      { label: '재고 리스크', value: risk + '<small>개</small>', foot: '2주 미만 · 전면 유지' },
      { label: '존', value: state.zones.filter(function (z) { return z.on !== false; }).length + '<small>개</small>', foot: 'VP · M · W · F · 잡화' }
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
      var card = el('div', 'zone-card');
      var head = '<div class="zone-head"><div><span class="zone-code">' + esc(z.id.split('-')[0].toUpperCase()) + '</span> ' +
        '<b>' + esc(z.name) + '</b></div><span class="zone-meta">' + esc(z.gender) + ' · ' + codes.length + '/' + z.cap + '</span></div>';
      var list = '<div class="zone-list">';
      if (!codes.length) list += '<div class="zone-empty">배치 없음</div>';
      codes.forEach(function (code) {
        var p = state.plan[code], m = last.metrics[code];
        if (!m) return;
        var reason = V.reasons(m, z, state).slice(0, 3).join(' · ');
        list += '<div class="zone-item" data-code="' + esc(code) + '">' +
          '<span class="zi-rank">' + (p.rank || '') + '</span>' +
          tierChip(p.tier) +
          '<span class="zi-name" title="' + esc(m.name) + '">' + esc(m.name) + '</span>' +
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
    var rows = [
      ['조닝맵', m.zoningSource || '기본값'],
      ['등급', m.tierSource || 'B200'],
      ['재고', m.stockSource || '-'],
      ['입고', m.inboundSource || '-'],
      ['히어로', m.heroSource || '-'],
      ['B200 스타일', MS.num((data.items || []).length) + '종'],
      ['재고 보유', MS.num((data.items || []).filter(function (x) { return x.stock; }).length) + '종'],
      ['입고 예정', MS.num((data.items || []).filter(function (x) { return x.inQty; }).length) + '종']
    ];
    if (state._items && state._items.length) rows.push(['업로드 반영', MS.num(state._items.length) + '종']);
    box.innerHTML = rows.map(function (r) {
      return '<div class="row"><span>' + r[0] + '</span><span>' + esc(r[1]) + '</span></div>';
    }).join('');
    $('vmUpdated').textContent = state.updatedAt || '-';
  }

  function renderPlanTable() {
    var t = $('vmPlanTable');
    var rows = planRows();
    var head = '<thead><tr><th style="width:34px">#</th><th>존</th><th>등급</th><th>품번</th><th>품명</th>' +
      '<th>성별</th><th class="num">4주</th><th class="num">재고</th><th class="num">입고</th><th>근거</th><th></th></tr></thead>';
    var body = '<tbody>';
    rows.forEach(function (r, i) {
      var m = r.m;
      var zoneOpts = state.zones.map(function (z) {
        return '<option value="' + esc(z.id) + '"' + (z.id === r.p.zone ? ' selected' : '') + '>' + esc(z.name) + '</option>';
      }).join('');
      var tierOpts = V.TIERS.map(function (x) {
        return '<option' + (x === r.p.tier ? ' selected' : '') + '>' + x + '</option>';
      }).join('');
      body += '<tr data-code="' + esc(r.code) + '">' +
        '<td class="sub">' + (i + 1) + '</td>' +
        '<td><select data-f="zone" class="mini-select">' + zoneOpts + '</select></td>' +
        '<td><select data-f="tier" class="mini-select">' + tierOpts + '</select></td>' +
        '<td class="sub">' + esc(r.code) + '</td>' +
        '<td><div class="nm">' + esc(m.name) + '</div><div class="sub">' + esc(m.item || '') + ' · ' + esc(m.season || '') + '</div></td>' +
        '<td class="sub">' + esc(m.gender) + '</td>' +
        '<td class="num">' + MS.num(m.qty) + '</td>' +
        '<td class="num">' + (m.stock ? MS.num(m.stock) : '-') + '</td>' +
        '<td class="num">' + (m.inQty ? MS.num(m.inQty) : '-') + '</td>' +
        '<td class="sub" style="max-width:280px">' + esc(V.reasons(m, r.z, state).join(' · ')) + '</td>' +
        '<td><button class="btn ghost small" data-f="del" title="계획에서 빼기">×</button></td></tr>';
    });
    body += '</tbody>';
    t.innerHTML = head + body;
    if (!rows.length) t.innerHTML = head + '<tbody><tr><td colspan="11" class="empty">계획이 비어 있습니다. 상단의 ‘계획 생성’을 눌러 주세요.</td></tr></tbody>';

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
        '<td><div class="nm" style="font-size:12px">' + esc(z.name) + '</div><div class="sub">' + esc(z.kind) + '</div></td>' +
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
              '<span class="pi-form">' + esc(x.form) + ' · ' + esc(x.method) + '</span></div>';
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
      '<b style="color:var(--ink)">점두 노출</b> = 입구·동선 전면 · <b style="color:var(--ink)">행잉</b> = 벽장 행거 · ' +
      '<b style="color:var(--ink)">폴딩</b> = 벽장 집기 · 판매 증가·재고 2주 미만 상품을 앞으로 올립니다.</p>';
    html += '<div class="tbl-wrap" style="max-height:420px"><table class="data"><thead><tr>' +
      '<th>조닝</th><th>상품</th><th class="num">판매(전주→금주)</th><th>추천 진열</th><th>근거</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      var x = r.item;
      var formCls = x.form === '점두 노출' ? 'green' : x.form === '점두 집기' ? 'amber' : '';
      html += '<tr><td class="sub">' + esc(r.zone) + '</td>' +
        '<td><div class="nm">' + esc(x.name) + '</div><div class="sub">' + esc(x.code) + (x.tier ? ' · ' + esc(x.tier) : '') + '</div></td>' +
        '<td class="num">' + MS.num(x.qtyPrev) + '→' + MS.num(x.qtyNow) + '</td>' +
        '<td><span class="tag ' + formCls + '">' + esc(x.form) + '</span> <span class="sub">' + esc(x.method) + '</span></td>' +
        '<td class="sub" style="max-width:240px">' + esc(x.why) + '</td></tr>';
    });
    html += '</tbody></table></div>';
    box.innerHTML = html;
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

  function parseGeneric(matrix, kind) {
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
    if (cCode < 0 || cQty < 0) throw new Error('품번/수량 열을 찾지 못했습니다.');
    var out = {};
    for (var r = hr + 1; r < matrix.length; r++) {
      var row = matrix[r] || [];
      var code = String(row[cCode] == null ? '' : row[cCode]).trim();
      if (!code) continue;
      if (kind === 'inbound') code = code.replace(/-[^-]*$/, '');
      var qty = +String(row[cQty] == null ? 0 : row[cQty]).replace(/[^\d.-]/g, '');
      if (!isFinite(qty)) continue;
      out[code] = out[code] || { code: code, name: cName >= 0 ? String(row[cName] || '').trim() : '' };
      if (kind === 'inbound') out[code].inQty = (out[code].inQty || 0) + qty;
      else out[code].stock = (out[code].stock || 0) + qty;
    }
    return Object.keys(out).map(function (k) { return out[k]; });
  }

  function handleFile(file, kind) {
    var lower = String(file.name || '').toLowerCase();
    var read;
    if (/\.(xlsx|xls)$/.test(lower)) {
      if (!global.XLSX) { MS.toast('엑셀 라이브러리가 없습니다.', 'bad'); return; }
      read = file.arrayBuffer().then(function (buf) {
        var wb = XLSX.read(new Uint8Array(buf), { cellDates: false });
        var best = null;
        for (var i = 0; i < wb.SheetNames.length; i++) {
          var m = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[i]], { header: 1, raw: true, defval: '', blankrows: false });
          try {
            var parsed = kind === 'b200' ? parseB200(m) : parseGeneric(m, kind);
            if (parsed.length && (!best || parsed.length > best.length)) best = parsed;
          } catch (e) { /* 다음 시트 */ }
        }
        if (!best) throw new Error('시트에서 해당 데이터를 찾지 못했습니다.');
        return best;
      });
    } else {
      read = file.text().then(function (text) {
        var m = MS.parseDelimited(text);
        return kind === 'b200' ? parseB200(m) : parseGeneric(m, kind);
      });
    }
    read.then(function (list) {
      mergeItems(list);
      MS.toast(file.name + ' 반영 · ' + list.length + '건', 'good');
    }).catch(function (e) {
      MS.toast('읽지 못했습니다: ' + e.message, 'bad');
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
    data = global.SEONGSUIRO_VM || { zones: [], items: [], heroHub: [] };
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
        if (input.files && input.files[0]) handleFile(input.files[0], kind);
        input.value = '';
      });
      ['dragover', 'dragenter'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
      });
      drop.addEventListener('drop', function (e) {
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0], kind);
      });
    });

    regenerate(true);
    U.render();
    $('btnCopyReport').addEventListener('click', copyReport);
  };

  U.state = function () { return state; };
})(window);
