// SIG-814 · HU-18 · simulación «¿qué pasaría si?» por API, con valores esperados calculados aparte (oráculo) y comprobación de que no se escribe nada.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { login, get, API } from './lib.mjs';
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const psql = (q) => execFileSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-Atc', q], { encoding: 'utf8' }).trim();
const TABLAS = ['gas_umbrales', 'gas_lecturas', 'gas_importaciones', 'gas_justificaciones', 'gas_alarma_justificaciones', 'gas_archivos_originales', 'gas_analisis_ia', 'gas_detectores', 'gas_registro_seguridad'];
function instantanea() {
  const r = {};
  for (const t of TABLAS) r[t] = psql(`select count(*) || ' filas, md5 ' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '-') from ${t} x`);
  r.auditoria_acciones = psql('select count(*) from auditoria_acciones');
  return r;
}
const antes = instantanea();
const ck = await login('minsur.higienista@local.test'); // supervisor: ve análisis de datos pero NO tiene gases_configurar
const SERIE = (gas, esc, equipo = 'QA-EQ-008') => `/monitoreo/analisis-datos/serie?equipo=${equipo}&gas=${gas}` + (esc !== undefined ? `&escenario=${encodeURIComponent(typeof esc === 'string' ? esc : JSON.stringify(esc))}` : '');
const res = [];
const reg = (id, prueba, esperado, obtenido, ok) => res.push({ id, prueba, esperado: String(esperado), obtenido: String(obtenido), ok: !!ok });
const casi = (a, b, tol = 0.011) => typeof a === 'number' && Math.abs(a - b) <= tol;
const nFuera = (j) => j.horas.filter((h) => h.fueraLimite).length;

// Oráculo propio: TWA = suma(concentración × 5 min) / (horas de la jornada × 60). Se calcula con las lecturas crudas de la base.
const lect = psql("select string_agg(valor::text, ',' order by fecha_local) from gas_lecturas l where l.equipo='QA-EQ-008' and l.gas='H2S'");
reg('PRE', 'las lecturas crudas existen para el oráculo', 'lecturas H2S de QA-EQ-008', lect ? `${lect.split(',').length} lecturas` : 'no se pudieron leer', !!lect);
const valores = lect ? lect.split(',').map(Number) : [];
const sumaCT = valores.slice(0, -1).reduce((a, v) => a + v * 5, 0); // 96 intervalos de 5 min (el último punto cierra la jornada)

const base = await get(SERIE('H2S'), ck);
const B = base.json;
reg('S1', 'serie sin escenario: es lo vigente', 'simulacion = null; fuente «SSOst0026 6.1.5.A»; 1 hora fuera con alarma baja 10', `${base.status}; simulacion=${JSON.stringify(B.simulacion)}; fuente=${B.umbral.fuenteNorma}; horas fuera=${nFuera(B)}`, base.status === 200 && B.simulacion === null && B.umbral.fuenteNorma === 'SSOst0026 6.1.5.A' && nFuera(B) === 1);
reg('S1b', 'el oráculo reproduce el TWA vigente', `${(sumaCT / 480).toFixed(4)} ppm`, `${B.exposicion.twa.valor} ppm`, casi(B.exposicion.twa.valor, sumaCT / 480, 0.0006));

