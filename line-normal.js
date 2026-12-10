'use strict';
// Import-time line normalisation for soccer and hockey: the imported Hándicap / Total must be a HALF line (.5).
// The Odds API returns one main line per bookmaker; for soccer that is often an Asian line (0, 3, -0.25, 2.75 ...).
// Policy (applied when parsing the odds, before anything is stored):
//   1. If any bookmaker offers a .5 line: use it. Among several .5 lines take the one closest to even odds
//      (tie -> preferred-bookmaker order). A .5 line is always kept exactly as the book priced it.
//   2. No .5 line, but a WHOLE line (0, 1, 2, 3 ...; pushes refunded): derive the neighbouring .5 line with the
//      alt-lines.js model (Poisson for totals, Skellam for spreads), keeping the whole line's own margin.
//      Whole-line odds are CONDITIONAL on no push, so the model is fitted to P(win)/(P(win)+P(lose)).
//      Of the two neighbours (L-0.5, L+0.5) the one whose model odds are closer to even is used.
//   3. Only quarter lines (x.25 / x.75) or nothing usable: the market is dropped (admin can add it by hand).
//      Quarter lines are half-win/half-loss; turning them into a .5 line would need a second assumption, so we don't.
// Basketball (NBA, NCAA ...): same policy, but the model is Normal (totals SD 18, spreads SD 13, from alt-lines CONFIG).
// A Normal is continuous, so a whole line's push probability is ~0 in the model: the quoted odds are used as P(over) directly.
// Basketball spreads do NOT need the totals line. Other sports are untouched.

const Alt = require('./alt-lines');

const isHalf = p => Number.isFinite(p) && Math.abs(Math.abs(p) % 1 - 0.5) < 1e-9;
const isWhole = p => Number.isFinite(p) && Math.abs(p - Math.round(p)) < 1e-9;
const applies = sportKey => /^(soccer|icehockey|basketball)_/.test(String(sportKey || ''));
const isBasket = sportKey => /^basketball_/.test(String(sportKey || ''));
const nm = o => String((o && (o.outcome || o.label)) || '').trim();
const decOf = o => (o > 0 ? 1 + o / 100 : 1 + 100 / -o);
const evenness = (a, b) => { const d = x => 1 / decOf(x); return Math.abs(d(a) - d(b)); }; // 0 = perfectly even
const poissonP = (k, l) => Math.exp(-l) * Math.pow(l, k) / factorial(k);
function factorial(k) { let f = 1; for (let i = 2; i <= k; i++) f *= i; return f; }

function profileFor(market, sportKey) {
  const hockey = /^icehockey_/.test(String(sportKey || ''));
  if (market === 'totals') return { market, kind: 'poisson', name: hockey ? 'hockey' : 'soccer', extra: 0 };
  return { market, kind: 'skellam', name: hockey ? 'hockey' : 'soccer', sd: Alt.CONFIG.SD_HOCKEY_SPREAD, extra: 0 };
}
// pair: {a:{label,odds,point}, b:{...}} for totals (a=Over,b=Under) or spreads (a=home,b=away)
function pairOk(p) { return p && p.a && p.b && Number.isInteger(p.a.odds) && Math.abs(p.a.odds) >= 100 && Number.isInteger(p.b.odds) && Math.abs(p.b.odds) >= 100; }

