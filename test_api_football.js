// API-Football "Análisis" data layer: no key, fixture mapping, fatigue index, SQLite cache + quota floor. Network mocked.
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const AF = require('./api-football');
let n = 0;
const t = async (name, fn) => { try { await fn(); n++; console.log('OK', name); } catch (e) { console.error('FAIL', name); console.error(e); process.exitCode = 1; } };

const DAY = 86400000, HOUR = 3600000;
const KICK = Date.parse('2026-12-12T20:00:00Z');
const iso = ms => new Date(ms).toISOString();
const fx = (id, ts, home, away, status = 'FT', gh = 1, ga = 0, extra = null) => ({
  fixture: { id, date: iso(ts), timestamp: Math.floor(ts / 1000), status: { short: status, long: status } },
  league: { id: 140, name: 'La Liga', season: 2026 },
  teams: { home: { id: home[0], name: home[1] }, away: { id: away[0], name: away[1] } },
  goals: { home: gh, away: ga }, score: { extratime: { home: extra && extra[0] != null ? extra[0] : null, away: extra && extra[1] != null ? extra[1] : null } },
});
const RM = [541, 'Real Madrid'], BAR = [529, 'Barcelona'], SEV = [536, 'Sevilla'], VAL = [532, 'Valencia'], ATH = [531, 'Athletic Club'], BET = [543, 'Real Betis'];
// Target: Real Madrid vs Barcelona on 2026-12-12 20:00Z
const target = fx(900, KICK, RM, BAR, 'NS');
const dateList = [target, fx(901, KICK + 2 * HOUR, SEV, VAL, 'NS')];
// Real Madrid recent: 3 days ago (AET, cup), 7 days ago, 12 days ago, 20 days ago
const rmRecent = [
  fx(801, KICK - 3 * DAY, RM, SEV, 'AET', 2, 1, [2, 1]),
  fx(802, KICK - 7 * DAY, VAL, RM, 'FT', 0, 2),
  fx(803, KICK - 12 * DAY, RM, ATH, 'FT', 1, 1),
  fx(804, KICK - 20 * DAY, BET, RM, 'FT', 0, 0),
];
// Barcelona recent: 6 days ago, 13 days ago
const barRecent = [fx(811, KICK - 6 * DAY, BAR, BET, 'FT', 3, 0), fx(812, KICK - 13 * DAY, ATH, BAR, 'FT', 1, 2)];
// players: 11 starters with `mins` minutes + 2 subs
const playersResp = (team, mins, subMins = 20) => [{
  team: { id: team[0], name: team[1] },
  players: Array.from({ length: 11 }, (_, i) => ({ player: { id: team[0] * 100 + i, name: `${team[1]} P${i}` }, statistics: [{ games: { minutes: mins, substitute: false } }] }))
    .concat([0, 1].map(i => ({ player: { id: team[0] * 100 + 50 + i, name: `${team[1]} S${i}` }, statistics: [{ games: { minutes: subMins, substitute: true } }] }))),
}];
const injuries = [
  { player: { id: 54100, name: 'Real Madrid P0', type: 'Missing Fixture', reason: 'Knee Injury' }, team: { id: 541, name: 'Real Madrid' }, fixture: { id: 900 } },
  { player: { id: 54199, name: 'Real Madrid Bench', type: 'Missing Fixture', reason: 'Suspended' }, team: { id: 541, name: 'Real Madrid' }, fixture: { id: 900 } },
  { player: { id: 52901, name: 'Barcelona P1', type: 'Questionable', reason: 'Knock' }, team: { id: 529, name: 'Barcelona' }, fixture: { id: 900 } },
];

