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

  var TITLES = {
    sales: ['매출 · 고객 구매 특징', '판매 RAW를 분석해 매장 고객의 구매 특징과 진열 계획을 제안합니다.'],
    schedule: ['WWS · DWS 스케줄', '마오·고정휴무·희망휴무 충돌을 자동으로 막고, DWS에 붙여넣을 표를 만들어 줍니다.'],
    vm: ['차주 레이아웃 · VM', 'B200 등급·판매·재고·입고와 주간 조닝 추이를 모아 차주 우선순위와 진열 계획을 만듭니다.']
  };

  function switchTab(name) {
    document.querySelectorAll('.nav button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === name);
    });
    document.getElementById('view-sales').hidden = name !== 'sales';
    document.getElementById('view-schedule').hidden = name !== 'schedule';
    var vmView = document.getElementById('view-vm');
    if (vmView) vmView.hidden = name !== 'vm';
    if (name === 'vm' && MS.VMUI) { try { MS.VMUI.render(); } catch (e) { console.error(e); } }
    var t = TITLES[name] || TITLES.sales;
    document.getElementById('pageTitle').textContent = t[0];
    document.getElementById('pageSub').textContent = t[1];
    window.scrollTo(0, 0);
    try { localStorage.setItem('seongsuiro.tab', name); } catch (e) {}
  }

  document.addEventListener('DOMContentLoaded', function () {
    toastWrap = document.getElementById('toastWrap');

    document.querySelectorAll('.nav button').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.dataset.tab); });
    });

    document.getElementById('btnJumpUpload').addEventListener('click', function () {
      switchTab('sales');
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

    var last = 'sales';
    try { last = localStorage.getItem('seongsuiro.tab') || 'sales'; } catch (e) {}
    switchTab(last);
    document.documentElement.dataset.ready = '1';
  });
})(window);
