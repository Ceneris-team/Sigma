/**
 * Prueba de estres de las operaciones PESADAS de SIGMA, por programa (k6).
 *
 * La prueba de navegacion (estres-plataforma.k6.js) solo lee pantallas
 * livianas. Lo que de verdad ocupa la CPU es lo que cada programa hace en su
 * flujo propio:
 *
 *   San Martin / Cerro Verde (fichas de campo)
 *     ficha_crear   guardar una ficha de campo nueva (borrador), clonada de una real
 *     ficha_pdf     descargar el PDF «FICHA DE CAMPO» (se regenera en cada descarga)
 *     ficha_excel   exportar las fichas del proyecto a Excel
 *   Minsur (analisis de gases)
 *     reporte_pdf   descargar el reporte PDF de un equipo
 *     importar      subir un export de Crowcon (.csv de un turno) y borrarlo despues
 *
 * Cada operacion se prueba sola, con N usuarios haciendola a la vez y sin pausa
 * (peor caso), en escalones: op_N. Lo que el programa no tiene se omite solo
 * (setup lo sondea una vez) y queda anotado.
 *
 *   k6 run -e BASE=https://sigma.ceneris.com/api -e PROGRAMA=MINSUR \
 *          -e QA_EMAIL=... -e QA_PASSWORD=... scripts/k6/operaciones-pesadas.k6.js
 *
 * Opcionales: OPERACIONES=ficha_pdf,importar  CONCURRENCIA=1,5,10,20  SEGUNDOS=30
 *
 * Escribe en produccion: las fichas creadas llevan «[QA-ESTRES]» en notasCampo
 * y las importaciones se borran al terminar cada una (equipo «Crowcon · QA-ESTRES-...»).
 */
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import exec from 'k6/execution';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';

const BASE = (__ENV.BASE || 'http://localhost:3005').replace(/\/$/, '');
const PROGRAMA = __ENV.PROGRAMA || '';
const CONCURRENCIA = (__ENV.CONCURRENCIA || '1,5,10,20').split(',').map(Number).filter((n) => n > 0);
const SEGUNDOS = Number(__ENV.SEGUNDOS || 30);
const PAUSA = 5;
const TODAS = ['ficha_crear', 'ficha_pdf', 'ficha_excel', 'reporte_pdf', 'importar'];
const OPERACIONES = (__ENV.OPERACIONES || TODAS.join(',')).split(',').map((s) => s.trim()).filter((o) => TODAS.includes(o));
const MARCA = '[QA-ESTRES]';

// Export de Crowcon de un turno de 8 h cada 10 s con 4 gases: 2,880 filas,
// 11,520 lecturas. Se arma una vez; cada subida lleva un nombre de archivo
// distinto, y como el equipo sale del nombre, nunca choca con otra lectura.
const CSV = (() => {
  const filas = ['Time,O2 (%vol),CO (ppm),H2S (ppm),LEL (%LEL)'];
  const pad = (n) => String(n).padStart(2, '0');
  for (let s = 0; s < 8 * 3600; s += 10) {
    const h = 8 + Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const o2 = (20.9 - (s % 70) / 1000).toFixed(1);
    const co = ((s / 10) % 13).toFixed(0);
    const h2s = (((s / 10) % 7) / 10).toFixed(1);
    filas.push(`01/01/2020 ${pad(h)}:${pad(m)}:${pad(s % 60)},${o2},${co},${h2s},0`);
  }
  return filas.join('\n');
})();

// ── Calendario ──────────────────────────────────────────────────────────────
const scenarios = {};
let t = 0;
for (const op of OPERACIONES) {
  for (const n of CONCURRENCIA) {
    scenarios[`${op}_${String(n).padStart(2, '0')}`] = {
      executor: 'constant-vus', vus: n, duration: `${SEGUNDOS}s`, startTime: `${t}s`, gracefulStop: '60s', exec: op,
    };
    t += SEGUNDOS + PAUSA;
  }
}
const thresholds = { sin_respuesta: ['count==0'] };
for (const s of Object.keys(scenarios)) {
  // Sin threshold k6 no desglosa por escenario. Ninguno aborta: se quiere ver
  // hasta donde llega cada operacion, no cortar la prueba.
  thresholds[`http_req_duration{scenario:${s}}`] = ['p(95)<60000'];
  thresholds[`http_req_failed{scenario:${s}}`] = ['rate<0.01'];
  thresholds[`http_reqs{scenario:${s}}`] = ['count>=0'];
  thresholds[`iteration_duration{scenario:${s}}`] = ['p(95)<60000'];
  thresholds[`iterations{scenario:${s}}`] = ['count>=0'];
}
const sinRespuesta = new Counter('sin_respuesta');
const omitida = new Counter('operacion_omitida');