function mockFetch(opts = {}) {
  const calls = [];
  let remaining = opts.remaining ?? 100;
  const fn = async (url, init) => {
    const u = new URL(String(url));
    calls.push({ path: u.pathname, q: Object.fromEntries(u.searchParams), keyHeader: init && init.headers && init.headers['x-apisports-key'] });
    remaining--;
    const headers = new Headers({ 'x-ratelimit-requests-remaining': String(remaining), 'x-ratelimit-requests-limit': '100' });
    const ok = response => ({ ok: true, status: 200, headers, json: async () => ({ errors: [], results: response.length, response }) });
    if (opts.planError) return ok.call ? { ok: true, status: 200, headers, json: async () => ({ errors: { plan: 'Free plans do not have access to this date, try from 2026-12-06 to 2026-12-08.' }, response: [] }) } : null;
    if (u.pathname === '/fixtures' && u.searchParams.get('date')) return ok(u.searchParams.get('date') === '2026-12-12' ? dateList : []);
    if (u.pathname === '/fixtures' && u.searchParams.get('team') === '541') return ok(rmRecent);
    if (u.pathname === '/fixtures' && u.searchParams.get('team') === '529') return ok(barRecent);
    if (u.pathname === '/injuries') return ok(injuries);
    if (u.pathname === '/fixtures/players') {
      const id = Number(u.searchParams.get('fixture'));
      if ([801, 802, 803].includes(id)) return ok(playersResp(RM, id === 801 ? 120 : 90).concat(playersResp(SEV, 90)));
      if ([811, 812].includes(id)) return ok(playersResp(BAR, 90));
      return ok([]);
    }
    return ok([]);
  };
  return { fn, calls };
}
const line = (over = {}) => ({ id: 1, kind: 'real', sport: 'soccer', sport_key: 'soccer_spain_la_liga', home: 'Real Madrid', away: 'Barcelona', starts: iso(KICK), title: 'LaLiga: Real Madrid vs Barcelona', ...over });
const freshDb = () => { const db = new DatabaseSync(':memory:'); AF.attach(db); return db; };

