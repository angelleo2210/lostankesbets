// "Base de datos" (lineup database, ESPN): minutes derivation, parsing, storage + query, import (mocked), admin gating.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const { spawn } = require('node:child_process');
const L = require('./lineup-db');
let n = 0;
const t = async (name, fn) => { try { await fn(); n++; console.log('OK', name); } catch (e) { console.error('FAIL', name); console.error(e); process.exitCode = 1; } };
const fx = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'test-fixtures', f), 'utf8'));
const EVE = fx('espn_summary_eve_ful.json'), RMA = fx('espn_summary_ath_rma.json');
const freshDb = () => { const db = new DatabaseSync(':memory:'); L.attach(db); return db; };
const clone = o => JSON.parse(JSON.stringify(o));

(async () => {
  await t('parseMinute handles added time and plain minutes', () => {
    assert.equal(L.parseMinute("67'"), 67); assert.equal(L.parseMinute("45'+3'"), 48); assert.equal(L.parseMinute("90'+4'"), 94);
    assert.equal(L.parseMinute(''), null); assert.equal(L.parseMinute(null), null);
  });
  await t('match end minute = 90 + 2nd-half added time; extra time >= 120', () => {
    assert.equal(L.matchEndMinute(EVE), 94); assert.equal(L.matchEndMinute(RMA), 95);
    assert.equal(L.matchEndMinute({ keyEvents: [] }), 90);
    const et = { keyEvents: [{ type: { text: 'End Extra Time' }, clock: { displayValue: "120'+2'" }, period: { number: 4 } }] };
    assert.equal(L.matchEndMinute(et), 122);
  });
  await t('playerMinutes: starter full, starter subbed off, sub in, sub in then off, red card, unused', () => {
    const none = new Map();
    assert.deepEqual(L.playerMinutes({ starter: true, athlete: { id: 1 } }, 94, none, none), { minIn: 0, minOut: 94, minutes: 94 });
    assert.equal(L.playerMinutes({ starter: true, subbedOut: true, athlete: { id: 1 }, plays: [{ substitution: true, clock: { displayValue: "61'" } }] }, 94, none, none).minutes, 61);
    assert.equal(L.playerMinutes({ starter: false, subbedIn: true, athlete: { id: 2 } }, 94, new Map([['2', 70]]), none).minutes, 24);
    assert.equal(L.playerMinutes({ starter: false, subbedIn: true, subbedOut: true, athlete: { id: 3 }, plays: [{ substitution: true, clock: { displayValue: "30'" } }, { substitution: true, clock: { displayValue: "59'" } }] }, 94, none, none).minutes, 29);
    assert.equal(L.playerMinutes({ starter: true, athlete: { id: 4 }, plays: [{ redCard: true, clock: { displayValue: "33'" } }] }, 95, none, none).minutes, 33);
    assert.equal(L.playerMinutes({ starter: false, athlete: { id: 5 } }, 90, none, none).minutes, 0);
  });
  await t('parseSummary (Everton–Fulham fixture): formation, team stats, players, subs from keyEvents', () => {
    const p = L.parseSummary(EVE, 'eng.1');
    assert.equal(p.match.event_id, '401879212'); assert.equal(p.match.season, 2026); assert.equal(p.match.completed, 1);
    assert.equal(p.match.home_score, 2); assert.equal(p.match.away_score, 2); assert.equal(p.match.end_minute, 94);
    const eve = p.teams.find(x => x.team.team_name === 'Everton').team, ful = p.teams.find(x => x.team.team_name === 'Fulham');
    assert.equal(eve.formation, '4-2-3-1'); assert.equal(eve.corners, 11); assert.equal(eve.shots, 20); assert.equal(eve.crosses, 37); assert.equal(eve.possession, 48.8);
    assert.equal(eve.home_away, 'home'); assert.equal(eve.opponent_name, 'Fulham');
    const kevin = ful.players.find(x => x.name === 'Kevin'), sess = ful.players.find(x => x.name === 'Ryan Sessegnon'), king = ful.players.find(x => x.name === 'Josh King');
    assert.equal(sess.minutes, 14); assert.equal(kevin.min_in, 14); assert.equal(kevin.minutes, 80); assert.equal(king.minutes, 29);
    assert.equal(ful.players.filter(x => x.starter).length, 11);
  });
  await t('parseSummary (Athletic–Real Madrid fixture): red card minutes, sub minutes, per-player shots', () => {
    const p = L.parseSummary(RMA, 'esp.1'), rm = p.teams.find(x => x.team.team_id === '86');
    assert.equal(rm.team.home_away, 'away'); assert.equal(rm.team.goals_for, 1); assert.equal(rm.team.corners, 4);
    const by = nm => rm.players.find(x => x.name === nm);
    assert.equal(by('Aurélien Tchouaméni').minutes, 33); assert.equal(by('Aurélien Tchouaméni').red, 1);
    assert.equal(by('Vinícius Júnior').minutes, 71); assert.equal(by('Kylian Mbappé').minutes, 24); assert.equal(by('Kylian Mbappé').shots, 3);
    assert.equal(by('Kylian Mbappé').starter, 0); assert.equal(by('Yan Diomande').position, 'AM-L');
  });
  const seeded = () => {
    const db = freshDb(); L.storeParsed(L.parseSummary(RMA, 'esp.1')); L.storeParsed(L.parseSummary(EVE, 'eng.1'));
    // a second, synthetic Madrid home match where Mbappé starts and Diomande is on the bench
    const s = clone(RMA); const c = s.header.competitions[0]; c.id = '999001'; c.date = '2026-11-28T20:00Z';
    for (const x of c.competitors) { x.homeAway = x.homeAway === 'home' ? 'away' : 'home'; x.score = x.team.id === '86' ? '3' : '0'; }
    for (const r of s.rosters) { r.homeAway = r.homeAway === 'home' ? 'away' : 'home'; if (r.team.id === '86') { r.formation = '4-3-3'; for (const p of r.roster) {
      if (p.athlete.displayName === 'Kylian Mbappé') { p.starter = true; p.subbedIn = false; p.plays = []; }
      if (p.athlete.displayName === 'Yan Diomande') { p.starter = false; p.subbedOut = false; p.plays = []; }
      if (p.athlete.displayName === 'Aurélien Tchouaméni') p.plays = []; } } }
    s.keyEvents = s.keyEvents.filter(k => !/Substitution|Red/.test(k.type.text));
    for (const b of s.boxscore.teams) if (b.team.id === '86') b.statistics.find(x => x.name === 'wonCorners').value = 10;
    L.storeParsed(L.parseSummary(s, 'esp.1'));
    return db;
  };
  await t('storage is idempotent; players list and filter options', () => {
    const db = seeded(); L.storeParsed(L.parseSummary(RMA, 'esp.1'));
    assert.equal(db.prepare('SELECT COUNT(*) c FROM lu_matches').get().c, 3);
    assert.equal(db.prepare("SELECT COUNT(*) c FROM lu_player_stats WHERE event_id='401882785' AND team_id='86'").get().c, RMA.rosters[1].roster.length);
    const ps = L.players('86'); assert.ok(ps.find(p => p.name === 'Vinícius Júnior' && p.starts === 2));
    assert.ok(!ps.find(p => p.apps === 0));
    const o = L.filterOptions('86'); assert.deepEqual(o.formations.map(f => f.v).sort(), ['4-2-3-1', '4-3-3']); assert.deepEqual(o.seasons.map(s => s.label), ['2026-27']);
  });
  await t('query: players who started together, played mode, filters, averages and sample size', () => {
    seeded();
    const id = nm => L.players('86').find(p => p.name === nm).id;
    const vini = id('Vinícius Júnior'), mbappe = id('Kylian Mbappé'), dio = id('Yan Diomande');
    let r = L.query({ teamId: '86', players: [vini, dio] });
    assert.equal(r.n, 1); assert.equal(r.matches[0].opponent, 'Athletic Club'); assert.equal(r.matches[0].team.corners, 4);
    assert.equal(r.matches[0].team.red_cards, 1);
    r = L.query({ teamId: '86', players: [vini, mbappe] }); assert.equal(r.n, 1); assert.equal(r.matches[0].formation, '4-3-3'); assert.equal(r.matches[0].team.corners, 10);
    r = L.query({ teamId: '86', players: [vini, mbappe, dio] }); assert.equal(r.n, 0);
    r = L.query({ teamId: '86', players: [vini, mbappe, dio], mode: 'played' }); assert.equal(r.n, 1); // Diomande unused in the synthetic match
    r = L.query({ teamId: '86', players: [vini, mbappe], mode: 'played' }); assert.equal(r.n, 2);
    assert.equal(r.averages.team.corners, 7); assert.equal(r.averages.players.find(p => p.id === mbappe).minutes, (95 + 24) / 2);
    assert.equal(r.averages.players.find(p => p.id === mbappe).totals.shots, 3 + 3);
    assert.deepEqual(r.record, { G: 1, E: 1, P: 0 }); assert.ok(r.sampleNote);
    assert.equal(L.query({ teamId: '86', homeAway: 'home' }).n, 1);
    assert.equal(L.query({ teamId: '86', formation: '4-2-3-1' }).n, 1);
    assert.equal(L.query({ teamId: '86', from: '2026-12-01' }).n, 1);
    assert.equal(L.query({ teamId: '86', to: '2026-11-30' }).n, 1);
    assert.equal(L.query({ teamId: '86', opponentId: '93' }).n, 2);
    assert.equal(L.query({ teamId: '86', competition: 'Premier League' }).n, 0);
    assert.throws(() => L.query({}), /Elige un equipo/);
  });
  await t('importTeam: all competitions per season, skips friendlies/unfinished, never refetches finished matches', async () => {
    const db = freshDb(); const old = global.fetch; L._setThrottle(0);
    const calls = [];
    const ev = (id, slug, done = true) => ({ id, league: { slug }, competitions: [{ status: { type: { completed: done } } }] });
    global.fetch = async url => { const u = new URL(url); calls.push(u.pathname + u.search);
      const json = u.pathname.endsWith('/all/teams/86/schedule') ? { team: { displayName: 'Real Madrid' }, events: u.searchParams.get('season') === '2026' ? [ev('401882785', 'esp.1'), ev('1', 'club.friendly'), ev('2', 'esp.1', false)] : [ev('401879212', 'eng.1')] }
        : u.pathname.endsWith('/summary') ? (u.searchParams.get('event') === '401882785' ? RMA : EVE) : {};
      return { ok: true, status: 200, json: async () => json }; };
    try {
      let st = await L.importTeam('86');
      assert.equal(st.found, 2); assert.equal(st.fetched, 2); assert.equal(st.failed, 0); assert.equal(st.teamName, 'Real Madrid');
      assert.ok(calls.some(c => c.includes('/esp.1/summary?event=401882785'))); assert.ok(!calls.some(c => c.includes('event=1')));
      calls.length = 0; st = await L.importTeam('86');
      assert.equal(st.skipped, 2); assert.equal(st.fetched, 0); assert.ok(!calls.some(c => c.includes('/summary')));
      assert.equal(db.prepare('SELECT COUNT(*) c FROM lu_imports').get().c, 2);
    } finally { global.fetch = old; L._setThrottle(1100); }
  });

  // Synthetic, fully controlled corner data: Team 1 imported (4 matches), Team 2 only stored as an opponent of Team 1... plus Team 3 imported.
  const mk = (id, date, ha1, c1, c2, season = 2026) => {
    const home = ha1 === 'home', h = { id: '1', displayName: 'Equipo A' }, aw = { id: '2', displayName: 'Equipo B' };
    const comp = { id, date, status: { type: { completed: true } }, competitors: [home ? { ...{}, homeAway: 'home', team: h, score: '1' } : { homeAway: 'home', team: aw, score: '0' }, home ? { homeAway: 'away', team: aw, score: '0' } : { homeAway: 'away', team: h, score: '1' }] };
    const st = c => [{ name: 'wonCorners', value: c }, { name: 'totalShots', value: c * 2 }];
    return { header: { season: { year: season }, league: { slug: 'esp.1', shortName: 'LALIGA' }, competitions: [comp] }, keyEvents: [],
      boxscore: { teams: [{ team: home ? h : aw, statistics: st(home ? c1 : c2) }, { team: home ? aw : h, statistics: st(home ? c2 : c1) }] },
      rosters: [{ homeAway: 'home', team: home ? h : aw, formation: '4-3-3', roster: [] }, { homeAway: 'away', team: home ? aw : h, formation: '4-3-3', roster: [] }] };
  };
  const cornersDb = () => {
    const db = freshDb();
    // A: home 10/2, home 6/4, away 4/8, away 2/10  => A home: for 8, conceded 3, total 11 ; A away: for 3, conceded 9, total 12
    for (const [id, d, ha, c1, c2] of [['m1', '2026-09-01T20:00Z', 'home', 10, 2], ['m2', '2026-09-08T20:00Z', 'home', 6, 4], ['m3', '2026-09-15T20:00Z', 'away', 4, 8], ['m4', '2026-09-22T20:00Z', 'away', 2, 10]]) L.storeParsed(L.parseSummary(mk(id, d, ha, c1, c2)));
    db.prepare("INSERT INTO lu_imports(team_id, team_name, started, finished, found) VALUES('1','Equipo A',1,2,4)").run();
    return db;
  };
  await t('lineup query: corners/shots conceded (opponent row) and totals, plus over percentages', () => {
    cornersDb();
    const r = L.query({ teamId: '1' });
    assert.deepEqual(r.matches.map(m => [m.team.corners, m.team.corners_conceded, m.team.corners_total]), [[2, 10, 12], [4, 8, 12], [6, 4, 10], [10, 2, 12]]);
    assert.equal(r.averages.team.corners, 5.5); assert.equal(r.averages.team.corners_conceded, 6); assert.equal(r.averages.team.corners_total, 11.5);
    assert.equal(r.averages.team.shots_conceded, 12);
    assert.deepEqual(r.cornersOver['10.5'], { n: 4, over: 3, pct: 75 }); assert.equal(r.cornersOver['8.5'].pct, 100);
  });
  await t('corners matchup: for/conceded split home/away, estimate formula, over %, missing rival + Importar flag', () => {
    cornersDb();
    const r = L.cornersMatchup({ a: '1', b: '2', venueA: 'home' });
    assert.equal(r.A.imported, true); assert.equal(r.B.imported, false);
    assert.deepEqual(r.missing.map(m => [m.id, m.name, m.stored]), [['2', 'Equipo B', 4]]);
    assert.equal(r.A.home.n, 2); assert.equal(r.A.home.cornersFor, 8); assert.equal(r.A.home.cornersAgainst, 3); assert.equal(r.A.home.total, 11);
    assert.equal(r.A.away.cornersFor, 3); assert.equal(r.A.away.cornersAgainst, 9);
    assert.equal(r.A.last5.n, 4); assert.equal(r.A.season.n, 4);
    // B away (= when A is home): B's corners = 2 and 4 -> for 3 ; B conceded = A's 10 and 6 -> 8
    assert.equal(r.B.away.n, 2); assert.equal(r.B.away.cornersFor, 3); assert.equal(r.B.away.cornersAgainst, 8);
    // expected A = avg(A home for 8, B away conceded 8) = 8 ; expected B = avg(B away for 3, A home conceded 3) = 3 ; total 11
    assert.equal(r.estimate.expectedA, 8); assert.equal(r.estimate.expectedB, 3); assert.equal(r.estimate.total, 11);
    assert.equal(r.h2h.n, 4); assert.equal(r.h2h.over['10.5'], 75);
    const sw = L.cornersMatchup({ a: '1', b: '2', venueA: 'away' });
    // A away for 3, B home conceded: B home games are m3,m4 where B is home... B conceded = A corners away 4,2 -> 3 => expA 3
    assert.equal(sw.estimate.expectedA, 3);
    assert.throws(() => L.cornersMatchup({ a: '1' }), /dos equipos/);
  });

  await t('shots matchup: shots and shots on target for/conceded/total, splits, over lines, estimate, h2h, missing rival', () => {
    const db = freshDb();
    // [id, date, A home?, A shots, B shots, A sot, B sot]
    const mkS = (id, date, aHome, sa, sb, ta, tb) => {
      const A = { id: '1', displayName: 'Equipo A' }, Bo = { id: '2', displayName: 'Equipo B' };
      const comp = { id, date, status: { type: { completed: true } }, competitors: [{ homeAway: 'home', team: aHome ? A : Bo, score: '1' }, { homeAway: 'away', team: aHome ? Bo : A, score: '0' }] };
      const st = (sh, so) => [{ name: 'totalShots', value: sh }, { name: 'shotsOnTarget', value: so }];
      return { header: { season: { year: 2026 }, league: { slug: 'esp.1', shortName: 'LALIGA' }, competitions: [comp] }, keyEvents: [],
        boxscore: { teams: [{ team: aHome ? A : Bo, statistics: st(aHome ? sa : sb, aHome ? ta : tb) }, { team: aHome ? Bo : A, statistics: st(aHome ? sb : sa, aHome ? tb : ta) }] },
        rosters: [{ homeAway: 'home', team: aHome ? A : Bo, formation: '4-3-3', roster: [] }, { homeAway: 'away', team: aHome ? Bo : A, formation: '4-3-3', roster: [] }] };
    };
    // A home: 20/10 shots (sot 8/3), 16/6 (6/2) ; A away: 12/14 (4/5), 10/18 (3/7)
    for (const x of [['s1', '2026-09-01T20:00Z', true, 20, 10, 8, 3], ['s2', '2026-09-08T20:00Z', true, 16, 6, 6, 2], ['s3', '2026-09-15T20:00Z', false, 12, 14, 4, 5], ['s4', '2026-09-22T20:00Z', false, 10, 18, 3, 7]]) L.storeParsed(L.parseSummary(mkS(...x)));
    db.prepare("INSERT INTO lu_imports(team_id, team_name, started, finished, found) VALUES('1','Equipo A',1,2,4)").run();
    const r = L.shotsMatchup({ a: '1', b: '2', venueA: 'home' });
    assert.equal(r.A.imported, true); assert.equal(r.B.imported, false); assert.deepEqual(r.missing.map(m => [m.id, m.name, m.stored]), [['2', 'Equipo B', 4]]);
    const ah = r.A.shots.home; assert.equal(ah.n, 2); assert.equal(ah.for, 18); assert.equal(ah.against, 8); assert.equal(ah.total, 26);
    assert.equal(ah.overTotal['24.5'], 50); assert.equal(ah.overFor['16.5'], 50); assert.equal(ah.overAgainst['10.5'], 0);
    const as = r.A.sot.home; assert.equal(as.for, 7); assert.equal(as.against, 2.5); assert.equal(as.total, 9.5);
    // A home => B away. B's away matches = s1, s2: B conceded = A shots 20, 16 -> 18 ; A home for 18 => expected A = avg(18, 18) = 18
    // B away for = B shots in s1, s2 = 10, 6 -> 8 ; A home conceded = B shots = 10, 6 -> 8 => expected B = 8 ; total 26
    assert.equal(r.estimate.shots.expectedA, 18); assert.equal(r.estimate.shots.expectedB, 8); assert.equal(r.estimate.shots.total, 26);
    // sot: A = avg(A home for 7, B away conceded 8, 6 -> 7) = 7 ; B = avg(B away for 3, 2 -> 2.5 ; A home conceded 3, 2 -> 2.5) = 2.5 ; total 9.5
    assert.equal(r.estimate.sot.expectedA, 7); assert.equal(r.estimate.sot.expectedB, 2.5); assert.equal(r.estimate.sot.total, 9.5);
    // swap venue: A away => B home (s3, s4)
    const sw = L.shotsMatchup({ a: '1', b: '2', venueA: 'away' });
    // A away for = 12, 10 -> 11 ; B home conceded = A away shots 12, 10 -> 11 => 11 ; B home for = 14, 18 -> 16 ; A away conceded 14, 18 -> 16 => 16 ; total 27
    assert.equal(sw.estimate.shots.expectedA, 11); assert.equal(sw.estimate.shots.expectedB, 16); assert.equal(sw.estimate.shots.total, 27);
    assert.equal(r.h2h.n, 4); assert.equal(r.h2h.shots.total, 26.5); assert.equal(r.h2h.sot.total, 9.5);
    assert.deepEqual(r.estimate.shots.lines.total, [20.5, 22.5, 24.5, 26.5, 28.5, 30.5]); assert.deepEqual(r.estimate.sot.lines.team, [3.5, 4.5, 5.5, 6.5, 7.5]);
    assert.throws(() => L.shotsMatchup({ a: '1' }), /dos equipos/);
  });
  await t('UI: third switch "Tiros: equipo vs rival" and admin-only shots route', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'public/lineups.js'), 'utf8');
    assert.ok(ui.includes("['shots', 'Tiros: equipo vs rival']") && ui.includes("S.sub === 'shots'") && ui.includes('/admin/lineups/shots'));
    assert.ok(ui.includes("['corners', 'Córners: equipo vs rival']"));
    const srv = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    assert.ok(/app\.post\('\/api\/admin\/lineups\/shots', h\(r => \{ adminOnly\(r\);/.test(srv));
  });
  await t('UI: Córners sub-view exists, Spanish labels, conceded corners in results', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'public/lineups.js'), 'utf8');
    assert.ok(ui.includes('Córners: equipo vs rival') && ui.includes('Córners que concede') && ui.includes('data-lu-imp=') && ui.includes('Importar ${esc(t.name)}'));
    const srv = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    assert.ok(/app\.post\('\/api\/admin\/lineups\/corners', h\(r => \{ adminOnly\(r\);/.test(srv));
  });
  await t('UI: Base de datos tab and Análisis panel are admin-only in the frontend', () => {
    const app = fs.readFileSync(path.join(__dirname, 'public/app.js'), 'utf8'), html = fs.readFileSync(path.join(__dirname, 'public/index.html'), 'utf8');
    assert.ok(app.includes("me.is_admin ? [['basedatos', 'Base de datos'], ['admin', 'Admin']] : []"));
    assert.ok(app.includes("tab === 'basedatos' && !me.is_admin"));
    assert.ok(app.includes('${me?.is_admin && isRealSoccerLine(base) ? `<details class="analysis-box"'));
    assert.ok(html.includes('<script src="lineups.js"></script>'));
    const ui = fs.readFileSync(path.join(__dirname, 'public/lineups.js'), 'utf8');
    assert.ok(ui.includes('<h2>Base de datos</h2>') && ui.includes('ataques'));
  });
  await t('server: non-admins get 403 on Análisis and every Base de datos route; no session 401; admin OK', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-lu-')), port = 30000 + Math.floor(Math.random() * 20000);
    const env = { ...process.env, DB_FILE: path.join(dir, 'test.db'), PORT: String(port) }; delete env.ADMIN_PIN; delete env.API_FOOTBALL_KEY; delete env.ODDS_API_KEY;
    const srv = spawn(process.execPath, ['server.js'], { cwd: __dirname, env, stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('server no arrancó')), 8000); srv.stdout.on('data', d => { if (String(d).includes('LosTankesBets en')) { clearTimeout(to); res(); } }); srv.on('exit', c => rej(new Error('exit ' + c))); });
      const call = async (p, tok, body) => { const r = await fetch(`http://127.0.0.1:${port}/api${p}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-token': tok || '' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
      const adm = (await call('/setup', null, { username: 'angel', pin: '1234' })).body.token; assert.ok(adm);
      const code = (await call('/admin/invites', adm, {})).body.code;
      const usr = (await call('/register', null, { code, username: 'amigo', pin: '5678' })).body.token; assert.ok(usr);
      const routes = [['/analysis/1'], ['/admin/lineups/leagues'], ['/admin/lineups/teams?league=esp.1'], ['/admin/lineups/import', { teamId: '86' }], ['/admin/lineups/import/86'], ['/admin/lineups/players/86'], ['/admin/lineups/query', { teamId: '86' }], ['/admin/lineups/corners', { a: '86', b: '83' }], ['/admin/lineups/shots', { a: '86', b: '83' }]];
      for (const [p, b] of routes) {
        const r = await call(p, usr, b); assert.equal(r.status, 403, p); assert.equal(r.body.error, 'Solo el administrador');
        assert.equal((await call(p, null, b)).status, 401, p);
      }
      const lg = await call('/admin/lineups/leagues', adm); assert.equal(lg.status, 200); assert.ok(lg.body.leagues.some(l => l.key === 'esp.1'));
      const q = await call('/admin/lineups/query', adm, { teamId: '86' }); assert.equal(q.status, 200); assert.equal(q.body.n, 0);
      const pl = await call('/admin/lineups/players/86', adm); assert.equal(pl.status, 200); assert.deepEqual(pl.body.players, []);
      const an = await call('/analysis/999999', adm); assert.equal(an.status, 400); // admin passes the gate; line simply does not exist
      const me = await call('/me', usr); assert.equal(me.status, 200); assert.ok(!me.body.is_admin);
    } finally { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
  });
  console.log(`${n} pruebas OK`);
})();
