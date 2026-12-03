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
  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ''); }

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

    /* 전주 대비 상품 이동 (WoW movers) */
    var up = [], down = [], fade = [];
    if (latest && prev) {
      for (var si = 0; si < styles.length; si++) {
        var sm = styleMeta[si];
        var sw = styleWeeks[si] || [];
        var now = sw[latestIdx] || { rev: 0, qty: 0 };
        var pv = sw[prevIdx] || { rev: 0, qty: 0 };
        if (!now.rev && !now.qty && !pv.rev && !pv.qty) continue;
        var vmIt = vmByCode[sm.code] || {};
        var base = {
          si: si, code: sm.code, name: sm.name, zone: sm.zone,
          category: sm.category, catGroup: sm.catGroup, group: sm.group,
          revNow: now.rev, revPrev: pv.rev, qtyNow: now.qty, qtyPrev: pv.qty,
          deltaRev: now.rev - pv.rev, deltaQty: now.qty - pv.qty,
          tier: vmIt.tier || '', stock: vmIt.stock != null ? vmIt.stock : null, inQty: vmIt.inQty || 0,
          inDate: vmIt.inDate || '', sellThrough: vmIt.sellThrough != null ? vmIt.sellThrough : null,
          isNew: !pv.rev && !!now.rev
        };
        base.cover = base.stock > 0 ? base.stock / Math.max(0.5, now.qty) : null;
        base.cause = base.cover == null ? '재고 데이터 없음 — 실사 확인'
          : base.cover < 2 ? '결품 위험 — 리필·사이즈 확인 우선'
            : base.cover >= 8 ? '재고 충분 — 수요·전개 위치·행사 효과 확인'
              : '재고 보통 — 사이즈 결품·전개 위치 확인';
        if (base.deltaRev > 0) up.push(base);
        if (pv.qty >= 8 && now.qty <= pv.qty * 0.5) {
          base.declinePct = (now.qty - pv.qty) / Math.abs(pv.qty);
          down.push(base);
        }
        /* 3주 연속 감소 + 최근 수량이 초반의 60% 미만 */
        var seq = complete.map(function (w) { return (styleWeeks[si][weeks.indexOf(w)] || { qty: 0 }).qty; });
        if (seq.length >= 3) {
          var n = seq.length;
          var falling = seq[n - 1] < seq[n - 2] && seq[n - 2] < seq[n - 3];
          var totalQty = seq.reduce(function (s, v) { return s + v; }, 0);
          if (falling && totalQty >= 10 && seq[n - 1] < seq[0] * 0.6) {
            base.seq = seq;
            base.declineTotal = seq[0] - seq[n - 1];
            fade.push(base);
          }
        }
      }
    }
    up.sort(function (x, y) { return y.deltaRev - x.deltaRev; });
    down.sort(function (x, y) { return (y.qtyPrev - y.qtyNow) - (x.qtyPrev - x.qtyNow); });
    fade.sort(function (x, y) { return y.declineTotal - x.declineTotal; });

    var zoneGrowth = zoneRows.slice().sort(function (x, y) { return y.delta - x.delta; });

    /* 조닝별 상품 (우선순위·진열 추천용) */
    var zoneItems = {};
    up.concat(down, fade).forEach(function (it) {
      if (!it.zone) return;
      (zoneItems[it.zone] = zoneItems[it.zone] || []).push(it);
    });
    /* 판매량 기준 상위 상품도 조닝별로 모은다 */
    if (latest) {
      for (var s2 = 0; s2 < styles.length; s2++) {
        var sm2 = styleMeta[s2];
        if (!sm2.zone) continue;
        var sw2 = styleWeeks[s2] || [];
        var now2 = sw2[latestIdx];
        if (!now2 || !now2.qty) continue;
        var arr = zoneItems[sm2.zone] = zoneItems[sm2.zone] || [];
        if (!arr.some(function (x) { return x.si === s2; })) {
          var vm2 = vmByCode[sm2.code] || {};
          arr.push({
            si: s2, code: sm2.code, name: sm2.name, zone: sm2.zone, category: sm2.category,
            catGroup: sm2.catGroup, group: sm2.group,
            revNow: now2.rev, revPrev: (sw2[prevIdx] || { rev: 0 }).rev,
            qtyNow: now2.qty, qtyPrev: (sw2[prevIdx] || { qty: 0 }).qty,
            deltaRev: now2.rev - (sw2[prevIdx] || { rev: 0 }).rev,
            deltaQty: now2.qty - (sw2[prevIdx] || { qty: 0 }).qty,
            tier: vm2.tier || '', stock: vm2.stock != null ? vm2.stock : null, inQty: vm2.inQty || 0,
            inDate: vm2.inDate || '', sellThrough: vm2.sellThrough != null ? vm2.sellThrough : null,
            cover: vm2.stock > 0 ? vm2.stock / Math.max(0.5, now2.qty) : null,
            isNew: false
          });
        }
      }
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
      movers: {
        from: prev ? prev.label : '', to: latest ? latest.label : '',
        zoneGrowth: zoneGrowth,
        up: up,
        down: down,
        fade: fade
      }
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
    lines.push('※ 조닝 매출은 11월 조닝맵 상품명 매칭 기준(전체 매출의 ' + MS.pct(cov, 1) + ' 집계). ' +
      '복수 조닝 중복 ' + MS.num(mt.ambiguous || 0) + '종, 조닝맵 미등록 ' + MS.num(mt.notInMap || 0) + '종은 제외.');
    if (mt.fixedZones && mt.fixedZones.length) {
      lines.push('※ VP 고정 레이아웃: ' + mt.fixedZones.join(' · ') + ' — 11월 조닝맵 기준 유지.');
    }
    return lines.join('\n');
  };

  W.man = man;
  W.pct = pct;
})(typeof window !== 'undefined' ? window : globalThis);
