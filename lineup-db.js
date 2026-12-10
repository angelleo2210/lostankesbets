// "Base de datos" (admin only): lineup database built from ESPN's public, unofficial soccer API (no key).
// Read-only with respect to the betting app: it only creates/writes its own lu_* tables and never touches
// bets, balances, lines, settlement or users.
//
// ESPN endpoints (site.api.espn.com/apis/site/v2/sports/soccer):
//   /{league}/teams                          teams of a league (for the team picker)
//   /all/teams/{teamId}/schedule?season=YYYY  every competition of a team in a season (YYYY = start year: 2026 = 2026-27)
//   /{league}/summary?event=ID               rosters (formation, starters, positions, per-player stats), keyEvents
//                                            (substitutions, cards), boxscore team stats (corners, shots, crosses...)
// Politeness: one request at a time, >= 1.1 s apart; finished matches are stored once and never refetched.
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const LEAGUES = [
  ['esp.1', 'LaLiga'], ['eng.1', 'Premier League'], ['ita.1', 'Serie A'], ['ger.1', 'Bundesliga'], ['fra.1', 'Ligue 1'],
  ['usa.1', 'MLS'], ['por.1', 'Liga Portugal'], ['ned.1', 'Eredivisie'], ['mex.1', 'Liga MX'],
  ['uefa.europa', 'Europa League'],
];
const SEASONS = [2026, 2025]; // 2026-27 (current) and 2025-26
const seasonLabel = y => `${y}-${String((Number(y) + 1) % 100).padStart(2, '0')}`;
const THROTTLE_MS = 1100;
const TEAM_LIST_TTL = 7 * 86400000;

let db = null;
function attach(database) {
  db = database;
  db.exec(`CREATE TABLE IF NOT EXISTS lu_matches(event_id TEXT PRIMARY KEY, league TEXT, competition TEXT, stage TEXT, season INTEGER,
      date TEXT, home_id TEXT, home_name TEXT, away_id TEXT, away_name TEXT, home_score INTEGER, away_score INTEGER,
      end_minute INTEGER, completed INTEGER NOT NULL DEFAULT 0, fetched_at INTEGER);
    CREATE TABLE IF NOT EXISTS lu_team_stats(event_id TEXT, team_id TEXT, team_name TEXT, home_away TEXT, opponent_id TEXT, opponent_name TEXT,
      goals_for INTEGER, goals_against INTEGER, formation TEXT, corners REAL, shots REAL, shots_on_target REAL, crosses REAL,
      accurate_crosses REAL, possession REAL, long_balls REAL, passes REAL, accurate_passes REAL, fouls REAL, offsides REAL,
      interceptions REAL, clearances REAL, stats_json TEXT, PRIMARY KEY(event_id, team_id));
    CREATE TABLE IF NOT EXISTS lu_player_stats(event_id TEXT, team_id TEXT, athlete_id TEXT, name TEXT, starter INTEGER, position TEXT,
      formation_place INTEGER, subbed_in INTEGER, subbed_out INTEGER, min_in INTEGER, min_out INTEGER, minutes INTEGER,
      shots INTEGER, shots_on_target INTEGER, goals INTEGER, assists INTEGER, fouls_committed INTEGER, fouls_suffered INTEGER,
      yellow INTEGER, red INTEGER, offsides INTEGER, saves INTEGER, PRIMARY KEY(event_id, team_id, athlete_id));
    CREATE INDEX IF NOT EXISTS lu_ps_team ON lu_player_stats(team_id, athlete_id);
    CREATE INDEX IF NOT EXISTS lu_ts_team ON lu_team_stats(team_id);
    CREATE TABLE IF NOT EXISTS lu_teams(team_id TEXT, league TEXT, name TEXT, fetched_at INTEGER, PRIMARY KEY(team_id, league));
    CREATE TABLE IF NOT EXISTS lu_imports(id INTEGER PRIMARY KEY, team_id TEXT, team_name TEXT, seasons TEXT, started INTEGER, finished INTEGER,
      found INTEGER, fetched INTEGER, skipped INTEGER, failed INTEGER, error TEXT);`);
}

