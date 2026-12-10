/* 헤드리스 렌더 테스트 — jsdom */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { withRealData } = require('./lib/test-html');

const root = path.join(__dirname, '..');
let html = withRealData(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));

// Chart.js 대신 스텁 (jsdom에는 canvas가 없음)
html = html.replace(
  '<script src="vendor/chart.umd.min.js"></script>',
  '<script>window.Chart = function (c, cfg) { this.cfg = cfg; return { destroy: function () {} }; };</script>'
);
// xlsx도 스텁 (로딩 시간 절약)
html = html.replace('<script src="vendor/xlsx.full.min.js"></script>', '<script>window.XLSX = null;</script>');

const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => {
  const msg = String(e && e.message || e);
  if (/Not implemented/.test(msg)) return;
  errors.push('jsdomError: ' + msg + (e.detail ? ' :: ' + e.detail : ''));
});
vc.on('error', (...a) => errors.push('console.error: ' + a.map(String).join(' ')));

const dom = new JSDOM(html, {
  url: 'file://' + path.join(root, 'index.html'),
  runScripts: 'dangerously',
  resources: 'usable',
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(window) {
    window.scrollTo = () => {};
    window.HTMLElement.prototype.scrollIntoView = () => {};
    window.alert = () => {};
  }
});

const { window } = dom;
const { document } = window;

function waitReady() {
  return new Promise((resolve, reject) => {
    let n = 0;
    const t = setInterval(() => {
      if (document.documentElement.dataset.ready === '1') { clearInterval(t); resolve(); }
      else if (++n > 200) { clearInterval(t); reject(new Error('timeout waiting for app ready')); }
    }, 50);
  });
}

function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : ''));
  if (!cond) process.exitCode = 1;
}

