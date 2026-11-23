import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createPublicKey, verify, createHash } from 'node:crypto';
import { login, http, progs, bd, registrador, sondear, espera, S } from './lib.mjs';
const { chk, guardar } = registrador('p2_baja');
const sql = bd();
const UP = 'C:/Proyectos/Sigma/backend/uploads';
const ex = (r) => existsSync(UP + r.replace('/uploads', ''));
const sesion = (n) => login(`${n}@qa-hu47.example.com`);
const tablasTenant = async () => (await sql`SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables x USING(table_schema,table_name) WHERE c.table_schema='public' AND x.table_type='BASE TABLE' AND c.column_name='tenant_id' ORDER BY 1`).map((r) => r.t);
const filasDe = async (id) => { let n = 0; const det = {}; for (const t of await tablasTenant()) { const [{ c }] = await sql.unsafe(`SELECT count(*)::int c FROM public.${t} WHERE tenant_id='${id}'`); if (c) det[t] = c; n += c; } return { n, det }; };
const baseExp = (c) => `/configuracion-espacio/${c}/exportacion-organizacion`;
const baseBaja = (c) => `/configuracion-espacio/${c}/baja-organizacion`;
async function exportar(ses, cod) {
  const s = await http(ses, 'POST', baseExp(cod));
  const e = await sondear(() => http(ses, 'GET', `${baseExp(cod)}/${s.datos.id}`), (r) => r.datos?.estado === 'completado');
  return { id: s.datos.id, expira: e.datos.expiraEn };
}
function canonizar(d) { return Buffer.from(JSON.stringify(d, (k, v) => (!v || typeof v !== 'object' || Array.isArray(v)) ? v : Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))), 'utf8'); }
function verificarFirma(doc) {
  const pk = createPublicKey({ key: Buffer.from(doc.firma.clavePublicaSpki, 'base64url'), type: 'spki', format: 'der' });
  return verify(null, canonizar(doc.datos), pk, Buffer.from(doc.firma.valor, 'base64url'));
}

