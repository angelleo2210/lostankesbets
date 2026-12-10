// Imported soccer/hockey Hándicap and Total must be .5 lines: prefer a bookmaker's .5 line, derive from a whole line, drop quarter-only.
const assert = require('node:assert/strict');
const odds = require('./odds-api');
const LN = require('./line-normal');
const Alt = require('./alt-lines');
let n = 0; const t = (name, fn) => { fn(); console.log('OK', name); n++; };
const oc = (name, price, point) => ({ name, price, ...(point !== undefined ? { point } : {}) });
const bk = (key, mk) => ({ key, title: key, markets: Object.entries(mk).map(([k, outs]) => ({ key: k, last_update: 'x', outcomes: outs })) });
const ev = (sport_key, home, away, books) => ({ id: 'e1', sport_key, sport_title: 'T', home_team: home, away_team: away, commence_time: new Date(Date.now() + 864e5).toISOString(), bookmakers: books });
const h2h = (h, a) => [oc(h, 150), oc(a, 200), oc('Draw', 230)];
const tot = (L, o, u) => [oc('Over', o, L), oc('Under', u, L)];
const spr = (h, a, ph, oh, oa) => [oc(h, oh, ph), oc(a, oa, -ph)];
const get = (markets, k) => markets.find(m => m.key === k);
const region = e => odds.parseRegionEvents([e])[0];
const hr = e => odds.parseEvents([e])[0];

