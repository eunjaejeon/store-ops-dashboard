/* 도면 기반 전개 추천 테스트 — 구역별 집기, 행잉/폴딩 선택, 재고 반영 */
const path = require('path');
global.window = global;
const root = path.join(__dirname, '..');
require(path.join(root, 'data/zoning-seed.js'));
require(path.join(root, 'data/floorplan-data.js'));
require(path.join(root, 'js/engine.js'));
require(path.join(root, 'js/zoning.js'));
require(path.join(root, 'js/floorplan.js'));

const MS = global.MS;
const F = MS.Floorplan;
const d = F.data();
let failed = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) failed++;
}

check('도면 데이터 로드', !!d && !!d.zones, d && d.meta.source);
check('구역 9개 (M1–M4 · W1/W2 · B&H · POS · CT)', Object.keys(d.zones).length === 9,
  Object.keys(d.zones).join(','));
check('매장 면적 정보', /916/.test(d.store.salesArea) && /13/.test(d.store.fittingRoom));

const zoneIds = (global.SEONGSUIRO_ZONING.zones || []).map(z => z.id);
const unmapped = zoneIds.filter(id => !F.areaOf(id));
check('모든 조닝 존이 도면 구역에 연결', unmapped.length === 0, '미연결 ' + unmapped.join(',') || '없음');

const map = {
  'vp': 'm4', 'm1-al': 'm1', 'm2-ww1': 'm2', 'm3-ng': 'm3', 'm4-den': 'm4',
  'w1-cl': 'w1', 'w2-dg': 'w2', 'w5-gp': 'w2', 'f2-ef': 'w2',
  'acc': 'pos', 'home': 'bh'
};
Object.keys(map).forEach(k => {
  check('존 → 구역 매핑 ' + k, F.areaOf(k) === map[k], F.areaOf(k));
});

/* 집기 구성 */
const m3 = F.zoneInfo('m3');
check('M3 아일랜드 행잉 7기', m3.fixtures.some(f => f.type === 'island-hang' && f.count === 7));
const m1 = F.zoneInfo('m1');
check('M1 테이블 1기 (도면 TABLE)', m1.fixtures.some(f => f.type === 'table' && f.fold));
check('M4 점두 유리면 행잉', F.zoneInfo('m4').fixtures.some(f => f.type === 'wall-hang' && /유리면/.test(f.note)));
check('W1 Beauty 6 + Home 6 선반', F.zoneInfo('w1').fixtures.some(f => f.type === 'shelf' && f.count === 12));
check('W2 곡선 벽 행잉', /곡선/.test(F.zoneInfo('w2').fixtures[0].note));

/* 전개 추천 */
function plan(over) {
  return F.plan(Object.assign({ name: '', category: '아우터', cover: 3, stock: 40 }, over), over.zone || 'm3-ng', 1);
}
const p1 = plan({ name: '구스 다운 푸퍼 숏 패딩 재킷', category: '아우터', zone: 'm3-ng' });
check('M3(NEO GRUNGE) 다운 재킷 → 행잉', /행잉/.test(p1.method) && /NEO GRUNGE/.test(p1.place), p1.place + ' / ' + p1.method);
const p2 = plan({ name: '크루 넥 니트', category: '니트·가디건', zone: 'm2-ww2' });
check('M2(WORK WEAR) 니트 → 폴딩', p2.method === '폴딩' && /WORK WEAR/.test(p2.place), p2.place + ' / ' + p2.method);
const p3 = plan({ name: '원피스', category: '원피스·스커트', zone: 'w2-dg' });
check('W2(DOWNTOWN GIRL) 원피스 → 행잉', /행잉/.test(p3.method) && /DOWNTOWN GIRL/.test(p3.place), p3.place);
const p3b = plan({ name: '캐시미어 코트', category: '아우터', zone: 'vp-poet' });
check('POET GIRL VP → 곡선 벽 행잉', /POET GIRL/.test(p3b.place) && /곡선 벽/.test(p3b.fixture || '') || /곡선 벽/.test(p3b.place), p3b.place + ' / ' + (p3b.fixture || ''));
const p4 = plan({ name: '디퓨저', category: '홈', zone: 'home' });
check('홈 → 선반', p4.method === '선반' && /Beauty/.test(p4.place), p4.place);
const p5 = plan({ name: '레더 벨트', category: '액세서리', zone: 'acc' });
check('액세서리 → UNDER WEAR & ACC 벽면', /UNDER WEAR & ACC/.test(p5.place) && /벽면|선반/.test(p5.place), p5.place);

/* 재고 반영 */
const risk = F.plan({ name: '라이트 다운 재킷', category: '아우터', cover: 1.2, stock: 5 }, 'm3-ng', 1);
check('재고 2주 미만 → 앞열·리필', /앞열|리필|사이즈/.test(risk.why), risk.why);
const over = F.plan({ name: '라이트 다운 재킷', category: '아우터', cover: 12, stock: 300 }, 'm3-ng', 1);
check('재고 8주 이상 → 후면·하단', /후면|하단/.test(over.why), over.why);
const incoming = F.plan({ name: '라이트 다운 재킷', category: '아우터', cover: 3, stock: 20, inQty: 12 }, 'm3-ng', 1);
check('당주 입고 → 입구 쪽', /입고/.test(incoming.why), incoming.why);

check('존 요약 문구', /NEO GRUNGE/.test(F.zoneSummary('m3-ng')) && /아일랜드/.test(F.zoneSummary('m3-ng')), F.zoneSummary('m3-ng'));
check('최신 M/W 조닝 도면 반영', (F.latestRows('m').length >= 15) && (F.latestRows('w').length >= 12),
  F.latestRows('m').length + ' / ' + F.latestRows('w').length);
check('최신 도면 블록 매핑', F.blockInfo('m3-ng').areaLabel === 'NEO GRUNGE' && F.blockInfo('vp-poet').areaLabel.indexOf('POET GIRL') === 0,
  F.blockInfo('m3-ng').areaLabel + ' / ' + F.blockInfo('vp-poet').areaLabel);
check('행잉/폴딩 가능 여부', F.canHang('m3-ng') && F.canFold('m1-al') && F.canFold('bh'),
  [F.canHang('m3-ng'), F.canFold('m1-al'), F.canFold('bh')].join(','));
check('도면 판독 전제 기록', (d.assumptions || []).length >= 2, (d.assumptions || []).length + '개');

console.log('');
console.log(failed ? 'FAILED ' + failed : 'ALL PASS');
process.exitCode = failed ? 1 : 0;
