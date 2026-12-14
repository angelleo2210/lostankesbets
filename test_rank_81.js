// New ranking tier: from 81 ranking points on, a winning bet/parlay adds +3 only with positive odds (+100 or better) AND stake >= 50,000.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { open, rankDecision, topTierQualify, toAmerican } = require('./core');
let n = 0; const t = (name, fn) => { fn(); console.log('OK', name); n++; };
const mk = () => {
  const D = open(':memory:'); D.setupAdmin('admin', '1234');
  const u = D.register(D.newInvite(), 'ana', '1234');
  D.db.prepare('UPDATE users SET coins=100000000 WHERE id=?').run(u);
  const pts = () => D.tabla('temporada').rows.find(r => r.id === u).points;
  const coins = () => D.db.prepare('SELECT coins FROM users WHERE id=?').get(u).coins;
  return { D, u, pts, coins };
};
let seq = 0;
const line = (D, odds) => { const id = D.createLine('L' + (++seq) + ' ' + Math.random(), [{ label: 'Sí', odds }, { label: 'No', odds: odds > 0 ? -120 : 100 }]); return { id, yes: D.lines().find(l => l.id === id).options.find(o => o.label === 'Sí') }; };
const win = (D, u, odds, stake) => { const l = line(D, odds); const b = D.placeBet(u, l.yes.id, stake); D.settleLine(l.id, l.yes.id); return b; };
const reach = (D, u, points) => { let guard = 0; while (D.rankingPoints(u) < points && guard++ < 200) win(D, u, 100, 10); };
const setPoints = (D, u, points) => { let guard = 0; while (D.rankingPoints(u) < points && guard++ < 200) win(D, u, 100, 50000); }; // stake 50,000 so it also works past 81
const info = (D, id) => D.db.prepare('SELECT rank_qualifies q, rank_credit c, rank_why w, status, payout, stake FROM bets WHERE id=?').get(id);

t('decision table: tiers 21 and 81, boundaries +100 and 50,000', () => {
  assert.equal(rankDecision(0, -500, 10).ok, 1);
  assert.equal(rankDecision(21, -150, 10).ok, 1); assert.equal(rankDecision(21, -155, 10).ok, 0); assert.equal(rankDecision(21, -155, 10).why, 'odds21');
  assert.equal(rankDecision(78, -110, 10).ok, 1); // below 81 the old rule stays
  assert.equal(rankDecision(81, 100, 50000).ok, 1);            // exactly +100 and exactly 50,000 qualify
  assert.equal(rankDecision(81, 101, 50000).ok, 1);
  assert.equal(rankDecision(81, 100, 49999).ok, 0); assert.equal(rankDecision(81, 100, 49999).why, 'top81');
  assert.equal(rankDecision(81, -110, 100000).ok, 0);          // negative odds never qualify at 81+
  assert.equal(rankDecision(81, -150, 100000).ok, 0);
  assert.equal(rankDecision(90, 250, 50000).ok, 1);
  assert.equal(topTierQualify(-100, 99999), false); assert.equal(topTierQualify(100, 50000), true);
});
t('below 81 nothing changes: 21-point rule only, any stake', () => {
  const { D, u, pts } = mk(); reach(D, u, 78); assert.equal(D.rankingPoints(u), 78);
  const a = win(D, u, -110, 10); assert.equal(info(D, a).q, 1); assert.equal(pts(), 81);
});
t('at 81+: positive odds with stake >= 50,000 adds +3; otherwise 0, payout unchanged', () => {
  const { D, u, pts, coins } = mk(); reach(D, u, 81); assert.equal(D.rankingPoints(u), 81);
  let p = pts();
  const good = win(D, u, 100, 50000); assert.equal(info(D, good).q, 1); assert.equal(info(D, good).c, 1); assert.equal(pts(), p + 3); p = pts();
  const small = win(D, u, 200, 49999); assert.equal(info(D, small).q, 0); assert.equal(info(D, small).w, 'top81'); assert.equal(pts(), p);
  assert.equal(info(D, small).status, 'won'); assert.equal(info(D, small).payout, 49999 + Math.floor(49999 * 200 / 100)); // pays normally
  const neg = win(D, u, -110, 80000); assert.equal(info(D, neg).q, 0); assert.equal(info(D, neg).w, 'top81'); assert.equal(pts(), p);
  const big = win(D, u, 150, 60000); assert.equal(info(D, big).q, 1); assert.equal(pts(), p + 3);
  const mine = D.myBets(u); assert.equal(mine.find(b => b.id === small).rank_why, 'top81'); assert.equal(mine.find(b => b.id === small).rankQualifies, false);
});
t('parlays at 81+: judged on the combined odds and the parlay stake', () => {
  const { D, u, pts } = mk(); reach(D, u, 81);
  const parlay = (oddsA, oddsB, stake) => { const a = line(D, oddsA), b = line(D, oddsB); const id = D.placeParlay(u, [a.yes.id, b.yes.id], stake); D.settleLine(a.id, a.yes.id); D.settleLine(b.id, b.yes.id); return id; };
  const row = id => D.db.prepare('SELECT rank_qualifies q, rank_why w, status FROM parlays WHERE id=?').get(id);
  let p = pts();
  const ok = parlay(-110, 120, 50000); // combined ~ +260
  assert.equal(row(ok).status, 'won'); assert.equal(row(ok).q, 1); assert.equal(pts(), p + 3); p = pts();
  const shortOdds = parlay(-150, -150, 90000); // combined about +178: positive, qualifies
  assert.equal(row(shortOdds).q, 1); assert.equal(pts(), p + 3); p = pts();
  const combNeg = parlay(-300, -300, 90000); assert.equal(row(combNeg).q, 0); assert.equal(row(combNeg).w, 'top81'); assert.equal(pts(), p);
  const smallStake = parlay(150, 150, 49999); assert.equal(row(smallStake).q, 0); assert.equal(pts(), p);
  assert.equal(D.myParlays(u).find(x => x.id === smallStake).rank_why, 'top81');
});
t('existing bets keep their stored decision: a bet placed before reaching 81 still counts after the user passes 81', () => {
  const { D, u, pts } = mk(); reach(D, u, 78);
  const l = line(D, -110); const b = D.placeBet(u, l.yes.id, 10); // placed at 78: qualifies under the old rule
  setPoints(D, u, 84);
  const before = pts(); D.settleLine(l.id, l.yes.id);
  assert.equal(info(D, b).q, 1); assert.equal(pts(), before + 3);
  // rows without rank_why (placed before this change) are displayed with the old text
  assert.equal(D.db.prepare('SELECT rank_why w FROM bets WHERE id=?').get(b).w, null);
});
t('UI text mentions the 81-point requirement', () => {
  const src = fs.readFileSync(__dirname + '/public/app.js', 'utf8');
  assert.ok(src.includes('desde 81 puntos la cuota debe ser positiva'));
  assert.ok(src.includes('Desde 81 puntos, solo suma +3 si la cuota (o la combinada del parlay) es positiva (+100 o más) y la apuesta es de 50,000 o más.'));
  assert.ok(src.includes("rank_why === 'top81'"));
  assert.ok(src.includes('refreshRankNotice'));
});
console.log(n, 'tests ok');
