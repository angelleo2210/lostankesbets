# LosTankesBets 🎲

App web para apostar entre amigos con **monedas ficticias**. No hay dinero real. Cada amigo invitado empieza con 50.000 monedas.

## Cómo correrla
Necesitas Node 22.5 o más nuevo (usa el SQLite que ya viene con Node).
```
npm install
npm test        # pruebas de cuotas y liquidación
npm start       # abre http://localhost:3000
```
Variables opcionales: `PORT` (puerto, 3000 por defecto), `DB_FILE` (archivo de datos, `data.db`), `ODDS_API_KEY` (líneas reales).

## Crear el administrador
- **Primera vez:** abre la app; si no hay administrador, te pide crear uno (usuario y PIN).
- **O por variable:** `ADMIN_PIN=1234 ADMIN_USER=angel npm start` lo crea al arrancar si todavía no existe.

## Invitar amigos
Entra como admin → pestaña **Admin** → **Crear invitación**. Copia el link (`.../?invitacion=CODIGO`) y mándalo. Cada código sirve una sola vez. El amigo elige usuario y PIN.

## Líneas ficticias
En **Admin** escribe el título (ej. "Hoy como espaguetis") y las opciones con cuota americana (Sí -250, No +880). Puedes poner 2 o más opciones.
- **+880**: apostar 100 gana 880 de ganancia (cobras 980).
- **-250**: apostar 250 gana 100 de ganancia (cobras 350).
Luego: **Cerrar apuestas**, **Ganó esta** (paga) o **Cancelar y devolver**.

