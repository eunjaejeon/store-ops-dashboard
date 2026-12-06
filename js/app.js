/* =====================================================================
   앱 셸 — 탭 전환 / 토스트 / 초기화
   ===================================================================== */
(function (global) {
  'use strict';
  var MS = global.MS = global.MS || {};

  var toastWrap = null;

  MS.toast = function (message, type) {
    if (!toastWrap) toastWrap = document.getElementById('toastWrap');
    if (!toastWrap) return;
    var node = document.createElement('div');
    node.className = 'toast ' + (type || '');
    node.textContent = message;
    toastWrap.appendChild(node);
    requestAnimationFrame(function () { node.classList.add('on'); });
    setTimeout(function () {
      node.classList.remove('on');
      setTimeout(function () { node.remove(); }, 240);
    }, type === 'bad' ? 4200 : 2600);
  };

  var TABS = ['sales', 'customer', 'schedule', 'vm', 'ops', 'stock'];
  var TITLES = {
    sales: ['매출 · 주간 조닝', '주차별 매출·상품군·조닝 추이와 전주 대비 급증·급락 상품을 한 화면에 봅니다.'],
    customer: ['고객 · 동반구매', '요일·시간대·사이즈·컬러·영수증 구성과 함께 팔리는 조합을 봅니다.'],
    schedule: ['WWS · DWS 스케줄', '마오·고정휴무·희망휴무 충돌을 자동으로 막고, DWS에 붙여넣을 표를 만들어 줍니다.'],
    vm: ['차주 레이아웃 · VM', 'B200 등급·판매·재고·입고를 모아 차주 우선순위와 진열 계획을 만듭니다.'],
    ops: ['도면 · 조닝맵', '최신 M/W 조닝 도면과 매장 평면도의 구역·집기 구성을 봅니다.'],
    stock: ['재고 · 입고 관리', '재고 수량·부족 상품·입고 예정과 파일 업로드를 관리합니다.']
  };

  function switchTab(name) {
    if (TABS.indexOf(name) < 0) name = 'sales';
    document.querySelectorAll('.nav button').forEach(function (b) {
      var on = b.dataset.tab === name;
      b.classList.toggle('active', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    TABS.forEach(function (key) {
      var view = document.getElementById('view-' + key);
      if (view) view.hidden = key !== name;
    });
    if ((name === 'vm' || name === 'ops' || name === 'stock') && MS.VMUI) {
      try { MS.VMUI.render(); } catch (e) { console.error(e); }
    }
    if (name === 'customer' && MS.Dashboard) { try { MS.Dashboard.resize(); } catch (e) {} }
    var t = TITLES[name] || TITLES.sales;
    document.getElementById('pageTitle').textContent = t[0];
    document.getElementById('pageSub').textContent = t[1];
    window.scrollTo(0, 0);
    try { localStorage.setItem('seongsuiro.tab', name); } catch (e) {}
  }
  MS.showTab = switchTab;

  /* 앱 초기화 — 잠금 해제(또는 데모 선택) 뒤에 한 번 실행된다 */
  function bootApp() {
    document.querySelectorAll('.nav button').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.dataset.tab); });
    });

    document.getElementById('btnJumpUpload').addEventListener('click', function () {
      switchTab('stock');
      var card = document.getElementById('dataCard');
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(function () { document.getElementById('dropZone').classList.add('over'); }, 350);
      setTimeout(function () { document.getElementById('dropZone').classList.remove('over'); }, 1400);
    });

    var topbar = document.getElementById('topbar');
    window.addEventListener('scroll', function () {
      topbar.classList.toggle('scrolled', window.scrollY > 8);
    }, { passive: true });

    // 데이터 · 스케줄 초기화
    try {
      MS.Dashboard.init();
    } catch (e) {
      console.error(e);
      MS.toast('대시보드 초기화 중 오류: ' + e.message, 'bad');
    }
    try {
      MS.ScheduleUI.init();
      var tm = MS.ScheduleUI && MS.ScheduleUI.state && MS.ScheduleUI.state();
      if (tm && tm.templates) MS.TEMPLATES = tm.templates;
      MS.ScheduleUI.render();
    } catch (e2) {
      console.error(e2);
      MS.toast('스케줄 초기화 중 오류: ' + e2.message, 'bad');
    }
    try {
      if (MS.VMUI) MS.VMUI.init();
    } catch (e3) {
      console.error(e3);
      MS.toast('레이아웃 모듈 초기화 중 오류: ' + e3.message, 'bad');
    }
    try {
      if (MS.WeeklyUI) MS.WeeklyUI.init();
    } catch (e4) {
      console.error(e4);
    }
    try {
      if (MS.CompareUI) MS.CompareUI.init();
    } catch (e5) {
      console.error(e5);
    }

    var last = 'sales';
    try { last = localStorage.getItem('seongsuiro.tab') || 'sales'; } catch (e) {}
    switchTab(last);
    document.documentElement.dataset.ready = '1';
  }

  document.addEventListener('DOMContentLoaded', function () {
    toastWrap = document.getElementById('toastWrap');

    var lockBtn = document.getElementById('btnLock');
    if (lockBtn) lockBtn.addEventListener('click', function () {
      if (MS.toast) MS.toast('데이터를 잠그고 화면을 새로 고칩니다.', 'bad');
      if (MS.Lock) MS.Lock.lock();
    });

    // 실데이터는 잠금 해제 뒤에야 준비된다 — 그때까지 앱을 시작하지 않는다
    if (MS.Lock && MS.Lock.start) MS.Lock.start(bootApp);
    else bootApp();
  });
})(window);
