/* 데모 매장 설정 — 공개 배포용. 실데이터가 없을 때만 사용됩니다. */
window.STORE_DATA = window.STORE_DATA || {
  weekStart: '2026-11-30',
  isDemo: true,
  staffRows: [
    ['김하늘','SM','DEMO001','2025-03-02',[3,6],null,'데모 매장',false],
    ['이도윤','FM','DEMO002','2025-04-14',[4,0],null,'데모 매장',false],
    ['박서준','MMC','DEMO003','2026-01-05',[2,5],null,'데모 매장',false],
    ['최지우','FT','DEMO004','2025-08-01',[],null,'',false],
    ['정민재','FT','DEMO005','2025-09-10',[],null,'',false],
    ['강예린','FT','DEMO006','2026-02-20',[],null,'',false],
    ['윤서영','PT30','DEMO007','2025-11-03',[1,3,6],null,'월수토 고정 휴무',false],
    ['임태호','PT30','DEMO008','2026-03-16',[],null,'',false],
    ['한유진','PT30','DEMO009','2026-05-07',[],null,'',false],
    ['오건우','PT20','DEMO010','2025-12-01',[3],null,'수요일 불가',false],
    ['서지안','PT20','DEMO011','2026-04-22',[],[5,6,0],'금토일 가능',false],
    ['문채원','PT20','DEMO012','2026-06-15',[1,4],null,'',false],
  ],
  needs: [
    { open: 2, middle: 0, close: 3 },
    { open: 2, middle: 0, close: 4 },
    { open: 2, middle: 0, close: 4 },
    { open: 2, middle: 0, close: 4 },
    { open: 2, middle: 0, close: 4 },
    { open: 2, middle: 0, close: 5 },
    { open: 2, middle: 0, close: 4 },
  ],
  decTargets: {
    '2026-12-01': 35000000, '2026-12-02': 38000000, '2026-12-03': 30000000,
    '2026-12-04': 36000000, '2026-12-05': 47000000, '2026-12-06': 40000000
  },
  /* 지난주 실제 근무 — 주 목표 시간(풀타이머 40 · PT30 30 · PT20 20)의 기준이 된다 */
  defaultWeek: {
    '김하늘': ['open','close','off','open','close','off','open'],
    '이도윤': ['open','open','close','off','close','open','off'],
    '박서준': ['close','off','open','close','off','open','close'],
    '최지우': ['close','open','off','open','close','off','open'],
    '정민재': ['open','close','open','off','open','off','close'],
    '강예린': ['close','off','close','open','off','open','close'],
    '윤서영': ['off','close','off','open','close6','off','close'],
    '임태호': ['off','open','close','off','off','close6','close'],
    '한유진': ['off','close','off','close','open','off','close6'],
    '오건우': ['off','off','off','off','close','open','close4'],
    '서지안': ['close','off','off','off','off','open','close4'],
    '문채원': ['off','open','off','off','off','close4','close'],
  }
};
