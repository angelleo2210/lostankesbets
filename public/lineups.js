// "Base de datos" (solo administrador): base de datos de alineaciones con datos de ESPN.
// Elige equipo y jugadores que salieron juntos -> partidos, números del equipo y de cada jugador, promedios.
window.LineupUI = (() => {
  const S = { league: 'esp.1', teams: [], teamId: '', teamName: '', players: [], options: null, sel: [], mode: 'started', f: {}, search: '', result: null, poll: null };
  let ctx = null;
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
      <div class="lu-stats">${[['Córners', T.corners], ['Tiros', T.shots], ['Tiros a puerta', T.shots_on_target], ['Centros', T.crosses], ['Centros buenos', T.accurate_crosses], ['Posesión %', T.possession], ['Goles a favor', T.goals_for], ['Goles en contra', T.goals_against]].map(([k, v]) => `<div><span>${k}</span><b>${num(v)}</b></div>`).join('')}</div>
      ${ps.length ? `<div class="small" style="margin-top:8px"><b>Jugadores (promedio por partido · total)</b></div>
      <div class="lu-scroll"><table class="lu-tbl"><tr><th>Jugador</th><th>PJ</th><th>Min</th><th>Tiros</th><th>A puerta</th><th>Goles</th><th>Asist.</th></tr>
      ${ps.map(p => `<tr><td>${esc(p.name)}</td><td>${p.matches}</td><td>${num(p.minutes, 0)}</td><td>${num(p.shots)} · ${p.totals.shots}</td><td>${num(p.shots_on_target)} · ${p.totals.shots_on_target}</td><td>${num(p.goals, 2)} · ${p.totals.goals}</td><td>${num(p.assists, 2)} · ${p.totals.assists}</td></tr>`).join('')}</table></div>` : ''}
      <p class="small">ESPN no da “ataques” ni “ataques peligrosos”. Para medir cuánto ataca se usan tiros, tiros a puerta, centros y córners.</p></div>
      <div class="card"><h2>Partidos</h2>${r.matches.map(m => `<details class="lu-match"><summary><b>${esc(dt(m.date))}</b> · ${m.homeAway === 'home' ? 'vs' : '@'} ${esc(m.opponent)} <b>${m.goalsFor ?? '-'}–${m.goalsAgainst ?? '-'}</b> ${m.result ? `<span class="lu-res lu-${m.result}">${m.result}</span>` : ''}<div class="small">${esc(m.competition || '')}${m.seasonLabel ? ' ' + esc(m.seasonLabel) : ''} · ${esc(m.formation || 'formación ?')}${m.team.red_cards ? ` · 🟥 ${m.team.red_cards}` : ''}</div></summary>
        <div class="lu-stats">${[['Córners', m.team.corners], ['Tiros', m.team.shots], ['A puerta', m.team.shots_on_target], ['Centros', m.team.crosses], ['Posesión %', m.team.possession]].map(([k, v]) => `<div><span>${k}</span><b>${num(v)}</b></div>`).join('')}</div>
        ${m.players.length ? `<div class="lu-scroll"><table class="lu-tbl"><tr><th>Jugador</th><th>Pos.</th><th>Min</th><th>Tiros</th><th>A puerta</th><th>G</th><th>A</th></tr>${m.players.map(p => p.absent ? `<tr><td>${esc(p.name)}</td><td colspan="6" class="small">no jugó</td></tr>` : `<tr><td>${esc(p.name)}${p.starter ? '' : ' <span class="small">(sup.)</span>'}${p.red ? ' 🟥' : ''}</td><td>${esc(p.position === 'SUB' ? '—' : p.position || '')}</td><td>${p.minutes ?? '—'}${p.min_in ? ` <span class="small">(${p.min_in}′–${p.min_out}′)</span>` : p.min_out != null && p.min_out < m.endMinute ? ` <span class="small">(sale ${p.min_out}′)</span>` : ''}</td><td>${p.shots ?? '—'}</td><td>${p.shots_on_target ?? '—'}</td><td>${p.goals ?? '—'}</td><td>${p.assists ?? '—'}</td></tr>`).join('')}</table></div>` : ''}
      </details>`).join('')}</div>`;
  }

  async function view(B, c) {
    ctx = c; const esc = c.esc;
    const meta = await c.api('/admin/lineups/leagues');
    if (!S.teams.length || S.teamsLeague !== S.league) { S.teams = await c.api('/admin/lineups/teams?league=' + encodeURIComponent(S.league)).catch(e => { c.flash(e.message); return []; }); S.teamsLeague = S.league; }
    const stored = meta.stored || [];
    const o = S.options || { competitions: [], opponents: [], formations: [], seasons: [] };
    const q = S.search.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const shown = S.players.filter(p => !q || p.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q));
    const storedHere = stored.find(t => t.id === S.teamId);
    B.innerHTML = `<div class="card"><h2>Base de datos</h2>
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
  return { view, _resultHtml: resultHtml, _state: S };
})();