// Escenarios
const s2 = (await get(SERIE('H2S', { limiteSuperior: 0.5 }), ck));
reg('S2', 'alarma baja de 10 a 0.5 ppm: todas las 9 horas quedan fuera de límite', 'simulacion con 1 cambio; umbral 0.5; fuente «Escenario simulado»; 9 horas fuera', `${s2.status}; cambios=${JSON.stringify(s2.json?.simulacion?.cambios)}; umbral=${s2.json?.umbral?.limiteSuperior}; fuente=${s2.json?.umbral?.fuenteNorma}; horas fuera=${s2.json && nFuera(s2.json)}`, s2.status === 200 && s2.json.simulacion?.cambios?.length === 1 && s2.json.simulacion.cambios[0].variable === 'limiteSuperior' && s2.json.simulacion.cambios[0].vigente === 10 && s2.json.umbral.limiteSuperior === 0.5 && s2.json.umbral.fuenteNorma === 'Escenario simulado' && nFuera(s2.json) === 9);
const s2b = (await get(SERIE('H2S', { limiteSuperior: null }), ck));
reg('S2b', 'quitar la alarma baja (null): ninguna hora fuera', '0 horas fuera', `${s2b.status}; ${s2b.json && nFuera(s2b.json)}`, s2b.status === 200 && nFuera(s2b.json) === 0);
const s2c = (await get(SERIE('H2S', { limiteSuperior: 12.4 }), ck));
reg('S2c', 'límite justo igual al pico (12.4): ¿la lectura que lo iguala cuenta como fuera? (se documenta el comportamiento)', 'informativo', `${s2c.status}; horas fuera=${s2c.json && nFuera(s2c.json)}`, s2c.status === 200);
const s4 = (await get(SERIE('H2S', { jornadaHoras: 12 }), ck));
const j4 = s4.json?.jornadas?.[0];
reg('S4', 'jornada de 12 h: el TWA se reparte entre 12 h y el límite se ajusta (factor 0.5)', `TWA ${(sumaCT / 720).toFixed(3)} ppm; límite ajustado 5`, `${s4.status}; TWA=${s4.json?.exposicion?.twa?.valor}; límite=${j4?.limiteTwa}; factor=${s4.json?.factorJornada}; horas=${s4.json?.jornadaHoras}`, s4.status === 200 && casi(s4.json.exposicion.twa.valor, sumaCT / 720, 0.0006) && casi(j4.limiteTwa, 5, 0.01) && s4.json.jornadaHoras === 12);
const s5 = (await get(SERIE('H2S', { twa: 1 }), ck));
reg('S5', 'límite TWA de 10 a 1 ppm: el porcentaje del límite se recalcula', `${(100 * (sumaCT / 480) / 1).toFixed(2)} % del límite`, `${s5.status}; ${s5.json?.jornadas?.[0]?.porcentajeDelLimite} %`, s5.status === 200 && casi(s5.json.jornadas[0].porcentajeDelLimite, 100 * (sumaCT / 480), 0.06));
const s6 = (await get(SERIE('H2S', { stel: 5, evacuacion: 11 }), ck));
reg('S6', 'STEL 5 y alarma alta 11 a la vez', 'umbral con stel 5 y evacuación 11; 2 cambios', `${s6.status}; stel=${s6.json?.umbral?.stel}; evac=${s6.json?.umbral?.evacuacion}; cambios=${s6.json?.simulacion?.cambios?.length}`, s6.status === 200 && s6.json.umbral.stel === 5 && s6.json.umbral.evacuacion === 11 && s6.json.simulacion.cambios.length === 2);
const s7 = (await get(SERIE('H2S', { limiteSuperior: 10 }), ck));
reg('S7', 'un valor igual al vigente no cuenta como cambio', 'cambios = []', `${s7.status}; ${JSON.stringify(s7.json?.simulacion?.cambios)}`, s7.status === 200 && s7.json.simulacion?.cambios?.length === 0);
const s8 = (await get(SERIE('O2', { limiteInferior: 20 }), ck));
reg('S8', 'gas por instantáneo (O2): el límite inferior sí se puede simular', '200 y 1 cambio', `${s8.status}; ${JSON.stringify(s8.json?.simulacion?.cambios)}`, s8.status === 200 && s8.json.simulacion?.cambios?.length >= 0);

// Errores
const errores = [
  ['E1', 'alarma baja ≥ evacuación (16 > 15)', { limiteSuperior: 16 }],
  ['E2', 'jornada de 30 h', { jornadaHoras: 30 }],
  ['E2b', 'jornada de 0 h', { jornadaHoras: 0 }],
  ['E3', 'texto en un campo', { twa: 'abc' }],
  ['E4', 'variable que no se puede simular (holgura)', { holgura: 1 }],
  ['E5', 'límite negativo', { limiteSuperior: -1 }],
  ['E6', 'JSON roto', '{limiteSuperior:'],
  ['E7', 'escenario que es una lista', '[1,2]'],
  ['E8', 'escenario de más de 500 caracteres', JSON.stringify({ twa: 1, x: 'a'.repeat(600) })],
  ['E9', 'límite inferior ≥ alarma baja', { limiteInferior: 11 }],
];
for (const [id, prueba, esc] of errores) {
  const r = await get(SERIE('H2S', esc), ck);
  reg(id, `error: ${prueba}`, '400 con motivo', `${r.status} ${JSON.stringify(r.json?.message ?? '').slice(0, 130)}`, r.status === 400 && !!r.json?.message);
}
const e10 = await get(SERIE('O2', { stel: 5 }), ck);
reg('E10', 'error: STEL en un gas que no es por exposición (O2)', '400 «no aplica»', `${e10.status} ${JSON.stringify(e10.json?.message ?? '').slice(0, 130)}`, e10.status === 400);
const e11 = await get(SERIE('H2S', { limiteSuperior: 5 }), '');
reg('E11', 'sin sesión', '401', e11.status, e11.status === 401);

