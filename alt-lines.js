'use strict';
// Alternate lines ("línea ajustada") for Over/Under totals and spreads/handicaps.
// The Odds API (free plan) gives the odds of ONE line only. Everything else is computed here, on the server:
//   1. De-vig the API pair (normalise the two implied probabilities).
//   2. Fit a distribution to the API line:
//        totals  soccer / hockey / corners : Poisson(lambda)            P(over L) = P(X > L)
//        totals  basketball                : Normal(mu, SD_BASKETBALL_TOTAL)
//        spreads soccer / hockey           : Skellam (two independent Poissons). The TOTAL line gives
//                                            lambda_home + lambda_away; the spread line gives the split.
//                                            Hockey without a Total line falls back to Normal(mu, SD_HOCKEY_SPREAD).
//        spreads basketball                : Normal(mu, SD_BASKETBALL_SPREAD) of the margin
//   3. Price any allowed line from the fitted distribution, then re-apply the ORIGINAL margin with the
//      odds-ratio method (keeps both implied probabilities < 1, so heavy favourites are never blocked).
//   4. Convert to American odds, rounded sensibly. The API line itself always keeps its exact API odds.
// Only half-point API lines (x.5) are adjustable: steps of 1.0 keep the .5, so no push is ever possible.
// Whole-number and quarter (Asian) lines are NOT adjustable (see README).
// Nothing here touches money, bets or users; core.js calls it to price a chosen line at bet time.

// ---- configuration (all tunable constants live here) ----
const CONFIG = {
  SD_BASKETBALL_TOTAL: 18,    // points, NBA-style totals
  SD_BASKETBALL_SPREAD: 13,   // points, margin
  SD_HOCKEY_SPREAD: 2.2,      // goals, fallback only (Skellam is used when a Total line exists)
  SPAN: {                     // max distance from the API line, in the line's own units, step 1.0
    soccerTotal: 2, hockeyTotal: 2, cornersTotal: 4, basketballTotal: 15,
    soccerSpread: 2, hockeySpread: 2, basketballSpread: 10,
  },
  MIN_TOTAL_POINT: 0.5,       // goals/corners/points totals never go below 0.5
  EXTRA_MARGIN: { corners: 0.025 }, // corners vary more: +2.5% overround on adjusted corner lines
  MAX_ABS_ODDS: 99900,        // technical clamp only (implied prob < 0.999); NOT a minimum-odds cap in practice
  MAX_OVERROUND: 1.5,
  MAXG: 30,
};