// ---------- parsing ----------
// "45'+3'" -> 48, "90'+4'" -> 94, "67'" -> 67. Approximation: added time is just added to the base minute.
function parseMinute(v) {
  const m = String(v == null ? '' : v).match(/(\d+)\s*'?\s*(?:\+\s*(\d+))?/);
  return m ? Number(m[1]) + (m[2] ? Number(m[2]) : 0) : null;
}
// Full length of the match in minutes (incl. 2nd-half or extra-time added time). Default 90.
function matchEndMinute(summary) {
  let end = 90;
  for (const k of summary.keyEvents || []) {
    const txt = (k.type && k.type.text) || '';
    const min = parseMinute(k.clock && k.clock.displayValue);
    if (min == null) continue;
    const period = k.period && k.period.number;
    if (/^End (Regular Time|Extra Time|of Extra Time)/i.test(txt) || txt === 'Full Time') end = Math.max(end, min);
    else if (period >= 2 && min > end && !/Shootout|Penalty - Saved|Penalty - Scored/i.test(txt)) end = Math.max(end, min);
  }
  const st = summary.header && summary.header.competitions && summary.header.competitions[0] && summary.header.competitions[0].status;
  if (st && st.type && /AET|PEN|Extra/i.test(`${st.type.detail} ${st.type.name}`)) end = Math.max(end, 120);
  return end;
}
const statMap = arr => { const o = {}; for (const s of arr || []) { const v = s.value != null ? Number(s.value) : parseFloat(s.displayValue); o[s.name] = Number.isFinite(v) ? v : null; } return o; };

// Minutes: starters play from 0 until their substitution / red card / the end; subs from their entry minute.
// Substitution minute comes from the player's own plays (substitution=true) and, as fallback, from keyEvents.
function playerMinutes(p, endMinute, subIn, subOut) {
  const plays = p.plays || [];
  const subMins = plays.filter(x => x.substitution).map(x => parseMinute(x.clock && x.clock.displayValue)).filter(x => x != null);
  const redMin = plays.filter(x => x.redCard).map(x => parseMinute(x.clock && x.clock.displayValue)).filter(x => x != null)[0];
  const id = String(p.athlete && p.athlete.id);
  let minIn = null, minOut = null;
  if (p.starter) {
    minIn = 0;
    if (p.subbedOut) minOut = subOut.get(id) ?? subMins[0] ?? null;
  } else if (p.subbedIn) {
    minIn = subIn.get(id) ?? subMins[0] ?? null;
    if (p.subbedOut) minOut = subOut.get(id) ?? (subMins.length > 1 ? subMins[subMins.length - 1] : null);
  } else return { minIn: null, minOut: null, minutes: 0 };
  if (minIn == null) return { minIn: null, minOut: null, minutes: null };
  if (redMin != null && (minOut == null || redMin < minOut)) minOut = redMin;
  if (minOut == null) minOut = endMinute;
  minOut = Math.min(minOut, endMinute);
  return { minIn, minOut, minutes: Math.max(0, minOut - minIn) };
}

function parseSummary(s, league) {
  const comp = s.header && s.header.competitions && s.header.competitions[0];
  if (!comp) throw new Error('summary sin header');
  const eventId = String(comp.id || (s.header && s.header.id));
  const completed = !!(comp.status && comp.status.type && comp.status.type.completed);
  const endMinute = matchEndMinute(s);
  const cs = comp.competitors || [];
  const home = cs.find(c => c.homeAway === 'home') || cs[0] || {}, away = cs.find(c => c.homeAway === 'away') || cs[1] || {};
  const score = c => { const v = c && (typeof c.score === 'object' ? c.score && c.score.value : c.score); return v == null || v === '' ? null : Number(v); };
  const subIn = new Map(), subOut = new Map();
  for (const k of s.keyEvents || []) {
    if (!k.type || !/substitution/i.test(k.type.type || k.type.text || '')) continue;
    const min = parseMinute(k.clock && k.clock.displayValue), parts = k.participants || [];
    if (min == null) continue;
    if (parts[0] && parts[0].athlete) subIn.set(String(parts[0].athlete.id), min);
    if (parts[1] && parts[1].athlete) subOut.set(String(parts[1].athlete.id), min);
  }
  const box = new Map(((s.boxscore && s.boxscore.teams) || []).map(t => [String(t.team && t.team.id), statMap(t.statistics)]));
  const season = s.header && s.header.season && s.header.season.year;
  const match = {
    event_id: eventId, league: league || (s.header && s.header.league && s.header.league.slug) || null,
    competition: (s.header && s.header.league && (s.header.league.shortName || s.header.league.name)) || null,
    stage: (s.header && s.header.season && s.header.season.name) || null, season: season != null ? Number(season) : null,
    date: comp.date || null, home_id: String(home.team && home.team.id), home_name: home.team && home.team.displayName,
    away_id: String(away.team && away.team.id), away_name: away.team && away.team.displayName,
    home_score: score(home), away_score: score(away), end_minute: endMinute, completed: completed ? 1 : 0,
  };
  const teams = (s.rosters || []).map(r => {
    const tid = String(r.team && r.team.id), isHome = r.homeAway === 'home';
    const st = box.get(tid) || {};
    const team = {
      event_id: eventId, team_id: tid, team_name: r.team && r.team.displayName, home_away: r.homeAway,
      opponent_id: isHome ? match.away_id : match.home_id, opponent_name: isHome ? match.away_name : match.home_name,
      goals_for: isHome ? match.home_score : match.away_score, goals_against: isHome ? match.away_score : match.home_score,
      formation: r.formation || null, corners: st.wonCorners ?? null, shots: st.totalShots ?? null, shots_on_target: st.shotsOnTarget ?? null,
      crosses: st.totalCrosses ?? null, accurate_crosses: st.accurateCrosses ?? null, possession: st.possessionPct ?? null,
      long_balls: st.totalLongBalls ?? null, passes: st.totalPasses ?? null, accurate_passes: st.accuratePasses ?? null,
      fouls: st.foulsCommitted ?? null, offsides: st.offsides ?? null, interceptions: st.interceptions ?? null, clearances: st.totalClearance ?? null,
      stats_json: JSON.stringify(st),
    };
    const players = (r.roster || []).filter(p => p.athlete).map(p => {
      const ps = statMap(p.stats), mins = playerMinutes(p, endMinute, subIn, subOut);
      return {
        event_id: eventId, team_id: tid, athlete_id: String(p.athlete.id), name: p.athlete.displayName || p.athlete.fullName,
        starter: p.starter ? 1 : 0, position: (p.position && p.position.abbreviation) || null, formation_place: Number(p.formationPlace) || 0,
        subbed_in: p.subbedIn ? 1 : 0, subbed_out: p.subbedOut ? 1 : 0, min_in: mins.minIn, min_out: mins.minOut, minutes: mins.minutes,
        shots: ps.totalShots ?? null, shots_on_target: ps.shotsOnTarget ?? null, goals: ps.totalGoals ?? null, assists: ps.goalAssists ?? null,
        fouls_committed: ps.foulsCommitted ?? null, fouls_suffered: ps.foulsSuffered ?? null, yellow: ps.yellowCards ?? null,
        red: ps.redCards ?? null, offsides: ps.offsides ?? null, saves: ps.saves ?? null,
      };
    });
    return { team, players };
  });
  return { match, teams };
}

// ---------- storage ----------
const ins = (table, row) => { const k = Object.keys(row); db.prepare(`INSERT OR REPLACE INTO ${table}(${k.join(',')}) VALUES(${k.map(() => '?').join(',')})`).run(...k.map(x => row[x] ?? null)); };
function storeParsed(parsed) {
  db.exec('BEGIN');
  try {
    ins('lu_matches', { ...parsed.match, fetched_at: Date.now() });
    db.prepare('DELETE FROM lu_team_stats WHERE event_id=?').run(parsed.match.event_id);
    db.prepare('DELETE FROM lu_player_stats WHERE event_id=?').run(parsed.match.event_id);
    for (const t of parsed.teams) { ins('lu_team_stats', t.team); for (const p of t.players) ins('lu_player_stats', p); }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}
const haveFinished = id => !!db.prepare('SELECT 1 FROM lu_matches WHERE event_id=? AND completed=1').get(String(id));

// ---------- network (throttled, serialized) ----------
let chain = Promise.resolve(), lastAt = 0;
function espn(path) {
  const run = async () => {
    const wait = lastAt + throttleMs() - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastAt = Date.now();
    const res = await fetch(BASE + path, { headers: { accept: 'application/json', 'user-agent': 'LosTankesBets/1.0 (private, low volume)' } });
    if (!res.ok) throw new Error(`ESPN ${res.status} ${path}`);
    return res.json();
  };
  const p = chain.then(run, run); chain = p.catch(() => {}); return p;
}
const _setThrottle = ms => { module.exports.THROTTLE_MS = ms; }; // tests
function throttleMs() { return module.exports.THROTTLE_MS ?? THROTTLE_MS; }

async function teams(league, { force = false } = {}) {
  if (!LEAGUES.some(([k]) => k === league)) { const e = new Error('Liga no válida'); e.user = true; throw e; }
  const rows = db.prepare('SELECT team_id id, name, fetched_at FROM lu_teams WHERE league=? ORDER BY name').all(league);
  if (!force && rows.length && rows[0].fetched_at > Date.now() - TEAM_LIST_TTL) return rows.map(({ id, name }) => ({ id, name }));
  const d = await espn(`/${league}/teams`);
  const list = (((d.sports || [])[0] || {}).leagues || [])[0];
  const ts = ((list && list.teams) || []).map(x => x.team).filter(Boolean);
  db.exec('BEGIN'); try { for (const t of ts) ins('lu_teams', { team_id: String(t.id), league, name: t.displayName, fetched_at: Date.now() }); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
  return ts.map(t => ({ id: String(t.id), name: t.displayName })).sort((a, b) => a.name.localeCompare(b.name));
}

// Backfill one team: schedule of every competition for each season, then each finished match not stored yet.
const jobs = new Map(); // teamId -> status
function importStatus(teamId) { return teamId ? jobs.get(String(teamId)) || null : [...jobs.values()]; }
async function importTeam(teamId, { seasons = SEASONS, includeFriendlies = false, onProgress } = {}) {
  teamId = String(teamId);
  const st = { teamId, teamName: null, seasons, running: true, found: 0, fetched: 0, skipped: 0, failed: 0, errors: [], started: Date.now(), finished: null };
  jobs.set(teamId, st);
  const logId = Number(db.prepare('INSERT INTO lu_imports(team_id, seasons, started) VALUES(?,?,?)').run(teamId, seasons.join(','), st.started).lastInsertRowid);
  try {
    const events = new Map();
    for (const y of seasons) {
      const d = await espn(`/all/teams/${encodeURIComponent(teamId)}/schedule?season=${Number(y)}`);
      if (d.team && d.team.displayName) st.teamName = d.team.displayName;
      for (const e of d.events || []) {
        const c = e.competitions && e.competitions[0];
        if (!c || !c.status || !c.status.type || !c.status.type.completed) continue;
        const slug = e.league && e.league.slug;
        if (!slug || (!includeFriendlies && /friendly/i.test(slug))) continue;
        events.set(String(e.id), slug);
      }
    }
    st.found = events.size;
    for (const [id, slug] of events) {
      if (haveFinished(id)) { st.skipped++; continue; }
      try { const s = await espn(`/${slug}/summary?event=${encodeURIComponent(id)}`); const p = parseSummary(s, slug); if (!p.teams.length) throw new Error('sin alineaciones'); storeParsed(p); st.fetched++; }
      catch (e) { st.failed++; if (st.errors.length < 10) st.errors.push(`${id}: ${e.message}`); }
      if (onProgress) onProgress(st);
    }
  } catch (e) { st.errors.push(e.message); }
  st.running = false; st.finished = Date.now();
  db.prepare('UPDATE lu_imports SET team_name=?, finished=?, found=?, fetched=?, skipped=?, failed=?, error=? WHERE id=?')
    .run(st.teamName, st.finished, st.found, st.fetched, st.skipped, st.failed, st.errors.join(' | ').slice(0, 1000) || null, logId);
  return st;
}
function startImport(teamId, opts) {
  const cur = jobs.get(String(teamId));
  if (cur && cur.running) return cur;
  importTeam(teamId, opts).catch(() => {});
  return jobs.get(String(teamId));
}

// ---------- query ----------
function storedTeams() {
  return db.prepare(`SELECT team_id id, MAX(team_name) name, COUNT(*) matches, MIN(m.date) first, MAX(m.date) last,
      EXISTS(SELECT 1 FROM lu_imports i WHERE i.team_id=t.team_id AND i.finished IS NOT NULL AND i.found>0) imported
    FROM lu_team_stats t JOIN lu_matches m USING(event_id) GROUP BY team_id ORDER BY imported DESC, name`).all().map(r => ({ ...r, imported: !!r.imported }));
}
function players(teamId) {
  return db.prepare(`SELECT athlete_id id, MAX(name) name, SUM(starter) starts, SUM(CASE WHEN minutes>0 OR starter=1 THEN 1 ELSE 0 END) apps,
      (SELECT position FROM lu_player_stats q WHERE q.team_id=p.team_id AND q.athlete_id=p.athlete_id AND q.starter=1 GROUP BY position ORDER BY COUNT(*) DESC LIMIT 1) position
    FROM lu_player_stats p WHERE team_id=? GROUP BY athlete_id HAVING apps>0 ORDER BY starts DESC, apps DESC, name`).all(String(teamId));
}
function filterOptions(teamId) {
  const q = sql => db.prepare(sql).all(String(teamId));
  return {
    competitions: q('SELECT DISTINCT m.competition v FROM lu_team_stats t JOIN lu_matches m USING(event_id) WHERE t.team_id=? AND m.competition IS NOT NULL ORDER BY v').map(r => r.v),
    opponents: q('SELECT opponent_id id, MAX(opponent_name) name FROM lu_team_stats WHERE team_id=? GROUP BY opponent_id ORDER BY name'),
    formations: q('SELECT formation v, COUNT(*) n FROM lu_team_stats WHERE team_id=? AND formation IS NOT NULL GROUP BY formation ORDER BY n DESC'),
    seasons: q('SELECT DISTINCT m.season v FROM lu_team_stats t JOIN lu_matches m USING(event_id) WHERE t.team_id=? AND m.season IS NOT NULL ORDER BY v DESC').map(r => ({ v: r.v, label: seasonLabel(r.v) })),
  };
}
const CONC_KEYS = ['corners_conceded', 'corners_total', 'shots_conceded', 'shots_total'];
const LINES = [8.5, 9.5, 10.5];
const pct = (a, b) => b ? Math.round(a / b * 1000) / 10 : null;
const TEAM_KEYS = ['corners', 'shots', 'shots_on_target', 'crosses', 'accurate_crosses', 'possession', 'goals_for', 'goals_against', 'long_balls', 'fouls', 'offsides'];
const PLAYER_KEYS = ['minutes', 'shots', 'shots_on_target', 'goals', 'assists', 'fouls_suffered'];
const avg = xs => { const v = xs.filter(x => x != null && Number.isFinite(Number(x))).map(Number); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 100) / 100 : null; };
const sum = xs => xs.filter(x => x != null).reduce((a, b) => a + Number(b), 0);

// f: { teamId, players: [athleteId], mode: 'started' | 'played', competition, opponentId, homeAway, formation, season, from, to }
function query(f = {}) {
  if (!f.teamId) { const e = new Error('Elige un equipo'); e.user = true; throw e; }
  const teamId = String(f.teamId), pids = [...new Set((f.players || []).map(String))].slice(0, 11);
  const mode = f.mode === 'played' ? 'played' : 'started';
  const where = ['t.team_id=?', 'm.completed=1'], args = [teamId];
  if (f.competition) { where.push('m.competition=?'); args.push(String(f.competition)); }
  if (f.opponentId) { where.push('t.opponent_id=?'); args.push(String(f.opponentId)); }
  if (f.homeAway === 'home' || f.homeAway === 'away') { where.push('t.home_away=?'); args.push(f.homeAway); }
  if (f.formation) { where.push('t.formation=?'); args.push(String(f.formation)); }
  if (f.season) { where.push('m.season=?'); args.push(Number(f.season)); }
  if (f.from) { where.push('m.date>=?'); args.push(String(f.from)); }
  if (f.to) { where.push('m.date<?'); args.push(new Date(Date.parse(String(f.to)) + 86400000).toISOString().slice(0, 10)); }
  for (const pid of pids) {
    where.push(`EXISTS(SELECT 1 FROM lu_player_stats x WHERE x.event_id=t.event_id AND x.team_id=t.team_id AND x.athlete_id=? AND ${mode === 'started' ? 'x.starter=1' : '(x.starter=1 OR x.minutes>0 OR x.subbed_in=1)'})`);
    args.push(pid);
  }
  const rows = db.prepare(`SELECT t.*, m.date, m.competition, m.league, m.season, m.end_minute, o.corners opp_corners, o.shots opp_shots, o.shots_on_target opp_sot, o.crosses opp_crosses
    FROM lu_team_stats t JOIN lu_matches m USING(event_id) LEFT JOIN lu_team_stats o ON o.event_id=t.event_id AND o.team_id=t.opponent_id
    WHERE ${where.join(' AND ')} ORDER BY m.date DESC`).all(...args);
  const add = (a, b) => a == null || b == null ? null : Number(a) + Number(b);
  const pq = db.prepare(`SELECT athlete_id, name, starter, position, minutes, min_in, min_out, shots, shots_on_target, goals, assists, fouls_suffered, yellow, red FROM lu_player_stats WHERE event_id=? AND team_id=? AND athlete_id=?`);
  const names = new Map(pids.map(id => [id, (db.prepare('SELECT name FROM lu_player_stats WHERE team_id=? AND athlete_id=? LIMIT 1').get(teamId, id) || {}).name || id]));
  const matches = rows.map(r => ({
    eventId: r.event_id, date: r.date, competition: r.competition, season: r.season, seasonLabel: r.season != null ? seasonLabel(r.season) : null,
    homeAway: r.home_away, opponentId: r.opponent_id, opponent: r.opponent_name, goalsFor: r.goals_for, goalsAgainst: r.goals_against,
    result: r.goals_for == null || r.goals_against == null ? null : r.goals_for > r.goals_against ? 'G' : r.goals_for < r.goals_against ? 'P' : 'E',
    formation: r.formation, endMinute: r.end_minute,
    team: { ...Object.fromEntries(TEAM_KEYS.map(k => [k, r[k]])), red_cards: (() => { try { return JSON.parse(r.stats_json || '{}').redCards ?? null; } catch { return null; } })(),
      corners_conceded: r.opp_corners ?? null, corners_total: add(r.corners, r.opp_corners), shots_conceded: r.opp_shots ?? null, shots_total: add(r.shots, r.opp_shots) },
    players: pids.map(id => { const p = pq.get(r.event_id, teamId, id); return p ? { id, ...p } : { id, name: names.get(id), absent: true }; }),
  }));
  const n = matches.length;
  const averages = { team: Object.fromEntries(TEAM_KEYS.concat(CONC_KEYS).map(k => [k, avg(matches.map(m => m.team[k]))])), players: pids.map(id => {
    const ps = matches.map(m => m.players.find(p => p.id === id)).filter(p => p && !p.absent);
    return { id, name: names.get(id), matches: ps.length, ...Object.fromEntries(PLAYER_KEYS.map(k => [k, avg(ps.map(p => p[k]))])),
      totals: Object.fromEntries(PLAYER_KEYS.map(k => [k, sum(ps.map(p => p[k]))])) };
  }) };
  const record = { G: matches.filter(m => m.result === 'G').length, E: matches.filter(m => m.result === 'E').length, P: matches.filter(m => m.result === 'P').length };
  const ctot = matches.map(m => m.team.corners_total);
  const overs = Object.fromEntries(LINES.map(l => { const v = ctot.filter(x => x != null); return [String(l), { n: v.length, over: v.filter(x => x > l).length, pct: pct(v.filter(x => x > l).length, v.length) }]; }));
  return { teamId, mode, n, record, matches, averages, cornersOver: overs, sampleNote: n < 5 ? 'Muestra pequeña: menos de 5 partidos, tómalo con cuidado.' : null };
}

// ---------- corners: team vs rival ----------
// All stored finished matches of a team with corners for (own row) and conceded (opponent row of the same match), newest first.
function teamCornerMatches(teamId, f = {}) {
  const where = ['t.team_id=?', 'm.completed=1'], args = [String(teamId)];
  if (f.season) { where.push('m.season=?'); args.push(Number(f.season)); }
  if (f.competition) { where.push('m.competition=?'); args.push(String(f.competition)); }
  const mode = f.mode === 'played' ? 'played' : 'started';
  for (const pid of [...new Set((f.players || []).map(String))].slice(0, 11)) {
    where.push(`EXISTS(SELECT 1 FROM lu_player_stats x WHERE x.event_id=t.event_id AND x.team_id=t.team_id AND x.athlete_id=? AND ${mode === 'started' ? 'x.starter=1' : '(x.starter=1 OR x.minutes>0 OR x.subbed_in=1)'})`);
    args.push(pid);
  }
  return db.prepare(`SELECT m.event_id, m.date, m.competition, m.season, t.home_away, t.opponent_id, t.opponent_name, t.goals_for, t.goals_against,
      t.corners cf, o.corners ca, t.shots sf, o.shots sa, t.shots_on_target tf, o.shots_on_target ta
    FROM lu_team_stats t JOIN lu_matches m USING(event_id) LEFT JOIN lu_team_stats o ON o.event_id=t.event_id AND o.team_id=t.opponent_id
    WHERE ${where.join(' AND ')} ORDER BY m.date DESC`).all(...args).map(r => ({ ...r, ct: add2(r.cf, r.ca), st: add2(r.sf, r.sa), tt: add2(r.tf, r.ta) }));
}
const add2 = (a, b) => a == null || b == null ? null : Number(a) + Number(b);
function cornerSummary(ms) {
  const v = ms.filter(m => m.ct != null);
  return { n: ms.length, cornersFor: avg(ms.map(m => m.cf)), cornersAgainst: avg(ms.map(m => m.ca)), total: avg(ms.map(m => m.ct)),
    over: Object.fromEntries(LINES.map(l => [String(l), pct(v.filter(m => m.ct > l).length, v.length)])) };
}
function teamImported(teamId) {
  // "Imported" = an admin import of this team finished and found matches (lu_imports). Rivals saved only as opponents are not imported.
  return !!db.prepare('SELECT 1 FROM lu_imports WHERE team_id=? AND finished IS NOT NULL AND found>0 LIMIT 1').get(String(teamId));
}
// f: { a, b, venueA: 'home'|'away', season, competition, useLineup, players, mode }
function cornersMatchup(f = {}) {
  if (!f.a || !f.b) { const e = new Error('Elige los dos equipos'); e.user = true; throw e; }
  const a = String(f.a), b = String(f.b), venueA = f.venueA === 'away' ? 'away' : 'home', venueB = venueA === 'home' ? 'away' : 'home';
  const base = { season: f.season, competition: f.competition };
  const cur = Math.max(0, ...SEASONS);
  const lineupOn = !!f.useLineup && Array.isArray(f.players) && f.players.length > 0;
  const teamBlock = (id, lineup) => {
    const all = teamCornerMatches(id, { ...base, ...(lineup ? { players: f.players, mode: f.mode } : {}) });
    const noSeason = f.season ? all : teamCornerMatches(id, { competition: f.competition, ...(lineup ? { players: f.players, mode: f.mode } : {}) });
    const r = db.prepare('SELECT MAX(team_name) n FROM lu_team_stats WHERE team_id=?').get(id) || {};
    if (!r.n) r.n = (db.prepare('SELECT MAX(name) n FROM lu_teams WHERE team_id=?').get(id) || {}).n;
    return { id, name: (r && r.n) || id, imported: teamImported(id), stored: noSeason.length, lineup: !!lineup,
      all: cornerSummary(all), home: cornerSummary(all.filter(m => m.home_away === 'home')), away: cornerSummary(all.filter(m => m.home_away === 'away')),
      last5: cornerSummary(all.slice(0, 5)), last10: cornerSummary(all.slice(0, 10)), season: f.season ? null : cornerSummary(all.filter(m => m.season === cur)),
      matches: all.slice(0, 10).map(m => ({ date: m.date, competition: m.competition, homeAway: m.home_away, opponent: m.opponent_name, goalsFor: m.goals_for, goalsAgainst: m.goals_against, cornersFor: m.cf, cornersAgainst: m.ca, total: m.ct })) };
  };
  const A = teamBlock(a, lineupOn), B = teamBlock(b, false);
  const aV = A[venueA], bV = B[venueB];
  const mean = (x, y) => x == null || y == null ? null : Math.round((x + y) / 2 * 100) / 100;
  const expA = mean(aV.cornersFor, bV.cornersAgainst), expB = mean(bV.cornersFor, aV.cornersAgainst);
  const estimate = { expectedA: expA, expectedB: expB, total: expA == null || expB == null ? null : Math.round((expA + expB) * 100) / 100,
    venueA, parts: { aFor: aV.cornersFor, aForN: aV.n, bConceded: bV.cornersAgainst, bFor: bV.cornersFor, bForN: bV.n, aConceded: aV.cornersAgainst } };
  const h2h = teamCornerMatches(a, base).filter(m => String(m.opponent_id) === b);
  const missing = [A, B].filter(t => !t.imported).map(t => ({ id: t.id, name: t.name, stored: t.stored }));
  const lineupNames = lineupOn ? [...new Set(f.players.map(String))].slice(0, 11).map(pid => ({ id: pid, name: (db.prepare('SELECT name FROM lu_player_stats WHERE team_id=? AND athlete_id=? LIMIT 1').get(a, pid) || {}).name || pid })) : [];
  return { A, B, venueA, estimate, lineupNames, h2h: cornerSummary(h2h), h2hMatches: h2h.map(m => ({ date: m.date, homeAway: m.home_away, cornersFor: m.cf, cornersAgainst: m.ca, total: m.ct, competition: m.competition })),
    missing, seasonCurrent: { v: cur, label: seasonLabel(cur) },
    formula: `Córners esperados de ${A.name} = promedio(${A.name} córners a favor de ${venueA === 'home' ? 'local' : 'visitante'}; ${B.name} córners que concede de ${venueB === 'home' ? 'local' : 'visitante'}). Igual para ${B.name}. Total esperado = suma.` };
}

// ---------- shots: team vs rival (same structure as corners) ----------
const SHOT_LINES = {
  total: [20.5, 22.5, 24.5, 26.5, 28.5, 30.5],  // match total shots
  team: [10.5, 12.5, 14.5, 16.5, 18.5],         // one team's shots (for or conceded)
};
const SOT_LINES = {
  total: [6.5, 7.5, 8.5, 9.5, 10.5, 11.5],      // match total shots on target
  team: [3.5, 4.5, 5.5, 6.5, 7.5],              // one team's shots on target
};
const overPct = (xs, lines) => { const v = xs.filter(x => x != null); return Object.fromEntries(lines.map(l => [String(l), pct(v.filter(x => x > l).length, v.length)])); };
// Generic summary for a stat: f = team's own, a = opponent's (conceded), t = match total.
function statSummary(ms, fk, ak, tk, lines) {
  return { n: ms.length, for: avg(ms.map(m => m[fk])), against: avg(ms.map(m => m[ak])), total: avg(ms.map(m => m[tk])),
    overTotal: overPct(ms.map(m => m[tk]), lines.total), overFor: overPct(ms.map(m => m[fk]), lines.team), overAgainst: overPct(ms.map(m => m[ak]), lines.team) };
}
function teamNameOf(id) {
  const r = db.prepare('SELECT MAX(team_name) n FROM lu_team_stats WHERE team_id=?').get(id) || {};
  return r.n || (db.prepare('SELECT MAX(name) n FROM lu_teams WHERE team_id=?').get(id) || {}).n || id;
}
const mean2 = (x, y) => x == null || y == null ? null : Math.round((x + y) / 2 * 100) / 100;
// f: { a, b, venueA: 'home'|'away', season, competition, useLineup, players, mode }
function shotsMatchup(f = {}) {
  if (!f.a || !f.b) { const e = new Error('Elige los dos equipos'); e.user = true; throw e; }
  const a = String(f.a), b = String(f.b), venueA = f.venueA === 'away' ? 'away' : 'home', venueB = venueA === 'home' ? 'away' : 'home';
  const base = { season: f.season, competition: f.competition };
  const cur = Math.max(0, ...SEASONS);
  const lineupOn = !!f.useLineup && Array.isArray(f.players) && f.players.length > 0;
  const split = (all, sum) => ({ all: sum(all), home: sum(all.filter(m => m.home_away === 'home')), away: sum(all.filter(m => m.home_away === 'away')),
    last5: sum(all.slice(0, 5)), last10: sum(all.slice(0, 10)), season: f.season ? null : sum(all.filter(m => m.season === cur)) });
  const teamBlock = (id, lineup) => {
    const lf = lineup ? { players: f.players, mode: f.mode } : {};
    const all = teamCornerMatches(id, { ...base, ...lf });
    const noSeason = f.season ? all : teamCornerMatches(id, { competition: f.competition, ...lf });
    return { id, name: teamNameOf(id), imported: teamImported(id), stored: noSeason.length, lineup: !!lineup,
      shots: split(all, ms => statSummary(ms, 'sf', 'sa', 'st', SHOT_LINES)),
      sot: split(all, ms => statSummary(ms, 'tf', 'ta', 'tt', SOT_LINES)),
      matches: all.slice(0, 10).map(m => ({ date: m.date, competition: m.competition, homeAway: m.home_away, opponent: m.opponent_name, goalsFor: m.goals_for, goalsAgainst: m.goals_against,
        shotsFor: m.sf, shotsAgainst: m.sa, shotsTotal: m.st, sotFor: m.tf, sotAgainst: m.ta, sotTotal: m.tt })) };
  };
  const A = teamBlock(a, lineupOn), B = teamBlock(b, false);
  const est = (k, lines) => {
    const aV = A[k][venueA], bV = B[k][venueB];
    const expectedA = mean2(aV.for, bV.against), expectedB = mean2(bV.for, aV.against);
    return { expectedA, expectedB, total: expectedA == null || expectedB == null ? null : Math.round((expectedA + expectedB) * 100) / 100,
      parts: { aFor: aV.for, aForN: aV.n, bConceded: bV.against, bFor: bV.for, bForN: bV.n, aConceded: aV.against },
      // historical over % around the estimate: A's split, B's split and the head-to-head
      context: { a: { overFor: aV.overFor, overTotal: aV.overTotal, n: aV.n }, b: { overFor: bV.overFor, overTotal: bV.overTotal, n: bV.n } }, lines };
  };
  const h2h = teamCornerMatches(a, base).filter(m => String(m.opponent_id) === b);
  const missing = [A, B].filter(t => !t.imported).map(t => ({ id: t.id, name: t.name, stored: t.stored }));
  const lineupNames = lineupOn ? [...new Set(f.players.map(String))].slice(0, 11).map(pid => ({ id: pid, name: (db.prepare('SELECT name FROM lu_player_stats WHERE team_id=? AND athlete_id=? LIMIT 1').get(a, pid) || {}).name || pid })) : [];
  const vl = v => v === 'home' ? 'local' : 'visitante';
  return { A, B, venueA, lineupNames, missing, seasonCurrent: { v: cur, label: seasonLabel(cur) },
    estimate: { shots: est('shots', SHOT_LINES), sot: est('sot', SOT_LINES) },
    h2h: { n: h2h.length, shots: statSummary(h2h, 'sf', 'sa', 'st', SHOT_LINES), sot: statSummary(h2h, 'tf', 'ta', 'tt', SOT_LINES) },
    h2hMatches: h2h.map(m => ({ date: m.date, competition: m.competition, homeAway: m.home_away, shotsFor: m.sf, shotsAgainst: m.sa, shotsTotal: m.st, sotFor: m.tf, sotAgainst: m.ta, sotTotal: m.tt })),
    formula: `Tiros esperados de ${A.name} = promedio(${A.name} tiros a favor de ${vl(venueA)}; ${B.name} tiros que concede de ${vl(venueB)}). Igual para ${B.name}. Total esperado = suma. Igual para tiros a puerta.` };
}

module.exports = { attach, LEAGUES, SEASONS, seasonLabel, parseMinute, matchEndMinute, playerMinutes, parseSummary, storeParsed, teams, importTeam, startImport, importStatus, storedTeams, players, filterOptions, query, cornersMatchup, shotsMatchup, SHOT_LINES, SOT_LINES, teamCornerMatches, teamImported, espn, THROTTLE_MS, _setThrottle };