(async () => {
  const oldFetch = global.fetch, oldKey = process.env.API_FOOTBALL_KEY;
  try {
    await t('no key: panel message, no network call, nothing thrown', async () => {
      delete process.env.API_FOOTBALL_KEY; freshDb();
      const m = mockFetch(); global.fetch = m.fn;
      const r = await AF.analyzeLine(line());
      assert.equal(r.available, false); assert.equal(r.configured, false);
      assert.equal(r.message, 'Análisis: falta configurar la clave de API-Football');
      assert.equal(m.calls.length, 0);
    });

    await t('non-soccer or custom lines: analysis not offered', async () => {
      process.env.API_FOOTBALL_KEY = 'test-key'; freshDb();
      const m = mockFetch(); global.fetch = m.fn;
      assert.equal((await AF.analyzeLine(line({ sport: 'hockey', sport_key: 'icehockey_nhl' }))).available, false);
      assert.equal((await AF.analyzeLine(line({ kind: 'custom' }))).available, false);
      assert.equal(m.calls.length, 0);
      assert.equal(AF.isRealSoccer({ kind: 'real', title: 'Copa del Rey: Betis vs Sevilla' }), true);
    });

    await t('mapping: Odds API names -> API-Football fixture by normalized name + date (aliases, accents, swapped)', async () => {
      assert.equal(AF.normName('Atlético de Madrid'), AF.normName('Atletico Madrid'));
      assert.equal(AF.normName('Paris Saint-Germain'), AF.normName('PSG'));
      assert.equal(AF.normName('Manchester United FC'), AF.normName('Man Utd'));
      const list = [fx(1, KICK, [1, 'FC Barcelona'], [2, 'Real Madrid CF'], 'NS'), fx(2, KICK, SEV, VAL, 'NS')];
      const m = AF.matchFixture(list, 'Real Madrid', 'Barcelona', KICK);
      assert.equal(m.f.fixture.id, 1); assert.equal(m.swapped, true);
      assert.equal(AF.matchFixture(list, 'Real Madrid', 'Barcelona', KICK + 3 * DAY), null, 'date too far');
      assert.equal(AF.matchFixture(list, 'Sevilla', 'Barcelona', KICK), null, 'different opponent');
    });

    let coldCalls;
    await t('full analysis: maps fixture, injuries both teams, schedule, minutes, fatigue; counts requests', async () => {
      process.env.API_FOOTBALL_KEY = 'test-key'; const db = freshDb();
      const m = mockFetch(); global.fetch = m.fn;
      const r = await AF.analyzeLine(line({ home: 'Real Madrid CF', away: 'FC Barcelona' }));
      assert.equal(r.available, true, JSON.stringify(r));
      assert.equal(r.match.fixtureId, 900);
      coldCalls = m.calls.length;
      // 1 date + 1 injuries + 2 team-last + 3 RM player fixtures + 2 BAR player fixtures = 9
      assert.equal(coldCalls, 9, JSON.stringify(m.calls.map(c => c.path + JSON.stringify(c.q))));
      assert.equal(r.requestsUsed, 9);
      assert.ok(m.calls.every(c => c.keyHeader === 'test-key'));
      const rm = r.teams.home.fatigue, bar = r.teams.away.fatigue;
      assert.equal(r.teams.home.name, 'Real Madrid CF');
      // RM: matches in 14d = 3 (3, 7, 12 days ago), rest 3 days, last match AET
      assert.equal(rm.matches14, 3); assert.equal(rm.restDays, 3); assert.equal(rm.components.extraTime.value, true);
      assert.equal(rm.consecutive, 2); // 3d and 7d ago are 4 days apart; 12d ago is 5 days earlier -> streak 2
      assert.equal(rm.minutesAvailable, true);
      // starters avg minutes: 7d window: 120 (3d ago) + 90 (7d ago exactly -> included) = 210 -> capped 100
      assert.equal(rm.components.minutes7.value, 210);
      assert.equal(rm.components.minutes14.value, 300);
      // index = .3*100 + .2*83 + .2*75 + .2*50 + .1*100 = 30 + 16.6 + 15 + 10 + 10 = 81.6 -> 82
      assert.equal(rm.components.minutes14.score, 83);
      assert.equal(rm.index, 82); assert.equal(rm.level, 'alto');
      // injuries: RM 2 out (1 key starter, 1 suspended bench), BAR 1 doubtful (not counted as out)
      assert.equal(rm.injuryCount, 2); assert.equal(rm.keyOutCount, 1);
      assert.ok(rm.injuries.some(i => i.suspended && i.name === 'Real Madrid Bench'));
      assert.equal(bar.injuryCount, 0); assert.equal(bar.doubtfulCount, 1);
      // BAR: 2 matches in 14d, rest 6 days, no ET, minutes 90 (7d) / 180 (14d)
      assert.equal(bar.matches14, 2); assert.equal(bar.restDays, 6);
      assert.equal(bar.components.minutes7.value, 90); assert.equal(bar.components.minutes14.value, 180);
      // .3*50 + .2*50 + .2*50 + .2*0 + .1*0 = 35
      assert.equal(bar.index, 35);
      assert.equal(r.quota.remaining, 100 - 9);
      // cache tables exist
      assert.ok(db.prepare("SELECT COUNT(*) n FROM af_cache").get().n >= 5);
    });

    await t('caching: second open makes 0 network calls; tables are additive/idempotent', async () => {
      const db = new DatabaseSync(':memory:'); AF.attach(db); AF.attach(db);
      process.env.API_FOOTBALL_KEY = 'test-key';
      const m = mockFetch(); global.fetch = m.fn;
      await AF.analyzeLine(line());
      const first = m.calls.length; assert.equal(first, 9);
      const r2 = await AF.analyzeLine(line());
      assert.equal(m.calls.length, first); assert.equal(r2.requestsUsed, 0); assert.equal(r2.available, true);
    });

    await t('quota floor: stops calling at <= 10 remaining and serves cached/stale data', async () => {
      process.env.API_FOOTBALL_KEY = 'test-key'; const db = freshDb();
      let m = mockFetch({ remaining: 12 }); global.fetch = m.fn;
      const r = await AF.analyzeLine(line());
      // starts with 12 remaining; each call decrements: after 2 calls remaining=10 -> stop
      assert.equal(m.calls.length, 2, 'only 2 calls before floor');
      assert.equal(r.quota.remaining, 10);
      // next open: still blocked, still mapped (date list cached), no new calls
      const before = m.calls.length;
      const r2 = await AF.analyzeLine(line());
      assert.equal(m.calls.length, before);
      assert.ok((r2.notices || []).some(x => /cuota/i.test(x)) || /cuota/i.test(r2.message || ''), JSON.stringify(r2));
    });

    await t('free-plan restriction is reported in Spanish, not cached as data', async () => {
      process.env.API_FOOTBALL_KEY = 'test-key'; freshDb();
      const m = mockFetch({ planError: true }); global.fetch = m.fn;
      const r = await AF.analyzeLine(line());
      assert.equal(r.available, false);
      assert.match(r.message, /plan gratis de API-Football no da acceso/);
      assert.match(r.message, /2026-12-06/);
      assert.equal(m.calls.length, 1);
    });
  } finally {
    global.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.API_FOOTBALL_KEY; else process.env.API_FOOTBALL_KEY = oldKey;
  }
  console.log(n + ' api-football tests passed');
})();
