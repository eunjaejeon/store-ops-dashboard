/* 테스트 공용 — 실제 index.html 에 로컬 실데이터 스크립트를 되붙인다.
   공개 index.html 은 실데이터를 암호문(data/encrypted-bundle.json)으로만 싣기 때문에,
   실데이터를 보는 테스트(jsdom)는 이 함수로 data/store-data.js 등을 직접 붙인다.
   실데이터 파일이 없는 공개 상태에서는 그대로(데모) 둔다. */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const REAL = ['data/store-data.js', 'data/sales-seed.js', 'data/vm-data.js'];

function hasRealData() {
  return REAL.every((f) => fs.existsSync(path.join(root, f)));
}

function withRealData(html) {
  if (!hasRealData()) return html;
  const tags = REAL.map((f) => '<script src="' + f + '"></script>').join('\n');
  return html.replace(/(<script src="js\/store-config\.js)/, tags + '\n$1');
}

module.exports = { withRealData, hasRealData };