export const options = {
  scenarios,
  thresholds,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
  setupTimeout: '120s',
  discardResponseBodies: true,
};

const cab = (cookie, extra = {}) => ({ cookie, ...(PROGRAMA ? { 'X-Programa': PROGRAMA } : {}), ...extra });
const texto = { responseType: 'text' };

// Campos comunes a las fichas: con forbidNonWhitelisted, mandar uno que el DTO
// no tiene da 400, asi que solo van estos y solo si la ficha original los trae.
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

export function setup() {
  if (!__ENV.QA_EMAIL || !__ENV.QA_PASSWORD) exec.test.abort('Faltan QA_EMAIL y QA_PASSWORD');
  const r = http.post(`${BASE}/auth/login`, JSON.stringify({ email: __ENV.QA_EMAIL, password: __ENV.QA_PASSWORD }), {
    headers: { 'content-type': 'application/json' }, ...texto,
  });
  if (r.status !== 200) exec.test.abort(`Login rechazado (${r.status})`);
  const cookie = Object.entries(r.cookies).map(([k, v]) => `${k}=${v[0].value}`).join('; ');

  if (PROGRAMA) {
    const ps = http.get(`${BASE}/programas`, { headers: cab(cookie), ...texto });
    const codigos = ps.status === 200 ? (ps.json() || []).map((p) => p.codigo) : [];
    if (!codigos.includes(PROGRAMA)) exec.test.abort(`El programa «${PROGRAMA}» no existe. Programas: ${codigos.join(', ')}`);
  }

  const d = { cookie, omitidas: {}, usadas: [] };
  const omitir = (op, motivo) => { d.omitidas[op] = motivo; };

  // ── Fichas de campo ──
  const quiereFichas = OPERACIONES.some((o) => o.startsWith('ficha_'));
  if (quiereFichas) {
    const lf = http.get(`${BASE}/monitoreo/fichas`, { headers: cab(cookie), ...texto, timeout: '60s' });
    const fichas = lf.status === 200 ? lf.json() || [] : [];
    if (!fichas.length) {
      for (const o of OPERACIONES.filter((x) => x.startsWith('ficha_'))) omitir(o, `sin fichas en el programa (GET /monitoreo/fichas ${lf.status})`);
    } else {
      const ag = http.get(`${BASE}/monitoreo/agentes`, { headers: cab(cookie), ...texto });
      const agentes = ag.status === 200 ? ag.json() || [] : [];
      const nombreAgente = (id) => (agentes.find((a) => a.id === id) || {}).nombre || '';

      // PDF: la primera ficha (de las 15 mas recientes) que lo genera.
      if (OPERACIONES.includes('ficha_pdf')) {
        for (const f of fichas.slice(0, 15)) {
          const p = http.get(`${BASE}/monitoreo/fichas/${f.id}/ficha-campo/pdf`, { headers: cab(cookie), timeout: '90s', tags: { name: 'sondeo' } });
          if (p.status === 200) { d.fichaPdf = { id: f.id, agente: nombreAgente(f.agenteId) }; break; }
        }
        if (!d.fichaPdf) omitir('ficha_pdf', 'ninguna de las 15 fichas mas recientes genera su PDF');
      }
      // Excel: el proyecto con mas fichas.
      if (OPERACIONES.includes('ficha_excel')) {
        const cuenta = {};
        for (const f of fichas) cuenta[f.proyectoId] = (cuenta[f.proyectoId] || 0) + 1;
        const proyecto = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0][0];
        const x = http.get(`${BASE}/monitoreo/fichas/export?proyecto_id=${proyecto}`, { headers: cab(cookie), timeout: '90s', tags: { name: 'sondeo' } });
        if (x.status === 200) d.excelProyecto = proyecto;
        else omitir('ficha_excel', `GET /monitoreo/fichas/export respondio ${x.status}`);
      }
      // Crear: clona una ficha real en el endpoint de su agente, como el
      // formulario; si el DTO de ese agente pide mas campos, en el generico.
      if (OPERACIONES.includes('ficha_crear')) {
        for (const f of fichas.slice(0, 20)) {
          const det = http.get(`${BASE}/monitoreo/fichas/${f.id}`, { headers: cab(cookie), ...texto });
          if (det.status !== 200) continue;
          const ficha = det.json();
          const agente = nombreAgente(ficha.agenteId);
          const tipo = (ENDPOINT_POR_AGENTE.find(([re]) => re.test(sinTildes(agente))) || [])[1];
          const cuerpo = cuerpoFicha(ficha);
          const intentos = [];
          if (tipo) intentos.push({ ruta: `/monitoreo/fichas/${tipo}`, cuerpo });
          const { accion: _a, ...generico } = cuerpo;
          intentos.push({ ruta: '/monitoreo/fichas', cuerpo: generico });
          for (const i of intentos) {
            const c = http.post(BASE + i.ruta, JSON.stringify(i.cuerpo), {
              headers: cab(cookie, { 'content-type': 'application/json' }), ...texto, tags: { name: 'sondeo' },
            });
            if (c.status === 201 || c.status === 200) { d.fichaCrear = { ruta: i.ruta, cuerpo: i.cuerpo, agente }; break; }
            d.usadas.push(`${i.ruta} → ${c.status} ${(c.body || '').slice(0, 160)}`);
          }
          if (d.fichaCrear) break;
        }
        if (!d.fichaCrear) omitir('ficha_crear', `ninguna ficha se pudo clonar: ${d.usadas.slice(-2).join(' | ')}`);
      }
    }
  }

  // ── Analisis de gases (Minsur) ──
  if (OPERACIONES.includes('reporte_pdf')) {
    const res = http.get(`${BASE}/monitoreo/analisis-datos/resumen`, { headers: cab(cookie), ...texto });
    const serie = res.status === 200 ? (res.json('series') || [])[0] : null;
    if (!serie) omitir('reporte_pdf', `sin datos de gases (resumen ${res.status})`);
    else {
      const ruta = `/monitoreo/analisis-datos/reporte?equipo=${encodeURIComponent(serie.equipo)}`;
      const p = http.get(BASE + ruta, { headers: cab(cookie), timeout: '90s', tags: { name: 'sondeo' } });
      if (p.status === 200) d.reporte = { ruta, equipo: serie.equipo };
      else omitir('reporte_pdf', `GET reporte respondio ${p.status}`);
    }
  }
  if (OPERACIONES.includes('importar')) {
    const id = subir(cookie, 'sondeo');
    if (id === 'modulo') omitir('importar', 'modulo de analisis de datos apagado en el programa');
    else if (!id) omitir('importar', 'la subida de prueba fallo');
    else borrar(cookie, id);
  }

  const omitidas = Object.entries(d.omitidas);
  if (omitidas.length) console.warn(`Operaciones omitidas: ${omitidas.map(([o, m]) => `${o} (${m})`).join('; ')}`);
  d.t0 = Date.now();
  return d;
}