// ───────────── Organización A: flujo completo ─────────────
const aA = await sesion('admina'), aB = await sesion('adminb'), sA = await sesion('supervisora'), owner = await login('owner@sigma.pe');
const ex1 = await exportar(aA, 'QAHU47A');
const b0 = await http(aA, 'GET', baseBaja('QAHU47A'));
chk('EV-30', 'antes de pedir la baja no hay baja ni enlace de certificado', b0.status === 200 && b0.datos.baja === null && b0.datos.credencialCertificado === null, JSON.stringify(b0.datos));
const v1 = await http(aA, 'POST', baseBaja('QAHU47A'), {});
const v2 = await http(aA, 'POST', baseBaja('QAHU47A'), { exportacionId: ex1.id, confirmar: false });
const v3 = await http(aA, 'POST', baseBaja('QAHU47A'), { exportacionId: 'abc', confirmar: true });
const v4 = await http(aA, 'POST', baseBaja('QAHU47A'), { exportacionId: '00000000-0000-4000-8000-000000000000', confirmar: true });
const exB = await exportar(aB, 'QAHU47B');
const v5 = await http(aA, 'POST', baseBaja('QAHU47A'), { exportacionId: exB.id, confirmar: true });
const v6 = await http(sA, 'POST', baseBaja('QAHU47A'), { exportacionId: ex1.id, confirmar: true });
const v7 = await http(null, 'POST', baseBaja('QAHU47A'), { exportacionId: ex1.id, confirmar: true });
const v8 = await http(aB, 'POST', baseBaja('QAHU47A'), { exportacionId: ex1.id, confirmar: true });
chk('EV-31', 'sin confirmar o con datos inválidos se rechaza (400)', v1.status === 400 && v2.status === 400 && v3.status === 400, [v1.status, v2.status, v3.status] + ' ' + JSON.stringify(v2.datos?.message));
chk('EV-32', 'exportación inexistente o de otra organización se rechaza (404)', v4.status === 404 && v5.status === 404, [v4.status, v5.status]);
chk('EV-33', 'sin sesión 401, supervisor 403 y administrador ajeno 403', v7.status === 401 && v6.status === 403 && v8.status === 403, [v7.status, v6.status, v8.status]);
const antes = await filasDe(progs.A);
const antesB = await filasDe(progs.B);
const t0 = Date.now();
const bj = await http(aA, 'POST', baseBaja('QAHU47A'), { exportacionId: ex1.id, confirmar: true });
chk('EV-34', 'solicitar la baja responde 202, estado pendiente y entrega el enlace del certificado', bj.status === 202 && bj.datos.baja?.estado === 'pendiente' && /^[a-f0-9]{64}$/.test(bj.datos.credencialCertificado ?? ''), bj.status + ' ' + bj.datos?.baja?.estado);
const cred = bj.datos.credencialCertificado;
const elig = new Date(bj.datos.baja.elegible_desde);
const horas = (elig - Date.now()) / 3600000;
chk('EV-35', 'la fecha de borrado respeta la retención (>= 24 h con el plazo de prueba de 1 día y la vigencia de la exportación)', horas > 23.9 && elig >= new Date(ex1.expira), horas.toFixed(2) + ' h; exp ' + ex1.expira);
chk('EV-36', 'la respuesta no expone rutas internas ni datos de borrado antes de tiempo', !('rutas_pendientes' in bj.datos.baja) && !('exportacion_id' in bj.datos.baja), Object.keys(bj.datos.baja).join(','));
const bj2 = await http(aA, 'POST', baseBaja('QAHU47A'), { exportacionId: ex1.id, confirmar: true });
chk('EV-37', 'repetir la solicitud es idempotente (misma baja, mismo enlace)', bj2.datos.baja.solicitada_en === bj.datos.baja.solicitada_en && bj2.datos.credencialCertificado === cred, '');
const c0 = await http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: cred });
chk('EV-38', 'consulta pública del certificado antes del borrado: pendiente, sin documento', c0.status === 200 && c0.datos.estado === 'pendiente' && !c0.datos.documento, JSON.stringify(c0.datos));
// no se borra antes de tiempo (esperamos un ciclo del procesador, que corre cada 60 s)
await espera(70000);
const medio = await filasDe(progs.A);
chk('EV-39', 'pasado un ciclo del procesador, antes de la fecha no se borró nada (datos y archivos intactos)', medio.n === antes.n && ex('/uploads/ausencias/QA_HU47_QAHU47A_ausencia.pdf') && ex('/uploads/sustentos/QA_HU47_QAHU47A_proyecto.pdf'), `${medio.n}/${antes.n} filas`);
const ses1 = await http(aA, 'GET', '/auth/me');
chk('EV-40', 'durante el plazo el administrador sigue pudiendo entrar', ses1.status === 200 || (await sesion('admina')).status === 200, ses1.status);
// adelantamos el reloj: la baja pasa a ser elegible
await sql`UPDATE bajas_organizacion SET elegible_desde=clock_timestamp()-interval '1 minute', proxima_revision=clock_timestamp() WHERE organizacion_id=${progs.A}`;
const fin = await sondear(async () => (await sql`SELECT estado FROM bajas_organizacion WHERE organizacion_id=${progs.A}`)[0], (r) => r?.estado === 'verificada', 100, 1500);
chk('EV-41', 'al vencer el plazo el procesador ejecuta el borrado y la baja queda verificada', fin?.estado === 'verificada', fin?.estado);
const [baja] = await sql`SELECT * FROM bajas_organizacion WHERE organizacion_id=${progs.A}`;
const desp = await filasDe(progs.A);
chk('EV-42', 'no queda ninguna fila de la organización en ninguna de las 73 tablas con tenant_id', desp.n === 0, JSON.stringify(desp.det));
const [{ p }] = await sql`SELECT count(*)::int p FROM programas WHERE id=${progs.A}`;
const [{ o }] = await sql`SELECT count(*)::int o FROM organizaciones WHERE id=${progs.A}`;
chk('EV-43', 'se eliminó el programa y la organización', p === 0 && o === 0, `${p}/${o}`);
const despB = await filasDe(progs.B);
chk('EV-44', 'la organización de control (B) quedó intacta', JSON.stringify(despB) === JSON.stringify(antesB), `${despB.n}/${antesB.n}`);
chk('EV-45', 'adjuntos exclusivos borrados del disco', !ex('/uploads/ausencias/QA_HU47_QAHU47A_ausencia.pdf') && !ex('/uploads/sustentos/QA_HU47_QAHU47A_proyecto.pdf'), '');
chk('EV-46', 'el adjunto compartido con B se conservó', ex('/uploads/sustentos/QA_HU47_compartido.pdf'), `compartidos=${baja.archivos_compartidos}`);
chk('EV-47', 'una ruta insegura (../../.env) no borró archivos fuera de uploads', existsSync('C:/Proyectos/Sigma/backend/.env'), '');
chk('EV-48', 'la evidencia cuenta archivos borrados, ausentes y compartidos', baja.archivos_borrados >= 3 && baja.archivos_ausentes >= 1 && baja.archivos_compartidos >= 1, `borrados=${baja.archivos_borrados} ausentes=${baja.archivos_ausentes} compartidos=${baja.archivos_compartidos}`);
chk('EV-49', 'se eliminaron los ZIP de exportación de la organización', !existsSync('C:/Proyectos/Sigma/backend/storage/exportaciones-organizacion/' + progs.A), '');
const cuentas = await sql`SELECT email, nombres, activo, password_hash, programa_id FROM usuarios WHERE email LIKE '%@eliminada.invalid' OR email LIKE 'admina@qa-hu47%' OR email LIKE 'supervisora@qa-hu47%'`;
chk('EV-50', 'las cuentas de la organización quedaron anonimizadas e inactivas', cuentas.length === 2 && cuentas.every((c) => !c.activo && c.password_hash === '!' && c.nombres === 'Cuenta' && c.programa_id === null), JSON.stringify(cuentas.map((c) => c.email.slice(-16))));
const lg = await login('admina@qa-hu47.example.com');
chk('EV-51', 'el administrador eliminado ya no puede iniciar sesión', lg.status === 401, lg.status);
const lgB = await login('adminb@qa-hu47.example.com');
chk('EV-52', 'el administrador de B y el owner siguen operando', lgB.status === 200 && (await login('owner@sigma.pe')).status === 200, lgB.status);
const aAcceso = await http(aA, 'GET', '/configuracion-espacio/QAHU47A');
chk('EV-53', 'la sesión anterior del administrador eliminado dejó de servir', aAcceso.status === 401, aAcceso.status);
// ───── certificado ─────
const cert = await sondear(() => http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: cred }), (r) => r.datos?.estado === 'emitido', 40, 1500);
chk('EV-54', 'el certificado se emite al verificar el borrado y es consultable sin sesión con el enlace privado', cert.status === 200 && cert.datos.estado === 'emitido', cert.status + ' ' + cert.datos?.estado);
const doc = JSON.parse(cert.datos.documento);
chk('EV-55', 'la firma Ed25519 verifica de forma independiente', verificarFirma(doc) === true, doc.firma.algoritmo);
chk('EV-56', 'el SHA-256 informado coincide con el documento', createHash('sha256').update(cert.datos.documento).digest('hex') === cert.datos.sha256, cert.datos.sha256.slice(0, 16));
const mal = JSON.parse(cert.datos.documento); mal.datos.filasBorradas.proyectos = 0;
const mal2 = JSON.parse(cert.datos.documento); mal2.datos.organizacionId = progs.B;
chk('EV-57', 'un certificado alterado (filas o identificador) no verifica', verificarFirma(mal) === false && verificarFirma(mal2) === false, '');
const d = doc.datos;
chk('EV-58', 'el certificado coincide con la evidencia (filas borradas, archivos, fechas)', d.organizacionId === progs.A && d.archivos.borrados === baja.archivos_borrados && d.archivos.compartidos === baja.archivos_compartidos && d.filasBorradas.proyectos === antes.det.proyectos && new Date(d.verificadoEn) >= new Date(d.elegibleDesde), JSON.stringify(d.archivos) + ' proyectos=' + d.filasBorradas.proyectos);
const txtDoc = cert.datos.documento;
chk('EV-59', 'el certificado no contiene datos personales ni correos de la organización', !/admina|qa-hu47|Persona QAHU47A|Cliente QAHU47A/.test(txtDoc), '');
let inm1 = '', inm2 = '';
try { await sql`UPDATE certificados_baja SET documento='{}' WHERE organizacion_id=${progs.A}`; } catch (e) { inm1 = e.message; }
try { await sql`DELETE FROM certificados_baja WHERE organizacion_id=${progs.A}`; } catch (e) { inm2 = e.message; }
chk('EV-60', 'el certificado emitido es inmutable en la base (UPDATE y DELETE rechazados, incluso como superusuario)', /inmutable/.test(inm1) && /inmutable/.test(inm2), inm1.slice(0, 80));
const c400 = await http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: 'abc' });
const c404 = await http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: 'a'.repeat(64) });
const cMay = await http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: cred.toUpperCase() });
chk('EV-61', 'credencial con formato inválido 400, desconocida 404 y en mayúsculas rechazada', c400.status === 400 && c404.status === 404 && cMay.status === 400, [c400.status, c404.status, cMay.status]);
chk('EV-62', 'la consulta no se cachea (Cache-Control no-store)', /no-store/.test(cert.cab.get('cache-control') ?? ''), cert.cab.get('cache-control'));
const ev1 = await http(owner, 'GET', `/organizaciones/${progs.A}/baja`);
const ev2 = await http(owner, 'GET', `/organizaciones/${progs.A}/baja/acceso-certificado`);
const ev3 = await http(aB, 'GET', `/organizaciones/${progs.A}/baja`);
const ev4 = await http(aB, 'GET', `/organizaciones/${progs.A}/baja/acceso-certificado`);
chk('EV-63', 'el owner consulta la evidencia y el enlace tras la baja; un administrador no (403)', ev1.status === 200 && ev1.datos.estado === 'verificada' && ev2.status === 200 && ev2.datos.credencialCertificado === cred && ev3.status === 403 && ev4.status === 403, [ev1.status, ev2.status, ev3.status, ev4.status]);
// limitación de consultas
let c429 = 0, total = 0;
for (let i = 0; i < 80 && !c429; i++) { const r = await http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: 'b'.repeat(64) }); total++; if (r.status === 429) c429 = total; }
chk('EV-64', 'la consulta pública está limitada por frecuencia (429)', c429 > 0, c429 ? `429 a la consulta ${c429}` : 'sin 429 tras ' + total);
// RLS de las tablas nuevas
const rls = await sql`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname IN ('bajas_organizacion','certificados_baja')`;
chk('EV-65', 'las tablas de baja y certificados tienen RLS forzada', rls.length === 2 && rls.every((r) => r.relrowsecurity && r.relforcerowsecurity), JSON.stringify(rls));
const [{ n: legible }] = await sql.begin(async (tx) => { await tx`SET LOCAL ROLE sigma_app`; await tx`SELECT set_config('app.tenant_id', ${progs.B}, true)`; return tx`SELECT (SELECT count(*) FROM bajas_organizacion)::int + (SELECT count(*) FROM certificados_baja)::int AS n`; });
chk('EV-66', 'con el rol de aplicación, otro tenant no ve bajas ni certificados ajenos (0 filas; certificados sin política para sigma_app)', legible === 0, legible);
await sql.end();
guardar();
writeFileSync(S + 'estado_A.json', JSON.stringify({ cred, ex: ex1.id, antes: antes.det, baja }));
