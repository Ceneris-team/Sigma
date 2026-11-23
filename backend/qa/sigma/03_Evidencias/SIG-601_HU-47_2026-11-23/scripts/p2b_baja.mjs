import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createPublicKey, verify, createHash } from 'node:crypto';
import { login, http, progs, bd, registrador, sondear, S } from './lib.mjs';
const { chk, guardar } = registrador('p2b_baja');
const sql = bd();
const UP = 'C:/Proyectos/Sigma/backend/uploads';
const ex = (r) => existsSync(UP + r.replace('/uploads', ''));
function canonizar(d) { return Buffer.from(JSON.stringify(d, (k, v) => (!v || typeof v !== 'object' || Array.isArray(v)) ? v : Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))), 'utf8'); }
function verificarFirma(doc) {
  const pk = createPublicKey({ key: Buffer.from(doc.firma.clavePublicaSpki, 'base64url'), type: 'spki', format: 'der' });
  return verify(null, canonizar(doc.datos), pk, Buffer.from(doc.firma.valor, 'base64url'));
}
const [baja] = await sql`SELECT * FROM bajas_organizacion WHERE organizacion_id=${progs.A}`;
const [{ credencial: cred }] = await sql`SELECT credencial FROM certificados_baja WHERE organizacion_id=${progs.A}`;
const aB = await login('adminb@qa-hu47.example.com');
const aA = await login('admina@qa-hu47.example.com');
const owner = await login('owner@sigma.pe');
chk('EV-41', 'tras reintentar (reinicio del API) la baja queda verificada', baja.estado === 'verificada' && baja.verificada_en, baja.estado);
chk('EV-45', 'adjuntos exclusivos borrados del disco', !ex('/uploads/ausencias/QA_HU47_QAHU47A_ausencia.pdf') && !ex('/uploads/sustentos/QA_HU47_QAHU47A_proyecto.pdf'), '');
chk('EV-46', 'el adjunto compartido con B se conservó', ex('/uploads/sustentos/QA_HU47_compartido.pdf'), `compartidos=${baja.archivos_compartidos}`);
chk('EV-47', 'la ruta insegura (../../.env) no borró nada fuera de uploads', existsSync('C:/Proyectos/Sigma/backend/.env'), '');
chk('EV-48', 'la evidencia cuenta archivos borrados, ausentes y compartidos', baja.archivos_borrados >= 4 && baja.archivos_ausentes >= 1 && baja.archivos_compartidos >= 1, `borrados=${baja.archivos_borrados} ausentes=${baja.archivos_ausentes} compartidos=${baja.archivos_compartidos}`);
const carpeta = 'C:/Proyectos/Sigma/backend/storage/exportaciones-organizacion/' + progs.A;
chk('EV-49', 'se eliminaron los ZIP de exportación de la organización', !existsSync(carpeta), '');
const cert = await http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: cred });
chk('EV-54', 'el certificado se emite al verificar el borrado y es consultable sin sesión con el enlace privado', cert.status === 200 && cert.datos.estado === 'emitido', cert.status + ' ' + cert.datos?.estado);
const doc = JSON.parse(cert.datos.documento);
chk('EV-55', 'la firma Ed25519 verifica de forma independiente', verificarFirma(doc) === true, doc.firma.algoritmo);
chk('EV-56', 'el SHA-256 informado coincide con el documento', createHash('sha256').update(cert.datos.documento).digest('hex') === cert.datos.sha256, cert.datos.sha256.slice(0, 16));
const mal = JSON.parse(cert.datos.documento); mal.datos.filasBorradas.proyectos = 0;
const mal2 = JSON.parse(cert.datos.documento); mal2.datos.organizacionId = progs.B;
chk('EV-57', 'un certificado alterado (filas o identificador) no verifica', verificarFirma(mal) === false && verificarFirma(mal2) === false, '');
const d = doc.datos;
chk('EV-58', 'el certificado coincide con la evidencia (filas borradas, archivos, fechas)', d.organizacionId === progs.A && d.archivos.borrados === baja.archivos_borrados && d.archivos.compartidos === baja.archivos_compartidos && d.filasBorradas.proyectos === 2 && d.filasBorradas.ausencias === 3 && new Date(d.verificadoEn) >= new Date(d.elegibleDesde), JSON.stringify(d.archivos) + ' proyectos=' + d.filasBorradas.proyectos + ' cuentas=' + d.filasBorradas.cuentas_anonimizadas);
chk('EV-59', 'el certificado no contiene datos personales ni correos de la organización', !/admina|qa-hu47|Persona QAHU47A|Cliente QAHU47A/.test(cert.datos.documento), '');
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
let c429 = 0, total = 0, seen = [];
for (let i = 0; i < 120 && !c429; i++) { const r = await http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: 'b'.repeat(64) }); total++; if (r.status === 429) c429 = total; }
chk('EV-64', 'la consulta pública está limitada por frecuencia (429)', c429 > 0, c429 ? `429 a la consulta ${c429}` : 'sin 429 tras ' + total);
const rls = await sql`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relname IN ('bajas_organizacion','certificados_baja')`;
chk('EV-65', 'las tablas de baja y certificados tienen RLS forzada', rls.length === 2 && rls.every((r) => r.relrowsecurity && r.relforcerowsecurity), JSON.stringify(rls));
const [{ n: legible }] = await sql.begin(async (tx) => { await tx`SET LOCAL ROLE sigma_app`; await tx`SELECT set_config('app.tenant_id', ${progs.B}, true)`; return tx`SELECT (SELECT count(*) FROM bajas_organizacion)::int + (SELECT count(*) FROM certificados_baja)::int AS n`; });
chk('EV-66', 'con el rol de aplicación, otro tenant no ve bajas ni certificados (0 filas)', legible === 0, legible);
await sql.end();
guardar();
writeFileSync(S + 'estado_A.json', JSON.stringify({ cred, baja }));
