/**
 * Prueba de estres de la plataforma SIGMA completa (tablero SIG), no de un
 * modulo. Responde a tres preguntas:
 *
 *   1. Linea base: cuanto tarda cada pantalla con un solo usuario y el servidor
 *      en reposo.
 *   2. Estres: hasta cuantos usuarios simultaneos aguanta antes de romperse
 *      (errores o tiempos inaceptables), subiendo la carga por escalones.
 *   3. Capacidad: cuantos usuarios caben de forma viable en un solo servidor,
 *      derivado de la carga sostenible que cumple el acuerdo de servicio.
 *
 *   npm run test:estres:plataforma
 *   npm run test:estres:plataforma -- --escalones=1,10,50,100 --segundos=30
 *   npm run test:estres:plataforma -- --sla=2 --pensar=30
 *
 * Credenciales solo por entorno (QA_EMAIL, QA_PASSWORD), igual que
 * `qa-estres.mjs`. Todo lo que pide es de lectura: no escribe en base salvo el
 * propio inicio de sesion. Contra algo que no sea localhost se niega sin
 * `--si-no-es-local`, porque la rampa esta hecha para tumbar el servidor.
 *
 * Deja `reportes/estres-plataforma.json` con todas las cifras; el informe se
 * redacta a partir de ese archivo.
 */
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { monitorEventLoopDelay } from 'perf_hooks';
import { hostname, cpus, totalmem, platform, release } from 'os';
import { renderReporte, evaluar } from './qa-estres-plataforma-reporte.mjs';
import { pidDelPuerto, conRecursos } from './qa-recursos.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = join(raiz, 'reportes');

