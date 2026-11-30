// SS-252 · QA de SS-15 (SS HU-08) · API real tras el traslado (escenario B, base sigma_ss15).
// login → cookie JWT → JwtAuthGuard + PermisosGuard + ModuloActivoGuard → servicio → PostgreSQL (sigma_app, RLS).
//
//   node qa-ss15-api.mjs <evidencias>
// Casos CP-315 (acceso y aislamiento) y CP-316 (originales migrados).
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { conectar, login, gases, registrador } from './lib-ss15.mjs';

const EV = process.argv[2];
if (!EV) throw new Error('Uso: node qa-ss15-api.mjs <evidencias>');
mkdirSync(EV, { recursive: true });
const { resultados, log, anota, registra } = registrador();
const sql = conectar('sigma_ss15');
const traza = [];
const pide = async (quien, ses, metodo, ruta, programa) => {
  const r = await gases(ses, metodo, ruta, undefined, programa);
  const cuerpo = Buffer.isBuffer(r.datos) ? `<${r.datos.length} bytes>` : JSON.stringify(r.datos).slice(0, 200);
  traza.push({ quien, metodo, ruta, programa: programa ?? null, status: r.status, cuerpo });
  return r;
};

try {
  anota(`# SS-15 (SS HU-08) · API real · ${new Date().toISOString()} · base sigma_ss15 (escenario B migrado)`);
  const s = {
    mnAdmin: await login('qa-ss15-mn-admin@sigma.test'),
    mnSup: await login('qa-ss15-mn-supervisor@sigma.test'),
    mnGab: await login('qa-ss15-mn-gabinete@sigma.test'),
    cvAdmin: await login('qa-ss15-cv-admin@sigma.test'),
    smAdmin: await login('qa-ss15-sm-admin@sigma.test'),
  };

  // ── CP-315 · Minsur opera con sus datos migrados ──
  const det = await pide('admin MINSUR', s.mnAdmin, 'GET', '/detectores', 'MINSUR');
  const series = (Array.isArray(det.datos) ? det.datos : []).map((d) => d.serie).sort();
  registra('CP-315', 'el administrador de MINSUR ve los detectores propios y los que venían de CV',
    '200 · QA-SS15-001, 002, 003 y 004', `${det.status} · ${series.join(', ')}`,
    det.status === 200 && ['QA-SS15-001', 'QA-SS15-002', 'QA-SS15-003', 'QA-SS15-004'].every((x) => series.includes(x)));
  const serie = await pide('admin MINSUR', s.mnAdmin, 'GET', '/serie?equipo=QA-SS15-002&gas=O2&desde=2026-11-11&hasta=2026-11-11', 'MINSUR');
  const puntos = (serie.datos?.jornadas ?? []).filter((j) => j.fecha === '2026-11-11').reduce((n, j) => n + (j.lecturas ?? 0), 0);
  registra('CP-315', 'la serie de O2 que solo tenía CV se consulta en MINSUR', '200 · 13 lecturas el 11/11 (08:00–09:00 cada 5 min)',
    `${serie.status} · ${puntos} lecturas`, serie.status === 200 && puntos === 13);
  const um = await pide('admin MINSUR', s.mnAdmin, 'GET', '/umbrales/H2S/historial', 'MINSUR');
  registra('CP-315', 'el historial de umbrales de H2S se abre en MINSUR', '200', String(um.status), um.status === 200);
  const sup = await pide('supervisor MINSUR', s.mnSup, 'GET', '/detectores', 'MINSUR');
  registra('CP-315', 'un supervisor de MINSUR (rol con acceso) entra al módulo', '200', String(sup.status), sup.status === 200);
  const gab = await pide('gabinete MINSUR (vetado)', s.mnGab, 'GET', '/detectores', 'MINSUR');
  registra('CP-315', 'gabinete de MINSUR, vetado por configuración, no entra', '403', String(gab.status), gab.status === 403);

  // Aislamiento: CV ya no tiene el módulo; SM nunca lo tuvo; la cabecera x-programa no abre otro espacio.
  const cv = await pide('admin CV', s.cvAdmin, 'GET', '/detectores', 'CV');
  const cvX = await pide('admin CV con x-programa MINSUR', s.cvAdmin, 'GET', '/detectores', 'MINSUR');
  const sm = await pide('admin SM', s.smAdmin, 'GET', '/detectores', 'SM');
  const smX = await pide('admin SM con x-programa MINSUR', s.smAdmin, 'GET', '/detectores', 'MINSUR');
  const fuga = [cvX, smX].some((r) => r.status === 200 && JSON.stringify(r.datos).includes('QA-SS15'));
  registra('CP-315', 'CV y SM no acceden a gases ni ven datos de MINSUR, aunque envíen x-programa: MINSUR',
    'CV 403 · CV→MINSUR sin datos · SM 403 · SM→MINSUR sin datos',
    `CV ${cv.status} · CV→MINSUR ${cvX.status} · SM ${sm.status} · SM→MINSUR ${smX.status} · fuga ${fuga}`,
    cv.status === 403 && sm.status === 403 && [cvX.status, smX.status].every((x) => x === 403 || x === 404) && !fuga);

  // ── CP-316 · originales migrados ──
  const migrados = await sql`SELECT t.id_destino AS id, o.nombre_archivo, o.sha256, o.tamano_bytes
    FROM gas_migracion_espacio t JOIN gas_archivos_originales o ON o.id::text = t.id_destino
    WHERE t.tabla = 'gas_archivos_originales' AND t.accion = 'copiada' ORDER BY o.nombre_archivo`;
  const bajadas = [];
  for (const m of migrados) {
    const r = await pide('admin MINSUR', s.mnAdmin, 'GET', `/importaciones/${m.id}/original`, 'MINSUR');
    const buf = Buffer.isBuffer(r.datos) ? r.datos : Buffer.from(typeof r.datos === 'string' ? r.datos : JSON.stringify(r.datos ?? ''));
    const sha = createHash('sha256').update(buf).digest('hex');
    bajadas.push({ archivo: m.nombre_archivo, status: r.status, shaCabecera: r.cab.get('x-archivo-sha256'), shaCuerpo: sha, shaBase: m.sha256, bytes: buf.length });
  }
  writeFileSync(join(EV, 'EV-CP-316_originales.json'), JSON.stringify(bajadas, null, 2));
  const okBajadas = bajadas.length === 4 && bajadas.every((b) => b.status === 200 && b.shaCuerpo === b.shaBase && b.shaCabecera === b.shaBase);
  registra('CP-316', 'MINSUR descarga los 4 originales que venían de CV, íntegros (SHA-256 del cuerpo = cabecera = base)',
    '4 × 200 · SHA-256 iguales', bajadas.map((b) => `${b.status}${b.shaCuerpo === b.shaBase ? '' : ' sha≠'}`).join(' · '), okBajadas);
  const ajeno = migrados[0] ? await pide('admin CV', s.cvAdmin, 'GET', `/importaciones/${migrados[0].id}/original`, 'CV') : { status: 0 };
  registra('CP-316', 'CV no puede descargar un original que ahora es de MINSUR', '403 o 404', String(ajeno.status),
    [403, 404].includes(ajeno.status));
} catch (e) {
  anota(`ERROR de ejecución QA: ${e.stack}`);
  process.exitCode = 2;
} finally {
  writeFileSync(join(EV, 'EV-CP-315-316_api.log'), log.join('\n') + '\n');
  writeFileSync(join(EV, 'EV-CP-315-316_api.json'), JSON.stringify({ resultados, traza }, null, 2));
  await sql.end();
}
if (resultados.some((r) => r.resultado !== 'Aprobado')) process.exitCode = process.exitCode || 1;
