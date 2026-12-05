/* =====================================================================
   성수이로 STORE OPS — 분석 엔진
   판매 RAW(영수증 단위)를 받아 매출·고객 구매 특징·레이아웃 추천 지표를 계산한다.
   브라우저(전역 MS)와 Node(테스트) 양쪽에서 동작하도록 작성.
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};

  var WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
  MS.WEEKDAY = WEEKDAY;

  var nf = new Intl.NumberFormat('ko-KR');
  MS.num = function (n, d) {
    var v = Number(n) || 0;
    if (d != null) {
      return v.toFixed(d).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
    return nf.format(Math.round(v));
  };
  MS.pct = function (n, d) {
    var v = Number(n) || 0;
    return (v * 100).toFixed(d == null ? 1 : d) + '%';
  };
  MS.wonShort = function (n) {
    var v = Math.abs(Number(n) || 0);
    if (v >= 100000000) return (Math.round(n / 10000000) / 10) + '억';
    if (v >= 10000) return nf.format(Math.round(n / 10000)) + '만';
    return nf.format(Math.round(n || 0));
  };

  MS.labelShort = function (d) {
    if (!d) return '';
    var p = String(d).split('-');
    return (+p[1]) + '/' + (+p[2]);
  };

  MS.liftText = function (l) {
    var v = Number(l) || 0;
    if (v >= 10) return '10배+';
    if (v >= 1) return v.toFixed(2).replace(/0$/, '') + '배';
    return v.toFixed(2) + '배';
  };

  /* 한국어 조사 — 받침 유무로 은/는, 이/가, 을/를, 과/와 를 고른다 */
  MS.josa = function (word, kind) {
    var s = String(word == null ? '' : word);
    var ch = s.charAt(s.length - 1);
    var code = ch.charCodeAt(0);
    var hasFinal = code >= 0xAC00 && code <= 0xD7A3 ? (code - 0xAC00) % 28 !== 0 : false;
    switch (kind) {
      case '은는': return hasFinal ? '은' : '는';
      case '이가': return hasFinal ? '이' : '가';
      case '을를': return hasFinal ? '을' : '를';
      case '과와': return hasFinal ? '과' : '와';
      case '으로로': return hasFinal && (code - 0xAC00) % 28 !== 8 ? '으로' : '로';
      default: return '';
    }
  };

  /* ------------------------------------------------------------------
     1. 카테고리 분류
     ------------------------------------------------------------------ */
  // 순서가 중요: 위에서 먼저 걸리는 규칙이 이긴다.
  var CATEGORY_RULES = [
    [/삭스|양말|스타킹/, '양말·삭스'],
    [/타이즈|드로즈|브라|언더셔츠|캐미솔|런닝|슬립|이너|보정|심리스|브리프/, '이너웨어'],
    [/부츠|스니커즈|슈즈|로퍼|샌들|플랫|힐|뮬|블로퍼|슬리퍼/, '슈즈'],
    [/벨트|가방|쇼퍼백|숄더백|토트백|크로스백|백팩|파우치|지갑|모자|볼캡|비니|버킷햇|머플러|목도리|장갑|머프|스카프|우산|양산|키링|브로치|넥타이|선글라스|안경|시계|쥬얼리|목걸이|네크리스|귀걸이|반지|브레이슬릿|헤어핀|벙어리/, '액세서리'],
    [/데님|청바지|진즈|진\b/, '데님'],
    [/팬츠|바지|치노|슬랙스|레깅스|조거|쇼츠|반바지|트랙|카고/, '팬츠'],
    [/원피스|스커트|드레스|스코츠/, '원피스·스커트'],
    [/재킷|자켓|코트|패딩|다운|블루종|점퍼|파카|아노락|바람막이|윈드브레이커|집업|플리스|베스트|조끼|무스탕|푸퍼|셔켓|후리스|블레이저/, '아우터'],
    [/니트|가디건|스웨터|폴라|모크넥/, '니트·가디건'],
    [/스웨트|맨투맨|후디|후드|트레이닝|저지/, '스웻·후드'],
    [/티셔츠|반팔|긴소매|슬리브|탱크|래글런|피케|크루 넥|카라티/, '티셔츠'],
    [/셔츠|블라우스|옥스포드/, '셔츠·블라우스'],
    [/수건|디퓨저|스프레이|방향|쿠션|침구|커튼|매트|텀블러|컵\b|리유저블|물티슈|얼룩|세제|행거|바스|스툴|트레이|오거나이저|시트|패브릭|홈|프래그런스|캔들/, '홈'],
    [/립|에센스|크림|세럼|로션|마스크|향수|앰플|토너|클렌징|샴푸|컨디셔너|선크림|미스트|파운데이션|섀도|네일|오일|밤\b|스크럽/, '뷰티']
  ];

  MS.categoryOf = function (name, brand) {
    var b = brand || '';
    if (b.indexOf('뷰티') >= 0) return '뷰티';
    if (b.indexOf('홈') >= 0) return '홈';
    var n = (name || '').toLowerCase();
    for (var i = 0; i < CATEGORY_RULES.length; i++) {
      if (CATEGORY_RULES[i][0].test(n)) return CATEGORY_RULES[i][1];
    }
    return '기타';
  };

  MS.genderOf = function (brand, name) {
    var b = brand || '', n = name || '';
    if (b.indexOf('뷰티') >= 0) return '뷰티';
    if (b.indexOf('홈') >= 0) return '홈';
    if (b.indexOf('우먼') >= 0 || n.indexOf('우먼즈') >= 0 || n.indexOf('우먼') >= 0) return '우먼';
    if (b.indexOf('키즈') >= 0) return '키즈';
    return '맨·공용';
  };

  /* 사이즈 정규화 */
  var LETTER = { XXS: 'XS', XS: 'XS', S: 'S', M: 'M', L: 'L', XL: 'XL', XXL: '2XL', '2XL': '2XL', '3XL': '3XL', '4XL': '3XL', FREE: 'FREE', F: 'FREE', OS: 'FREE' };
  MS.sizeOf = function (opt) {
    var o = String(opt == null ? '' : opt).toUpperCase().trim();
    if (!o) return { key: '미기재', kind: 'x' };
    if (LETTER[o]) return { key: LETTER[o], kind: 'letter' };
    var m = o.match(/^(\d+(?:\.\d+)?)/);
    if (m) {
      var v = parseFloat(m[1]);
      if (v >= 20 && v <= 45) return { key: '허리 ' + (v <= 28 ? '24–28' : v <= 32 ? '29–32' : '33+'), kind: 'waist' };
      if (v >= 80 && v <= 130) return { key: '가슴 ' + (v <= 95 ? '90–95' : v <= 105 ? '100–105' : '110+'), kind: 'chest' };
      return { key: String(v), kind: 'etc' };
    }
    return { key: '기타', kind: 'etc' };
  };

  /* 컬러 정규화 */
  var COLOR_MAP = [
    ['블랙', /블랙|black/i], ['화이트', /화이트|white|스톤 화이트/i], ['크림·아이보리', /크림|아이보리|cream|ivory/i],
    ['그레이', /그레이|gray|grey|차콜|멜란지/i], ['브라운', /브라운|brown|토프|taupe|모카|코코아/i],
    ['베이지', /베이지|beige|샌드|sand|오트|oat/i], ['네이비', /네이비|navy/i], ['인디고', /인디고|indigo/i],
    ['블루', /블루|blue|스카이|sky/i], ['그린', /그린|green|카키|khaki|올리브|olive|민트|mint/i],
    ['레드·버건디', /레드|red|버건디|burgundy|와인|wine|체리/i], ['핑크', /핑크|pink|로즈|rose/i],
    ['옐로우', /옐로우|yellow|버터|butter/i], ['퍼플·라벤더', /퍼플|purple|라벤더|lavender|바이올렛/i],
    ['실버·골드', /실버|silver|골드|gold|메탈/i]
  ];
  MS.colorOf = function (name) {
    var brackets = String(name || '').match(/\[[^\]]*\]/g);
    if (brackets && brackets.length) {
      var last = brackets[brackets.length - 1].replace(/[\[\]]/g, '');
      for (var i = 0; i < COLOR_MAP.length; i++) if (COLOR_MAP[i][1].test(last)) return COLOR_MAP[i][0];
      // 컬러가 아닌 태그(라인명)면 앞쪽 태그도 확인
      for (var k = brackets.length - 1; k >= 0; k--) {
        var t = brackets[k].replace(/[\[\]]/g, '');
        for (var j = 0; j < COLOR_MAP.length; j++) if (COLOR_MAP[j][1].test(t)) return COLOR_MAP[j][0];
      }
    }
    for (var m = 0; m < COLOR_MAP.length; m++) if (COLOR_MAP[m][1].test(name || '')) return COLOR_MAP[m][0];
    return '기타';
  };

  /* Tax-Free 여부 — 'Y'(외국인·택스프리 환급) / 'N'(국내 회원) / ''(미기재)
     · 판매 RAW 의 'tax-free 여부' 컬럼 값은 'Y'/'N' 문자열이다.
     · 예전 9요소 행처럼 값이 없으면 ''(미기재)로 두고 집계에서 제외한다. */
  MS.taxFreeOf = function (v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number') return v === 1 ? 'Y' : v === 0 ? 'N' : '';
    if (typeof v === 'boolean') return v ? 'Y' : 'N';
    var s = String(v).trim().toUpperCase();
    if (!s) return '';
    if (s === 'Y' || s === '1' || s === 'T' || s === 'TRUE' || s === 'YES' || s === '예' || s === '면세' || s === '외국인') return 'Y';
    if (s === 'N' || s === '0' || s === 'F' || s === 'FALSE' || s === 'NO' || s === '아니오' || s === '국내') return 'N';
    return '';
  };

  /* ------------------------------------------------------------------
     2. 입력 → 데이터셋
     ------------------------------------------------------------------ */
  var ALIASES = {
    date: ['판매일자', '일자', '판매일', '거래일자', 'date'],
    time: ['판매시간', '시간', '거래시간', 'time'],
    kind: ['결제구분', '구분', '거래구분'],
    receipt: ['영수증번호', '영수증', '영수증no', 'receipt'],
    style: ['스타일코드', '스타일번호', '품번', '상품코드', 'style'],
    name: ['상품명', '상품', '품명'],
    brand: ['브랜드명', '브랜드', 'brand'],
    option: ['옵션명', '옵션', '사이즈', 'size'],
    qty: ['판매수량', '수량', 'qty'],
    amount: ['판매금액', '금액', '판매가'],
    paid: ['실결제금액', '실결제', '결제금액', '매출'],
    normal: ['정상가 합산', '정상가합산', '정상가', '정상금액'],
    taxFree: ['tax-free 여부', 'taxfree', 'tax-free', 'tax free', '택스프리', '택스프리여부', '면세여부', '면세 여부']
  };

  function findHeader(matrix) {
    var max = Math.min(matrix.length, 25);
    for (var r = 0; r < max; r++) {
      var row = matrix[r] || [];
      var joined = row.map(function (c) { return String(c == null ? '' : c).trim(); }).join('|');
      if (/판매일자|상품명/.test(joined) && /영수증|판매수량|실결제/.test(joined)) return r;
    }
    return -1;
  }

  function mapHeader(row) {
    var map = {}, used = {};
    var head = row.map(function (c) { return String(c == null ? '' : c).trim().toLowerCase(); });
    Object.keys(ALIASES).forEach(function (key) {
      for (var a = 0; a < ALIASES[key].length; a++) {
        var alias = ALIASES[key][a].toLowerCase();
        for (var i = 0; i < head.length; i++) {
          if (used[i]) continue;
          if (head[i] === alias) { map[key] = i; used[i] = 1; return; }
        }
      }
      for (var a2 = 0; a2 < ALIASES[key].length; a2++) {
        var al2 = ALIASES[key][a2].toLowerCase();
        for (var j = 0; j < head.length; j++) {
          if (used[j]) continue;
          if (head[j].indexOf(al2) >= 0) { map[key] = j; used[j] = 1; return; }
        }
      }
    });
    return map;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  var EXCEL_EPOCH = Date.UTC(1899, 11, 30);
  function toDateKey(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return v.getFullYear() + '-' + pad2(v.getMonth() + 1) + '-' + pad2(v.getDate());
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      var d = new Date(EXCEL_EPOCH + Math.round(v) * 86400000);
      return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
    }
    var s = String(v).trim();
    var m = s.match(/^(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})/);
    if (m) return m[1] + '-' + pad2(+m[2]) + '-' + pad2(+m[3]);
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    var d2 = new Date(s);
    if (!isNaN(d2.getTime())) return d2.getFullYear() + '-' + pad2(d2.getMonth() + 1) + '-' + pad2(d2.getDate());
    return null;
  }

  function toHour(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return v.getHours();
    if (typeof v === 'number') {
      if (v >= 0 && v < 1) return Math.floor(v * 24);
      if (v >= 1 && v < 24) return Math.floor(v);
      return null;
    }
    var s = String(v).trim();
    var m = s.match(/(\d{1,2})\s*[:시]/);
    if (m) return Math.min(23, +m[1]);
    m = s.match(/(\d{4})(\d{2})(\d{2})/);
    if (m) return +m[1].slice(0, 2);
    return null;
  }

  function num(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    var s = String(v).replace(/[,\s₩원]/g, '').replace(/\(([^)]*)\)/, '-$1');
    var n = parseFloat(s);
    return isNaN(n) ? 0 : n;
  }

  /* 매트릭스(헤더 포함) → 데이터셋 */
  MS.fromMatrix = function (matrix, meta) {
    var hr = findHeader(matrix);
    if (hr < 0) throw new Error('판매 RAW 형식의 헤더(판매일자·상품명·영수증번호)를 찾지 못했습니다.');
    var map = mapHeader(matrix[hr]);
    if (map.date == null || map.name == null) throw new Error('판매일자 / 상품명 열을 찾지 못했습니다.');

    var days = [], dayIdx = {}, receipts = {}, receiptCount = 0, styles = [], styleIdx = {}, rows = [];
    var refundCount = 0, taxFreeRows = 0;

    for (var r = hr + 1; r < matrix.length; r++) {
      var row = matrix[r];
      if (!row || !row.length) continue;
      var day = toDateKey(row[map.date]);
      if (!day) continue;
      if (dayIdx[day] == null) { dayIdx[day] = days.length; days.push(day); }
      var hour = map.time != null ? toHour(row[map.time]) : null;
      if (hour == null) hour = -1;

      var rc = map.receipt != null ? String(row[map.receipt] == null ? '' : row[map.receipt]).trim() : '';
      if (!rc) rc = day + '|' + r;
      var rkey = day + '#' + rc;
      if (receipts[rkey] == null) receipts[rkey] = receiptCount++;

      var code = map.style != null ? String(row[map.style] == null ? '' : row[map.style]).trim() : '';
      var name = String(row[map.name] == null ? '' : row[map.name]).trim();
      var brand = map.brand != null ? String(row[map.brand] == null ? '' : row[map.brand]).trim() : '무신사 스탠다드';
      var sk = code + '|' + name;
      if (styleIdx[sk] == null) {
        styleIdx[sk] = styles.length;
        styles.push([code, name, brand, num(row[map.normal])]);
      }
      var opt = map.option != null && row[map.option] != null ? String(row[map.option]).trim() : '';
      var qty = map.qty != null ? num(row[map.qty]) : 1;
      var paid = map.paid != null ? num(row[map.paid]) : (map.amount != null ? num(row[map.amount]) : 0);
      var amount = map.amount != null ? num(row[map.amount]) : paid;
      var normal = map.normal != null ? num(row[map.normal]) : 0;
      var kind = map.kind != null ? String(row[map.kind] == null ? '' : row[map.kind]) : '판매';
      if (kind.indexOf('환불') >= 0 || kind.indexOf('반품') >= 0) refundCount++;
      if (!qty && !paid) continue;

      var tf = map.taxFree != null ? MS.taxFreeOf(row[map.taxFree]) : '';
      if (tf) taxFreeRows++;

      rows.push([dayIdx[day], hour, receipts[rkey], styleIdx[sk], opt, qty, amount, paid, normal, tf]);
    }

    if (!rows.length) throw new Error('판매 데이터 행을 읽지 못했습니다.');

    days.sort();
    // 날짜 정렬 후 인덱스 재매핑
    var order = {}, nd = days.slice();
    days.forEach(function (d, i) { order[d] = i; });
    var metaOut = {
      source: (meta && meta.source) || '업로드 파일',
      sheetId: (meta && meta.sheetId) || '',
      store: (meta && meta.store) || '무신사 스탠다드',
      period: { from: days[0], to: days[days.length - 1] },
      days: days.length,
      rows: rows.length,
      receipts: receiptCount,
      styles: styles.length,
      refundRows: refundCount,
      hasTaxFree: map.taxFree != null,
      taxFreeRows: taxFreeRows,
      generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ')
    };
    return { meta: metaOut, days: nd, styles: styles, rows: rows };
  };

  MS.fromSeed = function (seed) {
    var meta = JSON.parse(JSON.stringify(seed.meta));
    meta.refundRows = seed.rows.filter(function (r) { return r[5] < 0; }).length;
    /* 예전 9요소 시드도 그대로 읽는다 — tax-free 값이 없으면 ''(미기재) */
    var tfRows = 0;
    var rows = seed.rows.map(function (r) {
      if (r.length > 9 && (r[9] === 'Y' || r[9] === 'N')) { tfRows++; return r; }
      var c = r.slice(0, 9);
      var tf = MS.taxFreeOf(r[9]);
      if (tf) tfRows++;
      c.push(tf);
      return c;
    });
    if (meta.hasTaxFree == null) meta.hasTaxFree = tfRows > 0;
    if (meta.taxFreeRows == null) meta.taxFreeRows = tfRows;
    return { meta: meta, days: seed.days.slice(), styles: seed.styles, rows: rows };
  };

  function nowStamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* ------------------------------------------------------------------
     데이터셋 병합 — 날짜별 누적 + 같은 날짜는 교체
     · incoming(=새로 올린 파일)에 들어 있는 날짜는 base에서 그 날짜 행을 모두 지운 뒤
       incoming 행으로 다시 채운다(같은 날짜를 두 번 올려도 겹쳐 쌓이지 않는다).
     · base가 없으면 incoming만으로 데이터셋을 만든다.
     · rows: [dayIdx, hour, receiptIdx, styleIdx, option, qty, amount, paid, normal]
       receiptIdx는 날짜별로 매기므로 '날짜#기존idx' 키로 새로 부여한다.
     ------------------------------------------------------------------ */
  MS.mergeDatasets = function (base, incoming, opts) {
    opts = opts || {};
    if (!incoming || !incoming.rows || !incoming.rows.length) throw new Error('새 판매 데이터에 행이 없습니다.');
    var useBase = !!(base && base.rows && base.rows.length && base.days && base.days.length);
    var bDays = useBase ? base.days : [];
    var bRows = useBase ? base.rows : [];
    var bStyles = useBase ? base.styles : [];

    var inDates = {}, replaced = [], added = [];
    (incoming.days || []).forEach(function (d) { if (d) inDates[d] = true; });
    bDays.forEach(function (d) { if (inDates[d]) replaced.push(d); });
    (incoming.days || []).forEach(function (d) { if (d && bDays.indexOf(d) < 0) added.push(d); });

    /* 기존 행 중 이번에 올린 날짜(교체 대상)를 뺀 나머지 */
    var kept = [];
    for (var i = 0; i < bRows.length; i++) {
      var bd = bDays[bRows[i][0]];
      if (!bd || inDates[bd]) continue;
      kept.push(bRows[i]);
    }

    /* 날짜 목록 — 교체 대상이 아닌 기존 날짜 + 새 파일 날짜 */
    var allDays = [];
    bDays.forEach(function (d) { if (d && !inDates[d] && allDays.indexOf(d) < 0) allDays.push(d); });
    (incoming.days || []).forEach(function (d) { if (d && allDays.indexOf(d) < 0) allDays.push(d); });
    allDays.sort();
    var dayIdx = {};
    allDays.forEach(function (d, k) { dayIdx[d] = k; });

    /* 상품(스타일) 목록 — 코드|상품명 기준으로 합치고 인덱스를 다시 매긴다 */
    var styles = [], sIdx = {};
    function addStyles(list) {
      var map = [];
      list = list || [];
      for (var k = 0; k < list.length; k++) {
        var st = list[k] || [];
        var key = String(st[0] == null ? '' : st[0]) + '|' + String(st[1] == null ? '' : st[1]);
        if (sIdx[key] == null) { sIdx[key] = styles.length; styles.push([st[0], st[1], st[2], st[3]]); }
        map.push(sIdx[key]);
      }
      return map;
    }
    var bMap = addStyles(bStyles);
    var inMap = addStyles(incoming.styles || []);

    /* 행 합치기 */
    var recIdx = {}, recCount = 0, rows = [];
    function addRows(srcDays, srcRows, styleMap) {
      for (var r = 0; r < srcRows.length; r++) {
        var row = srcRows[r];
        var date = srcDays[row[0]];
        var di = date == null ? null : dayIdx[date];
        if (di == null) continue;
        var si = styleMap[row[3]];
        if (si == null) continue;
        var rk = date + '#' + (row[2] == null ? '' : row[2]);
        if (recIdx[rk] == null) recIdx[rk] = recCount++;
        rows.push([di, row[1], recIdx[rk], si, row[4], row[5], row[6], row[7], row[8], MS.taxFreeOf(row[9])]);
      }
    }
    addRows(bDays, kept, bMap);
    addRows(incoming.days || [], incoming.rows, inMap);
    rows.sort(function (a, b) { return a[0] - b[0]; });

    /* meta — 기존 요약 정보 + 누적 이력 */
    var metaOut = (useBase && base.meta) ? JSON.parse(JSON.stringify(base.meta)) : {};
    var info = (metaOut.merge && metaOut.merge.uploads) ? JSON.parse(JSON.stringify(metaOut.merge))
      : { uploads: [], replaced: [], baseline: null };
    if (!info.uploads) info.uploads = [];
    if (!info.replaced) info.replaced = [];
    /* 처음으로 업로드 데이터 위에 쌓을 때, 기준이 된 데이터(예: 11월 시드)를 기억해 둔다 */
    if (useBase && !info.uploads.length && !info.baseline) {
      info.baseline = {
        source: metaOut.source || '',
        from: (metaOut.period && metaOut.period.from) || bDays[0],
        to: (metaOut.period && metaOut.period.to) || bDays[bDays.length - 1],
        days: metaOut.days || bDays.length,
        rows: metaOut.rows || bRows.length
      };
    }
    var at = opts.at || nowStamp();
    var inMeta = incoming.meta || {};
    var inPeriod = inMeta.period || {};
    info.uploads.push({
      file: opts.file || inMeta.source || '업로드',
      at: at,
      from: inPeriod.from || allDays[0],
      to: inPeriod.to || allDays[allDays.length - 1],
      days: inMeta.days || (incoming.days || []).length,
      rows: inMeta.rows || incoming.rows.length,
      added: added.slice(),
      replaced: replaced.slice()
    });
    if (info.uploads.length > 400) info.uploads = info.uploads.slice(-400);
    info.replaced = replaced.slice();

    var refundRows = 0, tfRows = 0;
    for (var q = 0; q < rows.length; q++) {
      if ((rows[q][5] || 0) < 0 || (rows[q][7] || 0) < 0) refundRows++;
      if (rows[q][9] === 'Y' || rows[q][9] === 'N') tfRows++;
    }

    metaOut.source = '판매 RAW 누적 · 업로드 ' + info.uploads.length + '회' +
      (info.baseline ? ' · 기본 ' + info.baseline.days + '일 포함' : '');
    metaOut.period = { from: allDays[0], to: allDays[allDays.length - 1] };
    metaOut.days = allDays.length;
    metaOut.rows = rows.length;
    metaOut.receipts = recCount;
    metaOut.styles = styles.length;
    metaOut.refundRows = refundRows;
    metaOut.hasTaxFree = tfRows > 0;
    metaOut.taxFreeRows = tfRows;
    metaOut.generatedAt = at;
    metaOut.isUserUpload = true;
    metaOut.merge = info;

    return {
      ds: { meta: metaOut, days: allDays, styles: styles, rows: rows },
      added: added,
      replaced: replaced,
      at: at,
      usedBase: useBase
    };
  };

  /* CSV / TSV 파서 (따옴표 처리) */
  MS.parseDelimited = function (text) {
    text = String(text || '').replace(/^\uFEFF/, '');
    var firstLine = text.slice(0, text.indexOf('\n') + 1 || text.length);
    var delim = ',';
    if ((firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length) delim = '\t';
    else if ((firstLine.match(/,/g) || []).length === 0 && firstLine.indexOf(';') >= 0) delim = ';';

    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else q = false;
        } else cell += c;
      } else if (c === '"') {
        q = true;
      } else if (c === delim) {
        row.push(cell); cell = '';
      } else if (c === '\n') {
        row.push(cell); rows.push(row); row = []; cell = '';
      } else if (c !== '\r') {
        cell += c;
      }
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  };

  /* ------------------------------------------------------------------
     3. 분석
     ------------------------------------------------------------------ */
  function dayTypeOf(dateStr) {
    var d = new Date(dateStr + 'T00:00:00');
    var w = d.getDay();
    return (w === 0 || w === 6) ? 'weekend' : 'weekday';
  }

  function emptyDay(date) {
    return { date: date, revenue: 0, qty: 0, receipts: {}, atv: 0, items: 0 };
  }

  MS.analyze = function (ds) {
    var days = ds.days, styles = ds.styles, rows = ds.rows;
    var styleCat = [], styleGen = [], stylePrice = [];
    for (var i = 0; i < styles.length; i++) {
      styleCat.push(MS.categoryOf(styles[i][1], styles[i][2]));
      styleGen.push(MS.genderOf(styles[i][2], styles[i][1]));
      stylePrice.push(styles[i][3] || 0);
    }

    var daily = {}, weekday = [], hourly = [];
    for (var w = 0; w < 7; w++) weekday.push({ dow: w, label: WEEKDAY[w], revenue: 0, qty: 0, receipts: {}, days: 0 });
    for (var hh = 0; hh < 24; hh++) hourly.push({ hour: hh, revenue: 0, qty: 0, receipts: {} });
    days.forEach(function (d) { daily[d] = emptyDay(d); });

    var kpi = { revenue: 0, qty: 0, grossRevenue: 0, normal: 0, receiptsAll: {}, returnRevenue: 0, returnQty: 0, saleRows: 0 };
    var cat = {}, color = {}, sizeL = {}, sizeW = {}, sizeX = {}, styleAgg = {};
    var pairsCount = {}, catPairsCount = {}, pairStyleCount = {}, styleBaskets = {};
    var basketLines = {}, receiptLines = {}, receiptCat = {};
    var hourCat = {}; // cat -> hour -> revenue
    var discountBucket = {};
    var payMethod = {};

    var recs = rows;

    // 1) 영수증 단위 집계
    var byReceipt = {};
    for (var r = 0; r < recs.length; r++) {
      var row = recs[r];
      var di = row[0], hour = row[1], ri = row[2], si = row[3], qty = row[5], paid = row[7] || 0, normal = row[8] || 0;
      var date = days[di];
      if (!date) continue;
      var isReturn = qty < 0 || paid < 0;

      var dd = daily[date];
      dd.revenue += paid; dd.qty += qty;
      if (!isReturn) { dd.receipts[ri] = 1; dd.items += qty; }
      else dd.receipts[ri + '_r'] = 1;

      var wd = new Date(date + 'T00:00:00').getDay();
      weekday[wd].revenue += paid; weekday[wd].qty += qty;
      if (!isReturn) weekday[wd].receipts[ri] = 1;

      if (hour >= 0) {
        hourly[hour].revenue += paid; hourly[hour].qty += qty;
        if (!isReturn) hourly[hour].receipts[ri] = 1;
      }

      kpi.revenue += paid;
      kpi.qty += qty;
      kpi.normal += normal;
      if (isReturn) { kpi.returnRevenue += paid; kpi.returnQty += qty; }
      else { kpi.saleRows++; kpi.receiptsAll[ri] = 1; }

      var c = styleCat[si];
      if (!cat[c]) cat[c] = { name: c, revenue: 0, qty: 0, receipts: {}, items: 0 };
      cat[c].revenue += paid; cat[c].qty += qty;
      if (!isReturn) { cat[c].receipts[ri] = 1; cat[c].items += qty; }

      if (hour >= 0) {
        if (!hourCat[c]) hourCat[c] = {};
        hourCat[c][hour] = (hourCat[c][hour] || 0) + paid;
      }

      // 사이즈 / 컬러
      var sz = MS.sizeOf(row[4]);
      var target = sz.kind === 'letter' ? sizeL : sz.kind === 'waist' ? sizeW : sizeX;
      if (!target[sz.key]) target[sz.key] = { key: sz.key, qty: 0 };
      target[sz.key].qty += Math.max(0, qty);

      var col = MS.colorOf(styles[si][1]);
      if (!color[col]) color[col] = { name: col, qty: 0, revenue: 0 };
      color[col].qty += Math.max(0, qty);
      color[col].revenue += paid;

      // 상품 집계
      if (!styleAgg[si]) styleAgg[si] = { si: si, qty: 0, revenue: 0, receipts: 0, normal: 0 };
      styleAgg[si].qty += qty;
      styleAgg[si].revenue += paid;
      styleAgg[si].normal += normal;
      if (!isReturn) styleAgg[si].receipts++;

      // 할인율 버킷 (정상가 대비 실결제)
      if (!isReturn && normal > 0) {
        var rate = 1 - (paid / normal);
        var key = rate <= 0.001 ? '정가' : rate < 0.1 ? '~10%' : rate < 0.2 ? '10~20%' : rate < 0.3 ? '20~30%' : '30%+';
        if (!discountBucket[key]) discountBucket[key] = { label: key, count: 0, revenue: 0 };
        discountBucket[key].count++;
        discountBucket[key].revenue += paid;
      }

      // 영수증 라인 구성 (동반구매 입력)
      if (!isReturn) {
        var rk = date + '#' + ri;
        if (!byReceipt[rk]) byReceipt[rk] = { lines: [], cats: {}, styles: {} };
        var b = byReceipt[rk];
        b.lines.push(si);
        b.cats[c] = 1;
        b.styles[si] = 1;
      }
    }

    var receiptKeys = Object.keys(byReceipt);
    var receiptsN = receiptKeys.length;

    // 2) 영수증 단위 동반구매
    var pairN = {}, catPairN = {}, styleN = {}, catN = {};
    var catPairDetailN = {};   // '카테고리A|카테고리B' → '상품A\u0001상품B' → 동반 영수증 수
    var nameGender = {};       // 상품명 → 성별 (존 표시용)
    var lineDist = { '1개': 0, '2개': 0, '3개': 0, '4개+': 0 };
    var paidDist = [];

    receiptKeys.forEach(function (rk) {
      var b = byReceipt[rk];
      var n = b.lines.length;
      var bucket = n >= 4 ? '4개+' : n + '개';
      lineDist[bucket] = (lineDist[bucket] || 0) + 1;

      var stylesIn = Object.keys(b.styles).map(Number);
      var catsIn = Object.keys(b.cats);
      var namesByCat = {};     // 카테고리 → 영수증 안 상품명(중복 제거)
      stylesIn.forEach(function (si) {
        styleN[si] = (styleN[si] || 0) + 1;
        var nm = styles[si][1];
        var c0 = styleCat[si];
        var arr = namesByCat[c0] || (namesByCat[c0] = []);
        if (arr.indexOf(nm) < 0) arr.push(nm);
        if (nameGender[nm] == null) nameGender[nm] = styleGen[si] || '';
      });
      catsIn.forEach(function (c) { catN[c] = (catN[c] || 0) + 1; });
      for (var i = 0; i < stylesIn.length; i++) {
        for (var j = i + 1; j < stylesIn.length; j++) {
          var a = Math.min(stylesIn[i], stylesIn[j]), bb = Math.max(stylesIn[i], stylesIn[j]);
          var k = a + '-' + bb;
          pairN[k] = (pairN[k] || 0) + 1;
        }
      }
      for (var p = 0; p < catsIn.length; p++) {
        for (var q = p + 1; q < catsIn.length; q++) {
          var ca = catsIn[p] < catsIn[q] ? catsIn[p] : catsIn[q];
          var cb = catsIn[p] < catsIn[q] ? catsIn[q] : catsIn[p];
          var kk = ca + '|' + cb;
          catPairN[kk] = (catPairN[kk] || 0) + 1;

          /* 같은 카테고리 조합 안의 상세 상품명 쌍 — 영수증당 한 번만 센다 */
          var la = namesByCat[ca] || [], lb = namesByCat[cb] || [];
          if (la.length && lb.length) {
            var bucketD = catPairDetailN[kk] || (catPairDetailN[kk] = {});
            var seenPair = {};
            for (var x = 0; x < la.length; x++) {
              for (var y = 0; y < lb.length; y++) {
                var pk = la[x] + '\u0001' + lb[y];
                if (seenPair[pk]) continue;
                seenPair[pk] = 1;
                bucketD[pk] = (bucketD[pk] || 0) + 1;
              }
            }
          }
        }
      }
    });

    function liftOf(nAB, nA, nB, N) {
      if (!nA || !nB || !N) return 0;
      return (nAB / N) / ((nA / N) * (nB / N));
    }

    var topPairs = Object.keys(pairN).map(function (k) {
      var ab = k.split('-');
      var a = +ab[0], b = +ab[1];
      var nAB = pairN[k];
      var conf = Math.max(nAB / (styleN[a] || 1), nAB / (styleN[b] || 1));
      return {
        a: a, b: b, count: nAB, conf: conf,
        lift: liftOf(nAB, styleN[a], styleN[b], receiptsN),
        aBaskets: styleN[a] || 0, bBaskets: styleN[b] || 0,
        aQty: styleAgg[a] ? styleAgg[a].qty : 0, bQty: styleAgg[b] ? styleAgg[b].qty : 0
      };
    }).filter(function (p) { return p.count >= 4; })
      .sort(function (x, y) { return (y.count * Math.min(y.lift, 4)) - (x.count * Math.min(x.lift, 4)); })
      .slice(0, 24);

    var topCatPairs = Object.keys(catPairN).map(function (k) {
      var ab = k.split('|');
      var nAB = catPairN[k];
      return { a: ab[0], b: ab[1], count: nAB, lift: liftOf(nAB, catN[ab[0]], catN[ab[1]], receiptsN) };
    }).sort(function (x, y) { return (y.count * Math.min(y.lift, 3)) - (x.count * Math.min(x.lift, 3)); });

    /* 카테고리 조합별 상세 상품군(상품명) 조합 TOP 30
       — 카테고리 조합이 같은 영수증 안에서 나온 상품명 쌍을 동반 건수 순으로 집계.
         비중(share)은 그 카테고리 조합이 나온 영수증 수 대비 비율.
       — 존 정보는 조닝맵 상품명 색인으로 붙인다(정확히 한 존일 때만). */
    var zoneIndex = (function () {
      var zon = global.SEONGSUIRO_ZONING;
      if (!zon || !zon.zones) return null;
      var idx = {};
      function nm(s) {
        if (MS.Zoning && MS.Zoning.norm) return MS.Zoning.norm(s);
        return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase();
      }
      function splitName(s) {
        if (MS.Zoning && MS.Zoning.split) return MS.Zoning.split(s).name;
        return String(s == null ? '' : s).replace(/^\s*\[[^\]]*\]\s*/, '').replace(/\s*\[[^\[\]]{1,24}\]\s*$/, '');
      }
      zon.zones.forEach(function (z) {
        var label = (MS.Zoning && MS.Zoning.label) ? MS.Zoning.label(z) : (z.label || z.name || '');
        var g = z.gender || '공용';
        (z.products || []).forEach(function (p) {
          var k = nm(splitName(p));
          if (!k) return;
          var arr = idx[k] || (idx[k] = []);
          for (var i = 0; i < arr.length; i++) if (arr[i].label === label) return;
          arr.push({ label: label, gender: g });
        });
      });
      return { byName: idx };
    })();
    function zoneOfName(name, gender) {
      if (!zoneIndex) return '';
      var k;
      if (MS.Zoning && MS.Zoning.norm) k = MS.Zoning.norm(MS.Zoning.split(name).name);
      else k = String(name == null ? '' : name).replace(/\s+/g, '').toLowerCase();
      var list = zoneIndex.byName[k];
      if (!list || !list.length) return '';
      var ok = list.filter(function (e) {
        var g = e.gender || '공용';
        if (g === '공용' || g === '남녀공용') return true;
        if (g === '남성') return gender !== '우먼';
        if (g === '우먼') return gender === '우먼';
        return true;
      });
      if (!ok.length) ok = list;
      return ok.length === 1 ? ok[0].label : '';
    }

    var catPairDetails = {};
    var catPairDetailCount = {};
    Object.keys(catPairDetailN).forEach(function (k) {
      var cats = k.split('|');
      var total = catPairN[k] || 0;
      var list = Object.keys(catPairDetailN[k]).map(function (pk) {
        var pr = pk.split('\u0001');
        var n = catPairDetailN[k][pk];
        return {
          a: pr[0], b: pr[1],
          aCat: cats[0], bCat: cats[1],
          count: n,
          share: total ? n / total : 0
        };
      }).sort(function (x, y) {
        if (y.count !== x.count) return y.count - x.count;
        var c = String(x.a).localeCompare(String(y.a));
        return c || String(x.b).localeCompare(String(y.b));
      });
      catPairDetailCount[k] = list.length;
      /* 존 표시는 실제로 보여 주는 상위 30개에만 붙인다(전체 계산은 느리다) */
      catPairDetails[k] = list.slice(0, 30).map(function (it) {
        it.aZone = zoneOfName(it.a, nameGender[it.a]);
        it.bZone = zoneOfName(it.b, nameGender[it.b]);
        return it;
      });
    });
    var multi = receiptKeys.length - (lineDist['1개'] || 0);
    var basket = {
      avgLines: 0,
      receipts: receiptsN,
      distribution: ['1개', '2개', '3개', '4개+'].map(function (k) {
        return { label: k, receipts: lineDist[k] || 0, share: receiptsN ? (lineDist[k] || 0) / receiptsN : 0 };
      }),
      multiShare: receiptsN ? multi / receiptsN : 0,
      topPairs: topPairs,
      catPairs: topCatPairs,
      catPairDetails: catPairDetails,
      catPairDetailCount: catPairDetailCount
    };
    basket.avgLines = receiptKeys.length
      ? receiptKeys.reduce(function (s, k) { return s + byReceipt[k].lines.length; }, 0) / receiptKeys.length
      : 0;

    // 3) 일별 / 요일별 마감 지표
    var dayList = days.map(function (d) {
      var o = daily[d];
      var rc = Object.keys(o.receipts).length;
      return {
        date: d,
        dow: new Date(d + 'T00:00:00').getDay(),
        revenue: o.revenue,
        qty: o.qty,
        receipts: rc,
        items: o.items,
        atv: rc ? o.revenue / rc : 0,
        type: dayTypeOf(d)
      };
    }).filter(function (d) { return d.receipts > 0 || d.revenue !== 0; });

    var wk = weekday.map(function (w, idx) {
      var rc = Object.keys(w.receipts).length;
      var cnt = dayList.filter(function (d) { return d.dow === idx; }).length;
      return {
        dow: idx, label: w.label, revenue: w.revenue, qty: w.qty, receipts: rc,
        days: cnt, atv: rc ? w.revenue / rc : 0,
        avgRevenue: cnt ? w.revenue / cnt : 0
      };
    });

    var hr = hourly.map(function (h) {
      var rc = Object.keys(h.receipts).length;
      return { hour: h.hour, revenue: h.revenue, qty: h.qty, receipts: rc, atv: rc ? h.revenue / rc : 0 };
    });
    var hourTotal = hr.reduce(function (s, h) { return s + h.revenue; }, 0) || 1;
    hr.forEach(function (h) { h.share = h.revenue / hourTotal; });

    // 4) 카테고리 / 브랜드 / 사이즈 / 컬러
    var catTotal = 0;
    var catList = Object.keys(cat).map(function (k) {
      var c = cat[k];
      var rc = Object.keys(c.receipts).length;
      catTotal += Math.max(0, c.revenue);
      return {
        name: c.name, revenue: c.revenue, qty: c.qty, receipts: rc,
        price: c.items ? c.revenue / c.items : 0,
        share: 0, atv: rc ? c.revenue / rc : 0
      };
    }).sort(function (a, b) { return b.revenue - a.revenue; });
    catList.forEach(function (c) { c.share = catTotal ? Math.max(0, c.revenue) / catTotal : 0; });

    var brandAgg = {};
    recs.forEach(function (row) {
      var b = styles[row[3]][2];
      if (!brandAgg[b]) brandAgg[b] = { name: b, revenue: 0, qty: 0 };
      brandAgg[b].revenue += row[7] || 0;
      brandAgg[b].qty += row[5] || 0;
    });
    var brandTotal = Object.keys(brandAgg).reduce(function (s, k) { return s + Math.max(0, brandAgg[k].revenue); }, 0) || 1;
    var brandList = Object.keys(brandAgg).map(function (k) {
      var b = brandAgg[k];
      return { name: b.name, revenue: b.revenue, qty: b.qty, share: Math.max(0, b.revenue) / brandTotal };
    }).sort(function (a, b) { return b.revenue - a.revenue; });

    function sizeRows(obj, order) {
      var list = Object.keys(obj).map(function (k) { return obj[k]; });
      var tot = list.reduce(function (s, x) { return s + x.qty; }, 0) || 1;
      list.forEach(function (x) { x.share = x.qty / tot; });
      if (order) {
        list.sort(function (a, b) { return order.indexOf(a.key) - order.indexOf(b.key); });
      } else {
        list.sort(function (a, b) { return b.qty - a.qty; });
      }
      return list;
    }

    var colorList = Object.keys(color).map(function (k) {
      var c = color[k];
      return { name: c.name, qty: c.qty, revenue: c.revenue };
    }).sort(function (a, b) { return b.qty - a.qty; });
    var colorTotal = colorList.reduce(function (s, c) { return s + c.qty; }, 0) || 1;
    colorList.forEach(function (c) { c.share = c.qty / colorTotal; });

    /* ------------------------------------------------------------------
       국내(Tax-Free N) vs 외국인(Tax-Free Y) 분포
       · 전체 / 맨즈(무신사 스탠다드) / 우먼즈(무신사 스탠다드 우먼) 별
         수량·매출 비중과 사이즈·컬러 분포 TOP
       · tax-free 값이 없는 데이터(예전 시드·컬럼 없는 파일)는 available=false
       ------------------------------------------------------------------ */
    var TF_GROUPS = [
      { key: 'all', label: '전체' },
      { key: 'men', label: '맨즈' },
      { key: 'women', label: '우먼즈' }
    ];
    var SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', 'FREE', '허리 24–28', '허리 29–32', '허리 33+', '가슴 90–95', '가슴 100–105', '가슴 110+', '미기재', '기타'];

    function tfNewBucket() { return { qty: 0, revenue: 0, size: {}, color: {} }; }
    function tfGroupOf(g) { return g === '우먼' ? 'women' : (g === '맨·공용' ? 'men' : null); }

    var tfAgg = {};
    TF_GROUPS.forEach(function (g) { tfAgg[g.key] = { N: tfNewBucket(), Y: tfNewBucket() }; });
    var tfUnknown = { qty: 0, revenue: 0, rows: 0 };
    for (var t = 0; t < recs.length; t++) {
      var trow = recs[t];
      var tfk = MS.taxFreeOf(trow[9]);
      if (!tfk) {
        tfUnknown.qty += trow[5] || 0;
        tfUnknown.revenue += trow[7] || 0;
        tfUnknown.rows++;
        continue;
      }
      var tsi = trow[3];
      var tg = tfGroupOf(styleGen[tsi]);
      var posQty = Math.max(0, trow[5] || 0);
      var buckets = [tfAgg.all[tfk]];
      if (tg) buckets.push(tfAgg[tg][tfk]);
      for (var bi = 0; bi < buckets.length; bi++) {
        var bk = buckets[bi];
        bk.qty += trow[5] || 0;
        bk.revenue += trow[7] || 0;
        if (posQty) {
          var szk = MS.sizeOf(trow[4]).key;
          bk.size[szk] = (bk.size[szk] || 0) + posQty;
          var clk = MS.colorOf(styles[tsi][1]);
          bk.color[clk] = (bk.color[clk] || 0) + posQty;
        }
      }
    }

    function tfSum(obj) {
      var s = 0;
      Object.keys(obj || {}).forEach(function (k) { s += obj[k]; });
      return s;
    }
    /* 국내·외국인 두 분포를 같은 키 축으로 맞춘다 — share 는 각 집단 안에서의 비율 */
    function tfDist(nMap, yMap, order) {
      var keys = [], seen = {};
      (order || []).forEach(function (k) {
        if ((nMap[k] || 0) + (yMap[k] || 0) > 0 && !seen[k]) { seen[k] = 1; keys.push(k); }
      });
      var rest = [];
      Object.keys(nMap).concat(Object.keys(yMap)).forEach(function (k) {
        if (seen[k] || (nMap[k] || 0) + (yMap[k] || 0) <= 0) return;
        seen[k] = 1; rest.push(k);
      });
      rest.sort(function (a, b) {
        return ((yMap[b] || 0) + (nMap[b] || 0)) - ((yMap[a] || 0) + (nMap[a] || 0));
      });
      keys = keys.concat(rest);
      var nTot = tfSum(nMap), yTot = tfSum(yMap);
      return keys.map(function (k) {
        return {
          key: k,
          nQty: nMap[k] || 0, yQty: yMap[k] || 0,
          nShare: nTot ? (nMap[k] || 0) / nTot : 0,
          yShare: yTot ? (yMap[k] || 0) / yTot : 0
        };
      });
    }
    function tfTopColor(map) {
      var best = null;
      Object.keys(map).forEach(function (k) {
        if (k === '기타' || k === '미기재') return;
        if (!best || map[k] > map[best]) best = k;
      });
      if (!best) return null;
      var tot = tfSum(map) || 1;
      return { name: best, qty: map[best], share: map[best] / tot };
    }
    function tfShareOf(part, whole) { return whole > 0 ? part / whole : 0; }

    function tfSegment(g) {
      var A = tfAgg[g.key], N = A.N, Y = A.Y;
      var qN = N.qty || 0, qY = Y.qty || 0, qTot = qN + qY;
      var rN = N.revenue || 0, rY = Y.revenue || 0, rTot = rN + rY;
      var nSizeTot = tfSum(N.size), ySizeTot = tfSum(Y.size);
      var bigN = 0, bigY = 0;
      ['XL', '2XL', '3XL'].forEach(function (k) { bigN += N.size[k] || 0; bigY += Y.size[k] || 0; });
      return {
        key: g.key,
        label: g.label,
        qty: { n: qN, y: qY, total: qTot, nShare: tfShareOf(qN, qTot), yShare: tfShareOf(qY, qTot) },
        revenue: { n: rN, y: rY, total: rTot, nShare: tfShareOf(rN, rTot), yShare: tfShareOf(rY, rTot) },
        sizes: tfDist(N.size, Y.size, SIZE_ORDER),
        colors: tfDist(N.color, Y.color, null).slice(0, 12),
        topColor: { n: tfTopColor(N.color), y: tfTopColor(Y.color) },
        big: {
          label: 'XL·2XL·3XL',
          nShare: tfShareOf(bigN, nSizeTot), yShare: tfShareOf(bigY, ySizeTot)
        }
      };
    }

    var tfGroups = {};
    TF_GROUPS.forEach(function (g) { tfGroups[g.key] = tfSegment(g); });
    var tfAvailable = (tfGroups.all.qty.n + tfGroups.all.qty.y) > 0;
    var tfInsights = [];
    if (!tfAvailable) {
      tfInsights.push('이 판매 데이터에는 tax-free 여부 값이 없어 국내·외국인 분포를 계산할 수 없습니다. 판매 RAW에 ‘tax-free 여부’ 열이 있으면 다시 올렸을 때 자동으로 표시됩니다.');
    } else {
      var tfA = tfGroups.all, tfM = tfGroups.men, tfW = tfGroups.women;
      tfInsights.push('전체 판매수량의 ' + MS.pct(tfA.qty.yShare, 1) + '가 택스프리(외국인) 구매입니다 — 매출 비중은 ' +
        MS.pct(tfA.revenue.yShare, 1) + (tfA.revenue.yShare > tfA.qty.yShare ? '로 수량 비중보다 높습니다.' : '입니다.'));

      if (tfM.qty.total > 0 && tfW.qty.total > 0) {
        var hiG = tfW.qty.yShare >= tfM.qty.yShare ? tfW : tfM;
        var loG = hiG === tfW ? tfM : tfW;
        var gap = Math.abs(tfW.qty.yShare - tfM.qty.yShare) * 100;
        if (gap >= 0.5) {
          tfInsights.push(hiG.label + ' 택스프리 비중이 ' + MS.pct(hiG.qty.yShare, 1) + '로 ' + loG.label + ' ' +
            MS.pct(loG.qty.yShare, 1) + '보다 ' + gap.toFixed(1) + '%p 높습니다.');
        }
      }

      var bigCase = null;
      [tfM, tfW].forEach(function (s) {
        if (s.qty.total < 30) return;
        var d = (s.big.nShare - s.big.yShare) * 100;
        if (!bigCase || Math.abs(d) > Math.abs(bigCase.d)) bigCase = { s: s, d: d };
      });
      if (bigCase && Math.abs(bigCase.d) >= 1) {
        var bs = bigCase.s;
        tfInsights.push(bs.label + ' ' + bs.big.label + ' 비중은 국내 ' + MS.pct(bs.big.nShare, 1) + ' vs 택스프리 ' +
          MS.pct(bs.big.yShare, 1) + '로 ' + (bigCase.d > 0 ? '국내가 ' : '택스프리가 ') +
          Math.abs(bigCase.d).toFixed(1) + '%p 높습니다.');
      }

      var colorCase = tfW.qty.total >= 30 ? tfW : (tfM.qty.total >= 30 ? tfM : null);
      if (colorCase) {
        var cn = colorCase.topColor.n, cy = colorCase.topColor.y;
        if (cn && cy) {
          if (cn.name !== cy.name) {
            tfInsights.push(colorCase.label + ' 1위 색은 국내 ' + cn.name + ' ' + MS.pct(cn.share, 1) + ', 택스프리 ' +
              cy.name + ' ' + MS.pct(cy.share, 1) + '로 다릅니다.');
          } else {
            tfInsights.push(colorCase.label + ' 1위 색은 국내·택스프리 모두 ' + cn.name + '(국내 ' + MS.pct(cn.share, 1) +
              ' vs 택스프리 ' + MS.pct(cy.share, 1) + ')입니다.');
          }
        }
      }
    }

    var tfOut = {
      available: tfAvailable,
      order: ['all', 'men', 'women'],
      groups: tfGroups,
      missing: { rows: tfUnknown.rows, qty: tfUnknown.qty, revenue: tfUnknown.revenue },
      insights: tfInsights
    };

    var discKeys = ['정가', '~10%', '10~20%', '20~30%', '30%+'];
    var discSeg = discKeys.map(function (k) {
      var d = discountBucket[k] || { count: 0, revenue: 0 };
      return { label: k, count: d.count, revenue: d.revenue };
    });
    var discCount = discSeg.reduce(function (s, x) { return s + x.count; }, 0) || 1;
    discSeg.forEach(function (d) { d.share = d.count / discCount; });

    // 5) 상품 TOP
    var topStyles = Object.keys(styleAgg).map(function (k) {
      var s = styleAgg[k];
      return {
        si: s.si, code: styles[s.si][0], name: styles[s.si][1], category: styleCat[s.si], gender: styleGen[s.si],
        qty: s.qty, revenue: s.revenue, receipts: s.receipts,
        price: s.qty ? s.revenue / s.qty : 0,
        discount: s.normal ? Math.max(0, 1 - s.revenue / s.normal) : 0
      };
    }).sort(function (a, b) { return b.qty - a.qty; });

    // 6) 시간대 × 카테고리
    var hourBuckets = [
      { key: 'open', label: '오픈', range: [11, 13] },
      { key: 'mid', label: '미들', range: [14, 16] },
      { key: 'peak', label: '피크', range: [17, 19] },
      { key: 'close', label: '마감', range: [20, 22] }
    ];
    var hourCatRows = catList.slice(0, 8).map(function (c) {
      var hc = hourCat[c.name] || {};
      var vals = hourBuckets.map(function (b) {
        var v = 0;
        for (var h = b.range[0]; h <= b.range[1]; h++) v += hc[h] || 0;
        return v;
      });
      var tot = vals.reduce(function (s, v) { return s + v; }, 0) || 1;
      return { category: c.name, values: vals, shares: vals.map(function (v) { return v / tot; }) };
    });

    // 7) KPI 마감
    var saleRevenue = dayList.reduce(function (s, d) { return s + Math.max(0, d.revenue); }, 0);
    var kpiOut = {
      revenue: kpi.revenue,
      qty: kpi.qty,
      receipts: receiptsN,
      atv: receiptsN ? kpi.revenue / receiptsN : 0,
      items: receiptsN ? kpi.qty / receiptsN : 0,
      discountRate: kpi.normal ? 1 - kpi.revenue / kpi.normal : 0,
      returnRevenue: Math.abs(kpi.returnRevenue),
      returnRate: saleRevenue ? Math.abs(kpi.returnRevenue) / saleRevenue : 0,
      styles: Object.keys(styleAgg).length,
      days: dayList.length,
      dailyAvg: dayList.length ? kpi.revenue / dayList.length : 0,
      multiShare: basket.multiShare,
      avgLines: basket.avgLines
    };

    return {
      meta: ds.meta,
      kpi: kpiOut,
      daily: dayList,
      weekday: wk,
      hourly: hr,
      category: catList,
      brand: brandList,
      gender: (function () {
        var g = {};
        recs.forEach(function (row) {
          var k = styleGen[row[3]];
          if (!g[k]) g[k] = { name: k, revenue: 0, qty: 0 };
          g[k].revenue += row[7] || 0; g[k].qty += row[5] || 0;
        });
        var tot = Object.keys(g).reduce(function (s, k) { return s + Math.max(0, g[k].revenue); }, 0) || 1;
        return Object.keys(g).map(function (k) { return { name: k, revenue: g[k].revenue, qty: g[k].qty, share: Math.max(0, g[k].revenue) / tot }; })
          .sort(function (a, b) { return b.revenue - a.revenue; });
      })(),
      size: {
        letters: sizeRows(sizeL, ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', 'FREE']),
        waist: sizeRows(sizeW, ['허리 24–28', '허리 29–32', '허리 33+']),
        etc: sizeRows(sizeX, null).slice(0, 8)
      },
      color: colorList,
      taxFree: tfOut,
      discount: { segments: discSeg, avgRate: kpiOut.discountRate },
      topStyles: topStyles,
      basket: basket,
      hourBuckets: hourBuckets,
      hourCategory: hourCatRows,
      styleNames: styles.map(function (s) { return s[1]; }),
      styleCodes: styles.map(function (s) { return s[0]; }),
      styleCats: styleCat
    };
  };

  MS.dayTypeOf = dayTypeOf;
})(typeof window !== 'undefined' ? window : globalThis);

if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.MS;
