/* =====================================================================
   VM 에이전트 — 차주 레이아웃 계획 생성 (순수 로직)
   입력: 판매 분석(a) + B200 등급/재고/입고(vm) + 조닝맵 + VM 원칙
   출력: 존별 배치 계획 (등급·근거 포함)
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var V = MS.VM = {};

  var TIER_RANK = { 'HERO': 0, 'HERO SUB': 1, '핵심': 2, 'RANK': 3, 'ORDER': 4 };
  V.TIERS = ['HERO', 'HERO SUB', '핵심', 'RANK', 'ORDER'];
  V.tierRank = function (t) { return TIER_RANK[t] == null ? 5 : TIER_RANK[t]; };

  /* 기본 원칙 — 무신사스탠다드 VMD 운영 기준을 매장용으로 정리 */
  V.defaultRules = function () {
    return [
      { id: 'vp-hero', text: 'VP(입구)에는 시즌 HERO만 최대 6개 — 신상·테마를 앞에서 결정', on: true, value: 6 },
      { id: 'tier-first', text: 'B200 등급 우선 배치: HERO → HERO SUB → 핵심 → RANK → ORDER', on: true, value: 0 },
      { id: 'stock-risk', text: '재고 2주 미만 + 판매 상위 상품은 전면 유지(회전·결품 방지)', on: true, value: 2 },
      { id: 'new-front', text: '당주 입고(신상)는 VP·포커스 존에 우선 배치', on: true, value: 0 },
      { id: 'slow-back', text: '4주 판매 3개 이하 상품은 후면·오더로 내림', on: true, value: 3 },
      { id: 'copurchase', text: '동반구매 상위 조합은 인접 존에 붙여 레이어드 제안', on: true, value: 0 },
      { id: 'color-block', text: '존별 컬러는 3색 이내로 블록화', on: true, value: 3 },
      { id: 'gender-cap', text: '남/여 집기 비중(118:100)에 맞춰 존 용량 유지', on: true, value: 0 }
    ];
  };

  V.defaultState = function (vmData) {
    var zones = (vmData && vmData.zones ? vmData.zones : []).map(function (z) {
      return { id: z.id, name: z.name, gender: z.gender, cats: z.cats.slice(), cap: z.cap, kind: z.kind, note: z.note || '', on: true };
    });
    return {
      weekStart: '',
      zones: zones,
      rules: V.defaultRules(),
      plan: {},          // code -> {zone, tier, pinned}
      removals: [],
      updatedAt: ''
    };
  };

  V.nextWeekStart = function (todayKey) {
    var t = todayKey || MS.Sched.toKey(new Date());
    return MS.Sched.addDays(MS.Sched.weekStartOf(t), 7);
  };

  function ruleOn(state, id) {
    for (var i = 0; i < state.rules.length; i++) if (state.rules[i].id === id) return state.rules[i];
    return null;
  }

  function genderKey(g) {
    if (!g) return '공용';
    if (g.indexOf('남') === 0) return '남성';
    if (g.indexOf('여') === 0) return '우먼';
    if (g.indexOf('제품') === 0) return '공용';
    if (g.indexOf('언더') >= 0) return '공용';
    return '공용';
  }
  V.genderKey = genderKey;

  /* 아이템 지표 결합 — 판매 스타일 전체 + B200/재고/입고 정보 */
  V.buildMetrics = function (a, vmItems) {
    var vmByCode = {};
    (vmItems || []).forEach(function (it) { vmByCode[it.code] = it; });

    var byCode = {};
    (a.topStyles || []).forEach(function (s) {
      var code = String(s.code || '').trim();
      if (!code) return;
      var rec = byCode[code] || (byCode[code] = {
        code: code, name: s.name, category: s.category, gender: s.gender,
        qty: 0, revenue: 0, receipts: 0
      });
      rec.qty += s.qty; rec.revenue += s.revenue; rec.receipts += s.receipts;
    });

    var maxQty = 1, maxRev = 1;
    Object.keys(byCode).forEach(function (c) {
      maxQty = Math.max(maxQty, byCode[c].qty);
      maxRev = Math.max(maxRev, Math.abs(byCode[c].revenue));
    });

    var list = [];
    Object.keys(byCode).forEach(function (code) {
      var s = byCode[code];
      var it = vmByCode[code] || {};
      var tier = it.tier || 'ORDER';
      var stock = it.stock || 0;
      var s2w = it.s2w || 0;
      var weekly = Math.max(0.5, s2w > 0 ? s2w / 2 : s.qty / 4.3);
      var cover = stock > 0 ? stock / weekly : null;
      var score = 0.42 * (s.qty / maxQty) + 0.22 * (Math.abs(s.revenue) / maxRev) +
        0.12 * (s.receipts / Math.max(1, maxQty)) +
        (it.sellThrough != null ? 0.10 * Math.min(1, it.sellThrough) : 0) +
        (1.60 - V.tierRank(tier) * 0.30);
      if (cover != null && cover < 2) score += 0.12;
      if (it.inQty) score += 0.10;
      if (s.qty <= 3) score -= 0.45;

      list.push({
        code: code, name: it.name || s.name, category: s.category,
        gender: genderKey(it.gender || s.gender), genderRaw: it.gender || '',
        item: it.item || '', season: it.season || '', price: it.price || 0,
        tier: tier, storeType: it.storeType || '',
        qty: s.qty, revenue: s.revenue, receipts: s.receipts,
        stock: stock, s2w: s2w, cover: cover,
        inQty: it.inQty || 0, inDate: it.inDate || '',
        stockWeeks: it.stockWeeks, sellThrough: it.sellThrough,
        score: score
      });
    });

    list.sort(function (x, y) {
      var d = V.tierRank(x.tier) - V.tierRank(y.tier);
      return d !== 0 ? d : y.score - x.score;
    });
    return list;
  };

  /* 동반구매 파트너 맵 (카테고리 → 인접 추천 존) */
  function partnerCats(a) {
    var map = {};
    (a.basket.catPairs || []).slice(0, 8).forEach(function (p) {
      if (p.lift < 1.02) return;
      (map[p.a] = map[p.a] || []).push(p.b);
      (map[p.b] = map[p.b] || []).push(p.a);
    });
    return map;
  }

  /* 계획 생성 — 중요도 순으로 한 번에 배치 (존 점수 = 적합도 - 채움률) */
  V.generate = function (state, a, vmItems) {
    var metrics = V.buildMetrics(a, vmItems);
    var rules = {};
    state.rules.forEach(function (r) { rules[r.id] = r; });
    var zones = state.zones.filter(function (z) { return z.on !== false; });
    var partner = partnerCats(a);

    var vpRule = rules['vp-hero'];
    var maxVp = vpRule && vpRule.on ? (vpRule.value || 6) : 99;
    var slow = rules['slow-back'] && rules['slow-back'].on ? (rules['slow-back'].value || 3) : 0;
    var coOn = rules['copurchase'] && rules['copurchase'].on;
    var newFront = rules['new-front'] && rules['new-front'].on;

    var fill = {};
    zones.forEach(function (z) { fill[z.id] = 0; });

    function fits(item, z) {
      if (fill[z.id] >= (z.kind === 'vp' ? Math.min(z.cap, maxVp) : z.cap)) return false;
      if (z.gender !== '공용' && z.gender !== item.gender) return false;
      return z.cats.indexOf(item.category) >= 0;
    }

    function zoneScore(item, z, idx) {
      var sc = 0;
      var hero = item.tier === 'HERO' || item.tier === 'HERO SUB';
      if (z.kind === 'vp') sc += hero ? 3.2 : (newFront && item.inQty ? 1.6 : -9);
      if (z.kind === 'focus') sc += hero ? 1.1 : 0.35;
      if (z.kind === 'cash') sc += (item.category === '액세서리' || item.category === '양말·삭스') ? 1.2 : 0.1;
      if (coOn) {
        (partner[item.category] || []).forEach(function (pc) {
          zones.forEach(function (zz, j) {
            if (j === idx) return;
            if (zz.cats.indexOf(pc) >= 0 && fill[zz.id] > 0 && Math.abs(j - idx) === 1) sc += 0.4;
          });
        });
      }
      sc -= (fill[z.id] / z.cap) * 2.4;
      if (item.genderRaw === '남성' && z.gender === '남성') sc += 0.15;
      if (item.genderRaw === '여성' && z.gender === '우먼') sc += 0.15;
      return sc;
    }

    var plan = {};
    metrics.forEach(function (it) {
      if (slow && it.qty <= slow) return;       // 판매 부진은 제외(오더/후면)
      var best = null, bestScore = -1e9, bestIdx = -1;
      zones.forEach(function (z, zi) {
        if (!fits(it, z)) return;
        var sc = zoneScore(it, z, zi);
        if (sc > bestScore) { bestScore = sc; best = z; bestIdx = zi; }
      });
      if (!best) return;
      plan[it.code] = { zone: best.id, tier: it.tier, pinned: false, rank: fill[best.id] + 1 };
      fill[best.id]++;
    });

    var byCode = {};
    metrics.forEach(function (m) { byCode[m.code] = m; });
    return { plan: plan, metrics: byCode, list: metrics, fill: fill };
  };

  /* 근거 문장 */
  V.reasons = function (m, zone, state) {
    var out = [];
    if (m.tier && m.tier !== 'ORDER') out.push('B200 ' + m.tier);
    if (m.qty) out.push('4주 ' + MS.num(m.qty) + '개');
    if (m.cover != null) {
      if (m.cover < 2) out.push('재고 ' + m.cover.toFixed(1) + '주 · 회전 우선');
      else out.push('재고 ' + m.cover.toFixed(1) + '주분');
    } else if (m.stock) {
      out.push('재고 ' + MS.num(m.stock) + '개');
    }
    if (m.inQty) out.push((m.inDate ? MS.labelShort(m.inDate) : '당주') + ' 입고 ' + MS.num(m.inQty) + '개');
    if (m.sellThrough != null) out.push('소진율 ' + Math.round(m.sellThrough * 100) + '%');
    return out;
  };

  /* 계획 → 표 */
  V.toMatrix = function (state, plan, metrics, withReason) {
    var zmap = {};
    state.zones.forEach(function (z) { zmap[z.id] = z; });
    var rows = [['존', '등급', '순위', '품번', '품명', '성별', '아이템', '4주판매', '재고', '입고', '근거']];
    var codes = Object.keys(plan).sort(function (x, y) {
      var zx = zmap[plan[x].zone], zy = zmap[plan[y].zone];
      var ix = state.zones.findIndex(function (z) { return z.id === plan[x].zone; });
      var iy = state.zones.findIndex(function (z) { return z.id === plan[y].zone; });
      if (ix !== iy) return ix - iy;
      return (plan[x].rank || 0) - (plan[y].rank || 0);
    });
    codes.forEach(function (code) {
      var p = plan[code], m = metrics[code] || {};
      var z = zmap[p.zone] || { name: p.zone };
      rows.push([
        z.name, p.tier || m.tier || '', p.rank || '', code, m.name || '',
        m.gender || '', m.item || '', m.qty || 0, m.stock || 0, m.inQty || 0,
        withReason ? (V.reasons(m, z, state) || []).join(' · ') : ''
      ]);
    });
    return rows;
  };
})(typeof window !== 'undefined' ? window : globalThis);
