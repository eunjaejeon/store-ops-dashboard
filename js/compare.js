/* =====================================================================
   월간 · 주간 · 일일 비교 — MS.Compare
   판매 RAW 누적 데이터셋에서 월·주·일 구간을 골라
   매출·수량·영수증(객수)·객단가·일평균·맨즈/우먼즈·국내/택스프리·
   카테고리·조닝 지표를 나란히 비교한다.
   DOM 을 쓰지 않아 Node 테스트에서 그대로 돌릴 수 있다.
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var C = MS.Compare = {};

  var WD = MS.WEEKDAY || ['일', '월', '화', '수', '목', '금', '토'];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function parse(key) {
    var p = String(key).split('-');
    return { y: +p[0], m: +p[1], d: +p[2] };
  }
  function fmt(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }

  C.addDays = function (key, n) {
    var p = parse(key);
    var t = new Date(p.y, p.m - 1, p.d);
    t.setDate(t.getDate() + n);
    return fmt(t.getFullYear(), t.getMonth() + 1, t.getDate());
  };
  /* 월요일 시작 주차 (기존 주간 분석과 같은 기준) */
  C.weekStartOf = function (key) {
    var p = parse(key);
    var t = new Date(p.y, p.m - 1, p.d);
    t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
    return fmt(t.getFullYear(), t.getMonth() + 1, t.getDate());
  };
  C.dateLabel = function (key) { var p = parse(key); return p.m + '/' + p.d; };
  C.dayLabel = function (key) {
    var p = parse(key);
    return p.m + '/' + p.d + ' (' + WD[new Date(p.y, p.m - 1, p.d).getDay()] + ')';
  };
  C.daysInMonth = function (ym) {
    var p = parse(ym + '-01');
    return new Date(p.y, p.m, 0).getDate();
  };
  C.monthLabel = function (ym) {
    var p = parse(ym + '-01');
    return p.y + '년 ' + p.m + '월';
  };
  C.monthShort = function (ym) { return (+String(ym).slice(5, 7)) + '월'; };

  function rateOf(a, b) {
    if (a == null || b == null) return null;
    if (!a) return null;
    return (b - a) / Math.abs(a);
  }

  C.build = function (ds, opts) {
    opts = opts || {};
    ds = ds || {};
    var days = (ds.days || []).filter(Boolean).slice().sort();
    var rows = ds.rows || [];
    var styles = ds.styles || [];

    /* 조닝 매칭 — 기존 주간 분석과 같은 11월 조닝맵 기준 */
    var matcher = null;
    if (MS.Zoning && opts.zoning) {
      try { matcher = MS.Zoning.buildMatcher(opts.zoning); } catch (e) { matcher = null; }
    }
    var zoneInfo = {};
    if (matcher) {
      matcher.zones.forEach(function (z) {
        var full = MS.Zoning.label(z);
        zoneInfo[z.id] = {
          id: z.id,
          label: MS.Zoning.nameOfLabel ? MS.Zoning.nameOfLabel(full) : full,
          code: MS.Zoning.code(z),
          gender: z.gender || '공용', fixed: !!z.fixed
        };
      });
    }

    var catOf = [], genOf = [], zoneOf = [];
    for (var i = 0; i < styles.length; i++) {
      var nm = styles[i][1], br = styles[i][2];
      var cg = MS.categoryOf(nm, br), gg = MS.genderOf(br, nm);
      catOf.push(cg);
      genOf.push(gg);
      var zid = null;
      if (matcher) {
        var mm = matcher.match(nm, gg);
        zid = mm ? mm.zone : null;
      }
      zoneOf.push(zid);
    }

    /* 날짜별 1회 집계 — 월·주·일 어느 구간이든 여기서 합산한다 */
    var dayStat = {};
    days.forEach(function (d) {
      dayStat[d] = { rev: 0, qty: 0, rc: {}, men: 0, women: 0, etc: 0, cats: {}, zones: {}, tfN: 0, tfY: 0 };
    });
    var tfRows = 0;
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var date = days[row[0]];
      var s = date != null ? dayStat[date] : null;
      if (!s) continue;
      var si = row[3];
      var rev = row[7] || 0, qty = row[5] || 0;
      s.rev += rev;
      s.qty += qty;
      /* 반품 행은 영수증(객수)에서 뺀다 — 기존 KPI·주간 분석과 같은 기준 */
      if (qty >= 0 && rev >= 0 && row[2] != null) s.rc[row[2]] = 1;
      var g = genOf[si];
      if (g === '우먼') s.women += rev;
      else if (g === '맨·공용') s.men += rev;
      else s.etc += rev;
      var c0 = catOf[si];
      if (c0) s.cats[c0] = (s.cats[c0] || 0) + rev;
      var z0 = zoneOf[si];
      if (z0) s.zones[z0] = (s.zones[z0] || 0) + rev;
      var tf = row[9];
      if (tf === 'N') { s.tfN += rev; tfRows++; }
      else if (tf === 'Y') { s.tfY += rev; tfRows++; }
    }

    var cache = {};
    function aggregate(list, key) {
      if (key && cache[key]) return cache[key];
      var o = {
        days: list.length, rev: 0, qty: 0, receipts: 0,
        men: 0, women: 0, etc: 0, cats: {}, zones: {}, matchedRev: 0, tfN: 0, tfY: 0
      };
      for (var k = 0; k < list.length; k++) {
        var st = dayStat[list[k]];
        if (!st) continue;
        o.rev += st.rev; o.qty += st.qty;
        o.receipts += Object.keys(st.rc).length;
        o.men += st.men; o.women += st.women; o.etc += st.etc;
        var ck;
        for (ck in st.cats) {
          if (Object.prototype.hasOwnProperty.call(st.cats, ck)) o.cats[ck] = (o.cats[ck] || 0) + st.cats[ck];
        }
        for (ck in st.zones) {
          if (Object.prototype.hasOwnProperty.call(st.zones, ck)) {
            o.zones[ck] = (o.zones[ck] || 0) + st.zones[ck];
            o.matchedRev += st.zones[ck];
          }
        }
        o.tfN += st.tfN; o.tfY += st.tfY;
      }
      o.atv = o.receipts ? o.rev / o.receipts : 0;
      o.dailyAvg = o.days ? o.rev / o.days : 0;
      if (key) cache[key] = o;
      return o;
    }

    /* ---------------- 월 ---------------- */
    var monthMap = {};
    days.forEach(function (d) {
      var k = d.slice(0, 7);
      (monthMap[k] = monthMap[k] || []).push(d);
    });
    var months = Object.keys(monthMap).sort().map(function (k) {
      var list = monthMap[k];
      var dim = C.daysInMonth(k);
      return {
        key: k,
        label: C.monthLabel(k),
        short: C.monthShort(k),
        days: list,
        dayCount: list.length,
        daysInMonth: dim,
        complete: list.length >= dim,
        first: list[0],
        last: list[list.length - 1],
        range: C.dateLabel(list[0]) + '–' + C.dateLabel(list[list.length - 1]),
        agg: aggregate(list, 'm:' + k)
      };
    });

    /* ---------------- 주 ---------------- */
    var weekMap = {};
    days.forEach(function (d) {
      var k = C.weekStartOf(d);
      (weekMap[k] = weekMap[k] || []).push(d);
    });
    var weeks = Object.keys(weekMap).sort().map(function (k) {
      var list = weekMap[k];
      var end = C.addDays(k, 6);
      var mk = {};
      list.forEach(function (d) { mk[d.slice(0, 7)] = 1; });
      return {
        key: k, start: k, end: end,
        label: C.dateLabel(k) + '주',
        range: C.dateLabel(k) + '–' + C.dateLabel(end),
        days: list, dayCount: list.length, complete: list.length >= 7,
        first: list[0], last: list[list.length - 1],
        months: Object.keys(mk).sort(),
        agg: aggregate(list, 'w:' + k)
      };
    });

    /* ---------------- 일 ---------------- */
    var dayList = days.map(function (d) {
      var p = parse(d);
      return {
        key: d, label: C.dayLabel(d),
        dow: new Date(p.y, p.m - 1, p.d).getDay(),
        month: d.slice(0, 7)
      };
    });

    /* ---------------- 비교 행 ---------------- */
    function metric(label, unit, a, b, group) {
      var hasB = b != null;
      return {
        label: label, unit: unit, group: group || '',
        a: a == null ? 0 : a,
        b: hasB ? b : null,
        delta: hasB ? b - a : null,
        /* 비중은 %p 차이만 의미가 있어 증감률은 두지 않는다 */
        rate: hasB && unit !== 'share' ? rateOf(a, b) : null
      };
    }

    function metricsOf(A, B) {
      var hasB = !!B;
      var bv = function (fn) { return hasB ? fn(B) : null; };
      var list = [];
      list.push(metric('실결제 매출', 'won', A.rev, bv(function (x) { return x.rev; })));
      list.push(metric('판매수량', 'qty', A.qty, bv(function (x) { return x.qty; })));
      list.push(metric('영수증(객수)', 'rc', A.receipts, bv(function (x) { return x.receipts; })));
      list.push(metric('객단가', 'atv', A.atv, bv(function (x) { return x.atv; })));
      /* 하루 비교에서는 일평균 = 그날 매출이라 중복되므로 뺀다 */
      if (A.days !== 1 || (B && B.days !== 1)) {
        list.push(metric('일평균 매출', 'won', A.dailyAvg, bv(function (x) { return x.dailyAvg; })));
      }

      list.push(metric('맨즈 매출', 'won', A.men, bv(function (x) { return x.men; }), '성별 — 비중은 기간 전체 매출 대비'));
      list.push(metric('맨즈 비중', 'share', A.rev ? A.men / A.rev : 0, bv(function (x) { return x.rev ? x.men / x.rev : 0; })));
      list.push(metric('우먼즈 매출', 'won', A.women, bv(function (x) { return x.women; })));
      list.push(metric('우먼즈 비중', 'share', A.rev ? A.women / A.rev : 0, bv(function (x) { return x.rev ? x.women / x.rev : 0; })));

      var ta = A.tfN + A.tfY;
      list.push(metric('국내(N) 매출', 'won', A.tfN, bv(function (x) { return x.tfN; }),
        tfRows ? '국내(Tax-Free N) vs 택스프리(Y) — 비중은 tax-free가 있는 매출 기준' : '국내 vs 택스프리 — 이 데이터에는 tax-free 여부 값이 없습니다'));
      list.push(metric('국내 비중', 'share', ta ? A.tfN / ta : 0, bv(function (x) { return x.tfN + x.tfY ? x.tfN / (x.tfN + x.tfY) : 0; })));
      list.push(metric('택스프리(Y) 매출', 'won', A.tfY, bv(function (x) { return x.tfY; })));
      list.push(metric('택스프리 비중', 'share', ta ? A.tfY / ta : 0, bv(function (x) { return x.tfN + x.tfY ? x.tfY / (x.tfN + x.tfY) : 0; })));
      return list;
    }

    function unionKeys(a, b) {
      var seen = {}, list = [];
      Object.keys(a || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; list.push(k); } });
      Object.keys(b || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; list.push(k); } });
      return list;
    }

    function diffRows(mapA, mapB, infoFn) {
      mapA = mapA || {};
      mapB = mapB || {};
      var keys = unionKeys(mapA, mapB);
      var list = keys.map(function (k) {
        var a = mapA[k] || 0, b = mapB[k] || 0;
        var inf = infoFn ? infoFn(k) : null;
        return {
          key: k,
          label: (inf && inf.label) || k,
          code: (inf && inf.code) || '',
          gender: (inf && inf.gender) || '',
          a: a, b: b, delta: b - a, rate: rateOf(a, b)
        };
      });
      var gross = list.reduce(function (sum, x) { return sum + Math.abs(x.delta); }, 0);
      list.forEach(function (x) { x.contrib = gross ? x.delta / gross : 0; });
      list.sort(function (x, y) { return Math.abs(y.delta) - Math.abs(x.delta); });
      return list;
    }

    function singleRows(map, infoFn, total) {
      map = map || {};
      var list = Object.keys(map).map(function (k) {
        var inf = infoFn ? infoFn(k) : null;
        return {
          key: k,
          label: (inf && inf.label) || k,
          code: (inf && inf.code) || '',
          gender: (inf && inf.gender) || '',
          a: map[k], b: null, delta: null, rate: null,
          share: total ? map[k] / total : 0
        };
      });
      list.sort(function (x, y) { return y.a - x.a; });
      return list;
    }

    function zoneMapOf(agg) {
      var m = {};
      Object.keys(agg.zones).forEach(function (k) { m[k] = agg.zones[k]; });
      var unmatched = agg.rev - agg.matchedRev;
      if (unmatched) m._none = unmatched;
      return m;
    }
    function zoneRowInfo(id) {
      if (id === '_none') return { label: '조닝 미매칭', code: '', gender: '' };
      return zoneInfo[id] || { label: id, code: '', gender: '' };
    }

    function compareOf(A, B) {
      var aggA = A.agg, aggB = B ? B.agg : null;
      var out = {
        single: !B,
        a: { key: A.key, name: A.name, sub: A.sub, days: A.days, partial: !!A.partial, complete: A.complete !== false, agg: aggA },
        b: B ? { key: B.key, name: B.name, sub: B.sub, days: B.days, partial: !!B.partial, complete: B.complete !== false, agg: aggB } : null,
        metrics: metricsOf(aggA, aggB),
        cats: B ? diffRows(aggA.cats, aggB.cats, function (k) { return { label: k }; })
          : singleRows(aggA.cats, function (k) { return { label: k }; }, aggA.rev),
        zones: B ? diffRows(zoneMapOf(aggA), zoneMapOf(aggB), zoneRowInfo)
          : singleRows(zoneMapOf(aggA), zoneRowInfo, aggA.rev),
        hasTaxFree: tfRows > 0,
        matchedShare: { a: aggA.rev ? aggA.matchedRev / aggA.rev : 0, b: aggB && aggB.rev ? aggB.matchedRev / aggB.rev : 0 }
      };
      return out;
    }

    function monthItem(key) {
      var m = months.filter(function (x) { return x.key === key; })[0];
      if (!m) return null;
      return {
        key: m.key, name: m.short,
        sub: m.range + ' · ' + m.dayCount + '일' + (m.complete ? '' : ' (부분)'),
        days: m.dayCount, partial: !m.complete, agg: m.agg
      };
    }
    function weekItem(key) {
      var w = weeks.filter(function (x) { return x.key === key; })[0];
      if (!w) return null;
      return {
        key: w.key, name: w.label,
        sub: w.range + ' · ' + w.dayCount + '일' + (w.complete ? '' : ' (부분)'),
        days: w.dayCount, partial: !w.complete, agg: w.agg
      };
    }
    function dayItem(key) {
      var d = dayList.filter(function (x) { return x.key === key; })[0];
      if (!d) return null;
      return {
        key: d.key, name: d.label, sub: '하루 · ' + d.month.replace('-', '.'),
        days: 1, partial: false, agg: aggregate([d.key], 'd:' + d.key), complete: true
      };
    }

    function defaults() {
      var d = {
        month: { a: null, b: null }, week: { a: null, b: null },
        day: { a: null, b: null }, overlay: { a: null, b: null }
      };
      if (months.length) {
        /* 최근 두 달 — 두 달 다 3일 이상이면 그 둘, 아니면 그냥 최근 두 달 */
        var usable = months.filter(function (m) { return m.dayCount >= 3; });
        var pick = usable.length >= 2 ? usable : months;
        d.month.b = pick[pick.length - 1].key;
        d.month.a = pick.length > 1 ? pick[pick.length - 2].key : pick[0].key;
        d.overlay.b = d.month.b;
        d.overlay.a = pick.length > 1 ? d.month.a : (months.length > 1 ? months[months.length - 2].key : null);
      }
      if (weeks.length) {
        /* 완전한 주차가 둘 이상이면 완전 주차끼리, 아니면 최근 두 주차 */
        var full = weeks.filter(function (w) { return w.complete; });
        var wpick = full.length >= 2 ? full : weeks;
        d.week.b = wpick[wpick.length - 1].key;
        d.week.a = wpick.length > 1 ? wpick[wpick.length - 2].key : wpick[0].key;
      }
      if (dayList.length >= 2) {
        var last = dayList[dayList.length - 1];
        var lastDay = parse(last.key).d;
        d.day.b = last.key;
        d.day.a = null;
        for (var i = dayList.length - 2; i >= 0; i--) {
          var it = dayList[i];
          if (it.month !== last.month && parse(it.key).d === lastDay) { d.day.a = it.key; break; }
        }
        if (!d.day.a) {
          for (var j = dayList.length - 2; j >= 0; j--) {
            if (dayList[j].month !== last.month) { d.day.a = dayList[j].key; break; }
          }
        }
        if (!d.day.a) d.day.a = dayList[dayList.length - 2].key;
      } else if (dayList.length === 1) {
        d.day.a = d.day.b = dayList[0].key;
      }
      return d;
    }

    var api = {
      months: months,
      weeks: weeks,
      days: dayList,
      hasTaxFree: tfRows > 0,
      defaults: defaults,
      month: function (aKey, bKey) {
        var A = monthItem(aKey);
        if (!A) return null;
        var B = bKey && bKey !== aKey ? monthItem(bKey) : null;
        var cmp = compareOf(A, B);
        if (!B) cmp.note = '비교할 다른 달 판매 RAW가 없어 이 달 요약만 보여 줍니다.';
        return cmp;
      },
      week: function (aKey, bKey) {
        var A = weekItem(aKey);
        if (!A) return null;
        var B = bKey && bKey !== aKey ? weekItem(bKey) : null;
        var cmp = compareOf(A, B);
        if (!B) cmp.note = '비교할 다른 주차가 없어 이 주 요약만 보여 줍니다.';
        return cmp;
      },
      date: function (aKey, bKey) {
        var A = dayItem(aKey);
        if (!A) return null;
        var B = bKey && bKey !== aKey ? dayItem(bKey) : null;
        var cmp = compareOf(A, B);
        cmp.dayA = aKey;
        cmp.dayB = B ? bKey : null;
        if (!B) cmp.note = '같은 날짜(또는 다른 날짜를 고르지 않음)라 하루 요약만 보여 줍니다.';
        return cmp;
      },
      /* 두 달 1~31일 일별 매출 — 없는 날짜는 null */
      overlay: function (aKey, bKey) {
        var A = months.filter(function (x) { return x.key === aKey; })[0];
        if (!A) return null;
        var B = months.filter(function (x) { return x.key === bKey; })[0];
        function seriesOf(m) {
          if (!m) return null;
          var dim = C.daysInMonth(m.key);
          var values = [], dates = [], dows = [];
          for (var d = 1; d <= 31; d++) {
            var key = m.key + '-' + pad2(d);
            if (d > dim || !dayStat[key]) {
              values.push(null); dates.push(null); dows.push(null);
            } else {
              values.push(dayStat[key].rev);
              dates.push(key);
              dows.push(WD[new Date(key + 'T00:00:00').getDay()]);
            }
          }
          return { key: m.key, label: m.short, values: values, dates: dates, dows: dows, days: m.dayCount };
        }
        var list = [seriesOf(A)];
        if (B && B.key !== A.key) list.push(seriesOf(B));
        var labels = [];
        for (var d2 = 1; d2 <= 31; d2++) labels.push(String(d2));
        return { labels: labels, series: list };
      },
      aggregateDays: function (list) { return aggregate(list || [], null); }
    };
    return api;
  };
})(typeof window !== 'undefined' ? window : globalThis);
