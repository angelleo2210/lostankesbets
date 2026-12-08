#!/usr/bin/env node
// Backfill the "Base de datos" (lineup database) from ESPN for one or more teams.
// Usage: node tools/lineup-import.js --db /path/to/data.db --team 86 --team 83 [--season 2026 --season 2025] [--friendlies]
//   86 = Real Madrid, 83 = Barcelona (ESPN team ids). --db is required on purpose (no default file).
// Only writes the lu_* tables. Finished matches already stored are skipped (never refetched).
const { DatabaseSync } = require('node:sqlite');
const L = require('../lineup-db');
const args = process.argv.slice(2), get = k => args.flatMap((a, i) => a === k ? [args[i + 1]] : []);
const dbFile = get('--db')[0], teams = get('--team'), seasons = get('--season').map(Number);
if (!dbFile || !teams.length) { console.error('Uso: node tools/lineup-import.js --db ARCHIVO --team ID [--team ID] [--season 2026] [--friendlies]'); process.exit(2); }
const db = new DatabaseSync(dbFile); L.attach(db);
(async () => {
  for (const t of teams) {
    const st = await L.importTeam(t, { seasons: seasons.length ? seasons : L.SEASONS, includeFriendlies: args.includes('--friendlies'),
      onProgress: s => { if ((s.fetched + s.failed) % 10 === 0) console.log(`  ${s.teamName || t}: ${s.fetched + s.skipped + s.failed}/${s.found}`); } });
    console.log(JSON.stringify({ team: st.teamName || t, found: st.found, fetched: st.fetched, skipped: st.skipped, failed: st.failed, errors: st.errors }));
  }
  db.close();
})();