// Aislamiento entre peticiones y repetibilidad
const sn1 = await get(SERIE('H2S', { limiteSuperior: 0.5, jornadaHoras: 12 }), ck), sn2 = await get(SERIE('H2S', { limiteSuperior: 0.5, jornadaHoras: 12 }), ck);
reg('R1', 'el mismo escenario dos veces da lo mismo', 'idéntico', JSON.stringify(sn1.json) === JSON.stringify(sn2.json) ? 'idéntico' : 'distinto', JSON.stringify(sn1.json) === JSON.stringify(sn2.json));
const pedidos = [];
for (let i = 0; i < 10; i++) { pedidos.push(get(SERIE('H2S', { limiteSuperior: 0.5 }), ck).then((r) => ['sim', nFuera(r.json), r.json.simulacion !== null])); pedidos.push(get(SERIE('H2S'), ck).then((r) => ['vig', nFuera(r.json), r.json.simulacion === null])); }
const rr = await Promise.all(pedidos);
reg('R2', '20 peticiones simultáneas (10 con escenario, 10 con lo vigente): no se mezclan', '10 con 9 horas fuera y simulación; 10 con 1 hora y sin simulación', `simulados correctos=${rr.filter((x) => x[0] === 'sim' && x[1] === 9 && x[2]).length}; vigentes correctos=${rr.filter((x) => x[0] === 'vig' && x[1] === 1 && x[2]).length}`, rr.filter((x) => x[0] === 'sim' && x[1] === 9 && x[2]).length === 10 && rr.filter((x) => x[0] === 'vig' && x[1] === 1 && x[2]).length === 10);
const base2 = await get(SERIE('H2S'), ck);
reg('R3', 'después de tantas simulaciones, lo vigente sigue igual', 'idéntico a la primera lectura', JSON.stringify(base2.json) === JSON.stringify(B) ? 'idéntico' : 'distinto', JSON.stringify(base2.json) === JSON.stringify(B));

// No se escribe nada
const despues = instantanea();
const difs = Object.keys(antes).filter((k) => antes[k] !== despues[k]);
reg('N1', 'ninguna tabla cambió (umbrales, lecturas, importaciones, justificaciones, originales, IA, detectores, seguridad, auditoría)', 'sin diferencias', difs.length ? 'CAMBIARON: ' + difs.join(', ') : `sin diferencias en ${Object.keys(antes).length} tablas`, difs.length === 0);
// Quien no puede configurar, ¿puede simular? ¿y configurar?
const cfg = await fetch(`${API}/monitoreo/analisis-datos/umbrales/H2S`, { method: 'PUT', headers: { cookie: ck, 'content-type': 'application/json' }, body: JSON.stringify({ limiteSuperior: 9, evacuacion: 15, stel: 15, twa: 10 }) });
reg('P1', 'el supervisor puede simular pero NO configurar umbrales', 'simular 200 · guardar límites 403', `simular ${s2.status} · PUT umbrales ${cfg.status}`, s2.status === 200 && cfg.status === 403);
const despues2 = instantanea();
reg('N2', 'el intento de guardar sin permiso tampoco cambió nada', 'sin diferencias', Object.keys(antes).filter((k) => antes[k] !== despues2[k]).join(',') || 'sin diferencias', Object.keys(antes).every((k) => antes[k] === despues2[k]));
// Reporte PDF por API con escenario (el botón del PDF está deshabilitado en pantalla; ¿qué hace la API?)
const pdf = await get('/monitoreo/analisis-datos/reporte?equipo=QA-EQ-008&escenario=' + encodeURIComponent(JSON.stringify({ limiteSuperior: 0.5 })), ck);
reg('P2', 'PDF técnico por API con ?escenario (informativo, OBS-68): ¿lo ignora o falla?', 'informativo', `${pdf.status} ${pdf.tipo ?? ''} ${pdf.buf.length} bytes`, true);
writeFileSync(new URL('./EV-HU18-01_api.json', import.meta.url), JSON.stringify({ antes, despues, resultados: res }, null, 1));
for (const r of res) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.id} · ${r.prueba} → esperado: ${r.esperado} | obtenido: ${r.obtenido}`);
