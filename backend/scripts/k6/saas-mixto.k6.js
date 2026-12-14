/**
 * Prueba de estres de SIGMA como SaaS: los programas usandolo A LA VEZ, cada
 * usuario con el flujo real de su programa y con tiempo de lectura entre
 * pantallas (k6).
 *
 * A diferencia de estres-plataforma.k6.js (navegacion sin pausa, un programa)
 * y de operaciones-pesadas.k6.js (cada operacion aislada), aqui cada usuario
 * virtual pertenece a un programa y recorre una sesion de trabajo:
 *
 *   Todos            entrada al espacio → proyectos → catalogos y equipos
 *   Fichas de campo  bandeja de fichas → abrir una → GUARDAR una ficha nueva
 *   (San Martin, CV) → descargar su PDF (PROB_PDF) → exportar Excel (PROB_EXCEL)
 *   Analisis gases   pantallas de analisis → reporte PDF (PROB_REPORTE)
 *   (Minsur)         → importar un export de Crowcon de un turno (PROB_IMPORTAR)
 *
 * Lo que un programa no tiene (modulo apagado, sin fichas) se omite solo. Los
 * usuarios se reparten entre programas segun MEZCLA, y la carga sube por
 * escalones (constant-vus) hasta que el p95 pasa de 10 s.
 *
 * Tiempo de lectura: PENSAR segundos (± 50 %) entre pantallas. Un usuario real
 * lee ~30 s; con PENSAR=10 cada usuario virtual genera la carga de 3 reales, y
 * asi se llega al limite sin miles de usuarios virtuales en la PC. El resumen
 * convierte: usuarios reales = virtuales × 30 / PENSAR.
 *
 *   k6 run -e BASE=https://sigma.ceneris.com/api -e PROGRAMAS=MINSUR,SAN_MARTIN,CERRO_VERDE \
 *          -e QA_EMAIL=... -e QA_PASSWORD=... scripts/k6/saas-mixto.k6.js
 *
 * Opcionales: MEZCLA=MINSUR:1,SAN_MARTIN:1,CERRO_VERDE:1  ESCALONES=10,25,50,...
 *   SEGUNDOS=120  PENSAR=10  PROB_PDF=0.5  PROB_EXCEL=0.1  PROB_REPORTE=0.3  PROB_IMPORTAR=0.1
 *
 * Escribe en produccion: fichas en borrador con «[QA-ESTRES]» en notasCampo, e
 * importaciones (equipo «Crowcon · QA-ESTRES-...») que se borran al terminar cada una.
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import exec from 'k6/execution';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';

const BASE = (__ENV.BASE || 'http://localhost:3005').replace(/\/$/, '');
const PROGRAMAS = (__ENV.PROGRAMAS || 'MINSUR').split(',').map((s) => s.trim()).filter(Boolean);
const PESOS = (() => {
  const p = {};
  for (const par of (__ENV.MEZCLA || '').split(',').filter(Boolean)) {
    const [c, w] = par.split(':');
    p[c.trim()] = Number(w);
  }
  return PROGRAMAS.map((c) => ({ codigo: c, peso: p[c] > 0 ? p[c] : 1 }));
})();
const ESCALONES = (__ENV.ESCALONES || '10,25,50,100,150,200,300,400,600').split(',').map(Number).filter((n) => n > 0);
const SEGUNDOS = Number(__ENV.SEGUNDOS || 120);
const PAUSA = 10;
const PENSAR = Number(__ENV.PENSAR || 10);
const LECTURA_REAL = 30;
const PROB = {
  pdf: Number(__ENV.PROB_PDF ?? 0.5),
  excel: Number(__ENV.PROB_EXCEL ?? 0.1),
  reporte: Number(__ENV.PROB_REPORTE ?? 0.3),
  importar: Number(__ENV.PROB_IMPORTAR ?? 0.1),
};
const MARCA = '[QA-ESTRES]';
const SLA_MS = 2000;
const QUIEBRE_MS = 10000;

// Operaciones pesadas: se reportan aparte de la navegacion.
const PESADAS = ['ficha_crear', 'ficha_pdf', 'ficha_excel', 'reporte_pdf', 'importar'];

// Export de Crowcon de un turno (8 h cada 10 s, 4 gases): 2,880 filas.
const CSV = (() => {
  const filas = ['Time,O2 (%vol),CO (ppm),H2S (ppm),LEL (%LEL)'];
  const pad = (n) => String(n).padStart(2, '0');
  for (let s = 0; s < 8 * 3600; s += 10) {
    const h = 8 + Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    filas.push(`01/01/2020 ${pad(h)}:${pad(m)}:${pad(s % 60)},${(20.9 - (s % 70) / 1000).toFixed(1)},${(s / 10) % 13},${(((s / 10) % 7) / 10).toFixed(1)},0`);
  }
  return filas.join('\n');
})();

const NAVEGACION = [
  { pantalla: 'entrada', rutas: ['/auth/me', '/auth/permisos', '/programas', '/configuracion-espacio/modulos'] },
  { pantalla: 'proyectos', rutas: ['/proyectos', '/usuarios'] },
  { pantalla: 'catalogos', rutas: ['/monitoreo/agentes', '/equipos/tipos', '/monitoreo/equipos'] },
];
const ANALISIS = [
  '/monitoreo/analisis-datos/resumen',
  '/monitoreo/analisis-datos/estado-gases?equipo={equipo}',
  '/monitoreo/analisis-datos/serie?equipo={equipo}&gas={gas}',
  '/monitoreo/analisis-datos/cobertura',
];

// ── Calendario y metas ──────────────────────────────────────────────────────
const esc = (n) => `mix_${String(n).padStart(4, '0')}`;
const scenarios = {};
let t = 0;
for (const n of ESCALONES) {
  scenarios[esc(n)] = { executor: 'constant-vus', vus: n, duration: `${SEGUNDOS}s`, startTime: `${t}s`, gracefulStop: '30s', exec: 'sesion' };
  t += SEGUNDOS + PAUSA;
}
// Cada pantalla y operacion por separado: cuanto piensa el servidor (waiting,
// hasta el primer byte) y cuanto tarda en llegar la respuesta (receiving), y
// cuanto pesa. Asi se ve que respuesta es la que se demora en descargar.
const POR_PANTALLA = () => [
  ...NAVEGACION.flatMap((n) => n.rutas), ...ANALISIS.map((r) => r.split('?')[0]),
  '/monitoreo/fichas', '/monitoreo/fichas/:id', ...PESADAS,
];
const thresholds = { sin_respuesta: ['count==0'] };
for (const n of ESCALONES) {
  const s = esc(n);
  thresholds[`http_req_duration{scenario:${s},tipo:navegacion}`] = [
    { threshold: `p(95)<${QUIEBRE_MS}`, abortOnFail: true, delayAbortEval: '20s' },
  ];
  thresholds[`http_req_failed{scenario:${s}}`] = ['rate<0.01'];
  thresholds[`http_reqs{scenario:${s}}`] = ['count>=0'];
  for (const p of PROGRAMAS) thresholds[`http_req_duration{scenario:${s},programa:${p},tipo:navegacion}`] = ['p(95)<60000'];
  for (const nombre of POR_PANTALLA()) {
    for (const k of ['http_req_duration', 'http_req_waiting', 'http_req_receiving']) thresholds[`${k}{scenario:${s},name:${nombre}}`] = ['p(95)<600000'];
    thresholds[`respuesta_kb{scenario:${s},name:${nombre}}`] = ['avg>=0'];
  }
}
const sinRespuesta = new Counter('sin_respuesta');
const respuestaKb = new Trend('respuesta_kb');

export const options = {
  scenarios,
  thresholds,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
  // El sondeo de 3 programas tardo ~5 min en produccion (15/10): PDF y subidas de prueba.
  setupTimeout: '900s',
  discardResponseBodies: true,
};

// ── Sondeo por programa ─────────────────────────────────────────────────────
const cab = (cookie, programa, extra = {}) => ({ cookie, 'X-Programa': programa, ...extra });
const texto = { responseType: 'text' };
const COMUNES = [
  'proyectoId', 'personalId', 'equipoId', 'agenteId', 'fechaCampo', 'horaInicio', 'horaFin', 'dniEvaluado',
  'nombreEvaluado', 'puestoEvaluado', 'areaEvaluado', 'puntoMonitoreo', 'valorMin', 'valorMax', 'valorPico',
  'valorTwa', 'limitePermisible', 'superaLimite',
];
const ENDPOINT_POR_AGENTE = [
  [/sonometr/, 'sonometria'], [/dosimetr/, 'dosimetria'], [/frio/, 'estres-termico-frio'],
  [/calor/, 'estres-termico-calor'], [/mano.?brazo/, 'vibracion-mano-brazo'], [/cuerpo completo/, 'vibracion-cuerpo-completo'],
  [/vibraci/, 'vibracion-plantilla'], [/biolog/, 'biologicos'], [/disergon/, 'disergonomicos'], [/psicosocial/, 'psicosocial'],
  [/gases?\b/, 'gases'], [/iluminaci/, 'iluminacion'], [/radiaci/, 'radiacion-uv'], [/pantalla/, 'uso-pantallas'],
  [/silice/, 'silice'], [/inhalable/, 'particulas-inhalables'], [/respirable/, 'particulas-respirables'],
  [/humos/, 'humos-metalicos'], [/polvo/, 'polvo'],
];
const sinTildes = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const cuerpoFicha = (f) => {
  const b = { accion: 'borrador', notasCampo: `${MARCA} ${f.notasCampo || ''}`.trim().slice(0, 500) };
  for (const k of COMUNES) {
    if (f[k] === null || f[k] === undefined) continue;
    b[k] = k.startsWith('valor') || k === 'limitePermisible' ? Number(f[k]) : f[k];
  }
  if (typeof b.fechaCampo === 'string') b.fechaCampo = b.fechaCampo.slice(0, 10);
  for (const k of ['horaInicio', 'horaFin']) if (typeof b[k] === 'string') b[k] = b[k].slice(0, 5);
  b.datosAgente = f.datosAgente && typeof f.datosAgente === 'object' ? f.datosAgente : {};
  return b;
};
// Una ruta que el programa no tiene (modulo apagado o version sin ella) no la
// abriria nadie de ese programa: se omite en vez de contarse como error.
// Una peticion del sondeo que tarda mas de 5 s ya es un hallazgo: se anota.
const lento = (r, programa, que) => {
  if (r.timings.duration > 5000) console.warn(`Sondeo lento en ${programa}: ${que} tardo ${(r.timings.duration / 1000).toFixed(1)} s (${r.status})`);
  return r;
};
const disponible = (cookie, programa, ruta) => {
  const r = lento(http.get(BASE + ruta, { headers: cab(cookie, programa), ...texto, timeout: '90s', tags: { name: 'sondeo' } }), programa, `GET ${ruta.split('?')[0]}`);
  const cuerpo = r.body || '';
  if (r.status === 404 && /Cannot GET/.test(cuerpo)) return false;
  if (r.status === 403 && /moduloInactivo/.test(cuerpo)) return false;
  return r.status === 200;
};

function sondear(cookie, programa) {
  const p = { codigo: programa, pantallas: [], omitido: [] };
  for (const n of NAVEGACION) {
    const rutas = n.rutas.filter((r) => disponible(cookie, programa, r));
    if (rutas.length) p.pantallas.push({ pantalla: n.pantalla, rutas });
  }
  // Analisis de gases
  const res = http.get(`${BASE}/monitoreo/analisis-datos/resumen`, { headers: cab(cookie, programa), ...texto });
  const serie = res.status === 200 ? (res.json('series') || [])[0] : null;
  if (serie) {
    const rutas = ANALISIS.map((r) => r.replace('{equipo}', encodeURIComponent(serie.equipo)).replace('{gas}', encodeURIComponent(serie.gas)))
      .filter((r) => disponible(cookie, programa, r));
    if (rutas.length) p.pantallas.push({ pantalla: 'analisis', rutas });
    const rep = `/monitoreo/analisis-datos/reporte?equipo=${encodeURIComponent(serie.equipo)}`;
    if (disponible(cookie, programa, rep)) p.reporte = rep;
    else p.omitido.push('reporte_pdf');
  } else p.omitido.push('analisis de gases (sin datos o modulo apagado)');
  if (res.status === 200) {
    const id = subir(cookie, programa, 'sondeo');
    if (id) { p.importar = true; borrar(cookie, programa, id); } else p.omitido.push('importar');
  }

  // Fichas de campo
  const lf = lento(http.get(`${BASE}/monitoreo/fichas`, { headers: cab(cookie, programa), ...texto, timeout: '90s' }), programa, 'GET /monitoreo/fichas');
  const fichas = lf.status === 200 ? lf.json() || [] : [];
  if (lf.status === 200) {
    console.log(`${programa}: GET /monitoreo/fichas trae ${fichas.length} fichas, ${((lf.body || '').length / 1024).toFixed(0)} KB`
      + ` (compresion: ${lf.headers['Content-Encoding'] || 'ninguna'}, Content-Length: ${lf.headers['Content-Length'] || 'no'})`);
  }
  if (!fichas.length) {
    p.omitido.push('fichas de campo (sin fichas o modulo apagado)');
    return p;
  }
  p.fichas = fichas.slice(0, 30).map((f) => f.id);
  const ag = http.get(`${BASE}/monitoreo/agentes`, { headers: cab(cookie, programa), ...texto });
  const agentes = ag.status === 200 ? ag.json() || [] : [];
  const nombreAgente = (id) => (agentes.find((a) => a.id === id) || {}).nombre || '';
  for (const id of p.fichas.slice(0, 15)) {
    const r = lento(http.get(`${BASE}/monitoreo/fichas/${id}/ficha-campo/pdf`, { headers: cab(cookie, programa), timeout: '90s', tags: { name: 'sondeo' } }), programa, 'PDF de ficha');
    if (r.status === 200) { p.fichaPdf = id; break; }
  }
  if (!p.fichaPdf) p.omitido.push('ficha_pdf');
  const cuenta = {};
  for (const f of fichas) cuenta[f.proyectoId] = (cuenta[f.proyectoId] || 0) + 1;
  const proyecto = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0][0];
  if (disponible(cookie, programa, `/monitoreo/fichas/export?proyecto_id=${proyecto}`)) p.excel = proyecto;
  else p.omitido.push('ficha_excel');
  const motivos = [];
  for (const id of p.fichas.slice(0, 20)) {
    const det = http.get(`${BASE}/monitoreo/fichas/${id}`, { headers: cab(cookie, programa), ...texto });
    if (det.status !== 200) continue;
    const ficha = det.json();
    const agente = nombreAgente(ficha.agenteId);
    const tipo = (ENDPOINT_POR_AGENTE.find(([re]) => re.test(sinTildes(agente))) || [])[1];
    const cuerpo = cuerpoFicha(ficha);
    const { accion: _a, ...generico } = cuerpo;
    const intentos = (tipo ? [{ ruta: `/monitoreo/fichas/${tipo}`, cuerpo }] : []).concat([{ ruta: '/monitoreo/fichas', cuerpo: generico }]);
    for (const i of intentos) {
      const c = lento(http.post(BASE + i.ruta, JSON.stringify(i.cuerpo), {
        headers: cab(cookie, programa, { 'content-type': 'application/json' }), ...texto, tags: { name: 'sondeo' },
      }), programa, `POST ${i.ruta}`);
      if (c.status === 201 || c.status === 200) { p.fichaCrear = { ruta: i.ruta, cuerpo: i.cuerpo, agente }; break; }
      motivos.push(`${i.ruta} ${c.status}: ${(c.body || '').slice(0, 120)}`);
    }
    if (p.fichaCrear) break;
  }
  if (!p.fichaCrear) p.omitido.push(`ficha_crear (${motivos.slice(-1)[0] || 'sin detalle'})`);
  return p;
}

export function setup() {
  if (!__ENV.QA_EMAIL || !__ENV.QA_PASSWORD) exec.test.abort('Faltan QA_EMAIL y QA_PASSWORD');
  const r = http.post(`${BASE}/auth/login`, JSON.stringify({ email: __ENV.QA_EMAIL, password: __ENV.QA_PASSWORD }), {
    headers: { 'content-type': 'application/json' }, ...texto,
  });
  if (r.status !== 200) exec.test.abort(`Login rechazado (${r.status})`);
  const cookie = Object.entries(r.cookies).map(([k, v]) => `${k}=${v[0].value}`).join('; ');
  const ps = http.get(`${BASE}/programas`, { headers: { cookie }, ...texto });
  const codigos = ps.status === 200 ? (ps.json() || []).map((p) => p.codigo) : [];
  const faltan = PROGRAMAS.filter((c) => !codigos.includes(c));
  if (faltan.length) exec.test.abort(`Programas que no existen: ${faltan.join(', ')}. Programas: ${codigos.join(', ')}`);

  const programas = {};
  for (const c of PROGRAMAS) {
    programas[c] = sondear(cookie, c);
    const p = programas[c];
    const tiene = [p.fichaCrear && 'guardar ficha', p.fichaPdf && 'PDF de ficha', p.excel && 'Excel', p.reporte && 'reporte PDF', p.importar && 'importar']
      .filter(Boolean).join(', ') || 'solo navegacion';
    console.log(`${c}: ${p.pantallas.map((x) => x.pantalla).join(' > ')} | pesadas: ${tiene}${p.omitido.length ? ` | omitido: ${p.omitido.join('; ')}` : ''}`);
  }
  return { cookie, programas, t0: Date.now() };
}

// ── Peticiones ──────────────────────────────────────────────────────────────
function marcar(r, esperado = 200, name) {
  check(r, { [`respuesta ${esperado}`]: (x) => x.status === esperado });
  if (r.status === 0) sinRespuesta.add(1);
  else if (name) {
    // Content-Length si viene; si no (respuesta por trozos), lo que llego.
    const largo = Number(r.headers['Content-Length']) || (r.body ? r.body.byteLength ?? r.body.length : 0);
    if (largo) respuestaKb.add(largo / 1024, { name });
  }
  return r;
}
function subir(cookie, programa, etiqueta) {
  const nombre = `QA-ESTRES-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.csv`;
  const r = http.post(`${BASE}/monitoreo/analisis-datos/importar`, { archivo: http.file(CSV, nombre, 'text/csv') }, {
    headers: cab(cookie, programa), ...texto, timeout: '120s', tags: { name: etiqueta || 'importar', programa, tipo: 'pesada' },
  });
  if (etiqueta !== 'sondeo') marcar(r, 201, 'importar');
  else lento(r, programa, 'importar (subida de prueba)');
  if (r.status !== 201) return null;
  try { return r.json('importacion.id'); } catch (_) { return null; }
}
function borrar(cookie, programa, id) {
  const r = http.del(`${BASE}/monitoreo/analisis-datos/importaciones/${id}`, null, {
    headers: cab(cookie, programa), timeout: '120s', tags: { name: 'borrar-importacion', programa, tipo: 'pesada' },
  });
  if (r.status === 0) sinRespuesta.add(1);
}

// ── Sesion de un usuario ────────────────────────────────────────────────────
const pensar = () => sleep(PENSAR * (0.5 + Math.random()));

// Programa del usuario virtual segun MEZCLA: reparto fijo por numero de VU.
// Turno rotativo ponderado (MINSUR, SM, CV, MINSUR, ...): con cualquier
// cantidad de usuarios cada programa recibe su parte desde el primero.
const TURNOS = PESOS.flatMap((p) => Array(Math.max(1, Math.round(p.peso))).fill(p.codigo));
function programaDe(vu) {
  return TURNOS[(vu - 1) % TURNOS.length];
}

export function sesion(d) {
  const codigo = programaDe(exec.vu.idInTest);
  const p = d.programas[codigo];
  const h = cab(d.cookie, codigo);
  // El cuerpo se recibe (sin guardarlo) solo para medir cuanto pesa.
  const get = (ruta, name, tipo = 'navegacion', timeout = '60s') =>
    marcar(http.get(BASE + ruta, { headers: h, timeout, responseType: tipo === 'pesada' ? 'binary' : 'text', tags: { name, programa: codigo, tipo } }), 200, name);

  // Al entrar a un escalon nadie arranca a la vez: cada uno llega en algun
  // momento del primer tiempo de lectura.
  if (exec.vu.iterationInScenario === 0) sleep(Math.random() * PENSAR);

  for (const pant of p.pantallas) {
    if (pant.pantalla === 'analisis') continue;
    for (const r of pant.rutas) get(r, r.split('?')[0]);
    pensar();
  }
  if (p.fichas) {
    get('/monitoreo/fichas', '/monitoreo/fichas');
    pensar();
    get(`/monitoreo/fichas/${p.fichas[Math.floor(Math.random() * p.fichas.length)]}`, '/monitoreo/fichas/:id');
    pensar();
    if (p.fichaCrear) {
      const r = http.post(BASE + p.fichaCrear.ruta, JSON.stringify(p.fichaCrear.cuerpo), {
        headers: { ...h, 'content-type': 'application/json' }, timeout: '60s', tags: { name: 'ficha_crear', programa: codigo, tipo: 'pesada' },
      });
      marcar(r, 201, 'ficha_crear');
      pensar();
    }
    if (p.fichaPdf && Math.random() < PROB.pdf) {
      get(`/monitoreo/fichas/${p.fichaPdf}/ficha-campo/pdf`, 'ficha_pdf', 'pesada', '90s');
      pensar();
    }
    if (p.excel && Math.random() < PROB.excel) {
      get(`/monitoreo/fichas/export?proyecto_id=${p.excel}`, 'ficha_excel', 'pesada', '90s');
      pensar();
    }
  }
  const analisis = p.pantallas.find((x) => x.pantalla === 'analisis');
  if (analisis) {
    for (const r of analisis.rutas) get(r, r.split('?')[0]);
    pensar();
    if (p.reporte && Math.random() < PROB.reporte) {
      get(p.reporte, 'reporte_pdf', 'pesada', '90s');
      pensar();
    }
    if (p.importar && Math.random() < PROB.importar) {
      const id = subir(d.cookie, codigo);
      if (id) borrar(d.cookie, codigo, id);
      pensar();
    }
  }
}

// ── Resumen ─────────────────────────────────────────────────────────────────
export function handleSummary(data) {
  const salida = __ENV.SUMMARY || 'reportes/k6-saas.json';
  const m = data.metrics;
  const v = (k) => m[k]?.values;
  const seg = (x) => (x === undefined ? '   —  ' : `${(x / 1000).toFixed(2).padStart(5)} s`);
  const factor = LECTURA_REAL / PENSAR;
  const filas = [];
  const lineas = ['', `SIGMA COMO SAAS · ${PROGRAMAS.join(' + ')} · ${BASE}`,
    `Lectura entre pantallas ${PENSAR} s (±50 %): 1 usuario virtual ≈ ${factor.toFixed(1)} usuarios reales (que leen ~${LECTURA_REAL} s)`, ''];
  const cabPesadas = PESADAS.map((o) => o.padStart(12)).join('');
  lineas.push(`virtuales  reales   pet/s   errores  p95 naveg ${PROGRAMAS.map((p) => p.slice(0, 9).padStart(11)).join('')}${cabPesadas}`);
  let capacidad = null;
  for (const n of ESCALONES) {
    const s = esc(n);
    const reqs = v(`http_reqs{scenario:${s}}`);
    if (!reqs || !reqs.count) continue;
    const nav = v(`http_req_duration{scenario:${s},tipo:navegacion}`);
    const err = (v(`http_req_failed{scenario:${s}}`)?.rate || 0) * 100;
    const porPrograma = Object.fromEntries(PROGRAMAS.map((p) => [p, v(`http_req_duration{scenario:${s},programa:${p},tipo:navegacion}`)?.['p(95)']]));
    const pesadas = Object.fromEntries(PESADAS.map((o) => [o, v(`http_req_duration{scenario:${s},name:${o}}`)?.['p(95)']]));
    const porPantalla = POR_PANTALLA().map((nombre) => {
      const d = v(`http_req_duration{scenario:${s},name:${nombre}}`);
      const kb = v(`respuesta_kb{scenario:${s},name:${nombre}}`);
      return d && d.max > 0 ? {
        nombre, total: d['p(95)'], servidor: v(`http_req_waiting{scenario:${s},name:${nombre}}`)?.['p(95)'],
        descarga: v(`http_req_receiving{scenario:${s},name:${nombre}}`)?.['p(95)'], kbProm: kb?.avg, kbMax: kb?.max,
      } : null;
    }).filter(Boolean).sort((a, b) => (b.descarga || 0) - (a.descarga || 0));
    const fila = { virtuales: n, reales: Math.round(n * factor), petSeg: reqs.count / SEGUNDOS, erroresPct: err, p95Navegacion: nav?.['p(95)'], porPrograma, pesadas, porPantalla };
    filas.push(fila);
    if (nav && nav['p(95)'] <= SLA_MS && err < 1) capacidad = fila;
    lineas.push(`${String(n).padStart(9)} ${String(fila.reales).padStart(7)} ${fila.petSeg.toFixed(1).padStart(7)} ${err.toFixed(2).padStart(7)} % ${seg(nav?.['p(95)'])}  ${PROGRAMAS.map((p) => seg(porPrograma[p]).padStart(11)).join('')}${PESADAS.map((o) => seg(pesadas[o]).padStart(12)).join('')}`);
  }
  lineas.push('');
  lineas.push(!filas.length ? 'No se midio ningun escalon (la prueba se detuvo antes: ver el mensaje de abajo).'
    : capacidad
    ?`Dentro del acuerdo (p95 de navegacion ≤ 2 s y < 1 % de errores): hasta ${capacidad.virtuales} usuarios virtuales ≈ ${capacidad.reales} usuarios reales a la vez, repartidos entre ${PROGRAMAS.join(', ')}.`
    : 'Ningun escalon cumplio el acuerdo de 2 s.');
  const kb = (x) => (x === undefined ? '    —' : x.toFixed(0).padStart(5));
  for (const f of filas) {
    lineas.push('', `Por pantalla con ${f.virtuales} virtuales (~${f.reales} reales), p95 · servidor = hasta el primer byte, descarga = el resto:`);
    lineas.push(`${'pantalla u operacion'.padEnd(42)}  total  servidor  descarga   KB prom  KB max`);
    for (const x of f.porPantalla) lineas.push(`${x.nombre.padEnd(42)} ${seg(x.total)} ${seg(x.servidor)}  ${seg(x.descarga)}    ${kb(x.kbProm)}   ${kb(x.kbMax)}`);
  }
  // El resumen estandar sin las submetricas por pantalla (salen en la tabla de arriba).
  const corto = { ...data, metrics: Object.fromEntries(Object.entries(data.metrics).filter(([k]) => !k.includes('name:') && !k.startsWith('respuesta_kb{'))) };
  const txt = textSummary(corto, { indent: ' ', enableColors: false }) + '\n' + lineas.join('\n') + '\n';
  const setup = data.setup_data ? Object.fromEntries(Object.entries(data.setup_data.programas).map(([c, p]) => [c, {
    pantallas: p.pantallas, omitido: p.omitido, fichaCrear: p.fichaCrear && { ruta: p.fichaCrear.ruta, agente: p.fichaCrear.agente },
    fichaPdf: p.fichaPdf, excel: p.excel, reporte: p.reporte, importar: !!p.importar,
  }])) : null;
  return {
    stdout: txt,
    [salida]: JSON.stringify({ parametros: { base: BASE, programas: PESOS, escalones: ESCALONES, segundos: SEGUNDOS, pensar: PENSAR, lecturaReal: LECTURA_REAL, prob: PROB }, programas: setup, filas, capacidad,
      // Sin la cookie de sesión de setup(): el JSON queda como evidencia (OBS-HT16-06).
      k6: data.setup_data ? { ...data, setup_data: { ...data.setup_data, cookie: undefined } } : data }, null, 2),
    [salida.replace(/\.json$/, '.txt')]: txt,
  };
}
