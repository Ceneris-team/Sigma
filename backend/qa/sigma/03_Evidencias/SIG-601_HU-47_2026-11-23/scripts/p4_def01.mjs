import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { login, http, bd, registrador, sondear, espera, CLAVE, S } from './lib.mjs';
const { chk, guardar } = registrador('p4_def01');
const sql = bd();
const UP = 'C:/Proyectos/Sigma/backend/uploads';
const poner = (ruta, texto) => { const f = UP + ruta.replace('/uploads', ''); mkdirSync(f.replace(/\/[^/]+$/, ''), { recursive: true }); writeFileSync(f, texto); };
const ex = (r) => existsSync(UP + r.replace('/uploads', ''));
const o = await login('owner@sigma.pe');
async function crearOrg(codigo, nombre, admin) {
  let [p] = await sql`SELECT id FROM programas WHERE codigo=${codigo}`;
  if (!p) { const r = await http(o, 'POST', '/programas', { nombre, codigo }); p = { id: r.datos.id };
    await http(o, 'POST', '/usuarios', { nombres: 'QA ' + admin, apellidos: 'HU47', email: `${admin}@qa-hu47.example.com`, contrasena: CLAVE, rol: 'administrador', programa: codigo }); }
  return p.id;
}
// ───── E: una ruta de adjunto corrupta/insegura en la base ─────
const E = await crearOrg('QAHU47E', 'QA Baja E', 'admine');
const [c] = await sql`INSERT INTO clientes(razon_social,programa_id,tenant_id) VALUES ('Cliente E',${E},${E}) RETURNING id`;
void c;
const [pe] = await sql`INSERT INTO personal(dni,nombres,apellidos,programa_origen_id,tenant_id) VALUES ('77001001','Persona E','HU47',${E},${E}) RETURNING id`;
poner('/uploads/ausencias/QA_HU47_E_bueno.pdf', 'archivo bueno de E');
await sql`INSERT INTO ausencias(personal_id,tipo,fecha_inicio,fecha_fin,documento_respaldo_url,tenant_id) VALUES (${pe.id},'permiso','2026-05-01','2026-05-02','/uploads/ausencias/QA_HU47_E_bueno.pdf',${E})`;
await sql`INSERT INTO ausencias(personal_id,tipo,fecha_inicio,fecha_fin,documento_respaldo_url,tenant_id) VALUES (${pe.id},'permiso','2026-06-01','2026-06-02','/uploads/ausencias/../../.env',${E})`;
const aE = await login('admine@qa-hu47.example.com');
const base = '/configuracion-espacio/QAHU47E';
const s = await http(aE, 'POST', base + '/exportacion-organizacion');
const est = await sondear(() => http(aE, 'GET', `${base}/exportacion-organizacion/${s.datos.id}`), (r) => r.datos?.estado === 'completado');
chk('EV-80', 'la exportación de E termina aunque una ruta sea insegura (queda omitida en el manifiesto)', est.datos?.estado === 'completado', JSON.stringify(est.datos));
const bj = await http(aE, 'POST', base + '/baja-organizacion', { exportacionId: s.datos.id, confirmar: true });
const cred = bj.datos.credencialCertificado;
await sql`UPDATE bajas_organizacion SET elegible_desde=clock_timestamp()-interval '1 minute', proxima_revision=clock_timestamp() WHERE organizacion_id=${E}`;
await espera(150000);
const [b] = await sql`SELECT estado, proxima_revision, archivos_borrados, rutas_pendientes, verificada_en FROM bajas_organizacion WHERE organizacion_id=${E}`;
const [{ n }] = await sql`SELECT count(*)::int n FROM programas WHERE id=${E}`;
const cert = await http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: cred });
writeFileSync(S + 'DEF01_E_estado.json', JSON.stringify({ b, cert: cert.datos }, null, 1));
chk('DEF-01', 'una ruta insegura en la base impide terminar la baja: queda en "limpiando", no se verifica y no hay certificado', b.estado !== 'verificada' && cert.datos?.estado === 'pendiente', `estado=${b.estado}; borrados=${b.archivos_borrados}; pendientes=${b.rutas_pendientes?.length}; certificado=${cert.datos?.estado}; programa eliminado=${n === 0}`);
chk('DEF-01b', 'el archivo bueno de E no se borró (el lote falla completo)', ex('/uploads/ausencias/QA_HU47_E_bueno.pdf'), '');
await sql.end();
guardar();
