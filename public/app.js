
// Podio: sube la placa del 1º si choca con las placas del 2º/3º (nombres largos o avatares bajos),
// y agranda el espacio superior del marco si hace falta para que ninguna placa se salga.
function fitPodiumLabels(root) {
  const frame = root.querySelector('.tb-podium-bills'); if (!frame) return;
  const run = () => {
    const lbl = p => root.querySelector(`.tb-pod-${p} .tb-pod-lbl`);
    const l1 = lbl(1); if (!l1) return;
    l1.style.transform = ''; frame.style.paddingTop = '';
    const sides = [lbl(2), lbl(3)].filter(Boolean);
    let a = l1.getBoundingClientRect();
    let lift = 0;
    for (const s of sides) {
      const b = s.getBoundingClientRect();
      const hOver = a.left < b.right + 5 && b.left < a.right + 5;
      if (hOver && a.bottom > b.top - 5) lift = Math.max(lift, a.bottom - (b.top - 5));
    }
    if (lift > 0) { l1.style.transform = `translateY(${-Math.ceil(lift)}px)`; }
    const fr = frame.getBoundingClientRect();
    const tops = [l1, ...sides].map(l => l.getBoundingClientRect().top);
    const minTop = Math.min(...tops);
    const need = fr.top + 8 - minTop;
    if (need > 0) {
      const cur = parseFloat(getComputedStyle(frame).paddingTop) || 0;
      frame.style.paddingTop = `${Math.ceil(cur + need)}px`;
    }
  };
  run();
  requestAnimationFrame(run);
  frame.querySelectorAll('img').forEach(im => { if (!im.complete) im.addEventListener('load', run, { once: true }); });
  if (document.fonts?.ready) document.fonts.ready.then(run);
  if (!fitPodiumLabels._rs) { fitPodiumLabels._rs = true; window.addEventListener('resize', () => { const f = document.querySelector('.tb-podium-bills'); if (f) fitPodiumLabels(document); }); }
}
const $ = s => document.querySelector(s); const A = $('#app');
let token = localStorage.token, me = null, tab = 'lineas', adjOpenCounts = {}, boleto = [], boletoStake = '5000', oddsSearch = null, oddsPicked = [];
let lineFilter = localStorage.ltbLineFilter || 'all';
let adminSettleFilter = localStorage.ltbAdminSettleFilter || 'all';
let settlePending = {};
let settleApplySummary = '';
let keepAdminScroll = null;
let settleUnloadBound = false;
let marketTarget = null;
let lineBetCounts = {};
let jumpTarget = null;
const dec = o => o > 0 ? 1 + o / 100 : 1 + 100 / -o; const toAm = d => d >= 2 ? Math.round((d - 1) * 100) : Math.round(-100 / (d - 1));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Number(n).toLocaleString('es-US'); const od = o => (o > 0 ? '+' : '') + o;
const profit = (s, o) => Math.floor(o > 0 ? s * o / 100 : s * 100 / -o);
async function api(p, body) { const r = await fetch('/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-token': token || '' }, body: body && JSON.stringify(body) });
  const d = await r.json(); if (d.error && r.status >= 400) throw new Error(d.error); return d; }
const FH = { ninguno: ['Ninguno', ''], bigote: ['Bigote', '〰'], barba_corta: ['Barba corta', '▁'], barba_larga: ['Barba larga', '▼'], candado: ['Candado', '◡'], perilla: ['Perilla', '▾'], patillas: ['Patillas', '‖'] };
const fhChip = f => f && FH[f.style] ? `<span title="${FH[f.style][0]}" style="display:inline-block;font-size:11px;padding:0 4px;border-radius:6px;background:#334155;color:${/^#[0-9a-f]{6}$/.test(f.color || '') ? f.color : '#e2e8f0'}">${FH[f.style][1]} ${FH[f.style][0]}</span> ` : '';
let RW = [];
const rw = id => RW.find(r => r.id === id);
const head = (u, size = 28) => _avHead(u, size);
const body = (u, size = 64) => _avBody(u, size);
const who = (u, full) => { const c = u.cosmetics || {}, ac = rw(c.accessory), col = rw(c.color);
  return `${head(u, full || 28)} ${u.badge ? u.badge + ' ' : ''}${u.avatar ? esc(u.avatar) : ''}${ac ? ac.icon : ''}${ac || u.avatar ? ' ' : ''}<span style="${col ? `color:${col.color};font-weight:800;text-shadow:0 0 6px ${col.color}88` : ''}">${esc(u.display_name || u.username)}</span>`; };
const EMOJIS = '😎🦁🐯🐺🦅🔥⚡💪🍀🎲🏆⚽🏀🏈⚾🥊🍝🍺🤑👑🚀🐐🦈💀'.match(/\p{Extended_Pictographic}/gu);
function builder(el) { if (el) el.innerHTML = ''; }
const flash = m => { const e = $('#msg'); if (e) e.textContent = m; else { alert(m); return; }
  if (!m) return; let t = document.getElementById('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'alert'); document.body.appendChild(t); }
  t.textContent = m; t.className = 'toast show'; clearTimeout(flash.timer); flash.timer = setTimeout(() => { t.className = 'toast'; }, 7000); };
async function start() {
  if (token) try { me = await api('/me'); return render(); } catch { token = null; localStorage.removeItem('token'); }
  const st = await api('/status'); const code = new URLSearchParams(location.search).get('invitacion') || '';
  const mode = !st.hasAdmin ? 'setup' : code ? 'register' : 'login';
  A.innerHTML = `<h1>🎲 LosTankesBets</h1><p class="small">Solo monedas ficticias. Sin dinero real.</p><div class="card">
  <h2>${mode === 'setup' ? 'Crear administrador' : mode === 'register' ? 'Unirte con invitación' : 'Entrar'}</h2>
  ${mode === 'register' ? `<input id="code" placeholder="Código de invitación" value="${esc(code)}">` : ''}
  <input id="u" placeholder="Usuario" autocapitalize="none"><input id="p" type="password" placeholder="PIN (mín. 4)" inputmode="numeric">
  ${mode === 'register' ? `<details open><summary class="small">🎨 Elige tu avatar (opcional)</summary><div id="rpick">${avatarPicker(null, '')}</div></details>` : ''}
  <button id="go">${mode === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
  ${mode === 'login' ? '<p class="small">¿Tienes invitación? Abre el link que te mandaron.</p>' : ''}<p id="msg" class="err"></p></div>`;
  const rcfg = { ...Avatar.DEFAULT }; let touched = false;
  if ($('#rpick')) { const rp = bindAvatarPicker($('#rpick'), { selected: null, name: () => $('#u').value, onPick: id => { rcfg.pick = id; touched = true; } }); $('#u').addEventListener('input', rp.refresh); }
  $('#go').onclick = async () => { try { const b = { username: $('#u').value, pin: $('#p').value, code: $('#code')?.value, ...(touched ? { avatarCfg: rcfg } : {}) };
    const d = await api(mode === 'setup' ? '/setup' : mode === 'register' ? '/register' : '/login', b);
    token = localStorage.token = d.token; history.replaceState(null, '', '/'); start(); } catch (e) { flash(e.message); } };
}
// Propuesta 2 (dic 17): íconos finos de las pestañas. Solo presentación.
const TAB_ICONS = {
  lineas: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  reales: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  mias: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  tabla: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>',
  juegos: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  banco: '<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  basedatos: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  admin: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
function tabIcon(k) { return TAB_ICONS[k] ? `<svg class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TAB_ICONS[k]}</svg>` : ''; }
async function render() { clearInterval(chatT); clearInterval(tcTimer); clearInterval(tcBarT); if (window.RouletteUI && RouletteUI.stop) RouletteUI.stop();
  if (tab === 'tienda') tab = 'lineas';
  me = await api('/me'); if (tab === 'basedatos' && !me.is_admin) tab = 'lineas'; if (!RW.length) RW = await api('/rewards').catch(() => []);
  const tabs = [['lineas', 'Líneas'], ['reales', 'Reales'], ['mias', 'Mis apuestas'], ['tabla', 'Tabla'], ['juegos', 'Retos' + (me.retosPend ? ` (${me.retosPend})` : '')], ['banco', 'Banco'], ['perfil', 'Mi perfil']].concat(me.is_admin ? [['basedatos', 'Base de datos'], ['admin', 'Admin']] : []);
  A.innerHTML = `${coverBanner(me)}${bankBanner(me.bank)}<nav class="topnav">${tabs.map(([k, v]) => `<button class="${k === tab ? 'on' : 'alt'} t-${k}${['perfil', 'basedatos', 'admin'].includes(k) ? ' sec' : ''}" data-t="${k}">${tabIcon(k)}<span>${v}</span></button>`).join('')}</nav>
  <div id="bono" class="bono"></div><p id="msg" class="err"></p><div id="body"></div><button class="alt" id="out">Salir</button>`;
  A.querySelectorAll('nav button').forEach(b => b.onclick = () => {
    const next = b.dataset.t;
    if (tab === 'admin' && next !== 'admin' && Object.keys(settlePending).length && !confirm('Tienes liquidaciones marcadas sin aprobar. ¿Salir de Admin? Si vuelves en esta sesión, las marcas se conservan.')) return;
    tab = next; render();
  });
  $('#out').onclick = () => {
    if (Object.keys(settlePending).length && !confirm('Tienes liquidaciones marcadas sin aprobar. Si sales, se pierden. ¿Cerrar sesión?')) return;
    localStorage.removeItem('token'); token = null; start();
  };
  const B = $('#body'); bonusBar();
  try {
  if ((tab === 'lineas' || tab === 'reales') && me?.is_admin) lineBetCounts = await api('/admin/line-bets').catch(() => ({}));
  if (tab === 'lineas') { const ls = await api('/lines'); const shown = linesInFilter(ls);
    B.innerHTML = boletoCard() + (ls.length ? lineSportChips(ls) + '<div id="lineList">' + (shown.length ? marketCards(shown) : '<div class="card">No hay líneas en esta categoría.</div>') + '</div>' : '<div class="card">No hay líneas abiertas.</div>'); linesShown = ls; bindBets(ls); bindLineFilter(); applyJump(); }
  if (tab === 'reales') { const sp = await api('/real/sports'); window.realSport = window.realSport || sp.default; const d = await api('/real?sport=' + encodeURIComponent(window.realSport)); const ls = (await api('/lines')).filter(l => l.kind === 'real');
    const shown = linesInFilter(ls);
    B.innerHTML = boletoCard() + `<div class="card"><label>Liga de fútbol: <select id="realSport">${sp.sports.map(x => `<option value="${esc(x.key)}"${x.key === window.realSport ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label></div>` + '<div class="card small">Nuevas importaciones: Hard Rock Bet (Florida) vía The Odds API. Solo mercados disponibles; sin sustitución de casa. Las líneas ya importadas conservan su fuente y cuotas originales.</div>' + (d.notice ? `<div class="card">${esc(d.notice)}</div>` : '') + (d.error ? `<div class="card">${esc(d.error)}</div>` : '') + (ls.length ? lineSportChips(ls) + '<div id="lineList">' + (shown.length ? marketCards(shown) : '<div class="card">No hay líneas en esta categoría.</div>') + '</div>' : '<div class="card">El administrador aún no ha agregado líneas reales.</div>') +
      (me.is_admin && d.events ? `<div class="card"><h2>Importar evento real (admin)</h2>${d.events.slice(0, 30).map(e => `<div class="card"><b>${esc(e.sport)}: ${esc(vsTitle(e.title, e.home, e.away))}</b><div class="small">${new Date(e.starts).toLocaleString('es-US')} · ${esc(e.bookmaker)}</div>${(e.markets || []).map(m => `${Markets.NAMES[m.key]}: ${m.options.map(o => `${esc(Markets.label(m.key,o))} ${od(o.odds)}`).join(' / ')}`).join('<br>')}<button class="alt" data-imp="${esc(e.id)}">Agregar</button></div>`).join('')}</div>` : '');
    linesShown = ls; bindBets(ls); bindLineFilter(); $('#realSport').onchange = e => { window.realSport = e.target.value; render(); }; B.querySelectorAll('[data-imp]').forEach(b => b.onclick = async () => { try { const r = await api('/admin/import', { eventId: b.dataset.imp, sport: window.realSport }); if (r.error) throw new Error(r.error); render(); } catch (e) { flash(e.message); } }); }
  if (tab === 'mias') {
    const meta = s => ({
      won: { banner: 'GANADOR', cls: 'won', payK: 'Cobrado' },
      lost: { banner: 'PERDISTE', cls: 'lost', payK: 'Resultado' },
      open: { banner: 'PENDIENTE', cls: 'open', payK: 'Ganarías' },
      refunded: { banner: 'ANULADA', cls: 'ref', payK: 'Devuelto' },
      cancelled: { banner: 'CANCELADA', cls: 'ref', payK: 'Devuelto' }
    }[s] || { banner: '—', cls: 'open', payK: '—' });
    const ticketBanner = m => m.cls === 'won'
      ? `<div class="hrb-banner"><div class="hrb-wm" aria-hidden="true"><span>LOSTANKESBETS LOSTANKESBETS LOSTANKESBETS LOSTANKESBETS LOSTANKESBETS</span><span>GANADOR GANADOR GANADOR GANADOR GANADOR GANADOR GANADOR</span><span>LOSTANKESBETS LOSTANKESBETS LOSTANKESBETS LOSTANKESBETS LOSTANKESBETS</span></div><div class="hrb-brand-block"><img class="hrb-crest" src="/icons/crest-ticket.png" width="28" height="36" alt=""></div><span class="hrb-win">${m.banner}</span></div>`
      : `<div class="hrb-banner"><div class="hrb-brand-block" aria-hidden="true"><img class="hrb-crest" src="/icons/crest-ticket.png" width="28" height="36" alt=""><span class="hrb-brand">lostankesbets</span></div><span class="hrb-win">${m.banner}</span></div>`;
    const money = (b) => {
      if (b.status === 'won') return fmt(b.payout || 0);
      if (b.status === 'lost') return '0';
      if (b.status === 'refunded' || b.status === 'cancelled') return fmt(b.payout || b.stake || 0);
      if (b.status === 'open') {
        if (b.potential != null) return fmt(b.potential);
        if (b.odds != null) return fmt(b.stake + profit(b.stake, b.odds));
      }
      return '—';
    };
    const shareBet = (kind, id) => {
      const el = document.querySelector(`[data-betshare="${kind}-${id}"]`);
      if (!el) return;
      const text = el.dataset.share || '';
      const done = () => flash('Copiado');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(() => { flash(text); });
      else flash(text);
    };
    const betCard = (b) => {
      const m = meta(b.status);
      const share = `LosTankesBets · ${m.banner} · ${b.title} · ${b.label} ${od(b.odds)} · Apostado ${fmt(b.stake)} · ${m.payK} ${money(b)} · #${b.id}`;
      return `<article class="hrb bet-${m.cls}" data-betshare="b-${b.id}" data-share="${esc(share)}">
        ${ticketBanner(m)}
        <div class="hrb-body">
          <div class="hrb-row"><div class="hrb-left"><span class="hrb-tag">Simple</span><span class="hrb-name">${esc(vsTitle(b.title, b.home, b.away))}</span></div><span class="hrb-odds">${od(b.odds)}</span></div>
          <div class="hrb-sel">${esc(b.label)}${b.adjusted ? ' <span class="alt-tag">línea ajustada</span>' : ''}</div>
          <div class="hrb-money"><div><span class="k">Apostado</span><b>${fmt(b.stake)}</b></div><div><span class="k">${m.payK}</span><b>${money(b)}</b></div></div>
          ${b.rankQualifies === false ? `<div class="hrb-dup small">${b.rank_why === 'top81' ? 'No suma puntos al ranking (desde 81 pts: cuota positiva y apuesta de 50,000 o más)' : 'No suma puntos al ranking (cuota menor a -150)'}</div>` : b.repeatNoPoints ? '<div class="hrb-dup small">Apuesta repetida: no suma puntos</div>' : ''}
          <div class="hrb-foot"><button type="button" class="hrb-id" data-copy="${b.id}">#${b.id}</button><button type="button" class="hrb-share" data-sharebtn="b-${b.id}">Compartir</button>${b.cancellable ? `<button type="button" class="alt hrb-cancel" data-cancel-bet="${b.id}">Cancelar apuesta</button>` : ''}</div>
        </div></article>`;
    };
    const gst = { open: '○', won: '✓', lost: '✕', cancelled: '⊘', refunded: '⊘' };
    const parlayCard = (p) => {
      const m = meta(p.status);
      const n = (p.legs || []).length;
      const picks = (p.legs || []).map(g => g.label).join(', ');
      const share = `LosTankesBets · ${m.banner} · Parlay ${n} · ${picks} · Apostado ${fmt(p.stake)} · ${m.payK} ${money(p)} · #${p.id}`;
      const legs = (p.legs || []).map(g => `<div class="hrb-leg"><span${g.status === 'won' ? ' class="leg-ok"' : ''}>${gst[g.status] || '·'}</span><span>${esc(vsTitle(g.title, g.home, g.away))}: <b>${esc(g.label)}</b> ${od(g.odds)}${g.adjusted ? ' <span class="alt-tag">línea ajustada</span>' : ''}</span></div>`).join('');
      return `<article class="hrb hrb-parlay bet-${m.cls}" data-betshare="p-${p.id}" data-share="${esc(share)}">
        ${ticketBanner(m)}
        <div class="hrb-body">
          <div class="hrb-row"><div class="hrb-left"><span class="hrb-tag">Parlay</span><span class="hrb-name">${n}-Pick Parlay</span></div><span class="hrb-odds">${p.odds ? od(p.odds) : ''}</span></div>
          <div class="hrb-sel">${esc(picks)}</div>${p.pricing_note ? `<details class="odds-info small"><summary>Cuota estimada · Sobre la cuota</summary><div>${esc(p.pricing_note)}</div></details>` : ''}
          <div class="hrb-money"><div><span class="k">Apostado</span><b>${fmt(p.stake)}</b></div><div><span class="k">${m.payK}</span><b>${money(p)}</b></div></div>
          ${p.rankQualifies === false ? `<div class="hrb-dup small">${p.rank_why === 'top81' ? 'No suma puntos al ranking (desde 81 pts: cuota positiva y apuesta de 50,000 o más)' : 'No suma puntos al ranking (cuota menor a -150)'}</div>` : p.repeatNoPoints ? '<div class="hrb-dup small">Apuesta repetida: no suma puntos</div>' : ''}
          <div class="hrb-foot"><button type="button" class="hrb-id" data-copy="${p.id}">#${p.id}</button><button type="button" class="hrb-share" data-sharebtn="p-${p.id}">Compartir</button>${p.cancellable ? `<button type="button" class="alt hrb-cancel" data-cancel-parlay="${p.id}">Cancelar apuesta</button>` : ''}</div>
          <details class="hrb-details"><summary>Ver selecciones</summary><div class="hrb-legs">${legs}</div></details>
        </div></article>`;
    };
    const items = newestFirst(me.parlays, me.bets).map(x => x.type === 'p' ? parlayCard(x.v) : betCard(x.v));
    B.innerHTML = items.length ? items.join('') : '<div class="card"><div class="small">Aún no tienes apuestas.</div></div>';
    B.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => {
      const id = b.dataset.copy;
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(String(id)).then(() => flash('ID copiado')).catch(() => flash('#' + id));
      else flash('#' + id);
    });
    B.querySelectorAll('[data-cancel-bet]').forEach(b => b.onclick = async () => {
      if (!confirm('¿Cancelar esta apuesta? Se te devolverá el monto apostado.')) return;
      b.disabled = true;
      try { const r = await api('/bet/cancel', { betId: Number(b.dataset.cancelBet) }); if (r.error) throw new Error(r.error); flash('Apuesta cancelada · devuelto ' + fmt(r.refunded)); render(); }
      catch (e) { b.disabled = false; flash(e.message); }
    });
    B.querySelectorAll('[data-cancel-parlay]').forEach(b => b.onclick = async () => {
      if (!confirm('¿Cancelar este parlay? Se te devolverá el monto apostado.')) return;
      b.disabled = true;
      try { const r = await api('/parlay/cancel', { parlayId: Number(b.dataset.cancelParlay) }); if (r.error) throw new Error(r.error); flash('Parlay cancelado · devuelto ' + fmt(r.refunded)); render(); }
      catch (e) { b.disabled = false; flash(e.message); }
    });
    B.querySelectorAll('[data-sharebtn]').forEach(b => b.onclick = () => {
      const key = b.dataset.sharebtn;
      const art = B.querySelector(`[data-betshare="${key}"]`);
      const text = art && art.dataset.share;
      if (!text) return;
      if (navigator.share) navigator.share({ text }).catch(() => {});
      else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => flash('Copiado'));
      else flash(text);
    });
  }
  if (tab === 'tabla') {
    const d = await api('/tabla?period=' + encodeURIComponent(tablaPeriod));
    const rows = d.rows || [];
    const meId = d.me;
    const top = Array.isArray(d.podium) ? d.podium : rows.slice(0, 3);
    const feedRows = (d.activity || []).slice(0, 6).map(a => {
      const nm = a.display_name || a.username;
      const won = a.status === 'won';
      const tit = a.kind === 'parlay' ? '' : (a.title || '');
      return `<div class="tb-feed-row"><span class="tb-rtag ${won ? 'w' : 'l'}">${won ? 'GANÓ' : 'PERDIÓ'}</span><b>${esc(nm)}</b>${a.kind === 'parlay' ? ' <span class="tb-feed-v">un parlay</span>' : ''} ${tit ? `<span class="tb-sep">·</span> <span class="tb-feed-t">${esc(tit)}</span>` : ''}</div>`;
    }).join('') || '<div class="tb-feed-row small">Sin actividad reciente</div>';
    const feed = `<div class="tb-feed-h"><span>⚡ Últimas jugadas</span><span class="tb-live"><i></i>En vivo</span></div>${feedRows}`;
    const podiumSlot = (u, place) => {
      if (!u) return `<div class="tb-pod tb-pod-${place} empty"><div class="tb-pod-lbl"><div class="tb-pod-name">—</div></div><div class="tb-pod-av"></div></div>`;
      const nm = (u.display_name || u.username || '').toUpperCase();
      const sz = place === 1 ? { w: 72, h: 96 } : { w: 58, h: 77 };
      return `<div class="tb-pod tb-pod-${place}${u.id === meId ? ' me' : ''}">
        <div class="tb-pod-lbl"><div class="tb-pod-name">${esc(nm)}</div><div class="tb-pod-pts">${u.points ?? 3 * u.wins} pts</div></div>
        ${tablaAvatar(u, { w: sz.w, h: sz.h, boxCls: 'tb-pod-av', sm: false })}
      </div>`;
    };
    const rowHtml = rows.map((u, i) => {
      const mine = u.id === meId;
      const nm = (u.display_name || u.username || '').toUpperCase();
      const stk = streakEmoji(u.streak);
      const medal = ['🥇', '🥈', '🥉'][i] || '';
      const pts = u.points ?? 3 * u.wins;
      return `<div class="tb-row tb-r${Math.min(i + 1, 4)}${i >= 3 ? ' tb-rest' : ''}${mine ? ' me' : ''}">
        <div class="tb-rank">${medal ? `<span class="tb-medal" aria-hidden="true">${medal}</span>` : ''}<span class="tb-rank-n">${i + 1}</span></div>
        ${tablaAvatar(u, { w: 44, h: 58, boxCls: 'tb-av', sm: true })}
        <div class="tb-info">
          <div class="tb-name">${esc(nm)}${mine ? ' <span class="tb-you">Tú</span>' : ''}</div>
          <div class="tb-user">@${esc(u.username)}</div>
          <div class="tb-metrics">
            <span title="Puntos (3 por victoria, −7 por préstamo, −20 con bancarrota activa)"><b>${pts} pts</b></span>
            <span title="Ganadas">🏆 ${u.wins}</span>${u.bankPenalty ? `<span title="Penalización del banco">🏦 −${u.bankPenalty}</span>` : ''}
            <span title="Perdidas">❌ ${u.losses}</span>
            <span title="% acierto">${u.winPct}%</span>
            <span title="Monedas">🪙 ${fmt(u.coins)}</span>
            ${stk ? `<span class="tb-stk" title="Racha">${stk}</span>` : ''}
          </div>
        </div>
        <div class="tb-pts-pill" title="Puntos">${pts}<small>pts</small></div>
      </div>`;
    }).join('');
    const periods = [['hoy', 'Hoy'], ['semana', 'Semana'], ['temporada', 'Temporada']];
    B.innerHTML = `<div class="tb">
      <div class="tb-feed">${feed}</div>
      <div class="tb-podium tb-podium-bills">
        <div class="tb-podium-stage">
          <img class="tb-podium-bg" src="/img/podium-bills.webp" alt="" decoding="async">
          ${podiumSlot(top[1], 2)}
          ${podiumSlot(top[0], 1)}
          ${podiumSlot(top[2], 3)}
        </div>
      </div>
      <div class="chips depts tb-filters">${periods.map(([k, lab]) => `<button class="chip tb-pf ${tablaPeriod === k ? 'on' : 'alt'}" data-tp="${k}">${lab}</button>`).join('')}</div>
      <div class="tb-list card">${rowHtml || '<div class="small">Nadie en el ranking aún.</div>'}</div>
      <div class="small">Orden por puntos: +3 por victoria, 0 por derrota, −7 por préstamo, −20 con bancarrota activa (1 mes). Desde 21 puntos, una victoria solo suma +3 si la cuota (o la combinada del parlay) es -150 o mejor. Desde 81 puntos, solo suma +3 si la cuota (o la combinada del parlay) es positiva (+100 o más) y la apuesta es de 50,000 o más. Podio: los 3 con más puntos (empate: mejor % de victoria, luego más dinero). Stats liquidadas (parlay = 1). Racha: 🔥 3 · 🔥🔥 5+ · 🧊 2 · 🧊🧊 3+.</div>
    </div>`;
    fitPodiumLabels(B);
    B.querySelectorAll('[data-tp]').forEach(b => b.onclick = () => { tablaPeriod = b.dataset.tp; render(); });
  }
  const stP = tab === 'perfil' ? await api('/owned') : null;
  if (tab === 'banco') await bankView(B);
  if (tab === 'perfil') { let av = me.avatar || '', cos = { ...(me.cosmetics || {}) }, acfg = Avatar.norm(me.avatarCfg); const mine = new Set((me.unlocks || []).map(u => u.item_id));
    B.innerHTML = `<div class="card"><h2>Mi perfil</h2><div class="small">Usuario: @${esc(me.username)}</div>${streakTag(me.streak, true)}
    <div style="display:flex;flex-wrap:wrap;gap:4px;margin:8px 0">${EMOJIS.map(e => `<button class="${e === av ? '' : 'alt'}" style="width:44px;padding:6px" data-em="${e}">${e}</button>`).join('')}<button class="alt" style="width:auto;padding:6px" data-em="">Sin emoji</button></div>
    <h2>Tu avatar</h2><div class="small">Elige una categoría y toca un avatar. Se guarda al tocar Guardar.</div>
    <div id="avpick">${avatarPicker(acfg.pick, me.display_name || me.username, typeof Avatar.norm(me.avatarCfg).pick === 'number')}</div>
    <div class="card avpv" id="bigpv" aria-label="Vista previa">${_avBody({ avatarCfg: acfg }, 220)}</div>
    <h2>Mi imagen de perfil</h2><div id="combo">${composite({ ...me, avatarCfg: acfg }, stP.owned)}</div>
    <h2>Recompensas top 3 ${me.badge || ''}</h2><div class="small">Quedar en el top 3 (con más de 50.000) desbloquea ítems junto al nombre. La medalla solo mientras sigues arriba.</div>
    ${[['color', 'Colores metálicos (nombre)'], ['accessory', 'Accesorios junto al nombre']].map(([k, n]) => `<div class="small" style="margin-top:6px">${n}</div><div style="display:flex;flex-wrap:wrap;gap:4px">${RW.filter(r => r.kind === k).map(r => { const ok = mine.has(r.id);
      return `<button class="${cos[k] === r.id ? '' : 'alt'}" style="width:auto;padding:6px;${ok ? '' : 'opacity:.45'}" ${ok ? `data-cos="${k}:${r.id}"` : 'disabled'} title="${esc(r.name)}">${ok ? '' : '🔒'}${r.icon || `<span style="color:${r.color}">●</span>`} <span class="small">top ${r.minRank}</span></button>`; }).join('')}<button class="alt" style="width:auto;padding:6px" data-cos="${k}:">Nada</button></div>`).join('')}
    <div class="card">Vista previa: <span id="pv"></span></div>
    <input id="dn" maxlength="20" placeholder="Nombre para mostrar (opcional)" value="${esc(me.display_name || '')}"><button id="sv">Guardar</button></div>`;
    const pv = () => { const dn = $('#dn'), pve = $('#pv'), big = $('#bigpv'), combo = $('#combo'); if (!dn || !pve || !big || !combo) return;
      const u = { username: me.username, badge: me.badge, cosmetics: cos, avatar: av, avatarCfg: acfg, display_name: dn.value.trim() };
      pve.innerHTML = who(u); big.innerHTML = _avBody(u, 220); combo.innerHTML = composite(u, stP.owned); }; pv();
    const avp = bindAvatarPicker($('#avpick'), { selected: acfg.pick, name: () => ($('#dn')?.value || '').trim() || me.username, originals: typeof Avatar.norm(me.avatarCfg).pick === 'number', onPick: id => { acfg = { pick: id }; pv(); } });
    const dne = $('#dn'); if (dne) dne.oninput = dne.onchange = () => { pv(); avp.refresh(); };
    B.querySelectorAll('[data-cos]').forEach(b => b.onclick = () => { const [k, v] = b.dataset.cos.split(':'); if (v) cos[k] = v; else delete cos[k]; B.querySelectorAll(`[data-cos^="${k}:"]`).forEach(x => x.className = x.dataset.cos === `${k}:${v}` && v ? '' : 'alt'); pv(); });
    B.querySelectorAll('[data-em]').forEach(b => b.onclick = () => { av = b.dataset.em; B.querySelectorAll('[data-em]').forEach(x => x.className = x.dataset.em === av && av ? '' : 'alt'); pv(); });
    const sv = $('#sv'); if (sv) sv.onclick = async () => { try { const dn = $('#dn'); await api('/profile', { avatar: av, display_name: dn ? dn.value : '', facialHair: 'ninguno', cosmetics: cos, avatarCfg: acfg }); render(); } catch (e) { flash(e.message); } }; }
  if (tab === 'juegos') await (gameSel === 'rps' ? gamesView(B) : gameSel === 'pen' ? penView(B) : gameSel === 'bb' ? bbView(B) : gameSel === 'tc' ? tcView(B) : gameSel === 'roulette' ? RouletteUI.view(B, { api, esc, fmt, flash, me, token, onBack: () => { gameSel = null; render(); } }) : retosMenu(B));
  if (tab === 'basedatos' && me.is_admin && window.LineupUI) await LineupUI.view(B, { api, esc, flash });
  if (tab === 'admin') await adminView(B);
  if (tab === 'admin' && keepAdminScroll != null) {
    const y = keepAdminScroll; keepAdminScroll = null;
    requestAnimationFrame(() => window.scrollTo(0, y));
  }
  } catch (e) { flash(e.message); }
}

