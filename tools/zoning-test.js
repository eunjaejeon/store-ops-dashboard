/* 조닝맵 파싱·매칭 테스트 — 존 이름/코드, 상품 목록, 매칭 단계, VP 고정 */
const fs = require('fs');
const path = require('path');
global.window = global;
const root = path.join(__dirname, '..');
require(path.join(root, 'data/sales-seed.js'));
require(path.join(root, 'data/zoning-seed.js'));
require(path.join(root, 'js/engine.js'));
require(path.join(root, 'js/zoning.js'));

const MS = global.MS;
const Z = MS.Zoning;
const zoning = global.SEONGSUIRO_ZONING;
let failed = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra != null ? '  ' + extra : ''));
  if (!cond) failed++;
}

const zones = zoning.zones || [];
const items = zones.reduce((s, z) => s + z.itemCount, 0);
const products = zones.reduce((s, z) => s + (z.products || []).length, 0);

check('존 25개', zones.length === 25, zones.length);
check('상품 목록 1,800건 이상 (12월 조닝맵)', items >= 1800, items);
check('고유 상품명 600개 이상', products >= 600, products);
check('12월 조닝맵 PDF 추출', /12월|85p/.test(zoning.meta.source) && zones.every(z => z.pages), zoning.meta.source.slice(0, 48));

// 존 표시
const labels = zones.map(z => z.label);
check('존 표시 = 이름 (코드)', labels.indexOf('NEO GRUNGE (M3)') >= 0 &&
  labels.indexOf('CITY LEISURE (VP)') >= 0 && labels.indexOf('POET GIRL (VP)') >= 0, labels.slice(0, 4).join(' / '));
check('존 라벨에 코드 중복 없음', new Set(labels).size === labels.length, new Set(labels).size);

// 상품명 분해
const sp = Z.split('[26FW 신상] [시티 레저] 후디드 라이트 다운 재킷 [블루 그레이]');
check('태그·컬러 분리', sp.name === '후디드 라이트 다운 재킷' && sp.color === '블루 그레이' && sp.tags.length === 2,
  JSON.stringify(sp));
const sp2 = Z.split('우먼즈 리버서블 신세틱 스웨이드 시어링 하프 코트 [라이트 브라운]');
check('우먼즈 상품명 유지', sp2.name === '우먼즈 리버서블 신세틱 스웨이드 시어링 하프 코트' && sp2.color === '라이트 브라운');

// 매처
const m = Z.buildMatcher(zoning);
const r1 = m.match('[시티 레저] 후디드 라이트 다운 재킷 [스톤 화이트]', '남성');
check('상품명+컬러 완전 일치 → VP', r1 && r1.zone === 'vp' && r1.quality === 'exact', JSON.stringify(r1));

const r2 = m.match('시어 립스탑 다운 숏 패딩 재킷 [블랙]', '남성');
check('M3 NEO GRUNGE 매칭', r2 && r2.zone === 'm3-ng', JSON.stringify(r2));

// 브랜드·컬래버 전용 존 — 이름이 일부만 겹치는 다른 상품은 들어가지 않는다
const rBrand = m.match('아비스 후디드 다운 재킷 [블랙]', '남성');
check('알레산드로 상품은 ALESSANDRO로', rBrand && rBrand.zone === 'm1-al', JSON.stringify(rBrand));
const rNotBrand = m.match('시어 후디드 다운 재킷 [블랙]', '남성');
check('이름이 겹쳐도 다른 상품은 ALESSANDRO 아님', !rNotBrand || rNotBrand.zone !== 'm1-al', JSON.stringify(rNotBrand));
const rHe = m.match('코르부스 코트 [블랙]', '남성');
check('헬리엇 에밀 컬래버는 Heliot Emil로', rHe && rHe.zone === 'f1-he', JSON.stringify(rHe));

// 성별 — 남성 F1/F2 는 남성 존(12월 조닝맵 표기 F = 층, 여성 F 아님)
const gz = {};
zones.forEach(z => { gz[z.id] = z.gender; });
check('남성 F1 CITY WORKERS · F2 WASHABLE KNIT', gz['f1-cw'] === '남성' && gz['f2-wk'] === '남성',
  gz['f1-cw'] + ' / ' + gz['f2-wk']);
const r3m = m.match('아비스 카고 팬츠 [블랙]', '맨·공용');
check('남성 상품은 남성 존으로', r3m && gz[r3m.zone] === '남성', r3m && r3m.zone + ' ' + gz[r3m.zone]);
const r3w = m.match('우먼즈 플러피 플리스 집업 재킷 [블랙]', '우먼');
check('우먼 상품은 우먼 존으로', r3w && gz[r3w.zone] === '우먼', r3w && r3w.zone + ' ' + gz[r3w.zone]);

// 컬러 무시 매칭
const r4 = m.match('우먼즈 플러피 플리스 집업 재킷 [퍼플]', '우먼');
check('없는 컬러도 상품명으로 매칭', r4 && r4.zone === 'w1-cl' && r4.quality !== 'exact', JSON.stringify(r4));

// 모호성 — 두 존에 같은 이름
const ex = m.explain('우먼즈 기모 커브드 스웨트 팬츠', '우먼');
check('두 존 중복 → 모호 처리', ex.reason === 'ambiguous' && ex.zones.length > 1, JSON.stringify(ex));

// VP 고정
const fixed = zones.filter(z => z.fixed);
check('VP 고정 존 3개', fixed.length === 3 && fixed.every(z => z.code === 'VP'), fixed.map(z => z.label).join(' / '));
check('VP 고정 상품 목록', fixed.every(z => z.itemCount > 0 && z.kind === 'vp'),
  fixed.map(z => z.itemCount).join(' / '));

// 매칭률 (전체 매출 기준)
const ds = MS.fromSeed(global.SEONGSUIRO_SEED);
require(path.join(root, 'js/floorplan.js'));
require(path.join(root, 'js/weekly.js'));
const a = MS.analyze(ds);
const res = MS.Weekly.build(ds, a, { zoning: zoning, vm: global.SEONGSUIRO_VM });
check('매출 매칭률 80% 이상', res.latest.coverage > 0.8, MS.pct(res.latest.coverage, 1));
check('상품 매칭 수 1,600 이상', res.meta.styleZoneMatched >= 1600,
  res.meta.styleZoneMatched + '/' + res.meta.styleCount);
check('품질: 완전 일치가 대부분', res.meta.matchQuality.exact > res.meta.matchQuality.partial * 10,
  JSON.stringify(res.meta.matchQuality));
console.log('');
console.log(failed ? 'FAILED ' + failed : 'ALL PASS');
process.exitCode = failed ? 1 : 0;