const arg = (n, def) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`));
  return p ? p.slice(n.length + 3) : def;
};
const base = arg('base', 'http://localhost:3001').replace(/\/$/, '');
const programa = arg('programa', null);
const escalones = arg('escalones', '1,5,10,25,50,75,100,150,200,300,400,500')
  .split(',')
  .map(Number)
  .filter((n) => n > 0);
const segundosEscalon = Number(arg('segundos', '40'));
const repeticionesBase = Number(arg('repeticiones', '30'));
// Acuerdo de servicio con el que se juzga "viable": p95 por debajo de esto y
// menos de 1 % de errores.
const slaSeg = Number(arg('sla', '2'));
// Segundos que un usuario real tarda entre una accion y la siguiente.
const pensarSeg = Number(arg('pensar', '30'));
const permitirRemoto = process.argv.includes('--si-no-es-local');

const host = new URL(base).hostname;
const esLocal = ['localhost', '127.0.0.1', '::1'].includes(host);
if (!esLocal && !permitirRemoto) {
  console.error(
    `\n  ${base} no es local. La rampa sube hasta ${Math.max(...escalones)} usuarios\n` +
      `  sin pausa y esta hecha para encontrar el punto en que el servidor cae.\n` +
      `  Si de verdad quieres medir ahi, repite con --si-no-es-local.\n`,
  );
  process.exit(2);
}

const email = process.env.QA_EMAIL;
const password = process.env.QA_PASSWORD;
if (!email || !password) {
  console.error(
    '\n  Faltan QA_EMAIL y QA_PASSWORD en el entorno.\n\n' +
      '    $env:QA_EMAIL="tu@correo"; $env:QA_PASSWORD="tu-clave"; npm run test:estres:plataforma\n',
  );
  process.exit(2);
}

// ── Medicion ────────────────────────────────────────────────────────────────

const pct = (ms, p) => {
  if (ms.length === 0) return 0;
  const o = Float64Array.from(ms).sort();
  return o[Math.min(o.length - 1, Math.ceil((p / 100) * o.length) - 1)];
};
const media = (ms) =>
  ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : 0;
const maximo = (ms) => ms.reduce((a, b) => (b > a ? b : a), 0);
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;

let galletas = '';

async function pedir(ruta, opciones = {}) {
  const t0 = performance.now();
  try {
    const r = await fetch(base + ruta, {
      ...opciones,
      signal: AbortSignal.timeout(30_000),
      headers: {
        ...(opciones.headers ?? {}),
        ...(galletas ? { cookie: galletas } : {}),
        ...(programa ? { 'X-Programa': programa } : {}),
      },
    });
    const cuerpo = await r.arrayBuffer();
    return {
      ms: performance.now() - t0,
      estado: r.status,
      ok: r.ok,
      bytes: cuerpo.byteLength,
      cuerpo,
      cabeceras: r.headers,
    };
  } catch (e) {
    return {
      ms: performance.now() - t0,
      estado: 0,
      ok: false,
      bytes: 0,
      error: String(e.cause?.code ?? e.name ?? e.message ?? e),
    };
  }
}

const enParalelo = (n, tarea) =>
  Promise.all(Array.from({ length: n }, (_, i) => tarea(i)));

const login = () =>
  pedir('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

// ── Recorrido de un usuario ─────────────────────────────────────────────────

/**
 * Lo que pide el navegador en una sesion tipica: entrar al espacio (perfil,
 * permisos, programas, menu), mirar proyectos, catalogos y equipos, y abrir el
 * analisis de gases, que es la pantalla mas pesada. Se agrupa por pantalla
 * para poder pasar de peticiones por segundo a usuarios.
 */
function pantallas(d) {
  const eq = encodeURIComponent(d.equipo ?? '');
  const gas = encodeURIComponent(d.gas ?? '');
  return [
    {
      nombre: 'Entrada al espacio',
      rutas: ['/auth/me', '/auth/permisos', '/programas', '/configuracion-espacio/modulos'],
    },
    { nombre: 'Proyectos', rutas: ['/proyectos', '/usuarios'] },
    { nombre: 'Catalogos y equipos', rutas: ['/monitoreo/agentes', '/equipos/tipos', '/monitoreo/equipos'] },
    ...(d.equipo
      ? [
          {
            nombre: 'Analisis de gases',
            rutas: [
              '/monitoreo/analisis-datos/resumen',
              `/monitoreo/analisis-datos/estado-gases?equipo=${eq}`,
              `/monitoreo/analisis-datos/serie?equipo=${eq}&gas=${gas}`,
              '/monitoreo/analisis-datos/cobertura',
            ],
          },
        ]
      : []),
  ];
}

// ── Corrida ─────────────────────────────────────────────────────────────────

const log = (...t) => console.log(...t);
mkdirSync(carpeta, { recursive: true });

const inicio = new Date();
const entrada = await login();
if (!entrada.ok) {
  console.error(
    entrada.estado === 0
      ? `\n  Nadie escucha en ${base} (${entrada.error}). Levanta el backend y repite.\n`
      : `\n  Login rechazado (${entrada.estado}). Revisa QA_EMAIL y QA_PASSWORD.\n`,
  );
  process.exit(2);
}
galletas = entrada.cabeceras
  .getSetCookie()
  .map((c) => c.split(';')[0])
  .join('; ');

// Equipo y gas con datos, preguntados al sistema: medir sobre nada da 0 ms.
const datos = {};
const res = await pedir('/monitoreo/analisis-datos/resumen');
if (res.ok) {
  const series = JSON.parse(Buffer.from(res.cuerpo).toString('utf8')).series ?? [];
  if (series.length) {
    datos.equipo = series[0].equipo;
    datos.gas = series[0].gas;
  }
}
const PANT = pantallas(datos);
const RUTAS = PANT.flatMap((p) => p.rutas);
const rutasPorPantalla = RUTAS.length / PANT.length;

const pidApi = esLocal ? pidDelPuerto(new URL(base).port || 80) : null;
log(`\nPRUEBA DE ESTRES · PLATAFORMA SIGMA`);
log(`API ${base} · pid ${pidApi ?? 'no visible'} · ${RUTAS.length} rutas en ${PANT.length} pantallas`);
log(`Dato: equipo ${datos.equipo ?? '(sin series)'} · gas ${datos.gas ?? '-'}\n`);

// Las rutas que este usuario no puede ver no se miden: un 403 instantaneo
// abarata la media sin decir nada del rendimiento.
const visibles = [];
for (const ruta of RUTAS) {
  const x = await pedir(ruta);
  if (x.ok) visibles.push(ruta);
  else log(`  (se omite ${ruta.split('?')[0]}: HTTP ${x.estado})`);
}

// 1. Linea base ──────────────────────────────────────────────────────────────
log('1. Linea base (1 usuario, servidor en reposo)');
const reposo = await conRecursos(pidApi, () =>
  new Promise((r) => setTimeout(r, 10_000)),
);
const lineaBase = [];
const { recursos: recursosBase } = await conRecursos(pidApi, async () => {
  for (const ruta of visibles) {
    const ms = [];
    let bytes = 0;
    for (let i = 0; i < repeticionesBase; i++) {
      const x = await pedir(ruta);
      ms.push(x.ms);
      bytes = x.bytes;
    }
    const fila = {
      ruta: ruta.split('?')[0],
      p50: r1(pct(ms, 50)),
      p95: r1(pct(ms, 95)),
      max: r1(maximo(ms)),
      kb: r1(bytes / 1024),
    };
    lineaBase.push(fila);
    log(`   ${fila.ruta.padEnd(42)} p50 ${String(fila.p50).padStart(6)} ms  p95 ${String(fila.p95).padStart(6)} ms`);
  }
});

const loginMs = [];
for (let i = 0; i < 10; i++) loginMs.push((await login()).ms);
log(`   ${'/auth/login'.padEnd(42)} p50 ${String(r1(pct(loginMs, 50))).padStart(6)} ms  p95 ${String(r1(pct(loginMs, 95))).padStart(6)} ms`);

// 2. Ingreso simultaneo (cambio de guardia) ─────────────────────────────────
log('\n2. Ingreso simultaneo (muchos login a la vez)');
const ingresos = [];
for (const n of [10, 25, 50, 100]) {
  const t0 = performance.now();
  const rs = await enParalelo(n, () => login());
  const total = performance.now() - t0;
  const ms = rs.map((x) => x.ms);
  const fila = {
    usuarios: n,
    totalSeg: r2(total / 1000),
    p95: r1(pct(ms, 95)),
    errores: rs.filter((x) => !x.ok).length,
    estados: [...new Set(rs.filter((x) => !x.ok).map((x) => x.estado))],
  };
  ingresos.push(fila);
  log(`   ${String(n).padStart(4)} a la vez: el ultimo entra a los ${fila.totalSeg} s, p95 ${fila.p95} ms, ${fila.errores} errores`);
  await new Promise((r) => setTimeout(r, 3000));
}

// 3. Rampa ──────────────────────────────────────────────────────────────────
log(`\n3. Rampa de estres (${segundosEscalon} s por escalon, sin tiempo de espera entre peticiones)`);
const rampa = [];
const lag = monitorEventLoopDelay({ resolution: 10 });
let quiebre = null;
for (const vu of escalones) {
  const ms = [];
  const errores = {};
  let fallidas = 0;
  lag.reset();
  lag.enable();
  const { recursos } = await conRecursos(pidApi, async () => {
    const fin = performance.now() + segundosEscalon * 1000;
    await enParalelo(vu, async (u) => {
      let i = u;
      while (performance.now() < fin) {
        const ruta = visibles[i++ % visibles.length];
        const x = await pedir(ruta);
        ms.push(x.ms);
        if (!x.ok) {
          fallidas++;
          const k = x.estado || x.error;
          errores[k] = (errores[k] ?? 0) + 1;
        }
      }
    });
  });
  lag.disable();
  const fila = {
    usuarios: vu,
    peticiones: ms.length,
    rps: r1(ms.length / segundosEscalon),
    p50: r1(pct(ms, 50)),
    p95: r1(pct(ms, 95)),
    p99: r1(pct(ms, 99)),
    max: r1(maximo(ms)),
    errorPct: r2((fallidas / Math.max(1, ms.length)) * 100),
    errores,
    // Si el generador se atasca, lo lento es el generador y no el servidor.
    generadorLagMs: r1(lag.percentile(99) / 1e6),
    recursos,
  };
  rampa.push(fila);
  log(
    `   ${String(vu).padStart(4)} usuarios: ${String(fila.rps).padStart(6)} pet/s  p50 ${String(fila.p50).padStart(6)}  p95 ${String(fila.p95).padStart(7)}  p99 ${String(fila.p99).padStart(7)} ms  errores ${fila.errorPct} %` +
      (recursos ? `  CPU api ${recursos.apiNucleosMedio} nucleos  RAM api ${recursos.apiMbPico} MB` : ''),
  );
  if (fila.errorPct > 5 || fila.p95 > 10_000) {
    quiebre = fila;
    log(`   >> punto de quiebre: ${fila.errorPct > 5 ? `${fila.errorPct} % de errores` : `p95 de ${(fila.p95 / 1000).toFixed(1)} s`}`);
    break;
  }
  await new Promise((r) => setTimeout(r, 5000));
}

// 4. Capacidad ──────────────────────────────────────────────────────────────
const cumplen = rampa.filter((f) => f.p95 <= slaSeg * 1000 && f.errorPct < 1);
const sostenible = cumplen.at(-1) ?? null;
const techo = rampa.reduce((a, f) => (f.rps > a.rps ? f : a), rampa[0]);
// Un usuario activo abre una pantalla cada `pensarSeg` segundos.
const petPorUsuario = rutasPorPantalla / pensarSeg;
const usuariosActivos = sostenible ? Math.floor(sostenible.rps / petPorUsuario) : 0;
const capacidad = {
  slaSeg,
  pensarSeg,
  rutasPorPantalla: r1(rutasPorPantalla),
  petPorUsuarioSeg: Math.round(petPorUsuario * 1000) / 1000,
  sostenible: sostenible && {
    usuariosSimultaneosSinPausa: sostenible.usuarios,
    rps: sostenible.rps,
    p95: sostenible.p95,
  },
  techoRps: techo?.rps,
  techoUsuarios: techo?.usuarios,
  usuariosActivosViables: usuariosActivos,
  // Margen del 30 % para picos y para lo que no se midio (escrituras, PDF).
  usuariosActivosConMargen: Math.floor(usuariosActivos * 0.7),
};
log('\n4. Capacidad');
log(`   Sostenible con p95 <= ${slaSeg} s y < 1 % errores: ${sostenible ? `${sostenible.rps} pet/s (${sostenible.usuarios} usuarios sin pausa)` : 'ningun escalon'}`);
log(`   Techo: ${techo?.rps} pet/s con ${techo?.usuarios} usuarios`);
log(`   Un usuario real (${r1(rutasPorPantalla)} peticiones por pantalla, una cada ${pensarSeg} s) = ${capacidad.petPorUsuarioSeg} pet/s`);
log(`   => ~${usuariosActivos} usuarios activos a la vez; ~${capacidad.usuariosActivosConMargen} con 30 % de margen`);

const informe = {
  generadoEn: inicio.toISOString(),
  duracionMin: r1((Date.now() - inicio.getTime()) / 60000),
  entorno: {
    base,
    local: esLocal,
    maquina: `${hostname()} · ${cpus()[0]?.model?.trim()} · ${cpus().length} hilos · ${Math.round(totalmem() / 2 ** 30)} GB · ${platform()} ${release()}`,
    node: process.version,
    usuario: email,
    programa,
    datos,
  },
  parametros: { escalones, segundosEscalon, repeticionesBase },
  rutasOmitidas: RUTAS.filter((r) => !visibles.includes(r)).map((r) => r.split('?')[0]),
  pantallas: PANT.map((p) => ({ nombre: p.nombre, rutas: p.rutas.map((r) => r.split('?')[0]) })),
  reposo: reposo.recursos,
  lineaBase,
  recursosBase,
  login: { p50: r1(pct(loginMs, 50)), p95: r1(pct(loginMs, 95)) },
  ingresos,
  rampa,
  quiebre: quiebre && { usuarios: quiebre.usuarios, errorPct: quiebre.errorPct, p95: quiebre.p95 },
  capacidad,
};
const ruta = join(carpeta, 'estres-plataforma.json');
writeFileSync(ruta, JSON.stringify(informe, null, 2));
log(`\nCifras en ${ruta.replace(/\\/g, '/')}`);

// Reporte de ejecucion: cada medicion contra su meta, Aprobado o Fallido.
const rutaHtml = join(carpeta, 'estres-plataforma.html');
writeFileSync(rutaHtml, renderReporte(informe));
const pruebas = evaluar(informe).flatMap((x) => x.pruebas);
const fallidas = pruebas.filter((p) => !p.ok);
log(
  `Reporte: ${pruebas.length - fallidas.length}/${pruebas.length} aprobadas en ${rutaHtml.replace(/\\/g, '/')}`,
);
for (const p of fallidas) log(`   ✗ ${p.nombre} → ${p.obtenido}`);
if (fallidas.length) process.exitCode = 1;
