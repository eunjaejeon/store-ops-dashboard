/* =====================================================================
   조닝 매칭 — 판매 RAW 상품명 ↔ 조닝맵(월별) 상품 목록
   · 존 표시 이름: 'NEO GRUNGE (M3)', 'CITY LEISURE (VP)'
   · 매칭 단계: 상품명+컬러 완전 일치 → 상품명 일치 → 성별로 후보 압축
               → 부분 포함 → 유사도(바이그램)
   · VP 존은 조닝맵 고정 레이아웃(fixed)으로 표시한다.
   DOM 을 쓰지 않아 Node 테스트에서 그대로 돌릴 수 있다.
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var Z = MS.Zoning = {};

  /* ---------------- 문자열 정규화 ---------------- */
  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/[（(]/g, '(').replace(/[）)]/g, ')')
      .replace(/[·・]/g, '·')
      .replace(/[_~]/g, ' ')
      .replace(/\s+/g, '')
      .replace(/[‐-‒–—―]/g, '-')
      .toLowerCase();
  }
  Z.norm = norm;

  var LEAD_TAG = /^\s*\[([^\]]*)\]\s*/;

  /* '상품명 [컬러]' → { name, color, tags } */
  Z.split = function (raw) {
    var t = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    var tags = [];
    var m;
    while ((m = LEAD_TAG.exec(t)) && t.length - m[0].length >= 4) {
      tags.push(m[1].trim());
      t = t.slice(m[0].length).trim();
    }
    var color = '';
    var c = /\s*\[([^\[\]]{1,24})\]\s*$/.exec(t);
    if (c && c.index >= 2) {
      color = c[1].trim();
      t = t.slice(0, c.index).trim();
    }
    return { name: t, color: color, tags: tags };
  };

  /* ---------------- 존 표시 라벨 ---------------- */
  function codeOf(zone) {
    if (zone.code != null) return zone.code;
    var m = /^([A-Z]{1,2}[0-9]?)\s*:\s*/.exec(zone.name || '');
    return m ? m[1] : '';
  }
  function nameOf(zone) {
    if (zone.label) return zone.label;
    var n = zone.name || '';
    var m = /^([A-Z]{1,2}[0-9]?)\s*:\s*(.+)$/.exec(n);
    return m ? m[2] + ' (' + m[1] + ')' : n;
  }
  Z.label = function (zone) { return zone ? nameOf(zone) : ''; };
  Z.code = function (zone) { return zone ? codeOf(zone) : ''; };

  /* 'NEO GRUNGE (M3)' 에서 코드만 */
  Z.codeOfLabel = function (label) {
    var m = /\(([A-Z]{1,2}[0-9]?)\)\s*$/.exec(label || '');
    return m ? m[1] : '';
  };
  /* 이름만 (코드 제외) */
  Z.nameOfLabel = function (label) {
    return String(label || '').replace(/\s*\([A-Z]{1,2}[0-9]?\)\s*$/, '');
  };

  /* ---------------- 인덱스 ---------------- */
  Z.index = function (zoning) {
    var zones = (zoning && zoning.zones) || [];
    var byName = {}, byKey = {}, products = [];
    zones.forEach(function (z) {
      var list = z.products || [];
      if (!list.length && z.items) {
        list = [];
        z.items.forEach(function (it) { if (list.indexOf(it.name) < 0) list.push(it.name); });
      }
      z._products = list;
      z._items = z.items || [];
      z._label = nameOf(z);
      z._code = codeOf(z);
      /* 상품명만 색인 */
      list.forEach(function (p) {
        var k = norm(p);
        if (!k) return;
        (byName[k] = byName[k] || []).push(z.id);
        products.push({ k: k, z: z.id, raw: p, bg: bigrams(k) });
      });
      /* 상품명+컬러 색인 */
      z._items.forEach(function (it) {
        var k = norm(it.name) + '|' + norm(it.color);
        (byKey[k] = byKey[k] || []).push(z.id);
      });
    });
    Object.keys(byName).forEach(function (k) {
      byName[k] = byName[k].filter(function (v, i, a) { return a.indexOf(v) === i; });
    });
    Object.keys(byKey).forEach(function (k) {
      byKey[k] = byKey[k].filter(function (v, i, a) { return a.indexOf(v) === i; });
    });
    return { zones: zones, byName: byName, byKey: byKey, products: products };
  };

  /* ---------------- 성별 호환 ---------------- */
  function genderOk(zone, gender) {
    if (!gender) return true;
    var g = zone.gender || '공용';
    if (g === '공용' || g === '남녀공용') return true;
    if (g === '남성') return gender !== '우먼';
    if (g === '우먼') return gender === '우먼';
    return true;
  }
  Z.genderOk = genderOk;

  /* ---------------- 바이그램 유사도 ---------------- */
  function bigrams(s) {
    var out = {};
    for (var i = 0; i < s.length - 1; i++) {
      var g = s.substr(i, 2);
      out[g] = (out[g] || 0) + 1;
    }
    return out;
  }
  function diceMaps(A, B, la, lb) {
    var total = la + lb - 2;   // 바이그램 개수 합
    if (total <= 0) return 0;
    var inter = 0, k;
    for (k in A) if (B[k]) inter += A[k] < B[k] ? A[k] : B[k];
    return (2 * inter) / total;
  }
  function dice(a, b) { return diceMaps(bigrams(a), bigrams(b), a.length, b.length); }
  Z.dice = dice;

  /* ---------------- 매처 ---------------- */
  /* 반환: { zone, quality, score }  quality = exact | name | gender | partial | fuzzy | null */
  Z.buildMatcher = function (zoning) {
    var idx = Z.index(zoning);
    var byId = {};
    idx.zones.forEach(function (z) { byId[z.id] = z; });
    var cache = {};

    /* 긴 상품명부터 비교하기 위해 길이 내림차순 */
    var sortedProducts = idx.products.slice().sort(function (a, b) { return b.k.length - a.k.length; });

    function pick(ids, gender) {
      if (!ids || !ids.length) return null;
      if (ids.length === 1) return { id: ids[0], quality: 'x' };
      var ok = ids.filter(function (id) { return genderOk(byId[id], gender); });
      if (ok.length === 1) return { id: ok[0], quality: 'gender' };
      return null; // 모호 — 집계에서 제외
    }

    /* 브랜드·컬래버 전용 존(예: ALESSANDRO · Heliot Emil)은 부분·유사 매칭으로 들어가지 못한다.
       '아비스 후디드 다운 재킷'의 일부만 겹치는 다른 상품이 알렉산드로 조닝으로 가는 것을 막는다.
       상품명이 통째로 같은 경우(일치·상품명)는 같은 상품이므로 허용한다. */
    function brandOk(zone, tags) {
      if (!zone || !zone.exclusive) return true;
      var tag = zone.brandTag || '';
      if (!tag) return false;
      for (var i = 0; i < (tags || []).length; i++) {
        var t = tags[i];
        if (t && (t.indexOf(tag) >= 0 || tag.indexOf(t) >= 0)) return true;
      }
      return false;
    }

    function match(raw, gender) {
      var key = String(raw == null ? '' : raw) + '|' + (gender || '');
      if (cache[key] !== undefined) return cache[key];
      var sp = Z.split(raw);
      var nameK = norm(sp.name);
      var colorK = norm(sp.color);
      var res = null;

      /* 1) 상품명 + 컬러 완전 일치 */
      if (nameK && colorK && idx.byKey[nameK + '|' + colorK]) {
        var p1 = pick(idx.byKey[nameK + '|' + colorK], gender);
        if (p1) res = { zone: p1.id, quality: 'exact', score: 1 };
      }
      /* 2) 상품명 완전 일치 */
      if (!res && nameK && idx.byName[nameK]) {
        var p2 = pick(idx.byName[nameK], gender);
        if (p2) res = { zone: p2.id, quality: p2.quality === 'gender' ? 'gender' : 'name', score: 0.97 };
      }
      /* 3) 부분 포함 — 조닝맵 상품명이 판매 상품명에 통째로 들어 있거나 반대 */
      if (!res && nameK.length >= 6) {
        var cand = {};
        for (var i = 0; i < sortedProducts.length; i++) {
          var p = sortedProducts[i];
          if (p.k.length < 6) continue;
          if (nameK.indexOf(p.k) >= 0 || p.k.indexOf(nameK) >= 0) {
            var zz = byId[p.z];
            if (!genderOk(zz, gender)) continue;
            if (!brandOk(zz, sp.tags)) continue;
            var prev = cand[p.z];
            var sc = Math.min(nameK.length, p.k.length) / Math.max(nameK.length, p.k.length);
            if (!prev || sc > prev.score) cand[p.z] = { score: sc, raw: p.raw };
          }
        }
        var ids = Object.keys(cand);
        if (ids.length === 1) res = { zone: ids[0], quality: 'partial', score: 0.85 + 0.1 * cand[ids[0]].score };
        else if (ids.length > 1) {
          ids.sort(function (a, b) { return cand[b].score - cand[a].score; });
          if (cand[ids[0]].score - cand[ids[1]].score > 0.12) {
            res = { zone: ids[0], quality: 'partial', score: 0.85 + 0.1 * cand[ids[0]].score };
          }
        }
      }
      /* 4) 유사도 — 이름이 조금 다른 경우(오탈자·컬러 표기 차이) */
      if (!res && nameK.length >= 8) {
        var best = {}, bestScore = 0;
        var qbg = bigrams(nameK), qlen = nameK.length;
        var qkeys = Object.keys(qbg);
        for (var j = 0; j < sortedProducts.length; j++) {
          var q = sortedProducts[j];
          if (q.k.length < 8) continue;
          if (Math.abs(q.k.length - qlen) > Math.max(6, qlen * 0.45)) continue;
          /* 빠른 탈락 — 공통 바이그램이 하나도 없으면 유사도 0.86 불가 */
          var shared = false;
          for (var qk = 0; qk < qkeys.length; qk++) {
            if (q.bg[qkeys[qk]]) { shared = true; break; }
          }
          if (!shared) continue;
          var d = diceMaps(qbg, q.bg, qlen, q.k.length);
          if (d < 0.86) continue;
          var z2 = byId[q.z];
          if (!genderOk(z2, gender)) continue;
          if (!brandOk(z2, sp.tags)) continue;
          if (d > bestScore) { best = {}; best[q.z] = d; bestScore = d; }
          else if (d === bestScore) best[q.z] = d;
        }
        var bIds = Object.keys(best);
        if (bIds.length === 1 && bestScore >= 0.9 && !res) {
          res = { zone: bIds[0], quality: 'fuzzy', score: bestScore };
        } else if (bIds.length === 2 && bestScore >= 0.93) {
          /* 두 존에 같은 이름이 있을 때만 성별로 압축 */
          var ok2 = bIds.filter(function (id) { return genderOk(byId[id], gender); });
          if (ok2.length === 1) res = { zone: ok2[0], quality: 'fuzzy', score: bestScore };
        }
      }

      if (res) {
        var zone = byId[res.zone];
        res.label = nameOf(zone);
      }
      cache[key] = res;
      return res;
    }

    function zoneOf(id) { return byId[id]; }

    /* 왜 매칭이 안 됐는지 — 'ambiguous'(두 존 이상) / 'none'(조닝맵에 없음) */
    function explain(raw, gender) {
      var sp = Z.split(raw);
      var k = norm(sp.name);
      var ids = idx.byName[k] || [];
      if (ids.length > 1) {
        var ok = ids.filter(function (id) { return genderOk(byId[id], gender); });
        if (ok.length > 1) return { reason: 'ambiguous', zones: ok };
      }
      if (!ids.length) {
        /* 같은 이름이 없어도 상품명이 통째로 들어간 존이 여럿이면 모호 */
        var hit = {};
        for (var i = 0; i < sortedProducts.length; i++) {
          var p = sortedProducts[i];
          if (p.k.length < 6) continue;
          if (k.indexOf(p.k) >= 0 || p.k.indexOf(k) >= 0) {
            if (genderOk(byId[p.z], gender)) hit[p.z] = 1;
          }
        }
        if (Object.keys(hit).length > 1) return { reason: 'ambiguous', zones: Object.keys(hit) };
      }
      return { reason: 'none', zones: [] };
    }

    return { zones: idx.zones, match: match, explain: explain, zoneOf: zoneOf, count: idx.zones.length, byId: byId };
  };

  /* 고정 VP 존 목록 */
  Z.fixedZones = function (matcher) {
    return (matcher ? matcher.zones : []).filter(function (z) { return z.fixed; });
  };
})(typeof window !== 'undefined' ? window : globalThis);
