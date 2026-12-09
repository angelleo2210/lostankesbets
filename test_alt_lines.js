// Alternate ("ajustada") lines: Poisson / Normal / Skellam maths, ladders, server-side pricing, tampering, settlement.
const assert = require('node:assert/strict');
const A = require('./alt-lines'); const AutoSettle = require('./auto-settle');
const { open, profit, oddsQualify } = require('./core');
let n = 0; const t = (name, fn) => { fn(); console.log('OK', name); n++; };
const imp = o => o > 0 ? 100 / (o + 100) : -o / (-o + 100);
const O = (odds, point, id, label) => ({ id, outcome: label, label, odds, point });
const tot = (over, under, L, extra = {}) => ({ id: 1, market: 'totals', sport: 'soccer', unit: 'goles', options: [O(over, L, 1, 'Over'), O(under, L, 2, 'Under')], ...extra });
const step = (lad, k) => lad.steps.find(s => s.shift === k);
const pts = lad => lad.steps.map(s => Object.values(s.odds)[0].point);

t('Poisson: solves lambda from the de-vigged pair (zero margin Over/Under 3.5 at +-152 -> lambda 3.2)', () => {
  const lad = A.ladder(tot(152, -152, 3.5)); assert.ok(Math.abs(lad.info.lambda - 3.2) < 0.01, String(lad.info.lambda));
  assert.ok(Math.abs(A.poissonOver(3.5, lad.info.lambda) - 0.5) > 0 && Math.abs(A.poissonOver(3.5, lad.info.lambda) - imp(152) / (imp(152) + imp(-152))) < 1e-6);
  // sanity example from the brief: Over 2.5 ~ -165, Over 1.5 ~ -480 (zero margin)
  assert.equal(step(lad, -1).odds[1].odds, -165); assert.equal(step(lad, -2).odds[1].odds, -480);
  // Under 3.5 at -140 (fair, zero margin): lambda in the 3.2-3.4 range
  const l2 = A.ladder(tot(140, -140, 3.5)); assert.ok(l2.info.lambda > 3.2 && l2.info.lambda < 3.45);
});
t('API line keeps the exact API odds; margin is re-applied on the other lines', () => {
  const line = tot(120, -140, 3.5), lad = A.ladder(line), b = step(lad, 0).odds;
  assert.equal(b[1].odds, 120); assert.equal(b[2].odds, -140); assert.equal(step(lad, 0).odds[1].point, 3.5);
  const f = imp(120) + imp(-140); assert.ok(Math.abs(lad.margin - f) < 1e-9);
  for (const s of lad.steps) { if (s.shift === 0) continue; const sum = imp(s.odds[1].odds) + imp(s.odds[2].odds); assert.ok(Math.abs(sum - f) < 0.035, `shift ${s.shift} overround ${sum} vs ${f}`); }
});
t('totals monotonic: lower line => Over shorter, Under longer; Over+Under never below 100%', () => {
  const lad = A.ladder(tot(-110, -110, 2.5)); let prevO = -1, prevU = 2;
  for (const s of lad.steps) { const o = imp(s.odds[1].odds), u = imp(s.odds[2].odds); assert.ok(o < prevO || prevO === -1 ? true : false); if (prevO !== -1) assert.ok(o <= prevO + 1e-9 && u >= prevU - 1e-9); prevO = o; prevU = u; assert.ok(o + u >= 1 - 1e-9); }
});
t('goal totals range: max 2 from the API line, never below 0.5', () => {
  assert.deepEqual(pts(A.ladder(tot(120, -140, 3.5))), [1.5, 2.5, 3.5, 4.5, 5.5]);
  assert.deepEqual(pts(A.ladder(tot(-120, 100, 2.5))), [0.5, 1.5, 2.5, 3.5, 4.5]);
  assert.deepEqual(pts(A.ladder(tot(-120, 100, 1.5))), [0.5, 1.5, 2.5, 3.5]);
  assert.deepEqual(pts(A.ladder(tot(-300, 240, 0.5))), [0.5, 1.5, 2.5]);
  assert.ok(!pts(A.ladder(tot(120, -140, 3.5))).includes(0.5));
});
t('extreme lines: Over 0.5 very short (no minimum-odds cap), always finite, |odds| >= 100, never above the clamp', () => {
  const lad = A.ladder(tot(-110, -110, 2.5)), o05 = step(lad, -2).odds; assert.equal(o05[1].point, 0.5);
  assert.ok(o05[1].odds <= -1000 && o05[1].odds >= -99900, String(o05[1].odds)); assert.ok(o05[2].odds >= 500);
  const heavy = A.ladder(tot(-2000, 1000, 2.5)); // absurdly short Over: Over 0.5 clamps, never NaN / inside (-100,100)
  for (const s of heavy.steps) for (const v of Object.values(s.odds)) { assert.ok(Number.isInteger(v.odds) && Math.abs(v.odds) >= 100 && Math.abs(v.odds) <= 99900, String(v.odds)); }
  for (const o of [-3000, -9950, -99900]) for (const stake of [1, 7, 100, 12345]) { const p = profit(stake, o); assert.ok(Number.isInteger(p) && p >= 0 && stake + p >= stake); }
});
t('rounding steps are sensible', () => {
  assert.equal(A.roundAmerican(-163), -165); assert.equal(A.roundAmerican(-482), -480); assert.equal(A.roundAmerican(1234), 1250); assert.equal(A.roundAmerican(12345), 12500);
  assert.equal(A.roundAmerican(-100.4), -100); assert.equal(A.roundAmerican(-250000), -99900); assert.equal(A.roundAmerican(99), 100);
});
t('odds-ratio margin keeps both implied probabilities below 1, summing to the overround', () => {
  for (const p of [0.001, 0.2, 0.5, 0.9, 0.999]) for (const f of [1, 1.04, 1.08]) { const [a, b] = A.withMargin(p, f); assert.ok(a < 1 && b < 1 && a > 0 && b > 0); assert.ok(Math.abs(a + b - f) < 1e-6); }
});
t('corners: ~+-4 range and an extra 2.5% margin on adjusted lines', () => {
  const c = tot(-115, -105, 9.5, { unit: 'corners' }), lad = A.ladder(c), g = A.ladder(tot(-115, -105, 9.5));
  assert.equal(lad.name, 'corners'); assert.deepEqual(pts(lad), [5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 12.5, 13.5]);
  assert.ok(Math.abs(lad.margin - g.margin - 0.025) < 1e-9);
  const sum = s => imp(s.odds[1].odds) + imp(s.odds[2].odds); assert.ok(sum(step(lad, 2)) > sum(step(g, 2)) - 0.02); assert.ok(sum(step(lad, 2)) > 1.05);
});
t('NBA total 224.5 at -110/-110: Normal SD 18, +-15 points, symmetric', () => {
  const lad = A.ladder(tot(-110, -110, 224.5, { sport: 'basketball', unit: 'puntos' }));
  assert.equal(lad.kind, 'normal'); assert.equal(lad.info.sd, 18); assert.ok(Math.abs(lad.info.mu - 224.5) < 1e-9);
  assert.equal(lad.steps.length, 31); assert.equal(pts(lad)[0], 209.5); assert.equal(pts(lad)[30], 239.5); assert.ok(pts(lad).every(p => Math.abs(p % 1) === 0.5));
  for (let k = 1; k <= 15; k++) assert.equal(step(lad, k).odds[1].odds, step(lad, -k).odds[2].odds);
  assert.equal(step(lad, 0).odds[1].odds, -110); assert.ok(step(lad, -15).odds[1].odds < -400); assert.ok(step(lad, 15).odds[1].odds > 300);
});
const nbaSpread = () => ({ id: 3, market: 'spreads', sport: 'basketball', home: 'Celtics', away: 'Knicks', options: [O(-110, -6.5, 3, 'Celtics'), O(-110, 6.5, 4, 'Knicks')] });
t('NBA spread -6.5: Normal SD 13, -16.5..+3.5, teams mirror each other', () => {
  const lad = A.ladder(nbaSpread()); assert.equal(lad.kind, 'normal'); assert.equal(lad.info.sd, 13); assert.equal(lad.steps.length, 21);
  assert.deepEqual([step(lad, -10).odds[3].point, step(lad, 10).odds[3].point], [-16.5, 3.5]);
  assert.deepEqual([step(lad, -10).odds[4].point, step(lad, 10).odds[4].point], [16.5, -3.5]);
  assert.equal(step(lad, 0).odds[3].odds, -110); assert.ok(step(lad, -10).odds[3].odds > 250); assert.ok(step(lad, -10).odds[4].odds < -300);
  for (let k = -10; k <= 10; k++) assert.ok(Math.abs(imp(step(lad, k).odds[3].odds) + imp(step(lad, k).odds[4].odds) - lad.margin) < 0.04);
});
const nhlTot = () => ({ id: 5, market: 'totals', sport: 'hockey', unit: 'goles', home: 'Bruins', away: 'Rangers', options: [O(-115, 6.5, 5, 'Over'), O(-105, 6.5, 6, 'Under')] });
const nhlPuck = () => ({ id: 7, market: 'spreads', sport: 'hockey', unit: 'goles', home: 'Bruins', away: 'Rangers', options: [O(150, -1.5, 7, 'Bruins'), O(-180, 1.5, 8, 'Rangers')] });
t('NHL total 6.5 (Poisson, +-2 goals) and puck line -1.5 (Skellam, +-2 goals)', () => {
  assert.deepEqual(pts(A.ladder(nhlTot())), [4.5, 5.5, 6.5, 7.5, 8.5]);
  const lad = A.ladder(nhlPuck(), [nhlTot(), nhlPuck()]); assert.equal(lad.kind, 'skellam'); assert.equal(lad.info.tieBreak, true);
  assert.deepEqual(lad.steps.map(s => s.odds[7].point), [-3.5, -2.5, -1.5, -0.5, 0.5]);
  assert.equal(step(lad, 0).odds[7].odds, 150); assert.equal(step(lad, 0).odds[8].odds, -180);
  assert.ok(Math.abs(lad.info.lambdaHome + lad.info.lambdaAway - lad.info.totalLambda) < 1e-9);
  assert.equal(step(lad, 1).odds[7].odds, step(lad, 2).odds[7].odds); // no ties in hockey: -0.5 == +0.5 == moneyline
  const alone = A.ladder(nhlPuck(), [nhlPuck()]); assert.equal(alone.kind, 'normal'); assert.equal(alone.info.sd, 2.2); // fallback without a Total line
});
const sTot = () => ({ id: 11, market: 'totals', sport: 'soccer', unit: 'goles', home: 'Madrid', away: 'Getafe', options: [O(-120, 2.5, 11, 'Over'), O(100, 2.5, 12, 'Under')] });
const sHcp = () => ({ id: 13, market: 'spreads', sport: 'soccer', unit: 'goles', home: 'Madrid', away: 'Getafe', options: [O(-130, -0.5, 13, 'Madrid'), O(110, 0.5, 14, 'Getafe')] });
t('soccer handicap -0.5 (Skellam from total + spread): range, calibration, monotonic, requires a Total line', () => {
  const lad = A.ladder(sHcp(), [sTot(), sHcp()]); assert.equal(lad.kind, 'skellam'); assert.equal(lad.info.tieBreak, false);
  assert.deepEqual(lad.steps.map(s => s.odds[13].point), [-2.5, -1.5, -0.5, 0.5, 1.5]); assert.deepEqual(lad.steps.map(s => s.odds[14].point), [2.5, 1.5, 0.5, -0.5, -1.5]);
  assert.equal(step(lad, 0).odds[13].odds, -130); assert.equal(step(lad, 0).odds[14].odds, 110);
  // the fitted model reproduces the de-vigged API probability and the Total line
  const T = lad.info.totalLambda; assert.ok(Math.abs(A.poissonOver(2.5, T) - imp(-120) / (imp(-120) + imp(100))) < 1e-6);
  const pmf = A.diffPmf(lad.info.lambdaHome, lad.info.lambdaAway, false); assert.ok(Math.abs(A.pDiffAbove(pmf, 0.5) - imp(-130) / (imp(-130) + imp(110))) < 1e-5);
  assert.ok(lad.info.lambdaHome > lad.info.lambdaAway);
  for (let k = -2; k < 2; k++) assert.ok(imp(step(lad, k).odds[13].odds) < imp(step(lad, k + 1).odds[13].odds)); // easier handicap => shorter price
  assert.equal(A.ladder(sHcp(), [sHcp()]), null); // no Total line => not adjustable
});
t('whole-number and quarter (Asian) base lines are NOT adjustable', () => {
  assert.equal(A.ladder(tot(-110, -110, 3)), null); assert.equal(A.ladder(tot(-110, -110, 2.25)), null);
  const asian = { ...sHcp(), options: [O(-130, -1, 13, 'Madrid'), O(110, 1, 14, 'Getafe')] }; assert.equal(A.ladder(asian, [sTot(), asian]), null);
  assert.throws(() => A.quote(tot(-110, -110, 3), [], 1, 2.5), /no se puede ajustar/);
  assert.equal(A.ladder({ id: 1, market: 'h2h', options: [] }), null);
  assert.equal(A.ladder(tot(-110, -110, 4.5, { sport: 'baseball' })), null);
});
t('quote validates points: range, half-points only, steps of 1.0', () => {
  const l = tot(120, -140, 3.5);
  assert.deepEqual(A.quote(l, [], 1, 1.5).odds, A.ladder(l).steps[0].odds[1].odds); assert.equal(A.quote(l, [], 1, 3.5).adjusted, false);
  for (const bad of [0.5, 6.5, 2, 3, 3.75, NaN, 'x', Infinity]) assert.throws(() => A.quote(l, [], 1, bad), /Línea|fuera/);
  assert.throws(() => A.quote(l, [], 999, 2.5), /no existe/);
  const sp = nbaSpread(); assert.throws(() => A.quote(sp, [], 3, -17.5), /fuera/); assert.ok(A.quote(sp, [], 4, 16.5).odds < -300);
});
t('grade: totals / spreads against the chosen line (push only on whole numbers)', () => {
  const T = { market: 'totals' }, S = { market: 'spreads', home: 'H', away: 'A' };
  assert.equal(A.grade(T, 'Over', 1.5, { home: 1, away: 1 }), 'won'); assert.equal(A.grade(T, 'Over', 2.5, { home: 1, away: 1 }), 'lost'); assert.equal(A.grade(T, 'Under', 2.5, { home: 1, away: 1 }), 'won');
  assert.equal(A.grade(T, 'Over', 2, { home: 1, away: 1 }), 'push'); assert.equal(A.grade(S, 'H', -1.5, { home: 2, away: 0 }), 'won'); assert.equal(A.grade(S, 'H', -2.5, { home: 2, away: 0 }), 'lost');
  assert.equal(A.grade(S, 'A', 1.5, { home: 2, away: 0 }), 'lost'); assert.equal(A.grade(S, 'A', 2.5, { home: 2, away: 0 }), 'won'); assert.equal(A.grade(S, 'A', 2, { home: 2, away: 0 }), 'push');
  assert.throws(() => A.grade(T, 'Over', 1.5, { home: 'x', away: 1 }), /Marcador/);
});
t('grade agrees with auto-settle decideLine for the API line on every score', () => {
  const tl = { market: 'totals', home: 'H', away: 'A', options: [O(-110, 3.5, 1, 'Over'), O(-110, 3.5, 2, 'Under')] };
  const sl = { market: 'spreads', home: 'H', away: 'A', options: [O(-110, -1.5, 3, 'H'), O(-110, 1.5, 4, 'A')] };
  for (let h = 0; h < 8; h++) for (let a = 0; a < 8; a++) {
    for (const l of [tl, sl]) { const d = AutoSettle.decideLine(l, h, a, 'soccer_epl'); assert.equal(d.action, 'settle');
      const w = l.options.find(o => o.id === d.optionId); assert.equal(A.grade(l, w.outcome, w.point, { home: h, away: a }), 'won'); } }
});

