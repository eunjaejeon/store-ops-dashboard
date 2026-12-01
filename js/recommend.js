/* =====================================================================
   레이아웃 · 진열 추천 생성기 (순수 로직)
   분석 결과(a)를 받아 매장 진열 제안 카드를 만든다.
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};

  var ZONE = {
    '아우터': '입구 전면 아우터 존',
    '니트·가디건': '중앙 테이블',
    '스웻·후드': '중앙 테이블',
    '셔츠·블라우스': '중앙 테이블',
    '티셔츠': '중앙 테이블',
    '팬츠': '후면 팬츠 존',
    '데님': '후면 데님 존',
    '원피스·스커트': '우먼 존',
    '이너웨어': '피팅룸 앞',
    '양말·삭스': '계산대 앞',
    '액세서리': '계산대·입구 소품',
    '슈즈': '입구 우측',
    '홈': '후면 홈 존',
    '뷰티': '계산대 앞'
  };

  function zoneOf(c) { return ZONE[c] || c; }

  function short(name) {
    var s = String(name || '');
    s = s.replace(/\s*\([^)]*colors?\)/gi, '');
    s = s.replace(/\s*\[[^\]]*\]/g, function (m) { return m; });
    return s.trim();
  }

  function shortWithColor(name) {
    var s = String(name || '').replace(/\s*\([^)]*colors?\)/gi, '').trim();
    return s;
  }

  MS.buildRecommendations = function (a) {
    var recs = [];
    var kpi = a.kpi;
    var catShare = {};
    a.category.forEach(function (c) { catShare[c.name] = c.share; });

    var projName = function (si) { return short(a.styleNames[si]); };
    var projFull = function (si) { return shortWithColor(a.styleNames[si]); };

    /* 1) 카테고리 동반구매 → 인접 진열 */
    var catPairs = (a.basket.catPairs || []).filter(function (p) {
      return p.lift >= 1.05 && p.count >= 60;
    }).slice(0, 2);

    catPairs.forEach(function (p, i) {
      var rate = p.count / (a.basket.receipts || 1);
      recs.push({
        kind: 'adjacency',
        tag: p.lift >= 1.25 ? '강한 조합' : '인접 진열',
        tone: p.lift >= 1.25 ? 'green' : 'blue',
        title: p.a + ' ↔ ' + p.b,
        body: '같은 영수증에서 ' + MS.num(p.count) + '건 함께 구매(전체의 ' + MS.pct(rate) + '). ' +
          zoneOf(p.a) + MS.josa(zoneOf(p.a), '과와') + ' ' + zoneOf(p.b) + ' 경계에 교차 진열을 만들고, 두 카테고리를 한 세트로 스타일링한 마네킹을 세우세요.',
        why: '기대 대비 ' + MS.liftText(p.lift) + ' · 동반구매 ' + MS.num(p.count) + '건'
      });
    });

    /* 2) 상품 세트 — 서로 다른 카테고리, 동반구매가 잦은 실제 상품 */
    var setPair = null;
    (a.basket.topPairs || []).some(function (p) {
      var ca = a.styleCats[p.a], cb = a.styleCats[p.b];
      if (!ca || !cb) return false;
      if (ca === cb) return false;
      if (p.count < 5) return false;
      if (a.styleNames[p.a] === a.styleNames[p.b]) return false;
      setPair = p;
      return true;
    });
    if (setPair) {
      recs.push({
        kind: 'set',
        tag: '세트 진열',
        tone: 'dark',
        accent: true,
        title: projName(setPair.a) + ' + ' + projName(setPair.b),
        body: '두 상품이 한 영수증에 ' + setPair.count + '번 함께 담겼습니다(기대 대비 ' + MS.liftText(setPair.lift) + '). ' +
          '마네킹·테이블 탑에 이 조합을 그대로 걸어 두면 고객이 같은 조합으로 구매할 확률이 높습니다.',
        why: a.styleCats[setPair.a] + ' · ' + a.styleCats[setPair.b] + ' 교차 세트'
      });
    }

    /* 3) 부속 상품 → 계산대 앞 임펄스 진열 */
    var impulseCats = { '양말·삭스': 1, '액세서리': 1 };
    var impulse = null;
    (a.basket.topPairs || []).some(function (p) {
      var ca = a.styleCats[p.a], cb = a.styleCats[p.b];
      if (!ca || !cb || ca === cb) return false;
      var one = impulseCats[ca] ? ca : impulseCats[cb] ? cb : null;
      if (!one || p.count < 4) return false;
      impulse = { pair: p, small: one, zone: zoneOf(one) };
      return true;
    });
    if (impulse) {
      var otherSi = a.styleCats[impulse.pair.a] === impulse.small ? impulse.pair.b : impulse.pair.a;
      recs.push({
        kind: 'impulse',
        tag: '부속 크로스셀',
        tone: 'amber',
        title: impulse.small + ' 크로스셀',
        body: '주력 상품 ' + projName(otherSi) + ' — ' + impulse.small + MS.josa(impulse.small, '이가') + ' 같은 영수증에 ' + impulse.pair.count + '건 함께 담겼습니다. ' +
          impulse.zone + ' 진열을 ' + impulse.small + MS.josa(impulse.small, '으로로') + ' 채우고, 계산 직전에 한 번 더 제안하세요.',
        why: '동반구매 ' + impulse.pair.count + '건 · 기대 대비 ' + MS.liftText(impulse.pair.lift)
      });
    }

    /* 4) 시간대 — 카테고리별 피크 시간 */
    var buckets = a.hourBuckets || [];
    var hourCat = a.hourCategory || [];
    if (hourCat.length && buckets.length) {
      // 피크(18–20시) 비중이 가장 높은 카테고리와, 오픈(11–13시) 비중이 가장 높은 카테고리
      var peakIdx = 2, openIdx = 0;
      var bestPeak = null, bestOpen = null;
      hourCat.forEach(function (row) {
        var peakShare = row.shares[peakIdx] || 0;
        var openShare = row.shares[openIdx] || 0;
        if (!bestPeak || peakShare > bestPeak.share) bestPeak = { row: row, share: peakShare };
        if (!bestOpen || openShare > bestOpen.share) bestOpen = { row: row, share: openShare };
      });
      if (bestPeak) {
        var pb = buckets[peakIdx];
        var peakLabel = pb.label + '(' + pb.range[0] + '–' + pb.range[1] + '시)';
        recs.push({
          kind: 'hour',
          tag: '시간대 진열',
          tone: 'blue',
          title: peakLabel + '에는 ' + bestPeak.row.category,
          body: bestPeak.row.category + ' 매출의 ' + MS.pct(bestPeak.share) + '가 ' + peakLabel + '에 발생합니다. ' +
            '피크 전에 중앙 테이블 탑과 마네킹을 ' + bestPeak.row.category + MS.josa(bestPeak.row.category, '으로로') + ' 교체하고, 인원도 이 시간대에 맞춰 배치하세요.',
          why: peakLabel + ' 구성비 ' + MS.pct(bestPeak.share)
        });
      }
      if (bestOpen) {
        var ob = buckets[openIdx];
        var openLabel = ob.label + '(' + ob.range[0] + '–' + ob.range[1] + '시)';
        recs.push({
          kind: 'hour',
          tag: '오픈 진열',
          tone: 'blue',
          title: openLabel + '에는 ' + bestOpen.row.category,
          body: bestOpen.row.category + MS.josa(bestOpen.row.category, '은는') + ' ' + openLabel + ' 비중이 ' + MS.pct(bestOpen.share) + '로 높습니다. ' +
            '오픈 준비 시 입구 첫 진열과 계산대 옆을 ' + bestOpen.row.category + MS.josa(bestOpen.row.category, '으로로') + ' 정리해 두면 초반 방문 고객 대응이 빨라집니다.',
          why: openLabel + ' 구성비 ' + MS.pct(bestOpen.share)
        });
      }
    }

    /* 5) 사이즈 — 전면 배치 */
    var letters = (a.size && a.size.letters) || [];
    var bigShare = 0, theBig = [];
    letters.forEach(function (s) {
      if (s.key === 'M' || s.key === 'L' || s.key === 'XL') { bigShare += s.share; theBig.push(s.key); }
    });
    if (letters.length && bigShare > 0.4) {
      recs.push({
        kind: 'size',
        tag: '사이즈 진열',
        tone: 'green',
        title: 'M·L·XL이 판매의 ' + MS.pct(bigShare),
        body: '가장 많이 나가는 사이즈(' + theBig.join('·') + ')를 집기 전면에, XS·S는 뒤쪽에 배치하세요. ' +
          '재고가 적은 사이즈는 진열을 줄이고 그 자리에 판매 상위 상품 컬러를 추가하는 편이 회전이 좋습니다.',
        why: letters.slice(0, 3).map(function (s) { return s.key + ' ' + MS.pct(s.share, 0); }).join(' · ')
      });
    }

    /* 6) 컬러 — 컬러 블록 */
    var colors = (a.color || []).filter(function (c) { return c.name !== '기타'; }).slice(0, 2);
    if (colors.length) {
      recs.push({
        kind: 'color',
        tag: '컬러 블록',
        tone: 'blue',
        title: colors[0].name + ' 중심 컬러 블록',
        body: colors[0].name + '(' + MS.pct(colors[0].share, 0) + '), ' + colors[1].name + '(' + MS.pct(colors[1].share, 0) + ')이 판매 상위입니다. ' +
          '같은 컬러를 벽면·테이블에 몰아 배치하고, 상위 두 컬러를 앞쪽에 두면 시인성이 좋아집니다.',
        why: '상위 컬러 2종 합계 ' + MS.pct(colors[0].share + colors[1].share, 0)
      });
    }

    /* 7) 앵커 카테고리 */
    if (a.category.length && a.category[0].share >= 0.35) {
      var topCat = a.category[0];
      recs.push({
        kind: 'anchor',
        tag: '앵커 유지',
        tone: 'green',
        title: topCat.name + ' 앵커 유지',
        body: topCat.name + MS.josa(topCat.name, '이가') + ' 매출의 ' + MS.pct(topCat.share, 0) + '를 차지합니다. ' +
          '입구 전면 앵커는 그대로 두고, 안쪽에 니트·팬츠 등 함께 팔리는 카테고리를 이어 붙여 체류 동선을 만드세요.',
        why: '매출 ' + MS.pct(topCat.share, 0) + ' · 판매 ' + MS.num(topCat.qty) + '개'
      });
    }

    // 카드가 6개를 넘으면 우선순위대로 자른다
    var order = { adjacency: 0, set: 1, impulse: 2, size: 3, color: 4, hour: 5, anchor: 6 };
    function rank(k) { return order[k] == null ? 9 : order[k]; }
    recs.sort(function (x, y) { return rank(x.kind) - rank(y.kind); });
    return recs.slice(0, 6);
  };
})(typeof window !== 'undefined' ? window : globalThis);
