/**
 * Prueba de estres de la plataforma SIGMA con k6.
 *
 *   npm run test:estres:k6
 *   npm run test:estres:k6 -- --base=http://localhost:3005 --escalones=1,10,50 --segundos=30
 *   npm run test:estres:k6 -- --base=https://servidor-de-pruebas --si-no-es-local
 *   npm run test:estres:k6 -- --base=... --si-no-es-local --escalones=1 --rafagas=0   (solo linea base)
 *
 * Reparto del trabajo:
 *   - k6 (scripts/k6/estres-plataforma.k6.js) genera la carga y juzga las metas
 *     como thresholds. Es la herramienta de la prueba.
 *   - Este script la orquesta: mide CPU y memoria del API mientras k6 corre
 *     (k6 solo ve al cliente), lanza k6, cruza cada escalon con su consumo y
 *     deja las cifras en el mismo formato que `qa-estres-plataforma.mjs`, para
 *     que el reporte y el informe se generen igual y las corridas se comparen.
 *
 * Deja en reportes/: estres-k6.json (cifras), estres-k6.html (reporte de
 * ejecucion Aprobado/Fallido), k6-resumen.json y .txt (resumen oficial de k6)
 * y k6-dashboard.html (panel de k6 con las graficas en el tiempo).
 *
 * Credenciales solo por entorno: QA_EMAIL y QA_PASSWORD.
 *
 * Rafagas de login con una cuenta por usuario (realista: con una sola, los 50
 * logins pisan la misma fila de `usuarios`). Crear antes las cuentas con
 * `npm run qa:cuentas-estres` y luego:
 *   npm run test:estres:k6 -- --base=... --cuentas=50 [--patron=qa.estres{nn}@sigma.test]
 * con QA_PASSWORD_CUENTAS en el entorno (o la misma QA_PASSWORD).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { spawn, execFileSync } from 'child_process';
import { hostname, cpus, totalmem, platform, release } from 'os';
import { pidDelPuerto, muestrear, resumir } from './qa-recursos.mjs';
import { renderReporte, evaluar } from './qa-estres-plataforma-reporte.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = join(raiz, 'reportes');
const arg = (n, def) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`));
  return p ? p.slice(n.length + 3) : def;
};
const base = arg('base', 'http://localhost:3005').replace(/\/$/, '');
const escalones = arg('escalones', '1,5,10,25,50,75,100,150,200,300,400,500');
const segundos = Number(arg('segundos', '40'));
const repeticiones = arg('repeticiones', '30');
const rafagas = arg('rafagas', '10,25,50,100');
const slaSeg = Number(arg('sla', '2'));
const pensarSeg = Number(arg('pensar', '30'));
const programa = arg('programa', '');
// Una cuenta distinta por cada login de las rafagas (ver qa-cuentas-estres.mjs).
const cuentas = arg('cuentas', '');
const patron = arg('patron', 'qa.estres{nn}@sigma.test');
const host = new URL(base).hostname;
const esLocal = ['localhost', '127.0.0.1', '::1'].includes(host);

if (!esLocal && !process.argv.includes('--si-no-es-local')) {
  console.error(
    `\n  ${base} no es local. La rampa esta hecha para encontrar el punto en que el\n` +
      `  servidor cae. Si de verdad quieres medir ahi, repite con --si-no-es-local.\n`,
  );
  process.exit(2);
}
if (!process.env.QA_EMAIL || !process.env.QA_PASSWORD) {
  console.error('\n  Faltan QA_EMAIL y QA_PASSWORD en el entorno.\n');
  process.exit(2);
}

/** k6 del PATH o, en Windows, el del instalador oficial. */
function binarioK6() {
  const candidatos = [arg('k6', null), 'k6', 'C:\\Program Files\\k6\\k6.exe'].filter(Boolean);
  for (const c of candidatos) {
    try {
      const v = execFileSync(c, ['version'], { encoding: 'utf8' }).trim();
      return { ruta: c, version: v.split(' ').slice(0, 2).join(' ') };
    } catch {
      /* siguiente */
    }
  }
  console.error('\n  No se encontro k6. Instalalo (https://grafana.com/docs/k6/latest/set-up/install-k6/) o pasa --k6=<ruta>.\n');
  process.exit(2);
}

const k6 = binarioK6();
mkdirSync(carpeta, { recursive: true });
const rutaResumen = join(carpeta, 'k6-resumen.json');
const rutaDashboard = join(carpeta, 'k6-dashboard.html');
const inicio = new Date();
const log = (...t) => console.log(...t);

log(`\nPRUEBA DE ESTRES · PLATAFORMA SIGMA · ${k6.version}`);
const pidApi = esLocal ? pidDelPuerto(new URL(base).port || 80) : null;
log(`API ${base} · ${pidApi ? `pid ${pidApi} (se mide CPU y memoria)` : 'recursos del servidor no visibles desde aqui'}\n`);

// Reposo: 10 s sin carga, para tener la linea de base del servidor.
const mReposo = muestrear(pidApi);
await new Promise((r) => setTimeout(r, 10_000));
const reposo = resumir(await mReposo.detener(), 0, Infinity);