// ---------- database / server-side behaviour ----------
const mk = () => { const D = open(':memory:'); D.setupAdmin('admin', '1234'); const u = D.register(D.newInvite(), 'pepe', '1234'); const u2 = D.register(D.newInvite(), 'ana', '1234');
  const coins = id => D.db.prepare('SELECT coins FROM users WHERE id=?').get(id).coins;
  const L = id => D.linesWithAlt().find(l => l.id === id);
  const opt = (lineId, out) => L(lineId).options.find(o => (o.outcome || o.label) === out);
  const count = () => D.db.prepare('SELECT COUNT(*) c FROM bets').get().c + D.db.prepare('SELECT COUNT(*) c FROM parlays').get().c;
  return { D, u, u2, coins, L, opt, count }; };
const soccerEvent = (id, over = 120, under = -140, L = 3.5) => ({ id, title: 'Madrid vs Getafe', home: 'Madrid', away: 'Getafe', unit: 'goles', sport: 'soccer', markets: [
  { key: 'h2h', options: [{ label: 'Madrid', odds: -150 }, { label: 'Getafe', odds: 400 }, { label: 'Draw', odds: 280 }] },
  { key: 'spreads', options: [{ label: 'Madrid', point: -0.5, odds: -130 }, { label: 'Getafe', point: 0.5, odds: 110 }] },
  { key: 'totals', options: [{ label: 'Over', point: L, odds: over }, { label: 'Under', point: L, odds: under }] }] });
