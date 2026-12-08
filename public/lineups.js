// "Base de datos" (solo administrador): base de datos de alineaciones con datos de ESPN.
// Elige equipo y jugadores que salieron juntos -> partidos, números del equipo y de cada jugador, promedios.
window.LineupUI = (() => {
  const S = { league: 'esp.1', teams: [], teamId: '', teamName: '', players: [], options: null, sel: [], mode: 'started', f: {}, search: '', result: null, poll: null };
  let ctx = null;
  const pctv = v => v == null ? '—' : num(v) + '%';
  const num = (v, d = 1) => v == null ? '—' : (Math.round(Number(v) * 10 ** d) / 10 ** d).toLocaleString('es-US');
  const dt = d => d ? new Date(d).toLocaleDateString('es-US', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
  const opt = (v, label, cur) => `<option value="${ctx.esc(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${ctx.esc(label)}</option>`;

  async function loadTeam(id, name) {
    S.teamId = String(id); S.teamName = name || S.teamName; S.sel = []; S.result = null; S.f = {}; S.search = '';
    const d = await ctx.api('/admin/lineups/players/' + encodeURIComponent(S.teamId));
    S.players = d.players || []; S.options = d.options || null;
  }
  function pollImport(B) {
    clearInterval(S.poll);
    S.poll = setInterval(async () => {
      if (!B.isConnected || !document.getElementById('luImport')) { clearInterval(S.poll); return; }
      try {
        const st = await ctx.api('/admin/lineups/import/' + encodeURIComponent(S.teamId));
        const el = document.getElementById('luImportSt');
        if (el) el.textContent = statusTxt(st);
        if (!st.running) { clearInterval(S.poll); await loadTeam(S.teamId, st.teamName || S.teamName); view(B, ctx); }
      } catch (e) { clearInterval(S.poll); }
    }, 3000);
  }
  const statusTxt = st => !st || st.teamId == null ? '' : `${st.running ? '⏳ Importando' : '✅ Listo'}: ${st.fetched + st.skipped + st.failed}/${st.found} partidos · nuevos ${st.fetched} · ya guardados ${st.skipped}${st.failed ? ` · fallaron ${st.failed}` : ''}`;

  function resultHtml(r) {
    const esc = ctx.esc;
    if (!r) return '';
    if (!r.n) return '<div class="card"><h2>Resultados</h2><p class="small">No hay partidos con esa combinación. Prueba con menos jugadores o sin filtros, o importa más partidos.</p></div>';
    const T = r.averages.team;
    const ps = r.averages.players;
    return `<div class="card"><h2>${r.n} partido${r.n === 1 ? '' : 's'} · ${r.record.G}G ${r.record.E}E ${r.record.P}P</h2>
      ${r.sampleNote ? `<p class="small">⚠ ${esc(r.sampleNote)}</p>` : ''}
      <div class="small"><b>Promedio por partido del equipo</b></div>
      <div class="lu-stats">${[['Córners a favor', T.corners], ['Córners que concede', T.corners_conceded], ['Córners totales', T.corners_total], ['Tiros a favor', T.shots], ['Tiros que concede', T.shots_conceded], ['Tiros totales', T.shots_total], ['Tiros a puerta', T.shots_on_target], ['Centros', T.crosses], ['Centros buenos', T.accurate_crosses], ['Posesión %', T.possession], ['Goles a favor', T.goals_for], ['Goles en contra', T.goals_against]].map(([k, v]) => `<div><span>${k}</span><b>${num(v)}</b></div>`).join('')}</div>
      ${r.cornersOver ? `<div class="small" style="margin-top:6px"><b>% de partidos con córners totales por encima de:</b> ${[8.5, 9.5, 10.5].map(l => `${l}: <b>${pctv(r.cornersOver[String(l)] && r.cornersOver[String(l)].pct)}</b>`).join(' · ')}</div>` : ''}
      ${ps.length ? `<div class="small" style="margin-top:8px"><b>Jugadores (promedio por partido · total)</b></div>
      <div class="lu-scroll"><table class="lu-tbl"><tr><th>Jugador</th><th>PJ</th><th>Min</th><th>Tiros</th><th>A puerta</th><th>Goles</th><th>Asist.</th></tr>
      ${ps.map(p => `<tr><td>${esc(p.name)}</td><td>${p.matches}</td><td>${num(p.minutes, 0)}</td><td>${num(p.shots)} · ${p.totals.shots}</td><td>${num(p.shots_on_target)} · ${p.totals.shots_on_target}</td><td>${num(p.goals, 2)} · ${p.totals.goals}</td><td>${num(p.assists, 2)} · ${p.totals.assists}</td></tr>`).join('')}</table></div>` : ''}
      <p class="small">ESPN no da “ataques” ni “ataques peligrosos”. Para medir cuánto ataca se usan tiros, tiros a puerta, centros y córners.</p></div>
      <div class="card"><h2>Partidos</h2>${r.matches.map(m => `<details class="lu-match"><summary><b>${esc(dt(m.date))}</b> · ${m.homeAway === 'home' ? 'vs' : '@'} ${esc(m.opponent)} <b>${m.goalsFor ?? '-'}–${m.goalsAgainst ?? '-'}</b> ${m.result ? `<span class="lu-res lu-${m.result}">${m.result}</span>` : ''}<div class="small">${esc(m.competition || '')}${m.seasonLabel ? ' ' + esc(m.seasonLabel) : ''} · ${esc(m.formation || 'formación ?')}${m.team.red_cards ? ` · 🟥 ${m.team.red_cards}` : ''}</div></summary>
        <div class="lu-stats">${[['Córners a favor', m.team.corners], ['Córners que concede', m.team.corners_conceded], ['Córners totales', m.team.corners_total], ['Tiros a favor', m.team.shots], ['Tiros que concede', m.team.shots_conceded], ['A puerta', m.team.shots_on_target], ['Centros', m.team.crosses], ['Posesión %', m.team.possession]].map(([k, v]) => `<div><span>${k}</span><b>${num(v)}</b></div>`).join('')}</div>
        ${m.players.length ? `<div class="lu-scroll"><table class="lu-tbl"><tr><th>Jugador</th><th>Pos.</th><th>Min</th><th>Tiros</th><th>A puerta</th><th>G</th><th>A</th></tr>${m.players.map(p => p.absent ? `<tr><td>${esc(p.name)}</td><td colspan="6" class="small">no jugó</td></tr>` : `<tr><td>${esc(p.name)}${p.starter ? '' : ' <span class="small">(sup.)</span>'}${p.red ? ' 🟥' : ''}</td><td>${esc(p.position === 'SUB' ? '—' : p.position || '')}</td><td>${p.minutes ?? '—'}${p.min_in ? ` <span class="small">(${p.min_in}′–${p.min_out}′)</span>` : p.min_out != null && p.min_out < m.endMinute ? ` <span class="small">(sale ${p.min_out}′)</span>` : ''}</td><td>${p.shots ?? '—'}</td><td>${p.shots_on_target ?? '—'}</td><td>${p.goals ?? '—'}</td><td>${p.assists ?? '—'}</td></tr>`).join('')}</table></div>` : ''}
      </details>`).join('')}</div>`;
  }


  const SUBS = [['lineups', 'Alineaciones'], ['corners', 'Córners: equipo vs rival'], ['shots', 'Tiros: equipo vs rival']];
  const subNav = () => `<div class="chips" style="margin-bottom:4px">${SUBS.map(([k, lab]) => `<button class="chip ${(S.sub || 'lineups') === k ? 'on' : 'alt'}" data-lu-sub="${k}">${lab}</button>`).join('')}</div>`;
  function bindSub(B) { B.querySelectorAll('[data-lu-sub]').forEach(b => b.onclick = () => { S.sub = b.dataset.luSub; view(B, ctx); }); }
  const C = { aLeague: 'esp.1', bLeague: 'esp.1', aTeams: [], bTeams: [], a: '', b: '', venueA: 'home', season: '', competition: '', useLineup: false, r: null, poll: null };
  const sumRow = (lab, x) => `<tr><td>${lab}</td><td>${x.n}</td><td>${num(x.cornersFor)}</td><td>${num(x.cornersAgainst)}</td><td>${num(x.total)}</td><td>${pctv(x.over['8.5'])}</td><td>${pctv(x.over['9.5'])}</td><td>${pctv(x.over['10.5'])}</td></tr>`;
  function teamCornersCard(t, venue, lineupNote) {
    const esc = ctx.esc;
    return `<div class="card"><h2>${esc(t.name)} <span class="small">(${venue === 'home' ? 'local' : 'visitante'} en este partido)</span></h2>
      ${lineupNote || ''}
      ${t.imported ? '' : `<p class="small">⚠ ${esc(t.name)} no se ha importado${t.stored ? `: solo hay ${t.stored} partidos guardados, los que jugó contra equipos importados` : ': no hay partidos guardados'}. Impórtalo para tener todos sus partidos.</p><button class="alt" data-lu-imp="${esc(t.id)}">Importar ${esc(t.name)}</button><div class="small" data-lu-impst="${esc(t.id)}"></div>`}
      ${t.stored ? `<div class="lu-scroll"><table class="lu-tbl"><tr><th>Partidos</th><th>PJ</th><th>Córners a favor</th><th>Córners que concede</th><th>Total</th><th>+8.5</th><th>+9.5</th><th>+10.5</th></tr>
        ${sumRow('Todos', t.all)}${sumRow('De local', t.home)}${sumRow('De visitante', t.away)}${sumRow('Últimos 5', t.last5)}${sumRow('Últimos 10', t.last10)}${t.season ? sumRow('Temporada actual', t.season) : ''}</table></div>
      <details class="lu-match"><summary>Últimos partidos</summary><div class="lu-scroll"><table class="lu-tbl"><tr><th>Fecha</th><th>Rival</th><th>Marcador</th><th>A favor</th><th>Concede</th><th>Total</th></tr>
        ${t.matches.map(m => `<tr><td>${esc(dt(m.date))}</td><td>${m.homeAway === 'home' ? 'vs' : '@'} ${esc(m.opponent)}</td><td>${m.goalsFor ?? '-'}–${m.goalsAgainst ?? '-'}</td><td>${m.cornersFor ?? '—'}</td><td>${m.cornersAgainst ?? '—'}</td><td>${m.total ?? '—'}</td></tr>`).join('')}</table></div></details>` : ''}</div>`;
  }
  function cornersResultHtml(r) {
    const esc = ctx.esc;
    if (!r) return '';
    const e = r.estimate, p = e.parts, venueB = r.venueA === 'home' ? 'away' : 'home', vl = v => v === 'home' ? 'local' : 'visitante';
    const lineupNote = r.A.lineup ? `<p class="small">Solo partidos en que salieron juntos los jugadores elegidos en Alineaciones: ${(r.lineupNames || []).map(p => esc(p.name)).join(', ')}.</p>` : '';
    return `<div class="card"><h2>Estimación: ${esc(r.A.name)} ${vl(r.venueA)} vs ${esc(r.B.name)}</h2>
      <div class="lu-stats"><div><span>Córners esperados ${esc(r.A.name)}</span><b>${num(e.expectedA)}</b></div><div><span>Córners esperados ${esc(r.B.name)}</span><b>${num(e.expectedB)}</b></div><div><span>Total esperado</span><b>${num(e.total)}</b></div></div>
      <p class="small">Cálculo: córners esperados de ${esc(r.A.name)} = promedio(${esc(r.A.name)} córners a favor de ${vl(r.venueA)}: ${num(p.aFor)} en ${p.aForN} PJ; ${esc(r.B.name)} córners que concede de ${vl(venueB)}: ${num(p.bConceded)}). Igual para ${esc(r.B.name)}: promedio(${esc(r.B.name)} córners a favor de ${vl(venueB)}: ${num(p.bFor)} en ${p.bForN} PJ; ${esc(r.A.name)} córners que concede de ${vl(r.venueA)}: ${num(p.aConceded)}). Total = suma. Estimación simple con promedios históricos; no es una cuota.</p>
      ${r.h2h.n ? `<p class="small"><b>Entre ellos (${r.h2h.n} PJ):</b> total medio ${num(r.h2h.total)} · +8.5 ${pctv(r.h2h.over['8.5'])} · +9.5 ${pctv(r.h2h.over['9.5'])} · +10.5 ${pctv(r.h2h.over['10.5'])}</p>` : ''}</div>
      ${teamCornersCard(r.A, r.venueA, lineupNote)}${teamCornersCard(r.B, venueB)}`;
  }
  async function leagueTeams(side, league) {
    const list = await ctx.api('/admin/lineups/teams?league=' + encodeURIComponent(league)).catch(e => { ctx.flash(e.message); return []; });
    C[side + 'Teams'] = list; C[side + 'LeagueLoaded'] = league;
  }
  async function runCorners() {
    C.r = await ctx.api('/admin/lineups/corners', { a: C.a, b: C.b, venueA: C.venueA, season: C.season, competition: C.competition, useLineup: C.useLineup && String(S.teamId) === String(C.a), players: S.sel, mode: S.mode });
  }
  async function cornersView(B, meta) {
    const esc = ctx.esc;
    if (C.aLeagueLoaded !== C.aLeague) await leagueTeams('a', C.aLeague);
    if (C.bLeagueLoaded !== C.bLeague) await leagueTeams('b', C.bLeague);
    const stored = meta.stored || [];
    const importedIds = new Set(stored.filter(t => t.imported).map(t => t.id));
    const sel = (side, list, cur) => `<option value="">Equipo ${side.toUpperCase()}…</option>${list.map(t => opt(t.id, t.name + ((stored.find(x => x.id === t.id) || {}).matches ? ` (${(stored.find(x => x.id === t.id) || {}).matches} PJ${importedIds.has(t.id) ? '' : ', sin importar'})` : ''), cur)).join('')}`;
    const lineupAvail = C.a && String(S.teamId) === String(C.a) && S.sel.length;
    B.innerHTML = subNav() + `<div class="card"><h2>Córners: equipo vs rival</h2>
      <p class="small">Solo para el administrador. Compara los córners a favor y los que concede cada equipo, y estima el total de córners del partido. Los datos de los rivales salen de sus propios partidos guardados (ambos equipos de cada partido se guardan al importar).</p>
      <div class="small"><b>Equipo A</b></div><div class="row"><select id="lcALeague">${meta.leagues.map(l => opt(l.key, l.name, C.aLeague)).join('')}</select><select id="lcA">${sel('a', C.aTeams, C.a)}</select></div>
      <div class="small"><b>Equipo B</b></div><div class="row"><select id="lcBLeague">${meta.leagues.map(l => opt(l.key, l.name, C.bLeague)).join('')}</select><select id="lcB">${sel('b', C.bTeams, C.b)}</select></div>
      <div class="row"><select id="lcVenue">${opt('home', 'A juega de local', C.venueA)}${opt('away', 'A juega de visitante', C.venueA)}</select>
        <select id="lcSeason"><option value="">Todas las temporadas</option>${meta.seasons.map(x => opt(x.v, x.label, C.season)).join('')}</select></div>
      <label class="small"><input type="checkbox" id="lcLineup"${C.useLineup ? ' checked' : ''}${lineupAvail ? '' : ' disabled'}> Usar para A la alineación elegida en Alineaciones${lineupAvail ? ` (${S.sel.length} jugador${S.sel.length === 1 ? '' : 'es'})` : ' (elige A y jugadores en Alineaciones)'}</label>
      <button id="lcGo"${C.a && C.b ? '' : ' disabled'}>Comparar</button></div>
      <div id="lcRes">${cornersResultHtml(C.r)}</div>`;
    const $ = q => B.querySelector(q);
    bindSub(B);
    $('#lcALeague').onchange = e => { C.aLeague = e.target.value; cornersView(B, meta); };
    $('#lcBLeague').onchange = e => { C.bLeague = e.target.value; cornersView(B, meta); };
    $('#lcA').onchange = e => { C.a = e.target.value; C.r = null; cornersView(B, meta); };
    $('#lcB').onchange = e => { C.b = e.target.value; C.r = null; cornersView(B, meta); };
    $('#lcVenue').onchange = e => { C.venueA = e.target.value; };
    $('#lcSeason').onchange = e => { C.season = e.target.value; };
    $('#lcLineup').onchange = e => { C.useLineup = e.target.checked; };
    $('#lcGo').onclick = async () => { try { await runCorners(); cornersView(B, meta); } catch (e) { ctx.flash(e.message); } };
    B.querySelectorAll('[data-lu-imp]').forEach(b => b.onclick = async () => {
      const id = b.dataset.luImp, st = B.querySelector(`[data-lu-impst="${id}"]`);
      try { const r = await ctx.api('/admin/lineups/import', { teamId: id }); if (st) st.textContent = statusTxt(r) || '⏳ Importando…';
        clearInterval(C.poll);
        C.poll = setInterval(async () => { if (!b.isConnected) { clearInterval(C.poll); return; }
          try { const x = await ctx.api('/admin/lineups/import/' + encodeURIComponent(id)); if (st && st.isConnected) st.textContent = statusTxt(x);
            if (!x.running) { clearInterval(C.poll); await runCorners(); cornersView(B, meta); } } catch { clearInterval(C.poll); } }, 3000);
      } catch (e) { ctx.flash(e.message); }
    });
  }

  // ---------- Tiros: equipo vs rival (same pickers/state C as Córners) ----------
  const SH = { r: null, poll: null };
  const SHOT_TOTAL = [20.5, 22.5, 24.5, 26.5, 28.5, 30.5], SHOT_TEAM = [10.5, 12.5, 14.5, 16.5, 18.5];
  const SOT_TOTAL = [6.5, 7.5, 8.5, 9.5, 10.5, 11.5], SOT_TEAM = [3.5, 4.5, 5.5, 6.5, 7.5];
  const notImportedHtml = t => t.imported ? '' : `<p class="small">⚠ ${ctx.esc(t.name)} no se ha importado${t.stored ? `: solo hay ${t.stored} partidos guardados, los que jugó contra equipos importados` : ': no hay partidos guardados'}. Impórtalo para tener todos sus partidos.</p><button class="alt" data-lu-imp="${ctx.esc(t.id)}">Importar ${ctx.esc(t.name)}</button><div class="small" data-lu-impst="${ctx.esc(t.id)}"></div>`;
  const splits = t => [['Todos', t.all], ['De local', t.home], ['De visitante', t.away], ['Últimos 5', t.last5], ['Últimos 10', t.last10], ...(t.season ? [['Temporada actual', t.season]] : [])];
  function shotsTable(t, k, title, totalLines, teamLines) {
    const rows = splits(t[k]);
    return `<div class="small" style="margin-top:8px"><b>${title}</b></div><div class="lu-scroll"><table class="lu-tbl"><tr><th>Partidos</th><th>PJ</th><th>A favor</th><th>Concede</th><th>Total</th>
      ${teamLines.map(l => `<th>Equipo +${l}</th>`).join('')}${totalLines.map(l => `<th>Total +${l}</th>`).join('')}</tr>
      ${rows.map(([lab, x]) => `<tr><td>${lab}</td><td>${x.n}</td><td>${num(x.for)}</td><td>${num(x.against)}</td><td>${num(x.total)}</td>${teamLines.map(l => `<td>${pctv(x.overFor[String(l)])}</td>`).join('')}${totalLines.map(l => `<td>${pctv(x.overTotal[String(l)])}</td>`).join('')}</tr>`).join('')}</table></div>`;
  }
  function teamShotsCard(t, venue, lineupNote) {
    const esc = ctx.esc;
    return `<div class="card"><h2>${esc(t.name)} <span class="small">(${venue === 'home' ? 'local' : 'visitante'} en este partido)</span></h2>${lineupNote || ''}${notImportedHtml(t)}
      ${t.stored ? `${shotsTable(t, 'shots', 'Tiros totales', SHOT_TOTAL, SHOT_TEAM)}${shotsTable(t, 'sot', 'Tiros a puerta', SOT_TOTAL, SOT_TEAM)}
      <p class="small">«Equipo +X» = % de partidos en que este equipo tiró más de X (sus tiros a favor). «Total +X» = % de partidos con más de X tiros entre los dos equipos.</p>
      <details class="lu-match"><summary>Últimos partidos</summary><div class="lu-scroll"><table class="lu-tbl"><tr><th>Fecha</th><th>Rival</th><th>Marcador</th><th>Tiros a favor</th><th>Concede</th><th>Total</th><th>A puerta a favor</th><th>Concede</th><th>Total</th></tr>
        ${t.matches.map(m => `<tr><td>${esc(dt(m.date))}</td><td>${m.homeAway === 'home' ? 'vs' : '@'} ${esc(m.opponent)}</td><td>${m.goalsFor ?? '-'}–${m.goalsAgainst ?? '-'}</td><td>${m.shotsFor ?? '—'}</td><td>${m.shotsAgainst ?? '—'}</td><td>${m.shotsTotal ?? '—'}</td><td>${m.sotFor ?? '—'}</td><td>${m.sotAgainst ?? '—'}</td><td>${m.sotTotal ?? '—'}</td></tr>`).join('')}</table></div></details>` : ''}</div>`;
  }
  function shotsEstimateCard(r, k, title, unit, totalLines, teamLines) {
    const esc = ctx.esc, e = r.estimate[k], p = e.parts, venueB = r.venueA === 'home' ? 'away' : 'home', vl = v => v === 'home' ? 'local' : 'visitante';
    const overList = (o, lines) => lines.map(l => `+${l}: ${pctv(o[String(l)])}`).join(' · ');
    const h = r.h2h[k];
    return `<div class="card"><h2>Estimación ${title}: ${esc(r.A.name)} ${vl(r.venueA)} vs ${esc(r.B.name)}</h2>
      <div class="lu-stats"><div><span>${unit} esperados ${esc(r.A.name)}</span><b>${num(e.expectedA)}</b></div><div><span>${unit} esperados ${esc(r.B.name)}</span><b>${num(e.expectedB)}</b></div><div><span>Total esperado</span><b>${num(e.total)}</b></div></div>
      <p class="small">Cálculo: ${unit.toLowerCase()} esperados de ${esc(r.A.name)} = promedio(${esc(r.A.name)} a favor de ${vl(r.venueA)}: ${num(p.aFor)} en ${p.aForN} PJ; ${esc(r.B.name)} que concede de ${vl(venueB)}: ${num(p.bConceded)}). Igual para ${esc(r.B.name)}: promedio(${esc(r.B.name)} a favor de ${vl(venueB)}: ${num(p.bFor)} en ${p.bForN} PJ; ${esc(r.A.name)} que concede de ${vl(r.venueA)}: ${num(p.aConceded)}). Total = suma. Estimación simple con promedios históricos; no es una cuota.</p>
      <div class="small"><b>% histórico por encima (total del partido):</b> ${esc(r.A.name)} ${vl(r.venueA)}: ${overList(e.context.a.overTotal, totalLines)}</div>
      <div class="small">${esc(r.B.name)} ${vl(venueB)}: ${overList(e.context.b.overTotal, totalLines)}</div>
      <div class="small"><b>% histórico del propio equipo por encima:</b> ${esc(r.A.name)} ${vl(r.venueA)}: ${overList(e.context.a.overFor, teamLines)} · ${esc(r.B.name)} ${vl(venueB)}: ${overList(e.context.b.overFor, teamLines)}</div>
      ${r.h2h.n ? `<p class="small"><b>Entre ellos (${r.h2h.n} PJ):</b> ${esc(r.A.name)} ${num(h.for)} · ${esc(r.B.name)} ${num(h.against)} · total medio ${num(h.total)} · ${overList(h.overTotal, totalLines)}</p>` : ''}</div>`;
  }
  function shotsResultHtml(r) {
    const esc = ctx.esc;
    if (!r) return '';
    const venueB = r.venueA === 'home' ? 'away' : 'home';
    const lineupNote = r.A.lineup ? `<p class="small">Solo partidos en que salieron juntos los jugadores elegidos en Alineaciones: ${(r.lineupNames || []).map(p => esc(p.name)).join(', ')}.</p>` : '';
    return shotsEstimateCard(r, 'shots', 'tiros', 'Tiros', SHOT_TOTAL, SHOT_TEAM) + shotsEstimateCard(r, 'sot', 'tiros a puerta', 'Tiros a puerta', SOT_TOTAL, SOT_TEAM)
      + teamShotsCard(r.A, r.venueA, lineupNote) + teamShotsCard(r.B, venueB);
  }
  async function runShots() {
    SH.r = await ctx.api('/admin/lineups/shots', { a: C.a, b: C.b, venueA: C.venueA, season: C.season, competition: C.competition, useLineup: C.useLineup && String(S.teamId) === String(C.a), players: S.sel, mode: S.mode });
  }
  async function shotsView(B, meta) {
    const esc = ctx.esc;
    if (C.aLeagueLoaded !== C.aLeague) await leagueTeams('a', C.aLeague);
    if (C.bLeagueLoaded !== C.bLeague) await leagueTeams('b', C.bLeague);
    const stored = meta.stored || [];
    const importedIds = new Set(stored.filter(t => t.imported).map(t => t.id));
    const sel = (side, list, cur) => `<option value="">Equipo ${side.toUpperCase()}…</option>${list.map(t => opt(t.id, t.name + ((stored.find(x => x.id === t.id) || {}).matches ? ` (${(stored.find(x => x.id === t.id) || {}).matches} PJ${importedIds.has(t.id) ? '' : ', sin importar'})` : ''), cur)).join('')}`;
    const lineupAvail = C.a && String(S.teamId) === String(C.a) && S.sel.length;
    B.innerHTML = subNav() + `<div class="card"><h2>Tiros: equipo vs rival</h2>
      <p class="small">Solo para el administrador. Compara los tiros (totales y a puerta) a favor y los que concede cada equipo, y estima los del partido. Los equipos elegidos se comparten con «Córners: equipo vs rival».</p>
      <div class="small"><b>Equipo A</b></div><div class="row"><select id="lsALeague">${meta.leagues.map(l => opt(l.key, l.name, C.aLeague)).join('')}</select><select id="lsA">${sel('a', C.aTeams, C.a)}</select></div>
      <div class="small"><b>Equipo B</b></div><div class="row"><select id="lsBLeague">${meta.leagues.map(l => opt(l.key, l.name, C.bLeague)).join('')}</select><select id="lsB">${sel('b', C.bTeams, C.b)}</select></div>
      <div class="row"><select id="lsVenue">${opt('home', 'A juega de local', C.venueA)}${opt('away', 'A juega de visitante', C.venueA)}</select>
        <select id="lsSeason"><option value="">Todas las temporadas</option>${meta.seasons.map(x => opt(x.v, x.label, C.season)).join('')}</select></div>
      <label class="small"><input type="checkbox" id="lsLineup"${C.useLineup ? ' checked' : ''}${lineupAvail ? '' : ' disabled'}> Usar para A la alineación elegida en Alineaciones${lineupAvail ? ` (${S.sel.length} jugador${S.sel.length === 1 ? '' : 'es'})` : ' (elige A y jugadores en Alineaciones)'}</label>
      <button id="lsGo"${C.a && C.b ? '' : ' disabled'}>Comparar</button></div>
      <div id="lsRes">${shotsResultHtml(SH.r)}</div>`;
    const $ = q => B.querySelector(q);
    bindSub(B);
    $('#lsALeague').onchange = e => { C.aLeague = e.target.value; shotsView(B, meta); };
    $('#lsBLeague').onchange = e => { C.bLeague = e.target.value; shotsView(B, meta); };
    $('#lsA').onchange = e => { C.a = e.target.value; C.r = null; SH.r = null; shotsView(B, meta); };
    $('#lsB').onchange = e => { C.b = e.target.value; C.r = null; SH.r = null; shotsView(B, meta); };
    $('#lsVenue').onchange = e => { C.venueA = e.target.value; C.r = null; SH.r = null; };
    $('#lsSeason').onchange = e => { C.season = e.target.value; C.r = null; SH.r = null; };
    $('#lsLineup').onchange = e => { C.useLineup = e.target.checked; C.r = null; SH.r = null; };
    $('#lsGo').onclick = async () => { try { await runShots(); shotsView(B, meta); } catch (e) { ctx.flash(e.message); } };
    B.querySelectorAll('[data-lu-imp]').forEach(b => b.onclick = async () => {
      const id = b.dataset.luImp, st = B.querySelector(`[data-lu-impst="${id}"]`);
      try { const r = await ctx.api('/admin/lineups/import', { teamId: id }); if (st) st.textContent = statusTxt(r) || '⏳ Importando…';
        clearInterval(SH.poll);
        SH.poll = setInterval(async () => { if (!b.isConnected) { clearInterval(SH.poll); return; }
          try { const x = await ctx.api('/admin/lineups/import/' + encodeURIComponent(id)); if (st && st.isConnected) st.textContent = statusTxt(x);
            if (!x.running) { clearInterval(SH.poll); await runShots(); C.r = null; shotsView(B, meta); } } catch { clearInterval(SH.poll); } }, 3000);
      } catch (e) { ctx.flash(e.message); }
    });
  }
  async function view(B, c) {
    ctx = c; const esc = c.esc;
    const meta = await c.api('/admin/lineups/leagues');
    if (!S.teams.length || S.teamsLeague !== S.league) { S.teams = await c.api('/admin/lineups/teams?league=' + encodeURIComponent(S.league)).catch(e => { c.flash(e.message); return []; }); S.teamsLeague = S.league; }
    const stored = meta.stored || [];
    if (S.sub === 'corners') return cornersView(B, meta);
    if (S.sub === 'shots') return shotsView(B, meta);
    const o = S.options || { competitions: [], opponents: [], formations: [], seasons: [] };
    const q = S.search.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const shown = S.players.filter(p => !q || p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q));
    const storedHere = stored.find(t => t.id === S.teamId);
    B.innerHTML = subNav() + `<div class="card"><h2>Base de datos</h2>
      <p class="small">Solo para el administrador. Elige un equipo y los jugadores que salieron juntos, y te muestra cómo le fue al equipo y a cada jugador en esos partidos. Datos: ESPN (gratis), temporadas ${meta.seasons.map(s => esc(s.label)).join(' y ')}, todas las competiciones oficiales. No cambia líneas, cuotas ni apuestas.</p>
      ${stored.length ? `<div class="small">Equipos guardados:</div><div class="chips">${stored.map(t => `<button class="chip ${t.id === S.teamId ? 'on' : 'alt'}" data-lu-team="${esc(t.id)}" data-lu-name="${esc(t.name)}">${esc(t.name)} (${t.matches})</button>`).join('')}</div>` : ''}
      <div class="row"><select id="luLeague">${meta.leagues.map(l => opt(l.key, l.name, S.league)).join('')}</select>
      <select id="luTeam"><option value="">Elige equipo…</option>${S.teams.map(t => opt(t.id, t.name, S.teamId)).join('')}</select></div>
      <button id="luImport"${S.teamId ? '' : ' disabled'}>Importar / actualizar partidos</button>
      <div class="small" id="luImportSt">${storedHere ? `${storedHere.matches} partidos guardados de ${esc(storedHere.name)} (${esc(dt(storedHere.first))} – ${esc(dt(storedHere.last))}).` : S.teamId ? 'Este equipo aún no tiene partidos guardados. Pulsa Importar (tarda 1–2 minutos).' : ''}</div></div>
      ${S.teamId && S.players.length ? `<div class="card"><h2>Alineación de ${esc(S.teamName)}</h2>
        <div class="chips">${S.sel.map(id => { const p = S.players.find(x => x.id === id); return `<button class="chip on" data-lu-rm="${esc(id)}">✕ ${esc(p ? p.name : id)}</button>`; }).join('') || '<span class="small">Ningún jugador elegido: verás todos los partidos del equipo.</span>'}</div>
        <input id="luSearch" placeholder="Buscar jugador…" value="${esc(S.search)}" autocomplete="off">
        <div class="lu-plist">${shown.map(p => `<label class="lu-p" data-name="${esc(p.name)}"><input type="checkbox" data-lu-pick="${esc(p.id)}"${S.sel.includes(p.id) ? ' checked' : ''}> ${esc(p.name)} <span class="small">${esc(p.position && p.position !== 'SUB' ? p.position : '')} · ${p.starts} tit. / ${p.apps} PJ</span></label>`).join('')}</div>
        <div class="row"><label class="small"><input type="radio" name="luMode" value="started"${S.mode === 'started' ? ' checked' : ''}> Titulares juntos</label><label class="small"><input type="radio" name="luMode" value="played"${S.mode === 'played' ? ' checked' : ''}> Jugaron (titular o suplente)</label></div>
        <div class="row"><select id="luComp"><option value="">Todas las competiciones</option>${o.competitions.map(v => opt(v, v, S.f.competition)).join('')}</select>
        <select id="luSeason"><option value="">Todas las temporadas</option>${o.seasons.map(s => opt(s.v, s.label, S.f.season)).join('')}</select></div>
        <div class="row"><select id="luOpp"><option value="">Cualquier rival</option>${o.opponents.map(t => opt(t.id, t.name, S.f.opponentId)).join('')}</select>
        <select id="luHA">${opt('', 'Local y visitante', S.f.homeAway)}${opt('home', 'Solo de local', S.f.homeAway)}${opt('away', 'Solo de visitante', S.f.homeAway)}</select>
        <select id="luForm"><option value="">Cualquier formación</option>${o.formations.map(x => opt(x.v, `${x.v} (${x.n})`, S.f.formation)).join('')}</select></div>
        <div class="row"><label class="small">Desde <input type="date" id="luFrom" value="${esc(S.f.from || '')}"></label><label class="small">Hasta <input type="date" id="luTo" value="${esc(S.f.to || '')}"></label></div>
        <button id="luGo">Buscar partidos</button></div>` : ''}
      <div id="luRes">${resultHtml(S.result)}</div>`;
    const $ = s => B.querySelector(s);
    bindSub(B);
    $('#luLeague').onchange = e => { S.league = e.target.value; S.teams = []; view(B, c); };
    $('#luTeam').onchange = async e => { const t = S.teams.find(x => x.id === e.target.value); if (!t) return; await loadTeam(t.id, t.name); view(B, c); };
    B.querySelectorAll('[data-lu-team]').forEach(b => b.onclick = async () => { await loadTeam(b.dataset.luTeam, b.dataset.luName); view(B, c); });
    $('#luImport').onclick = async () => {
      try { const st = await c.api('/admin/lineups/import', { teamId: S.teamId }); $('#luImportSt').textContent = statusTxt(st) || '⏳ Importando…'; pollImport(B); } catch (e) { c.flash(e.message); }
    };
    if (!S.teamId) return;
    const s = $('#luSearch');
    const norm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (s) s.oninput = e => { S.search = e.target.value; const qq = norm(S.search.trim()); B.querySelectorAll('label.lu-p').forEach(l => { l.style.display = !qq || norm(l.dataset.name).includes(qq) ? '' : 'none'; }); };
    B.querySelectorAll('[data-lu-pick]').forEach(x => x.onchange = () => { const id = x.dataset.luPick; S.sel = x.checked ? [...new Set([...S.sel, id])].slice(0, 11) : S.sel.filter(i => i !== id); view(B, c); });
    B.querySelectorAll('[data-lu-rm]').forEach(x => x.onclick = () => { S.sel = S.sel.filter(i => i !== x.dataset.luRm); view(B, c); });
    B.querySelectorAll('input[name=luMode]').forEach(x => x.onchange = () => { S.mode = x.value; });
    const go = $('#luGo');
    if (go) go.onclick = async () => {
      S.f = { competition: $('#luComp').value, season: $('#luSeason').value, opponentId: $('#luOpp').value, homeAway: $('#luHA').value, formation: $('#luForm').value, from: $('#luFrom').value, to: $('#luTo').value };
      try { S.result = await c.api('/admin/lineups/query', { teamId: S.teamId, players: S.sel, mode: S.mode, ...S.f }); $('#luRes').innerHTML = resultHtml(S.result); $('#luRes').scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { c.flash(e.message); }
    };
  }
  return { view, _resultHtml: resultHtml, _state: S, _corners: C, _cornersResultHtml: cornersResultHtml, _shots: SH, _shotsResultHtml: shotsResultHtml };
})();
