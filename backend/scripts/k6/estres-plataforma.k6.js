/**
 * Prueba de estres de la plataforma SIGMA en k6 (Grafana k6).
 *
 * No se lanza a mano: lo lanza `npm run test:estres:k6` (scripts/qa-estres-k6.mjs),
 * que ademas mide CPU y memoria del servidor y arma el reporte. A mano tambien
 * funciona:
 *
 *   k6 run -e BASE=http://localhost:3005 -e QA_EMAIL=... -e QA_PASSWORD=... scripts/k6/estres-plataforma.k6.js
 *
 * Tres fases, una detras de otra, cada una como escenario de k6:
 *
 *   base        1 usuario recorre cada pantalla REPETICIONES veces, y 10 logins.
 *   login_N     N inicios de sesion a la vez (10, 25, 50, 100): el cambio de guardia.
 *   escalon_N   N usuarios sin pausa durante SEGUNDOS, de 1 hasta 500.
 *
 * Las metas son thresholds: k6 marca cada una con ✓ o ✗ y sale con codigo 99 si
 * alguna falla. Que un escalon supere los 2 s NO es un threshold: buscar ese
 * limite es el objetivo de la prueba. Si un escalon pasa de 10 s de p95 la
 * prueba se aborta ahi: es el punto de quiebre.
 */
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import exec from 'k6/execution';
// Resumen de consola oficial de k6 (jslib de Grafana): al definir handleSummary
// k6 deja de imprimirlo solo, y es la evidencia de las metas con ✓ y ✗.
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';

const BASE = (__ENV.BASE || 'http://localhost:3005').replace(/\/$/, '');
const ESCALONES = (__ENV.ESCALONES || '1,5,10,25,50,75,100,150,200,300,400,500')
  .split(',')
  .map(Number)
  .filter((n) => n > 0);
const SEGUNDOS = Number(__ENV.SEGUNDOS || 40);
const PAUSA = 5;
const REPETICIONES = Number(__ENV.REPETICIONES || 30);
const BASE_MAX = Number(__ENV.BASE_MAX_SEG || 90);
// RAFAGAS=0 corre sin rafagas de login (linea base pura contra un servidor compartido).
const RAFAGAS = (__ENV.RAFAGAS || '10,25,50,100')
  .split(',')
  .map(Number)
  .filter((n) => n > 0);
const RAFAGA_SEG = Number(__ENV.RAFAGA_SEG || 20);
const PROGRAMA = __ENV.PROGRAMA || '';
// Cuentas para las rafagas de login: con una sola, los 50 logins actualizan la
// misma fila de `usuarios` (ultimo acceso, intentos) y se esperan entre si, cosa
// que con 50 personas distintas no pasa. QA_CUENTAS=50 y QA_PATRON con `{n}` o
// `{nn}` (p. ej. `qa.estres{nn}@sigma.test` -> qa.estres01 ... qa.estres50);
// todas con QA_PASSWORD_CUENTAS, o con QA_PASSWORD si no se da. Sin QA_CUENTAS
// las rafagas usan QA_EMAIL, como antes.
const CUENTAS = Number(__ENV.QA_CUENTAS || 0);
const PATRON = __ENV.QA_PATRON || '';
const cuenta = (i) => {
  const n = (i % CUENTAS) + 1;
  return PATRON.replace('{nn}', String(n).padStart(2, '0')).replace('{n}', String(n));
};

const METAS = { pantallaP95: 1000, loginP95: 1500, ingresoMax: 15000, errores: 0.01, quiebreP95: 10000 };

