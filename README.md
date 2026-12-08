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
