// Europa League (Odds API soccer_uefa_europa_league, ESPN uefa.europa): admin search list, "Reales" list, Base de datos league picker, soccer settlement. Network mocked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { open } = require('./core');
const odds = require('./odds-api');
const Auto = require('./auto-settle');
const M = require('./public/markets');
const LDB = require('./lineup-db');
let n = 0;
const t = async (name, fn) => { await fn(); console.log('OK', name); n++; };
const K = 'soccer_uefa_europa_league';
const outs = (k, o) => o.map(([name, price, point]) => ({ name, price, ...(k === 'h2h' ? {} : { point }) }));
const book = (home, away) => ({ key: 'draftkings', title: 'DraftKings', markets: [
  { key: 'h2h', outcomes: outs('h2h', [[home, 120], [away, 230], ['Draw', 240]]) },
  { key: 'spreads', outcomes: outs('spreads', [[home, -110, -0.5], [away, -110, 0.5]]) },
  { key: 'totals', outcomes: outs('totals', [['Over', -115, 2.5], ['Under', -105, 2.5]]) },
] });

(async () => {
  await t('Europa League is listed next to Champions in the admin search (server + UI), the Reales list and Base de datos (ESPN uefa.europa)', () => {
    const idx = (arr, k) => arr.findIndex(([x]) => x === k);
    const s = odds.SEARCH_SPORTS; assert.equal(s[idx(s, K)][1], 'Europa League'); assert.equal(idx(s, K), idx(s, 'soccer_uefa_champs_league') + 1);
    const so = odds.SOCCER; assert.equal(so[idx(so, K)][1], 'Europa League'); assert.equal(idx(so, K), idx(so, 'soccer_uefa_champs_league') + 1);
    assert.equal(odds.DEFAULT_SPORT, 'soccer_spain_la_liga');
    assert.equal(odds.sportKey(K), K); assert.equal(odds.sportKey('soccer_uefa_europa_conference_league'), odds.DEFAULT_SPORT); // Conference not added
    const ui = fs.readFileSync(__dirname + '/public/app.js', 'utf8').split('\n').find(l => l.startsWith('const ODDS_LEAGUES'));
    assert.ok(ui.includes(`['${K}','Europa League']`));
    assert.ok(!ui.includes('conference') && !s.some(([k]) => /conference/.test(k)));
    assert.deepEqual(LDB.LEAGUES.find(([k]) => k === 'uefa.europa'), ['uefa.europa', 'Europa League']);
    assert.equal(odds.marketsForSport(K), 'h2h,spreads,totals'); assert.equal(odds.regionsForSport(K), 'uk,eu'); assert.equal(odds.creditsForSport(K), 6);
    assert.equal(M.eventBucket({ kind: 'real', sport_key: K }), 'soccer');
    assert.equal(Auto.autoSportOk(K), true); assert.equal(Auto.isSoccer(K), true);
    assert.equal(Auto.titleSportKey('Europa League: A vs B'), K); assert.equal(Auto.titleSportKey('UEFA Europa League: A vs B'), K);
  });

  await t('searchNew fetches Europa League with soccer params (mocked), inactive league is skipped without spending odds credits', async () => {
    const oldEnv = process.env.ODDS_API_KEY; process.env.ODDS_API_KEY = 'test-key'; const oldFetch = global.fetch; const paths = [];
    const start = new Date(Date.now() + 864e5).toISOString(); let active = true;
    global.fetch = async url => {
      const u = new URL(String(url)); paths.push(u.pathname);
      const hdr = { get: k => ({ 'x-requests-remaining': '400', 'x-requests-used': '100' }[k.toLowerCase()] || null) };
      if (u.pathname === '/v4/sports') return { ok: true, status: 200, headers: hdr, json: async () => [{ key: K, active }] };
      assert.equal(u.searchParams.get('regions'), 'uk,eu'); assert.equal(u.searchParams.get('markets'), 'h2h,spreads,totals');
      return { ok: true, status: 200, headers: hdr, json: async () => [{ id: 'el-1', sport_key: K, sport_title: 'UEFA Europa League', home_team: 'Roma', away_team: 'Porto', commence_time: start, bookmakers: [book('Roma', 'Porto')] }] };
    };
    try {
      const r = await odds.searchNew([K]);
      assert.ok(!r.error, r.error); assert.equal(r.events.length, 1); assert.equal(r.events[0].sport_key, K); assert.deepEqual(r.events[0].markets.map(m => m.key).sort(), ['h2h', 'spreads', 'totals']);
      assert.equal(paths.filter(p => /\/odds$/.test(p)).length, 1);
      active = false; paths.length = 0;
      const r2 = await odds.searchNew([K]); assert.deepEqual(r2.skipped.map(x => x.key), [K]); assert.equal(paths.filter(p => /\/odds$/.test(p)).length, 0);
    } finally { global.fetch = oldFetch; if (oldEnv === undefined) delete process.env.ODDS_API_KEY; else process.env.ODDS_API_KEY = oldEnv; odds.resetSearchCache(); }
  });

  await t('imported Europa League event: sport soccer, adjustable lines, auto-settle decides with the score', () => {
    const D = open(':memory:'); D.setupAdmin('admin', '1234'); const u = D.register(D.newInvite(), 'pepe', '1234');
    const ev = { id: 'el-77', sport: 'UEFA Europa League', sport_key: K, title: 'Roma vs Porto', home: 'Roma', away: 'Porto', unit: 'goles', markets: [
      { key: 'h2h', options: [{ label: 'Roma', odds: 120 }, { label: 'Porto', odds: 230 }, { label: 'Draw', odds: 240 }] },
      { key: 'spreads', options: [{ label: 'Roma', point: -0.5, odds: -110 }, { label: 'Porto', point: 0.5, odds: -110 }] },
      { key: 'totals', options: [{ label: 'Over', point: 2.5, odds: -115 }, { label: 'Under', point: 2.5, odds: -105 }] }] };
    D.createEvent(ev, 'real');
    const ls = D.linesWithAlt().filter(l => l.event_id === 'el-77');
    assert.ok(ls.every(l => l.sport === 'soccer')); assert.ok(ls.find(l => l.market === 'totals').alt); assert.ok(ls.find(l => l.market === 'spreads').alt);
    const tl = ls.find(l => l.market === 'totals'), ov = tl.options.find(o => o.outcome === 'Over');
    D.placeBet(u, ov.id, 100);
    const d = Auto.decideLine({ ...tl }, 2, 1, K); assert.equal(d.action, 'settle'); assert.equal(d.optionId, ov.id);
  });
  console.log(n, 'tests ok');
})().catch(e => { console.error(e); process.exit(1); });
