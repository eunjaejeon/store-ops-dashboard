/* =====================================================================
   도면 기반 전개 추천 — 성수이로점 평면도의 구역별 집기(행잉/폴딩)에 맞춰
   '어느 구역 어느 집기에, 행잉으로 걸지 폴딩으로 깔지'를 고른다.
   데이터는 data/floorplan-data.js (내부) → 없으면 data/demo/floorplan-demo.js.
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var F = MS.Floorplan = {};

  var HANG_CATS = { '아우터': 1, '원피스·스커트': 1 };
  var HEAVY = /다운|패딩|푸퍼|코트|무스탕|시어링|파카|롱|부클/;
  var LIGHT_JACKET = /셔츠 ?재킷|트러커|블루종|바람막이|윈드브레이커|플리스|집업/;
  var FOLD_CATS = { '니트·가디건': 1, '티셔츠': 1, '스웻·후드': 1, '셔츠·블라우스': 1, '팬츠': 1, '데님': 1, '이너웨어': 1 };

  F.data = function () { return global.SEONGSUIRO_FLOORPLAN || null; };

  F.areaOf = function (zoneId) {
    var d = F.data();
    if (!d) return null;
    if (d.zones && d.zones[zoneId]) return zoneId;   // 이미 구역 키(M3 → m3)
    if (!d.areaMap) return null;
    return d.areaMap[zoneId] || null;
  };

  F.zoneInfo = function (areaKey) {
    var d = F.data();
    if (!d || !d.zones) return null;
    return d.zones[areaKey] || null;
  };

  /* ---------- 최신 조닝 도면 (M/W) ---------- */
  F.latest = function () {
    var d = F.data();
    return (d && d.latest) || null;
  };
  F.latestSources = function () {
    var L = F.latest();
    return (L && L.sources) || [];
  };
  F.latestPlans = function () {
    var L = F.latest();
    return (L && L.plans) || {};
  };
  /* 조닝 존 → 최신 조닝 도면 블록 */
  F.blockOf = function (zoneId) {
    var plans = F.latestPlans();
    var keys = ['m', 'w'];
    for (var i = 0; i < keys.length; i++) {
      var plan = plans[keys[i]];
      if (!plan || !plan.blocks) continue;
      for (var j = 0; j < plan.blocks.length; j++) {
        var b = plan.blocks[j];
        if ((b.zoneIds || []).indexOf(zoneId) >= 0) return { planKey: keys[i], plan: plan, block: b };
      }
    }
    return null;
  };
  F.blockInfo = function (zoneId) {
    var hit = F.blockOf(zoneId);
    if (!hit) return null;
    return {
      area: hit.planKey, areaLabel: hit.block.label,
      position: hit.block.position, note: hit.block.note,
      fixtures: hit.block.fixtures, planLabel: hit.plan.label,
      block: hit.block
    };
  };

  function pickFixture(info, type) {
    if (!info || !info.fixtures) return null;
    var fallback = null;
    for (var i = 0; i < info.fixtures.length; i++) {
      var f = info.fixtures[i];
      if (f.type !== type) continue;
      if (f.primary) return f;
      if (!fallback) fallback = f;
    }
    return fallback;
  }

  /* 그 집기로 이 전개(행잉/폴딩/선반/소품)가 가능한가 */
  function supports(f, method) {
    if (!f) return false;
    if (method === '행잉' || method === '폴딩 · 행잉 클립') return !!f.hang;
    if (method === '폴딩') return !!f.fold;
    if (method === '선반') return f.type === 'shelf';
    if (method === '소품') return f.type === 'counter';
    return true;
  }

  function firstFixture(info, pred) {
    if (!info) return null;
    for (var i = 0; i < info.fixtures.length; i++) if (pred(info.fixtures[i])) return info.fixtures[i];
    return null;
  }

  /* item: {name, category, cover, stock, inQty, tier, rank}
     zoneId: 조닝 id. rank: 존 안 순번(1부터) — 앞자리 배분에 쓴다. */
  F.plan = function (item, zoneId, rank) {
    var d = F.data();
    if (!d) return null;
    /* 1순위: 최신 M/W 조닝 도면의 블록 */
    var bi = F.blockInfo(zoneId);
    var areaKey, info;
    if (bi) {
      areaKey = bi.area;
      info = { label: bi.areaLabel, position: bi.position, fixtures: bi.fixtures, note: bi.note };
    } else {
      areaKey = F.areaOf(zoneId);
      info = F.zoneInfo(areaKey);
    }
    /* 매핑에 없는 존은 성별·접두로 가까운 구역을 쓴다 (구역명 미확인 대신) */
    if (!info) {
      var guess = /^w/.test(zoneId) ? 'w1'
        : /^f/.test(zoneId) ? 'w1'
          : /^m/.test(zoneId) ? 'm1'
            : /^acc/.test(zoneId) ? 'pos'
              : /^home/.test(zoneId) ? 'bh' : null;
      if (guess && F.zoneInfo(guess)) { areaKey = guess; info = F.zoneInfo(guess); }
    }
    var areaLabel = info ? info.label : '';
    var cat = (item && item.category) || '';
    var name = (item && item.name) || '';
    var cover = item && item.cover != null ? item.cover : null;
    var hot = (item && item.qty) ? true : false;
    var method, type, place, why, fixture = null;

    /* 1) 카테고리 → 행잉/폴딩 기본값 */
    if (HANG_CATS[cat] || HEAVY.test(name)) {
      method = '행잉';
      if (HEAVY.test(name) || cat === '원피스·스커트') {
        fixture = pickFixture(info, 'wall-hang') || pickFixture(info, 'island-hang');
        type = fixture ? fixture.type : 'wall-hang';
      } else {
        fixture = pickFixture(info, 'island-hang') || pickFixture(info, 'wall-hang');
        type = fixture ? fixture.type : 'island-hang';
      }
    } else if (cat === '액세서리' || cat === '양말·삭스' || cat === '슈즈') {
      method = '소품';
      fixture = pickFixture(info, 'counter');
      type = fixture ? 'counter' : 'counter';
    } else if (cat === '홈' || cat === '뷰티') {
      method = '선반';
      fixture = pickFixture(info, 'shelf');
      type = 'shelf';
    } else if (FOLD_CATS[cat]) {
      method = cat === '데님' ? '폴딩 · 행잉 클립' : '폴딩';
      fixture = pickFixture(info, 'table') || pickFixture(info, 'island-hang') || pickFixture(info, 'shelf');
      type = fixture ? fixture.type : 'island-hang';
    } else {
      method = '폴딩';
      fixture = pickFixture(info, 'table') || pickFixture(info, 'island-hang');
      type = fixture ? fixture.type : 'table';
    }

    /* 존의 대표 집기가 그 전개를 지원하면 대표 집기를 먼저 쓴다 (W1 은 정면 2열이 대표) */
    var primary = firstFixture(info, function (f) { return f.primary; });
    if (primary && supports(primary, method)) {
      fixture = primary;
      type = primary.type;
    }
    /* 맞는 집기가 없으면 대표 집기 → 있는 집기 순으로 대체 */
    if (!fixture) {
      fixture = primary || firstFixture(info, function (f) { return f.hang || f.fold; });
      type = fixture ? fixture.type : 'none';
    }
    var fixtureLabel = fixture ? fixture.label : '';
    var areaName = areaLabel || (areaKey || '해당 구역');

    /* 2) 표시 위치 — 집기 종류에 따라 */
    if (type === 'table') {
      place = areaName + ' 테이블';
      if (method.indexOf('폴딩') >= 0) place += ' 폴딩';
    } else if (type === 'wall-hang') {
      place = areaName + ' 벽면 행잉';
      if (rank === 1) place += ' (입구 쪽 첫 구간)';
      else if (rank != null && rank <= 3) place += ' (앞 구간 ' + rank + '번째)';
    } else if (type === 'island-hang') {
      place = areaName + ' 아일랜드 집기';
      place += method.indexOf('폴딩') >= 0 ? ' 하단 폴딩' : ' 행잉';
      if (rank === 1) place += ' (동선 앞열)';
    } else if (type === 'shelf') {
      place = areaName + ' 선반';
    } else if (type === 'counter') {
      place = areaName + ' 카운터·계산대';
    } else if (type === 'mannequin') {
      place = areaName + ' 마네킹';
    } else {
      place = areaName + ' 집기(도면 집기 미확인)';
    }

    /* 3) 근거 — 재고·판매 상태를 전개 위치에 반영 */
    var bits = [];
    if (info && info.position) bits.push(info.position);
    if (fixtureLabel) bits.push('도면 ' + fixtureLabel);
    if (cover != null) {
      if (cover < 2) bits.push('재고 ' + cover.toFixed(1) + '주 — 앞열·사이즈 확인 우선');
      else if (cover >= 8) bits.push('재고 ' + cover.toFixed(1) + '주 — 후면·하단으로 분산');
      else bits.push('재고 ' + cover.toFixed(1) + '주');
    } else if (item && item.stock) {
      bits.push('재고 ' + MS.num(item.stock) + '개');
    }
    if (item && item.inQty) bits.push('당주 입고 ' + MS.num(item.inQty) + '개 — 입구 쪽 먼저');
    if (method.indexOf('행잉') >= 0 && /다운|코트|패딩|무스탕/.test(name)) bits.push('볼륨 상품은 행잉으로 실루엣 유지');

    why = bits.join(' · ');

    return {
      area: areaKey, areaLabel: areaLabel, place: place, method: method,
      fixtureType: type, fixture: fixtureLabel,
      evidence: fixture ? fixture.evidence : (info ? '' : '도면 구역 미표기'),
      why: why
    };
  };

  /* 존 요약 — 'M3 · 아일랜드 행잉 7기 + 유리면 행잉 3기' */
  F.zoneSummary = function (zoneId) {
    var bi = F.blockInfo(zoneId);
    var info = bi ? { label: bi.areaLabel, fixtures: bi.fixtures } : F.zoneInfo(F.areaOf(zoneId));
    if (!info) return '';
    return info.label + ' · ' + info.fixtures.map(function (f) { return f.label; }).join(' + ');
  };

  /* 행잉/폴딩 가능 여부 */
  F.canHang = function (zoneId) {
    var bi = F.blockInfo(zoneId);
    var info = bi ? { fixtures: bi.fixtures } : F.zoneInfo(F.areaOf(zoneId));
    if (!info) return false;
    return info.fixtures.some(function (f) { return f.hang; });
  };
  F.canFold = function (zoneId) {
    var bi = F.blockInfo(zoneId);
    var info = bi ? { fixtures: bi.fixtures } : F.zoneInfo(F.areaOf(zoneId));
    if (!info) return false;
    return info.fixtures.some(function (f) { return f.fold; });
  };

  /* 최신 조닝 플랜 블록 목록 (화면용) */
  F.latestRows = function (planKey) {
    var plan = F.latestPlans()[planKey];
    if (!plan) return [];
    return (plan.blocks || []).slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  };

  /* 전체 요약 (화면·보고용) */
  F.summaryRows = function () {
    var d = F.data();
    if (!d) return [];
    return Object.keys(d.zones).map(function (k) {
      var z = d.zones[k];
      return {
        key: k, label: z.label, position: z.position, gender: z.gender,
        fixtures: z.fixtures, note: z.note
      };
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
