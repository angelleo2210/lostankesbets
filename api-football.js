// API-Football (api-sports.io) v3 data layer for the "Análisis" panel. Read-only, purely additive:
// it never touches bets, balances, settlement or users.
//
// Docs (v3): base https://v3.football.api-sports.io, auth header `x-apisports-key`.
//   GET /fixtures?date=YYYY-MM-DD            fixtures of one day (all leagues)  -> map the Odds API event
//   GET /fixtures?team=ID&last=N            last N fixtures of a team (all competitions)
//   GET /injuries?fixture=ID                injured/suspended players for that fixture (both teams)
//   GET /fixtures/players?fixture=ID        per-player stats of a finished fixture (statistics[].games.minutes)
// Every response carries `errors` (array or object; HTTP 200 even on plan errors) and rate-limit headers
//   x-ratelimit-requests-remaining (daily) / X-RateLimit-Remaining (per minute).
//
// Fatigue index (0-100) per team, computed only from finished matches BEFORE this match's kickoff:
//   M7   starter load, last 7 days  = avg minutes of the team's regular starters in (T-7d, T)   / 180 * 100
//   M14  starter load, last 14 days = avg minutes of the team's regular starters in (T-14d, T)  / 360 * 100
//   N14  matches in last 14 days    = 0 -> 0, 1 -> 25, 2 -> 50, 3 -> 75, 4+ -> 100
//   R    rest before this match     = days since last match: <=1 -> 100, 2 -> 75, 3 -> 50, 4 -> 30, 5 -> 15, 6+ -> 0
//   ET   extra time in last match   = last match finished AET/PEN -> 100, else 0
//   index = 0.30*M7 + 0.20*M14 + 0.20*N14 + 0.20*R + 0.10*ET        (each component capped at 100)
//   If player minutes are unavailable (coverage/plan), the minute weights are dropped and the rest is rescaled:
//   index = (0.20*N14 + 0.20*R + 0.10*ET) / 0.50
//   Regular starters = the 11 outfield/GK players of the team with most minutes in the last 14 days.
//   Injured/suspended players are NOT part of the index; they are shown separately (count + "key" = regular starter).
const DAY = 86400000;
const BASE = 'https://v3.football.api-sports.io';
const NO_KEY = 'Análisis: falta configurar la clave de API-Football';
const HOUR = 3600000;
const TTL = {
  date: 6 * HOUR,          // fixtures of a day (upcoming fixture ids do not change)
  teamLast: 12 * HOUR,     // team last fixtures
  injuries: 6 * HOUR,      // injuries/suspensions
  players: null,           // finished fixture player stats: permanent
  negative: 6 * HOUR,      // "no fixture found" mapping result
  planBlock: 6 * HOUR,     // remembered plan restriction (avoid burning quota on the same blocked query)
};
const QUOTA_FLOOR = 10;    // stop calling the API when <= 10 daily requests remain
const LAST_N = 12;         // fixtures per team for the schedule (covers 14 days in all competitions)
const MAX_PLAYER_FIXTURES_PER_TEAM = 4;
const FINISHED = new Set(['FT', 'AET', 'PEN']);
const EXTRA_TIME = new Set(['AET', 'PEN']);

let db = null;
const inflight = new Map();
let chain = Promise.resolve(); // serialize outbound calls (free plan: ~10 requests/minute)

function attach(database) {
  db = database;
  // Additive, idempotent migration: new tables only.
  db.exec(`CREATE TABLE IF NOT EXISTS af_cache(cache_key TEXT PRIMARY KEY, kind TEXT, body TEXT NOT NULL, fetched_at INTEGER NOT NULL, expires_at INTEGER);
    CREATE TABLE IF NOT EXISTS af_meta(key TEXT PRIMARY KEY, value TEXT, ts INTEGER);`);
}
function getKey() { return String(process.env.API_FOOTBALL_KEY || '').trim(); }

