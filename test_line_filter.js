// Sport category pills switch in place: no full render (no refetch, no rebuild of banner/nav/pill bar).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(__dirname + '/public/app.js', 'utf8');
let n = 0; const t = (name, fn) => { fn(); console.log('OK', name); n++; };
const fnBody = name => { const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); } } };
t('category pill tap filters in place instead of calling render()', () => {
  const bind = fnBody('bindLineFilter');
  assert.doesNotMatch(bind, /render\(\)/); assert.match(bind, /showLineFilter\(/);
  const show = fnBody('showLineFilter');
  assert.match(show, /linesInFilter\(linesShown\)/); assert.match(show, /list\.innerHTML/);
  assert.doesNotMatch(show, /api\(/); assert.doesNotMatch(show, /A\.innerHTML/);
  assert.match(show, /scrollTo/); assert.match(show, /bindBets\(linesShown\)/);
});
t('Líneas and Reales wrap the cards in #lineList and remember the loaded lines', () => {
  assert.equal((src.match(/<div id="lineList">/g) || []).length, 2);
  assert.equal((src.match(/linesShown = ls;/g) || []).length, 2);
});
t('admin settle category chips only repaint the settle list', () => {
  const i = src.indexOf("[data-admin-sport]').forEach(b => b.onclick");
  const block = src.slice(i, i + 1200);
  assert.match(block, /#settleList/); assert.match(block, /list\.innerHTML = adminSettleCards\(ls\)/);
});
console.log(n, 'tests ok');