const muestreo = muestrear(pidApi);
const codigo = await new Promise((resolve) => {
  const p = spawn(
    k6.ruta,
    ['run', join(raiz, 'scripts', 'k6', 'estres-plataforma.k6.js')],
    {
      cwd: raiz,
      stdio: 'inherit',
      env: {
        ...process.env,
        BASE: base,
        ESCALONES: escalones,
        SEGUNDOS: String(segundos),
        REPETICIONES: repeticiones,
        RAFAGAS: rafagas,
        PROGRAMA: programa,
        ...(cuentas ? { QA_CUENTAS: cuentas, QA_PATRON: patron } : {}),
        SUMMARY: rutaResumen,
        K6_WEB_DASHBOARD: 'true',
        K6_WEB_DASHBOARD_EXPORT: rutaDashboard,
        K6_WEB_DASHBOARD_OPEN: 'false',
      },
    },
  );
  p.on('exit', (c) => resolve(c ?? 1));
});
const muestras = await muestreo.detener();

if (!existsSync(rutaResumen)) {
  console.error(`\n  k6 termino (codigo ${codigo}) sin dejar resumen. Revisar la salida de arriba.\n`);
  process.exit(2);
}
const k = JSON.parse(readFileSync(rutaResumen, 'utf8'));
const d = k.setup_data;
const cal = d.calendario;
const M = (nombre) => k.metrics[nombre]?.values ?? null;
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const finPrueba = d.t0 + k.state.testRunDurationMs;
/** Códigos HTTP de los errores de una fase: `{ '500': 3, '502': 1 }` (contadores `error_http__fase__código` del script de k6). */
const estadosDe = (fase) => {
  const out = {};
  for (const [nombre, m] of Object.entries(k.metrics)) {
    const x = nombre.match(/^error_http__(.+)__(\w+)$/);
    if (x && x[1] === fase && m.values?.count) out[x[2]] = m.values.count;
  }
  return out;
};

// ── Linea base e ingresos ───────────────────────────────────────────────────
const lineaBase = d.rutas
  .map((r) => r.split('?')[0])
  .map((ruta) => {
    const v = M(`http_req_duration{scenario:base,name:${ruta}}`);
    return v && { ruta, p50: r1(v.med), p95: r1(v['p(95)']), max: r1(v.max), kb: null };
  })
  .filter(Boolean);
const vLogin = M('http_req_duration{scenario:base,name:/auth/login}') ?? { med: 0, 'p(95)': 0 };
const ingresos = cal.rafagas
  .map((n) => {
    const dur = M(`http_req_duration{scenario:login_${n}}`);
    const fal = M(`http_req_failed{scenario:login_${n}}`);
    if (!dur) return null;
    const estados = Object.entries(estadosDe(`login_${n}`)).map(([e, c]) => (c > 1 ? `${e} (×${c})` : e));
    return { usuarios: n, totalSeg: r2(dur.max / 1000), p95: r1(dur['p(95)']), errores: fal?.passes ?? 0, estados };
  })
  .filter(Boolean);

// ── Rampa: cada escalon con su ventana de tiempo y su consumo ────────────────
const rampa = [];
cal.escalones.forEach((n, i) => {
  const e = `escalon_${String(n).padStart(4, '0')}`;
  const reqs = M(`http_reqs{scenario:${e}}`);
  const dur = M(`http_req_duration{scenario:${e}}`);
  const fal = M(`http_req_failed{scenario:${e}}`);
  if (!reqs || !reqs.count) return;
  const desde = d.t0 + (cal.inicioRampa + i * (cal.segundos + cal.pausa)) * 1000;
  // Un escalon abortado por el quiebre dura menos que los demas.
  const hasta = Math.min(desde + cal.segundos * 1000, finPrueba);
  const seg = Math.max(1, (hasta - desde) / 1000);
  // Lo que no tiene código HTTP es «sin respuesta» (conexión rechazada o timeout).
  const errores = estadosDe(e);
  const conCodigo = Object.values(errores).reduce((a, c) => a + c, 0);
  if ((fal?.passes ?? 0) > conCodigo) errores['sin respuesta'] = fal.passes - conCodigo;
  rampa.push({
    usuarios: n,
    peticiones: reqs.count,
    rps: r1(reqs.count / seg),
    p50: r1(dur.med),
    p95: r1(dur['p(95)']),
    p99: r1(dur['p(99)']),
    max: r1(dur.max),
    errorPct: r2((fal?.rate ?? 0) * 100),
    errores,
    segundosMedidos: r1(seg),
    recursos: resumir(muestras, desde, hasta),
  });
});
const quiebre = rampa.find((f) => f.p95 > 10_000 || f.errorPct > 5) ?? null;

