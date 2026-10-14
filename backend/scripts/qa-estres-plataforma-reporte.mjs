/**
 * Reporte de ejecucion de la prueba de estres de plataforma: convierte las
 * cifras de `estres-plataforma.json` en una lista de pruebas Aprobado/Fallido,
 * con el mismo formato de lectura que el reporte de Jest.
 *
 *   node scripts/qa-estres-plataforma-reporte.mjs <estres-plataforma.json> [salida.html]
 *
 * `qa-estres-plataforma.mjs` lo llama solo al terminar. Las metas son las
 * propuestas por QA mientras el PO no firme otras; el reporte lo dice.
 */
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';

export const METAS = {
  pantallaP95Ms: 1000,
  loginP95Ms: 1500,
  ingresoTotalSeg: 15,
  rampaErrorPct: 1,
  slaP95Ms: 2000,
  minUsuariosSla: 25,
  minUsuariosSinQuiebre: 300,
  quiebreP95Ms: 10000,
  apiMbMax: 1024,
};

const esc = (t) =>
  String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ms = (v) => `${Math.round(v)} ms`;
const s = (v) => `${(v / 1000).toFixed(2)} s`;

/** Las pruebas, agrupadas por suite. Cada una: nombre, ok, obtenido, meta. */
export function evaluar(j) {
  const M = METAS;
  const suites = [];

  suites.push({
    nombre: 'Línea base · 1 usuario, servidor en reposo',
    pruebas: [
      ...j.lineaBase.map((f) => ({
        id: f.ruta,
        nombre: `${f.ruta} responde con p95 ≤ ${M.pantallaP95Ms} ms`,
        ok: f.p95 <= M.pantallaP95Ms,
        obtenido: `p50 ${ms(f.p50)} · p95 ${ms(f.p95)}`,
      })),
      {
        id: '/auth/login',
        nombre: `/auth/login responde con p95 ≤ ${M.loginP95Ms} ms`,
        ok: j.login.p95 <= M.loginP95Ms,
        obtenido: `p50 ${ms(j.login.p50)} · p95 ${ms(j.login.p95)}`,
      },
    ],
  });

  suites.push({
    nombre: 'Ingreso simultáneo · cambio de guardia',
    pruebas: j.ingresos.map((f) => ({
      id: `${f.usuarios} logins`,
      nombre: `${f.usuarios} logins a la vez: todos entran, sin errores, en ≤ ${M.ingresoTotalSeg} s`,
      ok: f.errores === 0 && f.totalSeg <= M.ingresoTotalSeg,
      obtenido:
        `${f.usuarios - f.errores}/${f.usuarios} correctos · el último a los ${f.totalSeg.toFixed(2)} s` +
        (f.errores
          ? ` · ${f.errores} con error${f.estados.length ? ` HTTP ${f.estados.join(', ')}` : ''}`
          : ''),
    })),
  });

  suites.push({
    nombre: 'Rampa de estrés · usuarios simultáneos sin pausa',
    pruebas: j.rampa.map((f) => ({
      id: `${f.usuarios} usuarios`,
      nombre: `${f.usuarios} usuarios: responde sin errores (< ${M.rampaErrorPct} %)`,
      ok: f.errorPct < M.rampaErrorPct,
      obtenido: `${f.peticiones} peticiones · ${f.rps} pet/s · p95 ${s(f.p95)} · errores ${f.errorPct} %`,
      nota:
        f.p95 > M.quiebreP95Ms
          ? 'punto de quiebre'
          : f.p95 > M.slaP95Ms
            ? `fuera del acuerdo de ${M.slaP95Ms / 1000} s`
            : null,
    })),
  });

  const sost = j.capacidad.sostenible;
  const sinQuiebre = j.rampa.filter((f) => f.p95 <= M.quiebreP95Ms).at(-1);
  const ramPico = Math.max(...j.rampa.map((f) => f.recursos?.apiMbPico ?? 0));
  // k6 las cuenta aparte (sin_respuesta); el generador en Node las deja como HTTP 0.
  const caidas = j.sinRespuesta ?? j.rampa.reduce(
    (a, f) =>
      a +
      Object.entries(f.errores)
        .filter(([k]) => !/^\d+$/.test(k) || k === '0')
        .reduce((b, [, v]) => b + v, 0),
    0,
  );
  suites.push({
    nombre: 'Capacidad y estabilidad',
    pruebas: [
      {
        id: 'capacidad',
        nombre: `Cumple p95 ≤ ${M.slaP95Ms / 1000} s con al menos ${M.minUsuariosSla} usuarios sin pausa`,
        ok: !!sost && sost.usuariosSimultaneosSinPausa >= M.minUsuariosSla,
        obtenido: sost
          ? `hasta ${sost.usuariosSimultaneosSinPausa} usuarios (p95 ${s(sost.p95)}, ${sost.rps} pet/s) ≈ ${j.capacidad.usuariosActivosViables} usuarios reales`
          : 'ningún escalón cumple',
      },
      {
        id: 'quiebre',
        nombre: `No llega al quiebre (p95 > ${M.quiebreP95Ms / 1000} s) antes de ${M.minUsuariosSinQuiebre} usuarios sin pausa`,
        ok: !!sinQuiebre && sinQuiebre.usuarios >= M.minUsuariosSinQuiebre,
        obtenido: j.quiebre
          ? `quiebre con ${j.quiebre.usuarios} usuarios (p95 ${s(j.quiebre.p95)})`
          : 'sin quiebre en los escalones probados',
      },
      {
        id: 'memoria',
        nombre: `La memoria del API se mantiene bajo ${M.apiMbMax} MB`,
        ok: ramPico > 0 && ramPico <= M.apiMbMax,
        obtenido: ramPico ? `pico de ${ramPico} MB` : 'no medida (servidor remoto)',
      },
      {
        id: 'caidas',
        nombre: 'El proceso no se cae ni corta conexiones durante la prueba',
        ok: caidas === 0,
        obtenido: caidas
          ? `${caidas} peticiones sin respuesta`
          : 'todas las peticiones recibieron respuesta',
      },
    ],
  });
  return suites;
}

