/* =====================================================================
   주간 조닝 추이 분석 — MS.Weekly
   판매 RAW 를 완전한 7일 주차(월–일)로 묶어
   · 전체/맨즈/우먼즈/기타 주간 매출·구성비·전주비
   · 상품군별(아우터/상의/하의/잡화·이너) 추이
   · 조닝맵 상품명 매칭 조닝별 추이
   · 전주 대비 급증·급락(WoW Movers)
   를 계산한다. DOM 을 쓰지 않아 Node 테스트에서 그대로 돌릴 수 있다.
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var W = MS.Weekly = {};

  W.GROUPS = ['맨즈', '우먼즈', '기타'];
  W.CAT_GROUPS = ['아우터', '상의', '하의', '잡화·이너'];

  var CAT_TO_GROUP = {
    '아우터': '아우터',
    '니트·가디건': '상의',
    '스웻·후드': '상의',
    '티셔츠': '상의',
    '셔츠·블라우스': '상의',
    '이너웨어': '상의',
    '팬츠': '하의',
    '데님': '하의',
    '원피스·스커트': '하의',
    '액세서리': '잡화·이너',
    '양말·삭스': '잡화·이너',
    '슈즈': '잡화·이너',
    '홈': '잡화·이너',
    '뷰티': '잡화·이너',
    '기타': '잡화·이너'
  };
  W.catGroupOf = function (cat) { return CAT_TO_GROUP[cat] || '잡화·이너'; };

  /* ---------------- 날짜 유틸 ---------------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dparts(key) {
    var p = String(key).split('-');
    return { y: +p[0], m: +p[1], d: +p[2] };
  }
  W.addDays = function (key, n) {
    var p = dparts(key);
    var t = new Date(p.y, p.m - 1, p.d);
    t.setDate(t.getDate() + n);
    return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  };
  W.weekStartOf = function (key) {
    var p = dparts(key);
    var t = new Date(p.y, p.m - 1, p.d);
    var dow = (t.getDay() + 6) % 7; // 월=0
    t.setDate(t.getDate() - dow);
    return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
  };
  W.labelOf = function (start) {
    var p = dparts(start);
    return p.m + '/' + p.d + '주';
  };
  W.dateLabel = function (key) {
    var p = dparts(key);
    return p.m + '/' + p.d;
  };

  /* ---------------- 조닝맵 매칭 ---------------- */
  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }

  /* ---------------- 상품명 정리 — 색상 제거 ----------------
     판매 RAW 상품명은 '상품명 [색상]' 형태다. 화면에는 색상을 뺀 기본 상품명만 쓰고,
     같은 기본 상품명의 여러 색상은 한 상품 행으로 묶는다. (매칭·집계는 스타일 단위 그대로) */
  var COLOR_SUFFIX = /\s*\[([^\[\]]{1,24})\]\s*$/;
  var COLOR_COUNT = /\s*\(\s*\d+\s*(?:colors?|컬러)\s*\)\s*$/i;
  W.splitName = function (raw) {
    var t = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    var color = '';
    var m = COLOR_SUFFIX.exec(t);
    if (m && m.index >= 2) {
      color = m[1].trim();
      t = t.slice(0, m.index).trim();
    }
    t = t.replace(COLOR_COUNT, '').trim();
    return { name: t || String(raw == null ? '' : raw).trim(), color: color };
  };
  W.baseName = function (raw) { return W.splitName(raw).name; };

  /* 옵션명 — 색상이 옵션에 들어간 경우(예: '01.블랙/실버^32')를 색상·사이즈로 나눈다 */
  W.splitOption = function (opt) {
    var o = String(opt == null ? '' : opt).replace(/\s+/g, ' ').trim();
    var color = '';
    var m = /^(.+?)\s*\^\s*(.*)$/.exec(o);
    if (m) { color = m[1].trim(); o = m[2].trim(); }
    color = color.replace(/^\d{1,2}\s*[.)]\s*/, '').trim();
    var size = /^(F|OS)$/i.test(o) ? 'FREE' : o;
    return { color: color, size: size || '단일' };
  };

  /* 판매 상품명 → 조닝맵 존 (MS.Zoning 매처 위임)
     match(name, gender) → zoneId | null, matchDetail → {zone, quality, score} */
  W.buildZoneMatcher = function (zoning) {
    var Z = MS.Zoning;
    if (!Z) {   // zoning.js 가 없을 때의 최소 동작
      var zones = (zoning && zoning.zones) || [];
      return { zones: zones, match: function () { return null; }, count: zones.length };
    }
    var m = Z.buildMatcher(zoning);
    var list = m.zones;
    var wrapped = {
      zones: list,
      count: list.length,
      byId: m.byId,
      match: function (name, gender) {
        var r = m.match(name, gender);
        return r ? r.zone : null;
      },
      matchDetail: m.match,
      label: function (id) {
        var z = m.byId[id];
        return z ? Z.label(z) : '';
      },
      explain: m.explain
    };
    return wrapped;
  };

  /* ---------------- 주차 집계 ---------------- */
  W.build = function (ds, a, opts) {
    opts = opts || {};
    var days = ds.days || [];
    var styles = ds.styles || [];
    var rows = ds.rows || [];
    var zoning = opts.zoning || (global.SEONGSUIRO_ZONING || null);
    var matcher = W.buildZoneMatcher(zoning);
    var vmItems = (opts.vm && opts.vm.items) || [];
    var vmByCode = {};
    vmItems.forEach(function (it) { vmByCode[it.code] = it; });

    /* 주차 묶음 */
    var weekOfDay = {};
    var weekMap = {};
    days.forEach(function (d, i) {
      var ws = W.weekStartOf(d);
      weekOfDay[i] = ws;
      if (!weekMap[ws]) weekMap[ws] = { key: ws, days: [], indexes: [] };
      weekMap[ws].days.push(d);
      weekMap[ws].indexes.push(i);
    });
    var weekKeys = Object.keys(weekMap).sort();
    var weeks = weekKeys.map(function (k) {
      var w = weekMap[k];
      return {
        key: k, start: k, end: W.addDays(k, 6), label: W.labelOf(k),
        days: w.days.length, complete: w.days.length === 7,
        total: 0, qty: 0, matchedRev: 0,
        groups: { '맨즈': { rev: 0, qty: 0 }, '우먼즈': { rev: 0, qty: 0 }, '기타': { rev: 0, qty: 0 } },
        cats: { '맨즈': {}, '우먼즈': {} },
        zoneRev: {}, zoneQty: {}
      };
    });
    var weekIdx = {};
    weeks.forEach(function (w, i) { weekIdx[w.key] = i; });

    /* 스타일 메타 */
    var styleMeta = styles.map(function (s) {
      var cat = MS.categoryOf(s[1], s[2]);
      var g = MS.genderOf(s[2], s[1]);
      var group = g.indexOf('우먼') === 0 ? '우먼즈' : (g === '맨·공용' ? '맨즈' : '기타');
      /* 공용 잡화(가방·모자·양말·슈즈)는 맨즈가 아니라 기타로 묶는다 — 기존 주간 보고와 같은 기준 */
      if (group === '맨즈' && /^(액세서리|양말·삭스|슈즈)$/.test(cat)) group = '기타';
      var md = matcher.matchDetail ? matcher.matchDetail(s[1], g) : null;
      return {
        code: String(s[0] || '').trim(), name: s[1], brand: s[2], gender: g,
        category: cat, catGroup: W.catGroupOf(cat), group: group,
        zone: md ? md.zone : null,
        zoneQuality: md ? md.quality : null,
        zoneScore: md ? md.score : 0
      };
    });

    /* 색상 제거 상품 묶음 — 같은 기본 상품명(색상만 다른 것)은 한 상품으로 본다 */
    var products = [], prodByKey = {}, styleProduct = [], styleColor = [];
    for (var pmi = 0; pmi < styleMeta.length; pmi++) {
      var cnm = W.splitName(styleMeta[pmi].name);
      var pkey = norm(cnm.name) + '|' + styleMeta[pmi].group;
      var pIdx = prodByKey[pkey];
      if (pIdx == null) {
        pIdx = prodByKey[pkey] = products.length;
        products.push({
          pi: pIdx, key: pkey, name: cnm.name || styleMeta[pmi].name,
          styles: [], labels: [], codes: [], colorCount: 0,
          group: styleMeta[pmi].group, category: styleMeta[pmi].category, catGroup: styleMeta[pmi].catGroup,
          code: styleMeta[pmi].code, zone: null, zoneName: '', zoneCode: '',
          stock: null, inQty: 0, inDate: '', tier: '', sellThrough: null
        });
      }
      products[pIdx].styles.push(pmi);
      if (cnm.color && products[pIdx].labels.indexOf(cnm.color) < 0) products[pIdx].labels.push(cnm.color);
      styleColor[pmi] = cnm.color;
      styleProduct[pmi] = pIdx;
    }
    var prodWeeks = products.map(function () { return []; });
    var prodBars = products.map(function () { return {}; });

    /* 스타일 × 주차 매출/수량 */
    var styleWeeks = styles.map(function () { return []; });
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var wi = weekIdx[weekOfDay[row[0]]];
      if (wi == null) continue;
      var m = styleMeta[row[3]];
      if (!m) continue;
      var rev = row[7] || 0, qty = row[5] || 0;
      var w = weeks[wi];
      w.total += rev; w.qty += qty;
      var g = w.groups[m.group];
      g.rev += rev; g.qty += qty;
      if (m.group !== '기타') {
        var cg = w.cats[m.group];
        if (!cg[m.catGroup]) cg[m.catGroup] = { rev: 0, qty: 0 };
        cg[m.catGroup].rev += rev;
        cg[m.catGroup].qty += qty;
      }
      if (m.zone) {
        w.matchedRev += rev;
        w.zoneRev[m.zone] = (w.zoneRev[m.zone] || 0) + rev;
        w.zoneQty[m.zone] = (w.zoneQty[m.zone] || 0) + qty;
      }
      if (!styleWeeks[row[3]][wi]) styleWeeks[row[3]][wi] = { rev: 0, qty: 0 };
      styleWeeks[row[3]][wi].rev += rev;
      styleWeeks[row[3]][wi].qty += qty;

      /* 상품(색상 묶음) · 바코드(색상·사이즈) 단위 누적 */
      var pRow = styleProduct[row[3]];
      if (!prodWeeks[pRow][wi]) prodWeeks[pRow][wi] = { rev: 0, qty: 0 };
      prodWeeks[pRow][wi].rev += rev;
      prodWeeks[pRow][wi].qty += qty;
      var op = W.splitOption(row[4]);
      var bColor = op.color || styleColor[row[3]] || '색상 미기재';
      var bKey = m.code + '|' + bColor + '|' + op.size;
      var bStore = prodBars[pRow];
      var bc = bStore[bKey];
      if (!bc) bc = bStore[bKey] = { code: m.code, color: bColor, size: op.size, weeks: {} };
      if (!bc.weeks[wi]) bc.weeks[wi] = { rev: 0, qty: 0 };
      bc.weeks[wi].rev += rev;
      bc.weeks[wi].qty += qty;
    }

    /* 상품 메타 마무리 — 대표 스타일(매출 최대)로 이름·조닝·분류를 정하고 재고는 합산 */
    products.forEach(function (p) {
      var bestSi = p.styles[0], bestRev = -1, firstZone = null;
      var stock = null, inQty = 0, inDate = '', tier = '', sell = null;
      p.styles.forEach(function (si) {
        var sw = styleWeeks[si] || [];
        var v = 0;
        for (var k = 0; k < sw.length; k++) if (sw[k]) v += (sw[k].rev || 0);
        if (v > bestRev) { bestRev = v; bestSi = si; }
        var sm = styleMeta[si];
        if (p.codes.indexOf(sm.code) < 0) p.codes.push(sm.code);
        if (sm.zone && !firstZone) firstZone = sm;
        var vmIt = vmByCode[sm.code];
        if (!vmIt) return;
        if (vmIt.stock != null && vmIt.stock !== '') stock = (stock == null ? 0 : stock) + (+vmIt.stock || 0);
        if (vmIt.inQty) inQty += (+vmIt.inQty || 0);
        if (vmIt.inDate && vmIt.inDate > inDate) inDate = vmIt.inDate;
        if (vmIt.tier === 'HERO' || (!tier && vmIt.tier)) tier = vmIt.tier;
        if (vmIt.sellThrough != null) sell = sell == null ? +vmIt.sellThrough : Math.max(sell, +vmIt.sellThrough);
      });
      var rep = styleMeta[bestSi];
      var zsm = rep.zone ? rep : (firstZone || rep);
      p.code = rep.code;
      p.category = rep.category; p.catGroup = rep.catGroup; p.group = rep.group;
      p.zone = zsm.zone || null;
      if (p.zone && matcher.byId[p.zone]) {
        p.zoneName = MS.Zoning ? MS.Zoning.label(matcher.byId[p.zone]) : (matcher.byId[p.zone].name || '');
        p.zoneCode = MS.Zoning ? MS.Zoning.code(matcher.byId[p.zone]) : '';
      }
      p.stock = stock; p.inQty = inQty; p.inDate = inDate; p.tier = tier; p.sellThrough = sell;
      var cset = {};
      Object.keys(prodBars[p.pi]).forEach(function (k) { cset[prodBars[p.pi][k].color] = 1; });
      p.colorCount = Object.keys(cset).length || p.labels.length;
    });

    /* 바코드(색상·사이즈·스타일코드) 단위 상세 — 해당 주 vs 직전 주.
       하락은 수량이 가장 크게 줄어든 바코드부터, 상승은 가장 크게 늘어난 것부터. */
    function barcodeRowsOf(pi, wi, prevWi, dir) {
      var store = prodBars[pi] || {};
      var list = [];
      Object.keys(store).forEach(function (k) {
        var b = store[k];
        var now = (wi != null && b.weeks[wi]) || { rev: 0, qty: 0 };
        var pv = (prevWi != null && b.weeks[prevWi]) || { rev: 0, qty: 0 };
        if (!now.rev && !now.qty && !pv.rev && !pv.qty) return;
        var row = {
          code: b.code, color: b.color || '색상 미기재', size: b.size || '단일',
          revPrev: pv.rev || 0, revNow: now.rev || 0, deltaRev: (now.rev || 0) - (pv.rev || 0),
          qtyPrev: pv.qty || 0, qtyNow: now.qty || 0, deltaQty: (now.qty || 0) - (pv.qty || 0)
        };
        row.rate = row.revPrev ? row.deltaRev / Math.abs(row.revPrev) : null;
        row.qtyRate = row.qtyPrev ? row.deltaQty / Math.abs(row.qtyPrev) : null;
        list.push(row);
      });
      list.sort(function (a, b) {
        if (dir === 'up') {
          if (b.deltaQty !== a.deltaQty) return b.deltaQty - a.deltaQty;
          return b.deltaRev - a.deltaRev;
        }
        if (dir === 'down') {
          if (a.deltaQty !== b.deltaQty) return a.deltaQty - b.deltaQty;
          return a.deltaRev - b.deltaRev;
        }
        return b.qtyNow - a.qtyNow;
      });
      var csum = {};
      list.forEach(function (x) {
        var c = csum[x.color];
        if (!c) c = csum[x.color] = { color: x.color, qtyPrev: 0, qtyNow: 0, deltaQty: 0, revPrev: 0, revNow: 0, deltaRev: 0, barcodes: 0 };
        c.qtyPrev += x.qtyPrev; c.qtyNow += x.qtyNow; c.deltaQty += x.deltaQty;
        c.revPrev += x.revPrev; c.revNow += x.revNow; c.deltaRev += x.deltaRev;
        c.barcodes++;
      });
      var colors = Object.keys(csum).map(function (k) { return csum[k]; });
      colors.sort(function (a, b) {
        if (dir === 'up') { if (b.deltaQty !== a.deltaQty) return b.deltaQty - a.deltaQty; return b.qtyNow - a.qtyNow; }
        if (dir === 'down') { if (a.deltaQty !== b.deltaQty) return a.deltaQty - b.deltaQty; return a.qtyNow - b.qtyNow; }
        return b.qtyNow - a.qtyNow;
      });
      var total = { qtyPrev: 0, qtyNow: 0, deltaQty: 0, revPrev: 0, revNow: 0, deltaRev: 0, barcodes: list.length, colors: colors.length };
      list.forEach(function (x) {
        total.qtyPrev += x.qtyPrev; total.qtyNow += x.qtyNow; total.deltaQty += x.deltaQty;
        total.revPrev += x.revPrev; total.revNow += x.revNow; total.deltaRev += x.deltaRev;
      });
      return { rows: list, colors: colors, total: total };
    }

    /* 상품 1개 → 목록 항목. mode='drill' 이면 부분 주차 수량을 주간 환산해 재고 주수를 낸다 */
    function productItem(pi, wi, prevWi, mode) {
      var p = products[pi];
      var now = (wi != null && prodWeeks[pi][wi]) || { rev: 0, qty: 0 };
      var pv = (prevWi != null && prodWeeks[pi][prevWi]) || { rev: 0, qty: 0 };
      var wk = wi != null ? weeks[wi] : null;
      var qtyNow = now.qty || 0, qtyPrev = pv.qty || 0;
      var stock = p.stock;
      var weeklyQty = (mode === 'drill' && wk && wk.days) ? qtyNow * 7 / wk.days : qtyNow;
      var cover;
      if (mode === 'drill') cover = stock == null ? null : (stock <= 0 ? 0 : stock / Math.max(0.5, weeklyQty));
      else cover = (stock != null && stock > 0) ? stock / Math.max(0.5, qtyNow) : null;
      var st = W.stockState({ stock: stock, cover: cover });
      var dRev = (now.rev || 0) - (pv.rev || 0), dQty = qtyNow - qtyPrev;
      var it = {
        pi: pi, si: p.styles[0], code: p.code, codes: p.codes.slice(),
        name: p.name, colors: p.labels.slice(), colorCount: p.colorCount,
        zone: p.zone, zoneName: p.zoneName, zoneCode: p.zoneCode,
        group: p.group, category: p.category, catGroup: p.catGroup,
        revPrev: pv.rev || 0, revNow: now.rev || 0, deltaRev: dRev,
        rate: (pv.rev || 0) ? dRev / Math.abs(pv.rev) : null,
        isNew: !(pv.rev || 0) && (now.rev || 0) > 0,
        qtyPrev: qtyPrev, qtyNow: qtyNow, deltaQty: dQty,
        qtyRate: qtyPrev ? dQty / Math.abs(qtyPrev) : null,
        stock: stock, cover: cover, inQty: p.inQty || 0, inDate: p.inDate || '',
        tier: p.tier || '', sellThrough: p.sellThrough,
        stockState: st.key, stockLabel: st.label, stockText: st.text
      };
      it.cause = it.cover == null ? '재고 데이터 없음 — 실사 확인'
        : it.cover < 2 ? '결품 위험 — 리필·사이즈 확인 우선'
          : it.cover >= 8 ? '재고 충분 — 수요·전개 위치·행사 효과 확인'
            : '재고 보통 — 사이즈 결품·전개 위치 확인';
      return it;
    }

    /* 파생 지표 — 전주 비교는 ‘완전한 주차’끼리만 한다 (월초·월말 부분 주차 제외) */
    function prevCompleteOf(i) {
      for (var k = i - 1; k >= 0; k--) if (weeks[k].complete) return weeks[k];
      return null;
    }
    weeks.forEach(function (w, i) {
      var prev = w.complete ? prevCompleteOf(i) : (i > 0 ? weeks[i - 1] : null);
      W.GROUPS.forEach(function (g) {
        w.groups[g].share = w.total ? w.groups[g].rev / w.total : 0;
      });
      W.GROUPS.forEach(function (g) {
        var pv = prev ? prev.groups[g].rev : null;
        w.groups[g].wow = (prev && pv) ? (w.groups[g].rev - pv) / Math.abs(pv) : null;
        w.groups[g].deltaPp = prev ? (w.groups[g].share - prev.groups[g].share) * 100 : null;
      });
      w.wow = (prev && prev.total) ? (w.total - prev.total) / Math.abs(prev.total) : null;
      w.wowQty = (prev && prev.qty) ? (w.qty - prev.qty) / Math.abs(prev.qty) : null;
      w.coverage = w.total ? w.matchedRev / w.total : 0;
      if (w.cats['맨즈'] || w.cats['우먼즈']) {
        ['맨즈', '우먼즈'].forEach(function (g) {
          W.CAT_GROUPS.forEach(function (cg) {
            if (!w.cats[g][cg]) w.cats[g][cg] = { rev: 0, qty: 0 };
            var c = w.cats[g][cg];
            c.share = w.groups[g].rev ? c.rev / w.groups[g].rev : 0;
            var pv = prev && prev.cats[g][cg] ? prev.cats[g][cg].rev : 0;
            c.wow = prev && pv ? (c.rev - pv) / Math.abs(pv) : null;
            c.deltaPp = prev && prev.cats[g][cg]
              ? (c.share - (prev.groups[g].rev ? prev.cats[g][cg].rev / prev.groups[g].rev : 0)) * 100 : null;
          });
        });
      }
    });

    var complete = weeks.filter(function (w) { return w.complete; });
    var latestIdx = weeks.indexOf(complete[complete.length - 1] || weeks[weeks.length - 1]);
    var prevIdx = complete.length >= 2 ? weeks.indexOf(complete[complete.length - 2]) : (latestIdx > 0 ? latestIdx - 1 : null);
    var latest = weeks[latestIdx];
    var prev = prevIdx != null ? weeks[prevIdx] : null;

    /* 조닝 행 */
    var zoneStock = {}, zoneStockItems = {}, zoneInQty = {}, zoneInItems = {};
    for (var zsi = 0; zsi < styleMeta.length; zsi++) {
      var zsm = styleMeta[zsi];
      if (!zsm.zone) continue;
      var zvm = vmByCode[zsm.code] || {};
      if (zvm.stock != null && zvm.stock !== '') {
        zoneStock[zsm.zone] = (zoneStock[zsm.zone] || 0) + (+zvm.stock || 0);
        zoneStockItems[zsm.zone] = (zoneStockItems[zsm.zone] || 0) + 1;
      }
      if (zvm.inQty) {
        zoneInQty[zsm.zone] = (zoneInQty[zsm.zone] || 0) + (+zvm.inQty || 0);
        zoneInItems[zsm.zone] = (zoneInItems[zsm.zone] || 0) + 1;
      }
    }

    var zoneRows = matcher.zones.map(function (z) {
      var series = weeks.map(function (w) { return w.zoneRev[z.id] || 0; });
      var qtySeries = weeks.map(function (w) { return w.zoneQty[z.id] || 0; });
      var latestRev = latest ? (latest.zoneRev[z.id] || 0) : 0;
      var prevRev = prev ? (prev.zoneRev[z.id] || 0) : 0;
      var total = series.reduce(function (s, v) { return s + v; }, 0);
      var stock = zoneStock[z.id] || 0;
      return {
        id: z.id, name: MS.Zoning ? MS.Zoning.label(z) : z.name,
        rawName: z.name, code: MS.Zoning ? MS.Zoning.code(z) : '',
        gender: z.gender, kind: z.kind || 'base', fixed: !!z.fixed, note: z.note || '',
        products: (z.products || []).length,
        weeks: series, qtys: qtySeries, total: total,
        latest: latestRev, prev: prevRev,
        delta: latestRev - prevRev,
        wow: prevRev ? (latestRev - prevRev) / Math.abs(prevRev) : null,
        qtyNow: latest ? (latest.zoneQty[z.id] || 0) : 0,
        qtyLatest: latest ? (latest.zoneQty[z.id] || 0) : 0,
        qtyPrev: prev ? (prev.zoneQty[z.id] || 0) : 0,
        stock: stock, stockItems: zoneStockItems[z.id] || 0,
        inQty: zoneInQty[z.id] || 0, inItems: zoneInItems[z.id] || 0,
        share: latest && latest.matchedRev ? latestRev / latest.matchedRev : 0
      };
    }).filter(function (z) { return z.total !== 0; });
    zoneRows.sort(function (x, y) { return y.total - x.total; });

    /* 전주 대비 상품 이동 (WoW movers) — 색상은 빼고 상품 단위로 묶는다 */
    var up = [], down = [], fade = [];
    var completeIdx = complete.map(function (w) { return weeks.indexOf(w); });
    if (latest && prev) {
      products.forEach(function (p) {
        var base = productItem(p.pi, latestIdx, prevIdx, 'mover');
        if (!base.revNow && !base.qtyNow && !base.revPrev && !base.qtyPrev) return;
        if (base.deltaRev > 0) up.push(base);
        if (base.qtyPrev >= 8 && base.qtyNow <= base.qtyPrev * 0.5) {
          base.declinePct = (base.qtyNow - base.qtyPrev) / Math.abs(base.qtyPrev);
          down.push(base);
        }
        /* 3주 연속 감소 + 최근 수량이 초반의 60% 미만 */
        var seq = completeIdx.map(function (wi2) { return (prodWeeks[p.pi][wi2] || { qty: 0 }).qty; });
        if (seq.length >= 3) {
          var n = seq.length;
          var falling = seq[n - 1] < seq[n - 2] && seq[n - 2] < seq[n - 3];
          var totalQty = seq.reduce(function (s, v) { return s + v; }, 0);
          if (falling && totalQty >= 10 && seq[n - 1] < seq[0] * 0.6) {
            var fIt = productItem(p.pi, latestIdx, prevIdx, 'mover');
            fIt.seq = seq;
            fIt.declineTotal = seq[0] - seq[n - 1];
            fade.push(fIt);
          }
        }
      });
    }
    up.sort(function (x, y) { return y.deltaRev - x.deltaRev; });
    down.sort(function (x, y) { return (y.qtyPrev - y.qtyNow) - (x.qtyPrev - x.qtyNow); });
    fade.sort(function (x, y) { return y.declineTotal - x.declineTotal; });

    var zoneGrowth = zoneRows.slice().sort(function (x, y) { return y.delta - x.delta; });

    /* ---------------- 주차별 드릴다운 (해당 주 vs 직전 주) ----------------
       · up / down: 증감액 순 상품 목록 (등락률·수량 변화·재고 포함)
       · zones / cats: 조닝·상품군 기여도 (전체 증감 대비 비중)
       · summary: 원인 추정 문장 (자동 생성)
       첫 주차는 비교할 전주가 없어 tops(해당 주 매출 상위)만 제공한다. */
    var DRILL_MAX = 15;
    function zoneGenderOf(zid) {
      var z = matcher.byId[zid];
      if (!z) return '';
      return z.gender === '남성' ? '맨즈' : z.gender === '우먼' ? '우먼즈' : '공용';
    }
    function buildDrill(w, wi, pv) {
      /* 목록은 색상을 뺀 상품 단위 · 같은 상품의 여러 색상은 합산한다 */
      var items = [];
      products.forEach(function (p) {
        var it = productItem(p.pi, wi, pv ? wi - 1 : null, 'drill');
        if (!it.revNow && !it.qtyNow && !it.revPrev && !it.qtyPrev) return;
        items.push(it);
      });
      var upAll = items.filter(function (x) { return x.deltaRev > 0; }
      ).sort(function (a, b) { return b.deltaRev - a.deltaRev; });
      var downAll = items.filter(function (x) { return x.deltaRev < 0; }
      ).sort(function (a, b) { return a.deltaRev - b.deltaRev; });
      var posSum = upAll.reduce(function (s, x) { return s + x.deltaRev; }, 0);
      var negSum = downAll.reduce(function (s, x) { return s + x.deltaRev; }, 0);
      var tops = items.slice().sort(function (a, b) { return b.revNow - a.revNow; }).slice(0, 10);

      /* 조닝·상품군 합계는 스타일 단위로 계산한다 — 색상 묶음과 무관하게 기존 조닝 수치 유지 */
      var zmap = {}, cmap = {};
      for (var zi2 = 0; zi2 < styles.length; zi2++) {
        var smz = styleMeta[zi2];
        var swz = styleWeeks[zi2] || [];
        var nz = swz[wi] || { rev: 0, qty: 0 };
        var pzz = pv ? (swz[wi - 1] || { rev: 0, qty: 0 }) : { rev: 0, qty: 0 };
        if (!nz.rev && !nz.qty && !pzz.rev && !pzz.qty) continue;
        var key0 = smz.zone || '_none';
        var z = zmap[key0];
        if (!z) {
          z = zmap[key0] = {
            id: smz.zone, name: smz.zone && matcher.byId[smz.zone]
              ? (MS.Zoning ? MS.Zoning.label(matcher.byId[smz.zone]) : '') : '조닝 미매칭',
            code: smz.zone && matcher.byId[smz.zone] ? (MS.Zoning ? MS.Zoning.code(matcher.byId[smz.zone]) : '') : '',
            gender: zoneGenderOf(smz.zone), revPrev: 0, revNow: 0, delta: 0, items: 0
          };
        }
        z.revPrev += pzz.rev || 0; z.revNow += nz.rev || 0; z.delta += (nz.rev || 0) - (pzz.rev || 0);
        var c0 = cmap[smz.catGroup];
        if (!c0) c0 = cmap[smz.catGroup] = { name: smz.catGroup, revPrev: 0, revNow: 0, delta: 0 };
        c0.revPrev += pzz.rev || 0; c0.revNow += nz.rev || 0; c0.delta += (nz.rev || 0) - (pzz.rev || 0);
      }
      /* 조닝별 상품 종수는 화면 목록과 같은 상품(색상 묶음) 단위 */
      items.forEach(function (it) {
        var k1 = it.zone || '_none';
        if (zmap[k1]) zmap[k1].items++;
      });
      var zones = Object.keys(zmap).map(function (k) { return zmap[k]; }
      ).sort(function (a, b) { return b.delta - a.delta; });
      /* 조닝 기여 비중은 조닝 합계 기준 — 상품별 증감을 다 더한 gross 값(posSum)과 다르다 */
      var zonePos = zones.filter(function (z) { return z.delta > 0 && z.id; })
        .reduce(function (s, z) { return s + z.delta; }, 0);
      var zoneNeg = zones.filter(function (z) { return z.delta < 0 && z.id; })
        .reduce(function (s, z) { return s + z.delta; }, 0);
      var unmatched = zones.filter(function (z) { return !z.id; })[0] || null;
      /* 전체 변동(조닝 증감 절대값 합) 대비 기여도 — 상승·하락이 상쇄돼도
         각 조닝의 몫이 100%를 넘지 않게 한다. 같은 방향이면 양수, 반대면 음수. */
      var zoneGross = zones.reduce(function (sum, z) { return sum + Math.abs(z.delta); }, 0);
      zones.forEach(function (z) {
        z.rate = z.revPrev ? z.delta / z.revPrev : null;
        z.share = z.delta > 0 ? (zonePos ? z.delta / zonePos : 0) : (zoneNeg ? z.delta / zoneNeg : 0);
        z.contrib = zoneGross ? z.delta / zoneGross : 0;
      });

      /* 조닝별 급증·하락 상품 TOP 10 (조닝 클릭 드릴다운) */
      var zitems = {};
      items.forEach(function (it) {
        var k = it.zone || '_none';
        (zitems[k] = zitems[k] || []).push(it);
      });
      var zoneMovers = {};
      Object.keys(zitems).forEach(function (k) {
        var list = zitems[k];
        var zup = list.filter(function (x) { return x.deltaRev > 0; })
          .sort(function (a, b) { return b.deltaRev - a.deltaRev; });
        var zdn = list.filter(function (x) { return x.deltaRev < 0; })
          .sort(function (a, b) { return a.deltaRev - b.deltaRev; });
        var ztop = list.slice().sort(function (a, b) { return b.revNow - a.revNow; });
        var z = zmap[k] || {};
        zoneMovers[k] = {
          id: k === '_none' ? null : k,
          name: z.name || '조닝 미매칭', code: z.code || '', gender: z.gender || '',
          revNow: z.revNow || 0, revPrev: z.revPrev || 0, delta: z.delta || 0,
          contribution: z.contrib || 0,
          up: pv ? zup.slice(0, 10) : [], down: pv ? zdn.slice(0, 10) : [],
          tops: ztop.slice(0, 10),
          upCount: pv ? zup.length : 0, downCount: pv ? zdn.length : 0,
          items: list.length
        };
      });

      var cats = Object.keys(cmap).map(function (k) { return cmap[k]; }
      ).sort(function (a, b) { return Math.abs(b.delta) - Math.abs(a.delta); });
      cats.forEach(function (c) { c.rate = c.revPrev ? c.delta / c.revPrev : null; });

      var groups = W.GROUPS.map(function (g) {
        var nowRev = w.groups[g].rev, prevRev = pv ? pv.groups[g].rev : 0;
        return {
          name: g, revNow: nowRev, revPrev: prevRev, delta: nowRev - prevRev,
          rate: prevRev ? (nowRev - prevRev) / prevRev : null,
          shareNow: w.total ? nowRev / w.total : 0
        };
      });

      var d = {
        key: w.key, label: w.label, week: w, prev: pv, hasPrev: !!pv,
        total: {
          revNow: w.total, revPrev: pv ? pv.total : 0,
          delta: w.total - (pv ? pv.total : 0),
          qtyNow: w.qty, qtyPrev: pv ? pv.qty : 0,
          rate: pv && pv.total ? (w.total - pv.total) / pv.total : null,
          perDayNow: w.days ? w.total / w.days : 0,
          perDayPrev: pv && pv.days ? pv.total / pv.days : 0
        },
        groups: groups, zones: zones, cats: cats, zoneMovers: zoneMovers,
        up: pv ? upAll.slice(0, DRILL_MAX) : [], down: pv ? downAll.slice(0, DRILL_MAX) : [],
        upCount: pv ? upAll.length : 0, downCount: pv ? downAll.length : 0,
        posSum: posSum, negSum: negSum, zonePos: zonePos, zoneNeg: zoneNeg,
        unmatched: unmatched, tops: tops, maxItems: DRILL_MAX,
        /* 상품 클릭 → 바코드(색상·사이즈·스타일코드) 단위 상세 */
        barcodes: function (item, dir) {
          return barcodeRowsOf(item.pi, wi, pv ? wi - 1 : null, dir);
        }
      };
      d.summary = drillSummary(d);
      return d;
    }
    var drilldowns = {};
    weeks.forEach(function (w, wi) {
      drilldowns[w.key] = buildDrill(w, wi, wi > 0 ? weeks[wi - 1] : null);
    });

    /* 조닝별 상품 (우선순위·진열 추천용) */
    var zoneItems = {};
    up.concat(down, fade).forEach(function (it) {
      if (!it.zone) return;
      (zoneItems[it.zone] = zoneItems[it.zone] || []).push(it);
    });
    /* 판매량 기준 상위 상품도 조닝별로 모은다 */
    if (latest) {
      products.forEach(function (p) {
        if (!p.zone) return;
        var arr = zoneItems[p.zone] = zoneItems[p.zone] || [];
        if (arr.some(function (x) { return x.pi === p.pi; })) return;
        var it = productItem(p.pi, latestIdx, prevIdx, 'mover');
        if (!it.qtyNow) return;
        arr.push(it);
      });
    }
    Object.keys(zoneItems).forEach(function (z) {
      zoneItems[z].sort(function (x, y) { return y.revNow - x.revNow; });
    });

    /* 매칭 품질 — 보고용 */
    var quality = { exact: 0, name: 0, gender: 0, partial: 0, fuzzy: 0 };
    var ambiguous = 0, ambiguousRev = 0, notInMap = 0, notInMapRev = 0;
    for (var qi = 0; qi < styleMeta.length; qi++) {
      var qsm = styleMeta[qi];
      var qrev = latest ? (styleWeeks[qi][latestIdx] || { rev: 0 }).rev : 0;
      if (qsm.zone) { quality[qsm.zoneQuality] = (quality[qsm.zoneQuality] || 0) + 1; continue; }
      var ex = matcher.explain ? matcher.explain(qsm.name, qsm.gender) : { reason: 'none' };
      if (ex.reason === 'ambiguous') { ambiguous++; ambiguousRev += qrev; }
      else { notInMap++; notInMapRev += qrev; }
    }

    var byGroup = { '맨즈': [], '우먼즈': [], '공용': [] };
    zoneRows.forEach(function (z) {
      var g = z.gender === '남성' ? '맨즈' : z.gender === '우먼' ? '우먼즈' : '공용';
      byGroup[g].push(z);
    });

    return {
      meta: {
        source: ds.meta && ds.meta.source,
        zoningSource: zoning && zoning.meta ? zoning.meta.source : '',
        zoneCount: matcher.count,
        weeks: weeks.map(function (w) { return w.label; }),
        latest: latest ? latest.label : '',
        prev: prev ? prev.label : '',
        coverage: latest ? latest.coverage : 0,
        styleZoneMatched: styleMeta.filter(function (s) { return !!s.zone; }).length,
        styleCount: styleMeta.length,
        matchQuality: quality,
        ambiguous: ambiguous, ambiguousRev: ambiguousRev,
        notInMap: notInMap, notInMapRev: notInMapRev,
        fixedZones: matcher.zones.filter(function (z) { return z.fixed; })
          .map(function (z) { return MS.Zoning ? MS.Zoning.label(z) : z.name; })
      },
      weeks: weeks,
      latestIdx: latestIdx,
      prevIdx: prevIdx,
      latest: latest,
      prev: prev,
      zoneRows: zoneRows,
      zoneGroups: byGroup,
      zoneItems: zoneItems,
      drilldowns: drilldowns,
      /* 색상 제거 상품 묶음 — 화면·검증용 목록 */
      products: products.map(function (p) {
        return {
          pi: p.pi, name: p.name, code: p.code, codes: p.codes.slice(), colors: p.labels.slice(),
          colorCount: p.colorCount, styles: p.styles.length, zone: p.zone, zoneName: p.zoneName
        };
      }),
      /* 급증·하락 목록(WoW Movers) 상품 클릭 → 바코드 단위 상세 */
      barcodes: function (item, dir) {
        return barcodeRowsOf(item.pi, latestIdx, prevIdx, dir);
      },
      movers: {
        from: prev ? prev.label : '', to: latest ? latest.label : '',
        zoneGrowth: zoneGrowth,
        up: up,
        down: down,
        fade: fade
      }
    };
  };

  /* ---------------- 주차별 원인 추정 문장 ---------------- */
  function signedWon(v) {
    var r = Math.round((v || 0) / 10000);
    return (r > 0 ? '+' : r < 0 ? '−' : '') + MS.num(Math.abs(r));
  }
  function h(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function downCause(x) { 
    if (x.stock == null) return '재고 미입력 — 실사로 결품 여부 확인';
    if (x.stock <= 0) return '재고 0개 — 결품으로 판매가 끊긴 영향으로 추정';
    if (x.cover != null && x.cover < 2) return '재고 ' + x.cover.toFixed(1) + '주 — 결품 임박, 리필 전 판매 감소로 추정';
    if (x.cover != null && x.cover >= 8) return '재고 ' + x.cover.toFixed(1) + '주 — 재고는 충분해 수요 둔화·전개 위치·사이즈 문제로 추정';
    return '재고 ' + (x.cover != null ? x.cover.toFixed(1) + '주' : '확인') + ' — 결품 신호는 약해 수요 변동·전개 위치 확인';
  }

  /* 드릴다운 데이터 → 원인 추정 문장 배열 [{kind, text}] */
  function drillSummary(d) {
    var out = [];
    var w = d.week, pv = d.prev;
    if (!pv) {
      out.push({
        kind: 'lead',
        text: '<b>' + w.label + '</b>는 첫 주차라 비교할 전주가 없습니다. 이 주 매출 상위 상품으로 구성을 봅니다.'
      });
      out.push({
        kind: 'note',
        text: '이 주 전체 <b>' + man(w.total) + '만원</b> · ' + MS.num(w.qty) + '개 판매 · 맨즈 ' +
          man(w.groups['맨즈'].rev) + '만원(' + MS.pct(w.groups['맨즈'].share) + ') · 우먼즈 ' +
          man(w.groups['우먼즈'].rev) + '만원(' + MS.pct(w.groups['우먼즈'].share) + ').'
      });
      if (!w.complete) {
        out.push({ kind: 'warn', text: '⚠ ' + w.label + '는 ' + w.days + '일 집계로 완전한 7일 주차가 아닙니다 — 다음 주 누적분과 함께 다시 보세요.' });
      }
      return out;
    }

    var t = d.total;
    var rising = t.delta >= 0;
    var lead = '<b>' + w.label + '</b> 전체 매출 <b>' + man(t.revNow) + '만원</b> — 전주(' + pv.label + ') ' + man(t.revPrev) + '만원 대비 <b>' +
      signedWon(t.delta) + '만원(' + pct(t.rate) + ')</b> ' + (rising ? '상승' : '하락') + '.';
    if (!w.complete || !pv.complete) {
      lead += ' 일평균 ' + man(t.perDayNow) + '만원 vs ' + man(t.perDayPrev) + '만원' +
        (t.perDayPrev ? ' (' + pct((t.perDayNow - t.perDayPrev) / t.perDayPrev) + ')' : '') + '.';
    }
    out.push({ kind: rising ? 'up' : 'down', text: lead });

    var men = d.groups.filter(function (g) { return g.name === '맨즈'; })[0];
    var women = d.groups.filter(function (g) { return g.name === '우먼즈'; })[0];
    var etc = d.groups.filter(function (g) { return g.name === '기타'; })[0];
    var gText = '맨즈 <b>' + signedWon(men.delta) + '만(' + pct(men.rate) + ')</b> · 우먼즈 <b>' +
      signedWon(women.delta) + '만(' + pct(women.rate) + ')</b>' +
      (etc && Math.abs(etc.delta) > 0 ? ' · 기타 ' + signedWon(etc.delta) + '만' : '');
    out.push({ kind: 'note', text: '성별로는 ' + gText + '.' });

    /* 가장 크게 끌어올린 조닝 + 대표 상품 */
    var upZone = d.zones.filter(function (z) { return z.delta > 0 && z.id; })[0];
    if (upZone) {
      var rep = d.up.filter(function (x) { return x.zone === upZone.id; })[0] || d.up[0];
      var text = '상승은 <b>' + h(upZone.name) + '</b> ' + signedWon(upZone.delta) + '만' +
        (upZone.share ? '(상승 조닝 중 ' + MS.pct(upZone.share, 0) + ')' : '') + '이 가장 크게 이끌었습니다.';
      if (rep) {
        text += ' 대표 상품 <b>' + h(rep.name) + '</b> ' +
          (rep.isNew ? '신규(전주 0원)' : pct(rep.rate)) + ' · ' + signedWon(rep.deltaRev) + '만' +
          (rep.stock == null ? ' · 재고 미입력' : ' · ' + rep.stockText) +
          (rep.stockState === 'risk' || rep.stockState === 'out' ? ' — 결품·리필 확인 우선' : '');
      }
      out.push({ kind: 'up', text: text });
    }

    /* 하락 — 조닝 단위 하락이 뚜렷할 때만 조닝으로 설명하고,
       아니면 상품별 하락을 대표로 짚는다. */
    var downZone = d.zones.filter(function (z) { return z.delta < 0 && z.id; })
      .sort(function (a, b) { return a.delta - b.delta; })[0];
    var downBig = downZone && Math.abs(downZone.delta) >= Math.max(300000, Math.abs(t.delta) * 0.02);
    var dRep = (downBig ? d.down.filter(function (x) { return x.zone === downZone.id; })[0] : null) || d.down[0];
    if (dRep) {
      var dText = downBig
        ? '하락은 <b>' + h(downZone.name) + '</b> ' + signedWon(downZone.delta) + '만' +
          (downZone.share ? '(하락 조닝 중 ' + MS.pct(Math.abs(downZone.share), 0) + ')' : '') + '이 가장 크게 끌어내렸습니다.'
        : (downZone
          ? '조닝 단위 하락은 <b>' + h(downZone.name) + '</b> ' + signedWon(downZone.delta) + '만으로 작고, 상품별로는'
          : '조닝 단위 하락은 없고, 상품별로는');
      dText += ' <b>' + h(dRep.name) + '</b> ' + pct(dRep.rate) + ' · ' + signedWon(dRep.deltaRev) + '만 (' +
        MS.num(dRep.qtyPrev) + '→' + MS.num(dRep.qtyNow) + '개)가 가장 컸습니다. ' + downCause(dRep) + '.';
      out.push({ kind: 'down', text: dText });
    }

    /* 상승·하락 폭과 집중도 + 신규 상품 */
    var top3 = d.up.slice(0, 3).reduce(function (s, x) { return s + x.deltaRev; }, 0);
    var upShare = d.posSum ? top3 / d.posSum : 0;
    var newCount = d.up.filter(function (x) { return x.isNew; }).length;
    var conc = '상승 상품 ' + MS.num(d.upCount) + '종(' + signedWon(d.posSum) + '만) · 하락 상품 ' + MS.num(d.downCount) + '종(' +
      signedWon(d.negSum) + '만) — ' + (d.posSum + d.negSum >= 0
        ? '상승 폭이 하락 폭보다 ' + man(d.posSum + d.negSum) + '만 큽니다.'
        : '하락 폭이 상승 폭보다 ' + man(Math.abs(d.posSum + d.negSum)) + '만 큽니다.');
    if (d.up.length) {
      conc += ' 상승 상위 ' + Math.min(3, d.up.length) + '개 합계는 ' + signedWon(top3) + '만으로 상승 폭의 ' +
        MS.pct(upShare, 0) + ' — ' + (upShare >= 0.5 ? '소수 상품에 집중된 상승입니다.' : '여러 상품이 고르게 이끈 상승입니다.');
    }
    if (newCount) conc += ' 전주 0원 → 이번 주 판매된 신규 상품 ' + newCount + '종.';
    out.push({ kind: 'note', text: conc });

    if (d.unmatched && Math.abs(d.unmatched.delta) >= Math.abs(t.delta) * 0.1) {
      out.push({
        kind: 'note',
        text: '조닝맵에 없는 상품이 ' + signedWon(d.unmatched.delta) + '만 변동했습니다 — 신규·미등록 상품은 조닝 기여에서 빠져 있습니다.'
      });
    }

    /* 상품군 */
    var upCat = d.cats.filter(function (c) { return c.delta > 0; })[0];
    var downCat = d.cats.filter(function (c) { return c.delta < 0; })
      .sort(function (a, b) { return a.delta - b.delta; })[0];
    if (upCat || downCat) {
      var cText = '상품군은 ' + (upCat ? '<b>' + upCat.name + '</b> ' + signedWon(upCat.delta) + '만(' + pct(upCat.rate) + ')' : '상승 없음') +
        (downCat ? ' · <b>' + downCat.name + '</b> ' + signedWon(downCat.delta) + '만(' + pct(downCat.rate) + ')' : '') +
        ' 흐름입니다.';
      out.push({ kind: 'note', text: cText });
    }

    var partial = [];
    if (!w.complete) partial.push(w.label + ' ' + w.days + '일');
    if (!pv.complete) partial.push(pv.label + ' ' + pv.days + '일');
    if (partial.length) {
      out.push({ kind: 'warn', text: '⚠ ' + partial.join(' · ') + ' 집계라 완전한 7일 주차가 아닙니다 — 단순 비교하면 과소·과대해 보일 수 있습니다.' });
    }
    return out;
  }

  /* ---------------- 맨즈·우먼즈 조닝별 주간 차트 데이터 ----------------
     완전한 7일 주차만 쓴다(주간 매출 표와 같은 기준). 완전 주차가 하나도 없으면
     매출이 있는 주차로 대체한다. 완전 주차에 판매가 없는 조닝은 omitted 로 알린다. */
  W.zoneChart = function (res, gender) {
    var idx = [];
    res.weeks.forEach(function (w, i) { if (w.complete) idx.push(i); });
    var fallback = false;
    if (!idx.length) {
      fallback = true;
      res.weeks.forEach(function (w, i) { if (w.total > 0) idx.push(i); });
    }
    var weeks = idx.map(function (i) { return res.weeks[i]; });
    var rows = (res.zoneRows || []).filter(function (z) { return z.gender === gender; });
    function seriesOf(z) { return idx.map(function (i) { return z.weeks[i] || 0; }); }
    function hasSales(z) { return z.weeks.some(function (v) { return v > 0; }); }
    var withSales = rows.filter(hasSales);
    var chartRows = withSales.filter(function (z) { return seriesOf(z).some(function (v) { return v > 0; }); });
    var omitted = withSales.filter(function (z) { return !seriesOf(z).some(function (v) { return v > 0; }); });
    chartRows.sort(function (a, b) {
      var av = a.weeks[idx[idx.length - 1]] || 0, bv = b.weeks[idx[idx.length - 1]] || 0;
      return bv - av;
    });
    var totals = weeks.map(function (w, k) {
      return chartRows.reduce(function (s, z) { return s + (z.weeks[idx[k]] || 0); }, 0);
    });
    var shared = (res.zoneRows || []).filter(function (z) { return z.gender === '공용'; });
    var latest = res.latest;
    return {
      gender: gender,
      fallback: fallback,
      weeks: weeks,
      labels: weeks.map(function (w) { return w.label; }),
      zones: chartRows.map(function (z) {
        return {
          id: z.id, name: z.name, code: z.code, rawName: z.rawName,
          values: seriesOf(z),
          total: seriesOf(z).reduce(function (s, v) { return s + v; }, 0),
          latest: z.latest, share: z.share
        };
      }),
      totals: totals,
      omitted: omitted.map(function (z) { return { id: z.id, name: z.name, code: z.code }; }),
      shared: shared.map(function (z) {
        return {
          id: z.id, name: z.name, code: z.code, latest: z.latest,
          share: latest && latest.matchedRev ? z.latest / latest.matchedRev : 0
        };
      })
    };
  };

  /* ---------------- 재고 상태 ---------------- */
  /* stock 이 null/undefined 면 '재고 미입력' — 0과 구분한다. */
  W.stockState = function (item) {
    var stock = item ? item.stock : null;
    var cover = item ? item.cover : null;
    if (stock == null) return { key: 'none', label: '재고 미입력', text: '재고 —' };
    var text = '재고 ' + MS.num(stock) + '개';
    if (stock <= 0) return { key: 'out', label: '결품', text: text };
    if (cover != null && cover < 2) return { key: 'risk', label: '결품 임박', text: text + ' · ' + cover.toFixed(1) + '주' };
    if (cover != null && cover < 4) return { key: 'low', label: '재고 부족', text: text + ' · ' + cover.toFixed(1) + '주' };
    if (cover != null && cover >= 8) return { key: 'over', label: '재고 과다', text: text + ' · ' + cover.toFixed(1) + '주' };
    if (cover != null) return { key: 'ok', label: '재고 충분', text: text + ' · ' + cover.toFixed(1) + '주' };
    return { key: 'plain', label: '재고 있음', text: text };
  };

  /* ---------------- 진열 형태 추천 ---------------- */
  W.displayFor = function (item, zoneId, rank) {
    var cat = item.category || '';
    var name = item.name || '';
    var wow = item.qtyPrev ? (item.qtyNow - item.qtyPrev) / Math.abs(item.qtyPrev) : 0;
    var incoming = (item.inQty || 0) > 0;
    var hot = wow >= 0.15 || item.tier === 'HERO' || incoming;
    var st = W.stockState(item);
    var risk = st.key === 'risk' || st.key === 'out';
    var over = st.key === 'over';
    var heavy = /다운|패딩|푸퍼|코트|무스탕|시어링|파카/.test(name);
    var form, method, why;

    if (cat === '아우터') {
      method = '행잉';
      if (heavy) {
        form = hot || risk ? '점두 노출' : '벽장';
        why = hot ? '판매 호조 · 볼륨·디테일 강조' : '코트·다운류는 행잉으로 실루엣 유지';
      } else {
        form = hot ? '점두 노출' : '벽장';
        why = hot ? '판매 증가 · 전면 행잉' : '판매 보합 · 벽장 행잉 유지';
      }
    } else if (cat === '니트·가디건') {
      method = '폴딩';
      form = wow >= 0.25 ? '점두 집기' : '벽장';
      why = wow >= 0.25 ? '판매 급증 · 집기 전면 전개' : '니트류는 폴딩 진열이 기본';
    } else if (cat === '스웻·후드' || cat === '티셔츠' || cat === '셔츠·블라우스') {
      method = '폴딩';
      form = wow >= 0.3 ? '점두 집기' : '벽장';
      why = wow >= 0.3 ? '판매 증가 · 집기 확대' : '재단 상품은 폴딩 집기';
    } else if (cat === '팬츠' || cat === '데님') {
      method = cat === '데님' ? '폴딩 · 행잉 클립' : '폴딩';
      form = wow >= 0.3 ? '점두 집기' : '벽장';
      why = wow >= 0.3 ? '판매 증가 · 사이즈 확인 쉽게 전면' : '벽장 폴딩 · 사이즈 결품 확인';
    } else if (cat === '원피스·스커트') {
      method = '행잉'; form = '점두 노출'; why = '실루엣 노출이 판매에 직결';
    } else if (cat === '액세서리' || cat === '양말·삭스' || cat === '슈즈') {
      method = '소품'; form = '계산대·입구'; why = '동반구매 유도 소품';
    } else if (cat === '홈' || cat === '뷰티') {
      method = '선반'; form = '선반'; why = '홈·뷰티는 선반 진열';
    } else {
      method = '집기'; form = '테이블'; why = '상품 특성상 테이블 집기';
    }

    /* 도면 집기 기준 위치 — 재고·입고 문구는 도면 추천이 함께 만든다 */
    var fp = MS.Floorplan ? MS.Floorplan.plan(item, zoneId, rank) : null;
    if (!fp) {
      if (st.key === 'out') why += ' · 재고 0개 — 입고·실사 확인';
      else if (risk) why += ' · ' + st.text + ' 리필 우선';
      else if (st.key === 'low') why += ' · ' + st.text + ' — 사이즈·수량 확인';
      else if (over) why += ' · ' + st.text + ' — 후면·하단 분산, 교체 검토';
      else if (st.key === 'ok') why += ' · ' + st.text;
      if (incoming) why += ' · 당주 입고 ' + MS.num(item.inQty) + '개 전면';
    }
    if (fp) {
      method = fp.method;
      var type = fp.fixtureType;
      form = type === 'wall-hang' ? (fp.area === 'm4' || fp.area === 'm1' || fp.area === 'w1' ? '점두 노출' : '벽장')
        : type === 'island-hang' ? '아일랜드'
          : type === 'table' ? '테이블'
            : type === 'shelf' ? '선반'
              : type === 'counter' ? '계산대'
                : type === 'mannequin' ? '마네킹' : form;
      why = fp.why ? fp.why + ' · ' + why : why;
    }
    return {
      form: form, method: method, why: why,
      place: fp ? fp.place : '',
      fixture: fp ? fp.fixtureType : '',
      evidence: fp ? fp.evidence : '',
      stockState: st.key, stockText: st.text
    };
  };

  /* ---------------- 차주 운영 우선순위 ---------------- */
  W.priorities = function (res, opts) {
    opts = opts || {};
    var rows = (res.zoneRows || []).filter(function (z) { return z.gender !== '공용' || z.latest > 0; });
    if (!rows.length) return [];
    var maxShare = rows.reduce(function (m, z) { return Math.max(m, z.latest); }, 1);
    var scored = rows.map(function (z) {
      var items = (res.zoneItems[z.id] || []).slice(0, 3);
      var risk = items.filter(function (x) { return x.stock != null && (x.stock <= 0 || (x.cover != null && x.cover < 2)); }).length;
      var over = items.filter(function (x) { return x.cover != null && x.cover >= 8; }).length;
      var inbound = items.reduce(function (s, x) { return s + (x.inQty || 0); }, 0);
      var growth = z.wow == null ? 0 : z.wow;
      var score = 0.40 * Math.min(1, Math.max(-1, growth)) +
        0.30 * (z.latest / maxShare) +
        0.15 * Math.min(1, risk / 2) +
        0.15 * Math.min(1, inbound / 20);
      return { zone: z, items: items, risk: risk, over: over, inbound: inbound, score: score };
    }).sort(function (x, y) { return y.score - x.score; });

    var tiers = [
      { rank: 1, label: '1순위', zones: scored.slice(0, 4) },
      { rank: 2, label: '2순위', zones: scored.slice(4, 8) },
      { rank: 3, label: '3순위', zones: scored.slice(8, 13) }
    ];

    return tiers.filter(function (t) { return t.zones.length; }).map(function (t) {
      return {
        rank: t.rank, label: t.label,
        zones: t.zones.map(function (s) {
          var z = s.zone;
          var growth = z.prev === 0 && z.latest > 0 ? '신규' : (z.wow == null ? '신규' : (z.wow >= 0.1 ? '성장' : z.wow <= -0.1 ? '둔화' : '유지'));
          var names = s.items.slice(0, 2).map(function (x) { return x.name; });
          var lead = names.length ? names.join(' · ') : '판매 상품 없음';
          var action;
          if (growth === '성장') action = '성장 지속 — ' + lead + ' 재고·리필 우선';
          else if (growth === '신규') action = '신규 전개 — ' + lead + ' 초도 물량·사이즈 확인';
          else if (growth === '둔화') action = '판매 둔화 — ' + lead + ' 결품·전개 위치 확인, 호조 상품으로 전환 검토';
          else action = '흐름 유지 — ' + lead + ' 점두 수량·사이즈 확인';
          if (s.risk) action += ' · 결품·재고 2주 미만 ' + s.risk + '종';
          if (s.over) action += ' · 재고 8주 이상 ' + s.over + '종 후면·교체 검토';
          if (s.inbound) action += ' · 당주 입고 ' + MS.num(s.inbound) + '개 전면';
          return {
            id: z.id, name: z.name, growth: growth, wow: z.wow,
            delta: z.delta, action: action,
            items: s.items.map(function (x, xi) {
              var d = W.displayFor(x, z.id, xi + 1);
              return {
                code: x.code, name: x.name, qtyPrev: x.qtyPrev, qtyNow: x.qtyNow,
                deltaRev: x.deltaRev, stock: x.stock, cover: x.cover, inQty: x.inQty,
                form: d.form, method: d.method, why: d.why,
                place: d.place, fixture: d.fixture, evidence: d.evidence,
                stockState: d.stockState, stockText: d.stockText
              };
            })
          };
        })
      };
    });
  };

  /* ---------------- 주간 보고용 요약 문구 ---------------- */
  function man(v) { return MS.num(Math.round((v || 0) / 10000)); }
  function pct(v, d) {
    if (v == null) return '-';
    var s = (v * 100).toFixed(d == null ? 1 : d);
    return (v > 0 ? '+' : '') + s + '%';
  }
  function pp(v) {
    if (v == null) return '-';
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%p';
  }

  W.reportText = function (res, priorities, opts) {
    opts = opts || {};
    var L = res.latest, P = res.prev;
    if (!L) return '주간 데이터가 없습니다.';
    var lines = [];
    lines.push('[성수이로 주간 매출 요약] ' + L.label + ' (' + W.dateLabel(L.start) + '–' + W.dateLabel(L.end) + ') · 실결제 기준');
    lines.push('■ 전체 ' + man(L.total) + '만원' + (L.wow != null ? ' (전주 ' + pct(L.wow) + ')' : ''));
    lines.push('  · 맨즈 ' + man(L.groups['맨즈'].rev) + '만원 ' + MS.pct(L.groups['맨즈'].share) +
      ' (전주 ' + pp(L.groups['맨즈'].deltaPp) + ' · ' + pct(L.groups['맨즈'].wow) + ')');
    lines.push('  · 우먼즈 ' + man(L.groups['우먼즈'].rev) + '만원 ' + MS.pct(L.groups['우먼즈'].share) +
      ' (전주 ' + pp(L.groups['우먼즈'].deltaPp) + ' · ' + pct(L.groups['우먼즈'].wow) + ')');
    lines.push('  · 기타 ' + man(L.groups['기타'].rev) + '만원 ' + MS.pct(L.groups['기타'].share) + ' (홈·뷰티·공용 잡화)');

    lines.push('');
    lines.push('■ 상품군 (전주비)');
    ['맨즈', '우먼즈'].forEach(function (g) {
      var parts = W.CAT_GROUPS.map(function (c) {
        var x = L.cats[g][c] || { rev: 0 };
        return c + ' ' + man(x.rev) + '만(' + pct(x.wow, 0) + ')';
      });
      lines.push('  · ' + g + ': ' + parts.join(' / '));
    });

    lines.push('');
    lines.push('■ 조닝 매출 성장 TOP3 (전주 대비)');
    var zg = (res.movers.zoneGrowth || []).filter(function (z) { return z.delta > 0; }).slice(0, 3);
    if (!zg.length) lines.push('  · 상승 조닝 없음');
    zg.forEach(function (z, i) {
      lines.push('  ' + (i + 1) + ') ' + z.name + ' ' + (z.delta >= 0 ? '+' : '') + man(z.delta) + '만 (' + (z.prev === 0 ? '신규 전개' : pct(z.wow)) + ') · 판매 ' + MS.num(z.qtyPrev) + '→' + MS.num(z.qtyNow) + '개');
    });
    var zdown = (res.movers.zoneGrowth || []).filter(function (z) { return z.delta < 0; }).slice(-2).reverse();
    zdown.forEach(function (z) {
      lines.push('  · 둔화: ' + z.name + ' ' + man(z.delta) + '만 (' + pct(z.wow) + ')');
    });

    lines.push('');
    lines.push('■ 급증 품번 TOP3 (매출 증가액)');
    (res.movers.up || []).slice(0, 3).forEach(function (x, i) {
      var zone = x.zone ? ((res.zoneRows.filter(function (z) { return z.id === x.zone; })[0] || {}).name || '') : '';
      lines.push('  ' + (i + 1) + ') ' + x.name + ' (' + x.code + ')' + (zone ? ' · ' + zone : '') +
        ' +' + man(x.deltaRev) + '만 · ' + MS.num(x.qtyPrev) + '→' + MS.num(x.qtyNow) + '개' +
        (x.stock != null ? ' · 재고 ' + MS.num(x.stock) + '개' : ' · 재고 미입력') + (x.isNew ? ' · 신규' : ''));
    });

    lines.push('');
    lines.push('■ 판매 급락·부진 주의 (전주 8개 이상 → -50% 이상)');
    var downs = (res.movers.down || []).slice(0, 3);
    if (!downs.length) lines.push('  · 해당 없음');
    downs.forEach(function (x) {
      lines.push('  · ' + x.name + ' (' + x.code + ') ' + MS.num(x.qtyPrev) + '→' + MS.num(x.qtyNow) + '개 (' + pct(x.declinePct) + ')' +
        (x.cover != null ? ' · 재고 ' + x.cover.toFixed(1) + '주' : '') + (x.cause ? ' (' + x.cause + ')' : ''));
    });

    lines.push('');
    lines.push('■ 차주 우선순위');
    (priorities || []).slice(0, 2).forEach(function (t) {
      t.zones.slice(0, 3).forEach(function (z, i) {
        lines.push('  ' + (i === 0 ? t.label + ' ' : '      ') + z.name + ' — ' + z.action);
      });
    });
    var cov = res.latest && res.latest.total ? res.latest.coverage : 0;
    var mt = res.meta || {};
    lines.push('');
    lines.push('※ 조닝 매출은 ' + (mt.zoningSource || '조닝맵') + ' 상품명 매칭 기준(전체 매출의 ' + MS.pct(cov, 1) + ' 집계). ' +
      '복수 조닝 중복 ' + MS.num(mt.ambiguous || 0) + '종, 조닝맵 미등록 ' + MS.num(mt.notInMap || 0) + '종은 제외.');
    if (mt.fixedZones && mt.fixedZones.length) {
      lines.push('※ VP 고정 레이아웃: ' + mt.fixedZones.join(' · ') + ' — 조닝맵 기준 유지.');
    }
    return lines.join('\n');
  };

  W.man = man;
  W.pct = pct;
})(typeof window !== 'undefined' ? window : globalThis);