// Las pantallas que abre un usuario, igual que en qa-estres-plataforma.mjs.
const PANTALLAS = [
  { nombre: 'Entrada al espacio', rutas: ['/auth/me', '/auth/permisos', '/programas', '/configuracion-espacio/modulos'] },
  { nombre: 'Proyectos', rutas: ['/proyectos', '/usuarios'] },
  { nombre: 'Catalogos y equipos', rutas: ['/monitoreo/agentes', '/equipos/tipos', '/monitoreo/equipos'] },
  {
    nombre: 'Analisis de gases',
    rutas: [
      '/monitoreo/analisis-datos/resumen',
      '/monitoreo/analisis-datos/estado-gases?equipo={equipo}',
      '/monitoreo/analisis-datos/serie?equipo={equipo}&gas={gas}',
      '/monitoreo/analisis-datos/cobertura',
    ],
  },
];
const RUTAS = PANTALLAS.flatMap((p) => p.rutas);
const nombre = (r) => r.split('?')[0];
// Peticiones que no recibieron respuesta: el proceso se cayo o corto la conexion.
const sinRespuesta = new Counter('sin_respuesta');

// ── Calendario: cada fase empieza cuando termina la anterior ────────────────
const scenarios = {
  base: { executor: 'per-vu-iterations', vus: 1, iterations: 1, maxDuration: `${BASE_MAX}s`, exec: 'lineaBase' },
};
let t = BASE_MAX;
for (const n of RAFAGAS) {
  scenarios[`login_${n}`] = {
    executor: 'per-vu-iterations', vus: n, iterations: 1, startTime: `${t}s`, maxDuration: `${RAFAGA_SEG}s`, exec: 'ingreso',
  };
  t += RAFAGA_SEG;
}
const inicioRampa = t;
for (const n of ESCALONES) {
  scenarios[`escalon_${String(n).padStart(4, '0')}`] = {
    executor: 'constant-vus', vus: n, duration: `${SEGUNDOS}s`, startTime: `${t}s`, gracefulStop: '5s', exec: 'rampa',
  };
  t += SEGUNDOS + PAUSA;
}

// Codigo HTTP de cada respuesta que no fue 200, por fase. Sin esto el resumen
// solo dice cuantas fallaron, y no si fue un 500 del API, un 502/504 del proxy
// o un 429 de un limite (corrida remota del 14/10/2026). Un contador por fase y
// codigo, porque el resumen de k6 no desglosa etiquetas sin un threshold; los
// que nunca se usan no aparecen en el resumen.
const ESTADOS = [400, 401, 403, 404, 408, 409, 413, 429, 500, 502, 503, 504];
const erroresHttp = {};
for (const fase of Object.keys(scenarios)) {
  for (const e of [...ESTADOS.map(String), 'otro']) erroresHttp[`${fase}|${e}`] = new Counter(`error_http__${fase}__${e}`);
}
const anotarError = (r) => {
  // 0 es «sin respuesta» y ya lo cuenta `sin_respuesta`.
  if (r.status === 200 || r.status === 0) return;
  const e = ESTADOS.includes(r.status) ? String(r.status) : 'otro';
  erroresHttp[`${exec.scenario.name}|${e}`]?.add(1);
};

const thresholds = {
  // Ninguna respuesta debe fallar en la navegacion en estado base.
  'http_req_failed{scenario:base}': ['rate==0'],
  // El servidor no debe caerse ni cortar conexiones en ninguna fase.
  sin_respuesta: ['count==0'],
};
for (const r of RUTAS) thresholds[`http_req_duration{scenario:base,name:${nombre(r)}}`] = [`p(95)<${METAS.pantallaP95}`];
thresholds['http_req_duration{scenario:base,name:/auth/login}'] = [`p(95)<${METAS.loginP95}`];
for (const n of RAFAGAS) {
  thresholds[`http_req_failed{scenario:login_${n}}`] = ['rate==0'];
  thresholds[`http_req_duration{scenario:login_${n}}`] = [`max<${METAS.ingresoMax}`];
}
for (const n of ESCALONES) {
  const e = `escalon_${String(n).padStart(4, '0')}`;
  thresholds[`http_req_failed{scenario:${e}}`] = [`rate<${METAS.errores}`];
  thresholds[`http_reqs{scenario:${e}}`] = ['count>=0'];
  thresholds[`http_req_duration{scenario:${e}}`] = [
    { threshold: `p(95)<${METAS.quiebreP95}`, abortOnFail: true, delayAbortEval: '10s' },
  ];
}

