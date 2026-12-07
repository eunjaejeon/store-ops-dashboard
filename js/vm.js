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

  /* 계획 저장 형식 — 값이 바뀌면 저장된(이전 규칙으로 만든) 계획을 다시 만든다 */
  V.PLAN_VERSION = 2;

  /* ---------------- 조닝맵(월별) 판정 ----------------
     차주 레이아웃 계획의 존은 '카테고리'가 아니라 조닝맵 상품 목록으로 정한다.
     (카테고리만 보면 알레산드로·헬리엇 에밀 같은 브랜드 전용 존에 다른 상품이 들어간다) */
  var _zm = null;
  V.zoningMatcher = function () {
    var zoning = global.SEONGSUIRO_ZONING;
    if (!zoning || !MS.Zoning) return null;
    if (_zm && _zm.src === zoning) return _zm;
    var byId = {};
    (zoning.zones || []).forEach(function (z) { byId[z.id] = z; });
    _zm = { src: zoning, matcher: MS.Zoning.buildMatcher(zoning), byId: byId };
    return _zm;
  };
  var QUALITY = { exact: '일치', name: '상품명', gender: '상품명·성별', partial: '부분', fuzzy: '유사' };
  V.qualityLabel = function (q) { return QUALITY[q] || q || ''; };
  /* 상품명 → { zone, quality, label, exclusive, brandTag } / 없으면 null */
  V.zoningOf = function (name, gender) {
    var zm = V.zoningMatcher();
    if (!zm || !name) return null;
    var r = zm.matcher.match(name, gender || '');
    if (!r) return null;
    var z = zm.byId[r.zone];
    return {
      zone: r.zone, quality: r.quality || 'name',
      label: (z && (z.label || z.name)) || r.label || r.zone,
      exclusive: !!(z && z.exclusive), brandTag: (z && z.brandTag) || ''
    };
  };

  /* 재고 적합도 — 표시 우선순위에 반영 (-1 ~ +1). 재고 미입력은 0 */
  V.stockFit = function (m) {
    if (!m || m.stock == null) return 0;
    var c = m.cover;
    if (m.stock <= 0) return -0.6;
    if (c == null) return 0.1;
    if (c < 1) return 1;
    if (c < 2) return 0.8;
    if (c < 4) return 0.4;
    if (c < 8) return 0.1;
    return -1;
  };
  V.stockLabel = function (m) {
    if (!m || m.stock == null) return '재고 미입력';
    if (m.stock <= 0) return '결품(0개)';
    if (m.cover == null) return '재고 ' + MS.num(m.stock) + '개';
    if (m.cover < 2) return '재고 ' + MS.num(m.stock) + '개 · 결품 임박(' + m.cover.toFixed(1) + '주)';
    if (m.cover < 4) return '재고 ' + MS.num(m.stock) + '개 · 부족(' + m.cover.toFixed(1) + '주)';
    if (m.cover >= 8) return '재고 ' + MS.num(m.stock) + '개 · 과다(' + m.cover.toFixed(1) + '주)';
    return '재고 ' + MS.num(m.stock) + '개 · ' + m.cover.toFixed(1) + '주';
  };

  /* 기본 원칙 — 무신사스탠다드 VMD 운영 기준을 매장용으로 정리 */
  V.defaultRules = function () {
    return [
      { id: 'vp-hero', text: 'VP(입구)에는 시즌 HERO만 최대 6개 — 신상·테마를 앞에서 결정', on: true, value: 6 },
      { id: 'tier-first', text: 'B200 등급 우선 배치: HERO → HERO SUB → 핵심 → RANK → ORDER', on: true, value: 0 },
      { id: 'stock-risk', text: '재고 2주 미만 + 판매 상위 상품은 전면 유지(회전·결품 방지)', on: true, value: 2 },
      { id: 'stock-over', text: '재고 8주 이상 상품은 후면·하단으로 내리고 교체 후보로 표시', on: true, value: 8 },
      { id: 'vp-fixed', text: 'VP는 조닝맵 고정 레이아웃을 유지하고 추천 배치에서 제외', on: true, value: 0 },
      { id: 'new-front', text: '당주 입고(신상)는 VP·포커스 존에 우선 배치', on: true, value: 0 },
      { id: 'slow-back', text: '4주 판매 3개 이하 상품은 후면·오더로 내림', on: true, value: 3 },
      { id: 'copurchase', text: '동반구매 상위 조합은 인접 존에 붙여 레이어드 제안', on: true, value: 0 },
      { id: 'color-block', text: '존별 컬러는 3색 이내로 블록화', on: true, value: 3 },
      { id: 'gender-cap', text: '남/여 집기 비중(118:100)에 맞춰 존 용량 유지', on: true, value: 0 }
    ];
  };

  V.defaultState = function (vmData) {
    var zoning = global.SEONGSUIRO_ZONING;
    var zmeta = {};
    ((zoning && zoning.zones) || []).forEach(function (z) { zmeta[z.id] = z; });
    var zones = (vmData && vmData.zones ? vmData.zones : []).map(function (z) {
      /* 성별·전용 여부 같은 존 성격은 조닝맵을 따른다 (VM 데이터에 묻힌 오기 방지) */
      var m = zmeta[z.id] || {};
      return {
        id: z.id, name: z.name,
        label: MS.Zoning ? MS.Zoning.label(z) : z.name,
        code: MS.Zoning ? MS.Zoning.code(z) : '',
        gender: m.gender || z.gender, cats: z.cats.slice(), cap: z.cap, kind: z.kind,
        note: z.note || '', fixed: z.fixed != null ? !!z.fixed : z.kind === 'vp', on: true
      };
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

  /* 업로드로 추가·갱신된 품번 (재고·입고 파일) — localStorage 에 남겨 새로고침해도 유지 */
  V.UPLOAD_KEY = 'seongsuiro.vm.uploads.v1';
  V.uploadKey = function () {
    return MS.storeKey ? MS.storeKey(V.UPLOAD_KEY) : V.UPLOAD_KEY;
  };
  V.uploadedItems = function () {
    try {
      if (typeof localStorage === 'undefined') return [];
      return JSON.parse(localStorage.getItem(V.uploadKey()) || '[]');
    } catch (e) { return []; }
  };
  V.saveUploaded = function (list) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(V.uploadKey(), JSON.stringify(list || []));
    } catch (e) {}
  };
  /* 기본 VM 아이템 + 업로드 아이템 병합 (업로드는 해당 필드만 덮어쓴다) */
  V.allItems = function (base) {
    var by = {};
    (base || []).forEach(function (it) { by[it.code] = Object.assign(by[it.code] || {}, it); });
    V.uploadedItems().forEach(function (it) { by[it.code] = Object.assign(by[it.code] || {}, it); });
    return Object.keys(by).map(function (k) { return by[k]; });
  };

  /* 아이템 지표 결합 — 판매 스타일 전체 + B200/재고/입고 정보 */
  V.buildMetrics = function (a, vmItems) {
    var vmByCode = {};
    (vmItems || []).forEach(function (it) {
      vmByCode[it.code] = Object.assign(vmByCode[it.code] || {}, it);
    });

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
      var cover = stock > 0 ? stock / weekly : (stock === 0 ? 0 : null);
      var score = 0.42 * (s.qty / maxQty) + 0.22 * (Math.abs(s.revenue) / maxRev) +
        0.12 * (s.receipts / Math.max(1, maxQty)) +
        (it.sellThrough != null ? 0.10 * Math.min(1, it.sellThrough) : 0) +
        (1.60 - V.tierRank(tier) * 0.30);
      var fit = V.stockFit({ stock: stock, cover: cover });
      score += 0.10 * fit;
      if (it.inQty) score += 0.10;
      if (s.qty <= 3) score -= 0.45;

      list.push({
        code: code, name: it.name || s.name, category: s.category,
        gender: genderKey(it.gender || s.gender), genderRaw: it.gender || '',
        item: it.item || '', season: it.season || '', price: it.price || 0,
        tier: tier, storeType: it.storeType || '',
        zoning: V.zoningOf(it.name || s.name, genderKey(it.gender || s.gender)),
        qty: s.qty, revenue: s.revenue, receipts: s.receipts,
        stock: it.stock != null ? it.stock : null, s2w: s2w, cover: cover, stockFit: fit,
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

  /* VP 고정 레이아웃 — 조닝맵의 VP 상품을 VP 존에 고정한다.
     returns { pinned:{code:planRow}, blocked:{code:1}, matched:{zoneId:n}, over:n, zones:[id] } */
  V.vpLayout = function (state, metrics) {
    var zoning = global.SEONGSUIRO_ZONING;
    var Z = MS.Zoning;
    var out = { pinned: {}, blocked: {}, matched: {}, over: 0, zones: [] };
    if (!zoning || !Z) return out;
    var vmFixed = {};
    state.zones.forEach(function (z) { if (z.fixed) vmFixed[z.id] = z; });
    var fixed = (zoning.zones || []).filter(function (z) { return z.fixed && vmFixed[z.id]; });
    out.zones = fixed.map(function (z) { return z.id; });
    if (!fixed.length) return out;
    var sets = {};
    fixed.forEach(function (z) {
      var set = {};
      (z.products || []).forEach(function (p) { set[Z.norm(p)] = p; });
      sets[z.id] = set;
    });
    var byZone = {};
    metrics.forEach(function (m) {
      var k = Z.norm(Z.split(m.name).name);
      for (var zi = 0; zi < fixed.length; zi++) {
        var zid = fixed[zi].id;
        if (sets[zid][k]) {
          (byZone[zid] = byZone[zid] || []).push({ m: m, product: sets[zid][k] });
          return;
        }
      }
    });
    Object.keys(byZone).forEach(function (zid) {
      var arr = byZone[zid].sort(function (a, b) {
        var d = V.tierRank(a.m.tier) - V.tierRank(b.m.tier);
        return d !== 0 ? d : b.m.score - a.m.score;
      });
      var cap = (vmFixed[zid].cap || 6);
      arr.forEach(function (o, i) {
        if (i < cap) {
          out.pinned[o.m.code] = {
            zone: zid, tier: o.m.tier, pinned: true, vpFixed: true,
            rank: i + 1, vpProduct: o.product
          };
          out.matched[zid] = (out.matched[zid] || 0) + 1;
        } else {
          out.blocked[o.m.code] = 1;
          out.over++;
        }
      });
    });
    return out;
  };

  /* 계획 생성 — 중요도 순으로 한 번에 배치 (존 점수 = 적합도 - 채움률) */
  V.generate = function (state, a, vmItems) {
    var metrics = V.buildMetrics(a, vmItems);
    var zoningData = global.SEONGSUIRO_ZONING;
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

    var zOn = {};
    zones.forEach(function (z) { zOn[z.id] = z; });

    /* 존 성격(전용 존 등)은 조닝맵에서 온다 — VM 존 데이터에는 없다 */
    var zmeta = {};
    ((zoningData && zoningData.zones) || []).forEach(function (z) { zmeta[z.id] = z; });
    function exclusiveZone(z) { return !!(z && zmeta[z.id] && zmeta[z.id].exclusive); }

    /* 조닝맵 상품명으로 정해진 존 — 나중에 올 그 존 상품의 자리를 비워 둔다 */
    var reserve = {};
    metrics.forEach(function (m) {
      if (m.zoning && m.zoning.zone && zOn[m.zoning.zone]) {
        reserve[m.zoning.zone] = (reserve[m.zoning.zone] || 0) + 1;
      }
    });

    function capacity(z) { return z.kind === 'vp' ? Math.min(z.cap, maxVp) : z.cap; }
    function genderOk(z, item) { return z.gender === '공용' || z.gender === item.gender; }
    function hasRoom(z, item) {
      if (z.on === false || z.fixed) return false;
      if (fill[z.id] >= capacity(z)) return false;
      return genderOk(z, item);
    }
    /* 조닝맵 일치 — 카테고리가 달라도 조닝맵이 그 존이라고 하면 그 존으로 */
    function fitsInMap(item, z) { return hasRoom(z, item); }
    /* 조닝맵에 없는 상품 — 카테고리 기준. 브랜드·컬래버 전용 존과 조닝맵 상품의 자리는 비워 둔다 */
    function fits(item, z) {
      if (!hasRoom(z, item)) return false;
      if (exclusiveZone(z)) return false;
      if (fill[z.id] + (reserve[z.id] || 0) >= capacity(z)) return false;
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
    var vp = { pinned: {}, blocked: {}, over: 0, zones: [] };
    var vpFixedRule = rules['vp-fixed'];
    if (!vpFixedRule || vpFixedRule.on) vp = V.vpLayout(state, metrics);
    Object.keys(vp.pinned).forEach(function (c) { plan[c] = vp.pinned[c]; });

    metrics.forEach(function (it) {
      var zres = it.zoning;
      if (zres && zres.zone && reserve[zres.zone]) reserve[zres.zone]--;
      if (plan[it.code] || vp.blocked[it.code]) return;   // VP 고정(또는 고정 목록 초과)
      if (slow && it.qty <= slow) return;       // 판매 부진은 제외(오더/후면)

      /* 1) 조닝맵 상품 목록에 있는 상품은 그 존으로 */
      if (zres && zres.zone) {
        var zc = zOn[zres.zone];
        if (zc && fitsInMap(it, zc)) {
          plan[it.code] = {
            zone: zc.id, tier: it.tier, pinned: false, rank: fill[zc.id] + 1,
            zoning: zres
          };
          fill[zc.id]++;
          return;
        }
        /* 브랜드·컬래버 전용 존이 꽉 찼으면 다른 존으로 돌리지 않는다 */
        if (zc && exclusiveZone(zc) && genderOk(zc, it)) return;
      }

      /* 2) 조닝맵에 없거나 그 존이 꽉 찼으면 — 카테고리 기준 (전용 존 제외) */
      var best = null, bestScore = -1e9;
      zones.forEach(function (z, zi) {
        if (!fits(it, z)) return;
        var sc = zoneScore(it, z, zi);
        if (sc > bestScore) { bestScore = sc; best = z; }
      });
      if (!best) return;
      plan[it.code] = {
        zone: best.id, tier: it.tier, pinned: false, rank: fill[best.id] + 1,
        zoning: zres || null, zoningElsewhere: zres ? zres.zone : null
      };
      fill[best.id]++;
    });

    var byCode = {};
    metrics.forEach(function (m) { byCode[m.code] = m; });
    return { plan: plan, metrics: byCode, list: metrics, fill: fill, vp: vp };
  };

  /* 근거 문장 */
  V.reasons = function (m, zone, state) {
    var out = [];
    if (m.tier && m.tier !== 'ORDER') out.push('B200 ' + m.tier);
    if (m.zoning && m.zoning.zone && zone && zone.id && zone.id !== m.zoning.zone) {
      out.push('조닝맵 ' + m.zoning.label + ' → 자리 부족');
    }
    if (m.stock != null && m.stock <= 0) out.push('결품 — 입고·실사 확인');
    else if (m.cover != null && m.cover < 2) out.push('회전 우선');
    else if (m.cover != null && m.cover >= 8) out.push('교체 후보');
    if (m.qty) out.push('4주 ' + MS.num(m.qty) + '개');
    if (m.inQty) out.push((m.inDate ? MS.labelShort(m.inDate) : '당주') + ' 입고 ' + MS.num(m.inQty) + '개');
    if (m.sellThrough != null) out.push('소진율 ' + Math.round(m.sellThrough * 100) + '%');
    return out;
  };

  /* 전개 위치 (도면 기준) */
  V.placeOf = function (m, zoneId) {
    if (!MS.Floorplan) return '';
    var fp = MS.Floorplan.plan(m, zoneId, m.rank);
    return fp ? fp.place : '';
  };

  /* 계획 → 표 */
  V.toMatrix = function (state, plan, metrics, withReason) {
    var zmap = {};
    state.zones.forEach(function (z) { zmap[z.id] = z; });
    var rows = [['존', '조닝맵', '등급', '순위', '품번', '품명', '성별', '아이템', '4주판매', '재고', '입고', '전개 위치(도면)', '근거']];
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
      var zlabel = MS.Zoning ? MS.Zoning.label(z) : z.name;
      rows.push([
        zlabel, (m.zoning && m.zoning.label) || '미매칭', p.tier || m.tier || '', p.rank || '', code, m.name || '',
        m.gender || '', m.item || '', m.qty || 0, m.stock != null ? m.stock : '',
        m.inQty || 0, MS.Floorplan ? V.placeOf(m, p.zone) : '',
        withReason ? (V.reasons(m, z, state) || []).join(' · ') : ''
      ]);
    });
    return rows;
  };
})(typeof window !== 'undefined' ? window : globalThis);