// ---------- cache ----------
function cacheGet(key, { allowStale = false } = {}) {
  if (!db) return null;
  const row = db.prepare('SELECT body, fetched_at, expires_at FROM af_cache WHERE cache_key=?').get(key);
  if (!row) return null;
  const stale = row.expires_at != null && row.expires_at <= Date.now();
  if (stale && !allowStale) return null;
  try { return { data: JSON.parse(row.body), fetchedAt: row.fetched_at, stale }; } catch { return null; }
}
function cachePut(key, kind, data, ttl) {
  if (!db) return;
  const now = Date.now();
  db.prepare('INSERT INTO af_cache(cache_key,kind,body,fetched_at,expires_at) VALUES(?,?,?,?,?) ON CONFLICT(cache_key) DO UPDATE SET kind=excluded.kind, body=excluded.body, fetched_at=excluded.fetched_at, expires_at=excluded.expires_at')
    .run(key, kind, JSON.stringify(data), now, ttl == null ? null : now + ttl);
}
function metaGet(key) { const r = db && db.prepare('SELECT value, ts FROM af_meta WHERE key=?').get(key); return r ? { value: r.value, ts: r.ts } : null; }
function metaPut(key, value) { if (db) db.prepare('INSERT INTO af_meta(key,value,ts) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, ts=excluded.ts').run(key, value == null ? null : String(value), Date.now()); }

// ---------- quota ----------
function quota() {
  const rem = metaGet('quota_remaining'), lim = metaGet('quota_limit');
  const fresh = rem && Date.now() - rem.ts < DAY; // the daily counter resets every 24h
  return { remaining: fresh && rem.value != null ? Number(rem.value) : null, limit: lim && lim.value != null ? Number(lim.value) : null, updated: rem ? rem.ts : null, floor: QUOTA_FLOOR };
}
function noteQuota(headers) {
  if (!headers || typeof headers.get !== 'function') return;
  const rem = headers.get('x-ratelimit-requests-remaining');
  const lim = headers.get('x-ratelimit-requests-limit');
  if (rem != null && rem !== '' && Number.isFinite(Number(rem))) metaPut('quota_remaining', Number(rem));
  if (lim != null && lim !== '' && Number.isFinite(Number(lim))) metaPut('quota_limit', Number(lim));
}
function quotaBlocked() { const q = quota(); return q.remaining != null && q.remaining <= QUOTA_FLOOR; }

function apiErrors(body) {
  const e = body && body.errors;
  if (!e) return [];
  if (Array.isArray(e)) return e.map(x => typeof x === 'string' ? x : JSON.stringify(x));
  if (typeof e === 'object') return Object.entries(e).map(([k, v]) => `${k}: ${v}`);
  return [String(e)];
}
function planMessage(errors) {
  const hit = errors.find(e => /free plans? do(es)? not have access|plan/i.test(e));
  if (!hit) return null;
  const m = hit.match(/try from (\S+) to (\S+?)\.?$/i);
  return `El plan gratis de API-Football no da acceso a estos datos${m ? ` (solo permite del ${m[1]} al ${m[2]})` : ''}.`;
}