export const options = {
  scenarios,
  thresholds,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
  // Holgura para verificar una por una las cuentas de las rafagas (bcrypt en cada login).
  setupTimeout: '180s',
  // La prueba es de lectura; el cuerpo no hace falta guardarlo (ahorra memoria con 500 usuarios).
  discardResponseBodies: true,
};

// ── Sesion y dato ───────────────────────────────────────────────────────────

const credenciales = (email = __ENV.QA_EMAIL) =>
  JSON.stringify({
    email,
    password: email === __ENV.QA_EMAIL ? __ENV.QA_PASSWORD : __ENV.QA_PASSWORD_CUENTAS || __ENV.QA_PASSWORD,
  });
const cabeceras = (cookie) => ({ cookie, ...(PROGRAMA ? { 'X-Programa': PROGRAMA } : {}) });

export function setup() {
  if (!__ENV.QA_EMAIL || !__ENV.QA_PASSWORD) exec.test.abort('Faltan QA_EMAIL y QA_PASSWORD');
  const r = http.post(`${BASE}/auth/login`, credenciales(), {
    headers: { 'content-type': 'application/json' },
    responseType: 'text',
  });
  if (r.status !== 200) exec.test.abort(`Login rechazado (${r.status})`);
  // Las cuentas de las rafagas se prueban antes, una por una: una contraseña
  // mala se contaria como error de carga y, repetida, bloquearia la cuenta.
  if (CUENTAS > 0) {
    if (!/\{nn?\}/.test(PATRON)) exec.test.abort('QA_PATRON debe llevar {n} o {nn} (p. ej. qa.estres{nn}@sigma.test)');
    const malas = [];
    for (let i = 0; i < CUENTAS; i++) {
      const c = http.post(`${BASE}/auth/login`, credenciales(cuenta(i)), {
        headers: { 'content-type': 'application/json' },
        tags: { name: 'verificar-cuenta' },
      });
      if (c.status !== 200) malas.push(`${cuenta(i)} (${c.status})`);
    }
    if (malas.length) exec.test.abort(`Cuentas de las rafagas que no entran: ${malas.join(', ')}`);
    const mayor = Math.max(0, ...RAFAGAS);
    if (mayor > CUENTAS) console.warn(`La rafaga de ${mayor} reutiliza cuentas: solo hay ${CUENTAS}`);
  }
  const cookie = Object.entries(r.cookies)
    .map(([k, v]) => `${k}=${v[0].value}`)
    .join('; ');
  // Un codigo de programa que no existe no da error: el owner cae a su programa
  // propio y se mediria otro espacio sin avisar.
  if (PROGRAMA) {
    const ps = http.get(`${BASE}/programas`, { headers: cabeceras(cookie), responseType: 'text' });
    const codigos = ps.status === 200 ? (ps.json() || []).map((p) => p.codigo) : [];
    if (!codigos.includes(PROGRAMA)) {
      exec.test.abort(`El programa «${PROGRAMA}» no existe en ${BASE}. Programas: ${codigos.join(', ') || '(no se pudieron leer)'}`);
    }
  }
  // Equipo y gas con datos, preguntados al sistema: medir sobre nada da 0 ms.
  const res = http.get(`${BASE}/monitoreo/analisis-datos/resumen`, { headers: cabeceras(cookie), responseType: 'text' });
  const serie = res.status === 200 ? (res.json('series') || [])[0] : null;
  const candidatas = RUTAS.filter((r) => serie || !r.includes('{equipo}')).map((r) =>
    serie ? r.replace('{equipo}', encodeURIComponent(serie.equipo)).replace('{gas}', encodeURIComponent(serie.gas)) : r,
  );
  // Se omiten, y quedan en el informe en vez de contarse como errores, las rutas
  // que un usuario de ese programa nunca abriria: las que la version desplegada
  // aun no tiene (Nest responde 404 «Cannot GET») y las de un modulo apagado en
  // el programa (403 con `moduloInactivo`; ningun programa tiene todos). Un 403
  // instantaneo abarataria la media sin decir nada del rendimiento. Cualquier
  // otro fallo (403 de permisos, 500...) se sigue midiendo.
  const rutasOmitidas = [];
  const motivos = [];
  const rutas = candidatas.filter((r) => {
    const p = http.get(BASE + r, { headers: cabeceras(cookie), responseType: 'text', tags: { name: 'sondeo' } });
    const cuerpo = p.body || '';
    const motivo =
      p.status === 404 && /Cannot GET/.test(cuerpo) ? 'no existe en esta version'
      : p.status === 403 && /moduloInactivo/.test(cuerpo) ? `modulo apagado en ${PROGRAMA || 'el programa propio'}`
      : null;
    if (motivo) {
      rutasOmitidas.push(nombre(r));
      motivos.push(`${nombre(r)} (${motivo})`);
    }
    return !motivo;
  });
  if (!rutas.length) exec.test.abort(`Ninguna ruta medible en ${BASE}: revisar la URL base o el programa`);
  if (motivos.length) console.warn(`Rutas omitidas: ${motivos.join(', ')}`);
  return {
    cookie,
    rutas,
    rutasOmitidas,
    // Para el informe: con cuantas cuentas se hicieron las rafagas (0 = solo QA_EMAIL).
    cuentasRafagas: CUENTAS > 0 ? { cantidad: CUENTAS, patron: PATRON } : null,
    datos: serie ? { equipo: serie.equipo, gas: serie.gas } : {},
    // Epoch del arranque de los escenarios, para cruzar con el muestreo de CPU.
    t0: Date.now(),
    calendario: { baseMax: BASE_MAX, rafagas: RAFAGAS, rafagaSeg: RAFAGA_SEG, inicioRampa, escalones: ESCALONES, segundos: SEGUNDOS, pausa: PAUSA },
    pantallas: PANTALLAS.map((p) => ({ nombre: p.nombre, rutas: p.rutas.map(nombre) })),
  };
}