t('Lyon vs Union Saint-Gilloise (Europa League): handicap +0 is derived to a .5 line, total 2.5 untouched', () => {
  const e = ev('soccer_uefa_europa_league', 'Lyon', 'Union Saint-Gilloise', [bk('draftkings', {
    h2h: h2h('Lyon', 'Union Saint-Gilloise'),
    spreads: spr('Lyon', 'Union Saint-Gilloise', 0, -122, 112),
    totals: tot(2.5, -116, 103) })]);
  const r = region(e), sp = get(r.markets, 'spreads'), tt = get(r.markets, 'totals');
  assert.deepEqual(tt.options.map(o => [o.label, o.point, o.odds]), [['Over', 2.5, -116], ['Under', 2.5, 103]]);
  assert.equal(sp.derived_from, 0);
  assert.deepEqual(sp.options.map(o => [o.label, o.point, o.odds]), [['Lyon', -0.5, 145], ['Union Saint-Gilloise', 0.5, -155]]);
});
t('a .5 line from any bookmaker beats whole/quarter lines; among .5 lines the most even one wins', () => {
  const e = ev('soccer_epl', 'H', 'A', [
    bk('draftkings', { h2h: h2h('H', 'A'), totals: [...tot(3, -110, -110), ...tot(2.75, -105, -115)] }),
    bk('fanduel', { totals: tot(2.5, -140, 120) }),
    bk('pinnacle', { totals: tot(3.5, -120, 100) }),
  ]);
  const tt = get(region(e).markets, 'totals');
  assert.equal(tt.options[0].point, 3.5); assert.equal(tt.options[0].odds, -120); assert.equal(tt.derived_from, undefined);
  const e2 = ev('soccer_epl', 'H', 'A', [bk('draftkings', { totals: tot(2.5, -140, 120) }), bk('fanduel', { totals: tot(3.5, -105, -115) })]);
  assert.equal(get(region(e2).markets, 'totals').options[0].point, 3.5);
});
t('whole totals derive a neighbouring .5 line with the model (3.0 -> 2.5 or 3.5, whichever is more even)', () => {
  const a = get(region(ev('soccer_epl', 'H', 'A', [bk('draftkings', { totals: tot(3, -110, -110) })])).markets, 'totals');
  assert.equal(a.derived_from, 3); assert.equal(a.options[0].point, 2.5); assert.deepEqual(a.options.map(o => o.odds), [-175, 140]);
  const b = get(region(ev('soccer_epl', 'H', 'A', [bk('draftkings', { totals: tot(3, -150, 130) })])).markets, 'totals');
  assert.equal(b.options[0].point, 3.5); assert.deepEqual(b.options.map(o => o.odds), [110, -130]);
  const c = get(region(ev('soccer_epl', 'H', 'A', [bk('draftkings', { totals: tot(4, -120, 100) })])).markets, 'totals');
  assert.equal(c.options[0].point % 1, 0.5); assert.equal(c.derived_from, 4);
});
t('derived totals reproduce the whole-line conditional probability (consistency of the fit)', () => {
  const L = 3, dv = Alt.devig(-130, 110), lambda = LN.solveLambdaWholeTotal(dv.pA, L);
  assert.ok(Math.abs(LN.condOverWhole(L, lambda) - dv.pA) < 1e-6);
});
t('quarter-only lines: market dropped (no half-win modelling); basketball whole lines are converted too', () => {
  const q = region(ev('soccer_epl', 'H', 'A', [bk('draftkings', { h2h: h2h('H', 'A'), totals: tot(2.75, -110, -110), spreads: spr('H', 'A', -0.25, -110, -110) })]));
  assert.ok(!get(q.markets, 'totals')); assert.ok(!get(q.markets, 'spreads')); assert.ok(get(q.markets, 'h2h'));
  const b = region(ev('basketball_nba', 'H', 'A', [bk('draftkings', { totals: tot(224, -110, -110), spreads: spr('H', 'A', -6, -110, -110) })]));
  assert.equal(Math.abs(get(b.markets, 'totals').options[0].point % 1), 0.5); assert.equal(Math.abs(get(b.markets, 'spreads').options[0].point % 1), 0.5);
});
t('hockey: whole total derived; spread 0 derived only if a totals line exists', () => {
  const r = region(ev('icehockey_nhl', 'H', 'A', [bk('draftkings', { totals: tot(6, -110, -110), spreads: spr('H', 'A', 0, -120, 100) })]));
  const tt = get(r.markets, 'totals'), sp = get(r.markets, 'spreads');
  assert.equal(tt.options[0].point % 1, 0.5); assert.equal(sp.options[0].point % 1 !== 0, true); assert.equal(Math.abs(sp.options[0].point) % 1, 0.5); assert.equal(sp.options[1].point, -sp.options[0].point);
  const noTot = region(ev('icehockey_nhl', 'H', 'A', [bk('draftkings', { h2h: h2h('H', 'A'), spreads: spr('H', 'A', 0, -120, 100) })]));
  assert.ok(!get(noTot.markets, 'spreads'));
});
t('soccer spread: whole spread without totals is dropped rather than guessed', () => {
  const r = region(ev('soccer_epl', 'H', 'A', [bk('draftkings', { h2h: h2h('H', 'A'), spreads: spr('H', 'A', 0, -120, 100) })]));
  assert.ok(!get(r.markets, 'spreads'));
});
t('Reales (Hard Rock FL) path: same policy, several points from one bookmaker are split by point', () => {
  const e = ev('soccer_epl', 'H', 'A', [bk('hardrockbet_fl', { h2h: h2h('H', 'A'), totals: [...tot(3, -110, -110), ...tot(2.5, -125, 105)], spreads: spr('H', 'A', 0, -110, -110) })]);
  const r = hr(e), tt = get(r.markets, 'totals'), sp = get(r.markets, 'spreads');
  assert.equal(tt.options[0].point, 2.5); assert.equal(tt.options[0].odds, -125);
  assert.equal(Math.abs(sp.options[0].point) % 1, 0.5);
  const b = hr(ev('basketball_nba', 'H', 'A', [bk('hardrockbet_fl', { totals: tot(220, -110, -110) })]));
  assert.equal(Math.abs(get(b.markets, 'totals').options[0].point % 1), 0.5);
});
t('basketball: NBA total 224 and spread -6 at -110/-110 -> neighbouring .5 lines (Normal SD 18 / 13), no totals needed for spreads', () => {
  const r = region(ev('basketball_nba', 'Celtics', 'Knicks', [bk('draftkings', { totals: tot(224, -110, -110), spreads: spr('Celtics', 'Knicks', -6, -110, -110) })]));
  const tt = get(r.markets, 'totals'), sp = get(r.markets, 'spreads');
  assert.equal(tt.options[0].point, 223.5); assert.deepEqual(tt.options.map(o => o.odds), [-115, -105]); assert.equal(tt.derived_from, 224);
  assert.deepEqual(sp.options.map(o => [o.label, o.point, o.odds]), [['Celtics', -6.5, -105], ['Knicks', 6.5, -115]]);
  const only = region(ev('basketball_nba', 'Celtics', 'Knicks', [bk('draftkings', { spreads: spr('Celtics', 'Knicks', -6, -110, -110) })]));
  assert.equal(get(only.markets, 'spreads').options[0].point, -6.5);
  const ncaa = region(ev('basketball_ncaab', 'H', 'A', [bk('draftkings', { totals: tot(140, -110, -110) })]));
  assert.equal(get(ncaa.markets, 'totals').options[0].point, 139.5);
});
t('basketball: an existing .5 line from another bookmaker is preferred over a whole line and kept as priced', () => {
  const r = region(ev('basketball_nba', 'H', 'A', [bk('draftkings', { totals: tot(224, -110, -110) }), bk('fanduel', { totals: tot(224.5, -108, -112) })]));
  const tt = get(r.markets, 'totals'); assert.equal(tt.options[0].point, 224.5); assert.equal(tt.options[0].odds, -108); assert.equal(tt.derived_from, undefined);
});
t('baseball and other sports are untouched', () => {
  const r = region(ev('baseball_mlb', 'H', 'A', [bk('draftkings', { totals: tot(8, -110, -110) })]));
  assert.equal(get(r.markets, 'totals').options[0].point, 8);
});
console.log(n, 'tests ok');