t('placeBet: server recomputes the odds, stores point; tampered odds / out-of-range / unsupported points rejected with nothing debited', () => {
  const { D, u, coins, L, opt, count } = mk(); const [w, sp, tl] = D.createEvent(soccerEvent('e1'), 'custom');
  const over = opt(tl, 'Over'), before = coins(u);
  const alt = L(tl).alt; assert.ok(alt); assert.equal(alt.steps.length, 5); assert.ok(L(sp).alt && !L(w).alt);
  const price = alt.steps.find(s => s.shift === -2).odds[over.id]; assert.equal(price.point, 1.5);
  assert.throws(() => D.placeBet(u, over.id, 100, undefined, { point: 1.5, odds: price.odds + 50 }), /cuota cambió/);
  assert.throws(() => D.placeBet(u, over.id, 100, undefined, { point: 1.5, odds: -9999 }), /cuota cambió/);
  assert.throws(() => D.placeBet(u, over.id, 100, undefined, { point: 0.5, odds: -5000 }), /fuera del rango/);
  assert.throws(() => D.placeBet(u, over.id, 100, undefined, { point: 6.5 }), /fuera del rango/);
  assert.throws(() => D.placeBet(u, over.id, 100, undefined, { point: 2 }), /Línea inválida/);
  assert.throws(() => D.placeBet(u, over.id, 100, undefined, { point: 'abc' }), /Línea inválida/);
  assert.throws(() => D.placeBet(u, over.id, 100, undefined, { point: 2.5, odds: over.odds }), /cuota cambió/); // base odds on a different line
  assert.throws(() => D.placeBet(u, opt(w, 'Madrid').id, 100, undefined, { point: 1.5 }), /no se puede ajustar/);
  assert.equal(coins(u), before); assert.equal(count(), 0);
  const id = D.placeBet(u, over.id, 100, undefined, { point: 1.5, odds: price.odds });
  const b = D.db.prepare('SELECT * FROM bets WHERE id=?').get(id); assert.equal(b.odds, price.odds); assert.equal(b.point, 1.5); assert.equal(coins(u), before - 100);
  const mine = D.myBets(u)[0]; assert.equal(mine.adjusted, true); assert.match(mine.label, /Over/); assert.match(mine.label, /1\.5/);
  // the API line is still a normal bet at the API odds (no point stored); sending the right odds along is accepted
  const id2 = D.placeBet(u, over.id, 100, undefined, { point: 3.5, odds: over.odds }); const b2 = D.db.prepare('SELECT * FROM bets WHERE id=?').get(id2); assert.equal(b2.point, null); assert.equal(b2.odds, over.odds);
  const id3 = D.placeBet(u, over.id, 100); assert.equal(D.db.prepare('SELECT point FROM bets WHERE id=?').get(id3).point, null);
});
t('settlement on an adjusted line: graded against the chosen point; score required and checked; legacy bets unchanged', () => {
  const { D, u, u2, coins, L, opt } = mk(); const [, , tl] = D.createEvent(soccerEvent('e2'), 'custom');
  const over = opt(tl, 'Over'), under = opt(tl, 'Under'), lad = L(tl).alt, px = (k, o) => lad.steps.find(s => s.shift === k).odds[o.id];
  const o15 = px(-2, over), u45 = px(1, under), s0 = coins(u), s20 = coins(u2);
  const b1 = D.placeBet(u, over.id, 1000, undefined, { point: 1.5, odds: o15.odds });   // Over 1.5
  const b2 = D.placeBet(u, under.id, 1000, undefined, { point: 4.5, odds: u45.odds });  // Under 4.5
  const b3 = D.placeBet(u2, over.id, 1000);                                              // API Over 3.5 (legacy path)
  const b4 = D.placeBet(u2, under.id, 1000, undefined, { point: 2.5, odds: px(-1, under).odds }); // Under 2.5
  // 2-1: total 3 => Over 3.5 lost, Under 3.5 won ; Over 1.5 won ; Under 4.5 won ; Under 2.5 lost
  assert.throws(() => D.settleLine(tl, under.id), /marcador final/);
  assert.throws(() => D.settleLine(tl, under.id, { home: 'x', away: 1 }), /marcador final/);
  assert.throws(() => D.settleLine(tl, under.id, { home: 3, away: 3 }), /no coincide/);
  assert.equal(D.db.prepare('SELECT status FROM lines WHERE id=?').get(tl).status, 'open'); assert.equal(D.db.prepare("SELECT COUNT(*) c FROM bets WHERE status='open'").get().c, 4);
  D.settleLine(tl, under.id, { home: 2, away: 1 });
  const st = id => D.db.prepare('SELECT * FROM bets WHERE id=?').get(id);
  assert.equal(st(b1).status, 'won'); assert.equal(st(b1).payout, 1000 + profit(1000, o15.odds)); assert.equal(st(b2).status, 'won'); assert.equal(st(b2).payout, 1000 + profit(1000, u45.odds));
  assert.equal(st(b3).status, 'lost'); assert.equal(st(b4).status, 'lost');
  assert.equal(coins(u), s0 - 2000 + st(b1).payout + st(b2).payout); assert.equal(coins(u2), s20 - 2000);
  const ln = D.db.prepare('SELECT result_home h, result_away a FROM lines WHERE id=?').get(tl); assert.deepEqual([ln.h, ln.a], [2, 1]);
  // legacy: no adjusted bets => no score needed (existing flow identical)
  const m = mk(); const [, , t2] = m.D.createEvent(soccerEvent('e3'), 'custom'); const ov = m.opt(t2, 'Over'); const lb = m.D.placeBet(m.u, ov.id, 500);
  m.D.settleLine(t2, ov.id); assert.equal(m.D.db.prepare('SELECT status, payout FROM bets WHERE id=?').get(lb).status, 'won'); assert.equal(m.D.db.prepare('SELECT payout FROM bets WHERE id=?').get(lb).payout, 500 + profit(500, 120));
});
t('payout is never below the stake, even at the shortest prices (Over 0.5)', () => {
  const { D, u, coins, L, opt } = mk(); const [, , tl] = D.createEvent(soccerEvent('e4', -110, -110, 2.5), 'custom');
  const over = opt(tl, 'Over'), p = L(tl).alt.steps[0].odds[over.id]; assert.equal(p.point, 0.5); assert.ok(p.odds <= -1000);
  const s0 = coins(u), id = D.placeBet(u, over.id, 10, undefined, { point: 0.5, odds: p.odds });
  D.settleLine(tl, over.id, { home: 2, away: 1 }); const b = D.db.prepare('SELECT * FROM bets WHERE id=?').get(id);
  assert.equal(b.status, 'won'); assert.ok(b.payout >= 10); assert.ok(coins(u) >= s0); assert.equal(b.payout, 10 + profit(10, p.odds));
});
t('adjusted handicap: graded with the final score; push on a cancelled line refunds; line cancel refunds adjusted bets', () => {
  const { D, u, coins, L, opt } = mk(); const [, sp, tl] = D.createEvent(soccerEvent('e5'), 'custom');
  const mad = opt(sp, 'Madrid'), get = opt(sp, 'Getafe'), lad = L(sp).alt, px = (k, o) => lad.steps.find(s => s.shift === k).odds[o.id];
  const s0 = coins(u);
  const a = D.placeBet(u, mad.id, 100, undefined, { point: -1.5, odds: px(-1, mad).odds });   // Madrid -1.5
  const b = D.placeBet(u, get.id, 100, undefined, { point: 2.5, odds: px(-2, get).odds });    // Getafe +2.5
  const c = D.placeBet(u, mad.id, 100, undefined, { point: 0.5, odds: px(1, mad).odds });     // Madrid +0.5
  assert.throws(() => D.placeBet(u, get.id, 100, undefined, { point: 3.5 }), /fuera del rango/);
  // 2-0: Madrid wins by 2: base Madrid -0.5 wins
  D.settleLine(sp, mad.id, { home: 2, away: 0 });
  const st = id => D.db.prepare('SELECT status FROM bets WHERE id=?').get(id).status;
  assert.equal(st(a), 'won'); assert.equal(st(b), 'won'); assert.equal(st(c), 'won');
  // second match: 1-0 => Madrid -1.5 loses, Getafe +2.5 wins
  const { D: E, u: v, L: EL, opt: eo } = mk(); const [, sp2] = E.createEvent(soccerEvent('e6'), 'custom'); const lad2 = EL(sp2).alt; const m2 = eo(sp2, 'Madrid');
  const x = E.placeBet(v, m2.id, 100, undefined, { point: -1.5, odds: lad2.steps.find(s => s.shift === -1).odds[m2.id].odds });
  E.settleLine(sp2, m2.id, { home: 1, away: 0 }); assert.equal(E.db.prepare('SELECT status FROM bets WHERE id=?').get(x).status, 'lost');
  // cancel: stake back
  const { D: F, u: w, coins: fc, L: FL, opt: fo } = mk(); const [, , t3] = F.createEvent(soccerEvent('e7'), 'custom'); const ov = fo(t3, 'Over'); const f0 = fc(w);
  F.placeBet(w, ov.id, 300, undefined, { point: 2.5, odds: FL(t3).alt.steps.find(s => s.shift === -1).odds[ov.id].odds }); F.cancelLine(t3);
  assert.equal(fc(w), f0); assert.equal(F.db.prepare('SELECT status, payout FROM bets').get().status, 'refunded');
});
t('adjusted bets via auto-settle (applyScoreToEvent path) are graded against their own line', () => {
  const { D, u, L, opt } = mk(); const [, , tl] = D.createEvent(soccerEvent('ea'), 'custom'); // custom: use settleLine with the same score auto-settle would pass
  const over = opt(tl, 'Over'), d = AutoSettle.decideLine({ ...D.db.prepare('SELECT * FROM lines WHERE id=?').get(tl), options: L(tl).options }, 3, 1, 'soccer_epl');
  assert.equal(d.action, 'settle'); const p = L(tl).alt.steps.find(s => s.shift === 1).odds[over.id]; // Over 4.5 at 4 goals
  const id = D.placeBet(u, over.id, 100, undefined, { point: 4.5, odds: p.odds }); D.settleLine(tl, d.optionId, { home: 3, away: 1 });
  assert.equal(D.db.prepare('SELECT status FROM bets WHERE id=?').get(id).status, 'lost'); // base Over 3.5 won (4 goals) but Over 4.5 lost
});
t('basketball: adjusted total and spread (Normal) price, store and settle', () => {
  const { D, u, coins, L, opt } = mk();
  const [w, sp, tl] = D.createEvent({ id: 'nba1', title: 'Celtics vs Knicks', home: 'Celtics', away: 'Knicks', unit: 'puntos', sport: 'basketball', markets: [
    { key: 'h2h', options: [{ label: 'Celtics', odds: -250 }, { label: 'Knicks', odds: 210 }] },
    { key: 'spreads', options: [{ label: 'Celtics', point: -6.5, odds: -110 }, { label: 'Knicks', point: 6.5, odds: -110 }] },
    { key: 'totals', options: [{ label: 'Over', point: 224.5, odds: -110 }, { label: 'Under', point: 224.5, odds: -110 }] }] }, 'custom');
  assert.equal(L(tl).alt.steps.length, 31); assert.equal(L(sp).alt.steps.length, 21);
  const over = opt(tl, 'Over'), cel = opt(sp, 'Celtics'), pt = L(tl).alt.steps.find(s => s.shift === -10).odds[over.id], ps = L(sp).alt.steps.find(s => s.shift === -10).odds[cel.id];
  assert.equal(pt.point, 214.5); assert.equal(ps.point, -16.5);
  const s0 = coins(u), a = D.placeBet(u, over.id, 1000, undefined, { point: 214.5, odds: pt.odds }), b = D.placeBet(u, cel.id, 1000, undefined, { point: -16.5, odds: ps.odds });
  D.settleLine(tl, opt(tl, 'Under').id, { home: 105, away: 110 }); // 215 total: Over 224.5 lost, Over 214.5 won
  D.settleLine(sp, opt(sp, 'Knicks').id, { home: 110, away: 105 }); // Celtics by 5: base -6.5 lost; -16.5 lost
  const st = id => D.db.prepare('SELECT status FROM bets WHERE id=?').get(id).status; assert.equal(st(a), 'won'); assert.equal(st(b), 'lost');
  assert.throws(() => D.placeBet(u, cel.id, 1000, undefined, { point: -17.5 }), /fuera|cerrada|acepta/);
});
t('parlays: adjusted legs priced on the server, tampered odds rejected, legs graded vs chosen line', () => {
  const { D, u, coins, L, opt, count } = mk(); const [, , t1] = D.createEvent(soccerEvent('p1'), 'custom'); const [, , t2] = D.createEvent(soccerEvent('p2', -110, -110, 2.5), 'custom');
  const o1 = opt(t1, 'Over'), o2 = opt(t2, 'Over'), px = (lid, k, o) => L(lid).alt.steps.find(s => s.shift === k).odds[o.id];
  const leg1 = px(t1, -2, o1), leg2 = px(t2, -1, o2); const s0 = coins(u);
  assert.throws(() => D.placeParlay(u, [o1.id, o2.id], 100, undefined, { points: { [o1.id]: 1.5, [o2.id]: 1.5 }, odds: { [o1.id]: leg1.odds + 5, [o2.id]: leg2.odds } }), /cuota cambió/);
  assert.throws(() => D.placeParlay(u, [o1.id, o2.id], 100, undefined, { points: { [o1.id]: 9.5 } }), /fuera del rango/);
  assert.equal(coins(u), s0); assert.equal(count(), 0);
  const pid = D.placeParlay(u, [o1.id, o2.id], 100, undefined, { points: { [o1.id]: 1.5, [o2.id]: 1.5 }, odds: { [o1.id]: leg1.odds, [o2.id]: leg2.odds } });
  const legs = D.db.prepare('SELECT * FROM parlay_legs WHERE parlay_id=? ORDER BY id').all(pid); assert.deepEqual(legs.map(g => [g.odds, g.point]), [[leg1.odds, 1.5], [leg2.odds, 1.5]]);
  assert.ok(D.myParlays(u)[0].legs.every(g => g.adjusted && /1\.5/.test(g.label)));
  D.settleLine(t1, opt(t1, 'Under').id, { home: 1, away: 1 }); // 2 goals: Over 1.5 won (base Under 3.5 won)
  D.settleLine(t2, opt(t2, 'Under').id, { home: 1, away: 0 }); // 1 goal: Over 1.5 lost (base Under 2.5 won)
  assert.equal(D.db.prepare('SELECT status FROM parlays WHERE id=?').get(pid).status, 'lost'); assert.equal(coins(u), s0 - 100);
  // winning parlay
  const { D: E, u: v, coins: ec, L: EL, opt: eo } = mk(); const [, , a] = E.createEvent(soccerEvent('p3'), 'custom'); const [, , b] = E.createEvent(soccerEvent('p4', -110, -110, 2.5), 'custom');
  const x = eo(a, 'Over'), y = eo(b, 'Under'), pa = EL(a).alt.steps.find(s => s.shift === -2).odds[x.id], pb = EL(b).alt.steps.find(s => s.shift === 1).odds[y.id];
  const e0 = ec(v), id = E.placeParlay(v, [x.id, y.id], 100, undefined, { points: { [x.id]: 1.5, [y.id]: 3.5 }, odds: { [x.id]: pa.odds, [y.id]: pb.odds } });
  E.settleLine(a, eo(a, 'Under').id, { home: 1, away: 1 }); E.settleLine(b, y.id, { home: 2, away: 0 });
  const p = E.db.prepare('SELECT * FROM parlays WHERE id=?').get(id); assert.equal(p.status, 'won'); assert.ok(p.payout > 100); assert.equal(ec(v), e0 - 100 + p.payout);
});
t('same-event parlay: adjusted total + adjusted handicap priced with the chosen points; settled by score', () => {
  const { D, u, coins, L, opt } = mk(); const [, sp, tl] = D.createEvent(soccerEvent('se1'), 'custom');
  const over = opt(tl, 'Over'), mad = opt(sp, 'Madrid'), po = L(tl).alt.steps.find(s => s.shift === -2).odds[over.id], pm = L(sp).alt.steps.find(s => s.shift === -1).odds[mad.id];
  const id = D.placeParlay(u, [over.id, mad.id], 100, undefined, { points: { [over.id]: 1.5, [mad.id]: -1.5 }, odds: { [over.id]: po.odds, [mad.id]: pm.odds } });
  const p = D.db.prepare('SELECT * FROM parlays WHERE id=?').get(id); assert.equal(p.same_event, 1);
  D.settleLine(tl, opt(tl, 'Under').id, { home: 2, away: 0 }); D.settleLine(sp, mad.id, { home: 2, away: 0 });
  assert.equal(D.db.prepare('SELECT status FROM parlays WHERE id=?').get(id).status, 'won');
});
t('ranking gate (21 pts): adjusted lines follow the -150 rule; selection keys differ per point', () => {
  const { D, u, L, opt } = mk();
  for (let i = 0; i < 7; i++) { const id = D.createLine('W' + i, [{ label: 'Sí', odds: 100 }, { label: 'No', odds: -120 }]); const y = D.lines().find(l => l.id === id).options[0]; D.placeBet(u, y.id, 10); D.settleLine(id, y.id); }
  assert.ok(D.rankingPoints(u) >= 21);
  const [, , tl] = D.createEvent(soccerEvent('rk'), 'custom'); const over = opt(tl, 'Over'), under = opt(tl, 'Under'), lad = L(tl).alt, px = (k, o) => lad.steps.find(s => s.shift === k).odds[o.id];
  assert.ok(px(-2, over).odds < -150 && px(1, over).odds > -150);
  const short = D.placeBet(u, over.id, 10, undefined, { point: 1.5, odds: px(-2, over).odds }), long = D.placeBet(u, over.id, 10, undefined, { point: 4.5, odds: px(1, over).odds });
  const q = id => D.db.prepare('SELECT rank_qualifies q FROM bets WHERE id=?').get(id).q; assert.equal(q(short), 0); assert.equal(q(long), 1); assert.equal(oddsQualify(px(-2, over).odds), false);
  D.settleLine(tl, over.id, { home: 3, away: 2 });
  const rc = id => D.db.prepare('SELECT rank_credit c, sel_key k FROM bets WHERE id=?').get(id); assert.equal(rc(long).c, 1); assert.equal(rc(short).c, 0); assert.notEqual(rc(long).k, rc(short).k); assert.match(rc(long).k, /4\.5$/);
});
t('admin helpers: adjustedOpenCounts and linesWithAlt', () => {
  const { D, u, L, opt } = mk(); const [, , tl] = D.createEvent(soccerEvent('ad'), 'custom'); const over = opt(tl, 'Over');
  assert.deepEqual(D.adjustedOpenCounts(), {}); D.placeBet(u, over.id, 10, undefined, { point: 2.5 }); D.placeBet(u, over.id, 10);
  assert.deepEqual(D.adjustedOpenCounts(), { [tl]: 1 }); assert.ok(D.linesWithAlt(['open']).find(l => l.id === tl).alt.steps.length === 5);
  assert.ok(!D.linesWithAlt(['open']).find(l => l.market === 'h2h').alt);
});
console.log(n, 'tests ok');