const pedir = (d, ruta) => {
  const r = http.get(BASE + ruta, { headers: cabeceras(d.cookie), tags: { name: nombre(ruta) }, timeout: '30s' });
  check(r, { 'respuesta 200': (x) => x.status === 200 });
  if (r.status === 0) sinRespuesta.add(1);
  anotarError(r);
  return r;
};

const entrar = (email) => {
  const r = http.post(`${BASE}/auth/login`, credenciales(email), {
    headers: { 'content-type': 'application/json' },
    tags: { name: '/auth/login' },
    timeout: '30s',
  });
  if (r.status === 0) sinRespuesta.add(1);
  anotarError(r);
  return r;
};

// ── Fases ───────────────────────────────────────────────────────────────────

export function lineaBase(d) {
  for (const ruta of d.rutas) for (let i = 0; i < REPETICIONES; i++) pedir(d, ruta);
  for (let i = 0; i < 10; i++) check(entrar(), { 'login 200': (x) => x.status === 200 });
}

export function ingreso() {
  // Cada usuario de la rafaga hace una sola iteracion: su numero dentro del
  // escenario elige la cuenta, asi nadie repite mientras alcancen.
  const email = CUENTAS > 0 ? cuenta(exec.scenario.iterationInTest) : undefined;
  check(entrar(email), { 'login 200': (x) => x.status === 200 });
}

export function rampa(d) {
  // Cada usuario arranca en una pantalla distinta y sigue el recorrido.
  const i = exec.vu.idInTest + exec.vu.iterationInScenario;
  pedir(d, d.rutas[i % d.rutas.length]);
}

export function handleSummary(data) {
  const salida = __ENV.SUMMARY || 'reportes/k6-resumen.json';
  const texto = textSummary(data, { indent: ' ', enableColors: false });
  // setup() devuelve la cookie de sesión. No se guarda en el resumen: el JSON
  // queda como evidencia en el repo y una cookie vigente es una credencial
  // (OBS-HT16-06). qa-estres-k6.mjs no la usa.
  const sinCredenciales = data.setup_data
    ? { ...data, setup_data: { ...data.setup_data, cookie: undefined } }
    : data;
  return {
    stdout: texto,
    [salida]: JSON.stringify(sinCredenciales, null, 2),
    [salida.replace(/\.json$/, '.txt')]: texto,
  };
}