// Mis apuestas: singles + parlays merged; pending (open) first, then the rest; each group newest first (ts, else created). Ties: higher id, parlay before single.
function betTime(x) { return Number.isFinite(Number(x.ts)) && x.ts != null ? Number(x.ts) : (Date.parse(String(x.created || '').replace(' ', 'T') + 'Z') || 0) * 1000; }
function newestFirst(parlays, bets) { return [...(parlays || []).map(v => ({ type: 'p', v })), ...(bets || []).map(v => ({ type: 'b', v }))].sort((a, b) => (b.v.status === 'open') - (a.v.status === 'open') || betTime(b.v) - betTime(a.v) || b.v.id - a.v.id || (a.type === 'p' ? -1 : 1)); }
// Display-only (owner, nov 8): local arriba/primero, visitante abajo. Canonical home/away data is never changed.
// Titles with both known roles read "local vs visitante"; titles without roles (free-form/legacy) are untouched.
// datetime-local value in the browser's own zone from a stored UTC ISO.
function toLocalInput(iso) { const d = new Date(iso); if (isNaN(d)) return ''; const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; }
function vsTitle(t, home, away) { t = String(t || ''); return home && away ? t.split(`${away} vs ${home}`).join(`${home} vs ${away}`) : t; }
function displayTeams(home, away) { return [home, away]; }
function propTitleParts(title) {
  const t = String(title || 'Prop').trim();
  const m = t.match(/^(.+?)\s+(\d+(?:\.\d+)?)\+?\s*(.*)$/);
  if (!m || !m[1].trim()) return { name: t, line: null };
  return { name: m[1].trim(), line: m[2], rest: (m[3] || '').trim() };
}
function isPropOu(options) {
  const labs = (options || []).map(o => o.outcome || o.label);
  return labs.length === 2 && labs.includes('Over') && labs.includes('Under');
}
// Group independently settled market lines into one event card; legacy custom lines stay unchanged.
function linesByEvent(ls) {
  const groups = new Map();
  for (const l of ls) {
    const key = l.event_id ? l.kind + ':' + l.event_id : 'legacy:' + l.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }
  return Markets.sortGroupsByStart([...groups.values()]);
}
function eventGroupBucket(group) {
  const base = (group || []).find(l => l.home) || (group || [])[0];
  return Markets.eventBucket(base);
}
// Bucket de filtro -> estilo/ícono por deporte (Otros usa el trofeo; NFL/Tenis caen en Otros).
const CHIP_LOOK = { all: 'all', soccer: 'soccer', mma: 'mma', hockey: 'hockey', basketball: 'basketball', baseball: 'baseball', locales: 'locales', other: 'other' };
function lineSportChips(ls) {
  const groups = linesByEvent(ls);
  const counts = { all: groups.length };
  for (const g of groups) { const b = eventGroupBucket(g); counts[b] = (counts[b] || 0) + 1; }
  if (lineFilter !== 'all' && !counts[lineFilter]) lineFilter = 'all';
  const chips = [['all', 'Todos']].concat(Markets.BUCKETS.filter(([k]) => counts[k]));
  return `<div class="chips depts line-sports" role="tablist" aria-label="Filtrar por deporte">${chips.map(([k, lab]) => `<button type="button" class="chip ${lineFilter === k ? 'on' : 'alt'} sp-${CHIP_LOOK[k] || 'other'}" data-line-sport="${k}" role="tab" aria-selected="${lineFilter === k}">${CHIP_LOOK[k] ? `<span class="chip-ic" aria-hidden="true">${SPORT_LOOK[CHIP_LOOK[k]][0]}</span> ` : ''}${esc(lab)} (${counts[k] || 0})</button>`).join('')}</div>`;
}
function linesInFilter(ls, filter = lineFilter) {
  if (filter === 'all') return ls;
  const keep = new Set();
  for (const g of linesByEvent(ls)) if (eventGroupBucket(g) === filter) for (const l of g) keep.add(l);
  return ls.filter(l => keep.has(l));
}
let linesShown = null; // lines currently rendered in the Líneas / Reales list (so a category tap filters them without reloading)
// Switch sport category in place: only the active pill and the cards list change. No refetch, no rebuild of banner, nav,
// slip or pill bar, so scroll position and all selections stay as they are. Falls back to a full render if the list is not on screen.
function showLineFilter(next) {
  const list = $('#lineList');
  if (!list || !linesShown || !['lineas', 'reales'].includes(tab)) return render();
  lineFilter = next;
  try { localStorage.ltbLineFilter = lineFilter; } catch {}
  const y = window.scrollY, bar = list.previousElementSibling;
  if (bar && bar.classList.contains('line-sports')) bar.querySelectorAll('[data-line-sport]').forEach(b => {
    const on = b.dataset.lineSport === lineFilter;
    b.classList.toggle('on', on); b.classList.toggle('alt', !on); b.setAttribute('aria-selected', String(on));
  });
  // keep the page at least as tall as the viewport while the list is swapped, so a shorter category never clamps the scroll
  const minH = document.documentElement.style.minHeight;
  document.documentElement.style.minHeight = (y + window.innerHeight) + 'px';
  const shown = linesInFilter(linesShown);
  list.innerHTML = shown.length ? marketCards(shown) : '<div class="card">No hay líneas en esta categoría.</div>';
  bindBets(linesShown);
  window.scrollTo({ top: y, left: 0, behavior: 'instant' });
  document.documentElement.style.minHeight = minH;
}
function bindLineFilter() {
  A.querySelectorAll('[data-line-sport]').forEach(b => b.onclick = () => {
    if (b.dataset.lineSport === lineFilter) return;
    showLineFilter(b.dataset.lineSport);
  });
}
function openEditor(card) {
  if (!card) return;
  card.querySelectorAll('.market-admin, .market-edit').forEach(d => { d.open = true; });
  card.scrollIntoView({ block: 'start' });
}
function applyJump() {
  if (jumpTarget == null) return;
  const id = String(jumpTarget); jumpTarget = null;
  const card = [...A.querySelectorAll('[data-card]')].find(el => el.dataset.card.split(',').includes(id));
  if (card) openEditor(card); else flash('No encontré ese partido en Líneas (revisa el filtro de deporte o si ya empezó).');
}
function editMarketForms(group) {
  const forms = group.filter(l => ['open', 'closed'].includes(l.status)).map(l => {
    const key = l.market || 'h2h', n = (typeof lineBetCounts === 'object' && lineBetCounts[l.id]) || 0;
    const hasPt = key === 'spreads' || key === 'totals';
    const rows = l.options.map(o => `<div class="edit-opt"><span class="edit-lab">${esc(o.outcome || o.label)}</span>${hasPt ? `<label class="small">Umbral <input type="number" step="0.5" data-ep="${o.id}" data-ek="${key}" value="${o.point}"${n ? ' disabled title="Ya hay apuestas: el umbral no se puede cambiar"' : ''}></label>` : ''}<label class="small">Cuota <input type="number" step="1" data-eo="${o.id}" value="${o.odds}"></label></div>`).join('');
    const name = key === 'props' ? esc(l.prop_title || 'Prop') : Markets.NAMES[key];
    return `<div class="edit-mkt" data-edit-line="${l.id}"><div><b>${name}</b>${n ? ` <span class="small" style="color:#b06d00">${n} apuesta${n === 1 ? '' : 's'}: conservan su cuota original; solo cambian las cuotas nuevas${hasPt ? ' (umbral bloqueado)' : ''}</span>` : ' <span class="small">sin apuestas todavía</span>'}</div>${rows}<button type="button" class="alt" data-edit-save="${l.id}">Guardar cuotas${hasPt && !n ? ' y umbrales' : ''}</button></div>`;
  }).join('');
  const base = group.find(l => l.home) || group[0], live = group.filter(l => ['open', 'closed'].includes(l.status));
  const src = (live.find(l => l.status === 'open' && (l.market || 'h2h') === 'h2h') || live.find(l => l.status === 'open'));
  const missing = [];
  if (src && base && base.home) {
    if (!live.some(l => l.market === 'spreads')) missing.push(`<div class="edit-mkt edit-add" data-add-box="spreads"><div><b>Hándicap</b> <span class="small">falta: agrégalo aquí</span></div><div class="edit-opt"><label class="small">Umbral ${esc(base.home)} (ej. -0.5)<input type="number" step="0.5" data-am-point></label><label class="small">Cuota ${esc(base.home)}<input type="number" step="1" data-am-a placeholder="-110"></label><label class="small">Cuota ${esc(base.away)}<input type="number" step="1" data-am-b placeholder="-110"></label></div><button type="button" class="alt" data-add-mkt="spreads" data-src="${src.id}" data-home="${esc(base.home)}" data-away="${esc(base.away)}" data-unit="${esc(base.unit || '')}">Agregar hándicap</button></div>`);
    if (!live.some(l => l.market === 'totals')) missing.push(`<div class="edit-mkt edit-add" data-add-box="totals"><div><b>Total</b> <span class="small">falta: agrégalo aquí</span></div><div class="edit-opt"><label class="small">Umbral (ej. 2.5)<input type="number" step="0.5" data-am-point></label><label class="small">Cuota Over<input type="number" step="1" data-am-a placeholder="-110"></label><label class="small">Cuota Under<input type="number" step="1" data-am-b placeholder="-110"></label></div><button type="button" class="alt" data-add-mkt="totals" data-src="${src.id}" data-home="${esc(base.home)}" data-away="${esc(base.away)}" data-unit="${esc(base.unit || '')}">Agregar total</button></div>`);
  }
  const anchorId = (src || live[0] || group[0]).id;
  return `<details class="market-edit"><summary>Editar cuotas y umbrales${missing.length ? ' / agregar mercado' : ''}</summary>${forms}${missing.join('')}<button type="button" class="alt" data-show-all="${anchorId}">Ver todos los mercados guardados (incluye cancelados/ocultos)</button><div class="small" data-all-box="${anchorId}"></div></details>`;
}
// Análisis (API-Football): only on real soccer events. Pure display; never changes bets.
function isRealSoccerLine(l) {
  if (!l || l.kind !== 'real') return false;
  if (l.sport === 'soccer' || /^soccer_/.test(String(l.sport_key || ''))) return true;
  if (l.sport || l.sport_key) return false;
  return /^(LaLiga|Premier League|Champions League|Europa League|UEFA Europa League|Serie A|Bundesliga|MLS|Saudi Pro League|UEFA Nations League|Eliminatorias Mundial \([^)]+\)|Copa del Rey|Coppa Italia|Copa de Alemania \(DFB-Pokal\)|DFB-Pokal|FA Cup)\s*:/.test(String(l.title || ''));
}
const analysisState = new Map(); // lineId -> { open, html } so a re-render keeps an opened panel
const afDate = d => { const t = Date.parse(d); return Number.isFinite(t) ? new Date(t).toLocaleDateString('es-US', { day: '2-digit', month: 'short' }) : ''; };
function fatigueTeamHtml(t) {
  if (!t) return '';
  const f = t.fatigue || {}, c = f.components || {};
  const lvl = f.level || '';
  const comp = (lab, o, fmtV) => `<div class="an-comp"><span>${lab}</span><b>${o && o.score != null ? o.score : '—'}</b><span class="small">${o ? fmtV(o.value) : ''}</span></div>`;
  const inj = (f.injuries || []).map(i => `<li>${esc(i.name)}${i.key ? ' <span class="an-key">titular habitual</span>' : ''} <span class="small">${i.suspended ? 'suspendido' : i.doubtful ? 'duda' : 'lesión'}${i.reason ? ' · ' + esc(i.reason) : ''}</span></li>`).join('');
  const recent = (f.recent || []).map(m => `<li>${esc(afDate(m.date))} · vs ${esc(m.opponent)} (${esc(m.venue)}) ${m.goalsFor ?? '-'}–${m.goalsAgainst ?? '-'}${m.extraTime ? ' <span class="an-et">prórroga</span>' : ''}</li>`).join('');
  const starters = (f.starters || []).slice(0, 11).map(p => `<tr><td>${esc(p.name)}</td><td>${p.minutes7}</td><td>${p.minutes14}</td></tr>`).join('');
  return `<div class="an-team"><div class="an-team-hd">${esc(t.name)}</div>
    <div class="an-index ${lvl}"><span class="an-num">${f.index ?? '—'}</span><span class="an-lvl">${lvl ? 'cansancio ' + esc(lvl) : 'sin datos suficientes'}</span></div>
    <div class="an-bar"><span style="width:${Math.max(0, Math.min(100, f.index || 0))}%"></span></div>
    <div class="an-comps">
      ${comp('Minutos titulares 7 días', c.minutes7, v => v + ' min prom.')}
      ${comp('Minutos titulares 14 días', c.minutes14, v => v + ' min prom.')}
      ${comp('Partidos en 14 días', c.matches14, v => String(v))}
      ${comp('Descanso', c.rest, v => v == null ? 'sin datos' : v + ' días')}
      ${comp('Prórroga último partido', c.extraTime, v => v ? 'sí' : 'no')}
    </div>
    <div class="an-box"><b>Partidos seguidos:</b> ${f.consecutive ?? 0} · <b>Últimos 7 días:</b> ${f.matches7 ?? 0}</div>
    <div class="an-box"><b>Lesionados / suspendidos (${f.injuryCount ?? 0}${f.doubtfulCount ? `, ${f.doubtfulCount} en duda` : ''}):</b> titulares habituales afectados: <b>${f.keyOutCount ?? 0}</b>${inj ? `<ul>${inj}</ul>` : '<div class="small">Ninguno reportado.</div>'}</div>
    ${recent ? `<div class="an-box"><b>Últimos partidos</b><ul>${recent}</ul></div>` : ''}
    ${starters ? `<details class="an-starters"><summary>Minutos de titulares habituales</summary><table><tr><th>Jugador</th><th>7 días</th><th>14 días</th></tr>${starters}</table></details>` : ''}
  </div>`;
}
function analysisHtml(d) {
  if (!d) return '';
  if (!d.available) return `<div class="an-msg">${esc(d.message || 'Análisis no disponible.')}</div>`;
  const q = d.quota || {};
  return `<div class="an-grid">${fatigueTeamHtml(d.teams && d.teams.home)}${fatigueTeamHtml(d.teams && d.teams.away)}</div>
    ${(d.notices || []).length ? `<div class="an-notes small">${d.notices.map(n => '⚠ ' + esc(n)).join('<br>')}</div>` : ''}
    <div class="small an-foot">${esc(d.formula || '')}<br>Fuente: API-Football${d.match && d.match.fixtureId ? ` · partido #${esc(d.match.fixtureId)}` : ''}${q.remaining != null ? ` · consultas restantes hoy: ${q.remaining}${q.limit ? '/' + q.limit : ''}` : ''}${d.requestsUsed ? ` · consultas usadas ahora: ${d.requestsUsed}` : ''}. Solo informativo; no cambia cuotas ni apuestas.</div>`;
}
async function loadAnalysis(det, force = false) {
  const id = Number(det.dataset.analysis), panel = det.querySelector('[data-analysis-body]');
  if (!panel) return;
  const st = analysisState.get(id);
  if (st && st.html && !force) { panel.innerHTML = st.html; return; }
  panel.innerHTML = '<div class="small">Cargando análisis…</div>';
  try {
    const d = await api('/analysis/' + id);
    if (!det.isConnected) det = [...document.querySelectorAll('details.analysis-box')].find(x => Number(x.dataset.analysis) === id) || det;
    panel = det.querySelector('[data-analysis-body]') || panel;
    const html = analysisHtml(d) + (d.available ? '<button type="button" class="alt an-refresh" data-analysis-refresh>Actualizar</button>' : '');
    analysisState.set(id, { open: det.open, html });
    panel.innerHTML = html;
  } catch (e) { panel.innerHTML = `<div class="an-msg">${esc(e.message)}</div>`; }
  bindAnalysisRefresh(det);
}
function bindAnalysisRefresh(det) {
  const b = det.querySelector('[data-analysis-refresh]');
  if (b) b.onclick = () => loadAnalysis(det, true);
}
// <details> "toggle" does not bubble; listen in the capture phase once, so no per-render binding is needed.
if (typeof document !== 'undefined') document.addEventListener('toggle', e => {
  const det = e.target;
  if (!det || !det.matches || !det.matches('details.analysis-box')) return;
  const id = Number(det.dataset.analysis), cur = analysisState.get(id) || {};
  analysisState.set(id, { ...cur, open: det.open });
  if (det.open) loadAnalysis(det);
}, true);
// Alternate lines: the server sends a ladder (l.alt) of precomputed steps; the server re-prices at bet time and rejects other odds.
let altShift = {}; // lineId -> shift of the adjusted line currently shown (0/absent = API line)
function altEff(l, o) {
  const k = altShift[l.id] || 0; if (!k || !l.alt) return o;
  const e = (l.alt.steps.find(s => s.shift === k) || {}).odds?.[o.id];
  return e ? { ...o, point: e.point, odds: e.odds, _adj: true } : o;
}
function stepHead(l, name, extra, paused) {
  const head = `<span class="market-head">${name}${extra}`;
  if (!l || !l.alt || l.status !== 'open' || paused || l.alt.steps.length < 2) return head + '</span>';
  const k = altShift[l.id] || 0, mn = l.alt.steps[0].shift, mx = l.alt.steps[l.alt.steps.length - 1].shift;
  return `${head}<span class="alt-step"><button type="button" class="alt-b" data-step="${l.id}" data-d="-1" aria-label="${name}: bajar línea"${k <= mn ? ' disabled' : ''}>−</button><button type="button" class="alt-b" data-step="${l.id}" data-d="1" aria-label="${name}: subir línea"${k >= mx ? ' disabled' : ''}>+</button></span>${k ? '<span class="alt-tag" title="La línea original del casino es otra; la cuota se recalcula">línea ajustada</span>' : ''}</span>`;
}
// Opción B (dic 17): color por deporte en las tarjetas de partidos. Solo presentación.
const SPORT_LOOK = {
  all: ['🌎', 'Todos'], basketball: ['🏀', 'NBA'], soccer: ['⚽', 'Fútbol'], baseball: ['⚾', 'MLB'], football: ['🏈', 'NFL'], hockey: ['🏒', 'NHL'],
  mma: ['🥊', 'UFC'], tennis: ['🎾', 'Tenis'], locales: ['🎟️', 'Locales'], other: ['🏆', 'Otros'],
};
function sportLook(l) {
  if (!l || l.kind !== 'real') return 'locales';
  const s = String(l.sport || ''), k = String(l.sport_key || ''), t = String(l.title || '');
  if (s === 'soccer' || /^soccer_/.test(k)) return 'soccer';
  if (s === 'mma' || /^(mma|boxing)_/.test(k)) return 'mma';
  if (s === 'hockey' || /^icehockey_/.test(k)) return 'hockey';
  if (s === 'basketball' || /^basketball_/.test(k)) return 'basketball';
  if (s === 'baseball' || /^baseball_/.test(k)) return 'baseball';
  if (/^americanfootball_/.test(k) || /^(NFL|NCAAF)\b/.test(t)) return 'football';
  if (/^tennis_/.test(k) || /^(ATP|WTA)\b/.test(t)) return 'tennis';
  return 'other';
}
function sportPill(l) {
  const look = sportLook(l), [icon, label] = SPORT_LOOK[look];
  const league = String(l.title || '').includes(':') ? String(l.title).split(':')[0].trim() : '';
  const text = l.kind === 'real' && league && league.length <= 22 ? league : label;
  return `<span class="pill pill-sport">${icon} ${esc(text)}</span>`;
}
// data-sg keeps the class list ("odds on") intact for existing checks.
function oddsSign(o) { return Number(o) > 0 ? ' data-sg="pos"' : Number(o) < 0 ? ' data-sg="neg"' : ''; }
function marketCards(ls) {
  return linesByEvent(ls).map(group => {
    const base = group.find(l => l.home) || group[0];
    const props = group.filter(l => l.market === 'props');
    const by = Object.fromEntries(group.filter(l => l.market !== 'props').map(l => [l.market || 'h2h', l]));
    const winner = by.h2h;
    const teams = base.home ? displayTeams(base.home, base.away) : (winner?.options || []).filter(o => !['Draw','Empate'].includes(o.outcome || o.label)).map(o => o.outcome || o.label);
    const started = group.some(l => l.started || (l.starts && Date.now() >= Date.parse(l.starts)));
    const paused = group.some(l => l.paused) || started;
    const cell = (l, o) => {
      if (!l || !o) return '<span class="market-unavailable" aria-label="No disponible" title="Sin cuota disponible">—</span>';
      o = altEff(l, o);
      const on = boleto.some(b => b.id === o.id), key = l.market || 'h2h';
      const content = `${key !== 'h2h' ? `<span class="market-point">${esc(Markets.threshold(key, o))}</span>` : ''}<span class="odds-n">${od(o.odds)}</span>`;
      return l.status === 'open' && !paused ? `<button type="button" class="odds ${on ? 'on' : ''}"${oddsSign(o.odds)} data-add="${o.id}" aria-pressed="${on}" aria-label="${esc(o.label)} ${od(o.odds)}">${content}</button>` : `<div class="odds off"${oddsSign(o.odds)} aria-label="${started ? 'Partido empezado' : paused ? 'Pausada' : 'Cerrada'}">${content}</div>`;
    };
    // Local: solo si la línea tiene `home` guardado; el nombre va dentro del recuadro y la insignia debajo, sin taparlo.
    const teamCell = name => base.home && name === base.home
      ? `<div class="event-team home-team"><span class="tn">${esc(name)}</span><span class="loc-badge">🏠 LOCAL</span></div>`
      : `<div class="event-team"><span class="tn">${esc(name)}</span></div>`;
    const row = (name, i) => // totals stay Over top / Under bottom, independent of team rows
       `${teamCell(name)}${cell(by.spreads, by.spreads?.options.find(o => o.outcome === name))}${cell(by.totals, by.totals?.options.find(o => o.outcome === (i === 0 ? 'Over' : 'Under')))}${cell(winner, winner?.options.find(o => (o.outcome || o.label) === name))}`;
    const draw = winner?.options.find(o => ['Draw','Empate'].includes(o.outcome || o.label));
    const hiddenWarn = me?.is_admin ? ['spreads', 'totals'].filter(k => by[k] && !(k === 'totals' ? ['Over', 'Under'].every(n => by[k].options.some(o => o.outcome === n)) : teams.every(n => by[k].options.some(o => o.outcome === n)))).map(k => Markets.NAMES[k]) : [];
    const groupOpen = group.some(l => ['open', 'closed'].includes(l.status)) && !paused && group.some(l => l.status === 'open');
    const look = sportLook(base);
    const pills = `<div class="pills">${sportPill(base)}<span class="pill pill-kind">${base.kind === 'real' ? '● Real' : 'Local'}</span>${groupOpen ? '<span class="pill pill-open">Abierto</span>' : `<span class="pill pill-closed">${started ? '🔒 ' : paused && !group.every(l => l.status !== 'open') ? '⏸ ' : ''}Cerrado</span>`}</div>`;
    return `<div class="card line sp-${look}${groupOpen ? '' : ' is-closed'}" data-card="${group.map(l => l.id).join(',')}"><div class="line-hd"><h2>${esc(vsTitle(base.title, base.home, base.away))}</h2>${pills}${me?.is_admin ? `<button type="button" class="alt edit-open" data-edit-open="${(winner || base).id}">✏️ Editar mercados</button>` : ''}${started ? '<div class="lock-pill started-lock">🔒 Partido empezado · apuestas cerradas</div>' : paused ? '<div class="pause-pill">⏸ Apuestas pausadas</div>' : ''}</div>
      <div class="event-market-grid"><span class="market-head">Equipo</span>${stepHead(by.spreads, 'Hándicap', '', paused)}${stepHead(by.totals, 'Total', base.unit ? '<br>' + esc(base.unit) : '', paused)}<span class="market-head">Ganador</span>
      ${teams.map(row).join('')}${draw ? `<span class="event-team">Empate</span><span></span><span></span>${cell(winner, draw)}` : ''}</div>
      <div class="event-date small">${base.starts ? esc(new Date(base.starts).toLocaleString('es-US')) + ' (hora de tu dispositivo)' + (started ? '' : ' · se cierra al empezar') : 'Fecha no indicada · sin cierre automático'}</div>
      ${me?.is_admin && isRealSoccerLine(base) ? `<details class="analysis-box" data-analysis="${base.id}"${analysisState.get(base.id)?.open ? ' open' : ''}><summary>📊 Análisis</summary><div class="analysis-body" data-analysis-body="${base.id}">${analysisState.get(base.id)?.html || '<div class="small">Abre para cargar el análisis (API-Football).</div>'}</div></details>` : ''}
      ${props.length ? (() => {
        const hasOu = props.some(pl => isPropOu(pl.options));
        const propCell = (pl, o, pointLab) => {
          if (!o) return '<span class="market-unavailable" aria-label="No disponible">—</span>';
          const on = boleto.some(b => b.id === o.id);
          const popen = pl.status === 'open' && !paused;
          const top = pointLab ? `<span class="market-point">${esc(pointLab)}</span>` : (isPropOu(pl.options) ? '' : `<span class="market-point">${esc(o.outcome || o.label)}</span>`);
          const content = `${top}<span class="odds-n">${od(o.odds)}</span>`;
          return popen
            ? `<button type="button" class="odds ${on ? 'on' : ''}"${oddsSign(o.odds)} data-add="${o.id}" aria-pressed="${on}" aria-label="${esc(o.label)} ${od(o.odds)}">${content}</button>`
            : `<div class="odds off"${oddsSign(o.odds)} aria-label="${started ? 'Partido empezado' : paused ? 'Pausada' : 'Cerrada'}">${content}</div>`;
        };
        const rows = props.map(pl => {
          const parts = propTitleParts(pl.prop_title || 'Prop');
          if (isPropOu(pl.options)) {
            const over = pl.options.find(o => (o.outcome || o.label) === 'Over');
            const under = pl.options.find(o => (o.outcome || o.label) === 'Under');
            const line = (typeof over?.point === 'number' && Number.isFinite(over.point) ? over.point : null)
              ?? (typeof under?.point === 'number' && Number.isFinite(under.point) ? under.point : null)
              ?? (parts.line != null ? Number(parts.line) : null);
            const left = line != null && parts.line != null ? parts.name : (pl.prop_title || 'Prop');
            const oLab = line != null ? `O ${line}` : 'Over';
            const uLab = line != null ? `U ${line}` : 'Under';
            return `<div class="prop-row"><div class="prop-name" title="${esc(pl.prop_title || '')}">${esc(left)}</div>${propCell(pl, over, oLab)}${propCell(pl, under, uLab)}</div>`;
          }
          return `<div class="prop-row prop-row-x"><div class="prop-name" title="${esc(pl.prop_title || '')}">${esc(pl.prop_title || 'Prop')}</div><div class="prop-x">${pl.options.map(o => propCell(pl, o, o.outcome || o.label)).join('')}</div></div>`;
        }).join('');
        return `<details class="event-props"><summary>Más mercados (${props.length})</summary><div class="prop-board">${hasOu ? '<div class="prop-board-hd"><span></span><span>OVER</span><span>UNDER</span></div>' : ''}${rows}</div></details>`;
      })() : ''}
      ${hiddenWarn.length ? `<div class="market-note small" style="color:#fbbf24">⚠ ${hiddenWarn.join(' y ')} existe pero los nombres de sus opciones no coinciden con los equipos, por eso se ve «—». Toca «✏️ Editar mercados» para verlo y corregirlo o cancelarlo.</div>` : ''}
      ${(!by.spreads || !by.totals || !winner) ? '<div class="market-note small">— = mercado sin cuota (no cargado)</div>' : ''}
      ${me?.is_admin ? `<details class="market-admin"><summary>Configurar mercados</summary>${editMarketForms(group)}<button type="button" class="alt" data-market-config="${(winner || base).id}">Agregar hándicap / total / prop</button>${group.some(l => ['open','closed'].includes(l.status)) ? `<button type="button" class="alt" data-pause="${(winner || base).id}" data-paused="${group.some(l => l.paused) ? 1 : 0}"${started && group.some(l => l.paused) ? ' disabled title="El partido ya empezó: cambia la hora de inicio para reabrir"' : ''}>${group.some(l => l.paused) ? '▶ Reactivar apuestas' : '⏸ Pausar apuestas'}</button>` : ''}<label class="small">Inicio (hora de tu dispositivo): <input type="datetime-local" data-start-in="${(winner || base).id}" value="${base.starts ? toLocalInput(base.starts) : ''}"></label><button type="button" class="alt" data-start="${(winner || base).id}">Guardar inicio</button>${started ? '<div class="small">El partido ya empezó: solo se reabre si guardas una hora de inicio futura. Puedes liquidar normalmente.</div>' : ''}<label class="small">Deporte: <select data-sport="${(winner || base).id}">${[['','Sin especificar'],['soccer','Fútbol'],['hockey','Hockey'],['baseball','Béisbol'],['basketball','Baloncesto'],['mma','MMA'],['other','Otro']].map(([k,n]) => `<option value="${k}"${(base.sport || '') === k ? ' selected' : ''}>${n}</option>`).join('')}</select></label><div class="small">${group.filter(l => l.bookmaker).map(l => `${Markets.NAMES[l.market]}: ${esc(l.bookmaker)}`).join(' · ')}</div></details>` : ''}</div>`;
  }).join('');
}
function lineCard(l) {
  const started = l.started || (l.starts && Date.now() >= Date.parse(l.starts));
  const open = l.status === 'open' && !l.paused && !started;
  const rows = l.options.map(o => {
    const on = boleto.some(b => b.id === o.id);
    const lab = `<div class="line-lab" title="${esc(o.label)}">${esc(o.label)}</div>`;
    const cell = open
      ? `<button type="button" class="odds ${on ? 'on' : ''}" data-add="${o.id}" aria-pressed="${on ? 'true' : 'false'}"><span class="odds-n">${od(o.odds)}</span></button>`
      : `<div class="odds off"><span class="odds-n">${od(o.odds)}</span></div>`;
    return `<div class="line-row">${lab}${cell}</div>`;
  }).join('');
  return `<div class="card line"><div class="line-hd"><h2>${esc(vsTitle(l.title, l.home, l.away))}</h2><div class="small">${l.kind === 'real' ? 'Real · ' : ''}${open ? 'Abierta' : started ? '🔒 Partido empezado' : 'Cerrada'}${l.starts ? ' · ' + new Date(l.starts).toLocaleString('es-US') : ''}</div></div><div class="line-grid">${rows}</div>${!l.market ? `<div class="small">Esta línea antigua solo tiene Ganador. Hándicap y Total necesitan sus umbrales y cuotas.</div>${me?.is_admin && open ? `<button type="button" class="alt" data-market-config="${l.id}">Agregar hándicap / total</button>` : ''}` : ''}</div>`;
}
function slipQuote(b) { const ev = {}; for (const x of b) if (x.event) ev[x.event] = x.lines || []; return Sgp.quote(b, ev); }
function slipLabel(b) { return ['spreads', 'totals'].includes(b.market) && b.point != null ? `${b.label} ${Markets.threshold(b.market, b)}` : b.label; }
// 81+ tier: positive odds (+100 or better) AND stake >= 50,000, judged on the amount typed in the bar.
function topTierState(american) { return { oddsOk: Number(american) > 0, stakeOk: Number(boletoStake) >= 50000 }; }
function rankSlipNotice(american) {
  if (!me || me.points == null || me.points < 21) return '';
  if (me.points >= 81) {
    const t = topTierState(american);
    return t.oddsOk && t.stakeOk
      ? '<div class="slip-rank ok">Esta apuesta califica para el ranking (+3 pts)</div>'
      : `<div class="slip-rank no">Esta apuesta no suma puntos al ranking: desde 81 puntos la cuota debe ser positiva (+100 o más) y la apuesta de 50,000 o más${!t.oddsOk ? ' (la cuota no es positiva)' : ' (el monto es menor a 50,000)'}</div>`;
  }
  const ok = Number(american) >= -150;
  return ok
    ? '<div class="slip-rank ok">Esta apuesta califica para el ranking (+3 pts)</div>'
    : '<div class="slip-rank no">Esta apuesta no suma puntos al ranking: desde 21 puntos la cuota debe ser -150 o mejor</div>';
}
function boletoCard() {
  if (!boleto.length) return '<div class="card slip empty help"><span class="help-i" aria-hidden="true">👆</span><div class="small"><b>Toca una cuota</b> para marcarla en azul. Abajo verás la cuota y cuánto pagaría.</div></div>';
  const n = boleto.length, q = n > 1 ? slipQuote(boleto) : {}, d = q.dec || boleto.reduce((m, b) => m * dec(b.odds), 1);
  const kind = n === 1 ? 'Simple' : 'Parlay';
  return `<div class="card slip"><h2>🎟️ Boleto · ${kind} (${n}/15)</h2><div class="slip-list">${boleto.map(b => `<div class="slip-row"><span class="small">${esc(vsTitle(b.title, b.home, b.away))}: <b>${esc(slipLabel(b))} ${od(b.odds)}</b>${b.adj ? ' <span class="alt-tag">línea ajustada</span>' : ''}</span><button type="button" class="alt slip-x" data-rm="${b.id}" aria-label="Quitar">✕</button></div>`).join('')}</div>
  <div class="slip-meta">${n === 1 ? 'Cuota' : 'Cuota combinada'} <b>${od(toAm(d))}</b></div>${rankSlipNotice(toAm(d))}${q.error ? `<div class="slip-warn" style="border:2px solid #d33;background:#fde8e8;color:#600;padding:8px;border-radius:8px;font-weight:600">⛔ ${esc(q.error)}</div>` : ''}
  <div class="small">Monto y botón Apostar en la barra de abajo.</div>${betBar(n, toAm(d), q.error)}</div>`;
}
const BET_DEFAULT = '5000';
// Monto input shows thousands separators (5,000); boletoStake keeps plain digits.
const stakeShow = v => String(v ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function rankBarNotice(american) {
  if (!me || me.points == null || me.points < 21) return '';
  if (me.points >= 81) {
    const t = topTierState(american);
    return t.oddsOk && t.stakeOk
      ? '<div class="bb-rank ok">✓ Califica para el ranking (+3 pts)</div>'
      : `<div class="bb-rank no">⚠ No suma al ranking: desde 81 pts la cuota debe ser positiva (+100 o más) y la apuesta de 50,000 o más${!t.oddsOk ? ' — la cuota no es positiva' : ' — el monto es menor a 50,000'}</div>`;
  }
  return Number(american) >= -150
    ? '<div class="bb-rank ok">✓ Califica para el ranking (+3 pts)</div>'
    : '<div class="bb-rank no">⚠ No suma al ranking: desde 21 pts la cuota debe ser -150 o mejor</div>';
}
// Floating bet bar: fixed at the bottom while there are selections. Holds the stake, payout and Apostar.
function betBar(n, am, err) {
  return `<div class="betbar" id="betbar" data-am="${am}" role="region" aria-label="Boleto rápido"><div class="bb-top"><span class="bb-kind">${n === 1 ? 'Simple' : 'Parlay'} · ${n} ${n === 1 ? 'selección' : 'selecciones'}</span><span class="bb-odds" id="bbodds">${od(am)}</span><button type="button" class="alt bb-clr" id="pclr" aria-label="Vaciar boleto">Vaciar</button></div>${err ? `<div class="bb-rank no">⛔ ${esc(err)}</div>` : rankBarNotice(am)}
  <div class="bb-row"><label class="bb-stake"><span>Monto</span><input type="text" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" enterkeyhint="done" placeholder="5,000" id="ps" value="${esc(stakeShow(boletoStake))}"></label><div class="bb-pay"><span>Pagaría</span><b id="pw">—</b></div><button type="button" class="bb-go" id="pgo">Apostar</button></div></div>`;
}
function bindBets(ls = []) {
  A.querySelectorAll('[data-sport]').forEach(sel => sel.onchange = async () => { try { const r = await api(`/admin/lines/${sel.dataset.sport}/sport`, { sport: sel.value }); if (r.error) throw new Error(r.error); render(); } catch (e) { flash(e.message); } });
  A.querySelectorAll('[data-pause]').forEach(b => b.onclick = async () => { const p = b.dataset.paused !== '1';
    if (!confirm(p ? '¿Pausar las apuestas de este partido? Nadie podrá apostar hasta que lo reactives. Las apuestas ya hechas no cambian.' : '¿Reactivar las apuestas de este partido?')) return;
    try { const r = await api(`/admin/lines/${b.dataset.pause}/pause`, { paused: p }); if (r.error) throw new Error(r.error); render(); } catch (e) { flash(e.message); } });
  A.querySelectorAll('[data-start]').forEach(b => b.onclick = async () => { const v = A.querySelector(`[data-start-in="${b.dataset.start}"]`).value;
    if (!confirm(v ? `¿Guardar inicio ${new Date(v).toLocaleString('es-US')} (hora de tu dispositivo)? Las apuestas nuevas se cerrarán a esa hora.` : '¿Quitar la hora de inicio? El partido quedará sin cierre automático.')) return;
    try { const r = await api(`/admin/lines/${b.dataset.start}/start`, { starts: v ? new Date(v).toISOString() : null }); if (r.error) throw new Error(r.error); render(); } catch (e) { flash(e.message); } });
  A.querySelectorAll('[data-ep]').forEach(inp => inp.oninput = () => {
    const box = inp.closest('[data-edit-line]'), all = [...box.querySelectorAll('[data-ep]')], v = inp.value;
    if (all.length === 2 && v !== '' && Number.isFinite(Number(v))) { const other = all.find(x => x !== inp); other.value = inp.dataset.ek === 'totals' ? v : String(-Number(v) || 0); }
  });
  A.querySelectorAll('[data-edit-save]').forEach(b => b.onclick = async () => {
    const id = b.dataset.editSave, box = A.querySelector(`[data-edit-line="${id}"]`);
    const options = [...box.querySelectorAll('[data-eo]')].map(i => { const oid = Number(i.dataset.eo), p = box.querySelector(`[data-ep="${oid}"]`); const o = { id: oid, odds: Number(i.value) }; if (p) o.point = Number(p.value); return o; });
    if (options.some(o => !Number.isInteger(o.odds) || Math.abs(o.odds) < 100)) return flash('Cuotas americanas enteras: -110, +150… (mínimo 100 en valor absoluto)');
    if (!confirm('¿Guardar estas cuotas/umbrales? Las apuestas ya hechas conservan su cuota original; solo cambian las nuevas.')) return;
    try { const r = await api(`/admin/lines/${id}/edit`, { options }); if (r.error) throw new Error(r.error); flash(r.changed === false ? 'Sin cambios' : 'Mercado actualizado'); const y = window.scrollY; await render(); window.scroll(0, y); } catch (e) { flash(e.message); }
  });
  A.querySelectorAll('[data-edit-open]').forEach(b => b.onclick = () => { const card = b.closest('.line'); openEditor(card); });
  A.querySelectorAll('[data-show-all]').forEach(b => b.onclick = async () => {
    const box = A.querySelector(`[data-all-box="${b.dataset.showAll}"]`);
    try {
      const rows = await api(`/admin/lines/${b.dataset.showAll}/event-lines`);
      const st = { open: 'abierta', closed: 'cerrada', settled: 'liquidada', cancelled: 'cancelada', pushed: 'push' };
      box.innerHTML = rows.map(r => `<div class="edit-mkt">#${r.id} · <b>${esc(Markets.NAMES[r.market] || r.market)}${r.prop_title ? ' · ' + esc(r.prop_title) : ''}</b> · ${st[r.status] || esc(r.status)} · ${r.bets} apuesta${r.bets === 1 ? '' : 's'}<br>${r.options.map(o => `${esc(o.outcome || o.label)}${o.point != null && r.market !== 'h2h' ? ' ' + o.point : ''} (${od(o.odds)})`).join(' · ')}${['open', 'closed'].includes(r.status) ? '' : ' <i>(oculta en la tabla)</i>'}</div>`).join('') || 'Sin mercados.';
    } catch (e) { flash(e.message); }
  });
  A.querySelectorAll('[data-add-mkt]').forEach(b => b.onclick = async () => {
    const box = b.closest('[data-add-box]'), market = b.dataset.addMkt, v = s => box.querySelector(s).value.trim();
    if (!v('[data-am-point]') || !v('[data-am-a]') || !v('[data-am-b]')) return flash('Escribe el umbral y las dos cuotas');
    const point = Number(v('[data-am-point]')), a = Number(v('[data-am-a]')), bb = Number(v('[data-am-b]'));
    if (!Number.isFinite(point) || !Number.isInteger(a) || !Number.isInteger(bb)) return flash('Umbral numérico y cuotas americanas enteras (-110, +150)');
    const home = b.dataset.home, away = b.dataset.away;
    const options = market === 'spreads' ? [{ label: home, point, odds: a }, { label: away, point: -point, odds: bb }] : [{ label: 'Over', point, odds: a }, { label: 'Under', point, odds: bb }];
    try { const r = await api(`/admin/lines/${b.dataset.src}/markets`, { home, away, unit: b.dataset.unit, market, options }); if (r.error) throw new Error(r.error); flash(market === 'spreads' ? 'Hándicap agregado' : 'Total agregado'); const y = window.scrollY; await render(); window.scroll(0, y); } catch (e) { flash(e.message); }
  });
  A.querySelectorAll('[data-market-config]').forEach(b => b.onclick = () => { marketTarget = Number(b.dataset.marketConfig); tab = 'admin'; render(); });
  // Plain number from the Monto box (commas/spaces stripped) — used for payout and Apostar.
  const stakeDigits = v => String(v ?? '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
  const groupDigits = d => d.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  // 81+ tier depends on the stake: refresh the bar's ranking notice while typing the amount.
  const refreshRankNotice = () => {
    if (typeof me === 'undefined' || !me || me.points == null || me.points < 81) return;
    const bar = $('#betbar'); if (!bar) return;
    const old = bar.querySelector('.bb-rank'); if (!old) return;
    const tmp = document.createElement('div'); tmp.innerHTML = rankBarNotice(Number(bar.dataset.am));
    if (tmp.firstElementChild) old.replaceWith(tmp.firstElementChild);
  };
  const payoutHint = () => {
    const el = $('#pw'); if (!el || !boleto.length) return;
    const s = Number(stakeDigits($('#ps')?.value));
    const mult = (boleto.length > 1 && slipQuote(boleto).dec) || boleto.reduce((m, b) => m * dec(b.odds), 1);
    el.textContent = s > 0 ? '$' + fmt(Math.floor(s * mult)) : 'Escribe un monto';
  };
  // Keep fixture DOM intact. Only the slip and blue selection classes change.
  // Anchor correction compensates slip height changes (not a stale scrollY).
  const refreshSlip = anchor => {
    const before = anchor && anchor.getBoundingClientRect().top;
    const stake = $('#ps'); if (stake) boletoStake = stakeDigits(stake.value);
    const slip = A.querySelector('.slip');
    if (slip) slip.outerHTML = boletoCard();
    A.querySelectorAll('[data-add]').forEach(b => {
      const on = boleto.some(x => x.id === Number(b.dataset.add));
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    });
    bindBets(ls);
    if (anchor && anchor.isConnected) {
      const delta = anchor.getBoundingClientRect().top - before;
      if (delta) window.scrollBy({ top: delta, left: 0, behavior: 'instant' });
    }
  };
  const visibleFixture = () => [...A.querySelectorAll('.line')].find(el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight; });
  A.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { const id = Number(b.dataset.add), i = boleto.findIndex(x => x.id === id);
    if (i >= 0) boleto.splice(i, 1); else { const l = ls.find(l => l.options.some(o => o.id === id)), o = l && l.options.find(o => o.id === id);
      if (!l || !o) return; const e = typeof altEff === 'function' ? altEff(l, o) : o, next = boleto.filter(x => x.line !== l.id); if (next.length >= 15) return flash('Máximo 15 selecciones'); next.push({ id, option: id, line: l.id, event: l.event_id ? l.kind + ':' + l.event_id : null, market: l.market, home: l.home, away: l.away, outcome: o.outcome, point: e.point, adj: !!e._adj, title: l.title, label: o.label, odds: e.odds, lines: l.event_id ? ls.filter(x => x.event_id === l.event_id && x.kind === l.kind).map(x => ({ market: x.market, home: x.home, away: x.away, sport: x.sport, options: x.options.map(y => ({ label: y.label, odds: y.odds, point: y.point, outcome: y.outcome })) })) : [] }); const q = slipQuote(next); if (q.error) return flash(q.error); boleto = next; } refreshSlip(b); });
  A.querySelectorAll('[data-step]').forEach(b => b.onclick = () => {
    const lid = Number(b.dataset.step), l = ls.find(x => x.id === lid); if (!l || !l.alt) return;
    const nk = (altShift[lid] || 0) + Number(b.dataset.d), st = l.alt.steps.find(x => x.shift === nk); if (!st) return;
    const next = boleto.map(x => { if (x.line !== lid) return x; const o = l.options.find(y => y.id === x.id), e = nk ? st.odds[x.id] : o; return o && e ? { ...x, point: e.point, odds: e.odds, adj: nk !== 0 } : x; });
    if (next.length > 1) { const q = slipQuote(next); if (q.error) return flash(q.error); }
    if (nk) altShift[lid] = nk; else delete altShift[lid]; boleto = next;
    const card = b.closest('.line'), ids = (card?.dataset.card || '').split(',').map(Number), tmp = document.createElement('div');
    if (!card) return; tmp.innerHTML = marketCards(ls.filter(x => ids.includes(x.id))); const fresh = tmp.firstElementChild; card.replaceWith(fresh); refreshSlip(fresh);
  });
  A.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { const anchor = visibleFixture(); boleto = boleto.filter(x => x.id !== Number(b.dataset.rm)); refreshSlip(anchor); });
  if ($('#pclr')) $('#pclr').onclick = () => { const anchor = visibleFixture(); boleto = []; refreshSlip(anchor); };
  if ($('#ps')) $('#ps').oninput = () => { const el = $('#ps'), raw = String(el.value ?? '');
    // keep the caret in front of the same digit after regrouping
    const pos = typeof el.selectionStart === 'number' ? el.selectionStart : raw.length, right = raw.slice(pos).replace(/\D/g, '').length;
    boletoStake = stakeDigits(raw); const shown = groupDigits(boletoStake);
    if (shown !== raw) { el.value = shown; let i = shown.length, k = 0; while (i > 0 && k < right) { i--; if (/\d/.test(shown[i])) k++; }
      try { if (el.setSelectionRange) el.setSelectionRange(i, i); } catch {} }
    payoutHint(); refreshRankNotice(); };
  payoutHint();
  if ($('#pgo')) $('#pgo').onclick = async () => {
    const go = $('#pgo'); if (go.disabled) return;
    try {
      const stake = Number(stakeDigits($('#ps').value));
      if (!boleto.length) return flash('Selecciona al menos una cuota');
      if (!(stake > 0)) return flash('Escribe un monto');
      go.disabled = true;
      const adjB = boleto.filter(b => b.adj);
      if (boleto.length === 1) await api('/bet', { optionId: boleto[0].id, stake, ...(adjB.length ? { point: boleto[0].point, odds: boleto[0].odds } : {}) });
      else await api('/parlay', { optionIds: boleto.map(b => b.id), stake, ...(adjB.length ? { points: Object.fromEntries(adjB.map(b => [b.id, b.point])), odds: Object.fromEntries(adjB.map(b => [b.id, b.odds])) } : {}) });
      altShift = {}; boleto = []; boletoStake = BET_DEFAULT; tab = 'mias'; render();
    } catch (e) { go.disabled = false; flash(e.message); }
  };
}
async function adminView(B) {
  const ls = await api('/lines'); adjOpenCounts = await api('/admin/adjusted-open').catch(() => ({}));
  const inv = await api('/admin/invites').catch(() => []); const us = await api('/admin/users').catch(() => []); const tps = await api('/admin/topups').catch(() => []); const bankCard = await adminBankCard().catch(() => '');
  const oddsKey = await api('/admin/odds-key').catch(() => ({ configured: false }));
  const oddsSettle = await api('/admin/odds-settle').catch(() => ({ enabled: true }));
  B.innerHTML = bankCard + oddsAdminCard(oddsKey, oddsSettle) + `<div class="card"><h2>Nueva línea ficticia</h2><input id="t" placeholder="Ej: Hoy Ángel come espaguetis">
  <div id="opts"></div><button class="alt" id="add">+ Opción</button><button id="create">Crear línea</button></div>
  <div class="card"><h2>Nuevo evento con mercados</h2><p class="small">Opciones independientes; no se generan cuotas. Solo umbrales enteros o medios (sin líneas asiáticas divididas). Liquidación manual por mercado.</p>
    <input id="et" placeholder="Título del evento"><input id="eh" placeholder="Equipo local (arriba)"><input id="ea" placeholder="Equipo visitante (abajo)">
    <label class="small">Inicio del partido (hora de tu dispositivo; las apuestas se cierran a esa hora): <input id="estart" type="datetime-local"></label>
    <select id="esport"><option value="">Deporte sin especificar</option><option value="soccer">Fútbol</option><option value="hockey">Hockey</option><option value="baseball">Béisbol</option><option value="basketball">Baloncesto</option><option value="mma">MMA</option><option value="other">Otro</option></select><select id="eu"><option value="">Unidad sin especificar</option><option value="goles">Goles</option><option value="puntos">Puntos</option><option value="carreras">Carreras</option></select>
    <label><input type="checkbox" id="emh"> Ganador</label><div class="row"><input id="eho" placeholder="Cuota local"><input id="eao" placeholder="Cuota visitante"><input id="edo" placeholder="Cuota empate (opcional)"></div>
    <label><input type="checkbox" id="ems"> Hándicap</label><div class="row"><input id="eso" placeholder="Cuota local"><input id="esp" placeholder="Umbral local (ej. -0.5)"><input id="esao" placeholder="Cuota visitante"></div><p class="small">Visitante: umbral opuesto al local.</p>
    <label><input type="checkbox" id="emt"> Total</label><div class="row"><input id="etp" placeholder="Umbral total"><input id="eto" placeholder="Cuota Over"><input id="etuo" placeholder="Cuota Under"></div><button id="eventCreate">Crear evento</button></div>
  <div class="card"><h2>Agregar mercados a un evento existente</h2><p class="small">Hándicap, Total o Prop (bateadores, strikeouts, etc.) del mismo partido. No se cambian las apuestas existentes.</p>
  <select id="existingEvent">${ls.filter(l => l.status === 'open').map(l => `<option value="${l.id}">#${l.id} · ${esc(vsTitle(l.title, l.home, l.away))}${l.market === 'props' ? ' · ' + esc(l.prop_title || 'Prop') : ''}</option>`).join('')}</select>
  <input id="existingHome" placeholder="Equipo local (nombre exacto, arriba)"><input id="existingAway" placeholder="Equipo visitante (nombre exacto, abajo)">
  <select id="existingUnit"><option value="">Unidad sin especificar</option><option value="goles">Goles</option><option value="puntos">Puntos</option><option value="carreras">Carreras</option></select>
  <select id="existingMarket"><option value="spreads">Hándicap</option><option value="totals">Total (Over / Under)</option><option value="props">Prop (mercado extra)</option></select>
  <div id="existingInputs" style="display:flex;flex-direction:column"><input id="existingPoint" placeholder="Umbral local de hándicap" type="number" step="0.5" style="order:2">
  <input id="existingOddsA" placeholder="Cuota americana local" type="number" style="order:1"><input id="existingOddsB" placeholder="Cuota americana visitante" type="number" style="order:3"></div>
  <div id="propInputs" style="display:none"><input id="propTitle" placeholder="Título del prop (ej: Aaron Judge 1.5+ hits)" maxlength="120">
  <div id="propOpts"></div><button type="button" class="alt" id="propAddOpt">+ Opción</button></div>
  <p class="small" id="existingHelp">Hándicap: el visitante recibe el umbral opuesto. Total: Over y Under usan el mismo umbral.</p><button id="existingAdd">Agregar mercado al partido</button></div>
  <div class="card" id="settleBox"><h2>Liquidar / cerrar</h2>
  <p class="small">Organizado como en Líneas. Marca el ganador, un push o una cancelación; nada se liquida hasta que apruebes los cambios.</p>
  ${settleSection(ls)}</div>
  <div class="card"><h2>Recargar saldo</h2><select id="tu">${us.map(u => `<option value="${u.id}">${esc((u.avatar ? u.avatar + ' ' : '') + (u.display_name || u.username))} · 🪙 ${fmt(u.coins)}</option>`).join('')}</select>
   <input id="ta" type="number" min="1" max="10000000" step="1" placeholder="Monto (máx 10.000.000)"><button id="tgo">Recargar</button>
   ${tps.length ? '<div class="small" style="margin-top:6px">Recientes</div>' + tps.map(t => `<div class="small">${esc(new Date(t.created + 'Z').toLocaleString('es-US'))} · ${who(t)} +${fmt(t.amount)} (por ${esc(t.admin)})</div>`).join('') : ''}</div>
  <div class="card"><h2>Invitaciones</h2><button id="inv">Crear invitación</button>${inv.map(i => `<div class="small">${i.used_by ? '✅ usada por ' + who({ ...i, username: i.used_by }) : `<a style="color:#93c5fd" href="/?invitacion=${i.code}">${location.origin}/?invitacion=${i.code}</a>`}</div>`).join('')}</div>`;
  const addOpt = (l = '', o = '') => { const d = document.createElement('div'); d.className = 'row'; d.innerHTML = `<input placeholder="Opción" value="${l}"><input placeholder="Cuota (-250 / +880)" value="${o}">`; $('#opts').append(d); };
  addOpt('Sí', '-250'); addOpt('No', '+880'); $('#add').onclick = () => addOpt();
  const act = (sel, fn) => B.querySelectorAll(sel).forEach(b => b.onclick = async () => { const lineId = sel === '#existingAdd' ? Number($('#existingEvent').value) : null; try { const ex = $('#existingErr'); if (ex) ex.remove(); const r = await fn(b); if (r && r.error) throw new Error(r.error); if (sel === '#existingAdd') flash('Mercado agregado. Míralo en Líneas / Reales.'); render(); } catch (e) { if (sel === '#existingAdd') showExistingErr(e.message, lineId); else flash(e.message); } });
  act('#create', () => api('/admin/lines', { title: $('#t').value, options: [...$('#opts').children].map(r => ({ label: r.children[0].value, odds: Number(r.children[1].value) })) }));
  const fillExistingTeams = () => {
    const l = ls.find(l => l.id === Number($('#existingEvent').value)); if (!l) return;
    const teams = l.options.map(o => o.outcome || o.label).filter(n => !['Draw','Empate'].includes(n));
    $('#existingHome').value = l.home || teams[0] || ''; $('#existingAway').value = l.away || teams[1] || ''; $('#existingUnit').value = l.unit || '';
    for (const id of ['existingPoint','existingOddsA','existingOddsB']) $('#' + id).value = '';
  };
  if (marketTarget && ls.some(l => l.id === marketTarget)) $('#existingEvent').value = String(marketTarget);
  $('#existingEvent').onchange = fillExistingTeams; fillExistingTeams();
  // Display order only: Hándicap = cuota local, umbral local, cuota visitante; Total = umbral, Over, Under. Payload mapping unchanged (A=local/Over, B=visitante/Under).
  const addPropOpt = (l = '', o = '') => { const d = document.createElement('div'); d.className = 'row'; d.innerHTML = `<input placeholder="Opción (ej: Más de 1.5)" value="${esc(l)}"><input placeholder="Cuota (+120)" value="${esc(o)}" type="number">`; $('#propOpts').append(d); };
  const layoutExisting = () => {
    const m = $('#existingMarket').value, isProp = m === 'props', sp = m === 'spreads';
    $('#existingInputs').style.display = isProp ? 'none' : 'flex'; $('#propInputs').style.display = isProp ? 'block' : 'none';
    $('#existingHelp').textContent = isProp ? 'Prop: título libre y al menos 2 opciones con cuota americana. Se puede combinar en parlays (cuota = producto).' : 'Hándicap: el visitante recibe el umbral opuesto. Total: Over y Under usan el mismo umbral.';
    if (isProp) { if (!$('#propOpts').children.length) { addPropOpt('Más de', '-110'); addPropOpt('Menos de', '-110'); } return; }
    const P = $('#existingPoint'), A = $('#existingOddsA'), Bx = $('#existingOddsB');
    P.style.order = sp ? 2 : 1; A.style.order = sp ? 1 : 2; Bx.style.order = 3;
    P.placeholder = sp ? 'Umbral local de hándicap' : 'Umbral de total'; A.placeholder = sp ? 'Cuota americana local' : 'Cuota americana Over'; Bx.placeholder = sp ? 'Cuota americana visitante' : 'Cuota americana Under';
  };
  $('#propAddOpt').onclick = () => addPropOpt();
  $('#existingMarket').onchange = () => { for (const id of ['existingPoint','existingOddsA','existingOddsB','propTitle']) { const el = $('#' + id); if (el) el.value = ''; } $('#propOpts').innerHTML = ''; layoutExisting(); }; layoutExisting();
  const showExistingErr = (msg, lineId) => {
    let box = $('#existingErr'); if (!box) { box = document.createElement('div'); box.id = 'existingErr'; box.className = 'slip-warn'; $('#existingAdd').after(box); }
    box.style.cssText = 'border:2px solid #d33;background:#fde8e8;color:#600;padding:8px;border-radius:8px;font-weight:600;margin-top:8px';
    box.innerHTML = `⛔ ${esc(msg)}${/ya existe/.test(msg) ? `<div style="margin-top:8px"><button type="button" id="existingJump">Ir a editar este partido en Líneas</button></div>` : ''}`;
    const j = $('#existingJump'); if (j) j.onclick = () => { jumpTarget = lineId; lineFilter = 'all'; try { localStorage.ltbLineFilter = 'all'; } catch {} tab = 'lineas'; render(); };
    box.scrollIntoView({ block: 'center' });
  };
  const existingAddCall = () => {
    const home = $('#existingHome').value.trim(), away = $('#existingAway').value.trim(), market = $('#existingMarket').value;
    if (market === 'props') {
      const options = [...$('#propOpts').children].map(r => ({ label: r.children[0].value.trim(), odds: Number(r.children[1].value) }));
      return api(`/admin/lines/${Number($('#existingEvent').value)}/markets`, { home, away, unit: $('#existingUnit').value, market: 'props', prop_title: $('#propTitle').value.trim(), options });
    }
    const num = id => { const v = $('#' + id).value.trim(); if (!v) throw new Error('Escribe el umbral y ambas cuotas'); return Number(v); };
    const point = num('existingPoint'), a = num('existingOddsA'), b = num('existingOddsB');
    const options = market === 'spreads' ? [{ label: home, point, odds: a }, { label: away, point: -point, odds: b }] : [{ label: 'Over', point, odds: a }, { label: 'Under', point, odds: b }];
    return api(`/admin/lines/${Number($('#existingEvent').value)}/markets`, { home, away, unit: $('#existingUnit').value, market, options });
  };
  act('#existingAdd', existingAddCall);
  act('[data-fresh]', async b => { const c = prompt('Nuevo comienzo (solo una vez): el saldo de este jugador quedará en 0 y se borrarán deuda, préstamos, bancarrotas y penalizaciones del banco. Su historial de victorias/derrotas y apuestas pendientes se conservan. Escribe NUEVO COMIENZO para confirmar.');
    if (c === null) return; const r = await api('/admin/bank/reset', { userId: Number(b.dataset.fresh), confirm: c.trim() }); if (r.error) throw new Error(r.error); });
  act('#eventCreate', () => {
    const num = id => { const v = $('#' + id).value.trim(); if (!v) throw new Error('Falta umbral o cuota'); return Number(v); };
    const home = $('#eh').value.trim(), away = $('#ea').value.trim(), markets = [];
    if ($('#emh').checked) { const options = [{ label: home, odds: num('eho') }, { label: away, odds: num('eao') }]; if ($('#edo').value.trim()) options.push({ label: 'Draw', odds: num('edo') }); markets.push({ key: 'h2h', options }); }
    if ($('#ems').checked) markets.push({ key: 'spreads', options: [{ label: home, point: num('esp'), odds: num('eso') }, { label: away, point: -num('esp'), odds: num('esao') }] });
    if ($('#emt').checked) markets.push({ key: 'totals', options: [{ label: 'Over', point: num('etp'), odds: num('eto') }, { label: 'Under', point: num('etp'), odds: num('etuo') }] });
    return api('/admin/events', { title: $('#et').value, home, away, unit: $('#eu').value, sport: $('#esport').value, starts: $('#estart').value ? new Date($('#estart').value).toISOString() : null, markets });
  });
  act('#tgo', () => { const n = Number($('#ta').value); return confirm(`¿Recargar ${fmt(n)} monedas?`) && api('/admin/topup', { userId: Number($('#tu').value), amount: n }); });
  act('#inv', () => api('/admin/invites', {}));
  bindOddsAdmin();
  bindSettleSection(ls);
}

const ODDS_LEAGUES = [['soccer_epl','Premier League'],['soccer_spain_la_liga','LaLiga'],['soccer_italy_serie_a','Serie A'],['soccer_germany_bundesliga','Bundesliga'],['soccer_uefa_champs_league','Champions League'],['soccer_uefa_europa_league','Europa League'],['basketball_nba','NBA'],['baseball_mlb','MLB'],['mma_mixed_martial_arts','UFC (MMA)'],['icehockey_nhl','NHL'],['soccer_uefa_nations_league','UEFA Nations League'],['soccer_fifa_world_cup_qualifiers_europe','Eliminatorias Mundial (Europa)'],['soccer_fifa_world_cup_qualifiers_south_america','Eliminatorias Mundial (Sudamérica)'],['soccer_spain_copa_del_rey','Copa del Rey'],['soccer_italy_coppa_italia','Coppa Italia'],['soccer_germany_dfb_pokal','Copa de Alemania (DFB-Pokal)'],['soccer_fa_cup','FA Cup']];
const etWhen = iso => {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleString('es-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
};
function settlePendingCount() { return Object.keys(settlePending).length; }
function settlePendingLabel(p) {
  if (!p) return '';
  if (p.action === 'push') return 'Push: empate exacto / devolver';
  if (p.action === 'cancel') return 'Cancelar y devolver';
  return p.label ? 'Ganó ' + p.label : 'Ganador marcado';
}
function adminSettleChips(ls) {
  const groups = Markets.sortGroupsBySoonestStart(linesByEvent(ls));
  const counts = { all: groups.length };
  for (const g of groups) { const b = eventGroupBucket(g); counts[b] = (counts[b] || 0) + 1; }
  if (adminSettleFilter !== 'all' && !counts[adminSettleFilter]) adminSettleFilter = 'all';
  const chips = [['all', 'Todos']].concat(Markets.BUCKETS.filter(([k]) => counts[k]));
  return `<div class="chips depts line-sports" id="adminSettleChips" role="tablist" aria-label="Filtrar liquidación por deporte">${chips.map(([k, lab]) => `<button type="button" class="chip ${adminSettleFilter === k ? 'on' : 'alt'}" data-admin-sport="${k}" role="tab" aria-selected="${adminSettleFilter === k}">${esc(lab)} (${counts[k] || 0})</button>`).join('')}</div>`;
}
function settleMarketRow(l) {
  const p = settlePending[l.id];
  const canPush = ['spreads', 'totals'].includes(l.market) && (l.options || []).every(o => Number.isInteger(o.point));
  const sel = p && p.action === 'settle' ? Number(p.optionId) : null;
  const name = l.market === 'props' ? (l.prop_title || 'Prop') : (Markets.NAMES[l.market || 'h2h'] || 'Ganador');
  return `<div class="settle-mkt${p ? ' settle-pending' : ''}" data-settle-line="${l.id}">
    <div><b>${esc(name)}</b> <span class="small">(${l.status === 'open' ? 'abierta' : 'cerrada'})</span>${p ? `<span class="small settle-mark">Marcado: ${esc(settlePendingLabel(p))}</span>` : ''}</div>
    ${l.status === 'open' ? `<button type="button" class="alt" data-close="${l.id}">Cerrar apuestas</button>` : ''}
    ${adjOpenCounts[l.id] ? `<div class="small settle-score" style="color:#fbbf24">⚠ ${adjOpenCounts[l.id]} apuesta(s) con línea ajustada: escribe el marcador final para liquidar. ${l.market === 'totals' && /c[oó]rner/i.test(l.unit || '') ? '(Córners de cada equipo)' : ''}<br>Local <input type="number" min="0" step="1" id="sh${l.id}" value="${p && p.score ? esc(p.score.home) : ''}" style="width:70px"> – Visitante <input type="number" min="0" step="1" id="sa${l.id}" value="${p && p.score ? esc(p.score.away) : ''}" style="width:70px"></div>` : ''}
    <select id="w${l.id}">${(l.options || []).map(o => `<option value="${o.id}"${sel === o.id ? ' selected' : ''}>${esc(o.label)} ${od(o.odds)}</option>`).join('')}</select>
    <div class="row"><button type="button" data-settle="${l.id}">Ganó esta</button>${canPush ? `<button type="button" class="alt" data-push="${l.id}">Push: empate exacto / devolver</button>` : ''}<button type="button" class="red" data-cancel="${l.id}">Cancelar y devolver</button>${p ? `<button type="button" class="alt" data-settle-undo="${l.id}">Quitar marca</button>` : ''}${l.market === 'props' ? `<button type="button" class="alt" data-remove-prop="${l.id}">Quitar prop (sin apuestas)</button>` : ''}</div>
  </div>`;
}
function adminSettleCards(ls) {
  let groups = Markets.sortGroupsBySoonestStart(linesByEvent(ls));
  if (adminSettleFilter !== 'all') groups = groups.filter(g => eventGroupBucket(g) === adminSettleFilter);
  if (!groups.length) return '<div class="small">No hay líneas en esta categoría.</div>';
  return groups.map(group => {
    const base = group.find(l => l.home) || group[0];
    const featured = ['h2h', 'spreads', 'totals'].map(k => group.find(l => (l.market || 'h2h') === k)).filter(Boolean);
    const props = group.filter(l => l.market === 'props');
    const rest = group.filter(l => !featured.includes(l) && l.market !== 'props');
    const started = group.some(l => l.started || (l.starts && Date.now() >= Date.parse(l.starts)));
    const when = base.starts ? etWhen(base.starts) : '';
    return `<div class="card settle-ev"><div class="line-hd"><h2>${esc(vsTitle(base.title, base.home, base.away))}</h2><div class="small">${base.kind === 'real' ? 'Real · ' : ''}${started ? 'Empezado' : (when ? 'Próximo' : '')}${when ? ' · ' + when : ''}</div></div>${[...featured, ...rest, ...props].map(settleMarketRow).join('')}</div>`;
  }).join('');
}
function settleBarHtml() {
  const n = settlePendingCount();
  const sum = settleApplySummary ? `<div class="settle-summary${/error|Error|No se aplicó/i.test(settleApplySummary) && !/^Se aplicaron/.test(settleApplySummary) ? ' err' : ''}">${esc(settleApplySummary)}</div>` : '';
  return `<div class="settle-bar" id="settleBar"${n ? '' : ' hidden'}><button type="button" id="settleApply">Aprobar cambios (${n})</button>${sum}</div>`;
}
function settleSection(ls) {
  return (ls.length ? adminSettleChips(ls) + `<div id="settleList">${adminSettleCards(ls)}</div>` : '<div class="small">Nada pendiente.</div>') + settleBarHtml();
}
function paintSettleSection(ls) {
  const box = $('#settleBox');
  if (box) {
    const head = box.querySelector('h2');
    const hint = box.querySelector('p.small');
    box.innerHTML = (head ? head.outerHTML : '<h2>Liquidar / cerrar</h2>') + (hint ? hint.outerHTML : '') + settleSection(ls);
  }
  bindSettleSection(ls);
}
function markSettlePending(id, action, line) {
  const sel = $('#w' + id);
  if (action === 'settle') {
    const opt = (line.options || []).find(o => o.id === Number(sel && sel.value));
    if (!opt) return flash('Elige el ganador');
    let score;
    if (adjOpenCounts[id]) {
      const h = $('#sh' + id), a = $('#sa' + id), hv = h && h.value.trim(), av = a && a.value.trim();
      if (hv === '' || av === '' || !(Number(hv) >= 0) || !(Number(av) >= 0)) return flash('Esta línea tiene apuestas con línea ajustada: escribe el marcador final (local y visitante)');
      score = { home: Number(hv), away: Number(av) };
    }
    settlePending[id] = { action, optionId: opt.id, label: `${opt.label} ${od(opt.odds)}${score ? ` (${score.home}-${score.away})` : ''}`, ...(score ? { score } : {}) };
  } else settlePending[id] = { action };
  settleApplySummary = '';
}
function bindSettleSection(ls) {
  const byId = Object.fromEntries((ls || []).map(l => [String(l.id), l]));
  const paint = () => paintSettleSection(ls);
  document.querySelectorAll('[data-admin-sport]').forEach(b => b.onclick = () => {
    if (b.dataset.adminSport === adminSettleFilter) return;
    adminSettleFilter = b.dataset.adminSport;
    try { localStorage.ltbAdminSettleFilter = adminSettleFilter; } catch {}
    // Only the list and the active pill change (no rebuild of the pill bar); keep scroll position.
    const list = $('#settleList'), y = window.scrollY;
    if (!list) return paint();
    document.querySelectorAll('[data-admin-sport]').forEach(x => { const on = x.dataset.adminSport === adminSettleFilter; x.classList.toggle('on', on); x.classList.toggle('alt', !on); x.setAttribute('aria-selected', String(on)); });
    const minH = document.documentElement.style.minHeight;
    document.documentElement.style.minHeight = (y + window.innerHeight) + 'px';
    list.innerHTML = adminSettleCards(ls);
    bindSettleSection(ls);
    window.scrollTo({ top: y, left: 0, behavior: 'instant' });
    document.documentElement.style.minHeight = minH;
  });
  document.querySelectorAll('[data-settle]').forEach(b => b.onclick = () => {
    const line = byId[b.dataset.settle]; if (!line) return;
    markSettlePending(Number(b.dataset.settle), 'settle', line);
    paint();
  });
  document.querySelectorAll('[data-push]').forEach(b => b.onclick = () => {
    markSettlePending(Number(b.dataset.push), 'push');
    paint();
  });
  document.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => {
    markSettlePending(Number(b.dataset.cancel), 'cancel');
    paint();
  });
  document.querySelectorAll('[data-settle-undo]').forEach(b => b.onclick = () => {
    delete settlePending[Number(b.dataset.settleUndo)];
    settleApplySummary = '';
    paint();
  });
  document.querySelectorAll('[data-settle-line] select').forEach(sel => sel.onchange = () => {
    const id = Number(sel.id.slice(1));
    const p = settlePending[id], line = byId[id];
    if (p && p.action === 'settle' && line) { markSettlePending(id, 'settle', line); paint(); }
  });
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = async () => {
    try { await api(`/admin/lines/${b.dataset.close}/close`, {}); keepAdminScroll = window.scrollY; await render(); }
    catch (e) { flash(e.message); }
  });
  document.querySelectorAll('[data-remove-prop]').forEach(b => b.onclick = async () => {
    if (!confirm('¿Quitar este prop? Solo funciona si nadie apostó.')) return;
    try { await api(`/admin/lines/${b.dataset.removeProp}/remove-prop`, {}); keepAdminScroll = window.scrollY; await render(); }
    catch (e) { flash(e.message); }
  });
  const apply = $('#settleApply');
  if (apply) apply.onclick = async () => {
    const actions = Object.entries(settlePending).map(([id, p]) => ({ id: Number(id), action: p.action, optionId: p.optionId, ...(p.score ? { score: p.score } : {}) }));
    if (!actions.length) return;
    const n = actions.length;
    if (!confirm(`¿Aplicar ${n} cambio${n === 1 ? '' : 's'}? Esto paga o devuelve las apuestas de las líneas marcadas.`)) return;
    apply.disabled = true;
    try {
      const r = await api('/admin/settle-batch', { actions });
      const results = r.results || [];
      const ok = results.filter(x => x.ok).length;
      const bad = results.filter(x => !x.ok);
      for (const x of results) if (x.ok) delete settlePending[x.id];
      settleApplySummary = (ok ? `Se aplicaron ${ok} cambio${ok === 1 ? '' : 's'}.` : 'No se aplicó ningún cambio.') + (bad.length ? ' Errores: ' + bad.map(x => `#${x.id}: ${x.error}`).join(' · ') : '');
      keepAdminScroll = window.scrollY;
      await render();
      flash(settleApplySummary);
    } catch (e) { apply.disabled = false; flash(e.message); }
  };
  if (!settleUnloadBound) {
    settleUnloadBound = true;
    addEventListener('beforeunload', e => {
      if (!settlePendingCount()) return;
      e.preventDefault();
      e.returnValue = '';
    });
  }
}
function oddsAdminCard(st, settle) {
  const last = st && st.configured && st.last4 ? `Clave guardada ••••${esc(st.last4)}` : 'No hay una clave guardada.';
  const src = st && st.source === 'env' ? ' Se está usando la clave del servidor. Puedes guardar otra aquí; eliminar solo quita la que está en la app.' : (st && st.source === 'stored' ? ' Puedes reemplazarla o eliminarla.' : ' Si el servidor ya tiene una, se usará como respaldo.');
  const cred = oddsSearch && oddsSearch.creditsRemaining != null ? `Te quedan ${fmt(oddsSearch.creditsRemaining)} créditos` : '';
  const skipped = ((oddsSearch && oddsSearch.skipped) || []).map(x => `<div class="small">${esc(x.name)} está inactiva o fuera de temporada (sin costo extra).</div>`).join('');
  const evs = (oddsSearch && oddsSearch.events) || [];
  const rows = evs.map(e => {
    const markets = (e.markets || []).map(m => `${esc(Markets.NAMES[m.key] || m.key)}: ${(m.options || []).map(o => `${esc(o.label)}${o.point != null ? ' ' + o.point : ''} ${od(o.odds)}`).join(' · ')}`).join('<br>');
    const dis = e.imported ? ' disabled' : '';
    const already = e.imported ? ' <span class="small">Ya está en la app</span>' : '';
    return `<label class="opt odds-ev"><input type="checkbox" data-odds-ev="${esc(e.id)}"${dis}${e.imported ? '' : ' checked'}> <span><b>${esc(e.home)}</b> vs ${esc(e.away)} · ${esc(e.league || e.sport || '')}<div class="small">${esc(etWhen(e.starts))} · ${esc(e.bookmaker || '')}${already}</div><div class="small">${markets}</div></span></label>`;
  }).join('') || (oddsSearch ? '<div class="small">No hay partidos futuros en las ligas elegidas.</div>' : '');
  const err = oddsSearch && oddsSearch.error ? `<p class="err">${esc(oddsSearch.error)}</p>` : '';
  const picked = new Set(oddsPicked || []);
  return `<div class="card" id="oddsAdmin"><h2>Clave de The Odds API</h2><p class="small">${last}${src} La clave no se muestra completa ni se envía a otros jugadores.</p>
    <input id="oddsKey" type="password" autocomplete="new-password" placeholder="Pega la clave y pulsa Guardar">
    <div class="row"><button type="button" id="oddsKeySave">Guardar</button>${st && st.source === 'stored' ? '<button type="button" class="alt" id="oddsKeyDel">Eliminar clave guardada</button>' : ''}</div>
    <h2>Liquidación automática</h2>
    <p class="small">Revisa a las 6 p.m. y 12 a.m. (hora del Este). Para partidos importados de The Odds API (fútbol, NBA, NHL y MLB) se consulta el marcador cuando ya deberían haber terminado y se liquidan Ganador, Hándicap y Total igual que a mano. UFC/MMA sigue a mano. En fútbol las casas suelen pagar a 90 minutos; la API da un solo marcador final, así que un partido de copa que vaya a prórroga conviene revisarlo. NBA/NHL/MLB usan el marcador final, con prórroga si la hay.</p>
    <p class="small">${settle && settle.enabled === false ? 'La liquidación automática está <b>desactivada</b>.' : 'La liquidación automática está <b>activada</b>.'}${settle && (settle.lastRunAt || settle.lastCheckAt) ? ' Última pasada: ' + esc(etWhen(settle.lastRunAt || settle.lastCheckAt)) + '.' : ''}${settle && settle.nextRunAt ? ' Próxima revisión: ' + esc(etWhen(settle.nextRunAt)) + '.' : ''}${settle && settle.creditsRemaining != null ? ' Créditos restantes: ' + fmt(settle.creditsRemaining) + '.' : ''}${settle && settle.lastSettled ? ' Última pasada liquidó ' + fmt(settle.lastSettled) + ' mercado(s).' : ''}${settle && settle.pending ? ' Pendientes de marcador: ' + fmt(settle.pending) + '.' : ''}${settle && settle.lastError ? ' Último aviso: ' + esc(settle.lastError) : ''}</p>
    <button type="button" class="alt" id="oddsSettleToggle">${settle && settle.enabled === false ? 'Activar liquidación automática' : 'Desactivar liquidación automática'}</button>
    <h2>Buscar partidos nuevos</h2>
    <p class="small">Marca las ligas y pulsa buscar. Fútbol: unos 6 créditos (regiones UK y UE, para traer hándicap y totales). NBA, NHL y MLB: unos 3. UFC/MMA: 1 crédito, solo ganador. Nada se agrega solo: luego eliges los partidos. UFC/MMA se liquida a mano: The Odds API no publica marcadores de MMA.</p>
    ${cred ? `<p><b>${esc(cred)}</b></p>` : ''}
    <div class="chips">${ODDS_LEAGUES.map(([k,n]) => `<label class="chip"><input type="checkbox" data-odds-lg="${k}"${picked.has(k) ? ' checked' : ''}> ${esc(n)}</label>`).join('')}</div>
    <button type="button" id="oddsSearch">Buscar partidos nuevos</button>
    ${err}${skipped}
    ${rows ? `<div id="oddsResults" style="margin-top:8px">${rows}</div><button type="button" id="oddsAdd">Agregar a la app</button>` : ''}</div>`;
}
function bindOddsAdmin() {
  const save = $('#oddsKeySave');
  if (save) save.onclick = async () => {
    try { const r = await api('/admin/odds-key', { key: $('#oddsKey').value }); if (r.error) throw new Error(r.error); flash('Clave guardada'); render(); }
    catch (e) { flash(e.message); }
  };
  const del = $('#oddsKeyDel');
  if (del) del.onclick = async () => {
    if (!confirm('¿Eliminar la clave guardada en la app?')) return;
    try { const r = await api('/admin/odds-key/delete', {}); if (r.error) throw new Error(r.error); flash('Clave eliminada'); render(); }
    catch (e) { flash(e.message); }
  };
  const tog = $('#oddsSettleToggle');
  if (tog) tog.onclick = async () => {
    const on = !/Desactivar/.test(tog.textContent || '');
    if (!on && !confirm('¿Desactivar la liquidación automática de marcadores? Los partidos se podrán seguir liquidando a mano.')) return;
    try { const r = await api('/admin/odds-settle', { enabled: on }); if (r.error) throw new Error(r.error); flash(on ? 'Liquidación automática activada' : 'Liquidación automática desactivada'); render(); }
    catch (e) { flash(e.message); }
  };
  const search = $('#oddsSearch');
  if (search) search.onclick = async () => {
    const sports = [...document.querySelectorAll('[data-odds-lg]:checked')].map(x => x.dataset.oddsLg);
    if (!sports.length) { flash('Elige al menos una liga'); return; }
    oddsPicked = sports;
    search.disabled = true;
    try {
      const r = await api('/admin/odds-search', { sports });
      oddsSearch = r;
      if (r.error) flash(r.error);
      render();
    } catch (e) { flash(e.message); search.disabled = false; }
  };
  const add = $('#oddsAdd');
  if (add) add.onclick = async () => {
    const eventIds = [...document.querySelectorAll('[data-odds-ev]:checked')].map(x => x.dataset.oddsEv);
    if (!eventIds.length) { flash('Elige al menos un partido'); return; }
    if (!confirm('¿Agregar los partidos elegidos a la app?')) return;
    add.disabled = true;
    try {
      const r = await api('/admin/odds-add', { eventIds });
      if (r.error) throw new Error(r.error);
      const n = (r.added || []).length, sk = (r.skipped || []).length;
      flash((n ? `Se agregaron ${n} partido${n === 1 ? '' : 's'}` : 'Ningún partido nuevo') + (sk ? ` · ${sk} ya estaban` : ''));
      if (oddsSearch && oddsSearch.events) {
        const done = new Set((r.added || []).map(x => x.id).concat(r.skipped || []));
        oddsSearch.events = oddsSearch.events.map(e => done.has(e.id) ? { ...e, imported: true } : e);
      }
      render();
    } catch (e) { flash(e.message); add.disabled = false; }
  };
}
start();
let sq = 0;
const SLOTN = { arriba: 'Arriba', abajo: 'Abajo', zapatos: 'Zapatos', medias: 'Medias', cadenas: 'Cadenas', pulseras: 'Pulseras', mochila: 'Mochila', cabeza: 'Gorras y sombreros' };
// Imagen compuesta: avatar con brazos cruzados, el mejor yate detrás (en puerto) y la moto al lado. Se arma con las compras.
const pickOf = u => Avatar.norm(u && u.avatarCfg).pick;
const avName = u => (u && (u.display_name || u.username)) || '';
const _avHead = (u, size = 28) => `<span class="av3dw head">${Avatar.imgTag(pickOf(u), { head: true, name: avName(u), w: Math.max(48, size * 2), h: Math.max(48, size * 2), cls: 'av3dc' })}</span>`;
const _avBody = (u, size = 160) => `<div class="av3dw body">${Avatar.imgTag(pickOf(u), { name: avName(u), w: Math.round(size * 3 / 4), h: size, cls: 'av3dc' })}</div>`;
// Avatar picker: category chips (scroll horizontally) + grid with only that category. Originales (the 13 bobbleheads) only for users who already have one.
function avatarPicker(selected, name, originals = false, tab) {
  const groups = Avatar.GROUPS.concat(originals ? [['originales', 'Originales']] : []);
  const cur = tab || (selected != null && groups.some(g => g[0] === Avatar.groupOf(selected)) ? Avatar.groupOf(selected) : 'caricaturas');
  const ids = cur === 'originales' ? Avatar.PICKS : Object.values(Avatar.GEN).filter(x => x.group === cur).map(x => x.id);
  return `<div class="avp"><div class="avp-tabs" role="tablist">${groups.map(([k, l]) => `<button type="button" role="tab" class="chip ${k === cur ? 'on' : 'alt'}" aria-selected="${k === cur}" data-avtab="${k}">${l}</button>`).join('')}</div>
  <div class="av-pick avp-grid" data-avgroup="${cur}">${ids.map(id => `<button type="button" class="av-opt ${String(id) === String(selected) ? 'on' : ''}" data-avsel="${esc(String(id))}" aria-pressed="${String(id) === String(selected)}">${Avatar.imgTag(id, { w: 90, h: 120, cls: 'av3dc', name })}<span>${esc(Avatar.labelOf(id))}</span></button>`).join('')}</div></div>`;
}
function bindAvatarPicker(box, { selected, name, originals = false, onPick }) {
  let sel = selected, tab = null;
  const draw = () => { const x = box.querySelector('.avp-tabs'), sl = x ? x.scrollLeft : 0; box.innerHTML = avatarPicker(sel, name(), originals, tab); const t = box.querySelector('.avp-tabs'); if (t) t.scrollLeft = sl; wire(); };
  const wire = () => {
    box.querySelectorAll('[data-avtab]').forEach(b => b.onclick = () => { tab = b.dataset.avtab; draw(); });
    box.querySelectorAll('[data-avsel]').forEach(b => b.onclick = () => { const v = b.dataset.avsel; sel = /^\d+$/.test(v) ? Number(v) : v;
      box.querySelectorAll('[data-avsel]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); onPick(sel); });
  };
  wire(); const on = box.querySelector('.avp-tabs .chip.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  return { refresh: () => { if ((box.querySelector('[data-avgroup]') || {}).dataset?.avgroup === 'iniciales') draw(); } };
}
const SHOW_CATS = new Set(['carros', 'motos', 'barcos', 'aviones', 'casas', 'relojes']);
const SCENE3D = new Set(['moto_scooter','moto_naked','moto_pista','jet_basico','jet_turbo','jet_pro','yate_lancha','yate_velero','yate_catamaran','yate_blanco','yate_mega']);
const propThumb = (id, color) => SCENE3D.has(id) ? `img/av3d/scenes/${id}.webp` : Store.img(id, color);
const coverBanner = (u) => {
  const nm = esc(u.display_name || u.username);
  return `<section class="cover" aria-label="Portada">
    <img class="cover-bg" src="img/av3d/scenes/cover_bg.webp" alt="">
    <div class="cover-shade"></div>
    <div class="cover-row">
      <div class="cover-av">${Avatar.imgTag(pickOf(u), { name: avName(u), w: 180, h: 240, cls: 'av3dc oncover' })}</div>
      <div class="cover-meta">
        <div class="cover-hello">Hola,</div>
        <div class="cover-name">${u.badge ? u.badge + ' ' : ''}${nm}</div>
        <div class="cover-coins">🪙 ${fmt(u.coins)}</div>
      </div>
    </div>
  </section>`;
};

const composite = (u, owned) => {
  const props = owned.map(o => ({ ...o, it: Store.byId(o.item_id) })).filter(o => o.it && SHOW_CATS.has(o.it.cat))
    .sort((a, b) => b.it.price - a.it.price).slice(0, 4);
  const thumbs = props.map(o => `<img class="combo-prop" src="${propThumb(o.item_id, o.color)}" alt="${esc(o.it.name)}" title="${esc(o.it.name)}">`).join('');
  return `<div class="combo3d static"><div class="combo-av">${Avatar.imgTag(pickOf(u), { name: avName(u), w: 220, h: 293, cls: 'av3dc' })}</div><div class="combo-props">${thumbs || '<span class="small">Sin vehículos aún</span>'}</div></div>`;
};
const FIRE = (z, u = 'fx' + (++sq)) => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" style="vertical-align:middle" aria-hidden="true"><defs><radialGradient id="${u}a" cx=".5" cy=".75" r=".7"><stop offset="0" stop-color="#fde047"/><stop offset=".45" stop-color="#fb923c"/><stop offset="1" stop-color="#dc2626"/></radialGradient><radialGradient id="${u}b" cx=".5" cy=".7" r=".6"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#fef08a"/><stop offset="1" stop-color="#f59e0b"/></radialGradient></defs><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 0 2 1 3 2 3 0-3-1-5 1-8z" fill="url(#${u}a)"/><path d="M12 11c.5 2 3 3 3 5.5a3 3 0 0 1-6 0c0-1.5 1-2.5 1.5-3.5.3 1 .8 1.4 1.3 1.4 0-1.3-.4-2.2.2-3.4z" fill="url(#${u}b)"/><ellipse cx="9.5" cy="12" rx="1" ry="2" fill="#fff" opacity=".45"/></svg>`;
const ICE = z => `<svg width="${z}" height="${z}" viewBox="0 0 24 24" style="vertical-align:middle" aria-hidden="true"><g stroke="#bae6fd" stroke-width="2" stroke-linecap="round" fill="none">${[0, 60, 120].map(a => `<g transform="rotate(${a} 12 12)"><path d="M12 2v20"/><path d="M9 4.5l3 2.5 3-2.5M9 19.5l3-2.5 3 2.5"/></g>`).join('')}</g><circle cx="12" cy="12" r="2.2" fill="#e0f2fe"/><circle cx="11.3" cy="11.3" r=".7" fill="#fff"/></svg>`;
const streakEmoji = st => { if (!st) return ''; if (st.kind === 'fuego') return st.intense ? '🔥🔥' : '🔥'; return st.intense ? '🧊🧊' : '🧊'; };
const auraClass = st => { if (!st) return ''; if (st.kind === 'fuego') return st.intense ? 'aura-fire aura-fire-hi' : 'aura-fire'; return st.intense ? 'aura-ice aura-ice-hi' : 'aura-ice'; };
const FRAME_SRC = {
  'aura-fire': '/img/frames/frame-fire.webp',
  'aura-fire aura-fire-hi': '/img/frames/frame-fire-hi.webp',
  'aura-ice': '/img/frames/frame-ice.webp',
  'aura-ice aura-ice-hi': '/img/frames/frame-ice-hi.webp',
};
/** Marco de imagen rectangular (W3/W5/L2/L3+). Sin tint ni partículas. */
const auraWrap = (inner, st, { sm } = {}) => {
  const ac = auraClass(st); if (!ac) return inner;
  const src = FRAME_SRC[ac] || FRAME_SRC[ac.split(' ')[0]];
  return `<div class="tb-aura ${ac}${sm ? ' tb-aura-sm' : ''}"><div class="tb-aura-core">${inner}</div><img class="tb-frame" src="${src}" alt="" decoding="async" aria-hidden="true"></div>`;
};
/** Avatar en Tabla: con racha → foto de racha (sin marco). Sin racha → base. */
const tablaAvatar = (u, { w, h, boxCls, sm } = {}) => {
  const pick = Avatar.norm(u && u.avatarCfg).pick;
  const st = u && u.streak;
  const photo = Avatar.streakSrc && Avatar.streakSrc(pick, st, false);
  const img = `<div class="${boxCls || 'tb-av'}"><img class="av3dc" src="${photo || Avatar.src(pick, false, avName(u))}" width="${w}" height="${h}" alt="" draggable="false" loading="lazy"></div>`;
  if (photo) return `<div class="tb-aura tb-aura-photo${sm ? ' tb-aura-sm' : ''}">${img}</div>`;
  return auraWrap(img, st, { sm });
};
const streakTag = (st, big) => { if (!st) return ''; const I = !!st.intense, z = big ? 30 : 16;
  if (st.kind === 'fuego') return `<span class="stk fire ${I ? 'intense' : ''} ${big ? 'big' : ''}">${I ? FIRE(z + 4) + FIRE(z) : FIRE(z)} ${I ? (big ? 'Imparable · ' : 'Imparable ') : big ? 'En llamas · ' : ''}${I && !big ? 'x' + st.n : 'En racha x' + st.n}</span>`;
  return `<span class="stk ice ${I ? 'intense' : ''} ${big ? 'big' : ''}">${I ? ICE(z + 4) + ICE(z) : ICE(z)} ${I ? (big ? 'Congelado · ' : 'Congelado ') : big ? 'Frío · ' : ''}${I && !big ? 'x' + st.n : 'Frío x' + st.n}</span>`; };
let tablaPeriod = 'temporada', bonoT;
async function bonusBar() { const el = $('#bono'); if (!el) return; const b = await api('/bonus').catch(() => null); if (!b) return; clearInterval(bonoT);
  const paint = () => { const left = b.nextAt ? b.nextAt - Date.now() : 0;
    el.innerHTML = left <= 0 ? `<button id="bonob" class="bono-bar bono-ready"><span class="bono-ic">🎁</span><span class="bono-tx">¡Bono diario disponible!</span><span class="bono-time">Reclamar +${fmt(b.amount)}</span></button>` : `<div class="bono-bar"><span class="bono-ic">🎁</span><span class="bono-tx">Próximo bono diario</span><span class="bono-time">⏱ ${Math.floor(left / 3600000)} h ${Math.floor(left % 3600000 / 60000)} min</span></div>`;
    const bt = $('#bonob'); if (bt) bt.onclick = async () => { try { const r = await api('/bonus', {}); flash(r.claimed ? `+${fmt(r.amount)} monedas 🎉` : 'Ya lo reclamaste hoy'); render(); } catch (e) { flash(e.message); } }; };
  paint(); bonoT = setInterval(paint, 30000); }
// ---- Juegos: Piedra, Papel o Tijera ----
let rpsScreen = null, gameSel = null, penScreen = null, bbScreen = null, chatT;
// ---- Mensajes dentro del reto (se borran al terminar) ----
const NYT = t => new Date(t).toLocaleTimeString('es', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' });
const chatBox = (k, id) => `<div class="chat" data-ck="${k}" data-ci="${id}"><div class="small">💬 Mensajes con tu rival · <i>Los mensajes se borran al terminar el reto</i></div><div class="chat-l"></div><div class="row"><input class="chat-i" maxlength="140" placeholder="Escribe (máx. 140)"><button class="chat-s" style="flex:0 0 80px">Enviar</button></div></div>`;
function mountChat() { const el = document.querySelector('.chat'); if (!el) return; const path = `/chat/${el.dataset.ck}/${el.dataset.ci}`, L = el.querySelector('.chat-l');
  const load = async () => { try { const ms = await api(path); L.innerHTML = ms.map(m => `<div class="msg ${m.mine ? 'me' : ''}"><b>${m.name}</b> <span class="small">${NYT(m.at)} ET</span><div>${m.text}</div></div>`).join('') || '<div class="small">Aún no hay mensajes</div>'; L.scrollTop = 1e9; } catch (e) { clearInterval(chatT); L.innerHTML = `<div class="small">${esc(e.message)}</div>`; } };
  const send = async () => { const i = el.querySelector('.chat-i'), t = i.value.trim(); if (!t) return; try { await api(path, { text: t }); i.value = ''; load(); } catch (e) { flash(e.message); } };
  el.querySelector('.chat-s').onclick = send; el.querySelector('.chat-i').onkeydown = e => { if (e.key === 'Enter') send(); };
  load(); clearInterval(chatT); chatT = setInterval(() => { if (!document.body.contains(el)) return clearInterval(chatT); load(); }, 3000); }
// ---- Reproductor de animaciones (con Saltar y prefers-reduced-motion) ----
const REDUCED = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const CONF = () => `<div class="confeti">${Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#22c55e', '#facc15', '#38bdf8', '#f472b6', '#fb923c'][i % 5]};animation-delay:${(i % 7) * 60}ms"></i>`).join('')}</div>`;
function playSeq(B, title, steps, done) { let i = 0, t, over = false; const summary = steps.map(s => `<div class="opt ${s.ok ? 'won' : 'lost'}"><span class="small">${s.text}</span></div>`).join('');
  const end = () => { if (over) return; over = true; clearTimeout(t); B.innerHTML = `<div class="card"><h2>${title}</h2>${summary}<button id="anok">Continuar</button></div>`; $('#anok').onclick = done; };
  if (REDUCED()) return end();
  const show = () => { if (over) return; if (i >= steps.length) return end(); const s = steps[i++];
    B.innerHTML = `<div class="card anim"><h2>${title}</h2><div class="stage">${s.svg}<div class="anlbl ${s.ok ? 'won' : 'lost'}" style="animation-delay:${s.lblAt || 0}ms">${s.label}</div>${s.ok && s.confetti ? CONF() : ''}</div><div class="small">${s.text}</div>${s.extra || ''}<button class="alt" id="ansk">Saltar ⏭</button></div>`;
    $('#ansk').onclick = end; t = setTimeout(show, s.ms); };
  show(); }
const PX = { izquierda: 70, centro: 150, derecha: 230 };
const penStep = (shot, save, goal, who, rivalShoots) => { const bx = PX[shot], kx = PX[save] - 150, by = goal ? 62 : 70;
  return { ms: 2300, lblAt: 1250, ok: rivalShoots ? !goal : goal, confetti: true, label: goal ? '¡GOOOL!' : '¡ATAJADA!', text: `${who}: ${ZN[shot]} · atajada a la ${ZN[save].toLowerCase()} → ${goal ? '⚽ Gol' : '🧤 Atajada'}`,
    svg: `<svg viewBox="0 0 300 200" class="pen-an" style="--bx:${bx - 150}px;--by:${by - 175}px;--kx:${kx}px;--kr:${kx < 0 ? -70 : kx > 0 ? 70 : 0}deg;--kb:${goal ? 1 : 0}"><defs><linearGradient id="pgr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4ade80"/><stop offset="1" stop-color="#166534"/></linearGradient><pattern id="pnet" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 0L10 10M10 0L0 10" stroke="#fff" stroke-opacity=".3"/></pattern><radialGradient id="pbl" cx=".35" cy=".35"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cbd5e1"/></radialGradient></defs>
      <rect width="300" height="200" fill="url(#pgr)"/><rect x="30" y="25" width="240" height="85" fill="url(#pnet)" stroke="#f8fafc" stroke-width="7" stroke-linejoin="round"/><path d="M0 112H300" stroke="#fff" stroke-width="3"/><ellipse cx="150" cy="178" rx="6" ry="2" fill="#fff"/>
      <g class="keeper"><g transform="translate(150,72)"><circle r="10" cy="-24" fill="#fcd34d"/><rect x="-14" y="-14" width="28" height="36" rx="10" fill="#f97316"/><path d="M-14 -8L-30 -22M14 -8L30 -22" stroke="#f97316" stroke-width="8" stroke-linecap="round"/><circle cx="-31" cy="-23" r="5" fill="#fff"/><circle cx="31" cy="-23" r="5" fill="#fff"/></g></g>
      <g class="kicker"><g transform="translate(118,190)"><circle r="8" cy="-34" fill="#c68642"/><rect x="-9" y="-26" width="18" height="22" rx="6" fill="#2563eb"/><path d="M-4 -4L-8 8M4 -4L10 6" stroke="#1e3a8a" stroke-width="6" stroke-linecap="round"/></g></g>
      <g class="ball"><g transform="translate(150,175)"><circle r="8" fill="url(#pbl)" stroke="#111" stroke-width="1.5"/><path d="M-3-2l3-2.5 3 2.5-1 3.5h-4z" fill="#111"/></g></g></svg>` }; };
// ---- Three Contest ----
let tcScreen = null, tcTimer, tcBarT;
const TCX = [[38, 150], [150, 52], [262, 150]]; // esquina izq., centro, esquina der. (orden fijo)
const COURT = (pos, w = 300, names, shot) => `<svg viewBox="0 0 300 220" width="${w}" style="max-width:100%" class="tc-court ${shot ? 'shoot ' + (shot.made ? 'in' : 'out') : ''}"><defs><linearGradient id="tcw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7b77a"/><stop offset="1" stop-color="#b9824a"/></linearGradient><radialGradient id="tcb" cx=".35" cy=".35"><stop offset="0" stop-color="#fdba74"/><stop offset="1" stop-color="#c2410c"/></radialGradient></defs>
  <rect width="300" height="220" rx="14" fill="url(#tcw)"/><path d="M20 220 V170 A135 135 0 0 1 280 170 V220" fill="none" stroke="#fff" stroke-width="3"/><rect x="110" y="150" width="80" height="70" fill="#c2410c55" stroke="#fff" stroke-width="2"/>
  <rect x="125" y="196" width="50" height="4" fill="#fff"/><circle cx="150" cy="190" r="9" fill="none" stroke="#ef4444" stroke-width="3"/>
  ${TCX.map(([x, y], i) => `<g class="${i === pos ? 'act' : ''}"><circle cx="${x}" cy="${y}" r="14" fill="${i === pos ? '#16a34a' : '#0f172acc'}" stroke="#fff" stroke-width="2"/><text x="${x}" y="${y + 5}" text-anchor="middle" fill="#fff" font-size="14" font-weight="800">${i + 1}</text>${names ? `<text x="${x}" y="${y - 20}" text-anchor="middle" fill="#0f172a" font-size="10" font-weight="700">${names[i]}</text>` : ''}</g>`).join('')}
  ${pos >= 0 ? `<g class="tc-pl" style="transform:translate(${TCX[pos][0]}px,${TCX[pos][1] + 30}px)"><circle r="7" cy="-26" fill="#c68642"/><rect x="-8" y="-19" width="16" height="20" rx="6" fill="#2563eb"/><text y="-6" text-anchor="middle" fill="#fff" font-size="8" font-weight="800">23</text></g>
    <g class="tc-ball" style="--sx:${TCX[pos][0]}px;--sy:${TCX[pos][1] + 2}px;--mx:${(TCX[pos][0] + 150) / 2}px"><circle r="6" fill="url(#tcb)" stroke="#431407" stroke-width="1"/></g>` : ''}</svg>`;
// Escena pseudo-3D (SVG + CSS, sin librerías): tablero, aro en perspectiva, red, jugador y balón.
const SCENE = (pos, from = pos) => { const cam = [60, 0, -60], av = (typeof me !== 'undefined' && me && me.avatarCfg) || {}, skin = av.skin || '#c68642';
  return `<svg viewBox="0 0 300 230" class="tc-scene" style="--cam0:${cam[from]}px;--cam1:${cam[pos]}px"><defs><linearGradient id="tfl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9a066"/><stop offset="1" stop-color="#a9713e"/></linearGradient><linearGradient id="tbd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8fafc"/><stop offset="1" stop-color="#cbd5e1"/></linearGradient><radialGradient id="tbl2" cx=".35" cy=".3"><stop offset="0" stop-color="#fdba74"/><stop offset=".7" stop-color="#ea580c"/><stop offset="1" stop-color="#9a3412"/></radialGradient><linearGradient id="tsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#334155"/></linearGradient></defs>
  <rect width="300" height="230" fill="url(#tsky)"/><g class="tc-cam"><path d="M-80 230 L70 92 H230 L380 230 Z" fill="url(#tfl)"/><path d="M-20 230 Q150 60 320 230" fill="none" stroke="#fff" stroke-width="3" opacity=".9"/><path d="M110 92 L95 140 H205 L190 92" fill="#c2410c55" stroke="#fff" stroke-width="2"/>
    ${[[-10, 210], [150, 168], [310, 210]].map(([x, y], i) => `<g opacity="${i === pos ? 1 : .55}"><ellipse cx="${x}" cy="${y}" rx="16" ry="5" fill="${i === pos ? '#16a34a' : '#0f172a'}"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="9" font-weight="800" fill="#fff">${i + 1}</text></g>`).join('')}</g>
  <rect x="146" y="30" width="8" height="64" fill="#475569"/><g class="tc-board"><rect x="112" y="14" width="76" height="46" rx="3" fill="url(#tbd)" stroke="#94a3b8" stroke-width="2" opacity=".95"/><rect x="136" y="32" width="28" height="20" fill="none" stroke="#ef4444" stroke-width="2"/></g>
  <g class="tc-net"><path d="M138 62 L142 82 L158 82 L162 62 M144 62 L147 82 M150 62 V82 M156 62 L153 82 M140 70 H160 M142 77 H158" stroke="#f1f5f9" stroke-width="1.2" fill="none"/></g>
  <ellipse cx="150" cy="62" rx="13" ry="3.5" fill="none" stroke="#ea580c" stroke-width="2.5" class="tc-rim"/>
  <ellipse class="tc-shadow" cx="150" cy="214" rx="10" ry="3" fill="#0006"/>
  <g class="tc-player"><g class="tc-body"><rect x="138" y="178" width="24" height="30" rx="9" fill="#2563eb"/><text x="150" y="198" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">23</text><circle cx="150" cy="170" r="9" fill="${skin}"/><path d="M140 182 L132 166 M160 182 L168 166" stroke="${skin}" stroke-width="5" stroke-linecap="round" class="tc-arms"/><path d="M143 207 L141 224 M157 207 L159 224" stroke="#1e3a8a" stroke-width="6" stroke-linecap="round" class="tc-legs"/></g></g>
  <g class="tc-ball2" transform="translate(150,162)"><g class="tc-spin"><circle r="8" fill="url(#tbl2)"/><path d="M-8 0H8M0-8V8M-5.6-5.6Q0 0-5.6 5.6M5.6-5.6Q0 0 5.6 5.6" stroke="#431407" stroke-width=".9" fill="none"/></g></g>
  <g class="tc-plus" opacity="0"><text x="150" y="44" text-anchor="middle" font-size="22" font-weight="900" fill="#22c55e" stroke="#052e16" stroke-width="1">+3</text></g></svg>`; };
// El servidor ya decidió; esto solo lo muestra (entra o rebota según la respuesta).
function tcAnimate(st, s, T, reduced) { const lb = st.querySelector('#tclbl'), svg = st.querySelector('svg'), ball = svg.querySelector('.tc-ball2'), spin = svg.querySelector('.tc-spin'), sh = svg.querySelector('.tc-shadow'), plus = svg.querySelector('.tc-plus');
  const label = () => { lb.style.display = ''; lb.className = 'anlbl ' + (s.made ? (s.money ? 'won gold' : 'won') : 'lost'); lb.textContent = s.made ? (s.money ? '¡TRIPLE! 🟡' : '¡TRIPLE!') : '¡FALLÓ!'; };
  if (reduced) { label(); return Promise.resolve(); }
  svg.classList.add('release'); const q = (a, c, b, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
  const segs = [{ from: [150, 162], ctl: [150, -40], to: [150, 58], ms: 900 }];
  if (s.made) segs.push({ from: [150, 58], ctl: [150, 66], to: [150, 92], ms: 380, net: true });
  else { const d = s.zone === 'temprano' ? -1 : 1; segs[0].to = [150 + 11 * d, 60]; segs.push({ from: segs[0].to, ctl: [150 + 20 * d, 30], to: [150 - 6 * d, 54], ms: 330 }, { from: [150 - 6 * d, 54], ctl: [150 + 30 * d, 36], to: [150 + 38 * d, 70], ms: 360 }, { from: [150 + 38 * d, 70], ctl: [150 + 70 * d, 90], to: [150 + 110 * d, 210], ms: 520 }); }
  return new Promise(done => { let i = 0, t0 = performance.now(), rot = 0;
    const step = now => { const g = segs[i], t = Math.min(1, (now - t0) / g.ms), x = q(g.from[0], g.ctl[0], g.to[0], t), y = q(g.from[1], g.ctl[1], g.to[1], t), sc = 0.55 + 0.45 * Math.max(0, Math.min(1, (y - 30) / 140)) * (y > 150 ? 1 : 0.9);
      rot += 9; ball.setAttribute('transform', `translate(${x},${y}) scale(${sc.toFixed(3)})`); spin.setAttribute('transform', `rotate(${rot})`);
      sh.setAttribute('cx', x); sh.setAttribute('cy', 214 - (214 - 100) * Math.min(1, (162 - Math.min(162, Math.max(y, 0))) / 300 + (i ? .6 : t * .6))); sh.setAttribute('rx', (10 * sc).toFixed(1));
      if (t >= 1) { if (g.net) { svg.classList.add('swish'); plus.setAttribute('opacity', 1); plus.classList.add('up'); } if (!s.made && i >= 1) svg.classList.add('clank'); i++; t0 = now; if (i >= segs.length) { label(); return setTimeout(done, 650); } }
      requestAnimationFrame(step); };
    requestAnimationFrame(step); }); }
async function tcView(B) {
  clearInterval(tcTimer); clearInterval(tcBarT); const d = await api('/tc'), T = d.tc, G = d.games, sel = tcScreen && G.find(g => g.id === tcScreen), back = () => { tcScreen = null; render(); };
  const left = g => `${Math.max(0, Math.ceil((g.expires - Date.now()) / 3600e3))} h`, rules = `${T.pos.length} posiciones en orden (${T.pos.map((p, i) => `${i + 1}) ${p.toLowerCase()}`).join(', ')}) × ${T.per} balones = ${T.total} tiros en ${T.ms / 1000} s. Cada triple vale ${T.ppm} puntos (máximo ${T.max}). Barra de potencia: mantén presionado y suelta en la zona verde, arriba (cambia cada tiro; verde ${Math.round(T.green.p * 100 || 85)}%, amarilla 50%, resto 10%; barra llena = muy tarde).`;
  const bar = () => `<div class="tc-bar"><div class="tc-zone"></div><div class="tc-mid"></div><i id="tcneedle"></i></div>`;
  const runBar = t0 => { const n = $('#tcneedle'); if (!n) return; tcBarT = setInterval(() => { const t = (Date.now() - t0) % T.bar, h = T.bar / 2; n.style.left = (t < h ? t / h : (T.bar - t) / h) * 100 + '%'; }, 16); };
  const posTxt = sh => T.pos.map((p, i) => { const L = sh.filter(x => x.pos === i); return `${i + 1}) ${p}: ${L.map(x => x.made ? (x.money ? '🟡' : '🟢') : '🔴').join('') || '—'} ${L.filter(x => x.made).length}/${T.per}`; }).join('<br>');
  if (sel && sel.status === 'done' && !localStorage['tc_seen_' + sel.id] && sel.me) { localStorage['tc_seen_' + sel.id] = 1;
    const st = [[sel.me.shots, 'Tú'], [sel.rivalShots || [], esc(sel.rival)]].flatMap(([sh, who]) => T.pos.map((p, i) => { const L = sh.filter(x => x.pos === i), m = L.filter(x => x.made).length;
      return { ms: 1600, lblAt: 900, ok: who === 'Tú' ? m >= 2 : m < 2, confetti: m >= 3, label: `${who}: ${m * T.ppm} pts`, text: `${who} · ${i + 1}) ${p}: ${m}/${T.per} triples (${m * T.ppm} pts)`, svg: COURT(i, 300, T.pos, { made: m > 0 }) }; }));
    (sel.tiebreak ? sel.tiebreak.hist : []).forEach((h, i) => st.push({ ms: 1700, lblAt: 900, ok: h.my && !h.rival || (h.my === h.rival), confetti: h.my && !h.rival, label: `Desempate ${i + 1}`, text: `Desempate ${i + 1}: tú ${h.my ? '✅ acertaste' : '❌ fallaste'} · ${esc(sel.rival)} ${h.rival ? '✅ acertó' : '❌ falló'}`, svg: COURT(1, 300, T.pos, { made: h.my }) }));
    return playSeq(B, `Three Contest vs ${esc(sel.rival)}`, st, () => tcView(B)); }
  if (sel && sel.status === 'done') { const w = sel.result === 'won', tie = sel.result === 'tie', tb = sel.tiebreak;
    B.innerHTML = `<div class="card rps-res ${w ? 'won' : tie ? '' : 'lost'}"><h2>Three Contest · ${w ? '✅ ¡Ganaste!' : tie ? '🤝 Empate' : '❌ Perdiste'}</h2>
      <div class="tc-big"><div><span class="small">Tú</span><b>${sel.me ? sel.me.points : 0}</b></div><div><span class="small">${esc(sel.rival)}</span><b>${sel.rivalPoints ?? 0}</b></div></div>
      <p>${sel.reason === 'abandono' ? (w ? 'Tu rival no tiró a tiempo (24 h). ' : 'No tiraste a tiempo (24 h). ') : ''}${sel.reason === 'desempate' ? `Se decidió en el desempate (${tb.hist.length} ronda(s)). ` : ''}${w ? `Te llevas el bote: 🪙 ${fmt(sel.stake * 2)}` : `Perdiste 🪙 ${fmt(sel.stake)}`}</p>
      <div class="opt"><span class="small"><b>Tus tiros</b><br>${posTxt(sel.me ? sel.me.shots : [])}</span></div><div class="opt"><span class="small"><b>${esc(sel.rival)}</b><br>${posTxt(sel.rivalShots || [])}</span></div>
      ${tb && tb.hist.length ? `<div class="opt"><span class="small"><b>Desempate</b><br>${tb.hist.map((h, i) => `Ronda ${i + 1}: tú ${h.my ? '✅' : '❌'} · rival ${h.rival ? '✅' : '❌'}`).join('<br>')}</span></div>` : ''}
      <button class="alt" id="rep">▶ Ver repetición</button><button id="rb">Volver a Three Contest</button></div>`;
    $('#rep').onclick = () => { delete localStorage['tc_seen_' + sel.id]; render(); }; $('#rb').onclick = back; return; }
  if (sel && sel.status === 'accepted') { const me = sel.me, tb = sel.tiebreak;
    const shootUI = (title, extra, isTb) => { const pos = isTb ? 1 : me.pos, prevPos = Number(sessionStorage['tc_pos_' + sel.id] ?? pos); sessionStorage['tc_pos_' + sel.id] = pos;
      const shotsHere = isTb ? 0 : me.shots.filter(x => x.pos === pos).length;
      B.innerHTML = `<div class="card"><h2>${title}</h2>${extra}<div class="tc3d" id="tcst">${SCENE(pos, prevPos)}<div class="tc-tag" id="tctag">${isTb ? 'Desempate · centro' : `${pos + 1}) ${T.pos[pos]} · balón ${Math.min(shotsHere + 1, T.per)}/${T.per}`}</div><div class="anlbl" id="tclbl" style="display:none"></div>
          <div class="tc-vbar"><div class="tc-y" id="tcy"></div><div class="tc-g" id="tcg"></div><div class="tc-fill" id="tcfill"></div></div></div>
        <div class="row"><button id="tcshot" class="big">🏀 Mantén presionado para tirar</button>${isTb ? '' : `<button class="alt" id="tcnext" style="flex:0 0 36%">Siguiente posición ➡</button>`}</div>
        <div class="small">Mantén presionado y suelta en la zona verde, arriba (cambia cada tiro). Si la barra se llena, el tiro sale solo: muy tarde. El resultado lo decide el servidor.</div><div class="small" id="tclog"></div>${chatBox('tc', sel.id)}<button class="alt" id="rb">Volver</button></div>`;
      $('#rb').onclick = back; mountChat(); let state = 'idle', t0 = 0, raf, green = null;
      const st = $('#tcst'), fill = $('#tcfill');
      const paintZone = g => { const G = T.green, y = $('#tcy'), gg = $('#tcg'); y.style.bottom = (g - G.width / 2 - G.yellow) + '%'; y.style.height = (G.width + 2 * G.yellow) + '%'; gg.style.bottom = (g - G.width / 2) + '%'; gg.style.height = G.width + '%'; };
      const press = async e => { e && e.preventDefault(); if (state !== 'idle') return; state = 'aim';
        const a = await api('/tc/aim', { id: sel.id }).catch(er => (flash(er.message), null)); if (!a) { state = 'idle'; return render(); }
        green = a.green; paintZone(green); t0 = performance.now(); st.classList.add('charging'); if (state === 'aim') state = 'hold';
        const tick = () => { if (state !== 'hold') return; const v = Math.min(100, (performance.now() - t0) / T.bar * 100); fill.style.height = v + '%'; if (v >= 100) return release(); raf = requestAnimationFrame(tick); }; tick(); };
      const release = async () => { if (state === 'aim') { state = 'pending-release'; return; } if (state !== 'hold') return; state = 'flying'; cancelAnimationFrame(raf); st.classList.remove('charging');
        try { const r = await api('/tc/shoot', { id: sel.id }), s = r.shot; fill.style.height = s.bar + '%';
          await tcAnimate(st, s, T, REDUCED()); $('#tclog').textContent = `${s.label} · barra ${s.bar}% (verde ${s.green - T.green.width / 2}–${s.green + T.green.width / 2}%) · ${s.made ? `¡TRIPLE! +${T.ppm}` : 'falló'}${r.points != null ? ` · total ${r.points}` : ''}`;
          await new Promise(k => setTimeout(k, REDUCED() ? 900 : 700)); if (isTb || r.done) return render(); render(); }
        catch (er) { flash(er.message); render(); } };
      const btn = $('#tcshot'); btn.onpointerdown = press; btn.onpointerup = btn.onpointerleave = () => { if (state === 'pending-release') { state = 'hold'; release(); } else release(); };
      btn.onkeydown = e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) press(e); }; btn.onkeyup = e => { if (e.key === ' ' || e.key === 'Enter') release(); };
      let y0; st.ontouchstart = e => { y0 = e.touches[0].clientY; press(); }; st.ontouchend = () => release();
      if ($('#tcnext')) $('#tcnext').onclick = async () => { try { await api('/tc/next', { id: sel.id }); render(); } catch (er) { flash(er.message); } }; };
    if (tb && tb.active) { if (tb.iShot) { B.innerHTML = `<div class="card"><h2>🏀 Desempate · ronda ${tb.round}</h2><p>Ya hiciste tu tiro. Esperando a ${esc(sel.rival)} (su tiro está oculto). Le quedan ${left({ expires: tb.expires })}.</p>${chatBox('tc', sel.id)}<button class="alt" id="rb">Volver</button></div>`; $('#rb').onclick = back; mountChat(); return; }
      return shootUI(`🏀 Desempate · ronda ${tb.round}`, `<p class="small">Empataron a ${me.points} puntos. Un solo tiro desde el centro, sin reloj. Si uno acierta y el otro falla, gana; si no, se repite. Tienes ${left({ expires: tb.expires })} o pierdes la serie.</p>${tb.hist.length ? `<div class="small">${tb.hist.map((h, i) => `Ronda ${i + 1}: tú ${h.my ? '✅' : '❌'} · rival ${h.rival ? '✅' : '❌'}`).join(' · ')}</div>` : ''}`, true); }
    if (!me) { B.innerHTML = `<div class="card"><h2>🏀 Three Contest vs ${esc(sel.rival)} · bote 🪙 ${fmt(sel.stake * 2)}</h2><div style="text-align:center">${COURT(-1, 300, T.pos)}</div><p class="small">${rules}</p><p><b>El reloj de ${T.ms / 1000} s lo lleva el servidor y corre aunque cierres la app.</b> Solo tienes un intento. ${sel.rivalStarted ? 'Tu rival ya empezó (su marcador está oculto).' : ''} Tienes ${left(sel)} para hacerlo o pierdes.</p>
        <button id="tcgo" class="big">▶ Empezar mi concurso</button>${chatBox('tc', sel.id)}<button class="alt" id="rb">Volver</button></div>`;
      $('#tcgo').onclick = async () => { if (!confirm(`¿Empezar? El reloj de ${T.ms / 1000} s arranca ya.`)) return; try { await api('/tc/start', { id: sel.id }); render(); } catch (e) { flash(e.message); } }; $('#rb').onclick = back; mountChat(); return; }
    if (!me.finished) { const end = Date.now() + me.left, inPos = me.shots.filter(x => x.pos === me.pos).length;
      shootUI(`🏀 ${me.pos + 1}) ${T.pos[me.pos]} · balón ${Math.min(inPos + 1, T.per)}/${T.per}`, `<div class="tc-big"><div><span class="small">Puntos</span><b id="tcpts">${me.points}</b></div><div><span class="small">Reloj</span><b id="tcclk">${Math.ceil(me.left / 1000)}</b></div></div><div class="tc-rack">${Array.from({ length: T.per }, (_, i) => { const x = me.shots.filter(s => s.pos === me.pos)[i]; return `<i class="${x ? (x.made ? 'in' : 'out') : ''} ${i === T.per - 1 ? 'money' : ''}"></i>`; }).join('')}</div>`);
      tcTimer = setInterval(() => { const c = $('#tcclk'); if (!c) return clearInterval(tcTimer); const l = Math.max(0, end - Date.now()); c.textContent = Math.ceil(l / 1000); c.classList.toggle('lost', l < 10000); if (!l) { clearInterval(tcTimer); setTimeout(render, 600); } }, 200);
      const nb = $('#tcnext'); if (inPos < T.per) { nb.disabled = true; nb.style.opacity = .5; } if (me.pos >= T.pos.length - 1) nb.style.display = 'none'; if (inPos >= T.per) { $('#tcshot').disabled = true; $('#tcshot').style.opacity = .5; }
      return; }
    B.innerHTML = `<div class="card"><h2>🏀 Three Contest vs ${esc(sel.rival)}</h2><div class="tc-big"><div><span class="small">Tus puntos</span><b>${me.points}</b></div><div><span class="small">${esc(sel.rival)}</span><b>?</b></div></div><p>Terminaste tu concurso. Esperando a ${esc(sel.rival)}; su marcador está oculto hasta que ambos terminen. Le quedan ${left(sel)}.</p><div class="opt"><span class="small">${posTxt(me.shots)}</span></div>${chatBox('tc', sel.id)}<button class="alt" id="rb">Volver</button></div>`; $('#rb').onclick = back; mountChat(); return; }
  const rec = G.filter(g => g.status === 'pending' && g.mine === 'received'), sent = G.filter(g => g.status === 'pending' && g.mine === 'sent'), play = G.filter(g => g.status === 'accepted'), past = G.filter(g => !['pending', 'accepted'].includes(g.status));
  const ST = { declined: 'Rechazado (sin cobro)', expired: 'Vencido (sin cobro)' }, todo = g => g.tiebreak && g.tiebreak.active ? (g.tiebreak.iShot ? '(desempate: esperando rival)' : '<b>· ¡desempate! tira</b>') : !g.me ? '<b>· haz tu concurso</b>' : g.me.finished ? '(esperando rival)' : '<b>· en curso</b>';
  B.innerHTML = `<button class="alt" id="toRetos" style="width:auto">← Retos</button><div class="card"><h2>🏀 Three Contest (antiguo)</h2>
    <p class="small">Ya no se pueden crear retos nuevos de este minijuego. Aquí solo puedes responder o terminar partidas que ya estaban abiertas.</p></div>
    <div class="card"><h2>Retos recibidos</h2>${rec.map(g => `<div class="opt"><span>${esc(g.rival)} te reta por 🪙 ${fmt(g.stake)} · <span class="small">${left(g)} para aceptar</span></span><span><button data-ac="${g.id}">Aceptar</button> <button class="alt" data-rj="${g.id}">Rechazar</button></span></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>En juego</h2>${play.map(g => `<div class="opt"><span>vs ${esc(g.rival)} · 🪙 ${fmt(g.stake)} ${todo(g)}</span><button data-go="${g.id}">Abrir</button></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>Retos enviados</h2>${sent.map(g => `<div class="opt"><span>A ${esc(g.rival)} por 🪙 ${fmt(g.stake)}</span><span class="small">${left(g)} para aceptar</span></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>Historial</h2>${past.map(g => `<div class="opt ${g.result === 'won' ? 'won' : g.result === 'lost' ? 'lost' : ''}"><span>vs ${esc(g.rival)} · 🪙 ${fmt(g.stake)}${g.status === 'done' ? ` · ${g.me ? g.me.points : 0}-${g.rivalPoints ?? 0}` : ''}</span><span>${g.status === 'done' ? `<a href="#" data-go="${g.id}">${g.result === 'won' ? '✅ ¡Ganaste!' : g.result === 'lost' ? '❌ Perdiste' : '🤝 Empate'}</a>` : ST[g.status]}</span></div>`).join('') || '<p class="small">Aún no hay concursos</p>'}</div>`;
  $('#toRetos').onclick = () => { gameSel = null; render(); };
  B.querySelectorAll('[data-ac],[data-rj]').forEach(b => b.onclick = async () => { const id = Number(b.dataset.ac || b.dataset.rj);
    try { await api('/tc/respond', { id, accept: !!b.dataset.ac }); if (b.dataset.ac) tcScreen = id; render(); } catch (e) { flash(e.message); } });
  B.querySelectorAll('[data-go]').forEach(b => b.onclick = e => { e.preventDefault(); tcScreen = Number(b.dataset.go); render(); }); }
// ---- Béisbol de una entrada ----
const EVN = { jonron: '¡JONRÓN!', ponche: '¡OUT! (strike sin swing)', out: '¡OUT! (swing a bola)', bola: 'BOLA', base: 'BASE POR BOLAS' }, BB_RULES = 'Strike = out. 3 outs terminan tu media entrada. Swing a strike = jonrón. 4 bolas sin swing = carrera. El out reinicia las bolas.';
const bbField = (e, ev) => `<svg viewBox="0 0 300 220" class="bb-an ${e}"><defs><radialGradient id="bgr" cx=".5" cy="1" r="1"><stop offset="0" stop-color="#4ade80"/><stop offset="1" stop-color="#14532d"/></radialGradient><radialGradient id="bbl" cx=".35" cy=".35"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d4d4d8"/></radialGradient></defs>
  <rect width="300" height="220" fill="#0f172a"/><path d="M150 215 L-20 50 Q150 -30 320 50 Z" fill="url(#bgr)"/><path d="M-20 50 Q150 -30 320 50" stroke="#a16207" stroke-width="7" fill="none"/>
  <path d="M150 200 L205 145 L150 90 L95 145 Z" fill="#b45309" stroke="#fef3c7" stroke-width="2"/>${[[150, 200], [205, 145], [150, 90], [95, 145]].map(([x, y]) => `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="#fff" transform="rotate(45 ${x} ${y})"/>`).join('')}<circle cx="150" cy="148" r="7" fill="#d97706"/>
  <g transform="translate(150,140)"><circle r="7" cy="-18" fill="#fcd34d"/><rect x="-7" y="-12" width="14" height="16" rx="5" fill="#dc2626"/></g>
  <g class="runner"><g><circle r="6" cy="-20" fill="#c68642"/><rect x="-6" y="-15" width="12" height="15" rx="5" fill="#2563eb"/></g></g>
  <g class="bat"><path d="M162 198 L192 176" stroke="#a16207" stroke-width="6" stroke-linecap="round"/></g><circle class="flash" cx="168" cy="190" r="16" fill="#fde047" opacity="0"/>
  <g class="ball"><circle cx="150" cy="148" r="5" fill="url(#bbl)" stroke="#ef4444" stroke-width=".8"/></g>
  <g class="cnt"><rect x="6" y="6" width="104" height="44" rx="8" fill="#000a"/><text x="14" y="24" fill="#fff" font-size="12" font-weight="600">Bolas ${ev.balls}/4</text><text x="14" y="42" fill="#fff" font-size="12" font-weight="600">Outs ${ev.outs}/3</text><text x="200" y="22" fill="#fff" font-size="13" font-weight="700">Carreras ${ev.runs}</text></g></svg>`;
const bbSteps = (g, myName, rivName) => { const out = [];
  for (const inn of g.innings) for (const [half, iBat] of [['top', g.iTop], ['bot', !g.iTop]]) { const H = inn[half], who = iBat ? 'Tú bateas' : `Batea ${esc(rivName)}`;
    out.push({ ms: 1100, ok: true, label: `${inn.n > 1 ? 'Extra · ' : ''}${half === 'top' ? 'Alta' : 'Baja'} ${inn.n}`, text: `${who} · ${half === 'top' ? 'parte alta' : 'parte baja'} de la entrada ${inn.n}`, svg: bbField('intro', { balls: 0, outs: 0, runs: 0 }) });
    H.ev.forEach((ev, i) => { const good = ev.e === 'jonron' || ev.e === 'base', ok = iBat ? good : !good;
      out.push({ ms: ev.e === 'jonron' ? 2600 : ev.e === 'base' ? 1500 : 900, lblAt: ev.e === 'jonron' ? 700 : 150, ok, confetti: ev.e === 'jonron' || ev.e === 'base', label: EVN[ev.e] + (good ? ' +1' : ''),
        text: `${who} · lanzamiento ${i + 1}: ${ev.p === 'strike' ? 'strike' : 'bola'} · ${ev.b === 'swing' ? 'swing' : 'no swing'} → ${EVN[ev.e]} (outs ${ev.outs}/3, bolas ${ev.balls}/4, carreras ${ev.runs})`, svg: bbField(ev.e, ev) }); }); }
  return out; };
async function bbView(B) {
  const d = await api('/bb'), G = d.games, sel = bbScreen && G.find(g => g.id === bbScreen), back = () => { bbScreen = null; render(); };
  const left = g => `${Math.max(0, Math.ceil((g.expires - Date.now()) / 3600e3))} h`;
  const score = g => { const rows = g.game.innings.map(n => { const my = g.iTop ? n.top.runs : n.bot.runs, rv = g.iTop ? n.bot.runs : n.top.runs; return [n.n, my, rv]; });
    return `<table class="bb-sb"><tr><th></th>${rows.map(r => `<th>${r[0]}</th>`).join('')}<th>C</th></tr><tr><td>Tú ${g.iTop ? '(alta)' : '(baja)'}</td>${rows.map(r => `<td>${r[1]}</td>`).join('')}<td><b>${g.game.my}</b></td></tr><tr><td>${esc(g.rival)}</td>${rows.map(r => `<td>${r[2]}</td>`).join('')}<td><b>${g.game.rival}</b></td></tr></table>`; };
  if (sel && sel.status === 'done' && sel.game && !localStorage['bb_seen_' + sel.id]) { localStorage['bb_seen_' + sel.id] = 1; return playSeq(B, `Béisbol de una entrada vs ${esc(sel.rival)}`, bbSteps({ ...sel.game, iTop: sel.iTop }, 'Tú', sel.rival), () => bbView(B)); }
  if (sel && sel.status === 'done') { const w = sel.result === 'won', tie = sel.result === 'tie';
    const txt = sel.game ? sel.game.innings.map(n => [['top', 'Alta'], ['bot', 'Baja']].map(([h, nm]) => { const mine = (h === 'top') === sel.iTop, H = n[h], k = H.ev.reduce((a, e) => (a[e.e] = (a[e.e] || 0) + 1, a), {});
      return `<div class="opt ${(H.runs > 0) === mine ? 'won' : 'lost'}"><span class="small">${nm} ${n.n} · ${mine ? 'Tú' : esc(sel.rival)}: ${H.runs} carrera(s) — ${k.jonron || 0} jonrón, ${k.base || 0} base por bolas, ${(k.ponche || 0) + (k.out || 0)} outs, ${H.ev.length} lanzamientos${H.ev[H.ev.length - 1]?.outs >= 3 ? ' (3 outs)' : ' (se acabaron los lanzamientos)'}</span></div>`; }).join('')).join('') : '';
    B.innerHTML = `<div class="card rps-res ${w ? 'won' : tie ? '' : 'lost'}"><h2>Béisbol de una entrada · ${w ? '✅ ¡Ganaste!' : tie ? '🤝 Empate' : '❌ Perdiste'}</h2>${sel.game ? score(sel) : ''}
      <p>${sel.reason === 'abandono' ? (w ? 'Tu rival no mandó su plan a tiempo. ' : 'No mandaste tu plan a tiempo (24 h). ') : ''}${w ? `Te llevas el bote: 🪙 ${fmt(sel.stake * 2)}` : tie ? `Empate tras todas las entradas extra: se devolvió 🪙 ${fmt(sel.stake)} a cada uno` : `Perdiste 🪙 ${fmt(sel.stake)}`}</p>${txt}
      ${sel.game ? '<button class="alt" id="rep">▶ Ver repetición</button>' : ''}<button id="rb">Volver a Béisbol</button></div>`;
    if ($('#rep')) $('#rep').onclick = () => { delete localStorage['bb_seen_' + sel.id]; render(); }; $('#rb').onclick = back; return; }
  if (sel && sel.status === 'accepted') { const pl = { pitch: Array(d.n).fill(null), bat: Array(d.n).fill(null) };
    const draw = () => { const ready = pl.pitch.every(Boolean) && pl.bat.every(Boolean);
      B.innerHTML = `<div class="card"><h2>⚾ Béisbol vs ${esc(sel.rival)} · bote 🪙 ${fmt(sel.stake * 2)}</h2>${sel.iSent ? `<p>Ya mandaste tu plan (no se puede cambiar). Esperando a ${esc(sel.rival)}… su plan está oculto. Le quedan ${left(sel)}.</p>`
        : `<p class="small">Bateas en la parte ${sel.iTop ? 'alta' : 'baja'}. Arma tu plan secreto de ${d.n} lanzamientos y ${d.n} decisiones; se manda una sola vez. ${sel.rivalSent ? 'Tu rival ya mandó el suyo.' : ''} Tienes ${left(sel)} o pierdes.</p>
        <div class="bb-rules">${BB_RULES}</div><div class="small">Detalle: strike + swing = jonrón (+1, no es out) · strike sin swing = out · swing a bola = out · 4 bolas sin out = +1 carrera (las bolas vuelven a 0) · cada out reinicia las bolas a 0 · los outs se mantienen toda la media entrada · también termina si se acaban los 15 lanzamientos.</div>
        <h3>🎯 Como pitcher</h3><div class="bb-grid">${pl.pitch.map((v, i) => `<button class="${v ? '' : 'alt'} ${v === 'strike' ? 'red' : ''}" data-pi="${i}">${i + 1}<br>${v ? (v === 'strike' ? 'Strike' : 'Bola') : '—'}</button>`).join('')}</div>
        <h3>🏏 Como bateador</h3><div class="bb-grid">${pl.bat.map((v, i) => `<button class="${v ? '' : 'alt'}" data-bi="${i}">${i + 1}<br>${v ? (v === 'swing' ? 'Swing' : 'No swing') : '—'}</button>`).join('')}</div>
        <div class="row"><button class="alt" id="rnd">🎲 Al azar</button><button id="bgo" ${ready ? '' : 'disabled style="opacity:.5"'}>Mandar plan</button></div>`}${chatBox('bb', sel.id)}<button class="alt" id="rb">Volver</button></div>`;
      B.querySelectorAll('[data-pi]').forEach(b => b.onclick = () => { const i = +b.dataset.pi; pl.pitch[i] = pl.pitch[i] === 'bola' ? 'strike' : 'bola'; draw(); });
      B.querySelectorAll('[data-bi]').forEach(b => b.onclick = () => { const i = +b.dataset.bi; pl.bat[i] = pl.bat[i] === 'no' ? 'swing' : 'no'; draw(); });
      if ($('#rnd')) $('#rnd').onclick = () => { pl.pitch = pl.pitch.map(() => Math.random() < .5 ? 'bola' : 'strike'); pl.bat = pl.bat.map(() => Math.random() < .5 ? 'swing' : 'no'); draw(); };
      if ($('#bgo')) $('#bgo').onclick = async () => { if (!confirm('¿Mandar el plan? No se puede cambiar.')) return; try { await api('/bb/plan', { id: sel.id, ...pl }); render(); } catch (e) { flash(e.message); } };
      $('#rb').onclick = back; mountChat(); };
    draw(); return; }
  const rec = G.filter(g => g.status === 'pending' && g.mine === 'received'), sent = G.filter(g => g.status === 'pending' && g.mine === 'sent'), play = G.filter(g => g.status === 'accepted'), past = G.filter(g => !['pending', 'accepted'].includes(g.status));
  const ST = { declined: 'Rechazado (sin cobro)', expired: 'Vencido (sin cobro)' };
  B.innerHTML = `<button class="alt" id="toRetos" style="width:auto">← Retos</button><div class="card"><h2>⚾ Béisbol (antiguo)</h2>
    <p class="small">Ya no se pueden crear retos nuevos de este minijuego. Aquí solo puedes responder o terminar partidas que ya estaban abiertas.</p></div>
    <div class="card"><h2>Retos recibidos</h2>${rec.map(g => `<div class="opt"><span>${esc(g.rival)} te reta por 🪙 ${fmt(g.stake)} · <span class="small">${left(g)} para aceptar</span></span><span><button data-ac="${g.id}">Aceptar</button> <button class="alt" data-rj="${g.id}">Rechazar</button></span></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>En juego</h2>${play.map(g => `<div class="opt"><span>vs ${esc(g.rival)} · 🪙 ${fmt(g.stake)} ${g.iSent ? '<span class="small">(esperando rival)</span>' : '<b>· manda tu plan</b>'}</span><button data-go="${g.id}">${g.iSent ? 'Ver' : 'Jugar'}</button></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>Retos enviados</h2>${sent.map(g => `<div class="opt"><span>A ${esc(g.rival)} por 🪙 ${fmt(g.stake)}</span><span class="small">${left(g)} para aceptar</span></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>Historial</h2>${past.map(g => `<div class="opt ${g.result === 'won' ? 'won' : g.result === 'lost' ? 'lost' : ''}"><span>vs ${esc(g.rival)} · 🪙 ${fmt(g.stake)}${g.game ? ` · ${g.game.my}-${g.game.rival}` : ''}</span><span>${g.status === 'done' ? `<a href="#" data-go="${g.id}">${g.result === 'won' ? '✅ ¡Ganaste!' : g.result === 'lost' ? '❌ Perdiste' : '🤝 Empate'}</a>` : ST[g.status]}</span></div>`).join('') || '<p class="small">Aún no hay partidos</p>'}</div>`;
  $('#toRetos').onclick = () => { gameSel = null; render(); };
  B.querySelectorAll('[data-ac],[data-rj]').forEach(b => b.onclick = async () => { const id = Number(b.dataset.ac || b.dataset.rj);
    try { await api('/bb/respond', { id, accept: !!b.dataset.ac }); if (b.dataset.ac) bbScreen = id; render(); } catch (e) { flash(e.message); } });
  B.querySelectorAll('[data-go]').forEach(b => b.onclick = e => { e.preventDefault(); bbScreen = Number(b.dataset.go); render(); }); }
async function retosMenu(B) {
  const [r, p, q, z] = await Promise.all([api('/rps'), api('/pen'), api('/bb'), api('/tc')]);
  const pend = d => d.games.filter(g => g.status === 'pending' && g.mine === 'received').length;
  const live = d => d.games.filter(g => g.status === 'pending' || g.status === 'accepted');
  const turn = d => d.games.filter(g => g.status === 'accepted' && !(g.myPick || g.iPlayed || g.iSent || (g.me && g.me.finished && !(g.tiebreak && g.tiebreak.active && !g.tiebreak.iShot)))).length;
  const tile = (k, ic, n, d, legacy) => `<button class="alt retot${legacy ? ' legacy' : ''}" data-gm="${k}">${ic}<b>${n}</b><span class="small">${pend(d) ? `📩 ${pend(d)} reto(s) recibido(s)` : ''}${turn(d) ? ` · 🎯 te toca en ${turn(d)}` : (!pend(d) && live(d).length ? ` · ${live(d).length} en curso` : '')}</span></button>`;
  const legacyTiles = [['pen', 'Tanda de penaltis (antiguo)', p], ['bb', 'Béisbol (antiguo)', q], ['tc', 'Three Contest (antiguo)', z]]
    .filter(([, , d]) => live(d).length).map(([k, n, d]) => tile(k, '<span class="legacy-dot">⏳</span>', n, d, true)).join('');
  const ruTile = `<button class="alt retot" data-gm="roulette"><img class="reto-icon rl-game-icon" src="/icons/roulette-icon.png" srcset="/icons/roulette-icon.png 1x, /icons/roulette-icon@2x.png 2x" width="88" height="88" alt="Ruleta" decoding="async"><b>Ruleta</b><span class="small">En vivo · un solo cero</span></button>`;
  B.innerHTML = `<div class="card"><h2>⚔️ Retos</h2><p class="small">Juega piedra, papel o tijera, o entra a la ruleta en vivo (monedas de juego, mesa compartida).</p>
    <div class="retos">${tile('rps', `<img class="reto-icon rps-game-icon" src="/img/rps/tile.webp" width="88" height="88" alt="Piedra papel o tijera" decoding="async">`, 'Piedra, papel o tijera', r, false)}${ruTile}</div>
    ${legacyTiles ? `<div class="small" style="margin-top:10px">Retos antiguos aún abiertos (solo para terminar o responder; ya no se pueden crear nuevos):</div><div class="retos">${legacyTiles}</div>` : ''}
  </div>`;
  B.querySelectorAll('[data-gm]').forEach(b => b.onclick = () => { gameSel = b.dataset.gm; render(); });
}
// ---- Tanda de penaltis ----
const ZN = { izquierda: 'Izquierda', centro: 'Centro', derecha: 'Derecha' }, ZX = { izquierda: 55, centro: 120, derecha: 185 };
const GOAL = (shot, save, w = 240, goal) => `<svg viewBox="0 0 240 150" width="${w}" style="max-width:100%"><defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4ade80"/><stop offset="1" stop-color="#15803d"/></linearGradient><pattern id="net" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 0L10 10M10 0L0 10" stroke="#fff" stroke-opacity=".25"/></pattern></defs>
  <rect width="240" height="150" fill="url(#gg)" rx="10"/><rect x="20" y="18" width="200" height="92" fill="url(#net)" stroke="#f8fafc" stroke-width="6" stroke-linejoin="round"/><path d="M86 18V110M153 18V110" stroke="#fff" stroke-opacity=".35" stroke-dasharray="4 4"/>
  <path d="M10 112H230" stroke="#fff" stroke-width="3"/>${save ? `<g transform="translate(${ZX[save]},62)"><circle r="11" cy="-26" fill="#fde68a"/><rect x="-16" y="-14" width="32" height="40" rx="10" fill="#f97316"/><path d="M-16 -8L-34 -24M16 -8L34 -24" stroke="#f97316" stroke-width="8" stroke-linecap="round"/></g>` : ''}
  ${shot ? `<g transform="translate(${ZX[shot]},${goal === false ? 40 : 75})"><circle r="10" fill="#fff" stroke="#111" stroke-width="2"/><path d="M-4-3l4-3 4 3-1.5 5h-5z" fill="#111"/></g>` : '<g transform="translate(120,132)"><circle r="10" fill="#fff" stroke="#111" stroke-width="2"/><path d="M-4-3l4-3 4 3-1.5 5h-5z" fill="#111"/></g>'}</svg>`;
async function penView(B) {
  const d = await api('/pen'), G = d.games, sel = penScreen && G.find(g => g.id === penScreen), back = () => { penScreen = null; render(); };
  const left = g => `${Math.max(0, Math.ceil((g.expires - Date.now()) / 3600e3))} h`;
  if (sel && sel.rounds.length && Number(localStorage['pen_seen_' + sel.id] || 0) < sel.rounds.length) { const r = sel.rounds[sel.rounds.length - 1]; localStorage['pen_seen_' + sel.id] = sel.rounds.length;
    return playSeq(B, `Tanda de penaltis · Ronda ${r.n}`, [penStep(r.myShot, r.rivalSave, r.myGoal, 'Tu tiro'), penStep(r.rivalShot, r.mySave, r.rivalGoal, `Tiro de ${esc(sel.rival)}`, true)], () => penView(B)); }
  const board = g => `<div class="pen-sb"><span>Tú <b>${g.myGoals}</b></span><span>Ronda ${Math.min(g.round, Math.max(5, g.round))}${g.round > 5 ? ' · muerte súbita' : ' de 5'}</span><span><b>${g.rivalGoals}</b> ${esc(g.rival)}</span></div>
    <div class="pen-dots">${g.rounds.map(r => `<span title="Ronda ${r.n}">${r.myGoal ? '⚽' : '🧤'}</span>`).join('')}</div><div class="pen-dots">${g.rounds.map(r => `<span>${r.rivalGoal ? '⚽' : '🧤'}</span>`).join('')}</div>`;
  const hist = g => g.rounds.map(r => `<div class="opt ${r.myGoal ? 'won' : 'lost'}"><span class="small">R${r.n} · Tu tiro ${ZN[r.myShot]} vs su atajada ${ZN[r.rivalSave]}: ${r.myGoal ? '⚽ Gol' : '🧤 Atajada'}</span></div><div class="opt ${r.rivalGoal ? 'lost' : 'won'}"><span class="small">R${r.n} · Su tiro ${ZN[r.rivalShot]} vs tu atajada ${ZN[r.mySave]}: ${r.rivalGoal ? '⚽ Gol' : '🧤 ¡Atajaste!'}</span></div>`).reverse().join('');
  if (sel && sel.status === 'done') { const w = sel.result === 'won', last = sel.rounds[sel.rounds.length - 1];
    B.innerHTML = `<div class="card rps-res ${w ? 'won' : 'lost'}"><h2>Tanda de penaltis · ${w ? '✅ ¡Ganaste!' : '❌ Perdiste'}</h2>${board(sel)}${last ? GOAL(last.myShot, last.rivalSave, 240, last.myGoal) : ''}
      <p>${sel.reason === 'abandono' ? (w ? 'Tu rival no jugó a tiempo. ' : 'No jugaste a tiempo (24 h). ') : ''}${w ? `Te llevas el bote: 🪙 ${fmt(sel.stake * 2)}` : `Perdiste 🪙 ${fmt(sel.stake)}`}</p>${hist(sel)}<button id="rb">Volver a Tanda de penaltis</button></div>`;
    $('#rb').onclick = back; return; }
  if (sel && sel.status === 'accepted') { let shot = null, save = null;
    const draw = () => { B.innerHTML = `<div class="card"><h2>Tanda de penaltis vs ${esc(sel.rival)} · bote 🪙 ${fmt(sel.stake * 2)}</h2>${board(sel)}
      ${sel.iPlayed ? `<p>Ya jugaste esta ronda. Esperando a ${esc(sel.rival)}… (sus elecciones están ocultas). Le quedan ${left(sel)}.</p>${GOAL(null, null)}`
      : `<p class="small">Elige en secreto dónde tiras y dónde atajas. ${sel.rivalPlayed ? 'Tu rival ya jugó esta ronda.' : ''} Tienes ${left(sel)} o pierdes la serie.</p>${GOAL(shot, save)}
      <div class="small">⚽ Tu tiro</div><div class="row">${Object.keys(ZN).map(z => `<button class="${shot === z ? '' : 'alt'}" data-sh="${z}">${ZN[z]}</button>`).join('')}</div>
      <div class="small">🧤 Tu atajada</div><div class="row">${Object.keys(ZN).map(z => `<button class="${save === z ? '' : 'alt'}" data-sv="${z}">${ZN[z]}</button>`).join('')}</div>
      <button id="pgo" ${shot && save ? '' : 'disabled style="opacity:.5"'}>Confirmar ronda ${sel.round}</button>`}${chatBox('pen', sel.id)}${hist(sel)}<button class="alt" id="rb">Volver</button></div>`; mountChat();
      B.querySelectorAll('[data-sh]').forEach(b => b.onclick = () => { shot = b.dataset.sh; draw(); }); B.querySelectorAll('[data-sv]').forEach(b => b.onclick = () => { save = b.dataset.sv; draw(); });
      if ($('#pgo')) $('#pgo').onclick = async () => { try { await api('/pen/play', { id: sel.id, shot, save }); render(); } catch (e) { flash(e.message); } }; $('#rb').onclick = back; };
    draw(); return; }
  const rec = G.filter(g => g.status === 'pending' && g.mine === 'received'), sent = G.filter(g => g.status === 'pending' && g.mine === 'sent'), play = G.filter(g => g.status === 'accepted'), past = G.filter(g => !['pending', 'accepted'].includes(g.status));
  const ST = { declined: 'Rechazado (sin cobro)', expired: 'Vencido (sin cobro)' };
  B.innerHTML = `<button class="alt" id="toRetos" style="width:auto">← Retos</button><div class="card"><h2>⚽ Tanda de penaltis (antiguo)</h2>
    <p class="small">Ya no se pueden crear retos nuevos de este minijuego. Aquí solo puedes responder o terminar partidas que ya estaban abiertas.</p></div>
    <div class="card"><h2>Retos recibidos</h2>${rec.map(g => `<div class="opt"><span>${esc(g.rival)} te reta por 🪙 ${fmt(g.stake)} · <span class="small">${left(g)} para aceptar</span></span><span><button data-ac="${g.id}">Aceptar</button> <button class="alt" data-rj="${g.id}">Rechazar</button></span></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>En juego</h2>${play.map(g => `<div class="opt"><span>vs ${esc(g.rival)} · ${g.myGoals}-${g.rivalGoals} · ronda ${g.round} ${g.iPlayed ? '<span class="small">(esperando rival)</span>' : '<b>· te toca</b>'}</span><button data-go="${g.id}">${g.iPlayed ? 'Ver' : 'Jugar'}</button></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>Retos enviados</h2>${sent.map(g => `<div class="opt"><span>A ${esc(g.rival)} por 🪙 ${fmt(g.stake)}</span><span class="small">${left(g)} para aceptar</span></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>Historial</h2>${past.map(g => `<div class="opt ${g.result || ''}"><span>vs ${esc(g.rival)} · 🪙 ${fmt(g.stake)}${g.status === 'done' ? ` · ${g.myGoals}-${g.rivalGoals}` : ''}</span><span>${g.status === 'done' ? `<a href="#" data-go="${g.id}">${g.result === 'won' ? '✅ ¡Ganaste!' : '❌ Perdiste'}</a>` : ST[g.status]}</span></div>`).join('') || '<p class="small">Aún no hay series</p>'}</div>`;
  $('#toRetos').onclick = () => { gameSel = null; render(); };
  B.querySelectorAll('[data-ac],[data-rj]').forEach(b => b.onclick = async () => { const id = Number(b.dataset.ac || b.dataset.rj);
    try { await api('/pen/respond', { id, accept: !!b.dataset.ac }); if (b.dataset.ac) penScreen = id; render(); } catch (e) { flash(e.message); } });
  B.querySelectorAll('[data-go]').forEach(b => b.onclick = e => { e.preventDefault(); penScreen = Number(b.dataset.go); render(); }); }
// Supplied character artwork; shared by choices and revealed results only.
const HAND = (k, z = 104) => {
  const labels = { piedra: 'Piedra', papel: 'Papel', tijera: 'Tijera' };
  if (!Object.hasOwn(labels, k)) return '';
  return `<img class="rps-character" src="/img/rps/${k}.webp" width="${z}" height="${z}" alt="${labels[k]}" decoding="async">`;
};
const RPSN = { piedra: 'Piedra', papel: 'Papel', tijera: 'Tijera' };
async function gamesView(B) {
  const d = await api('/rps'), G = d.games, sel = rpsScreen && G.find(g => g.id === rpsScreen);
  const left = g => { const h = Math.max(0, Math.ceil((g.expires - Date.now()) / 3600e3)); return `${h} h para aceptar`; };
  if (sel && sel.status === 'done') { // Pantalla 3: resultado
    const cl = sel.result === 'ganaste' ? 'won' : sel.result === 'perdiste' ? 'lost' : '';
    B.innerHTML = `<div class="card rps-res ${cl}"><h2>${sel.result === 'ganaste' ? '✅ ¡Ganaste!' : sel.result === 'perdiste' ? '❌ Perdiste' : '🤝 Empate'}</h2>
      <div class="rps-vs"><div>${HAND(sel.myPick, 110)}<div>Tú: ${RPSN[sel.myPick]}</div></div><b>VS</b><div>${HAND(sel.rivalPick, 110)}<div>${esc(sel.rival)}: ${RPSN[sel.rivalPick]}</div></div></div>
      <p>${sel.result === 'ganaste' ? `Te llevas el bote: 🪙 ${fmt(sel.stake * 2)}` : sel.result === 'perdiste' ? `Perdiste 🪙 ${fmt(sel.stake)}` : `Se devolvió 🪙 ${fmt(sel.stake)} a cada uno`}</p><button id="rb">Volver a Piedra, papel o tijera</button></div>`;
    $('#rb').onclick = () => { rpsScreen = null; render(); }; return; }
  if (sel && sel.status === 'accepted') { // Pantalla 2: elegir
    B.innerHTML = `<div class="card"><h2>Elige contra ${esc(sel.rival)} · 🪙 ${fmt(sel.stake)}</h2>${sel.myPick ? `<p>Elegiste <b>${RPSN[sel.myPick]}</b>. Esperando a ${esc(sel.rival)}… (su elección está oculta)</p><div class="rps-vs">${HAND(sel.myPick, 110)}</div>`
      : `<p class="small">Tu elección queda guardada en secreto hasta que ambos elijan.${sel.rivalPicked ? ' Tu rival ya eligió.' : ''}</p><div class="rps-pick">${['piedra', 'papel', 'tijera'].map(k => `<button class="alt" data-pk="${k}">${HAND(k)}<div>${RPSN[k]}</div></button>`).join('')}</div>`}
      ${chatBox('rps', sel.id)}<button class="alt" id="rb">Volver</button></div>`; mountChat();
    B.querySelectorAll('[data-pk]').forEach(b => b.onclick = async () => { try { await api('/rps/pick', { id: sel.id, pick: b.dataset.pk }); render(); } catch (e) { flash(e.message); } });
    $('#rb').onclick = () => { rpsScreen = null; render(); }; return; }
  // Pantalla 1: retar + pendientes + historial
  const rec = G.filter(g => g.status === 'pending' && g.mine === 'received'), sent = G.filter(g => g.status === 'pending' && g.mine === 'sent'), play = G.filter(g => g.status === 'accepted'), hist = G.filter(g => !['pending', 'accepted'].includes(g.status));
  const ST = { done: '', declined: 'Rechazado (devuelto)', expired: 'Vencido (devuelto)' };
  B.innerHTML = `<button class="alt" id="toRetos" style="width:auto">← Retos</button><div class="card"><h2 class="rps-h2"><span class="rps-trio sm">${HAND('piedra', 36)}${HAND('papel', 36)}${HAND('tijera', 36)}</span> Piedra, papel o tijera</h2><p class="small">Reta a un amigo. Tu apuesta se retiene al retar; tiene 24 h para aceptar. El ganador se lleva todo el bote; empate devuelve.</p>
    <div class="row"><select id="ro">${d.friends.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select><input id="rs" type="number" min="${d.min}" max="${d.max}" step="1" placeholder="Apuesta (${d.min}–${fmt(d.max)})"><button id="rgo">Retar</button></div>
    <div class="small">Mínimo 🪙 ${fmt(d.min)} · máximo 🪙 ${fmt(d.max)} · tienes 🪙 ${fmt(me.coins)}</div></div>
    <div class="card"><h2>Retos recibidos</h2>${rec.map(g => `<div class="opt"><span>${esc(g.rival)} te reta por 🪙 ${fmt(g.stake)} · <span class="small">${left(g)}</span></span><span><button data-ac="${g.id}">Aceptar</button> <button class="alt" data-rj="${g.id}">Rechazar</button></span></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>Por jugar</h2>${play.map(g => `<div class="opt"><span>vs ${esc(g.rival)} · 🪙 ${fmt(g.stake)} ${g.myPick ? '<span class="small">(ya elegiste)</span>' : ''}</span><button data-go="${g.id}">${g.myPick ? 'Ver' : 'Elegir'}</button></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>Retos enviados</h2>${sent.map(g => `<div class="opt"><span>A ${esc(g.rival)} por 🪙 ${fmt(g.stake)}</span><span class="small">${left(g)}</span></div>`).join('') || '<p class="small">Ninguno</p>'}</div>
    <div class="card"><h2>Historial</h2>${hist.map(g => `<div class="opt ${g.result === 'ganaste' ? 'won' : g.result === 'perdiste' ? 'lost' : ''}"><span>vs ${esc(g.rival)} · 🪙 ${fmt(g.stake)}</span><span>${g.status === 'done' ? `<a href="#" data-go="${g.id}">${g.result === 'ganaste' ? '✅ ¡Ganaste!' : g.result === 'perdiste' ? '❌ Perdiste' : '🤝 Empate'}</a>` : ST[g.status]}</span></div>`).join('') || '<p class="small">Aún no hay partidas</p>'}</div>`;
  $('#toRetos').onclick = () => { gameSel = null; render(); };
  $('#rgo').onclick = async () => { const v = Number($('#rs').value); if (!Number.isInteger(v) || v < d.min || v > d.max) return flash(`La apuesta debe ser entre ${d.min} y ${fmt(d.max)}`);
    try { await api('/rps', { opponentId: Number($('#ro').value), stake: v }); render(); } catch (e) { flash(e.message); } };
  B.querySelectorAll('[data-ac],[data-rj]').forEach(b => b.onclick = async () => { const id = Number(b.dataset.ac || b.dataset.rj);
    try { await api('/rps/respond', { id, accept: !!b.dataset.ac }); if (b.dataset.ac) rpsScreen = id; render(); } catch (e) { flash(e.message); } });
  B.querySelectorAll('[data-go]').forEach(b => b.onclick = e => { e.preventDefault(); rpsScreen = Number(b.dataset.go); render(); });
}

// Header: current balance (cash icon) + bank debt (card icon). One balance today; not separate wallets.
function bankBanner(k) { if (!k) return '';
  const warn = k.state === 'closed_permanent' ? '🔒 Préstamos cerrados por 5 bancarrotas.' : k.state === 'loan_limit' ? '⛔ Ya usaste tus 10 préstamos. No puedes pedir más.' : '';
  const debt = k.debt > 0;
  return `<div class="bank-banner ${debt ? 'debt' : 'ok'}">
    <span title="Saldo">💵 Saldo <b>${fmt(me.coins)}</b></span> <span class="bb-sep">·</span> <span title="Deuda con el banco">💳 ${debt ? `Deuda <b>${fmt(k.debt)}</b>` : 'Al día con el banco'}</span><span class="bb-badge" aria-hidden="true">${debt ? '!' : '✓'}</span>${warn ? `<div class="small bb-warn" style="font-weight:600">${warn}</div>` : ''}</div>`; }
async function bankView(B) {
  const b = await api('/bank'), when = t => new Date(t).toLocaleString('es-US', { timeZone: 'America/New_York' }) + ' (hora de Nueva York)';
  const stateTxt = b.state === 'closed_permanent' ? (b.adminResetsLeft ? '🔒 Préstamos cerrados por 5 bancarrotas. Solo el administrador puede aprobar tu único nuevo comienzo. Puedes pagar tu deuda.' : '🔒 Préstamos cerrados permanentemente. Puedes pagar tu deuda.') : b.state === 'loan_limit' ? '⛔ Ya usaste tus 10 préstamos. No puedes pedir más.' : '🏦 Banco abierto';
  const kinds = { loan: 'Préstamo', repay: 'Pago automático (sistema anterior)', repay_manual: 'Pago de deuda', penalty_refund: 'Puntos devueltos (préstamo pagado)', bankruptcy: 'Bancarrota', fresh_start: 'Nuevo comienzo (admin)' };
  B.innerHTML = `<div class="card"><h2>🏦 Banco</h2><p>${stateTxt}</p>
    <div>💵 Saldo: <b>${fmt(b.coins)}</b> · 💳 Deuda: <b>${fmt(b.debt)}</b></div>
    <div class="small">Préstamos: ${b.loans}/${b.maxLoans || 10} · Máximo actual: ${fmt(b.maxLoan || 0)} · Pagados a tiempo: ${b.onTime || 0} · Bancarrotas: ${b.bankruptcies}/5${b.markUntil ? ` · Marca de bancarrota hasta ${esc(when(b.markUntil))}` : ''} · Penalización actual: −${b.penalty} pts${b.dueAt && b.debt > 0 ? ` · Para subir el tope, paga a tiempo (1 mes, hora de Nueva York): hasta ${esc(when(b.dueAt))}` : ''}</div>
    <p class="small">Puedes pedir hasta ${b.maxLoans || 10} préstamos en total. El tope empieza en ${fmt(b.loanBase || 100000)} y se duplica con cada préstamo pagado a tiempo (1 mes, hora de Nueva York); si pagas tarde, el tope no sube. Si no tienes deuda y te quedan préstamos, puedes pedir otro. Cada préstamo resta ${b.loanPenalty} puntos y te los devuelve una vez cuando queda pagado por completo (se paga primero el más antiguo). Las ganancias de apuestas y retos son completamente tuyas. La deuda se paga cuando tú decidas con «Pagar deuda completa». La bancarrota solo está disponible si tienes deuda y no te alcanza el saldo: borra la deuda y deja una marca de −${b.markPenalty} puntos durante 1 mes. Tus apuestas pendientes y tu historial no cambian.</p>
    ${b.canLoan ? `<input id="loanAmt" type="number" min="1" max="${b.maxLoan}" step="1" inputmode="numeric" placeholder="Monto (1 a ${fmt(b.maxLoan)})"><button id="loanGo">Pedir préstamo</button>` : ''}
    ${b.debt > 0 ? `<button id="payGo"${b.canPayFull ? '' : ' disabled'}>Pagar deuda completa (${fmt(b.debt)})</button>${b.canPayFull ? '' : `<div class="small">Necesitas ${fmt(b.debt)} de saldo para pagarla completa; tienes ${fmt(b.coins)}.</div>`}` : ''}
    ${b.canBankrupt ? `<button class="alt" id="bkGo">Declarar bancarrota (${b.bankruptciesLeft} restantes)</button>` : ''}</div>
    <div class="card"><h3>Movimientos</h3>${(b.ledger || []).map(x => `<div class="small">${esc(when(x.ts))} · ${kinds[x.kind] || esc(x.kind)} ${fmt(x.amount)} · deuda ${fmt(x.debt_after)}</div>`).join('') || '<div class="small">Sin movimientos.</div>'}</div>`;
  if ($('#loanGo')) $('#loanGo').onclick = async () => { try { const r = await api('/bank/loan', { amount: Number($('#loanAmt').value) }); if (r.error) throw new Error(r.error); render(); } catch (e) { flash(e.message); } };
  if ($('#payGo')) $('#payGo').onclick = async e => { const btn = e.currentTarget; if (btn.disabled) return;
    if (!confirm(`¿Pagar toda tu deuda?\n\nPagas: ${fmt(b.debt)}\nSaldo actual: ${fmt(b.coins)}\nSaldo después: ${fmt(b.coins - b.debt)}`)) return;
    btn.disabled = true; try { const r = await api('/bank/pay', { expectedDebt: b.debt }); if (r.error) throw new Error(r.error); render(); } catch (e2) { btn.disabled = false; flash(e2.message); } };
  if ($('#bkGo')) $('#bkGo').onclick = async () => { if (!confirm('¿Declarar bancarrota? Solo si no te alcanza para pagar. Se borra tu deuda y tus préstamos, y tendrás −20 puntos durante 1 mes.')) return; try { const r = await api('/bank/bankruptcy', {}); if (r.error) throw new Error(r.error); render(); } catch (e) { flash(e.message); } };
}
async function adminBankCard() {
  const us = await api('/admin/bank');
  return `<div class="card"><h2>Banco: jugadores con 5 bancarrotas</h2><p class="small">Decisión manual del administrador. El nuevo comienzo pone el saldo en 0 y borra deuda, préstamos, bancarrotas, marca y penalizaciones del banco. Conserva victorias, derrotas, historial y apuestas pendientes. Solo una vez por jugador.</p>
    ${us.map(u => `<div class="small">@${esc(u.username)} · saldo ${fmt(u.coins)} · ${u.eligible ? `<button class="alt" data-fresh="${u.id}">Aprobar nuevo comienzo</button>` : 'ya usó su nuevo comienzo: cerrado permanentemente'}</div>`).join('') || '<div class="small">Nadie.</div>'}</div>`;
}

if (typeof document !== 'undefined') document.addEventListener('click', e => {
  const b = e.target && e.target.closest && e.target.closest('[data-analysis-refresh]');
  if (!b) return;
  const det = b.closest('details.analysis-box'); if (det) loadAnalysis(det, true);
});