function subir(cookie, etiqueta) {
  // En setup no hay VU ni escenario: el sufijo aleatorio basta para no repetir nombre.
  const nombre = `QA-ESTRES-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.csv`;
  const r = http.post(`${BASE}/monitoreo/analisis-datos/importar`, { archivo: http.file(CSV, nombre, 'text/csv') }, {
    headers: cab(cookie), ...texto, timeout: '120s', tags: { name: etiqueta || 'importar' },
  });
  registrar(r, 201);
  if (r.status === 403 && /moduloInactivo/.test(r.body || '')) return 'modulo';
  if (r.status !== 201) return null;
  try { return r.json('importacion.id'); } catch (_) { return null; }
}
function borrar(cookie, id) {
  const r = http.del(`${BASE}/monitoreo/analisis-datos/importaciones/${id}`, null, {
    headers: cab(cookie), timeout: '120s', tags: { name: 'borrar-importacion' },
  });
  if (r.status === 0) sinRespuesta.add(1);
}
function registrar(r, esperado = 200) {
  check(r, { [`respuesta ${esperado}`]: (x) => x.status === esperado });
  if (r.status === 0) sinRespuesta.add(1);
}
const saltar = (d, op) => {
  if (!d.omitidas[op]) return false;
  omitida.add(1);
  return true;
};

// ── Operaciones ─────────────────────────────────────────────────────────────