// ---------- whole totals -> .5 ----------
// P(win | no push) for Over L, L whole, X ~ Poisson(lambda): P(X>L) / (P(X>L)+P(X<L))
function condOverWhole(L, lambda) {
  const up = 1 - Alt.poissonCdf(L, lambda), down = Alt.poissonCdf(L - 1, lambda);
  return up / (up + down);
}
function solveLambdaWholeTotal(pCond, L) {
  let lo = 1e-6, hi = 120;
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (condOverWhole(L, m) < pCond) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// candidates: neighbour .5 lines with their model probabilities and priced odds
function pricePair(pA, f) { const [ia, ib] = Alt.withMargin(pA, f); return [Alt.impliedToAmerican(ia), Alt.impliedToAmerican(ib)]; }

function deriveTotals(pair, sportKey, home, away) {
  const L = Number(pair.a.point);
  if (!isWhole(L) || L < 1) return null;
  const dv = Alt.devig(pair.a.odds, pair.b.odds), f = Math.max(1, dv.overround);
  if (isBasket(sportKey)) {
    const sd = Alt.CONFIG.SD_BASKETBALL_TOTAL, mu = L - sd * Alt.normInv(1 - dv.pA);
    const c = [L - 0.5, L + 0.5].filter(x => x >= 0.5).map(x => {
      const pOver = 1 - Alt.normCdf((x - mu) / sd), [oa, ob] = pricePair(pOver, f);
      return { point: x, a: { ...pair.a, point: x, odds: oa }, b: { ...pair.b, point: x, odds: ob }, even: evenness(oa, ob) };
    });
    c.sort((x, y) => x.even - y.even);
    return c[0] ? { ...c[0], derivedFrom: L, model: { mu, sd } } : null;
  }
  const lambda = solveLambdaWholeTotal(dv.pA, L);
  const cands = [L - 0.5, L + 0.5].filter(x => x >= 0.5).map(x => {
    const pOver = Alt.poissonOver(x, lambda), [oa, ob] = pricePair(pOver, f);
    return { point: x, a: { ...pair.a, point: x, odds: oa }, b: { ...pair.b, point: x, odds: ob }, even: evenness(oa, ob) };
  });
  cands.sort((x, y) => x.even - y.even);
  return cands[0] ? { ...cands[0], derivedFrom: L, model: { lambda } } : null;
}

// ---------- whole spreads -> .5 ----------
function diffPmfs(T, tb, steps = 96) { // share r of total lambda T for home; returns function r -> diff pmf
  return r => Alt.diffPmf(T * r, T * (1 - r), tb);
}
// P(home covers whole handicap h | no push) = P(d + h > 0) / (P(d + h > 0) + P(d + h < 0))
function condCoverWhole(pmf, h) {
  let up = 0, down = 0;
  for (const [d, p] of pmf) { const m = d + h; if (m > 0) up += p; else if (m < 0) down += p; }
  return up / (up + down);
}
function deriveSpreads(pair, sportKey, home, away, totalsHalf) {
  const h = Number(pair.a.point);
  if (isBasket(sportKey)) return deriveSpreadsNormal(pair, h);
  if (!isWhole(h) || !totalsHalf) return null; // soccer/hockey spreads need the (half-line) totals to split expected goals
  const tp = Alt.totalsPair(totalsHalf); if (!tp) return null;
  const T = Alt.solvePoissonLambda(tp.pOver, tp.L), tb = /^icehockey_/.test(String(sportKey || ''));
  const dv = Alt.devig(pair.a.odds, pair.b.odds), f = Math.max(1, dv.overround);
  const mk = diffPmfs(T, tb);
  const target = dv.pA;
  // solve r so the conditional home-cover probability of the whole line matches
  let lo = 0.02, hi = 0.98;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (condCoverWhole(mk(m), h) < target) lo = m; else hi = m; }
  const pmf = mk((lo + hi) / 2);
  const cands = [h - 0.5, h + 0.5].map(x => {
    const pHome = Alt.pDiffAbove(pmf, -x), [oa, ob] = pricePair(pHome, f);
    return { point: x, a: { ...pair.a, point: x, odds: oa }, b: { ...pair.b, point: -x, odds: ob }, even: evenness(oa, ob) };
  });
  cands.sort((x, y) => x.even - y.even);
  return { ...cands[0], derivedFrom: h, model: { totalLambda: T } };
}

// Basketball spread: margin m = home - away ~ Normal(mu, SD 13). Home covers handicap x when m + x > 0.
function deriveSpreadsNormal(pair, h) {
  if (!isWhole(h)) return null;
  const sd = Alt.CONFIG.SD_BASKETBALL_SPREAD, dv = Alt.devig(pair.a.odds, pair.b.odds), f = Math.max(1, dv.overround);
  const mu = -h - sd * Alt.normInv(1 - dv.pA); // P(m > -h) = de-vigged home cover prob
  const cands = [h - 0.5, h + 0.5].map(x => {
    const pHome = 1 - Alt.normCdf((-x - mu) / sd), [oa, ob] = pricePair(pHome, f);
    return { point: x, a: { ...pair.a, point: x, odds: oa }, b: { ...pair.b, point: -x, odds: ob }, even: evenness(oa, ob) };
  });
  cands.sort((x, y) => x.even - y.even);
  return { ...cands[0], derivedFrom: h, model: { mu, sd } };
}

// ---------- public ----------
// pairs: [{ a, b, bookRank }] every valid two-way line found for this market (all bookmakers, all points).
// totalsHalfForSpread: the totals market (half line) already chosen for this event, used to derive spreads.
function choose(market, pairs, sportKey, ctx = {}) {
  if (!applies(sportKey)) return null; // caller keeps its own logic
  const ok = (pairs || []).filter(pairOk);
  const halves = ok.filter(p => isHalf(Number(p.a.point)));
  if (halves.length) {
    halves.sort((x, y) => (evenness(x.a.odds, x.b.odds) - evenness(y.a.odds, y.b.odds)) || ((x.bookRank ?? 0) - (y.bookRank ?? 0)));
    return { pair: halves[0], how: 'half' };
  }
  const wholes = ok.filter(p => isWhole(Number(p.a.point)));
  wholes.sort((x, y) => (evenness(x.a.odds, x.b.odds) - evenness(y.a.odds, y.b.odds)) || ((x.bookRank ?? 0) - (y.bookRank ?? 0)));
  for (const w of wholes) {
    const d = market === 'totals' ? deriveTotals(w, sportKey) : deriveSpreads(w, sportKey, ctx.home, ctx.away, ctx.totalsHalf);
    if (d) return { pair: { a: d.a, b: d.b, book: w.book, bookRank: w.bookRank, updated: w.updated }, how: 'derived', derivedFrom: d.derivedFrom };
  }
  return { pair: null, how: 'none' };
}

module.exports = { isHalf, isWhole, applies, evenness, condOverWhole, solveLambdaWholeTotal, deriveTotals, deriveSpreads, choose };
