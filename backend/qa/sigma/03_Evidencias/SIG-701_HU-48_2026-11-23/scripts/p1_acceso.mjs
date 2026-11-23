import { login, http, subir, csv, bd, registrador } from './lib.mjs';
const { chk, guardar } = registrador('p1_acceso');
const sql = bd();
const o = await login('owner@sigma.pe');
await sql`DELETE FROM complementos_gases WHERE programa_id IN (SELECT id FROM programas WHERE codigo LIKE 'QAHU48%')`;
const ses = async (cod, rol = 'admin') => login(`${rol}.${cod.toLowerCase()}@qa-hu48.example.com`);
const base = (c) => `/configuracion-espacio/${c}/complementos/gases`;
const GAS = '/monitoreo/analisis-datos/detectores';
const estado = async (c) => (await http(o, 'GET', base(c))).datos;
const dias = (iso) => ((new Date(iso) - Date.now()) / 86400000);

// ───────── CA-1: habilitación por plan o complemento ─────────
const aA = await ses('QAHU48A'), sA = await ses('QAHU48A', 'sup');
const s0 = await estado('QAHU48A');
chk('EV-01', 'un espacio sin plan ni complemento queda sin acceso al módulo', s0.acceso === 'sin_acceso' && !s0.incluidoEnPlan, JSON.stringify(s0));
const r0 = await http(aA, 'GET', GAS);
chk('EV-02', 'sin acceso la API rechaza al administrador (403, «módulo no está activo»)', r0.status === 403 && /no está activo/.test(JSON.stringify(r0.datos)), r0.status + ' ' + JSON.stringify(r0.datos).slice(0, 100));
const imp0 = await subir(aA, '/monitoreo/analisis-datos/importar', 'QA_HU48_x.csv', csv());
chk('EV-03', 'sin acceso tampoco se puede importar (403)', imp0.status === 403, imp0.status);
// interruptor manual
const m1 = await http(o, 'PATCH', '/configuracion-espacio/QAHU48A/modulos/analisis_datos', { activo: true });
chk('EV-04', 'el interruptor manual por módulo rechaza encender gases (422)', m1.status === 422 && /plan o el complemento/.test(JSON.stringify(m1.datos)), m1.status + ' ' + JSON.stringify(m1.datos).slice(0, 120));
const m2 = await http(o, 'PUT', '/configuracion-espacio/QAHU48A/modulos', { activos: ['inicio', 'analisis_datos'] });
const m2b = await http(aA, 'GET', GAS);
chk('EV-05', 'fijar gases dentro del conjunto de módulos no lo habilita (sigue 403)', m2b.status === 403, `PUT ${m2.status}; acceso ${m2b.status}`);
await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo, tenant_id) SELECT id, 'analisis_datos', true, tenant_id FROM programas WHERE codigo='QAHU48A' ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo=true`;
const [{ n: manual }] = await sql`SELECT count(*)::int n FROM programa_modulos WHERE modulo_clave='analisis_datos' AND activo AND programa_id=(SELECT id FROM programas WHERE codigo='QAHU48A')`;
const m3 = await http(aA, 'GET', GAS);
chk('EV-06', 'aunque en la base la marca manual quedara activa, no concede acceso', manual === 1 && m3.status === 403, 'marca manual activa en la BD: ' + manual + '; acceso ' + m3.status);
await sql`DELETE FROM programa_modulos WHERE modulo_clave='analisis_datos' AND programa_id=(SELECT id FROM programas WHERE codigo='QAHU48A')`;
// permisos para operar el complemento
const p1 = await http(aA, 'POST', base('QAHU48A') + '/contratar');
const p2 = await http(sA, 'POST', base('QAHU48A') + '/contratar');
const p3 = await http(null, 'POST', base('QAHU48A') + '/contratar');
const p4 = await http(aA, 'GET', base('QAHU48A'));
chk('EV-07', 'solo el owner opera el complemento: administrador 403, supervisor 403, sin sesión 401', p1.status === 403 && p2.status === 403 && p3.status === 401 && p4.status === 403, [p1.status, p2.status, p3.status, p4.status]);
// contratar
const c1 = await http(o, 'POST', base('QAHU48A') + '/contratar');
chk('EV-08', 'el owner contrata el complemento y queda registrada la fecha', c1.status === 201 && c1.datos.contratadoEn && !c1.datos.canceladoEn, c1.status + ' ' + JSON.stringify(c1.datos).slice(0, 100));
const s1 = await estado('QAHU48A');
const r1 = await http(aA, 'GET', GAS);
chk('EV-09', 'contratado: acceso completo y el administrador entra al módulo', s1.acceso === 'completo' && r1.status === 200, s1.acceso + ' ' + r1.status);
const c1b = await http(o, 'POST', base('QAHU48A') + '/contratar');
chk('EV-10', 'contratar de nuevo es idempotente (conserva la fecha original)', c1b.status === 201 && c1b.datos.contratadoEn === c1.datos.contratadoEn, '');
const nav = await http(aA, 'GET', '/configuracion-espacio/QAHU48A/navegacion');
chk('EV-11', 'la navegación del administrador incluye Análisis de datos cuando está contratado', JSON.stringify(nav.datos).includes('analisis_datos'), nav.status);
// plan que incluye gases
const aE = await ses('QAHU48E');
const sE = await estado('QAHU48E');
const rE = await http(aE, 'GET', GAS);
chk('EV-12', 'un plan que incluye gases (PLANES_CON_GASES) habilita el módulo sin complemento', sE.incluidoEnPlan && sE.acceso === 'completo' && rE.status === 200, JSON.stringify(sE).slice(0, 160));
const e1 = await http(o, 'POST', base('QAHU48E') + '/contratar');
const e2 = await http(o, 'POST', base('QAHU48E') + '/prueba', { dias: 14 });
const e3 = await http(o, 'POST', base('QAHU48E') + '/cancelar');
chk('EV-13', 'en un plan que ya incluye gases no se puede contratar ni probar (409) ni cancelar (409)', e1.status === 409 && e2.status === 409 && e3.status === 409, [e1.status, e2.status, e3.status] + ' ' + JSON.stringify(e1.datos).slice(0, 80));
// espacio sin nada sigue bloqueado
const aF = await ses('QAHU48F');
const rF = await http(aF, 'GET', GAS);
chk('EV-14', 'el aislamiento: contratar en A no habilita otro espacio sin plan (F sigue 403)', rF.status === 403 && (await estado('QAHU48F')).acceso === 'sin_acceso', rF.status);
const x1 = await http(o, 'GET', base('NOEXISTE'));
const x2 = await http(o, 'POST', base('NOEXISTE') + '/contratar');
chk('EV-15', 'un espacio inexistente responde 404', x1.status === 404 && x2.status === 404, [x1.status, x2.status]);
const cm = await http(o, 'POST', base('qahu48f') + '/contratar');
chk('EV-16', 'el código del espacio no distingue mayúsculas (qahu48f)', cm.status === 201, cm.status);
await sql`DELETE FROM complementos_gases WHERE programa_id=(SELECT id FROM programas WHERE codigo='QAHU48F')`;

// ───────── CA-2: prueba gratuita de 14 o 30 días ─────────
const b = await http(o, 'POST', base('QAHU48B') + '/prueba', { dias: 14 });
chk('EV-20', 'prueba de 14 días: vence a los 14 días exactos', b.status === 201 && Math.abs(dias(b.datos.pruebaHasta) - 14) < 0.01 && !b.datos.contratadoEn, b.status + ' ' + dias(b.datos.pruebaHasta).toFixed(3) + ' d');
const c = await http(o, 'POST', base('QAHU48C') + '/prueba', { dias: 30 });
chk('EV-21', 'prueba de 30 días: vence a los 30 días exactos', c.status === 201 && Math.abs(dias(c.datos.pruebaHasta) - 30) < 0.01, c.status + ' ' + dias(c.datos.pruebaHasta).toFixed(3) + ' d');
const bad = [];
for (const d of [7, 0, -14, 15, 31, '14', 'catorce', null, 14.5, undefined]) {
  const r = await http(o, 'POST', base('QAHU48F') + '/prueba', d === undefined ? {} : { dias: d });
  bad.push(r.status);
}
chk('EV-22', 'duraciones distintas de 14 o 30 (7, 0, -14, 15, 31, "14", texto, null, 14.5, sin dato) se rechazan con 400', bad.every((s) => s === 400), bad.join(','));
const bs = await estado('QAHU48B');
chk('EV-23', 'durante la prueba: acceso completo y pruebaVigente verdadera', bs.acceso === 'completo' && bs.pruebaVigente === true, JSON.stringify(bs).slice(0, 170));
const aB = await ses('QAHU48B');
const rb = await http(aB, 'GET', GAS);
const ib = await subir(aB, '/monitoreo/analisis-datos/importar', 'QA_HU48_b.csv', csv(), { detectores: JSON.stringify([{ clave: 'archivo:0', numeroSerie: 'QA-H48-B1', registrar: true }]) });
chk('EV-24', 'durante la prueba el administrador consulta e importa', rb.status === 200 && ib.status === 201, [rb.status, ib.status]);
const b2 = await http(o, 'POST', base('QAHU48B') + '/prueba', { dias: 30 });
chk('EV-25', 'no se puede repetir la prueba (409 «ya usó su prueba»)', b2.status === 409, b2.status + ' ' + JSON.stringify(b2.datos).slice(0, 80));
const bc = await http(o, 'POST', base('QAHU48B') + '/contratar');
const bs2 = await estado('QAHU48B');
chk('EV-26', 'durante la prueba se puede contratar y pasa a complemento contratado', bc.status === 201 && bs2.acceso === 'completo' && bs2.contratadoEn && bs2.pruebaVigente === false, JSON.stringify(bs2).slice(0, 170));
// prueba vencida
const aD = await ses('QAHU48D');
await http(o, 'POST', base('QAHU48D') + '/prueba', { dias: 14 });
const idD = (await sql`SELECT id FROM programas WHERE codigo='QAHU48D'`)[0].id;
const iD = await subir(aD, '/monitoreo/analisis-datos/importar', 'QA_HU48_d.csv', csv(), { detectores: JSON.stringify([{ clave: 'archivo:0', numeroSerie: 'QA-H48-D1', registrar: true }]) });
await sql`UPDATE complementos_gases SET prueba_hasta = now() - interval '1 hour' WHERE programa_id=${idD}`;
const sD = await estado('QAHU48D');
const rD = await http(aD, 'GET', GAS);
chk('EV-27', 'vencida la prueba, el acceso se corta automáticamente sin ninguna acción manual', sD.acceso === 'sin_acceso' && sD.pruebaVigente === false && rD.status === 403, `${sD.acceso} ${rD.status}`);
const rD2 = await http(aD, 'GET', '/monitoreo/analisis-datos/importaciones/historial');
chk('EV-28', 'prueba vencida sin cancelar: NO queda en solo lectura (consulta y descarga también 403)', rD2.status === 403 && iD.status === 201, `historial ${rD2.status}`);
const dd = await http(o, 'POST', base('QAHU48D') + '/prueba', { dias: 14 });
chk('EV-29', 'tras vencer no se puede reiniciar la prueba (409)', dd.status === 409, dd.status);
const dc = await http(o, 'POST', base('QAHU48D') + '/cancelar');
chk('EV-30', 'cancelar una prueba ya vencida responde 409 (no hay nada vigente)', dc.status === 409, dc.status);
const dr = await http(o, 'POST', base('QAHU48D') + '/contratar');
const rD3 = await http(aD, 'GET', GAS);
chk('EV-31', 'tras vencer la prueba se puede contratar y se recupera el acceso', dr.status === 201 && rD3.status === 200, [dr.status, rD3.status]);
// restricción BD
let rls = '';
try { await sql.begin(async (tx) => { await tx`SET LOCAL ROLE sigma_app`; await tx`INSERT INTO complementos_gases(programa_id, tenant_id, contratado_en) VALUES (${idD}, ${idD}, now())`; }); } catch (e) { rls = e.message; }
chk('EV-32', 'con el rol de la aplicación no se puede escribir en complementos_gases (solo la plataforma)', /permission denied|permiso denegado|denegado/i.test(rls), rls.slice(0, 90));
const [{ n: visibles }] = await sql.begin(async (tx) => { await tx`SET LOCAL ROLE sigma_app`; await tx`SELECT set_config('app.tenant_id', ${idD}, true)`; return tx`SELECT count(*)::int n FROM complementos_gases`; });
chk('EV-33', 'con el rol de la aplicación solo se ve el complemento del propio tenant (1 fila)', visibles === 1, visibles);
await sql.end();
guardar();