export function renderReporte(j) {
  const suites = evaluar(j);
  const todas = suites.flatMap((x) => x.pruebas);
  const ok = todas.filter((p) => p.ok).length;
  const mal = todas.length - ok;
  const fecha = new Date(j.generadoEn).toLocaleString('es-PE', {
    timeZone: 'America/Lima',
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const bloques = suites
    .map((x) => {
      const okS = x.pruebas.filter((p) => p.ok).length;
      return `<section class="suite ${okS === x.pruebas.length ? 'ok' : 'mal'}">
  <h2><span class="marca">${okS === x.pruebas.length ? '✓' : '✗'}</span>${esc(x.nombre)}<span class="cuenta">${okS}/${x.pruebas.length}</span></h2>
  <ul>${x.pruebas
    .map(
      (p) => `
    <li class="${p.ok ? 'ok' : 'mal'}"><span class="marca">${p.ok ? '✓' : '✗'}</span><span class="nombre">${esc(p.nombre)}${p.nota ? ` <em>${esc(p.nota)}</em>` : ''}</span><span class="obt">${esc(p.obtenido)}</span></li>`,
    )
    .join('')}
  </ul>
</section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reporte de ejecución · Estrés SIGMA</title>
<style>
  :root { --tinta:#14181d; --suave:#5b6673; --linea:#dfe4ea; --ok:#0f7b45; --okf:#e4f5eb; --mal:#a3261d; --malf:#fdeceb; --caja:#f6f8fa; }
  * { box-sizing:border-box; }
  body { margin:0; padding:28px 16px 56px; background:#eef1f4; color:var(--tinta); font:14px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif; }
  main { max-width:1000px; margin:0 auto; background:#fff; border:1px solid var(--linea); border-radius:10px; padding:32px 36px; }
  h1 { font-size:21px; margin:0 0 2px; }
  .sub { color:var(--suave); margin:0 0 18px; font-size:13px; }
  .totales { display:flex; gap:10px; flex-wrap:wrap; margin:0 0 8px; }
  .total { flex:1 1 140px; border-radius:8px; padding:10px 14px; background:var(--caja); border:1px solid var(--linea); }
  .total b { display:block; font-size:24px; }
  .total.ok b { color:var(--ok); } .total.mal b { color:var(--mal); }
  .barra { height:8px; border-radius:99px; background:var(--malf); overflow:hidden; margin:10px 0 22px; }
  .barra i { display:block; height:100%; background:var(--ok); }
  .suite { border:1px solid var(--linea); border-radius:8px; margin:14px 0; overflow:hidden; }
  .suite h2 { margin:0; font-size:14.5px; padding:10px 14px; display:flex; gap:8px; align-items:center; }
  .suite.ok h2 { background:var(--okf); } .suite.mal h2 { background:var(--malf); }
  .cuenta { margin-left:auto; font-size:12.5px; color:var(--suave); }
  ul { list-style:none; margin:0; padding:0; }
  li { display:grid; grid-template-columns:22px 1fr auto; gap:4px 10px; padding:7px 14px; border-top:1px solid var(--linea); }
  li .obt { color:var(--suave); font-size:12.5px; font-variant-numeric:tabular-nums; text-align:right; }
  li em { font-style:normal; font-size:11.5px; background:#fdf3dc; color:#8a6100; padding:0 6px; border-radius:99px; }
  .marca { font-weight:700; } .ok > .marca, .suite.ok h2 .marca { color:var(--ok); } .mal > .marca, .suite.mal h2 .marca { color:var(--mal); }
  footer { margin-top:22px; font-size:12.5px; color:var(--suave); }
  code { background:var(--caja); padding:1px 5px; border-radius:4px; font:12.5px ui-monospace,Consolas,monospace; }
  @media (max-width:640px) { main { padding:20px 14px; } li { grid-template-columns:22px 1fr; } li .obt { grid-column:2; text-align:left; } }
</style>
</head>
<body>
<main>
  <h1>Reporte de ejecución · Prueba de estrés SIGMA</h1>
  <p class="sub">${esc(fecha)} · ${esc(j.entorno.base)} · ${esc(j.entorno.maquina)} · ${j.duracionMin} min</p>
${
  j.rutasOmitidas?.length
    ? `  <p class="sub">No medidas, porque no existen en la versión desplegada o el usuario o el programa no las tiene habilitadas:${j.rutasOmitidas.map((r) => `<code>${esc(r)}</code>`).join(', ')}</p>\n`
    : ''
}  <div class="totales">
    <div class="total"><b>${todas.length}</b>pruebas</div>
    <div class="total ok"><b>${ok}</b>aprobadas</div>
    <div class="total mal"><b>${mal}</b>fallidas</div>
    <div class="total"><b>${suites.length}</b>suites</div>
  </div>
  <div class="barra"><i style="width:${((ok / todas.length) * 100).toFixed(1)}%"></i></div>
${bloques}
  <footer>
    Generado por <code>npm run test:estres:plataforma</code> a partir de <code>estres-plataforma.json</code>.
    Las metas son las propuestas por QA (pantalla p95 ≤ ${METAS.pantallaP95Ms} ms, login p95 ≤ ${METAS.loginP95Ms} ms, acuerdo p95 ≤ ${METAS.slaP95Ms / 1000} s,
    errores &lt; ${METAS.rampaErrorPct} %) mientras el PO no firme otras. En la rampa, que un escalón quede fuera del acuerdo de tiempo no es un fallo:
    buscar ese límite es el objetivo de la prueba, y se juzga en «Capacidad y estabilidad».
  </footer>
</main>
</body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const entrada = process.argv[2];
  if (!entrada) {
    console.error('Uso: node scripts/qa-estres-plataforma-reporte.mjs <estres-plataforma.json> [salida.html]');
    process.exit(2);
  }
  const salida = process.argv[3] ?? entrada.replace(/\.json$/, '.html');
  const j = JSON.parse(readFileSync(entrada, 'utf8'));
  writeFileSync(salida, renderReporte(j));
  const todas = evaluar(j).flatMap((x) => x.pruebas);
  console.log(`${todas.filter((p) => p.ok).length}/${todas.length} aprobadas · ${salida}`);
}