// One API-Football GET with SQLite cache. Returns { data, cached, stale?, error?, plan?, skipped? , network }
async function afGet(path, params, { kind, ttl, ctx }) {
  const qs = Object.keys(params).sort().map(k => `${k}=${params[k]}`).join('&');
  const key = `${path}?${qs}`;
  const hit = cacheGet(key);
  if (hit) return { data: hit.data, cached: true };
  const keyStr = getKey();
  if (!keyStr) return { error: NO_KEY, noKey: true };
  if (quotaBlocked()) {
    const stale = cacheGet(key, { allowStale: true });
    return { error: `Cuota diaria de API-Football casi agotada (quedan ${quota().remaining}); se muestran datos guardados.`, quotaFloor: true, ...(stale ? { data: stale.data, cached: true, stale: true } : {}) };
  }
  const blocked = cacheGet('planblock:' + key);
  if (blocked) return { error: blocked.data.error, plan: true, remembered: true };
  if (inflight.has(key)) return inflight.get(key);
  const run = (async () => {
    // Serialize: wait for previous outbound call.
    const prev = chain; let release; chain = new Promise(r => { release = r; }); await prev;
    try {
      const again = cacheGet(key); // a queued identical request may have filled the cache meanwhile
      if (again) return { data: again.data, cached: true };
      if (quotaBlocked()) {
        const stale = cacheGet(key, { allowStale: true });
        return { error: `Cuota diaria de API-Football casi agotada (quedan ${quota().remaining}); se muestran datos guardados.`, quotaFloor: true, ...(stale ? { data: stale.data, cached: true, stale: true } : {}) };
      }
      const u = new URL(BASE + path);
      for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, String(v));
      let r, body = null;
      try {
        r = await fetch(u, { headers: { 'x-apisports-key': keyStr }, signal: AbortSignal.timeout(15000) });
        noteQuota(r.headers);
        try { body = await r.json(); } catch { body = null; }
      } catch { return { error: 'API-Football no está disponible en este momento.' }; }
      if (ctx) ctx.requests++;
      if (r.status === 429) return { error: 'Demasiadas consultas a API-Football por minuto. Inténtalo en un momento.' };
      if (r.status === 401 || r.status === 403) return { error: 'Clave de API-Football inválida o no autorizada.' };
      if (!r.ok) return { error: `API-Football respondió con error (${r.status}).` };
      const errs = apiErrors(body);
      if (errs.length) {
        const plan = planMessage(errs);
        if (plan) cachePut('planblock:' + key, 'planBlock', { error: plan }, TTL.planBlock);
        return { error: plan || 'API-Football devolvió un error: ' + errs.join(' | ').slice(0, 200), plan: !!plan };
      }
      const data = Array.isArray(body && body.response) ? body.response : [];
      // Player stats of a finished fixture are permanent, but never freeze an empty answer (data may arrive later).
      if (!(kind === 'players' && !data.length)) cachePut(key, kind, data, ttl);
      return { data, cached: false, network: true };
    } finally { release(); inflight.delete(key); }
  })();
  inflight.set(key, run);
  return run;
}

// ---------- names ----------
const ALIASES = {
  'man united': 'manchester united', 'man utd': 'manchester united', 'manchester utd': 'manchester united',
  'man city': 'manchester city', 'spurs': 'tottenham', 'tottenham hotspur': 'tottenham',
  'wolves': 'wolverhampton', 'wolverhampton wanderers': 'wolverhampton',
  'psg': 'paris saint germain', 'paris sg': 'paris saint germain', 'paris saint-germain': 'paris saint germain',
  'inter': 'inter milan', 'internazionale': 'inter milan', 'fc internazionale milano': 'inter milan',
  'bayern': 'bayern munich', 'bayern munchen': 'bayern munich', 'fc bayern munchen': 'bayern munich',
  'atletico de madrid': 'atletico madrid', 'club atletico de madrid': 'atletico madrid',
  'athletic bilbao': 'athletic club', 'athletic club bilbao': 'athletic club',
  'sporting lisbon': 'sporting cp', 'sporting clube de portugal': 'sporting cp', 'sporting': 'sporting cp',
  'borussia monchengladbach': 'borussia m gladbach', 'gladbach': 'borussia m gladbach',
  'brighton and hove albion': 'brighton', 'brighton hove albion': 'brighton',
  'west ham united': 'west ham', 'newcastle united': 'newcastle', 'leeds united': 'leeds',
  'real betis balompie': 'real betis', 'betis': 'real betis',
  'olympique marseille': 'marseille', 'olympique lyonnais': 'lyon', 'olympique lyon': 'lyon',
  'deportivo alaves': 'alaves', 'rayo vallecano': 'rayo vallecano',
  'usa': 'usa', 'united states': 'usa', 'korea republic': 'south korea', 'czechia': 'czech republic',
  'turkiye': 'turkey', 'bosnia and herzegovina': 'bosnia', 'ireland': 'republic of ireland',
};
const GENERIC = new Set(['fc', 'cf', 'afc', 'sc', 'ac', 'ssc', 'ss', 'as', 'us', 'ud', 'cd', 'sd', 'rcd', 'rc', 'club', 'calcio', 'the', 'de', 'sv', 'vfb', 'vfl', 'tsg', 'bsc', 'fk', 'sk']);
function normName(s) {
  let t = String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ');
  t = t.replace(/[^a-z0-9]+/g, ' ').trim();
  if (ALIASES[t]) return ALIASES[t];
  const toks = t.split(' ').filter(w => w && !GENERIC.has(w) && !/^\d{2,4}$/.test(w));
  t = toks.join(' ');
  return ALIASES[t] || t;
}
function nameScore(a, b) {
  const x = normName(a), y = normName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const tx = new Set(x.split(' ')), ty = new Set(y.split(' '));
  const inter = [...tx].filter(w => ty.has(w)).length;
  if (!inter) return 0;
  const small = tx.size <= ty.size ? tx : ty, big = small === tx ? ty : tx;
  if ([...small].every(w => big.has(w)) && [...small].some(w => w.length >= 4)) return 0.85;
  return inter / new Set([...tx, ...ty]).size * 0.8;
}

