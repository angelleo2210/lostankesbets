// Domestic cups (Copa del Rey, Coppa Italia, DFB-Pokal, FA Cup): admin import + soccer settlement. Network mocked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { open } = require('./core');
const odds = require('./odds-api');
const Auto = require('./auto-settle');
const M = require('./public/markets');
let n = 0;
const t = async (name, fn) => { await fn(); console.log('OK', name); n++; };
const CUPS = [
  ['soccer_spain_copa_del_rey', 'Copa del Rey', 'Copa del Rey'],
  ['soccer_italy_coppa_italia', 'Coppa Italia', 'Coppa Italia'],
  ['soccer_germany_dfb_pokal', 'Copa de Alemania (DFB-Pokal)', 'DFB-Pokal'],
  ['soccer_fa_cup', 'FA Cup', 'FA Cup'],
];
const outs = (k, o) => o.map(([name, price, point]) => ({ name, price, ...(k === 'h2h' ? {} : { point }) }));
const book = (home, away) => ({ key: 'draftkings', title: 'DraftKings', markets: [
  { key: 'h2h', outcomes: outs('h2h', [[home, 120], [away, 230], ['Draw', 240]]) },
  { key: 'spreads', outcomes: outs('spreads', [[home, -110, -0.5], [away, -110, 0.5]]) },
  { key: 'totals', outcomes: outs('totals', [['Over', -115, 2.5], ['Under', -105, 2.5]]) },
] });

(async () => {
  await t('four cups are in admin search (server + UI) with Spanish labels, soccer markets and 6 credits', () => {
    const appSrc = fs.readFileSync(__dirname + '/public/app.js', 'utf8');
    const uiLine = appSrc.split('\n').find(l => l.startsWith('const ODDS_LEAGUES'));
    for (const [key, label] of CUPS) {
      const row = odds.SEARCH_SPORTS.find(([k]) => k === key);
      assert.ok(row, key); assert.equal(row[1], label);
      assert.ok(uiLine.includes(`['${key}','${label}']`), 'UI ' + key);
      assert.equal(odds.marketsForSport(key), 'h2h,spreads,totals');
      assert.equal(odds.regionsForSport(key), 'uk,eu');
      assert.equal(odds.creditsForSport(key), 6);
      assert.equal(M.eventBucket({ kind: 'real', sport_key: key }), 'soccer');
      assert.equal(Auto.autoSportOk(key), true);
      assert.equal(Auto.isSoccer(key), true);
      assert.equal(Auto.durationMs(key), Auto.durationMs('soccer_epl'));
      assert.equal(Auto.titleSportKey(`${label}: A vs B`), key);
    }
    // Existing leagues untouched, cups appended; generic Lines (Hard Rock) list unchanged.
    assert.deepEqual(odds.SEARCH_SPORTS.slice(0, 8).map(([k]) => k), ['soccer_epl','soccer_spain_la_liga','soccer_italy_serie_a','soccer_germany_bundesliga','soccer_uefa_champs_league','soccer_uefa_europa_league','basketball_nba','baseball_mlb']);
    assert.ok(!odds.SOCCER.some(([k]) => CUPS.some(c => c[0] === k)));
  });

  await t('searchNew: active cups fetched with soccer params, inactive cup skipped without spending odds credits', async () => {
    const oldEnv = process.env.ODDS_API_KEY; process.env.ODDS_API_KEY = 'test-key';
    const oldFetch = global.fetch; const paths = [];
    const start = new Date(Date.now() + 864e5).toISOString();
    global.fetch = async url => {
      const u = new URL(String(url)); paths.push(u.pathname);
      const hdr = { get: k => ({ 'x-requests-remaining': '400', 'x-requests-used': '100' }[k.toLowerCase()] || null) };
      if (u.pathname === '/v4/sports') return { ok: true, status: 200, headers: hdr, json: async () => [
        { key: 'soccer_spain_copa_del_rey', active: true }, { key: 'soccer_italy_coppa_italia', active: true },
        { key: 'soccer_germany_dfb_pokal', active: true }, { key: 'soccer_fa_cup', active: false } ] };
      const sport = u.pathname.split('/')[3];
      assert.equal(u.searchParams.get('regions'), 'uk,eu'); assert.equal(u.searchParams.get('markets'), 'h2h,spreads,totals');
      const c = CUPS.find(x => x[0] === sport);
      return { ok: true, status: 200, headers: hdr, json: async () => [{ id: sport + '-1', sport_key: sport, sport_title: c[2], home_team: 'Home ' + sport, away_team: 'Away', commence_time: start, bookmakers: [book('Home ' + sport, 'Away')] }] };
    };
    try {
      const r = await odds.searchNew(CUPS.map(c => c[0]));
      assert.equal(r.error, undefined);
      assert.deepEqual(r.skipped.map(s => s.key), ['soccer_fa_cup']);
      assert.ok(!paths.includes('/v4/sports/soccer_fa_cup/odds'));
      assert.equal(r.events.length, 3);
      for (const e of r.events) {
        assert.equal(e.unit, 'goles');
        assert.deepEqual(e.markets.map(m => m.key).sort(), ['h2h', 'spreads', 'totals']);
        assert.equal(e.league, CUPS.find(c => c[0] === e.sport_key)[1]);
      }
    } finally { global.fetch = oldFetch; if (oldEnv === undefined) delete process.env.ODDS_API_KEY; else process.env.ODDS_API_KEY = oldEnv; odds.resetSearchCache(); }
  });

  await t('imported cup match auto-settles from scores like any soccer match (draw = Empate/Draw)', async () => {
    const now = Auto.nyLocalToUtc(2026, 11, 12, 18);
    const D = open(':memory:'); D.setupAdmin('admin', '1234'); const u = D.register(D.newInvite(), 'ana', '1234'); D.setOddsApiKey('test-secret-KEY99');
    const starts = new Date(now - 3 * 3600e3).toISOString();
    const ids = D.createEvent({ id: 'cdr-1', sport: 'Copa del Rey', sport_key: 'soccer_spain_copa_del_rey', home: 'Betis', away: 'Sevilla', unit: 'goles', starts,
      title: 'Copa del Rey: Betis vs Sevilla', markets: [
        { key: 'h2h', options: [{ label: 'Betis', odds: 120 }, { label: 'Sevilla', odds: 230 }, { label: 'Draw', odds: 240 }] },
        { key: 'totals', options: [{ label: 'Over', point: 2.5, odds: -110 }, { label: 'Under', point: 2.5, odds: -110 }] } ] }, 'real');
    const line = id => D.lines().find(l => l.id === id);
    const opt = (id, name) => line(id).options.find(o => (o.outcome || o.label) === name);
    D.placeBet(u, opt(ids[0], 'Draw').id, 100, Date.parse(starts) - 1000);
    const seen = [];
    await D.autoSettleTick(now, async sk => { seen.push(sk); return { events: sk === 'soccer_spain_copa_del_rey' ? [{ id: 'cdr-1', sport_key: sk, completed: true, home_team: 'Betis', away_team: 'Sevilla', scores: [{ name: 'Betis', score: '1' }, { name: 'Sevilla', score: '1' }] }] : [], usage: { remaining: 90 } }; });
    assert.deepEqual(seen, ['soccer_spain_copa_del_rey']);
    assert.equal(line(ids[0]).status, 'settled'); assert.equal(line(ids[1]).status, 'settled');
    assert.equal(D.myBets(u)[0].status, 'won');
  });
  console.log(n, 'cup tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
