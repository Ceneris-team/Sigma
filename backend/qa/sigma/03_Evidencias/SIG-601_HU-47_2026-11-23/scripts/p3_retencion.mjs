import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { login, http, progs, bd, registrador, sondear, espera, S } from './lib.mjs';
const { chk, guardar } = registrador('p3_retencion');
const sql = bd();
const UP = 'C:/Proyectos/Sigma/backend/uploads';
const ex = (r) => existsSync(UP + r.replace('/uploads', ''));
const tablasTenant = async () => (await sql`SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables x USING(table_schema,table_name) WHERE c.table_schema='public' AND x.table_type='BASE TABLE' AND c.column_name='tenant_id' ORDER BY 1`).map((r) => r.t);
const filasDe = async (id) => { let n = 0; for (const t of await tablasTenant()) { const [{ c }] = await sql.unsafe(`SELECT count(*)::int c FROM public.${t} WHERE tenant_id='${id}'`); n += c; } return n; };
const baseExp = (c) => `/configuracion-espacio/${c}/exportacion-organizacion`;
const baseBaja = (c) => `/configuracion-espacio/${c}/baja-organizacion`;
async function exportar(ses, cod) {
  const s = await http(ses, 'POST', baseExp(cod));
  await sondear(() => http(ses, 'GET', `${baseExp(cod)}/${s.datos.id}`), (r) => r.datos?.estado === 'completado');
  return s.datos.id;
}
const estadoBaja = async (id) => (await sql`SELECT estado, verificada_en, archivos_borrados FROM bajas_organizacion WHERE organizacion_id=${id}`)[0];
const adelantar = (id) => sql`UPDATE bajas_organizacion SET elegible_desde=clock_timestamp()-interval '1 minute', proxima_revision=clock_timestamp() WHERE organizacion_id=${id}`;

// ───────────── C: bloqueo legal activo ─────────────
const aC = await login('adminc@qa-hu47.example.com');
const [bq] = await sql`INSERT INTO retencion_bloqueos(programa_id,tenant_id,tipo,motivo) VALUES (${progs.C},${progs.C},'fichas','QA HU-47: bloqueo legal de prueba') RETURNING id`;
const exC = await exportar(aC, 'QAHU47C');
const bjC = await http(aC, 'POST', baseBaja('QAHU47C'), { exportacionId: exC, confirmar: true });
const credC = bjC.datos.credencialCertificado;
const antesC = await filasDe(progs.C);
await adelantar(progs.C);
const retenida = await sondear(() => estadoBaja(progs.C), (r) => r?.estado === 'retenida', 80, 1500);
chk('EV-70', 'con un bloqueo legal activo la baja vencida queda retenida (no se borra)', retenida?.estado === 'retenida', retenida?.estado);
chk('EV-71', 'con el bloqueo activo se conservan todas las filas y los archivos', (await filasDe(progs.C)) === antesC && ex('/uploads/ausencias/QA_HU47_QAHU47C_ausencia.pdf') && ex('/uploads/sustentos/QA_HU47_QAHU47C_proyecto.pdf'), `${await filasDe(progs.C)}/${antesC} filas`);
const certC0 = await http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: credC });
chk('EV-72', 'mientras está retenida el certificado sigue pendiente (sin documento)', certC0.datos?.estado === 'pendiente' && !certC0.datos?.documento, certC0.datos?.estado);
const estC = await http(aC, 'GET', baseBaja('QAHU47C'));
chk('EV-73', 'el administrador ve el estado "retenida" en su consulta', estC.status === 200 && estC.datos.baja?.estado === 'retenida', estC.datos?.baja?.estado);
await sql`UPDATE retencion_bloqueos SET liberado_en=clock_timestamp(), motivo_liberacion='QA HU-47: liberado' WHERE id=${bq.id}`;
await sql`UPDATE bajas_organizacion SET proxima_revision=clock_timestamp() WHERE organizacion_id=${progs.C}`;
const finC = await sondear(() => estadoBaja(progs.C), (r) => r?.estado === 'verificada', 80, 1500);
chk('EV-74', 'al liberar el bloqueo, la baja se ejecuta y queda verificada', finC?.estado === 'verificada', finC?.estado);
chk('EV-75', 'tras liberar: sin filas, sin adjuntos exclusivos y con certificado emitido', (await filasDe(progs.C)) === 0 && !ex('/uploads/ausencias/QA_HU47_QAHU47C_ausencia.pdf') && !ex('/uploads/sustentos/QA_HU47_QAHU47C_proyecto.pdf'), '');
const certC1 = await sondear(() => http(null, 'POST', '/certificados-eliminacion/consultar', { credencial: credC }), (r) => r.datos?.estado === 'emitido', 20, 1500);
chk('EV-76', 'certificado emitido para la organización C', certC1.datos?.estado === 'emitido', certC1.datos?.estado);

// ───────────── D: política de retención activa ─────────────
const aD = await login('admind@qa-hu47.example.com');
await sql`INSERT INTO retencion_politicas(programa_id,tipo,dias,activa,tenant_id) VALUES (${progs.D},'fichas',30,true,${progs.D})`;
const [rec] = await sql`INSERT INTO retencion_recursos(programa_id,tipo,fuente,recurso_id,nombre,fecha_base,tenant_id) VALUES (${progs.D},'fichas','manual',gen_random_uuid(),'Ficha QA HU-47',clock_timestamp(),${progs.D}) RETURNING id`;
const exD = await exportar(aD, 'QAHU47D');
const bjD = await http(aD, 'POST', baseBaja('QAHU47D'), { exportacionId: exD, confirmar: true });
const dias = (new Date(bjD.datos.baja.elegible_desde) - Date.now()) / 86400000;
chk('EV-77', 'con una política de 30 días la fecha de borrado se extiende al fin del período de retención', dias > 29.9 && dias <= 30.01, dias.toFixed(2) + ' días');
const antesD = await filasDe(progs.D);
await adelantar(progs.D);
const retD = await sondear(() => estadoBaja(progs.D), (r) => r?.estado === 'retenida', 80, 1500);
chk('EV-78', 'si la política aún no venció, aunque el plazo de la baja sí, no se borra (retenida)', retD?.estado === 'retenida' && (await filasDe(progs.D)) === antesD, retD?.estado);
await sql`UPDATE retencion_recursos SET fecha_base=clock_timestamp()-interval '40 days' WHERE id=${rec.id}`;
await sql`UPDATE bajas_organizacion SET proxima_revision=clock_timestamp() WHERE organizacion_id=${progs.D}`;
const finD = await sondear(() => estadoBaja(progs.D), (r) => r?.estado === 'verificada', 80, 1500);
chk('EV-79', 'vencida la política, se ejecuta el borrado y la baja queda verificada', finD?.estado === 'verificada' && (await filasDe(progs.D)) === 0, finD?.estado);

// ───────────── Dos organizaciones a la vez y reintento tras reinicio se cubrió en p2b ─────────────
await sql.end();
guardar();