// ---------- fixtures helpers ----------
const fxTime = f => f && f.fixture ? (Number(f.fixture.timestamp) * 1000 || Date.parse(f.fixture.date)) : NaN;
const fxStatus = f => String(f && f.fixture && f.fixture.status && f.fixture.status.short || '');
const isFinished = f => FINISHED.has(fxStatus(f));
const hadExtraTime = f => EXTRA_TIME.has(fxStatus(f)) || !!(f && f.score && f.score.extratime && (f.score.extratime.home != null || f.score.extratime.away != null) && isFinished(f));
const utcDate = ms => new Date(ms).toISOString().slice(0, 10);

function matchFixture(fixtures, home, away, startsMs) {
  let best = null;
  for (const f of fixtures || []) {
    const t = fxTime(f); if (!Number.isFinite(t)) continue;
    const dt = Math.abs(t - startsMs); if (dt > 36 * HOUR) continue;
    const fh = f.teams && f.teams.home && f.teams.home.name, fa = f.teams && f.teams.away && f.teams.away.name;
    const straight = Math.min(nameScore(home, fh), nameScore(away, fa));
    const swapped = Math.min(nameScore(home, fa), nameScore(away, fh));
    const s = Math.max(straight, swapped);
    if (s < 0.6) continue;
    const cand = { f, score: s, dt, swapped: swapped > straight };
    if (!best || cand.score > best.score || (cand.score === best.score && cand.dt < best.dt)) best = cand;
  }
  return best;
}

// ---------- fatigue ----------
const cap100 = x => Math.max(0, Math.min(100, x));
function n14Score(n) { return [0, 25, 50, 75][n] ?? 100; }
function restScore(days) {
  if (days == null) return null;
  if (days <= 1) return 100;
  if (days < 2) return 90;
  if (days < 3) return 75;
  if (days < 4) return 50;
  if (days < 5) return 30;
  if (days < 6) return 15;
  return 0;
}
function level(i) { return i == null ? null : i < 34 ? 'bajo' : i < 67 ? 'medio' : 'alto'; }