export function ficha_crear(d) {
  if (saltar(d, 'ficha_crear')) return;
  const r = http.post(BASE + d.fichaCrear.ruta, JSON.stringify(d.fichaCrear.cuerpo), {
    headers: cab(d.cookie, { 'content-type': 'application/json' }), timeout: '60s', tags: { name: 'ficha_crear' },
  });
  registrar(r, 201);
}
export function ficha_pdf(d) {
  if (saltar(d, 'ficha_pdf')) return;
  registrar(http.get(`${BASE}/monitoreo/fichas/${d.fichaPdf.id}/ficha-campo/pdf`, { headers: cab(d.cookie), timeout: '90s', tags: { name: 'ficha_pdf' } }));
}
export function ficha_excel(d) {
  if (saltar(d, 'ficha_excel')) return;
  registrar(http.get(`${BASE}/monitoreo/fichas/export?proyecto_id=${d.excelProyecto}`, { headers: cab(d.cookie), timeout: '90s', tags: { name: 'ficha_excel' } }));
}
export function reporte_pdf(d) {
  if (saltar(d, 'reporte_pdf')) return;
  registrar(http.get(BASE + d.reporte.ruta, { headers: cab(d.cookie), timeout: '90s', tags: { name: 'reporte_pdf' } }));
}
export function importar(d) {
  if (saltar(d, 'importar')) return;
  const id = subir(d.cookie);
  if (id && id !== 'modulo') borrar(d.cookie, id);
}

// ── Resumen ─────────────────────────────────────────────────────────────────

export function handleSummary(data) {
  const salida = __ENV.SUMMARY || `reportes/k6-pesadas-${PROGRAMA || 'propio'}.json`;
  const m = data.metrics;
  const fmt = (v) => (v === undefined ? '—' : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);
  const lineas = ['', `OPERACIONES PESADAS · ${PROGRAMA || 'programa propio'} · ${BASE}`, ''];
  lineas.push('operacion          usuarios   ops/s    p50        p95        errores');
  const tabla = [];
  for (const s of Object.keys(scenarios)) {
    const op = s.replace(/_\d+$/, '');
    const n = Number(s.match(/_(\d+)$/)[1]);
    const dur = m[`http_req_duration{scenario:${s}}`]?.values;
    const it = m[`iteration_duration{scenario:${s}}`]?.values;
    const reqs = m[`http_reqs{scenario:${s}}`]?.values;
    const iters = m[`iterations{scenario:${s}}`]?.values;
    const fail = m[`http_req_failed{scenario:${s}}`]?.values;
    if (!reqs || !reqs.count) continue;
    // Para importar cuenta la iteracion entera (subir + borrar), no cada peticion.
    const v = op === 'importar' ? it : dur;
    const ops = (iters?.count ?? reqs.count) / SEGUNDOS;
    const err = fail ? (fail.rate * 100).toFixed(1) : '0.0';
    tabla.push({ op, usuarios: n, opsSeg: ops, p50: v?.med, p95: v?.['p(95)'], erroresPct: Number(err) });
    lineas.push(`${op.padEnd(18)} ${String(n).padStart(8)}   ${ops.toFixed(2).padStart(5)}    ${fmt(v?.med).padEnd(10)} ${fmt(v?.['p(95)']).padEnd(10)} ${err} %`);
  }
  const resumen = { programa: PROGRAMA, base: BASE, segundos: SEGUNDOS, concurrencia: CONCURRENCIA, tabla, setup: data.setup_data ? { omitidas: data.setup_data.omitidas, fichaPdf: data.setup_data.fichaPdf, fichaCrear: data.setup_data.fichaCrear && { ruta: data.setup_data.fichaCrear.ruta, agente: data.setup_data.fichaCrear.agente }, excelProyecto: data.setup_data.excelProyecto, reporte: data.setup_data.reporte } : null };
  const txt = textSummary(data, { indent: ' ', enableColors: false }) + '\n' + lineas.join('\n') + '\n';
  return {
    stdout: txt,
    // Sin la cookie de sesión de setup(): el JSON queda como evidencia (OBS-HT16-06).
    [salida]: JSON.stringify({ resumen, k6: data.setup_data ? { ...data, setup_data: { ...data.setup_data, cookie: undefined } } : data }, null, 2),
    [salida.replace(/\.json$/, '.txt')]: txt,
  };
}
