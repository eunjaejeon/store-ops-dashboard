/* =====================================================================
   매출 · 고객 인사이트 대시보드 UI
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};
  var D = MS.Dashboard = {};

  var PALETTE = ['#111111', '#3f3f3c', '#6d6d68', '#95958f', '#bcbcb5', '#d8d8d1', '#1f4fd8', '#d2292b', '#a9690a', '#1d6b46'];
  var state = { ds: null, a: null, recs: [], charts: {}, dailyMode: 'revenue', topMode: 'qty', tfSeg: 'all',
    origin: 'seed', fileName: null, loadToken: 0 };
  /* 선택한 카테고리 조합 키('아우터|팬츠') — 상세 상품군 패널 */
  var selectedCat = null;
  /* 판매 RAW 브라우저 저장 상태 — none | saving | saved | failed */
  var persist = { status: 'none', savedAt: null };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }

  function chartReady(canvas, key) {
    if (!global.Chart) {
      var wrap = canvas.parentNode;
      if (!wrap.querySelector('.chart-fallback')) {
        wrap.appendChild(el('div', 'chart-fallback', '차트 라이브러리를 불러오지 못했습니다.<br>표 데이터는 아래에서 그대로 확인할 수 있습니다.'));
      }
      return false;
    }
    if (state.charts[key]) { state.charts[key].destroy(); state.charts[key] = null; }
    return true;
  }

  function merge(a, b) {
    Object.keys(b).forEach(function (k) {
      var bv = b[k], av = a[k];
      if (bv && typeof bv === 'object' && !Array.isArray(bv) && av && typeof av === 'object' && !Array.isArray(av)) {
        merge(av, bv);
      } else {
        a[k] = bv;
      }
    });
    return a;
  }

  function baseOpts(extra) {
    var o = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 320 },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#111', padding: 10, cornerRadius: 8, displayColors: false,
          titleFont: { size: 11, weight: '600' }, bodyFont: { size: 12 }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: '#82827c', font: { size: 10.5 }, maxRotation: 0, autoSkipPadding: 12 }, border: { color: '#e4e4df' } },
        y: { grid: { color: '#f0f0ec', drawTicks: false }, ticks: { color: '#82827c', font: { size: 10.5 }, padding: 6 }, border: { display: false } }
      }
    };
    return extra ? merge(o, extra) : o;
  }

  /* ---------------- KPI ---------------- */
  function renderKpi(a) {
    var k = a.kpi;
    var peakHour = a.hourly.reduce(function (m, h) { return h.revenue > m.revenue ? h : m; }, a.hourly[0]);
    var topDay = a.daily.reduce(function (m, d) { return d.revenue > m.revenue ? d : m; }, a.daily[0]);
    var cards = [
      { label: '총 실결제 매출', value: MS.wonShort(k.revenue) + '<small>원</small>', foot: '일평균 ' + MS.wonShort(k.dailyAvg) + '원', dark: true },
      { label: '판매 수량', value: MS.num(k.qty) + '<small>개</small>', foot: '상품 ' + MS.num(k.styles) + '종' },
      { label: '영수증 건수', value: MS.num(k.receipts) + '<small>건</small>', foot: '반품률 ' + MS.pct(k.returnRate) },
      { label: '객단가', value: MS.num(k.atv) + '<small>원</small>', foot: '최고 매출일 ' + (topDay ? MS.labelShort(topDay.date) : '-') },
      { label: '영수증당 품목', value: k.avgLines.toFixed(2) + '<small>개</small>', foot: '2개 이상 ' + MS.pct(k.multiShare, 0) },
      { label: '평균 할인율', value: MS.pct(k.discountRate, 1), foot: '정상가 대비' }
    ];
    var box = $('kpiGrid');
    box.innerHTML = '';
    cards.forEach(function (c) {
      box.appendChild(el('div', 'kpi' + (c.dark ? ' dark' : ''),
        '<div class="label">' + c.label + '</div><div class="value">' + c.value + '</div><div class="foot">' + c.foot + '</div>'));
    });
  }

  /* ---------------- 일별 ---------------- */
  function renderDaily() {
    var c = $('chartDaily');
    if (!chartReady(c, 'daily')) return;
    var a = state.a, mode = state.dailyMode;
    var labels = a.daily.map(function (d) { return MS.labelShort(d.date); });
    var data = a.daily.map(function (d) { return mode === 'revenue' ? d.revenue : mode === 'receipts' ? d.receipts : d.atv; });
    var avg = [];
    var win = 7, sum = 0;
    for (var i = 0; i < data.length; i++) {
      sum += data[i];
      if (i >= win) sum -= data[i - win];
      avg.push(sum / Math.min(i + 1, win));
    }
    var isWon = mode !== 'receipts';
    var bg = a.daily.map(function (d) { return (d.dow === 0 || d.dow === 6) ? '#111111' : '#c9c9c2'; });

    state.charts.daily = new Chart(c, {
      data: {
        labels: labels,
        datasets: [
          { type: 'bar', label: '일별', data: data, backgroundColor: bg, borderRadius: 3, maxBarThickness: 26, order: 2 },
          { type: 'line', label: '7일 평균', data: avg, borderColor: '#d2292b', borderWidth: 1.6, pointRadius: 0, tension: .35, order: 1 }
        ]
      },
      options: baseOpts({
        scales: {
          y: {
            ticks: {
              callback: function (v) { return isWon ? (v >= 10000 ? Math.round(v / 10000) + '만' : v) : v; },
              color: '#82827c', font: { size: 10.5 }
            }
          }
        },
        plugins: {
          tooltip: {
            callbacks: {
              label: function (ctx) {
                var v = ctx.parsed.y;
                return (ctx.dataset.label || '') + ' ' + (mode === 'receipts' ? MS.num(v) + '건' : MS.num(v) + '원');
              }
            }
          }
        }
      })
    });
  }

  /* ---------------- 요일 ---------------- */
  function renderWeekday() {
    var c = $('chartWeekday');
    if (!chartReady(c, 'weekday')) return;
    var a = state.a;
    var order = [1, 2, 3, 4, 5, 6, 0];
    var map = {};
    a.weekday.forEach(function (w) { map[w.dow] = w; });
    var labels = order.map(function (d) { return MS.WEEKDAY[d]; });
    var data = order.map(function (d) { return map[d] ? map[d].avgRevenue : 0; });
    var colors = order.map(function (d) { return (d === 0 || d === 6) ? '#111111' : '#c9c9c2'; });

    state.charts.weekday = new Chart(c, {
      type: 'bar',
      data: { labels: labels, datasets: [{ data: data, backgroundColor: colors, borderRadius: 4, maxBarThickness: 34 }] },
      options: baseOpts({
        scales: {
          y: { ticks: { callback: function (v) { return v ? Math.round(v / 10000) + '만' : 0; } } }
        },
        plugins: {
          tooltip: {
            callbacks: {
              label: function (ctx) {
                var w = map[order[ctx.dataIndex]];
                return ['일평균 ' + MS.num(ctx.parsed.y) + '원', '월 합계 ' + MS.wonShort(w.revenue) + '원', '객단가 ' + MS.num(w.atv) + '원'];
              }
            }
          }
        }
      })
    });
  }

  /* ---------------- 시간대 ---------------- */
  function renderHourly() {
    var c = $('chartHourly');
    if (!chartReady(c, 'hourly')) return;
    var a = state.a;
    var rows = a.hourly.filter(function (h) { return h.revenue !== 0 || h.hour >= 10 && h.hour <= 23; });
    var max = Math.max.apply(null, rows.map(function (h) { return h.revenue; }));
    state.charts.hourly = new Chart(c, {
      type: 'bar',
      data: {
        labels: rows.map(function (h) { return h.hour + '시'; }),
        datasets: [{
          data: rows.map(function (h) { return h.revenue; }),
          backgroundColor: rows.map(function (h) { return h.revenue === max ? '#111111' : '#d5d5ce'; }),
          borderRadius: 3, maxBarThickness: 28
        }]
      },
      options: baseOpts({
        scales: { y: { ticks: { callback: function (v) { return v ? Math.round(v / 10000) + '만' : 0; } } } },
        plugins: {
          tooltip: {
            callbacks: {
              label: function (ctx) {
                var h = rows[ctx.dataIndex];
                return [MS.num(h.revenue) + '원 (' + MS.pct(h.share, 1) + ')', '영수증 ' + MS.num(h.receipts) + '건 · 객단가 ' + MS.num(h.atv) + '원'];
              }
            }
          }
        }
      })
    });
  }

  /* ---------------- 카테고리 ---------------- */
  function renderCategory() {
    var a = state.a;
    var top = a.category.filter(function (c) { return c.revenue > 0; }).slice(0, 7);
    var rest = a.category.slice(7).reduce(function (s, c) { return s + Math.max(0, c.revenue); }, 0);
    var labels = top.map(function (c) { return c.name; });
    var data = top.map(function (c) { return Math.max(0, c.revenue); });
    if (rest > 0) { labels.push('그 외'); data.push(rest); }

    var c = $('chartCategory');
    if (chartReady(c, 'category')) {
      state.charts.category = new Chart(c, {
        type: 'doughnut',
        data: { labels: labels, datasets: [{ data: data, backgroundColor: PALETTE, borderWidth: 0, hoverOffset: 4 }] },
        options: {
          responsive: true, maintainAspectRatio: false, cutout: '62%',
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#111', padding: 10, cornerRadius: 8, displayColors: false,
              callbacks: { label: function (ctx) { return ctx.label + ' ' + MS.pct(ctx.parsed / data.reduce(function (s, v) { return s + v; }, 0)) + ' · ' + MS.wonShort(ctx.parsed); } }
            }
          }
        }
      });
    }
    var lg = $('categoryLegend');
    lg.innerHTML = '';
    top.concat(rest > 0 ? [{ name: '그 외', share: rest / data.reduce(function (s, v) { return s + v; }, 0), revenue: rest }] : []).forEach(function (x, i) {
      lg.appendChild(el('div', 'row',
        '<i class="sw" style="background:' + PALETTE[i] + '"></i><span>' + esc(x.name) + '</span><span class="val">' + MS.pct(x.share, 1) + '</span>' +
        '<div class="bar"><i style="width:' + Math.min(100, x.share * 100 / (top[0] ? top[0].share : 1)) + '%;background:' + PALETTE[i] + '"></i></div>'));
    });
  }

  /* ---------------- 사이즈 / 컬러 / 할인 ---------------- */
  function renderSize() {
    var a = state.a;
    var rows = a.size.letters.slice();
    if (!rows.length) return;
    var c = $('chartSize');
    if (chartReady(c, 'size')) {
      state.charts.size = new Chart(c, {
        type: 'bar',
        data: { labels: rows.map(function (r) { return r.key; }), datasets: [{ data: rows.map(function (r) { return r.qty; }), backgroundColor: '#111', borderRadius: 3, maxBarThickness: 22 }] },
        options: baseOpts({
          indexAxis: 'y',
          scales: {
            x: { beginAtZero: true, grid: { color: '#f2f2ee' }, ticks: { display: false } },
            y: { grid: { display: false }, ticks: { color: '#3a3a38', font: { size: 11, weight: '600' } } }
          },
          plugins: { tooltip: { callbacks: { label: function (ctx) { return MS.num(ctx.parsed.x) + '개 · ' + MS.pct(rows[ctx.dataIndex].share, 1); } } } }
        })
      });
    }
    var w = a.size.waist || [];
    if (w.length) {
      $('sizeNote').textContent = '허리 기준: ' + w.map(function (x) { return x.key + ' ' + MS.pct(x.share, 0); }).join(' · ');
    } else {
      $('sizeNote').textContent = '';
    }
  }

  function renderColor() {
    var a = state.a;
    var rows = a.color.filter(function (c) { return c.name !== '기타'; }).slice(0, 8);
    if (!rows.length) return;
    var c = $('chartColor');
    if (chartReady(c, 'color')) {
      state.charts.color = new Chart(c, {
        type: 'bar',
        data: { labels: rows.map(function (r) { return r.name; }), datasets: [{ data: rows.map(function (r) { return r.qty; }), backgroundColor: '#3f3f3c', borderRadius: 3, maxBarThickness: 22 }] },
        options: baseOpts({
          indexAxis: 'y',
          scales: {
            x: { beginAtZero: true, grid: { color: '#f2f2ee' }, ticks: { display: false } },
            y: { grid: { display: false }, ticks: { color: '#3a3a38', font: { size: 10.5 } } }
          },
          plugins: { tooltip: { callbacks: { label: function (ctx) { return MS.num(ctx.parsed.x) + '개 · ' + MS.pct(rows[ctx.dataIndex].share, 1); } } } }
        })
      });
    }
    $('colorNote').textContent = '상위 2색이 판매의 ' + MS.pct((rows[0].share || 0) + (rows[1] ? rows[1].share : 0), 0);
  }

  function renderDiscount() {
    var a = state.a;
    var rows = a.discount.segments;
    var c = $('chartDiscount');
    if (chartReady(c, 'discount')) {
      state.charts.discount = new Chart(c, {
        type: 'bar',
        data: { labels: rows.map(function (r) { return r.label; }), datasets: [{ data: rows.map(function (r) { return r.share * 100; }), backgroundColor: ['#111111', '#6d6d68', '#95958f', '#bcbcb5', '#d2292b'], borderRadius: 3, maxBarThickness: 34 }] },
        options: baseOpts({
          scales: { y: { ticks: { callback: function (v) { return v + '%'; } } } },
          plugins: { tooltip: { callbacks: { label: function (ctx) { return MS.num(rows[ctx.dataIndex].count) + '건 · ' + MS.wonShort(rows[ctx.dataIndex].revenue) + '원'; } } } }
        })
      });
    }
  }

  /* ---------------- 국내(N) vs 택스프리(Y) 분포 ---------------- */
  function tfNumPct(v) { return MS.pct(v, 1); }

  function tfDistRows(rows, canonical) {
    var list = (rows || []).filter(function (r) { return r.nQty + r.yQty > 0; });
    if (!list.length) return '';
    /* 사이즈는 XS→3XL→FREE 순서를 지켜 눈으로 비교하기 쉽게 하고,
       컬러는 판매량 많은 순으로 보여 준다. */
    var top = canonical
      ? list.slice(0, 8)
      : list.slice().sort(function (a, b) { return (b.nQty + b.yQty) - (a.nQty + a.yQty); }).slice(0, 8);
    var max = 0.0001;
    top.forEach(function (r) { max = Math.max(max, r.nShare, r.yShare); });
    return top.map(function (r) {
      var title = '국내 ' + MS.num(r.nQty) + '개 · 택스프리 ' + MS.num(r.yQty) + '개';
      return '<div class="tf-row" title="' + esc(title) + '">' +
        '<span class="tf-k">' + esc(r.key) + '</span>' +
        '<div class="tf-b">' +
          '<div class="tf-l"><i class="n" style="width:' + (r.nShare / max * 100).toFixed(1) + '%"></i><b>' + tfNumPct(r.nShare) + '</b></div>' +
          '<div class="tf-l"><i class="y" style="width:' + (r.yShare / max * 100).toFixed(1) + '%"></i><b>' + tfNumPct(r.yShare) + '</b></div>' +
        '</div></div>';
    }).join('');
  }

  function renderTaxFree() {
    var box = $('tfSplit');
    if (!box) return;
    var tf = state.a && state.a.taxFree;
    var seg = $('tfSeg'), cap = $('tfCap');
    var sizeBox = $('tfSize'), colorBox = $('tfColor'), insBox = $('tfInsight');

    function syncSeg() {
      if (!seg) return;
      [].forEach.call(seg.children, function (b) {
        var on = b.dataset.tf === state.tfSeg;
        if (b.classList) b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    if (!tf || !tf.available) {
      if (cap) cap.textContent = 'tax-free 여부 값 없음 — 판매 RAW에 ‘tax-free 여부’ 열이 있어야 표시됩니다';
      box.innerHTML = '<p class="empty">이 데이터에는 국내·외국인을 나눌 tax-free 값이 없습니다. 판매 RAW에 ‘tax-free 여부’ 열이 있으면 다시 올렸을 때 자동으로 표시됩니다.</p>';
      if (sizeBox) sizeBox.innerHTML = '';
      if (colorBox) colorBox.innerHTML = '';
      if (insBox) insBox.innerHTML = '';
      syncSeg();
      return;
    }

    var G = tf.groups, order = tf.order || ['all', 'men', 'women'];
    if (!G[state.tfSeg]) state.tfSeg = 'all';
    var A = G.all;
    var miss = tf.missing || { rows: 0, qty: 0 };
    if (cap) {
      cap.textContent = 'Tax-Free N 국내회원 vs Tax-Free Y 외국인 · 판매수량 기준' +
        (miss.rows ? ' · 값 없는 ' + MS.num(miss.rows) + '행(' + MS.num(miss.qty) + '개) 제외' : '');
    }

    var hero =
      '<div class="tf-hero">' +
        '<div class="tf-side n">' +
          '<span class="k">국내 회원 <em>Tax-Free N</em></span>' +
          '<b>' + MS.num(A.qty.n) + '<small>개</small></b>' +
          '<span class="s">매출 ' + MS.wonShort(A.revenue.n) + '원 · 수량 ' + tfNumPct(A.qty.nShare) + '</span>' +
        '</div>' +
        '<div class="tf-vs">vs</div>' +
        '<div class="tf-side y">' +
          '<span class="k">택스프리 외국인 <em>Tax-Free Y</em></span>' +
          '<b>' + MS.num(A.qty.y) + '<small>개</small></b>' +
          '<span class="s">매출 ' + MS.wonShort(A.revenue.y) + '원 · 수량 ' + tfNumPct(A.qty.yShare) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="tf-stack" role="img" aria-label="국내 ' + tfNumPct(A.qty.nShare) + ' 대 택스프리 ' + tfNumPct(A.qty.yShare) + '">' +
        '<i class="n" style="width:' + (A.qty.nShare * 100).toFixed(1) + '%"><span>' + tfNumPct(A.qty.nShare) + '</span></i>' +
        '<i class="y" style="width:' + (A.qty.yShare * 100).toFixed(1) + '%"><span>' + tfNumPct(A.qty.yShare) + '</span></i>' +
      '</div>';

    hero += '<div class="tf-compare">' + order.map(function (k) {
      var s = G[k];
      if (!s) return '';
      var on = k === state.tfSeg;
      return '<button type="button" class="tf-crow' + (on ? ' on' : '') + '" data-tf="' + k + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="tf-crow-k">' + s.label + '</span>' +
        '<span class="tf-crow-bar"><i class="n" style="width:' + (s.qty.nShare * 100).toFixed(1) + '%"></i><i class="y" style="width:' + (s.qty.yShare * 100).toFixed(1) + '%"></i></span>' +
        '<span class="tf-crow-v"><b>국내 ' + tfNumPct(s.qty.nShare) + '</b><b class="y">택스프리 ' + tfNumPct(s.qty.yShare) + '</b></span>' +
      '</button>';
    }).join('') + '</div>';

    box.innerHTML = hero;

    var s = G[state.tfSeg];
    var sizeHtml = tfDistRows(s.sizes, true);
    if (sizeBox) sizeBox.innerHTML = sizeHtml || '<p class="empty">사이즈 데이터가 없습니다.</p>';
    var colorHtml = tfDistRows(s.colors, false);
    if (colorBox) colorBox.innerHTML = colorHtml || '<p class="empty">컬러 데이터가 없습니다.</p>';

    if (insBox) {
      var list = (tf.insights || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
      insBox.innerHTML = list ? '<div class="tf-ins"><b>자동 요약</b><ul>' + list + '</ul></div>' : '';
    }
    syncSeg();
  }

  function renderBasket() {
    var a = state.a;
    var b = a.basket;
    var box = $('basketDist');
    box.innerHTML = '';
    b.distribution.forEach(function (d) {
      box.appendChild(el('div', 'row',
        '<i class="sw" style="background:#111"></i><span>' + d.label + ' 구매</span><span class="val">' + MS.pct(d.share, 1) + '</span>' +
        '<div class="bar"><i style="width:' + (d.share * 100) + '%"></i></div>'));
    });
    $('basketTag').textContent = '영수증 ' + MS.num(b.receipts) + '건 · 평균 ' + b.avgLines.toFixed(2) + '품목';
  }

  function renderPairs() {
    var a = state.a;
    var box = $('pairProducts');
    box.innerHTML = '';
    var pairs = (a.basket.topPairs || []).filter(function (p) {
      return a.styleNames[p.a] !== a.styleNames[p.b];
    }).slice(0, 7);
    if (!pairs.length) box.innerHTML = '<p class="empty">동반구매 조합이 충분하지 않습니다.</p>';
    pairs.forEach(function (p) {
      var na = a.styleNames[p.a], nb = a.styleNames[p.b];
      box.appendChild(el('div', 'pair',
        '<div class="names">' + esc(na) + '<span>+</span>' + esc(nb) + '</div>' +
        '<div class="meta"><b>' + p.count + '건</b>동반율 ' + MS.pct(p.conf || 0, 0) + '</div>'));
    });

    var box2 = $('pairCategories');
    if (!box2) return;
    box2.innerHTML = '';
    var catPairs = (a.basket.catPairs || []);
    /* 데이터가 바뀌었을 때 예전 선택이 남아 있으면 접는다 */
    if (selectedCat && !catPairs.some(function (p) { return catPairKey(p) === selectedCat; })) selectedCat = null;
    catPairs.slice(0, 7).forEach(function (p) {
      var key = catPairKey(p);
      var on = key === selectedCat;
      var rate = p.count / (a.basket.receipts || 1);
      var node = el('button', 'pair pair-btn' + (on ? ' on' : ''),
        '<div class="names">' + esc(p.a) + '<span>+</span>' + esc(p.b) + '</div>' +
        '<div class="meta"><b>' + p.count + '건</b>영수증의 ' + MS.pct(rate, 1) +
        '<i class="chev" aria-hidden="true">' + (on ? '▲' : '▼') + '</i></div>');
      node.type = 'button';
      node.dataset.key = key;
      node.setAttribute('aria-expanded', on ? 'true' : 'false');
      node.setAttribute('aria-controls', 'catPairDetail');
      node.title = on ? '상세 상품군 접기' : '상세 상품군 조합 TOP 30 보기';
      box2.appendChild(node);
    });
    if (!catPairs.length) box2.innerHTML = '<p class="empty">동반구매 조합이 충분하지 않습니다.</p>';

    renderCatDetail();
  }

  /* ---------------- 카테고리 조합 → 상세 상품군 TOP 30 ---------------- */
  function catPairKey(p) { return p.a + '|' + p.b; }

  function pairLine(name, cat, zone) {
    var sub = [cat, zone].filter(Boolean).join(' · ');
    return '<td class="nm">' + esc(name) +
      (sub ? '<span class="sub">' + esc(sub) + '</span>' : '') + '</td>';
  }

  function renderCatDetail() {
    var panel = $('catPairDetail');
    if (!panel) return;
    var a = state.a;
    if (!selectedCat || !a) {
      panel.hidden = true;
      panel.setAttribute('aria-hidden', 'true');
      return;
    }
    var pair = (a.basket.catPairs || []).filter(function (p) { return catPairKey(p) === selectedCat; })[0];
    var rows = ((a.basket.catPairDetails || {})[selectedCat] || []);
    if (!pair) {
      selectedCat = null;
      panel.hidden = true;
      panel.setAttribute('aria-hidden', 'true');
      return;
    }
    var total = ((a.basket.catPairDetailCount || {})[selectedCat] || rows.length);
    var rate = pair.count / (a.basket.receipts || 1);
    $('catDetailTitle').textContent = pair.a + ' + ' + pair.b + ' — 상세 상품군 조합 TOP 30';
    $('catDetailMeta').textContent = '동반 ' + MS.num(pair.count) + '건 · 영수증의 ' + MS.pct(rate, 1) +
      ' · 상품 조합 ' + MS.num(total) + '개' +
      (total > rows.length ? ' (동반 건수 상위 ' + rows.length + '개 표시)' : '');

    var body = $('catDetailBody');
    if (!rows.length) {
      body.innerHTML = '<p class="empty">이 카테고리 조합의 상세 상품 쌍이 없습니다.</p>';
    } else {
      var html = '<div style="overflow:auto"><table class="data pair-detail"><thead><tr>' +
        '<th class="num" style="width:38px">#</th>' +
        '<th>' + esc(pair.a) + '</th>' +
        '<th>' + esc(pair.b) + '</th>' +
        '<th class="num" style="width:64px">동반</th>' +
        '<th class="num" style="width:70px">비중</th>' +
        '</tr></thead><tbody>';
      rows.forEach(function (r, i) {
        html += '<tr>' +
          '<td class="num">' + (i + 1) + '</td>' +
          pairLine(r.a, r.aCat, r.aZone) +
          pairLine(r.b, r.bCat, r.bZone) +
          '<td class="num"><b>' + MS.num(r.count) + '건</b></td>' +
          '<td class="num">' + MS.pct(r.share, 1) + '</td>' +
          '</tr>';
      });
      html += '</tbody></table></div>';
      body.innerHTML = html;
    }
    panel.hidden = false;
    panel.setAttribute('aria-hidden', 'false');
  }

  /* ---------------- 추천 ---------------- */
  function renderRecs() {
    var box = $('recGrid');
    box.innerHTML = '';
    state.recs.forEach(function (r) {
      var node = el('div', 'rec' + (r.accent ? ' accent' : ''));
      node.innerHTML =
        '<div class="top"><span class="tag ' + (r.accent ? 'dark' : r.tone || '') + '">' + esc(r.tag) + '</span></div>' +
        '<h4>' + esc(r.title) + '</h4><p>' + esc(r.body) + '</p>' +
        '<div class="why">근거 · ' + esc(r.why) + '</div>';
      box.appendChild(node);
    });
    $('recCount').textContent = state.recs.length + '개 제안';
  }

  function renderHeat() {
    var a = state.a;
    var t = $('heatTable');
    var buckets = a.hourBuckets;
    var rows = a.hourCategory;
    var html = '<thead><tr><th></th>' + buckets.map(function (b) {
      return '<th>' + b.label + '<br><span style="font-weight:400">' + b.range[0] + '–' + b.range[1] + '시</span></th>';
    }).join('') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      html += '<tr><td class="lab">' + esc(r.category) + '</td>';
      r.shares.forEach(function (s, i) {
        var alpha = Math.min(0.92, 0.06 + s * 1.5);
        var dark = s > 0.34;
        html += '<td style="background:rgba(17,17,17,' + alpha.toFixed(2) + ');color:' + (dark ? '#fff' : '#3a3a38') + '">' + Math.round(s * 100) + '%</td>';
      });
      html += '</tr>';
    });
    html += '</tbody>';
    t.innerHTML = html;
  }

  function renderGender() {
    var a = state.a;
    var box = $('genderLegend');
    box.innerHTML = '';
    a.gender.forEach(function (g) {
      box.appendChild(el('div', 'row',
        '<i class="sw" style="background:#111"></i><span>' + esc(g.name) + '</span><span class="val">' + MS.pct(g.share, 1) + '</span>' +
        '<div class="bar"><i style="width:' + (g.share * 100) + '%"></i></div>'));
    });
    a.brand.forEach(function (b) {
      if (b.share < 0.02) return;
      box.appendChild(el('div', 'row', '<i class="sw" style="background:#c9c9c2"></i><span>' + esc(b.name) + '</span><span class="val">' + MS.pct(b.share, 1) + '</span>'));
    });
  }

  /* ---------------- TOP 상품 ---------------- */
  function renderTop() {
    var a = state.a;
    var rows = a.topStyles.slice(0, 15).slice().sort(function (x, y) {
      return state.topMode === 'qty' ? y.qty - x.qty : y.revenue - x.revenue;
    });
    /* 재고 수량 — VM 데이터(업로드 포함)에서 품번으로 찾는다 */
    var vmItems = (MS.VM && MS.VM.allItems) ? MS.VM.allItems(global.SEONGSUIRO_VM && global.SEONGSUIRO_VM.items) : [];
    var vmBy = {};
    vmItems.forEach(function (it) { vmBy[it.code] = it; });
    var html = '<thead><tr><th class="num">#</th><th>상품</th><th>카테고리</th><th class="num">판매</th><th class="num">매출</th><th class="num">재고</th><th class="num">평균가</th><th class="num">할인</th></tr></thead><tbody>';
    rows.forEach(function (r, i) {
      var it = vmBy[r.code] || {};
      var stock = it.stock != null ? it.stock : null;
      var cover = stock != null ? (it.s2w > 0 ? stock / (it.s2w / 2) : (r.qty > 0 ? stock / (r.qty / 4.3) : null)) : null;
      var st = MS.Weekly && MS.Weekly.stockState ? MS.Weekly.stockState({ stock: stock, cover: cover })
        : { key: stock == null ? 'none' : 'plain', text: stock == null ? '재고 —' : '재고 ' + MS.num(stock) + '개' };
      html += '<tr><td class="num sub">' + (i + 1) + '</td>' +
        '<td><div class="nm">' + esc(r.name) + '</div><div class="sub">' + esc(r.code) + ' · ' + esc(r.gender) + '</div></td>' +
        '<td><span class="tag">' + esc(r.category) + '</span></td>' +
        '<td class="num">' + MS.num(r.qty) + '</td>' +
        '<td class="num">' + MS.wonShort(r.revenue) + '</td>' +
        '<td class="num ' + st.key + '">' + (stock != null ? '<b>' + MS.num(stock) + '개</b>' : '<span class="sub">미입력</span>') + '</td>' +
        '<td class="num">' + MS.num(r.price) + '</td>' +
        '<td class="num">' + (r.discount > 0.005 ? MS.pct(r.discount, 0) : '-') + '</td></tr>';
    });
    html += '</tbody>';
    $('topTable').innerHTML = html;
  }

  /* ---------------- 데이터 배지 ---------------- */
  function renderBadge() {
    var badge = $('dataBadge');
    if (!badge || !state.ds) return;
    var m = state.ds.meta;
    var span = badge.querySelector('span');
    var text;
    if (state.origin === 'upload') {
      var tail = persist.status === 'saved' ? ' · 저장됨'
        : persist.status === 'saving' ? ' · 저장 중…'
        : persist.status === 'failed' ? ' · 저장 안 됨' : '';
      /* 누적 일수를 앞에 두어 며칠치가 쌓였는지 바로 보이게 한다 */
      text = (m.days ? '누적 ' + m.days + '일 · ' : '') +
        (state.fileName || m.source || '업로드 데이터') + ' · ' + MS.num(m.rows) + '행' + tail;
      badge.className = 'badge';
    } else {
      text = (MS.DATA_MODE === 'demo' ? '데모 데이터 · ' : '') +
        MS.labelShort(m.period.from) + '–' + MS.labelShort(m.period.to) + ' · ' + MS.num(m.rows) + '행';
      badge.className = MS.DATA_MODE === 'demo' ? 'badge warn' : 'badge';
    }
    span.textContent = text;
    badge.setAttribute('title', text);
  }

  /* ---------------- 데이터 정보 ---------------- */
  function lastUpload(m) {
    var up = m && m.merge && m.merge.uploads;
    return up && up.length ? up[up.length - 1] : null;
  }

  function renderMeta() {
    var m = state.ds.meta;
    var up = state.origin === 'upload' ? lastUpload(m) : null;
    $('heroMeta').innerHTML =
      '<div><b>' + MS.labelShort(m.period.from) + ' – ' + MS.labelShort(m.period.to) + '</b> (' + m.days + '일' +
        (state.origin === 'upload' ? ' 누적' : '') + ')</div>' +
      '<div>영수증 <b>' + MS.num(m.receipts) + '</b>건 · 상품 <b>' + MS.num(m.styles) + '</b>종</div>' +
      '<div style="opacity:.75">' + esc(m.source) +
        (up && up.file ? ' · 최근 ' + esc(up.file) : '') + '</div>';
    $('heroTitle').textContent = (m.period.from.slice(5, 7) | 0) + '월 매출과 고객 구매 특징';

    renderBadge();

    var list = $('dataList');
    var rows = [
      ['출처', m.source],
      ['기간', m.period.from + ' ~ ' + m.period.to],
      ['행 수', MS.num(m.rows) + '행'],
      ['영수증', MS.num(m.receipts) + '건'],
      ['상품', MS.num(m.styles) + '종'],
      ['반품 행', MS.num(m.refundRows || 0) + '행'],
      ['매출 합계', MS.num(state.a.kpi.revenue) + '원'],
      ['생성', m.generatedAt || '-']
    ];
    if (state.origin === 'upload') {
      var info = m.merge || {};
      if (info.uploads && info.uploads.length) {
        var tail = info.uploads.length > 1 ? ' · 업로드 ' + info.uploads.length + '회' : '';
        rows.push(['누적', m.days + '일 (' + MS.labelShort(m.period.from) + '~' + MS.labelShort(m.period.to) + ')' + tail]);
        if (up) rows.push(['최근 업로드', up.file + (up.at ? ' · ' + up.at : '')]);
        if (info.replaced && info.replaced.length) {
          rows.push(['교체된 날짜', info.replaced.map(MS.labelShort).join(', ') + ' — 기존 행 삭제 후 새 파일로 교체']);
        }
        if (info.baseline) {
          rows.push(['기준 데이터', MS.labelShort(info.baseline.from) + '~' + MS.labelShort(info.baseline.to) +
            ' ' + MS.num(info.baseline.rows) + '행 위에 누적']);
        }
      }
      rows.push(['저장', persist.status === 'saved' ? '브라우저에 저장됨 · ' + (persist.savedAt || '') :
        persist.status === 'saving' ? '저장 중…' : '저장 안 됨 (새로고침 시 기본 데이터)']);
    }
    list.innerHTML = rows.map(function (r) {
      return '<div class="row"><span>' + r[0] + '</span><span>' + esc(r[1]) + '</span></div>';
    }).join('');
  }

  /* ---------------- 전체 렌더 ---------------- */
  D.render = function () {
    var a = state.a;
    renderKpi(a);
    renderDaily();
    renderWeekday();
    renderHourly();
    renderCategory();
    renderSize();
    renderColor();
    renderTaxFree();
    renderDiscount();
    renderBasket();
    renderPairs();
    renderMeta();
    renderHeat();
    renderGender();
    renderTop();
    state.recs = MS.buildRecommendations(a);
    renderRecs();
    if (MS.WeeklyUI && MS.WeeklyUI.render) {
      try { MS.WeeklyUI.render(); } catch (e) { console.error(e); }
    }
    if (MS.CompareUI && MS.CompareUI.render) {
      try { MS.CompareUI.render(); } catch (e) { console.error(e); }
    }
  };

  D.setDataset = function (ds, msg) {
    state.ds = ds;
    state.a = MS.analyze(ds);
    D.render();
    if (msg && MS.toast) MS.toast(msg, 'good');
  };

  D.getDataset = function () { return state.ds; };

  /* ---------------- 브라우저 저장 (IndexedDB) ----------------
     판매 RAW는 2만 행 이상이라 5MB 제한이 있는 localStorage 대신 IndexedDB를 씁니다.
     IndexedDB가 없는 환경(Node·jsdom 테스트 등)에서는 조용히 건너뜁니다. */
  var IDB_NAME = 'seongsuiro-ops';
  var IDB_STORE = 'datasets';
  var IDB_KEY = 'sales_raw';
  var NO_IDB = 'no-indexeddb';
  var idbPromise = null;

  function stamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function idbAvailable() {
    return !!(global.indexedDB && typeof global.indexedDB.open === 'function');
  }

  function idbDb() {
    if (!idbPromise) {
      idbPromise = new Promise(function (resolve, reject) {
        if (!idbAvailable()) { reject(new Error(NO_IDB)); return; }
        var req;
        try { req = global.indexedDB.open(IDB_NAME, 1); } catch (e) { reject(e); return; }
        req.onupgradeneeded = function () {
          var db = req.result;
          if (db.objectStoreNames && !db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        };
        req.onsuccess = function () {
          var db = req.result;
          db.onversionchange = function () { try { db.close(); } catch (e) {} };
          resolve(db);
        };
        req.onerror = function () { reject(req.error || new Error('IndexedDB를 열지 못했습니다.')); };
        req.onblocked = function () { reject(new Error('IndexedDB가 다른 탭에서 사용 중입니다.')); };
      }).catch(function (err) {
        idbPromise = null;
        throw err;
      });
    }
    return idbPromise;
  }

  function idbWrite(mode, run) {
    return idbDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try { tx = db.transaction(IDB_STORE, mode); } catch (e) { reject(e); return; }
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error || new Error('IndexedDB 저장 오류')); };
        tx.onabort = function () { reject(tx.error || new Error('IndexedDB 저장 취소')); };
        try { run(tx.objectStore(IDB_STORE)); } catch (e) { reject(e); }
      });
    });
  }

  function idbRead(getRequest) {
    return idbDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx, req;
        try { tx = db.transaction(IDB_STORE, 'readonly'); req = getRequest(tx.objectStore(IDB_STORE)); } catch (e) { reject(e); return; }
        req.onsuccess = function () { resolve(req.result == null ? null : req.result); };
        req.onerror = function () { reject(req.error || new Error('IndexedDB 읽기 오류')); };
      });
    });
  }

  /* ds 전체(meta 포함)를 'sales_raw' 키로 저장 */
  function saveRaw(ds, fileName, token) {
    return idbWrite('readwrite', function (store) {
      /* 그 사이 새 파일을 올렸으면 오래된 데이터를 덮어쓰지 않는다 */
      if (token != null && token !== state.loadToken) return;
      store.put({ v: 1, savedAt: stamp(), fileName: fileName || ds.meta.source || '', ds: ds }, IDB_KEY);
    });
  }

  function loadRaw() {
    return idbRead(function (store) { return store.get(IDB_KEY); });
  }

  function dropSaved() {
    return idbWrite('readwrite', function (store) { store.delete(IDB_KEY); });
  }

  /* init 시 저장된 판매 RAW 복원 — 그 사이 새 파일을 올렸으면 덮어쓰지 않는다 */
  function restoreSaved() {
    var token = state.loadToken;
    loadRaw().then(function (rec) {
      if (!rec || !rec.ds || !rec.ds.meta || !rec.ds.rows || !rec.ds.rows.length) return;
      if (state.loadToken !== token) return;
      state.origin = 'upload';
      state.fileName = rec.fileName || rec.ds.meta.source || null;
      persist.status = 'saved';
      persist.savedAt = rec.savedAt || null;
      D.setDataset(rec.ds);
      if (MS.toast) MS.toast('저장된 판매 RAW를 불러왔습니다 · 누적 ' + rec.ds.meta.days + '일 · ' + MS.num(rec.ds.meta.rows) + '행', 'good');
    }).catch(function (err) {
      if (err && err.message === NO_IDB) return;
      console.warn('[dashboard] 저장된 판매 RAW 복원 실패', err);
    });
  }

  /* ---------------- 파일 업로드 (날짜별 누적) ---------------- */

  /* 데모 데이터인지 — 데모와 실제 판매 데이터는 절대 섞지 않는다 */
  function isDemoDataset(ds) {
    var m = (ds && ds.meta) || {};
    return /데모/.test(String(m.source || '')) || /데모/.test(String(m.store || ''));
  }

  /* 새 파일을 쌓을 기준 데이터 — 사용자가 올린 데이터(또는 그 누적본)면 그것,
     아직 아무것도 올리지 않았다면 기본/시드 데이터. 단 데모 데이터는 기준에서 뺀다. */
  function mergeBase() {
    var ds = state.ds;
    if (!ds || !ds.rows || !ds.rows.length) return null;
    if (state.origin === 'upload' || (ds.meta && ds.meta.isUserUpload)) return ds;
    if (isDemoDataset(ds)) return null;
    return ds;
  }

  function dayRange(from, to) {
    if (!from) return '';
    if (!to || from === to) return MS.labelShort(from);
    return MS.labelShort(from) + '–' + MS.labelShort(to);
  }

  function mergeMessage(res, base) {
    var m = res.ds.meta;
    var up = lastUpload(m);
    var head = up ? dayRange(up.from, up.to) : dayRange(m.period.from, m.period.to);
    var tail = dayRange(m.period.from, m.period.to) + ' · 누적 ' + m.days + '일 · ' + MS.num(m.rows) + '행';
    if (!base) return head + ' 데이터 적용 완료 · ' + tail;
    if (res.replaced && res.replaced.length) return head + ' 기존 데이터 교체 후 병합 완료 · ' + tail;
    return head + ' 데이터 추가 · ' + tail;
  }

  function readFile(file) {
    var lower = String(file.name || '').toLowerCase();
    if (/\.(xlsx|xls)$/.test(lower)) {
      if (!global.XLSX) return Promise.reject(new Error('엑셀을 읽으려면 xlsx 라이브러리가 필요합니다. CSV로 저장해 올려주세요.'));
      return file.arrayBuffer().then(function (buf) {
        var wb = XLSX.read(new Uint8Array(buf), { cellDates: false, cellNF: false, cellText: false });
        var names = wb.SheetNames.slice();
        names.sort(function (a, b) {
          var pa = /판매|RAW|raw/.test(a) ? 0 : 1;
          var pb = /판매|RAW|raw/.test(b) ? 0 : 1;
          return pa - pb;
        });
        var lastErr = null;
        for (var i = 0; i < names.length; i++) {
          var ws = wb.Sheets[names[i]];
          var matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });
          try {
            return MS.fromMatrix(matrix, { source: file.name + ' · ' + names[i] });
          } catch (e) { lastErr = e; }
        }
        throw lastErr || new Error('시트에서 판매 데이터를 찾지 못했습니다.');
      });
    }
    return file.text().then(function (text) {
      var matrix = MS.parseDelimited(text);
      return MS.fromMatrix(matrix, { source: file.name });
    });
  }

  function handleFiles(files) {
    if (!files || !files.length) return;
    var file = files[0];
    if (MS.toast) MS.toast(file.name + ' 읽는 중…');
    var token = state.loadToken;
    readFile(file).then(function (ds) {
      token = ++state.loadToken;
      var base = mergeBase();
      var res;
      try {
        /* 같은 날짜가 이미 있으면 그 날짜 행을 지우고 새 파일로 교체한 뒤 병합 */
        res = MS.mergeDatasets(base, ds, { file: file.name, at: stamp() });
      } catch (err) {
        console.warn('[dashboard] 데이터 병합 실패 — 이번 파일로 교체합니다', err);
        ds.meta.isUserUpload = true;
        res = { ds: ds, added: ds.days.slice(), replaced: [] };
        base = null;
      }
      state.origin = 'upload';
      state.fileName = file.name;
      persist.status = 'saving';
      persist.savedAt = null;
      D.setDataset(res.ds, mergeMessage(res, base));
      return saveRaw(res.ds, file.name, token);
    }).then(function () {
      if (token !== state.loadToken) return;
      persist.status = 'saved';
      persist.savedAt = stamp();
      renderMeta();
    }).catch(function (err) {
      if (token !== state.loadToken) return;
      if (err && err.message === NO_IDB) {
        persist.status = 'none';
        renderBadge();
        return;
      }
      if (persist.status === 'saving') {
        persist.status = 'failed';
        renderMeta();
        if (MS.toast) MS.toast('판매 RAW를 브라우저에 저장하지 못했습니다 — 새로고침하면 기본 데이터로 돌아갑니다.', 'bad');
        console.warn('[dashboard] 판매 RAW 저장 실패', err);
      } else if (MS.toast) {
        MS.toast('파일을 읽지 못했습니다: ' + err.message, 'bad');
      }
    });
  }

  D.init = function () {
    var seed = global.SEONGSUIRO_SEED;
    if (!seed) {
      document.querySelector('#view-sales').innerHTML = '<div class="loading">판매 시드 데이터(data/sales-seed.js)를 찾을 수 없습니다.</div>';
      return;
    }
    state.ds = MS.fromSeed(seed);
    state.a = MS.analyze(state.ds);
    D.render();

    // 브라우저(IndexedDB)에 저장된 판매 RAW가 있으면 복원
    restoreSaved();

    // 일별 모드
    var seg = $('dailyMode');
    seg.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      [].forEach.call(seg.children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      state.dailyMode = b.dataset.mode;
      $('dailyCap').textContent = state.dailyMode === 'revenue' ? '실결제 금액 / 7일 평균' : state.dailyMode === 'receipts' ? '영수증 건수 / 7일 평균' : '객단가 / 7일 평균';
      renderDaily();
    });

    var tfCard = $('taxFreeCard');
    if (tfCard) {
      tfCard.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-tf]') : null;
        if (!b || !b.dataset.tf || b.dataset.tf === state.tfSeg) return;
        state.tfSeg = b.dataset.tf;
        renderTaxFree();
      });
    }

    var top = $('topMode');
    top.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      [].forEach.call(top.children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      state.topMode = b.dataset.mode;
      renderTop();
    });

    // 카테고리 조합 클릭 → 상세 상품군 TOP 30 패널 (다시 클릭하거나 닫기로 접기)
    var catBox = $('pairCategories');
    if (catBox) {
      catBox.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('button.pair-btn') : null;
        if (!btn) return;
        var key = btn.dataset.key;
        selectedCat = (selectedCat === key) ? null : key;
        renderPairs();
        if (selectedCat) {
          var panel = $('catPairDetail');
          if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    }
    var catClose = $('catDetailClose');
    if (catClose) {
      catClose.addEventListener('click', function () {
        var prev = selectedCat;
        selectedCat = null;
        renderPairs();
        if (prev) {
          var again = document.querySelector('#pairCategories button[data-key="' + prev + '"]');
          if (again && again.focus) again.focus();
        }
      });
    }

    // 업로드
    var drop = $('dropZone');
    var input = $('fileInput');
    drop.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () { handleFiles(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
    });
    drop.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
    });

    $('btnResetData').addEventListener('click', function () {
      state.loadToken++;
      state.origin = 'seed';
      state.fileName = null;
      persist.status = 'none';
      persist.savedAt = null;
      state.ds = MS.fromSeed(seed);
      state.a = MS.analyze(state.ds);
      D.render();
      dropSaved().catch(function (err) {
        if (err && err.message !== NO_IDB) console.warn('[dashboard] 저장된 판매 RAW 삭제 실패', err);
      });
      if (MS.toast) MS.toast('기본 데이터로 복원했습니다.');
    });
  };

  D.state = state;
})(window);