// recent: finished fixtures of the team before kickoff (any order). playerStats: Map fixtureId -> /fixtures/players response
function teamSchedule(teamId, recent, kickoff) {
  const list = (recent || []).filter(f => isFinished(f) && fxTime(f) < kickoff && f.teams && (f.teams.home.id === teamId || f.teams.away.id === teamId))
    .sort((a, b) => fxTime(b) - fxTime(a));
  const in7 = list.filter(f => fxTime(f) >= kickoff - 7 * DAY);
  const in14 = list.filter(f => fxTime(f) >= kickoff - 14 * DAY);
  const last = list[0] || null;
  const restDays = last ? (kickoff - fxTime(last)) / DAY : null;
  // "partidos seguidos": streak back from the last match while consecutive matches are <= 4 days apart
  let streak = last ? 1 : 0;
  for (let i = 1; i < list.length; i++) { if (fxTime(list[i - 1]) - fxTime(list[i]) <= 4 * DAY) streak++; else break; }
  return { list, in7, in14, last, restDays, streak };
}
function playerMinutes(teamId, fixtures, playerStats, kickoff) {
  const players = new Map();
  let covered = 0;
  for (const f of fixtures) {
    const rows = playerStats.get(f.fixture.id);
    if (!rows) continue;
    const side = rows.find(r => r && r.team && r.team.id === teamId);
    if (!side || !Array.isArray(side.players) || !side.players.length) continue;
    covered++;
    const age = kickoff - fxTime(f);
    for (const p of side.players) {
      const id = p.player && p.player.id; if (id == null) continue;
      const st = (p.statistics && p.statistics[0]) || {};
      const mins = Number(st.games && st.games.minutes) || 0;
      const sub = !!(st.games && st.games.substitute);
      const rec = players.get(id) || { id, name: p.player.name, minutes7: 0, minutes14: 0, starts: 0, apps: 0 };
      if (mins > 0) rec.apps++;
      if (mins > 0 && !sub) rec.starts++;
      if (age <= 14 * DAY) rec.minutes14 += mins;
      if (age <= 7 * DAY) rec.minutes7 += mins;
      players.set(id, rec);
    }
  }
  return { players: [...players.values()], covered };
}
function computeFatigue({ teamId, recent, playerStats, kickoff, injuries }) {
  const sch = teamSchedule(teamId, recent, kickoff);
  const window = sch.in14.slice(0, MAX_PLAYER_FIXTURES_PER_TEAM);
  const pm = playerMinutes(teamId, window, playerStats || new Map(), kickoff);
  const minutesAvailable = window.length > 0 && pm.covered === window.length;
  const starters = pm.players.filter(p => p.minutes14 > 0).sort((a, b) => (b.minutes14 - a.minutes14) || (b.starts - a.starts)).slice(0, 11);
  const avg = k => starters.length ? starters.reduce((s, p) => s + p[k], 0) / starters.length : 0;
  const avg7 = avg('minutes7'), avg14 = avg('minutes14');
  const comp = {
    minutes7: { value: Math.round(avg7), score: minutesAvailable ? Math.round(cap100(avg7 / 180 * 100)) : null, weight: 0.30 },
    minutes14: { value: Math.round(avg14), score: minutesAvailable ? Math.round(cap100(avg14 / 360 * 100)) : null, weight: 0.20 },
    matches14: { value: sch.in14.length, score: n14Score(sch.in14.length), weight: 0.20 },
    rest: { value: sch.restDays == null ? null : Math.round(sch.restDays * 10) / 10, score: sch.restDays == null ? 0 : Math.round(restScore(sch.restDays)), weight: 0.20 },
    extraTime: { value: !!(sch.last && hadExtraTime(sch.last)), score: sch.last && hadExtraTime(sch.last) ? 100 : 0, weight: 0.10 },
  };
  let index = null;
  if (!sch.list.length) index = null; // no previous finished match known: do not invent a low-fatigue score
  else if (minutesAvailable) index = Math.round(cap100(comp.minutes7.score * 0.30 + comp.minutes14.score * 0.20 + comp.matches14.score * 0.20 + comp.rest.score * 0.20 + comp.extraTime.score * 0.10));
  else index = Math.round(cap100((comp.matches14.score * 0.20 + comp.rest.score * 0.20 + comp.extraTime.score * 0.10) / 0.50));
  const starterIds = new Set(starters.map(p => p.id));
  const inj = (injuries || []).map(i => {
    const reason = String(i.player && i.player.reason || ''), type = String(i.player && i.player.type || '');
    return { id: i.player && i.player.id, name: i.player && i.player.name, type, reason, suspended: /suspend|red card|yellow cards/i.test(reason + ' ' + type), doubtful: /questionable/i.test(type), key: starterIds.has(i.player && i.player.id) };
  });
  return {
    index, level: level(index), minutesAvailable,
    components: comp,
    matches7: sch.in7.length, matches14: sch.in14.length, consecutive: sch.streak,
    restDays: comp.rest.value,
    lastMatch: sch.last ? fixtureBrief(sch.last, teamId) : null,
    recent: sch.list.filter(f => fxTime(f) >= kickoff - 21 * DAY).slice(0, 6).map(f => fixtureBrief(f, teamId)),
    starters: starters.map(p => ({ id: p.id, name: p.name, minutes7: p.minutes7, minutes14: p.minutes14, starts: p.starts })),
    injuries: inj,
    injuryCount: inj.filter(i => !i.doubtful).length,
    doubtfulCount: inj.filter(i => i.doubtful).length,
    keyOutCount: inj.filter(i => i.key && !i.doubtful).length,
    playerFixturesCovered: pm.covered, playerFixturesNeeded: window.length,
  };
}
function fixtureBrief(f, teamId) {
  const home = f.teams.home, away = f.teams.away, isHome = home.id === teamId;
  const opp = isHome ? away : home;
  const g = f.goals || {};
  return { fixtureId: f.fixture.id, date: f.fixture.date, opponent: opp.name, venue: isHome ? 'local' : 'visitante', status: fxStatus(f), extraTime: hadExtraTime(f),
    goalsFor: isHome ? g.home : g.away, goalsAgainst: isHome ? g.away : g.home, competition: f.league && f.league.name };
}