// ── Capacidad, con el mismo criterio que la version en Node ─────────────────
const cumplen = rampa.filter((f) => f.p95 <= slaSeg * 1000 && f.errorPct < 1);
const sostenible = cumplen.at(-1) ?? null;
const techo = rampa.reduce((a, f) => (f.rps > a.rps ? f : a), rampa[0]);
const rutasPorPantalla = d.rutas.length / d.pantallas.length;
const petPorUsuario = rutasPorPantalla / pensarSeg;
const usuariosActivos = sostenible ? Math.floor(sostenible.rps / petPorUsuario) : 0;

const informe = {
  generadoEn: inicio.toISOString(),
  duracionMin: r1((Date.now() - inicio.getTime()) / 60000),
  herramienta: { k6: k6.version, script: 'scripts/k6/estres-plataforma.k6.js', codigoSalida: codigo },
  entorno: {
    base,
    local: esLocal,
    maquina: `${hostname()} · ${cpus()[0]?.model?.trim()} · ${cpus().length} hilos · ${Math.round(totalmem() / 2 ** 30)} GB · ${platform()} ${release()}`,
    node: process.version,
    usuario: process.env.QA_EMAIL,
    programa: programa || null,
    // null = las rafagas de login usaron la misma cuenta que el resto de la prueba.
    cuentasRafagas: d.cuentasRafagas ?? null,
    datos: d.datos,
  },
  parametros: { escalones: cal.escalones, segundosEscalon: cal.segundos, repeticionesBase: Number(repeticiones) },
  rutasOmitidas: d.rutasOmitidas ?? [],
  pantallas: d.pantallas,
  reposo,
  lineaBase,
  recursosBase: resumir(muestras, d.t0, d.t0 + cal.baseMax * 1000),
  login: { p50: r1(vLogin.med), p95: r1(vLogin['p(95)']) },
  ingresos,
  rampa,
  quiebre: quiebre && { usuarios: quiebre.usuarios, errorPct: quiebre.errorPct, p95: quiebre.p95 },
  capacidad: {
    slaSeg,
    pensarSeg,
    rutasPorPantalla: r1(rutasPorPantalla),
    petPorUsuarioSeg: Math.round(petPorUsuario * 1000) / 1000,
    sostenible: sostenible && { usuariosSimultaneosSinPausa: sostenible.usuarios, rps: sostenible.rps, p95: sostenible.p95 },
    techoRps: techo?.rps,
    techoUsuarios: techo?.usuarios,
    usuariosActivosViables: usuariosActivos,
    usuariosActivosConMargen: Math.floor(usuariosActivos * 0.7),
  },
  sinRespuesta: M('sin_respuesta')?.count ?? 0,
  // Metas de k6, tal cual las juzgo k6: nombre del threshold y si paso.
  thresholdsK6: Object.entries(k.metrics).flatMap(([met, v]) =>
    Object.entries(v.thresholds ?? {}).map(([t, r]) => ({ metrica: met, umbral: t, ok: r.ok })),
  ),
};

const rutaJson = join(carpeta, 'estres-k6.json');
const rutaHtml = join(carpeta, 'estres-k6.html');
writeFileSync(rutaJson, JSON.stringify(informe, null, 2));
writeFileSync(rutaHtml, renderReporte(informe));

const pruebas = evaluar(informe).flatMap((x) => x.pruebas);
const fallidas = pruebas.filter((p) => !p.ok);
log('\nRESUMEN');
for (const f of rampa)
  log(
    `   ${String(f.usuarios).padStart(4)} usuarios: ${String(f.rps).padStart(6)} pet/s  p50 ${String(f.p50).padStart(7)}  p95 ${String(f.p95).padStart(8)}  p99 ${String(f.p99).padStart(8)} ms  errores ${f.errorPct} %` +
      (Object.keys(f.errores).length
        ? ` (${Object.entries(f.errores).map(([e, c]) => `${e}: ${c}`).join(', ')})`
        : '') +
      (f.recursos ? `  CPU api ${f.recursos.apiNucleosMedio} nucleos  RAM api ${f.recursos.apiMbPico} MB` : ''),
  );
if (quiebre) log(`   >> punto de quiebre: ${quiebre.usuarios} usuarios (p95 ${(quiebre.p95 / 1000).toFixed(1)} s, errores ${quiebre.errorPct} %)`);
log(
  `   Sostenible (p95 <= ${slaSeg} s, < 1 % errores): ${sostenible ? `${sostenible.usuarios} usuarios sin pausa, ${sostenible.rps} pet/s` : 'ninguno'}` +
    ` => ~${usuariosActivos} usuarios activos reales`,
);
log(`\nReporte de ejecucion: ${pruebas.length - fallidas.length}/${pruebas.length} aprobadas`);
for (const p of fallidas) log(`   ✗ ${p.nombre} → ${p.obtenido}`);
log(`\nk6 salio con codigo ${codigo}${codigo === 99 ? ' (alguna meta de k6 no se cumplio, o se aborto en el punto de quiebre)' : ''}.`);
log(`Archivos en ${carpeta.replace(/\\/g, '/')}: estres-k6.json, estres-k6.html, k6-resumen.json/.txt, k6-dashboard.html`);
if (fallidas.length) process.exitCode = 1;