// ---------- maths ----------
function poissonPmf(l, n = CONFIG.MAXG) { const v = [Math.exp(-l)]; for (let k = 1; k <= n; k++) v.push(v[k - 1] * l / k); return v; }
function poissonCdf(k, l) { if (k < 0) return 0; let p = Math.exp(-l), s = p; for (let i = 1; i <= k; i++) { p *= l / i; s += p; } return Math.min(1, s); }
function erf(x) { // Abramowitz-Stegun 7.1.26, |err| < 1.5e-7
  const s = x < 0 ? -1 : 1; x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return s * y;
}
const normCdf = z => 0.5 * (1 + erf(z / Math.SQRT2));
function normInv(p) { // inverse standard normal by bisection (p in (0,1))
  p = Math.min(1 - 1e-12, Math.max(1e-12, p)); let lo = -9, hi = 9;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (normCdf(m) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// P(X > L) for X ~ Poisson(lambda) and a half line L (so no push): 1 - P(X <= floor(L))
const poissonOver = (L, lambda) => 1 - poissonCdf(Math.floor(L), lambda);
function solvePoissonLambda(pOver, L) {
  pOver = Math.min(1 - 1e-9, Math.max(1e-9, pOver)); let lo = 1e-6, hi = 120;
  for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (poissonOver(L, m) < pOver) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const solveNormalMeanForOver = (pOver, L, sd) => L - sd * normInv(1 - pOver); // P(X > L) = pOver

// ---------- odds helpers ----------
const decOf = o => o > 0 ? 1 + o / 100 : 1 + 100 / -o;
const validAm = o => Number.isInteger(o) && Math.abs(o) >= 100;
function devig(oddsA, oddsB) {
  const a = 1 / decOf(oddsA), b = 1 / decOf(oddsB), s = a + b;
  return { pA: a / s, pB: b / s, overround: s };
}
// Re-apply the margin with the odds-ratio method: implied_i = p_i / (p_i + (1-p_i) k), k in (0,1] so the two
// implied probabilities add up to f. Both stay < 1 even for p ~ 0.999, so no minimum-odds cap is needed.
function withMargin(p, f) {
  p = Math.min(1 - 1e-9, Math.max(1e-9, p)); f = Math.min(CONFIG.MAX_OVERROUND, Math.max(1, f));
  if (f <= 1 + 1e-12) return [p, 1 - p];
  const g = k => p / (p + (1 - p) * k) + (1 - p) / ((1 - p) + p * k);
  let lo = 0, hi = 1; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (g(m) > f) lo = m; else hi = m; }
  const k = (lo + hi) / 2; return [p / (p + (1 - p) * k), (1 - p) / ((1 - p) + p * k)];
}
// Sensible rounding: <200 -> 5, <1000 -> 10, <10000 -> 50, else 500. Never inside (-100, +100), clamped to +-MAX_ABS_ODDS.
function roundAmerican(o) {
  const sign = o < 0 ? -1 : 1; let a = Math.abs(o);
  const step = a < 200 ? 5 : a < 1000 ? 10 : a < 10000 ? 50 : 500;
  a = Math.max(100, Math.round(a / step) * step);
  return sign * Math.min(CONFIG.MAX_ABS_ODDS, a);
}
function impliedToAmerican(implied) {
  implied = Math.min(1 - 1e-9, Math.max(1e-6, implied)); const d = 1 / implied;
  return roundAmerican(d >= 2 ? (d - 1) * 100 : -100 / (d - 1));
}

// ---------- profiles ----------
const outName = o => String((o && (o.outcome || o.label)) || '').trim();
function sportOfLine(l) {
  const s = String(l.sport || '').toLowerCase(); if (s) return s;
  const k = String(l.sport_key || '');
  if (/^soccer_/.test(k)) return 'soccer'; if (/^icehockey_/.test(k)) return 'hockey'; if (/^basketball_/.test(k)) return 'basketball';
  return '';
}
// -> null (not adjustable) or { market, kind, span, minPoint, extra, name }
function profileOf(line) {
  if (!line || !['totals', 'spreads'].includes(line.market)) return null;
  const sport = sportOfLine(line), unit = String(line.unit || '').toLowerCase();
  if (line.market === 'totals') {
    if (/c[oó]rner/.test(unit)) return { market: 'totals', kind: 'poisson', name: 'corners', span: CONFIG.SPAN.cornersTotal, minPoint: CONFIG.MIN_TOTAL_POINT, extra: CONFIG.EXTRA_MARGIN.corners };
    if (sport === 'soccer' || (!sport && unit === 'goles')) return { market: 'totals', kind: 'poisson', name: 'goals', span: CONFIG.SPAN.soccerTotal, minPoint: CONFIG.MIN_TOTAL_POINT, extra: 0 };
    if (sport === 'hockey') return { market: 'totals', kind: 'poisson', name: 'hockey', span: CONFIG.SPAN.hockeyTotal, minPoint: CONFIG.MIN_TOTAL_POINT, extra: 0 };
    if (sport === 'basketball') return { market: 'totals', kind: 'normal', name: 'basketball', sd: CONFIG.SD_BASKETBALL_TOTAL, span: CONFIG.SPAN.basketballTotal, minPoint: CONFIG.MIN_TOTAL_POINT, extra: 0 };
    return null;
  }
  if (!line.home || !line.away) return null;
  if (sport === 'soccer') return { market: 'spreads', kind: 'skellam', name: 'soccer', span: CONFIG.SPAN.soccerSpread, extra: 0 };
  if (sport === 'hockey') return { market: 'spreads', kind: 'skellam', name: 'hockey', sd: CONFIG.SD_HOCKEY_SPREAD, span: CONFIG.SPAN.hockeySpread, extra: 0 };
  if (sport === 'basketball') return { market: 'spreads', kind: 'normal', name: 'basketball', sd: CONFIG.SD_BASKETBALL_SPREAD, span: CONFIG.SPAN.basketballSpread, extra: 0 };
  return null;
}
const isHalf = p => typeof p === 'number' && Number.isFinite(p) && Math.abs(Math.abs(p) % 1 - 0.5) < 1e-9;

// ---------- models ----------
// totals pair -> { pOver, overround, L, over, under }
function totalsPair(line) {
  const os = line.options || [], over = os.find(o => outName(o) === 'Over'), under = os.find(o => outName(o) === 'Under');
  if (!over || !under || os.length !== 2 || !validAm(over.odds) || !validAm(under.odds)) return null;
  const L = Number(over.point); if (!isHalf(L) || Number(under.point) !== L || L < 0) return null;
  const d = devig(over.odds, under.odds); return { pOver: d.pA, overround: d.overround, L, over, under };
}
// Skellam difference d = home - away. Level scores in hockey are decided by one extra goal (50/50), as in core's SGP model.
function diffPmf(lh, la, tb) {
  const ph = poissonPmf(lh), pa = poissonPmf(la), G = CONFIG.MAXG, out = new Map(); let sum = 0;
  for (let h = 0; h <= G; h++) for (let a = 0; a <= G; a++) { const p = ph[h] * pa[a]; sum += p; if (tb && h === a) { out.set(1, (out.get(1) || 0) + p / 2); out.set(-1, (out.get(-1) || 0) + p / 2); } else out.set(h - a, (out.get(h - a) || 0) + p); }
  for (const [k, v] of out) out.set(k, v / sum); return out;
}
const pDiffAbove = (pmf, x) => { let s = 0; for (const [d, p] of pmf) if (d > x) s += p; return s; }; // P(d > x), x half => no ties

function buildTotalsModel(line, prof) {
  const t = totalsPair(line); if (!t) return null;
  const f = Math.max(1, t.overround) + prof.extra;
  let overP, info;
  if (prof.kind === 'poisson') { const lambda = solvePoissonLambda(t.pOver, t.L); overP = L => poissonOver(L, lambda); info = { lambda }; }
  else { const mu = solveNormalMeanForOver(t.pOver, t.L, prof.sd); overP = L => 1 - normCdf((L - mu) / prof.sd); info = { mu, sd: prof.sd }; }
  return { prof, kind: prof.kind, base: t.L, f, info, options: [t.over, t.under],
    prob(option, point) { const p = overP(point); return outName(option) === 'Over' ? p : 1 - p; } };
}
function buildSpreadsModel(line, prof, siblings) {
  const os = line.options || [], home = os.find(o => outName(o) === line.home), away = os.find(o => outName(o) === line.away);
  if (os.length !== 2 || !home || !away || !validAm(home.odds) || !validAm(away.odds)) return null;
  const ph = Number(home.point), pa = Number(away.point);
  if (!isHalf(ph) || pa !== -ph) return null;
  const d = devig(home.odds, away.odds), f = Math.max(1, d.overround) + prof.extra;
  const pHomeCover = d.pA; // P(home goals - away goals + ph > 0)
  let coverHome, info, kind = 'normal';
  const tl = prof.kind === 'skellam' ? (siblings || []).find(s => s.market === 'totals' && totalsPair(s)) : null;
  if (prof.kind === 'skellam' && tl) {
    const tp = totalsPair(tl), T = solvePoissonLambda(tp.pOver, tp.L), tb = prof.name === 'hockey';
    // split T between the teams so that the home cover probability matches the de-vigged API spread
    const cover = r => pDiffAbove(diffPmf(T * r, T * (1 - r), tb), -ph);
    let lo = 0.02, hi = 0.98; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (cover(m) < pHomeCover) lo = m; else hi = m; }
    const r = (lo + hi) / 2, lh = T * r, la = T - lh, pmf = diffPmf(lh, la, tb);
    kind = 'skellam'; coverHome = pt => pDiffAbove(pmf, -pt); info = { lambdaHome: lh, lambdaAway: la, totalLambda: T, tieBreak: tb };
  } else if (prof.kind === 'skellam' && prof.name === 'soccer') return null; // soccer needs the Total line for expected goals
  else { // normal margin (basketball, or hockey without a Total line)
    const mu = -ph - prof.sd * normInv(1 - pHomeCover); coverHome = pt => 1 - normCdf((-pt - mu) / prof.sd); info = { mu, sd: prof.sd };
  }
  return { prof, kind, base: ph, f, info, options: [home, away], home, away,
    prob(option, point) { return option === home || option.id === home.id ? coverHome(point) : 1 - coverHome(-point); } };
}
function buildModel(line, siblings = []) {
  const prof = profileOf(line); if (!prof) return null;
  const m = line.market === 'totals' ? buildTotalsModel(line, prof) : buildSpreadsModel(line, prof, siblings);
  return m;
}

// allowed shifts k (integers, |k| <= span) for the chosen option; totals: new line must stay >= minPoint
function shiftAllowed(model, line, k) {
  if (!Number.isInteger(k) || Math.abs(k) > model.prof.span) return false;
  if (line.market === 'totals' && model.base + k < model.prof.minPoint) return false;
  return true;
}
function priceAt(model, option, point) {
  const stored = (model.options.find(o => o.id === option.id) || option);
  if (point === Number(stored.point)) return stored.odds; // the API line keeps the API odds
  const p = model.prob(stored, point), imp = withMargin(p, model.f)[0];
  return impliedToAmerican(imp);
}
// Price one option at a chosen point (for the option's own team/side). Throws {user:true} on invalid requests.
function quote(line, siblings, optionId, point) {
  const fail = m => { const e = new Error(m); e.user = true; throw e; };
  const model = buildModel(line, siblings);
  if (!model) fail('Esta línea no se puede ajustar');
  const option = (line.options || []).find(o => o.id === Number(optionId)); if (!option) fail('Opción no existe');
  point = Number(point); if (!Number.isFinite(point) || !isHalf(point)) fail('Línea inválida: usa medios puntos (ej. 2.5)');
  const j = point - Number(option.point); if (!Number.isInteger(j)) fail('Línea inválida: solo se mueve de 1 en 1');
  // spreads: the other side moves the opposite way; both sides share the same |shift| limit
  const k = line.market === 'spreads' ? (outName(option) === line.home ? j : -j) : j;
  if (!shiftAllowed(model, line, k)) fail('Línea fuera del rango permitido');
  return { odds: priceAt(model, option, point), point, shift: k, adjusted: j !== 0, basePoint: Number(option.point) };
}
// Whole ladder for the UI: steps[] sorted by shift; each step lists the point+odds of every option of the line.
function ladder(line, siblings = []) {
  const model = buildModel(line, siblings); if (!model) return null;
  const steps = [];
  for (let k = -model.prof.span; k <= model.prof.span; k++) {
    if (!shiftAllowed(model, line, k)) continue;
    const odds = {};
    if (line.market === 'totals') for (const o of model.options) { const pt = model.base + k; odds[o.id] = { point: pt, odds: priceAt(model, o, pt) }; }
    else { const h = model.home, a = model.away; odds[h.id] = { point: Number(h.point) + k, odds: priceAt(model, h, Number(h.point) + k) }; odds[a.id] = { point: Number(a.point) - k, odds: priceAt(model, a, Number(a.point) - k) }; }
    steps.push({ shift: k, odds });
  }
  return { market: line.market, kind: model.kind, name: model.prof.name, span: model.prof.span, margin: model.f, info: model.info, base: model.base, steps };
}

// ---------- grading ----------
// outcome/point of the bet; line: {market, home, away}; score: {home, away}. -> 'won' | 'lost' | 'push'
function grade(line, outcome, point, score) {
  const h = Number(score && score.home), a = Number(score && score.away);
  if (!Number.isFinite(h) || !Number.isFinite(a)) throw new Error('Marcador inválido');
  const m = line.market === 'totals' ? (outcome === 'Over' ? h + a - point : outcome === 'Under' ? point - h - a : NaN)
    : line.market === 'spreads' ? (outcome === line.home ? h - a + point : outcome === line.away ? a - h + point : NaN) : NaN;
  if (Number.isNaN(m)) throw new Error('Mercado no se puede calificar');
  return m > 0 ? 'won' : m < 0 ? 'lost' : 'push';
}

module.exports = { CONFIG, poissonCdf, poissonOver, solvePoissonLambda, normCdf, normInv, erf, devig, withMargin, roundAmerican, impliedToAmerican, diffPmf, pDiffAbove,
  profileOf, isHalf, buildModel, quote, ladder, grade, totalsPair };