// ---------- analysis ----------
// Legacy imported lines may lack sport/sport_key; fall back to the "League: A vs B" title prefix.
const AutoSettle = require('./auto-settle');
function isRealSoccer(line) {
  if (!line || line.kind !== 'real') return false;
  if (line.sport === 'soccer' || /^soccer_/.test(String(line.sport_key || ''))) return true;
  if (line.sport || line.sport_key) return false;
  return /^soccer_/.test(String(AutoSettle.titleSportKey(line.title) || ''));
}

async function analyzeLine(line) {
  const base = { home: line.home, away: line.away, starts: line.starts, title: line.title };
  if (!isRealSoccer(line)) return { available: false, message: 'El análisis solo está disponible para partidos reales de fútbol.', match: base };
  if (!line.home || !line.away) return { available: false, message: 'Este partido no tiene los equipos guardados; no se puede analizar.', match: base };
  const kickoff = Date.parse(line.starts || '');
  if (!Number.isFinite(kickoff)) return { available: false, message: 'Este partido no tiene hora de inicio guardada; no se puede analizar.', match: base };
  if (!getKey()) return { available: false, configured: false, message: NO_KEY, match: base, quota: quota() };

  const ctx = { requests: 0 };
  const notices = [];
  const mapKey = `map:${normName(line.home)}|${normName(line.away)}|${new Date(kickoff).toISOString()}`;
  let mapping = cacheGet(mapKey);
  let fixture = mapping && mapping.data.fixture || null;
  let mapError = null;
  const negHit = !fixture && cacheGet(mapKey + ':none');
  if (!fixture && !negHit) {
    // Day of kickoff (UTC) plus the neighbour day when kickoff is within 3h of UTC midnight.
    const dayStart = Date.parse(utcDate(kickoff) + 'T00:00:00Z');
    const dates = [utcDate(kickoff)];
    if (kickoff - dayStart < 3 * HOUR) dates.push(utcDate(dayStart - DAY));
    if (dayStart + DAY - kickoff <= 3 * HOUR) dates.push(utcDate(dayStart + DAY));
    let best = null;
    for (const d of dates) {
      const r = await afGet('/fixtures', { date: d, timezone: 'UTC' }, { kind: 'date', ttl: TTL.date, ctx });
      if (r.error && !r.data) { mapError = r.error; if (r.plan || r.quotaFloor) break; continue; }
      const m = matchFixture(r.data, line.home, line.away, kickoff);
      if (m && (!best || m.score > best.score)) best = m;
      if (best && best.score === 1) break;
    }
    if (best) { fixture = best.f; cachePut(mapKey, 'map', { fixture }, null); }
  }
  if (!fixture) {
    const neg = cacheGet(mapKey + ':none');
    if (!mapError && !neg) cachePut(mapKey + ':none', 'mapNone', { none: true }, TTL.negative);
    notices.push(mapError ? mapError : 'No se encontró este partido en API-Football (nombres de equipos o fecha distintos).');
    return { available: false, configured: true, message: notices[0], match: base, quota: quota(), requestsUsed: ctx.requests, notices };
  }
  // Orient API-Football home/away to our home/away.
  const fh = fixture.teams.home, fa = fixture.teams.away;
  const swapped = nameScore(line.home, fa.name) + nameScore(line.away, fh.name) > nameScore(line.home, fh.name) + nameScore(line.away, fa.name);
  const homeTeam = swapped ? fa : fh, awayTeam = swapped ? fh : fa;

  // Injuries for this fixture (both teams in one call).
  const injR = await afGet('/injuries', { fixture: fixture.fixture.id }, { kind: 'injuries', ttl: TTL.injuries, ctx });
  const injRows = injR.data || [];
  if (injR.error && !injR.data) notices.push('Lesiones: ' + injR.error);
  else if (!injRows.length) notices.push('API-Football no reporta lesionados ni suspendidos para este partido (puede ser falta de cobertura).');

  const teams = {};
  for (const [side, team] of [['home', homeTeam], ['away', awayTeam]]) {
    const lastR = await afGet('/fixtures', { team: team.id, last: LAST_N }, { kind: 'teamLast', ttl: TTL.teamLast, ctx });
    const recent = lastR.data || [];
    if (lastR.error && !lastR.data) notices.push(`${team.name}: ${lastR.error}`);
    const sch = teamSchedule(team.id, recent, kickoff);
    const playerStats = new Map();
    for (const f of sch.in14.slice(0, MAX_PLAYER_FIXTURES_PER_TEAM)) {
      const pr = await afGet('/fixtures/players', { fixture: f.fixture.id }, { kind: 'players', ttl: TTL.players, ctx });
      if (pr.data) playerStats.set(f.fixture.id, pr.data);
      else if (pr.error && (pr.quotaFloor || pr.plan)) { notices.push(`Minutos de jugadores (${team.name}): ${pr.error}`); break; }
    }
    const injuries = injRows.filter(i => i && i.team && i.team.id === team.id);
    const fat = computeFatigue({ teamId: team.id, recent, playerStats, kickoff, injuries });
    if (!recent.length) notices.push(`${team.name}: sin partidos anteriores disponibles en API-Football.`);
    else if (!fat.minutesAvailable) notices.push(`${team.name}: sin minutos por jugador para ${fat.playerFixturesNeeded - fat.playerFixturesCovered} de ${fat.playerFixturesNeeded} partidos recientes; el índice usa solo calendario.`);
    teams[side] = { id: team.id, name: line[side], afName: team.name, fatigue: fat };
  }
  return {
    available: true, configured: true, source: 'API-Football',
    match: { ...base, fixtureId: fixture.fixture.id, afHome: fh.name, afAway: fa.name, competition: fixture.league && fixture.league.name, swapped },
    teams, notices: [...new Set(notices)], quota: quota(), requestsUsed: ctx.requests,
    formula: 'Índice = 30% minutos de titulares (7 días) + 20% minutos de titulares (14 días) + 20% partidos en 14 días + 20% descanso + 10% prórroga en el último partido. Sin minutos: 40% partidos + 40% descanso + 20% prórroga.',
  };
}

module.exports = { attach, analyzeLine, computeFatigue, normName, nameScore, matchFixture, quota, isRealSoccer, NO_KEY, QUOTA_FLOOR, TTL, _cacheGet: cacheGet, _cachePut: cachePut };
