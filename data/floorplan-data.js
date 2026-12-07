/* 성수이로점 평면도 판독 데이터 (공개 배포용)
   근거: 무신사스탠다드-평면도-성수이로점.pdf (15p)
         V1(p.7–p.10) / V2(p.11–p.15) 도면의 존 경계·집기 기호·치수 표기.
   집기 종류는 도면의 집기 사각형(행잉 바 3~4열)과 'TABLE' 레이블, 벽면 부착 여부로 판독했다. */
window.SEONGSUIRO_FLOORPLAN = window.SEONGSUIRO_FLOORPLAN || {
  meta: {
    source: '성수이로점 평면도 (무신사스탠다드-평면도-성수이로점.pdf · 15p)',
    versions: 'V1 p.7–10 · V2 p.11–15 · 동선도 p.1–5',
    generatedAt: '2026-12-03',
    basis: '도면 집기 기호·치수(mm) 판독. 집기 명칭은 매장 관용 표기(벽면 행잉 / 아일랜드 행잉 / 테이블 폴딩 / 선반).'
  },
  store: {
    salesArea: '916.48㎡ / 277.23PY',
    shop: '765.52㎡ / 231.56PY',
    fittingRoom: '52.41㎡ · 13실',
    counter: '44.34㎡ · POS 2 · 카운터 5',
    storage: '120.99㎡ · RACK 84',
    staffOffice: '34.50㎡',
    entrance: '대각 모서리(성수이로변 유리면) — M4 유리면 행잉이 점두'
  },
  zones: {
    m1: {
      label: "M1 (M's VP)", gender: '남성',
      position: '입구 정면 · MAN 사인 아래 · 스텝실 앞',
      fixtures: [
        { type: 'wall-hang', count: 2, label: '벽면 행잉 2기 (1,500 / 1,180)', primary: true, hang: true, fold: false, note: 'MAN 사인 좌우 벽면', evidence: 'p.7 · p.15' },
        { type: 'table', count: 1, label: '테이블 1기 (1,500)', hang: false, fold: true, note: '도면에 TABLE 레이블', evidence: 'p.7' },
        { type: 'mannequin', count: 4, label: '마네킹·콰트로 1~4', hang: false, fold: false, note: '점두 연출', evidence: 'p.8 번호 1~4' }
      ],
      note: 'VP 성격 — 시즌 테마·신상을 마네킹과 테이블로 먼저 보여 주는 자리.'
    },
    m2: {
      label: 'M2', gender: '남성',
      position: '매장 안쪽 좌측(스태프룸·CT 아래) · 대각 유리면',
      fixtures: [
        { type: 'island-hang', count: 5, label: '아일랜드 행잉 5기 (1,200/1,400/1,630/1,630/1,765)', primary: true, hang: true, fold: true, note: '1열 5기 · V3에서는 2열 10기', evidence: 'p.15 · p.3' },
        { type: 'wall-hang', count: 4, label: '유리면 벽 행잉 4기 (1,155/1,500/1,705)', hang: true, fold: false, note: '대각 유리면', evidence: 'p.15' }
      ],
      note: '아일랜드 집기 상단은 행잉, 하단은 폴딩 적재.'
    },
    m3: {
      label: 'M3', gender: '남성',
      position: '매장 가장 안쪽 좌측 모서리 · CT 인접',
      fixtures: [
        { type: 'island-hang', count: 7, label: '아일랜드 행잉 7기 (2열 4+3 · 1,200~1,630)', primary: true, hang: true, fold: true, note: 'V2 도면 2열', evidence: 'p.14 · p.15' },
        { type: 'wall-hang', count: 3, label: '유리면 벽 행잉 3기 (1,140/1,155/1,680)', hang: true, fold: false, note: '대각 유리면', evidence: 'p.15' }
      ],
      note: '행잉 비중이 가장 높은 남성 존 — 아우터·데님 행잉에 적합.'
    },
    m4: {
      label: "M4 (M's VP)", gender: '남성',
      position: '입구 대각 모서리(성수이로 유리면)',
      fixtures: [
        { type: 'wall-hang', count: 6, label: '점두 유리면 행잉 6기 (1,200/1,230/1,240/1,455)', primary: true, hang: true, fold: false, note: '외부에서 바로 보이는 유리면', evidence: 'p.14 · p.15' },
        { type: 'mannequin', count: 2, label: '입구 마네킹', hang: false, fold: false, note: '모서리 연출', evidence: 'p.14' }
      ],
      note: '점두 VP — 유리면 행잉이라 아우터·시즌 컬러를 앞세우는 자리.'
    },
    w1: {
      label: "W1 (W's VP · +뷰티홈)", gender: '우먼',
      position: '여성 정면(입구 우측) · Beauty & Home 앞',
      fixtures: [
        { type: 'island-hang', count: 10, label: '여성 정면 행잉 2열 10기 (1,235/1,585/1,725)', primary: true, hang: true, fold: true, note: '마주 보는 2열 구조', evidence: 'p.3 · p.15' },
        { type: 'wall-hang', count: 3, label: 'Beauty & Home 벽면 행잉 3기 (1,200/1,265)', hang: true, fold: false, note: '뷰티홈 경계', evidence: 'p.15' },
        { type: 'shelf', count: 12, label: 'Beauty 6 + Home 6 선반', hang: false, fold: true, note: '도면 BEAUTY(6)·HOME(6)', evidence: 'p.3 · p.15' }
      ],
      note: '여성 VP — 정면 2열 행잉이 주력, 뷰티홈 선반이 뒤에 붙는다.'
    },
    w2: {
      label: 'W2 (+FR)', gender: '우먼',
      position: '여성 우측 · 곡선 벽 · 피팅룸 앞',
      fixtures: [
        { type: 'wall-hang', count: 4, label: '곡선 벽 행잉 4기 (1,075/1,110/1,115/1,910)', primary: true, hang: true, fold: false, note: 'R1,925 곡선 벽', evidence: 'p.15' },
        { type: 'island-hang', count: 4, label: '아일랜드 행잉 4기 (1,380/1,440/1,960)', hang: true, fold: true, note: '피팅룸 방향', evidence: 'p.15' }
      ],
      note: '곡선 벽 행잉은 원피스·코트 실루엣 노출에 유리.'
    },
    bh: {
      label: 'Beauty & Home', gender: '공용',
      position: '계단 앞 · 여성 정면 안쪽',
      fixtures: [
        { type: 'shelf', count: 12, label: 'BEAUTY 6 + HOME 6 선반', hang: false, fold: true, note: '평면도 녹색 선반 라인', evidence: 'p.3 · p.15' }
      ],
      note: '홈·뷰티는 선반 진열 — 행잉 없음.'
    },
    pos: {
      label: 'POS · 카운터', gender: '공용',
      position: '피팅룸 옆 · 출구 동선',
      fixtures: [
        { type: 'counter', count: 2, label: 'POS 2 · 카운터 5', hang: false, fold: true, note: '잡화·소품 진열', evidence: 'p.7 범례' }
      ],
      note: '양말·액세서리 등 동반구매 소품 자리.'
    },
    ct: {
      label: 'CT (Custom T-shirt)', gender: '공용',
      position: 'M2 위쪽 · 스태프룸 옆',
      fixtures: [
        { type: 'counter', count: 1, label: 'CT 존 카운터', hang: false, fold: true, note: '커스텀 존', evidence: 'p.7' }
      ],
      note: '커스텀 접수 공간 — 일반 진열 대상 아님.'
    }
  },
  /* ---------- 최신 조닝 도면 (2026-12 기준) ----------
     M: SEONGSU IRO ZONNING PLAN (M) — 남성 최신 조닝 도면
     W: SEONGSU IRO ZONNING PLAN (W 공통) — 여성 최신 조닝 도면
     A: [성수이로점] 조닝맵_확정본 (4월 오픈) — 집기 치수·패널 레전드 참고
     구역 블록 순서(order)는 입구에서 안쪽으로 가는 순서다. */
  latest: {
    updatedAt: '2026-12-03',
    sources: [
      { id: 'm', label: 'SEONGSU IRO ZONNING PLAN (M)', file: 'IMG_8022', note: '남성 최신 조닝 도면' },
      { id: 'w', label: 'SEONGSU IRO ZONNING PLAN (W 공통)', file: 'IMG_8021', note: '여성 최신 조닝 도면' },
      { id: 'a', label: '조닝맵 확정본 (4월 오픈)', file: 'PDF', note: '집기 치수·패널 레전드(고층/저층 CP판넬 900·1200)' }
    ],
    plans: {
      m: {
        label: 'M 조닝 플랜', entrance: '우측 하단 대각 모서리 (CITY LEISURE)',
        blocks: [
          { id: 'm-cl', label: 'CITY LEISURE', zoneIds: ['vp'], order: 1,
            position: '입구 우측 대각 모서리 · VP',
            fixtures: [{ type: 'island-hang', count: 4, label: '아일랜드 행잉 4기', primary: true, hang: true, fold: true, note: '입구에서 바로 보이는 대각 1열', evidence: 'M 조닝 도면' }],
            note: '시즌 VP — 입구에서 행잉·마네킹으로 바로 노출' },
          { id: 'm-nb', label: 'NEW BASIC', zoneIds: ['m5-nb'], order: 2,
            position: '입구 안쪽 중앙',
            fixtures: [
              { type: 'table', count: 1, label: '대형 테이블 1기', primary: true, hang: false, fold: true, note: '도면 회색 테이블 블록', evidence: 'M 조닝 도면' },
              { type: 'island-hang', count: 2, label: '아일랜드 행잉 2기', hang: true, fold: true, note: '', evidence: 'M 조닝 도면' }
            ], note: '기본 상품 — 테이블 폴딩 중심' },
          { id: 'm-kh', label: '키스해링', zoneIds: ['f1-he'], order: 3,
            position: '중앙 컬래버 블록',
            fixtures: [{ type: 'island-hang', count: 1, label: '아일랜드 행잉 1기', primary: true, hang: true, fold: true, note: '컬래버 전용 소형 집기', evidence: 'M 조닝 도면' }],
            note: '컬래버·그래픽 라인 자리' },
          { id: 'm-al', label: 'ALESSANDRO PUNGETTI', zoneIds: ['m1-al'], order: 4,
            position: '중앙 우측',
            fixtures: [
              { type: 'island-hang', count: 2, label: '아일랜드 행잉 2기', primary: true, hang: true, fold: true, note: '', evidence: 'M 조닝 도면' },
              { type: 'wall-hang', count: 1, label: '벽면 행잉 1기', hang: true, fold: false, note: '', evidence: 'M 조닝 도면' }
            ], note: '컨템포러리 — 아일랜드 2기 중심' },
          { id: 'm-suede', label: 'SUEDE JK & VICTORIA WOOL', zoneIds: ['m1-coat'], order: 5,
            position: '중앙 우측 · 피팅룸 앞',
            fixtures: [
              { type: 'wall-hang', count: 2, label: '벽면 행잉 2기', primary: true, hang: true, fold: false, note: '', evidence: 'M 조닝 도면' },
              { type: 'island-hang', count: 1, label: '아일랜드 행잉 1기', hang: true, fold: true, note: '', evidence: 'M 조닝 도면' }
            ], note: '스웨이드 재킷·울 — 실루엣 유지' },
          { id: 'm-ng', label: 'NEO GRUNGE', zoneIds: ['m3-ng'], order: 6,
            position: '중앙 대각 1열',
            fixtures: [{ type: 'island-hang', count: 4, label: '아일랜드 행잉 4기', primary: true, hang: true, fold: true, note: '대각으로 이어지는 1열', evidence: 'M 조닝 도면' }],
            note: '데님·그런지 — 대각 아일랜드 1열' },
          { id: 'm-den', label: 'ESSENTIAL DENIM', zoneIds: ['m4-den'], order: 7,
            position: '상단 중앙 벽면 + 중앙 아일랜드',
            fixtures: [
              { type: 'island-hang', count: 4, label: '아일랜드 행잉 4기', primary: true, hang: true, fold: true, note: '', evidence: 'M 조닝 도면' },
              { type: 'wall-hang', count: 2, label: '벽면 행잉 2기', hang: true, fold: false, note: '상단 벽', evidence: 'M 조닝 도면' }
            ], note: '데님 — 아일랜드 + 벽면' },
          { id: 'm-cp', label: 'CURVED PANTS', zoneIds: [], order: 8,
            position: 'NEO GRUNGE 옆 소형',
            fixtures: [{ type: 'island-hang', count: 1, label: '아일랜드 행잉 1기', primary: true, hang: true, fold: true, note: '소형 블록', evidence: 'M 조닝 도면' }],
            note: '커브드 팬츠 전용 소형 진열' },
          { id: 'm-ww', label: 'WORK WEAR (+UTILITY)', zoneIds: ['m2-ww1', 'm2-ww2', 'vp-ut'], order: 9,
            position: '좌측 대각 2열',
            fixtures: [{ type: 'island-hang', count: 5, label: '아일랜드 행잉 5기 (2열)', primary: true, hang: true, fold: true, note: '유틸리티 포함', evidence: 'M 조닝 도면' }],
            note: '워크웨어·유틸리티 — 대각 아일랜드 2열' },
          { id: 'm-uw', label: 'UNDER WEAR & ACC', zoneIds: ['acc'], order: 10,
            position: '상단 좌측 벽면',
            fixtures: [{ type: 'wall-hang', count: 2, label: '벽면 행잉·선반 2기', primary: true, hang: true, fold: true, note: '상단 벽 스트립', evidence: 'M 조닝 도면' }],
            note: '이너·잡화 — 벽면 스트립' },
          { id: 'm-heat', label: 'HEATANDARD', zoneIds: [], order: 11,
            position: '상단 좌측', fixtures: [{ type: 'wall-hang', count: 2, label: '벽면 행잉 2기', primary: true, hang: true, fold: false, note: '패키지·세일존', evidence: 'M 조닝 도면' }], note: '패키지·세일' },
          { id: 'm-plus', label: 'PLUS 프리미엄 구스다운', zoneIds: [], order: 12,
            position: '좌측 대각',
            fixtures: [{ type: 'island-hang', count: 1, label: '아일랜드 행잉 1기', primary: true, hang: true, fold: true, note: '', evidence: 'M 조닝 도면' }], note: '프리미엄 구스다운' },
          { id: 'm-cw1', label: 'CITY WORKERS 코듀로이', zoneIds: ['f1-cw'], order: 13,
            position: '좌측 대각 안쪽',
            fixtures: [{ type: 'wall-hang', count: 1, label: '벽면 행잉 1기', primary: true, hang: true, fold: false, note: '', evidence: 'M 조닝 도면' }], note: '' },
          { id: 'm-cw2', label: 'CITY WORKERS 울 셋업 & 몰스킨 & 워셔블', zoneIds: ['f1-cw', 'f2-wk'], order: 14,
            position: '좌측 대각 유리면',
            fixtures: [{ type: 'wall-hang', count: 2, label: '유리면 벽 행잉 2기', primary: true, hang: true, fold: false, note: '대각 유리면', evidence: 'M 조닝 도면' }], note: '' },
          { id: 'm-ef1', label: 'ESSENTIAL FORMAL 캐시미어 코트', zoneIds: [], order: 15,
            position: '좌측 대각',
            fixtures: [{ type: 'wall-hang', count: 1, label: '벽면 행잉 1기', primary: true, hang: true, fold: false, note: '', evidence: 'M 조닝 도면' }], note: '' },
          { id: 'm-ef2', label: 'ESSENTIAL FORMAL 울코트', zoneIds: [], order: 16,
            position: '상단 좌측 벽면',
            fixtures: [{ type: 'wall-hang', count: 1, label: '벽면 행잉 1기', primary: true, hang: true, fold: false, note: '', evidence: 'M 조닝 도면' }], note: '' },
          { id: 'm-ef3', label: 'ESSENTIAL 블레이저 & 슬랙스', zoneIds: [], order: 17,
            position: '상단 벽면',
            fixtures: [{ type: 'wall-hang', count: 2, label: '벽면 행잉 2기', primary: true, hang: true, fold: false, note: '', evidence: 'M 조닝 도면' }], note: '' },
          { id: 'm-rec', label: 'RECOVERY', zoneIds: [], order: 18,
            position: '상단 좌측', fixtures: [{ type: 'lounge', count: 1, label: '라운지', primary: true, hang: false, fold: false, note: '진열 아님', evidence: 'M 조닝 도면' }], note: '휴식 공간' }
        ]
      },
      w: {
        label: 'W 조닝 플랜', entrance: '중앙 CITY LEISURE · BASIC ZONE 앞',
        blocks: [
          { id: 'w-cl', label: 'CITY LEISURE', zoneIds: ['w1-cl'], order: 2,
            position: '중앙 좌측',
            fixtures: [{ type: 'island-hang', count: 2, label: '아일랜드 행잉 2기', primary: true, hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }], note: '' },
          { id: 'w-basic', label: 'BASIC ZONE', zoneIds: ['w4-basic'], order: 3,
            position: '중앙 가로 스트립',
            fixtures: [
              { type: 'wall-hang', count: 2, label: '가로 벽면 행잉 2기', primary: true, hang: true, fold: false, note: '입구 쪽 가로 스트립', evidence: 'W 조닝 도면' },
              { type: 'island-hang', count: 2, label: '아일랜드 행잉 2기', hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }
            ], note: '' },
          { id: 'w-knit', label: 'ESSTENTIAL KNIT_FOCUS ZONE', zoneIds: ['w2-knit'], order: 4,
            position: '중앙 우측 포커스',
            fixtures: [
              { type: 'table', count: 1, label: '포커스 테이블 1기', primary: true, hang: false, fold: true, note: '도면 중첩 사각형 = 포커스 테이블', evidence: 'W 조닝 도면' },
              { type: 'island-hang', count: 1, label: '아일랜드 행잉 1기', hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }
            ], note: '니트 포커스 — 테이블 전면 폴딩' },
          { id: 'w-sg', label: 'SOFT GRANOLRA GIRL', zoneIds: ['w3-sg'], order: 5,
            position: '중앙',
            fixtures: [{ type: 'island-hang', count: 2, label: '아일랜드 행잉 2기', primary: true, hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }], note: '' },
          { id: 'w-dg', label: 'DOWNTOWN GIRL', zoneIds: ['w2-dg'], order: 6,
            position: '우측 대형',
            fixtures: [{ type: 'island-hang', count: 4, label: '아일랜드 행잉 4기 (2열)', primary: true, hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }], note: '' },
          { id: 'w-den', label: 'ESSENTIAL DENIM', zoneIds: ['w6-den'], order: 7,
            position: '중앙 좌측',
            fixtures: [
              { type: 'wall-hang', count: 2, label: '벽면 행잉 2기', primary: true, hang: true, fold: false, note: '', evidence: 'W 조닝 도면' },
              { type: 'island-hang', count: 1, label: '아일랜드 행잉 1기', hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }
            ], note: '' },
          { id: 'w-heat', label: 'HEATANDARD PACKAGE & SALE ZONE', zoneIds: [], order: 8,
            position: '가로 스트립',
            fixtures: [{ type: 'wall-hang', count: 1, label: '벽면 행잉 1기', primary: true, hang: true, fold: false, note: '세일존', evidence: 'W 조닝 도면' }], note: '패키지·세일' },
          { id: 'w-plus', label: 'PLUS', zoneIds: ['f1-plus'], order: 9,
            position: '좌측 대각',
            fixtures: [{ type: 'island-hang', count: 2, label: '아일랜드 행잉 2기', primary: true, hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }], note: '플러스 사이즈' },
          { id: 'w-uw', label: 'UNDER WEAR', zoneIds: [], order: 10,
            position: '좌측',
            fixtures: [{ type: 'shelf', count: 1, label: '선반·행잉 1기', primary: true, hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }], note: '' },
          { id: 'w-cf', label: 'CONTEMPORARY FORMAL', zoneIds: ['f2-cf', 'f1-cg'], order: 11,
            position: '좌측 대각',
            fixtures: [{ type: 'island-hang', count: 2, label: '아일랜드 행잉 2기', primary: true, hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }], note: '' },
          { id: 'w-ef', label: 'ESSENTIAL FORMAL & SALE', zoneIds: ['f2-ef'], order: 12,
            position: '좌측 대각',
            fixtures: [{ type: 'island-hang', count: 2, label: '아일랜드 행잉 2기', primary: true, hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }], note: '세일 포함' },
          { id: 'w-gp', label: 'GIRLISH PUNK & ESSENTIAL DENIM', zoneIds: ['w5-gp'], order: 13,
            position: '좌측 대각 끝',
            fixtures: [
              { type: 'wall-hang', count: 2, label: '벽면 행잉 2기', primary: true, hang: true, fold: false, note: '', evidence: 'W 조닝 도면' },
              { type: 'island-hang', count: 1, label: '아일랜드 행잉 1기', hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }
            ], note: '' },
          { id: 'w-cotton', label: 'COTTON OUTER & COTTON PANTS', zoneIds: ['w-cotton'], order: 14,
            position: '좌측 끝 대각 유리면',
            fixtures: [{ type: 'wall-hang', count: 2, label: '유리면 벽 행잉 2기', primary: true, hang: true, fold: false, note: '', evidence: 'W 조닝 도면' }], note: '' },
          { id: 'w-poet', label: 'POET GIRL (CASHMERE COAT & VICTORIA WOOL)', zoneIds: ['vp-poet'], order: 1,
            position: '우측 상단 · VP (곡선 벽)',
            fixtures: [
              { type: 'wall-hang', count: 2, label: '곡선 벽 행잉 2기', primary: true, hang: true, fold: false, note: 'R1,925 곡선 벽', evidence: 'W 조닝 도면' },
              { type: 'island-hang', count: 1, label: '아일랜드 행잉 1기', hang: true, fold: true, note: '', evidence: 'W 조닝 도면' }
            ], note: '시즌 VP — 캐시미어 코트·울' }
        ]
      }
    }
  },

  /* 조닝맵 존 → 도면 구역 */
  areaMap: {
    'vp': 'm4', 'vp-ut': 'm4', 'vp-poet': 'w1',
    'm1-al': 'm1', 'm1-coat': 'm1', 'm2-ww1': 'm2', 'm2-ww2': 'm2',
    'm3-ng': 'm3', 'm4-den': 'm4', 'm5-nb': 'm1',
    'f1-he': 'm2', 'f1-plus': 'w1', 'f1-cw': 'm2', 'f1-cg': 'w1',
    'f2-wk': 'm2', 'f2-cf': 'w2', 'f2-ef': 'w2',
    'w1-cl': 'w1', 'w2-dg': 'w2', 'w2-knit': 'w2',
    'w3-sg': 'w1', 'w4-basic': 'w1', 'w5-gp': 'w2', 'w6-den': 'w2',
    'w-cotton': 'w1',
    'acc': 'pos', 'home': 'bh'
  },
  assumptions: [
    '조닝 존 배치·행잉/폴딩 위치는 최신 M(IMG_8022)·W(IMG_8021) 조닝 도면을 1순위로 썼다.',
    '집기 치수·패널(고층/저층 CP판넬 900·1200, 사이드미러, 티공사이드)은 4월 오픈 조닝맵 확정본과 매장 평면도(V2 p.14–15)를 참고했다.',
    '도면에 집기 종류 텍스트가 없어 집기 기호(행잉 바 사각형 / 중첩 사각형 포커스 테이블 / TABLE 레이블 / 선반 라인)로 판독했다.',
    'M5(NEW BASIC)·F1·F2는 최신 도면에서 NEW BASIC·키스해링·WORK WEAR(+UTILITY) 블록으로 대응시켰다.'
  ]
};
