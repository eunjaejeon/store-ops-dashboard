/* 데모 매장 평면도 — 실데이터가 없을 때만 사용됩니다.
   실제 성수이로점 도면이 아니라, 같은 구조(존별 벽면 행잉/아일랜드/테이블/선반)를
   가진 가상 매장이다. */
window.SEONGSUIRO_FLOORPLAN = window.SEONGSUIRO_FLOORPLAN || {
  meta: {
    source: '데모 매장 평면도 (가상)',
    versions: 'demo',
    generatedAt: '2026-12-03',
    basis: '데모 — 실제 매장 도면 아님'
  },
  store: {
    salesArea: '데모', shop: '데모', fittingRoom: '데모', counter: '데모',
    storage: '데모', staffOffice: '데모', entrance: '데모 매장 입구'
  },
  zones: {
    m1: { label: 'M1', gender: '남성', position: '입구 정면', fixtures: [
      { type: 'wall-hang', count: 2, label: '벽면 행잉 2기', hang: true, fold: false, note: '', evidence: 'demo' },
      { type: 'table', count: 1, label: '테이블 1기', hang: false, fold: true, note: '', evidence: 'demo' }
    ], note: '데모' },
    m2: { label: 'M2', gender: '남성', position: '매장 안쪽', fixtures: [
      { type: 'island-hang', count: 4, label: '아일랜드 행잉 4기', hang: true, fold: true, note: '', evidence: 'demo' }
    ], note: '데모' },
    m3: { label: 'M3', gender: '남성', position: '안쪽 모서리', fixtures: [
      { type: 'island-hang', count: 5, label: '아일랜드 행잉 5기', hang: true, fold: true, note: '', evidence: 'demo' }
    ], note: '데모' },
    m4: { label: 'M4', gender: '남성', position: '입구 유리면', fixtures: [
      { type: 'wall-hang', count: 4, label: '유리면 행잉 4기', hang: true, fold: false, note: '', evidence: 'demo' }
    ], note: '데모' },
    w1: { label: 'W1', gender: '우먼', position: '여성 정면', fixtures: [
      { type: 'island-hang', count: 6, label: '정면 행잉 6기', hang: true, fold: true, note: '', evidence: 'demo' }
    ], note: '데모' },
    w2: { label: 'W2', gender: '우먼', position: '여성 안쪽', fixtures: [
      { type: 'wall-hang', count: 3, label: '벽면 행잉 3기', hang: true, fold: false, note: '', evidence: 'demo' }
    ], note: '데모' },
    bh: { label: 'Beauty & Home', gender: '공용', position: '계단 앞', fixtures: [
      { type: 'shelf', count: 8, label: '선반 8기', hang: false, fold: true, note: '', evidence: 'demo' }
    ], note: '데모' },
    pos: { label: 'POS', gender: '공용', position: '출구', fixtures: [
      { type: 'counter', count: 1, label: '카운터', hang: false, fold: true, note: '', evidence: 'demo' }
    ], note: '데모' },
    ct: { label: 'CT', gender: '공용', position: '스태프룸 옆', fixtures: [], note: '데모' }
  },
  latest: {
    updatedAt: '2026-12-03',
    sources: [{ id: 'demo', label: '데모 조닝 플랜 (가상)', file: 'demo', note: '' }],
    plans: {
      m: { label: 'M 조닝 플랜 (데모)', entrance: '입구 정면', blocks: [
        { id: 'dm-vp', label: '시즌 테마', zoneIds: ['vp'], order: 1, position: '입구 정면 VP',
          fixtures: [{ type: 'island-hang', count: 2, label: '아일랜드 행잉 2기', primary: true, hang: true, fold: true, note: '데모', evidence: 'demo' }], note: '데모' },
        { id: 'dm-m1', label: '남성 아우터', zoneIds: ['m1'], order: 2, position: '입구 안쪽',
          fixtures: [{ type: 'wall-hang', count: 2, label: '벽면 행잉 2기', primary: true, hang: true, fold: false, note: '데모', evidence: 'demo' }], note: '데모' },
        { id: 'dm-m2', label: '남성 상의', zoneIds: ['m2'], order: 3, position: '매장 안쪽',
          fixtures: [{ type: 'island-hang', count: 4, label: '아일랜드 행잉 4기', primary: true, hang: true, fold: true, note: '데모', evidence: 'demo' }], note: '데모' },
        { id: 'dm-m3', label: '남성 팬츠', zoneIds: ['m3'], order: 4, position: '안쪽 모서리',
          fixtures: [{ type: 'island-hang', count: 5, label: '아일랜드 행잉 5기', primary: true, hang: true, fold: true, note: '데모', evidence: 'demo' }], note: '데모' },
        { id: 'dm-m4', label: '남성 유틸리티', zoneIds: ['m4'], order: 5, position: '입구 유리면',
          fixtures: [{ type: 'wall-hang', count: 4, label: '유리면 행잉 4기', primary: true, hang: true, fold: false, note: '데모', evidence: 'demo' }], note: '데모' }
      ] },
      w: { label: 'W 조닝 플랜 (데모)', entrance: '중앙', blocks: [
        { id: 'dw-w1', label: '우먼 아우터', zoneIds: ['w1'], order: 1, position: '여성 정면',
          fixtures: [{ type: 'island-hang', count: 6, label: '정면 행잉 6기', primary: true, hang: true, fold: true, note: '데모', evidence: 'demo' }], note: '데모' },
        { id: 'dw-w2', label: '우먼 니트', zoneIds: ['w2'], order: 2, position: '여성 안쪽',
          fixtures: [{ type: 'wall-hang', count: 3, label: '벽면 행잉 3기', primary: true, hang: true, fold: false, note: '데모', evidence: 'demo' }], note: '데모' },
        { id: 'dw-w3', label: '우먼 팬츠', zoneIds: ['w3'], order: 3, position: '여성 안쪽',
          fixtures: [{ type: 'island-hang', count: 3, label: '아일랜드 행잉 3기', primary: true, hang: true, fold: true, note: '데모', evidence: 'demo' }], note: '데모' },
        { id: 'dw-w4', label: '우먼 베이직', zoneIds: ['w4'], order: 4, position: '여성 중앙',
          fixtures: [{ type: 'table', count: 1, label: '테이블 1기', primary: true, hang: false, fold: true, note: '데모', evidence: 'demo' }], note: '데모' }
      ] }
    }
  },
  areaMap: {
    'm1': 'm1', 'm2': 'm2', 'm3': 'm3', 'm4': 'm4',
    'w1': 'w1', 'w2': 'w2', 'w3': 'w1', 'w4': 'w1',
    'vp': 'm4', 'vp-ut': 'm4', 'vp-poet': 'w1',
    'm1-al': 'm1', 'm1-coat': 'm1', 'm2-ww1': 'm2', 'm2-ww2': 'm2',
    'm3-ng': 'm3', 'm4-den': 'm4', 'm5-nb': 'm1',
    'f1-he': 'm2', 'f1-plus': 'w1', 'f1-cw': 'w1', 'f1-cg': 'w1',
    'f2-wk': 'w2', 'f2-cf': 'w2', 'f2-ef': 'w2',
    'w1-cl': 'w1', 'w2-dg': 'w2', 'w2-knit': 'w2',
    'w3-sg': 'w1', 'w4-basic': 'w1', 'w5-gp': 'w2', 'w6-den': 'w2',
    'w-cotton': 'w1',
    'acc': 'pos', 'home': 'bh'
  },
  assumptions: ['데모 데이터입니다.']
};