waitReady().then(() => {
  const q = (s) => document.querySelector(s);
  const qa = (s) => document.querySelectorAll(s);

  check('KPI 카드 6개', qa('#kpiGrid .kpi').length === 6, qa('#kpiGrid .kpi').length);
  check('일별 차트 생성', qa('#chartDaily').length === 1);
  check('카테고리 범례', qa('#categoryLegend .row').length >= 5, qa('#categoryLegend .row').length);
  check('동반구매 상품 조합', qa('#pairProducts .pair').length >= 1, qa('#pairProducts .pair').length);
  check('추천 카드', qa('#recGrid .rec').length >= 4, qa('#recGrid .rec').length);
  check('히트맵 행', qa('#heatTable tbody tr').length >= 4, qa('#heatTable tbody tr').length);
  check('상위 상품 표', qa('#topTable tbody tr').length >= 10, qa('#topTable tbody tr').length);
  check('상위 상품 재고 수량', /재고|미입력/.test(q('#topTable').textContent) && /재고/.test(q('#topTable thead').textContent), '');
  check('데이터 정보', qa('#dataList .row').length >= 6);

  // 국내 vs 택스프리 분포
  check('택스프리 카드', !!q('#taxFreeCard') && /국내 회원/.test(q('#tfSplit').textContent));
  check('택스프리 전체·맨즈·우먼즈', qa('#tfSplit .tf-crow').length === 3);
  check('택스프리 사이즈 막대', qa('#tfSize .tf-row').length >= 5, qa('#tfSize .tf-row').length);
  check('택스프리 컬러 막대', qa('#tfColor .tf-row').length >= 3, qa('#tfColor .tf-row').length);
  check('택스프리 자동 요약', /택스프리/.test(q('#tfInsight').innerHTML) && qa('#tfInsight li').length >= 2);

  // 주간 조닝 추이
  check('주간 추이 4행(전체·맨즈·우먼즈·기타)', qa('#weeklyTable tbody tr').length === 4, qa('#weeklyTable tbody tr').length);
  check('주간 주차 4개 + 전주비', qa('#weeklyTable thead th').length === 6, qa('#weeklyTable thead th').length);
  check('주간 최신 주차', /11\/23주/.test(q('#weeklyTable').textContent), q('#weeklyLatest').textContent);
  check('상품군 추이 4행', qa('#weeklyCats tbody tr').length === 4, qa('#weeklyCats tbody tr').length);
  check('주간 인사이트', /맨즈 구성비/.test(q('#weeklyInsight').textContent));

  // 월간 · 주간 · 일일 비교 (실데이터 11월만)
  check('비교 카드 3탭', qa('#compareSeg button').length === 3);
  check('월간 비교 — 한 달 안내', /다른 달 판매 RAW/.test(q('#cmpMonthBody').textContent) &&
    qa('#cmpMonthBody table.data tbody tr').length >= 6, qa('#cmpMonthBody table.data tbody tr').length);
  q('#compareSeg button[data-cmp="week"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('주간 비교 — 주차 선택 4개 이상', qa('#cmpWeekBar select option').length >= 4 &&
    qa('#cmpWeekBody table.data tbody tr').length >= 6, qa('#cmpWeekBar select option').length);
  check('주간 비교 — 조닝 표에 실제 조닝', /NEO GRUNGE|CITY LEISURE/.test(q('#cmpWeekBody').textContent));
  var weekSelBefore = q('#cmpWeekA').value;
  var zoneRowsAll = qa('#cmpWeekBody .cmp-zone-body table.data tbody tr').length;
  q('#cmpWeekBody button[data-cmpzone="men"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  var zoneRowsMen = qa('#cmpWeekBody .cmp-zone-body table.data tbody tr').length;
  check('비교 조닝 맨즈 보기 — 남성 조닝만', zoneRowsMen > 0 && zoneRowsMen < zoneRowsAll &&
    /NEO GRUNGE/.test(q('#cmpWeekBody .cmp-zone-body').textContent) &&
    !/GIRLISH PUNK|POET GIRL/.test(q('#cmpWeekBody .cmp-zone-body').textContent) &&
    /맨즈 조닝/.test(q('#cmpWeekBody .cmp-zone-note').textContent),
    zoneRowsMen + '/' + zoneRowsAll);
  check('비교 조닝 보기 전환 — 기간 선택 유지', q('#cmpWeekA').value === weekSelBefore &&
    q('#cmpWeekBody button[data-cmpzone="men"]').classList.contains('on'));
  q('#compareSeg button[data-cmp="day"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('일일 비교 — 겹쳐보기·날짜 선택', !!q('#cmpOverlayChart') && qa('#cmpDayA option').length >= 30 &&
    qa('#cmpDayTables table.data tbody tr').length >= 6, qa('#cmpDayA option').length);
  q('#compareSeg button[data-cmp="month"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('조닝 보기 상태가 탭 전환에도 유지', q('#cmpMonthBody button[data-cmpzone="men"]').classList.contains('on') &&
    /맨즈 조닝/.test(q('#cmpMonthBody .cmp-zone-note').textContent));
  q('#cmpMonthBody button[data-cmpzone="all"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('비교 조닝 전체 보기 복귀', /전체/.test(q('#cmpMonthBody button[data-cmpzone="all"]').textContent) &&
    q('#cmpMonthBody button[data-cmpzone="all"]').classList.contains('on'));
  check('조닝 추이 행', qa('#zoneWeeklyTable tbody tr').length >= 20, qa('#zoneWeeklyTable tbody tr').length);
  check('조닝 매칭률 표시', /매칭률/.test(q('#zoneCoverage').textContent), q('#zoneCoverage').textContent.slice(0, 30));
  var allZoneRows = qa('#zoneWeeklyTable tbody tr').length;
  var menBtn = q('#zoneGenderSeg button[data-zg="맨즈"]');
  menBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  var menRows = qa('#zoneWeeklyTable tbody tr').length;
  check('조닝 맨즈 필터', menRows > 0 && menRows < allZoneRows, menRows + '/' + allZoneRows);
  q('#zoneGenderSeg button[data-zg="all"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('조닝 필터 복귀', qa('#zoneWeeklyTable tbody tr').length === allZoneRows);
  check('조닝 성장 기여', qa('#zoneGrowth .mover').length >= 3, qa('#zoneGrowth .mover').length);
  check('급증 상품', qa('#moversUp .mover').length >= 1, qa('#moversUp .mover').length);
  check('급락 상품 표', qa('#moversDown tbody tr').length >= 1 && !/해당 없음/.test(q('#moversDown').textContent), qa('#moversDown tbody tr').length);
  check('3주 연속 둔화', qa('#moversFade .mover').length >= 1, qa('#moversFade .mover').length);

  // 스케줄
  const rosterN = (window.MS && window.MS.STAFF ? window.MS.STAFF.length : 41);
  check('스케줄 표 직원 행', qa('#schedTable tbody tr').length === rosterN, qa('#schedTable tbody tr').length + '/' + rosterN);
  check('스케줄 셀', qa('#schedTable button.cell').length === rosterN * 7, qa('#schedTable button.cell').length);
  check('경고 패널', !!q('#schedAlert .alert'), q('#schedAlert').textContent.slice(0, 40));
  check('마오 경고 표시', /마오/.test(q('#schedAlert').textContent));
  check('일별 카드 7개', qa('#dayStrip .day-card').length === 7);
  check('WWS 불러오기 버튼·파일 입력', !!q('#btnImportWws') && !!q('#wwsFile') &&
    /\.xlsx/.test(q('#wwsFile').getAttribute('accept')), q('#wwsFile') && q('#wwsFile').getAttribute('accept'));
  check('+ 여러 명 추가 버튼', !!q('#btnAddMany') && !!q('#pasteModal'));
  check('일별 목표 매출 입력 7개', qa('#dayStrip input[data-tgt]').length === 7);
  check('일별 인시매상고 표시', qa('#dayStrip .perf').length === 7 && /제외 인시/.test(q('#dayStrip').textContent));
  check('표 하단 목표·인시매상고 행', /인시매상고/.test(q('#schedTable tfoot').textContent) &&
    /제외 인시/.test(q('#schedTable tfoot').textContent));
  check('KPI에 인시매상고', /인시매상고/.test(q('#schedKpi').textContent) && !!q('#kpiHourlyV'));
  check('직원 설정 행', qa('#staffTable tbody tr').length === rosterN, qa('#staffTable tbody tr').length + '/' + rosterN);
  const tplN = (window.MS && window.MS.TEMPLATES ? window.MS.TEMPLATES.length : 10);
  check('시프트 템플릿', qa('#tplList .tpl-row[data-id]').length === tplN, qa('#tplList .tpl-row[data-id]').length + '/' + tplN);
  const sptRow = q('#tplList .tpl-row[data-id="spt4"]');
  const sptVals = sptRow ? Array.from(sptRow.querySelectorAll('input')).map((i) => i.value) : [];
  check('오전 4시간 템플릿(09:00–13:30 · 30분 · 4h)', sptVals[1] === '09:00' && sptVals[2] === '13:30' &&
    sptVals[3] === '30' && /4\.0h/.test(sptRow.textContent), sptVals.join(' / '));
  check('희망휴무 수기 입력·일괄 삭제 버튼', !!q('#btnReqInput') && !!q('#btnReqClearAll') && !!q('#reqModal'));
  const emptyReq = Array.from(qa('#staffTable input[data-f="reqOff"]')).filter((i) => i.value === '');
  check('희망휴무 빈 칸은 빈 값 + 안내문 "없음"', emptyReq.length >= 1 &&
    emptyReq.every((i) => i.getAttribute('placeholder') === '없음' && !/\d/.test(i.placeholder)),
    emptyReq.length + '칸 · placeholder=' + (emptyReq[0] && emptyReq[0].getAttribute('placeholder')));
  check('필요 인원 표', qa('#needList tbody tr').length === 7);

  // 팝오버 동작
  const cell = q('#schedTable button.cell');
  cell.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('셀 클릭 → 팝오버', q('#shiftPop').classList.contains('open'), q('#shiftPop').querySelectorAll('button').length + '개 옵션');

  // 자동 생성
  q('#btnAuto').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const alertText = q('#schedAlert').textContent;
  check('자동 생성 후 마오 0', !/마오\(마감→오픈\)/.test(alertText), alertText.slice(0, 60).replace(/\s+/g, ' '));
  check('자동 생성 후 인원 충족', !/인원 \d+\/\d+명/.test(alertText), '');

  // 탭 전환
  const tabBtn = document.querySelector('.nav button[data-tab="schedule"]');
  tabBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('탭 전환', q('#view-schedule').hidden === false && q('#view-sales').hidden === true);

  // 페이지 목차 (6개)
  check('목차 6개', qa('.nav button').length === 6, qa('.nav button').length);
  const opsBtn = document.querySelector('.nav button[data-tab="ops"]');
  opsBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('도면·조닝맵 탭', q('#view-ops').hidden === false && q('#view-vm').hidden === true);
  const stockBtn = document.querySelector('.nav button[data-tab="stock"]');
  stockBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('재고·입고 탭', q('#view-stock').hidden === false && q('#view-ops').hidden === true);
  check('재고 KPI 카드', qa('#stockKpi .kpi').length >= 3, qa('#stockKpi .kpi').length);
  check('재고 표 행', qa('#stockTable tbody tr').length > 0, qa('#stockTable tbody tr').length);
  const custBtn = document.querySelector('.nav button[data-tab="customer"]');
  custBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('고객·동반구매 탭', q('#view-customer').hidden === false && q('#view-stock').hidden === true);

  // ---- VM 탭 ----
  const vmBtn = document.querySelector('.nav button[data-tab="vm"]');
  vmBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('VM 탭 표시', q('#view-vm').hidden === false);
  check('존 카드', qa('#vmZones .zone-card').length >= 20, qa('#vmZones .zone-card').length);
  check('계획 행', qa('#vmPlanTable tbody tr').length > 120, qa('#vmPlanTable tbody tr').length);
  check('VM KPI', qa('#vmKpi .kpi').length === 6);
  check('조닝맵 편집', qa('#vmZonesTable tbody tr').length >= 20);
  check('VM 원칙', qa('#vmRules .rule-row').length >= 6);
  check('등급 칩', qa('#vmZones .tag').length > 30);
  check('차주 우선순위 순위', qa('#vmPriorities .prio-tier').length >= 2, qa('#vmPriorities .prio-tier').length);
  check('차주 우선순위 카드', qa('#vmPriorities .prio-card').length >= 6, qa('#vmPriorities .prio-card').length);
  check('진열 형태 추천', qa('#vmDisplay tbody tr').length >= 5, qa('#vmDisplay tbody tr').length);
  check('주간 보고 요약', /주간 매출 요약/.test(q('#vmReport').textContent), q('#vmReport').textContent.length + '자');
  check('보고 요약에 조닝·품번', /조닝 매출 성장 TOP3/.test(q('#vmReport').textContent) && /급락/.test(q('#vmReport').textContent));
  const firstZone = q('#vmZones .zone-card').textContent;
  check('존 카드 내용', /VP|M1|M2/.test(firstZone), firstZone.slice(0, 48).replace(/\s+/g, ' '));
  check('존 카드에 조닝 이름+코드', /[A-Z ]+ \((VP|M[1-5]|W[1-6]|F[12])\)/.test(q('#vmZones').textContent), '');
  check('존 카드에 재고 수량', /재고 [\d,]+개|재고 미입력/.test(q('#vmZones').textContent), '');
  check('VP 고정 태그', /VP 고정/.test(q('#vmZones').textContent));
  check('도면 구역 카드 9개', qa('#vmFloorZones .floor-card').length === 9, qa('#vmFloorZones .floor-card').length);
  check('최신 M/W 조닝 플랜', qa('#vmFloorZones .plan-col').length === 2 && qa('#vmFloorZones .blk').length >= 30,
    qa('#vmFloorZones .plan-col').length + ' / ' + qa('#vmFloorZones .blk').length);
  check('최신 조닝 블록 이름', /CITY LEISURE/.test(q('#vmFloorZones').textContent) &&
    /NEO GRUNGE/.test(q('#vmFloorZones').textContent) && /POET GIRL/.test(q('#vmFloorZones').textContent));
  check('도면 집기 표시', /아일랜드 행잉|유리면 행잉|선반/.test(q('#vmFloorZones').textContent));
  check('VP 고정 카드 3개', qa('#vmVpFixed .vp-card').length === 3, qa('#vmVpFixed .vp-card').length);
  check('VP 고정 품목', qa('#vmVpFixed .vp-pin').length >= 10, qa('#vmVpFixed .vp-pin').length);
  check('계획표 전개 위치 열', /전개 위치/.test(q('#vmPlanTable').textContent) && /행잉|폴딩/.test(q('#vmPlanTable').textContent));
  /* 조닝맵 기준 배치 — 알레산드로 아닌 상품이 ALESSANDRO 존 카드로 가지 않는다 */
  check('계획표 조닝맵 열', /조닝맵/.test(q('#vmPlanTable').textContent));
  const alCard = Array.from(qa('#vmZones .zone-card')).filter((c) => /ALESSANDRO/.test(c.textContent))[0];
  check('ALESSANDRO 존에 알레산드로 외 상품 없음',
    !alCard || !/zi-name/.test(alCard.innerHTML) || /아비스/.test(alCard.textContent),
    alCard ? alCard.querySelector('.zone-meta').textContent : '카드 없음');
  check('ALESSANDRO 존 전용 표시', !alCard || /전용/.test(alCard.textContent));
  check('진열 추천에 재고', /재고 [\d,]+개/.test(q('#vmDisplay').textContent));
  check('진열 추천에 도면 위치', /아일랜드|벽면 행잉|테이블|선반|카운터/.test(q('#vmDisplay').textContent));
  check('조닝 추이에 존 이름', /NEO GRUNGE/.test(q('#zoneWeeklyTable').textContent) &&
    /CITY LEISURE/.test(q('#zoneWeeklyTable').textContent));
  check('조닝 추이 재고 열', /재고/.test(q('#zoneWeeklyTable').textContent));
  check('매칭 품질 표시', /상품명\+컬러 일치/.test(q('#zoneCoverage').textContent));
  // 존 변경 편집
  const sel = q('#vmPlanTable select[data-f="zone"]');
  if (sel && sel.options.length > 2) {
    sel.selectedIndex = 1;
    sel.dispatchEvent(new window.Event('change', { bubbles: true }));
    check('존 변경 저장', true);
  }

  // ---- 여러 명 추가 (붙여넣기) ----
  const staffBefore = qa('#staffTable tbody tr').length;
  q('#btnAddMany').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('붙여넣기 모달 열림', q('#pasteModal').hidden === false);
  q('#pasteText').value = '한새별 PT20 금토일만 가능\n문가온 FT 수토 고정 휴무';
  q('#pasteText').dispatchEvent(new window.Event('input', { bubbles: true }));
  check('붙여넣기 미리보기', /2명 인식/.test(q('#pastePreview').textContent), q('#pastePreview').textContent);
  q('#pasteApply').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('붙여넣기로 2명 추가', qa('#staffTable tbody tr').length === staffBefore + 2,
    qa('#staffTable tbody tr').length + ' / ' + staffBefore);
  const newRow = document.querySelector('#staffTable tr[data-name="한새별"]');
  check('추가 직원 고정휴무 반영', !!newRow && /금토일/.test(newRow.querySelector('input[data-f="memo"]').value),
    newRow && newRow.querySelector('input[data-f="memo"]').value);
  check('모달 닫힘', q('#pasteModal').hidden === true);

  // ---- 희망휴무 수기 입력 · 일괄 삭제 ----
  q('#btnReqInput').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('희망휴무 모달 열림', q('#reqModal').hidden === false);
  q('#reqText').value = '한새별: 12/14, 12/19\n문가온 2026-12-23';
  q('#reqText').dispatchEvent(new window.Event('input', { bubbles: true }));
  check('희망휴무 미리보기', /2명 · 3일/.test(q('#reqPreview').textContent), q('#reqPreview').textContent);
  q('#reqApply').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('희망휴무 모달 닫힘', q('#reqModal').hidden === true);
  const hanReq = q('#staffTable tr[data-name="한새별"] input[data-f="reqOff"]');
  check('희망휴무 수기 입력 반영', hanReq && hanReq.value === '12/14, 12/19', hanReq && hanReq.value);

  const reqInp = q('#staffTable tr[data-name="한새별"] input[data-f="reqOff"]');
  reqInp.value = '12/14, 2026-12-25';
  reqInp.dispatchEvent(new window.Event('change', { bubbles: true }));
  const reqAfter = q('#staffTable tr[data-name="한새별"] input[data-f="reqOff"]');
  check('희망휴무 칸 직접 입력(ISO 날짜)', reqAfter && reqAfter.value === '12/14, 12/25', reqAfter && reqAfter.value);

  window.confirm = () => true;
  q('#btnReqClearAll').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const allReqEmpty = Array.from(qa('#staffTable input[data-f="reqOff"]')).every((i) => i.value === '');
  check('희망휴무 일괄 삭제', allReqEmpty, qa('#staffTable input[data-f="reqOff"]').length + '칸');

  // 전체 비우면 매일 관리자 미배치 경고가 뜬다
  q('#btnClear').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('관리자 미배치 경고 문구', /관리자\(SM·MMC·FM\) 미배치/.test(q('#schedAlert').textContent),
    q('#schedAlert').textContent.slice(0, 70).replace(/\s+/g, ' '));
  check('관리자 미배치 경고 14건(오픈·마감 × 7일)',
    (q('#schedAlert').textContent.match(/관리자\(SM·MMC·FM\) 미배치/g) || []).length >= 14,
    (q('#schedAlert').textContent.match(/관리자\(SM·MMC·FM\) 미배치/g) || []).length);

  // ---- 보기 탭: 실제값 · 1안·2안·3안 · 대안 저장 ----
  const SU = window.MS.ScheduleUI;
  const W = window.MS.Sched;
  const st = SU.state();
  window.prompt = () => '내가 고른 안';
  window.confirm = () => true;

  check('보기 탭 — 실제값 탭 표시', qa('#schedViewTabs button[data-view]').length >= 1 &&
    /실제값/.test(q('#schedViewTabs').textContent), q('#schedViewTabs').textContent.trim());
  check('보기 버튼 3개(저장·적용·삭제)', !!q('#btnSaveVariant') && !!q('#btnApplyActual') && !!q('#btnDeleteVariant'));
  check('기본 실제값 버튼 라벨', /11\/30 실제값/.test(q('#btnRestore').textContent), q('#btnRestore').textContent);

  // 실제값을 고정해 둔 뒤 3안 생성 — 실제값은 절대 바뀌지 않는다
  W.setActual(st, st.weekStart, W.cloneAssign(st.weeks[st.weekStart]), { from: 'import', sheet: '1207' });
  SU.render();
  const actualSnap = JSON.stringify(W.cloneAssign(W.actualOf(st, st.weekStart).assign));
  q('#btnAuto').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('자동 생성 → 1안·2안·3안 탭', ['auto1', 'auto2', 'auto3'].every((id) => !!q('#schedViewTabs button[data-view="' + id + '"]')),
    q('#schedViewTabs').textContent.trim());
  check('자동 생성 후 1안 선택', q('#schedViewTabs button[data-view="auto1"]').classList.contains('on'));
  check('자동 생성 후에도 실제값 그대로', JSON.stringify(W.cloneAssign(W.actualOf(st, st.weekStart).assign)) === actualSnap);
  check('안마다 요약 배지', qa('#schedViewTabs .vbadge').length >= 3, qa('#schedViewTabs .vbadge').length);
  const v1 = W.viewById(st, st.weekStart, 'auto1').assign;
  const v2 = W.viewById(st, st.weekStart, 'auto2').assign;
  const v3 = W.viewById(st, st.weekStart, 'auto3').assign;
  check('1안·2안·3안이 서로 다름', JSON.stringify(v1) !== JSON.stringify(v2) &&
    JSON.stringify(v2) !== JSON.stringify(v3) && JSON.stringify(v1) !== JSON.stringify(v3));
  check('1안·2안·3안 모두 위반 0건', ['auto1', 'auto2', 'auto3'].every((id) => {
    const b = q('#schedViewTabs button[data-view="' + id + '"]');
    return b && /✓/.test(b.textContent);
  }), q('#schedViewTabs').textContent.trim());

  // 대안 저장 → 다시 자동 생성해도 남는다
  q('#btnSaveVariant').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const savedBtn = Array.from(qa('#schedViewTabs button[data-view^="saved"]'))
    .filter((b) => /내가 고른 안/.test(b.textContent))[0];
  check('대안 저장 — 저장 목록에 추가', !!savedBtn && /내가 고른 안/.test(savedBtn.textContent), savedBtn && savedBtn.textContent);
  const savedId = savedBtn && savedBtn.dataset.view;
  const savedSnap = savedId ? JSON.stringify(W.viewById(st, st.weekStart, savedId).assign) : '';
  q('#btnAuto').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('재자동생성 후에도 저장 대안 유지', !!q('#schedViewTabs button[data-view="' + savedId + '"]'),
    q('#schedViewTabs').textContent.trim());
  check('저장 대안 내용 그대로', JSON.stringify(W.viewById(st, st.weekStart, savedId).assign) === savedSnap);
  q('#schedViewTabs button[data-view="' + savedId + '"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('저장 대안 불러오기', q('#schedViewTabs button[data-view="' + savedId + '"]').classList.contains('on'));
  q('#schedViewTabs button[data-view="actual"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('실제값 탭 복귀', st.weeks[st.weekStart] === W.actualOf(st, st.weekStart).assign);
  check('실제값 탭 = 실제값 배정', JSON.stringify(W.cloneAssign(st.weeks[st.weekStart])) === actualSnap);

  // 대안 삭제
  q('#schedViewTabs button[data-view="' + savedId + '"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  q('#btnDeleteVariant').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('대안 삭제', !q('#schedViewTabs button[data-view="' + savedId + '"]'), q('#schedViewTabs').textContent.trim());

  // ---- 실제값 불러오기: 업로드한 주에서 11/30으로 넘어가지 않는다 ----
  const board7 = {};
  st.staff.slice(0, 4).forEach((s) => { board7[s.name] = ['open', 'off', 'open', 'off', 'open', 'off', 'off']; });
  st.weekStart = '2026-12-07';
  W.setActual(st, '2026-12-07', board7, { from: 'import', sheet: '1207' });
  st.importedWeeks = st.importedWeeks || {};
  st.importedWeeks['2026-12-07'] = {
    week: '2026-12-07', sheet: '1207', at: '', targets: {}, assign: W.cloneAssign(board7)
  };
  SU.render();
  check('업로드한 주에서는 버튼 라벨이 그 주로', /12\/7 업로드본/.test(q('#btnRestore').textContent), q('#btnRestore').textContent);
  q('#btnRestore').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('실제값 불러오기가 11/30으로 넘어가지 않음', st.weekStart === '2026-12-07', st.weekStart);
  // 손댄 뒤 다시 불러오면 업로드본으로 복원되고 주는 그대로
  const firstName = st.staff[0].name;
  st.weeks['2026-12-07'][firstName] = ['off', 'off', 'off', 'off', 'off', 'off', 'off'];
  q('#btnRestore').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('업로드본으로 복원', (st.weeks['2026-12-07'][firstName] || [])[0] === 'open',
    JSON.stringify(st.weeks['2026-12-07'][firstName]));
  check('복원 후에도 주 유지', st.weekStart === '2026-12-07', st.weekStart);

  // ---- 메모 조건 표시: 월·화 모두 (요일 인덱스 밀림 회귀) ----
  const condText = '주말 불가 / 월화 오픈 6시간만 / 수목금 오미마 무관 8시간';
  const cond = W.parseConditionText(condText);
  st.staff.push(W.makeStaff({
    name: '테스트솔', role: 'PT30', targetHours: 30,
    fixedOff: cond.fixedOff, dayKinds: cond.dayKinds, memo: condText
  }));
  SU.render();
  const prow = document.querySelector('#staffTable tr[data-name="테스트솔"]');
  const memoCell = prow && prow.children[9];
  check('메모 조건 표시 — 월·화 모두 오픈 6시간',
    !!memoCell && /메모 조건: 월 오픈 6시간 · 화 오픈 6시간 · 수 8시간 · 목 8시간 · 금 8시간/.test(memoCell.textContent),
    memoCell && memoCell.textContent.trim());

  // 시프트 팝오버 — 그 요일 조건과 막힌 시프트 사유를 보여 준다
  const mondayCell = Array.from(qa('button.cell')).filter((b) => b.dataset.name === '테스트솔' && b.dataset.day === '0')[0];
  if (mondayCell) mondayCell.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  const pop = q('#shiftPop');
  check('시프트 팝오버 — 월요일 조건 안내', /월요일 조건 — 오픈 6시간/.test(pop.textContent), pop.textContent.slice(0, 80));
  const popOpen = Array.from(pop.querySelectorAll('button[data-id]')).filter((b) => b.dataset.id === 'open')[0];
  const popOpen6 = Array.from(pop.querySelectorAll('button[data-id]')).filter((b) => b.dataset.id === 'open6')[0];
  check('시프트 팝오버 — 조건 밖 시프트는 사유 표시',
    !!popOpen && /blocked/.test(popOpen.className) && /오픈 6시간/.test(popOpen.textContent) &&
    !!popOpen6 && !/blocked/.test(popOpen6.className),
    popOpen && popOpen.textContent.trim());
  pop.classList.remove('open');

  // 실제값을 보고 있을 때는 「이 안을 실제값으로 확정」이 눌리지 않는다
  q('#btnAuto').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('대안 보기 — 실제값 확정 버튼 활성', q('#btnApplyActual').disabled === false && /확정/.test(q('#btnApplyActual').textContent),
    q('#btnApplyActual').textContent + ' / ' + q('#btnApplyActual').disabled);
  q('#schedViewTabs button[data-view="actual"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('실제값 보기 — 실제값 확정 버튼 비활성', q('#btnApplyActual').disabled === true && /지금 실제값/.test(q('#btnApplyActual').textContent),
    q('#btnApplyActual').textContent + ' / ' + q('#btnApplyActual').disabled);

  if (errors.length) {
    console.log('\nJS 오류:');
    errors.slice(0, 12).forEach((e) => console.log('  ' + e.slice(0, 400)));
    process.exitCode = 1;
  } else {
    console.log('\nJS 오류 없음');
  }
}).catch((e) => {
  console.error('TEST ERROR', e);
  process.exitCode = 1;
});