## Líneas reales
Usan The Odds API (https://the-odds-api.com). Pon tu clave en `ODDS_API_KEY`. Sin clave verás "Líneas reales: falta configurar la clave". El admin importa un evento en la pestaña **Reales** y lo liquida a mano con "Ganó esta".

## Mercados por evento

- The Odds API v4: `h2h,spreads,totals`, `regions=us`, cuotas americanas. Documentación: https://the-odds-api.com/liveapi/guides/v4/ . Cada mercado conserva el umbral y las cuotas de un solo bookmaker completo; no se mezclan casas dentro de un mercado. Disponibilidad depende del deporte/casa/plan/cuota (hasta 3 créditos por región por consulta). No se fabrican cuotas si falta un mercado.
- Importar crea líneas independientes por mercado; reimportar no cambia apuestas/cuotas ni reabre mercados. Las importaciones antiguas h2h se conservan.
- Admin → Nuevo evento con mercados: equipos, mercados habilitados, umbrales y cuotas explícitas. Líneas enteras/medias; no se admiten cuartos asiáticos/divididos.
- Liquidar/cerrar afecta SOLO al mercado elegido. Push requiere umbral entero y confirmación manual del resultado exacto: devuelve simples y anula patas de parlay (multiplicador 1). No hay feed de marcadores ni liquidación automática.
- Parlay: como máximo una selección por evento, aun entre mercados distintos. Las apuestas simples a mercados independientes sí se permiten.
- Migración aditiva e idempotente; no cambia cuentas, PINs, saldos ni apuestas existentes.
- Pruebas: `node test.js && node test_av3d.js && node test_markets.js`.

### Partidos antiguos solo con Ganador

En la tarjeta del partido (admin), **Agregar hándicap / total** abre Admin. En **Agregar mercados a un evento existente**, selecciona el partido, verifica nombres exactos de equipos, elige Hándicap o Total, escribe umbral y ambas cuotas americanas y pulsa **Agregar mercado al partido**. Repite para el otro mercado. No hay valores prellenados ni cambios de cuotas/apuestas antiguas. Las líneas antiguas quedan vinculadas al evento solo al enviar este formulario, sin cambios financieros. Si un mercado ya existe, se rechaza el intento de sobrescribirlo. Para líneas reales se puede reimportar desde el proveedor si ofrece estos mercados.

## Análisis de partidos (API-Football)

Nueva sección **📊 Análisis** en cada partido real de fútbol (pestañas **Líneas** y **Reales**). Es solo informativa: no cambia cuotas, apuestas, saldos ni liquidaciones. Los datos se piden solo cuando alguien abre el panel.

- Fuente: API-Football v3 (`https://v3.football.api-sports.io`, cabecera `x-apisports-key`). Clave en la variable `API_FOOTBALL_KEY`. Sin clave, el panel dice «Análisis: falta configurar la clave de API-Football» y el resto de la app funciona igual.
- Endpoints usados: `/fixtures?date=AAAA-MM-DD` (encuentra el partido de API-Football por nombres normalizados de equipos + fecha), `/injuries?fixture=ID` (lesionados y suspendidos de ambos equipos), `/fixtures?team=ID&last=12` (partidos anteriores de cada equipo en todas las competiciones, incluye prórrogas AET/PEN) y `/fixtures/players?fixture=ID` (minutos por jugador).
- Caché en SQLite (tablas nuevas `af_cache` y `af_meta`, migración aditiva e idempotente): partidos de un día 6 h, últimos partidos de un equipo 12 h, lesiones 6 h, estadísticas de jugadores de partidos terminados permanente, partido ya identificado permanente.
- Cuota: el plan gratis da 100 consultas al día. Se lee `x-ratelimit-requests-remaining` y, cuando quedan 10 o menos, no se hacen más consultas y se muestran los datos guardados.
- Consultas por análisis nuevo (sin caché): 1 (buscar el partido) + 1 (lesiones) + 2 (últimos partidos de cada equipo) + hasta 4 por equipo de minutos de jugadores ≈ **4 a 12**. Un análisis repetido usa 0. Con el margen de 10, caben unos **7 a 20 partidos distintos al día**.

### Índice de cansancio (0–100, por equipo)

Solo cuenta partidos terminados antes de la hora de este partido. Titulares habituales = los 11 jugadores del equipo con más minutos en los últimos 14 días.

| Componente | Cómo se puntúa (0–100) | Peso |
|---|---|---|
| Minutos de titulares, últimos 7 días | promedio de minutos de los titulares / 180 × 100 | 30% |
| Minutos de titulares, últimos 14 días | promedio de minutos de los titulares / 360 × 100 | 20% |
| Partidos en los últimos 14 días | 0 → 0, 1 → 25, 2 → 50, 3 → 75, 4 o más → 100 | 20% |
| Descanso antes de este partido | ≤1 día → 100, <2 → 90, <3 → 75, <4 → 50, <5 → 30, <6 → 15, 6+ → 0 | 20% |
| Prórroga en el último partido | AET o PEN → 100, si no → 0 | 10% |

Si no hay minutos por jugador, se usan solo calendario: 40% partidos + 40% descanso + 20% prórroga. Nivel: bajo < 34, medio 34–66, alto ≥ 67. Los lesionados/suspendidos se muestran aparte (total y cuántos son titulares habituales), no entran en el índice. «Partidos seguidos» = racha hacia atrás desde el último partido mientras haya 4 días o menos entre partidos.

Límite conocido: en 2026 el plan gratis de API-Football solo permite consultar fechas cercanas a hoy (ayer, hoy y mañana) y temporadas 2022–2024; para partidos más lejanos el panel muestra el aviso del plan.

Pruebas: `node test_api_football.js` (usa `fetch` simulado, no consume cuota).

## Base de datos (alineaciones, solo administrador)

Pestaña **Base de datos**, visible solo para el administrador. Eliges un equipo y los jugadores que salieron juntos (por ejemplo Vinícius + Mbappé + Diomande) y te muestra los partidos en que pasó eso, con los números del equipo y de cada jugador, y los promedios. Es solo informativa: no cambia líneas, cuotas, apuestas, saldos ni usuarios.

- **Acceso:** solo el usuario administrador (`is_admin`). Las rutas `/api/admin/lineups/*` y también `/api/analysis/:lineId` (📊 Análisis) responden **403** a cualquier otro usuario y **401** sin sesión. En la app, la pestaña y el panel 📊 Análisis solo se dibujan para el administrador.
- **Fuente:** API pública no oficial de ESPN, gratis y sin clave (`https://site.api.espn.com/apis/site/v2/sports/soccer`):
  - `/{liga}/teams` (lista de equipos de la liga)
  - `/all/teams/{id}/schedule?season=AAAA` (todas las competiciones del equipo en la temporada; 2026 = 2026-27, 2025 = 2025-26)
  - `/{liga}/summary?event=ID` (formación, once, posiciones, cambios con minuto, tarjetas, estadísticas por jugador y del equipo)
- **Importar:** Base de datos → liga → equipo → **Importar / actualizar partidos**. Trae los partidos terminados de 2026-27 y 2025-26 en todas las competiciones oficiales (sin amistosos). Una consulta cada 1,1 s, de a una; un equipo nuevo tarda 1–2 minutos (unos 80 partidos). Los partidos terminados ya guardados no se vuelven a pedir, así que actualizar después solo trae los nuevos.
  - Por consola: `node tools/lineup-import.js --db RUTA/data.db --team 86 --team 83` (86 = Real Madrid, 83 = Barcelona). `--db` es obligatorio a propósito.
- **Tablas nuevas** (migración aditiva e idempotente): `lu_matches`, `lu_team_stats`, `lu_player_stats`, `lu_teams`, `lu_imports`.
- **Minutos:** titular desde el 0′ hasta su cambio, su roja o el final; suplente desde su minuto de entrada. El final es 90 + el añadido del segundo tiempo (o 120 + añadido si hubo prórroga). El añadido del primer tiempo no se cuenta aparte (aproximación).
- **Búsqueda:** jugadores que fueron **titulares juntos** (o que **jugaron**, titular o suplente), y filtros de competición, temporada, rival, local/visitante, formación y fechas. Resultado: cantidad de partidos (muestra) y G-E-P, promedios del equipo (córners, tiros, tiros a puerta, centros, posesión, goles) y de cada jugador (minutos, tiros, tiros a puerta, goles, asistencias), y la lista de partidos con el detalle.
- **Límites:** ESPN no da "ataques" ni "ataques peligrosos"; se usan tiros, centros y córners. No da lado del ataque (izquierda/derecha) ni lesiones. Es una API no oficial: puede cambiar o cortar sin aviso. La temporada "2025" de ESPN incluye el Mundial de Clubes de junio–julio de 2025.
- Pruebas: `node test_lineups.js` (usa `test-fixtures/` y no hace llamadas reales a ESPN).

### Córners que concede y «Córners: equipo vs rival» (solo administrador)

- **Resultados de Alineaciones:** además de los córners a favor, se muestran los **córners que concede** (los córners del rival en el mismo partido), los **córners totales** del partido, los tiros que concede y los tiros totales, con sus promedios, y el % de partidos con córners totales por encima de 8.5 / 9.5 / 10.5.
- **Vista «Córners: equipo vs rival»** (botón arriba de Base de datos): elige Equipo A y Equipo B (cada uno con su liga), si A juega de local o de visitante, y la temporada.
  - Para cada equipo: córners a favor, córners que concede y total medio, en todos los partidos, de local, de visitante, últimos 5, últimos 10 y temporada actual, con el % de partidos por encima de 8.5 / 9.5 / 10.5, y sus últimos 10 partidos.
  - **Estimación del total:** córners esperados de A = promedio(córners a favor de A en su condición de local/visitante; córners que concede B en la condición contraria). Igual para B. Total esperado = suma. Si jugaron entre ellos, se muestra también el total medio de esos partidos y sus %.
  - Opción **«Usar para A la alineación elegida en Alineaciones»**: si A es el equipo elegido allí y hay jugadores marcados, las cifras de A solo cuentan los partidos con esos jugadores juntos.
- **De dónde salen los datos del rival:** al importar un equipo se guardan las estadísticas de **los dos** equipos de cada partido. Por eso un rival que no se ha importado puede tener algunos partidos guardados, pero solo los que jugó contra equipos importados. Un equipo cuenta como «importado» si se hizo una importación suya (`lu_imports`). Si no, la vista avisa y muestra un botón **Importar {equipo}**.
- Ruta nueva: `POST /api/admin/lineups/corners` (solo administrador: 401 sin sesión, 403 si no es admin).

### «Tiros: equipo vs rival» (solo administrador)

- Tercer botón arriba de **Base de datos**: Alineaciones | Córners: equipo vs rival | **Tiros: equipo vs rival**. Los equipos A/B, local/visitante, temporada y la opción de alineación de A se comparten con la vista de córners.
- Para cada equipo, dos tablas: **tiros totales** y **tiros a puerta**, cada una con a favor / que concede / total del partido, en todos, de local, de visitante, últimos 5, últimos 10 y temporada actual, y sus últimos 10 partidos.
- Líneas de % por encima: total del partido, tiros 20.5 / 22.5 / 24.5 / 26.5 / 28.5 / 30.5 y a puerta 6.5 / 7.5 / 8.5 / 9.5 / 10.5 / 11.5; del propio equipo, tiros 10.5 / 12.5 / 14.5 / 16.5 / 18.5 y a puerta 3.5 / 4.5 / 5.5 / 6.5 / 7.5. Se añadieron 28.5/30.5 y 10.5/11.5 porque en Madrid y Barça la media del total del partido ronda 28–30 tiros y 11 a puerta.
- **Estimación** (tiros y a puerta por separado): tiros esperados de A = promedio(tiros a favor de A en su condición; tiros que concede B en la condición contraria). Igual para B. Total = suma. Se muestran los % históricos de cada equipo en su condición y los partidos entre ellos.
- Mismo aviso + botón **Importar** si un equipo no se ha importado.
- Ruta nueva: `POST /api/admin/lineups/shots` (solo administrador: 401 sin sesión, 403 si no es admin). Reutiliza la lectura de partidos de la vista de córners (`teamCornerMatches`), que ahora también trae los tiros a puerta de ambos equipos.


## Líneas ajustadas (alternate lines)

Users can move an Over/Under total or a handicap/spread with the **−** / **+** buttons in the market header
(steps of 1.0, odds update live, "línea ajustada" is shown when the line differs from the original).
The Odds API free plan gives ONE line per market, so the other lines are computed by the server (`alt-lines.js`):

1. De-vig the API pair (normalise the two implied probabilities).
2. Fit a model to the API line: **Poisson** (soccer / hockey / corners totals), **Normal** (basketball totals SD 18,
   basketball spreads SD 13), **Skellam** (soccer and hockey spreads: the Total line gives both teams' expected goals together,
   the spread line gives the split; hockey adds a 50/50 tie-break goal, so the puck line ±0.5 equals the moneyline;
   a hockey spread without a Total line falls back to Normal SD 2.2). All SDs and ranges are constants in `CONFIG` (alt-lines.js).
3. Price the allowed lines, re-apply the ORIGINAL margin (odds-ratio method, so both sides stay below 100% implied and
   heavy favourites are never blocked; corners get +2.5% extra), round (<200 → 5, <1000 → 10, <10000 → 50, else 500).
   The API line itself always keeps the exact API odds. No minimum-odds cap: Over 0.5 can be −2000 or lower
   (technical clamp ±99900; `profit()` floors, so a payout is never below the stake).

**Ranges** (from the API line, steps of 1, half-points only): soccer/hockey totals ±2 (never below 0.5), corners ±4,
basketball totals ±15, basketball spreads ±10, soccer/hockey spreads ±2.

**Server is the authority.** The client sends the chosen `point` (and the odds it displayed). `core.placeBet` / `placeParlay`
re-price the line, refuse anything out of range or not .5-aligned, and refuse the bet ("La cuota cambió…") if the displayed
odds differ. The point is stored in `bets.point` / `parlay_legs.point` (NULL = the API line, i.e. every existing bet).
The 21-point ranking rule (−150 or better) uses the adjusted odds; repeat-selection keys include the chosen point.

**Settlement.** A line with open adjusted bets needs the final score {home, away}: auto-settle passes it automatically; the admin
settle screen shows score inputs for those lines. The score must agree with the winner option, and every adjusted bet/leg is
graded against its own point (`AltLines.grade`; a parlay leg that pushes is voided). Existing bets (point NULL) settle exactly as before.

**Not adjustable (by design):** whole-number and quarter/Asian base lines (push / half-win logic), spreads of other sports,
soccer spreads when the match has no Total line, baseball and other sports. `GET /api/lines` returns `alt` only for adjustable lines.

Tables below are produced by `node tools/alt-lines-tables.js`. Tests: `node test_alt_lines.js`.

### Soccer total 3.5, API Over +120 / Under -140
 (poisson, lambda=3.383, overround 103.8%)

| Line | Over | Under |
|---|---|---|
| 1.5 | -660 | +490 |
| 2.5 | -210 | +175 |
| 3.5 (API) | +120 | -140 |
| 4.5 | +270 | -330 |
| 5.5 | +580 | -810 |

### Soccer total 2.5, API Over -110 / Under -110
 (poisson, lambda=2.674, overround 104.8%)

| Line | Over | Under |
|---|---|---|
| 0.5 | -1950 | +940 |
| 1.5 | -330 | +260 |
| 2.5 (API) | -110 | -110 |
| 3.5 | +230 | -290 |
| 4.5 | +530 | -800 |

### Soccer total 3.5, zero margin +-152 (brief sanity case: lambda 3.2)
 (poisson, lambda=3.197, overround 100.0%)

| Line | Over | Under |
|---|---|---|
| 1.5 | -480 | +480 |
| 2.5 | -165 | +165 |
| 3.5 (API) | +152 | -152 |
| 4.5 | +360 | -360 |
| 5.5 | +850 | -850 |

### Corners 9.5, API Over -115 / Under -105 (+2.5% margin)
 (poisson, lambda=9.753, overround 107.2%)

| Line | Over | Under |
|---|---|---|
| 5.5 | -1950 | +730 |
| 6.5 | -780 | +440 |
| 7.5 | -380 | +260 |
| 8.5 | -210 | +150 |
| 9.5 (API) | -115 | -105 |
| 10.5 | +135 | -185 |
| 11.5 | +220 | -320 |
| 12.5 | +350 | -560 |
| 13.5 | +530 | -1050 |

### NBA total 224.5, API -110 / -110
 (normal, mu=224.500, sd=18.000, overround 104.8%)

| Line | Over | Under |
|---|---|---|
| 209.5 | -460 | +340 |
| 210.5 | -410 | +310 |
| 211.5 | -370 | +290 |
| 212.5 | -340 | +260 |
| 213.5 | -300 | +240 |
| 214.5 | -280 | +220 |
| 215.5 | -250 | +200 |
| 216.5 | -230 | +185 |
| 217.5 | -210 | +170 |
| 218.5 | -190 | +155 |
| 219.5 | -170 | +140 |
| 220.5 | -155 | +130 |
| 221.5 | -145 | +120 |
| 222.5 | -130 | +110 |
| 223.5 | -120 | -100 |
| 224.5 (API) | -110 | -110 |
| 225.5 | -100 | -120 |
| 226.5 | +110 | -130 |
| 227.5 | +120 | -145 |
| 228.5 | +130 | -155 |
| 229.5 | +140 | -170 |
| 230.5 | +155 | -190 |
| 231.5 | +170 | -210 |
| 232.5 | +185 | -230 |
| 233.5 | +200 | -250 |
| 234.5 | +220 | -280 |
| 235.5 | +240 | -300 |
| 236.5 | +260 | -340 |
| 237.5 | +290 | -370 |
| 238.5 | +310 | -410 |
| 239.5 | +340 | -460 |

### NBA spread Celtics -6.5, API -110 / -110
(normal, mu=6.500, sd=13.000, overround 104.8%)

| Celtics | odds | Knicks | odds |
|---|---|---|---|
| -16.5 | +310 | +16.5 | -410 |
| -15.5 | +270 | +15.5 | -350 |
| -14.5 | +240 | +14.5 | -310 |
| -13.5 | +210 | +13.5 | -270 |
| -12.5 | +190 | +12.5 | -230 |
| -11.5 | +165 | +11.5 | -210 |
| -10.5 | +150 | +10.5 | -180 |
| -9.5 | +130 | +9.5 | -160 |
| -8.5 | +115 | +8.5 | -140 |
| -7.5 | +105 | +7.5 | -125 |
| -6.5 (API) | -110 | +6.5 | -110 |
| -5.5 | -125 | +5.5 | +105 |
| -4.5 | -140 | +4.5 | +115 |
| -3.5 | -160 | +3.5 | +130 |
| -2.5 | -180 | +2.5 | +150 |
| -1.5 | -210 | +1.5 | +165 |
| -0.5 | -230 | +0.5 | +190 |
| +0.5 | -270 | -0.5 | +210 |
| +1.5 | -310 | -1.5 | +240 |
| +2.5 | -350 | -2.5 | +270 |
| +3.5 | -410 | -3.5 | +310 |

### NHL total 6.5, API Over -115 / Under -105
 (poisson, lambda=6.740, overround 104.7%)

| Line | Over | Under |
|---|---|---|
| 4.5 | -470 | +350 |
| 5.5 | -220 | +180 |
| 6.5 (API) | -115 | -105 |
| 7.5 | +160 | -195 |
| 8.5 | +280 | -370 |

### NHL puck line Bruins -1.5 (+150) / Rangers +1.5 (-180), with the 6.5 total
(skellam, lambdaHome=3.755, lambdaAway=2.985, totalLambda=6.740, tieBreak=true, overround 104.3%)

| Bruins | odds | Rangers | odds |
|---|---|---|---|
| -3.5 | +510 | +3.5 | -720 |
| -2.5 | +270 | +2.5 | -340 |
| -1.5 (API) | +150 | +1.5 | -180 |
| -0.5 | -175 | +0.5 | +145 |
| +0.5 | -175 | -0.5 | +145 |

### Soccer handicap Madrid -0.5 (-130) / Getafe +0.5 (+110), total 2.5 (-120/+100)
(skellam, lambdaHome=1.742, lambdaAway=1.021, totalLambda=2.763, tieBreak=false, overround 104.1%)

| Madrid | odds | Getafe | odds |
|---|---|---|---|
| -2.5 | +540 | +2.5 | -770 |
| -1.5 | +210 | +1.5 | -260 |
| -0.5 (API) | -130 | +0.5 | +110 |
| +0.5 | -400 | -0.5 | +310 |
| +1.5 | -1550 | -1.5 | +870 |

## Europa League

`soccer_uefa_europa_league` (The Odds API, label "Europa League") is listed right after Champions League in the admin
"Buscar partidos nuevos" chips (`SEARCH_SPORTS` + `ODDS_LEAGUES` in public/app.js) and in the "Reales" league dropdown (`SOCCER`).
The Base de datos team picker has the ESPN slug `uefa.europa`. Nothing is fetched automatically: credits are only spent when the admin
searches (about 6 per soccer league) or opens "Reales" with Europa League selected (Hard Rock FL, 3 markets, cached 5 min).
Auto-settle asks the scores endpoint (about 2 credits) only for sports that have imported matches waiting to settle.
`titleSportKey` also recognises the "UEFA Europa League:" title prefix. The Conference League (`soccer_uefa_europa_conference_league`, ESPN `uefa.europa.conf`) is not added.

## Imported soccer/hockey lines are always .5 (`line-normal.js`)

Applied when odds are parsed (admin "Buscar partidos nuevos" and the Reales/Hard Rock FL import), only for `soccer_*` and `icehockey_*`:
1. If any bookmaker offers a .5 line, use it; among several .5 lines take the one closest to even odds (tie: preferred bookmaker order).
2. Else if a whole line (0, 3, 4 ...) exists, derive the neighbouring .5 line with the alt-lines model (Poisson totals / Skellam spreads,
   fitted to the whole-line odds which are conditional on no push), keeping that line's margin; of L-0.5 and L+0.5 the more even one is used.
   A whole spread needs the totals line; without it the spread is dropped.
3. Quarter lines only (x.25 / x.75) or nothing usable: the market is dropped and the admin adds it by hand.
Basketball and other sports are unchanged. Existing imported matches are not modified.
Basketball (NBA, NCAA ...) follows the same policy (Normal model: totals SD 18, spreads SD 13; spreads need no totals line).
Baseball and other sports are unchanged.
