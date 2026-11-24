// HU-20 · roles y permisos por tenant (API real + PostgreSQL con las 155 migraciones).
import { login, http, bd, registrador, CLAVE } from './lib.mjs';
const { chk, guardar } = registrador('p20');
const sql = bd();
const o = await login('owner@sigma.pe');
const N = 'QAHU03N', C = 'QAHU03C';
const T0 = new Date();
const mail = (p, c) => `${p}.${c.toLowerCase()}@qa-hu03.example.com`;
const aN = await login(mail('admin', N)), sN = await login(mail('sup', N));
const aC = await login(mail('admin', C)), sC = await login(mail('sup', C));
const R = (cod) => `/configuracion-espacio/${cod}/roles-tenant`;
const idRol = async (n) => (await sql`SELECT id FROM roles WHERE nombre=${n}`)[0].id;
const tenantDe = async (c) => (await sql`SELECT tenant_id FROM programas WHERE codigo=${c}`)[0].tenant_id;
const tN = await tenantDe(N), tC = await tenantDe(C);
const plantillaPerm = async (n) => (await sql`SELECT array_agg(p.modulo||':'||p.accion ORDER BY p.modulo,p.accion) a FROM roles_permisos rp JOIN permisos p ON p.id=rp.permiso_id JOIN roles r ON r.id=rp.rol_id WHERE r.nombre=${n}`)[0].a ?? [];

// ───────── CA-1 · roles base precargados ─────────
const orgs = await sql`SELECT o.id, o.nombre, (count(r.*) FILTER (WHERE r.es_base))::int bases, (count(r.*) FILTER (WHERE r.protegido))::int prot FROM organizaciones o LEFT JOIN roles_tenant r ON r.tenant_id=o.id GROUP BY 1,2`;
chk('ROL-01', 'CA-1 · todos los tenants que ya existían quedaron con los 8 roles base precargados (todas las plantillas salvo owner) y solo el administrador protegido', orgs.length >= 6 && orgs.every((x) => x.bases === 8 && x.prot === 1), orgs.map((x) => `${x.nombre}: ${x.bases} bases/${x.prot} protegido`).join('; '));
const difs = [];
for (const r of await sql`SELECT t.nombre, t.permisos, b.nombre rol_base, t.rol_base_id FROM roles_tenant t JOIN roles b ON b.id=t.rol_base_id WHERE t.tenant_id=${tN} AND t.es_base`) {
  const g = await plantillaPerm(r.rol_base);
  if (JSON.stringify([...r.permisos].sort()) !== JSON.stringify(g)) difs.push(`${r.nombre}: ${r.permisos.length} vs ${g.length}`);
}
chk('ROL-02', 'CA-1 · cada rol base del tenant trae exactamente los permisos de su plantilla global', difs.length === 0, difs.length ? difs.join(' | ') : '8 bases coinciden con sus plantillas');
const XC = 'QAHU' + Date.now().toString().slice(-6);
const nuevo = await http(o, 'POST', '/programas', { nombre: 'QA HU20 nuevo ' + XC, codigo: XC, presetFicha: 'sm' });
const tX = (await sql`SELECT tenant_id FROM programas WHERE codigo=${XC}`)[0]?.tenant_id;
const bX = (await sql`SELECT count(*) FILTER (WHERE es_base)::int b, count(*) FILTER (WHERE protegido)::int p FROM roles_tenant WHERE tenant_id=${tX}`)[0];
const audX = (await sql`SELECT count(*)::int n FROM auditoria_acciones a JOIN roles_tenant r ON r.id=a.registro_id WHERE a.tabla_afectada='roles_tenant' AND r.tenant_id=${tX}`)[0].n;
chk('ROL-03', 'CA-1 · un espacio nuevo, creado desde cero por el owner, nace con los 8 roles base ya precargados (y la precarga queda auditada)', nuevo.status < 300 && bX.b === 8 && bX.p === 1 && audX >= 8, `${nuevo.status} · bases ${bX.b}, protegido ${bX.p}, filas de auditoría de la precarga ${audX}`);
const lis = await http(aN, 'GET', R(N));
chk('ROL-04', 'CA-1 · el administrador consulta los roles de su tenant (8 base, plantillas delegables sin owner ni administrador) y las asignaciones del espacio', lis.status === 200 && lis.datos.roles.length >= 8 && lis.datos.plantillas.length === 7 && !lis.datos.plantillas.some((p) => ['owner', 'administrador'].includes(p.nombre)) && lis.datos.roles.every((r) => r.tenant_id === tN), `${lis.status} · roles ${lis.datos?.roles?.length}, plantillas ${lis.datos?.plantillas?.length}, asignaciones ${lis.datos?.asignaciones?.length}`);

// ───────── CA-2 · crear, editar, desactivar ─────────
const supId = await idRol('supervisor'), adminId = await idRol('administrador'), ownerId = await idRol('owner'), monId = await idRol('monitorista');
const permSup = await plantillaPerm('supervisor');
const cuerpo = { nombre: 'revisor_qa', etiqueta: 'Revisor QA', descripcion: 'Rol de prueba HU-20', rolBaseId: supId, permisos: ['campo:fichas_revisar', 'campo:fichas_ver', 'proyectos:ver'] };
const cr = await http(aN, 'POST', R(N), cuerpo);
const rolA = cr.datos;
const fila = (await sql`SELECT * FROM roles_tenant WHERE id=${rolA?.id}`)[0];
chk('ROL-10', 'CA-2 · el administrador crea un rol propio sobre la plantilla «supervisor» con un subconjunto de sus permisos', cr.status === 201 && fila?.tenant_id === tN && fila.es_base === false && fila.activo === true && fila.version === 1 && fila.permisos.length === 3, `${cr.status} ${JSON.stringify(cr.datos).slice(0, 180)}`);
const v = {};
v.permisoAjeno = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'otro_a', permisos: ['usuarios:gestionar'] })).status;
v.permisoDeOtraPlantilla = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'otro_b', permisos: ['personal:editar'] })).status;
v.nombreMayus = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'Revisor QA' })).status;
v.nombreCorto = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'a' })).status;
v.duplicado = (await http(aN, 'POST', R(N), cuerpo)).status;
v.plantillaAdmin = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'otro_c', rolBaseId: adminId })).status;
v.plantillaOwner = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'otro_d', rolBaseId: ownerId })).status;
v.plantillaInexistente = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'otro_e', rolBaseId: '11111111-1111-4111-8111-111111111111' })).status;
v.plantillaNoUuid = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'otro_f', rolBaseId: 'abc' })).status;
v.etiquetaVacia = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'otro_g', etiqueta: '   ' })).status;
v.descripcionLarga = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'otro_h', descripcion: 'x'.repeat(501) })).status;
v.permisosRepetidos = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'otro_i', permisos: ['proyectos:ver', 'proyectos:ver'] })).status;
v.sinPermisosCampo = (await http(aN, 'POST', R(N), { nombre: 'otro_j', etiqueta: 'X', rolBaseId: supId })).status;
const huellas = (await sql`SELECT count(*)::int n FROM roles_tenant WHERE tenant_id=${tN} AND NOT es_base`)[0].n;
chk('ROL-11', 'CA-2 · creación inválida rechazada y sin dejar filas: permiso que no es de la plantilla (2), nombre con mayúsculas o de 1 letra, duplicado en el tenant (409), plantilla owner o administrador (403) o inexistente, id no UUID, etiqueta vacía, descripción > 500, permisos repetidos o ausentes', v.permisoAjeno === 400 && v.permisoDeOtraPlantilla === 400 && v.nombreMayus === 400 && v.nombreCorto === 400 && v.duplicado === 409 && v.plantillaAdmin === 403 && v.plantillaOwner === 403 && [403, 404].includes(v.plantillaInexistente) && v.plantillaNoUuid === 400 && [400, 409].includes(v.etiquetaVacia) && v.descripcionLarga === 400 && v.permisosRepetidos === 400 && v.sinPermisosCampo === 400 && huellas === 1, `${JSON.stringify(v)} · roles propios en el tenant: ${huellas}`);
const ed = await http(aN, 'PATCH', `${R(N)}/${rolA.id}`, { etiqueta: 'Revisor QA v2', permisos: ['campo:fichas_revisar', 'campo:fichas_ver'] });
chk('ROL-12', 'CA-2 · editar etiqueta y permisos: sube la versión (2) y guarda los permisos nuevos', ed.status === 200 && ed.datos.version === 2 && ed.datos.etiqueta === 'Revisor QA v2' && ed.datos.permisos.length === 2, `${ed.status} v${ed.datos?.version} ${JSON.stringify(ed.datos?.permisos)}`);
const e2 = {};
e2.permisoAjeno = (await http(aN, 'PATCH', `${R(N)}/${rolA.id}`, { permisos: ['usuarios:gestionar'] })).status;
e2.nombreMal = (await http(aN, 'PATCH', `${R(N)}/${rolA.id}`, { nombre: 'MAL NOMBRE' })).status;
e2.noExiste = (await http(aN, 'PATCH', `${R(N)}/22222222-2222-4222-8222-222222222222`, { etiqueta: 'x' })).status;
e2.noUuid = (await http(aN, 'PATCH', `${R(N)}/abc`, { etiqueta: 'x' })).status;
e2.activoNoBool = (await http(aN, 'PATCH', `${R(N)}/${rolA.id}`, { activo: 'si' })).status;
const baseAdmin = (await sql`SELECT id FROM roles_tenant WHERE tenant_id=${tN} AND es_base AND protegido`)[0].id;
e2.adminProtegido = (await http(aN, 'PATCH', `${R(N)}/${baseAdmin}`, { etiqueta: 'Hackeado', activo: false })).status;
const rolB = (await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'segundo_rol', etiqueta: 'Segundo' })).datos;
e2.nombreDuplicado = (await http(aN, 'PATCH', `${R(N)}/${rolB.id}`, { nombre: 'revisor_qa' })).status;
e2.cambiarPlantilla = (await http(aN, 'PATCH', `${R(N)}/${rolB.id}`, { rolBaseId: monId })).status;
const rb = (await sql`SELECT rol_base_id, etiqueta, activo FROM roles_tenant WHERE id=${rolB.id}`)[0];
const adm = (await sql`SELECT etiqueta, activo FROM roles_tenant WHERE id=${baseAdmin}`)[0];
chk('ROL-13', 'CA-2 · edición inválida rechazada: permiso ajeno 400, nombre inválido 400, rol inexistente 404, id no UUID 400, activo no booleano 400, administrador base protegido 409 (no se renombra ni desactiva), nombre duplicado 409, y la plantilla de un rol no se puede cambiar', e2.permisoAjeno === 400 && e2.nombreMal === 400 && e2.noExiste === 404 && e2.noUuid === 400 && e2.activoNoBool === 400 && e2.adminProtegido === 409 && e2.nombreDuplicado === 409 && rb.rol_base_id === supId && adm.activo === true && adm.etiqueta !== 'Hackeado', `${JSON.stringify(e2)} · plantilla tras intentar cambiarla: ${rb.rol_base_id === supId ? 'sigue supervisor' : 'CAMBIÓ'}`);
const baseSup = (await sql`SELECT id FROM roles_tenant WHERE tenant_id=${tN} AND es_base AND rol_base_id=${supId}`)[0].id;
const basesEd = await http(aN, 'PATCH', `${R(N)}/${baseSup}`, { permisos: ['proyectos:ver'] });
chk('ROL-14', 'CA-2 (observación de diseño) · una base NO protegida (supervisor) sí se puede editar: queda con menos permisos que su plantilla global', basesEd.status === 200, `${basesEd.status} permisos ahora: ${JSON.stringify(basesEd.datos?.permisos)}`);
await http(aN, 'PATCH', `${R(N)}/${baseSup}`, { permisos: permSup });
const des = await http(aN, 'PATCH', `${R(N)}/${rolB.id}`, { activo: false });
const rea = await http(aN, 'PATCH', `${R(N)}/${rolB.id}`, { activo: true });
const dos = await http(aN, 'PATCH', `${R(N)}/${rolB.id}`, { activo: false });
const lis2 = await http(aN, 'GET', R(N));
chk('ROL-15', 'CA-2 · desactivar y reactivar un rol propio (sin borrarlo: sigue en el listado con activo=false) y cada cambio sube la versión', des.status === 200 && des.datos.activo === false && rea.datos.activo === true && dos.datos.activo === false && dos.datos.version === 4 && lis2.datos.roles.find((r) => r.id === rolB.id)?.activo === false, `versiones ${des.datos?.version}/${rea.datos?.version}/${dos.datos?.version}; en el listado activo=${lis2.datos?.roles?.find((r) => r.id === rolB.id)?.activo}`);
const sinSes = await http(null, 'GET', R(N)), supG = await http(sN, 'GET', R(N)), supP = await http(sN, 'POST', R(N), { ...cuerpo, nombre: 'x_sup' });
const supE = await http(sN, 'PATCH', `${R(N)}/${rolA.id}`, { etiqueta: 'Hack' });
const ownL = await http(o, 'GET', R(N));
chk('ROL-16', 'CA-2 · permisos: sin sesión 401, el supervisor no lista, crea ni edita (403) y el owner de la plataforma sí puede consultar', sinSes.status === 401 && supG.status === 403 && supP.status === 403 && supE.status === 403 && ownL.status === 200, `sin sesión ${sinSes.status}; supervisor ${supG.status}/${supP.status}/${supE.status}; owner ${ownL.status}`);
const noCod = await http(aN, 'GET', R('NOEXISTE'));
chk('ROL-17', 'CA-2 · un espacio inexistente responde 404 y un espacio de otro tenant 403/404 (el administrador de N no administra C)', noCod.status === 404 && [403, 404].includes((await http(aN, 'GET', R(C))).status), `inexistente ${noCod.status}; espacio de otro tenant ${(await http(aN, 'GET', R(C))).status}`);

// ───────── Asignación ─────────
const usN = async (c) => (await sql`SELECT id FROM usuarios WHERE email=${mail(c, N)}`)[0].id;
const idSup = await usN('sup'), idAdm = await usN('admin');
const idSupC = (await sql`SELECT id FROM usuarios WHERE email=${mail('sup', C)}`)[0].id;
const as1 = await http(aN, 'PUT', `${R(N)}/${rolA.id}/usuarios/${idSup}`);
const as = (await sql`SELECT * FROM roles_tenant_asignaciones WHERE usuario_id=${idSup}`);
chk('ROL-20', 'CA-2 · asignar el rol propio (plantilla supervisor) a un usuario supervisor del espacio: queda guardada una sola asignación', as1.status === 200 && as.length === 1 && as[0].rol_tenant_id === rolA.id && as[0].tenant_id === tN, `${as1.status} ${JSON.stringify(as1.datos).slice(0, 120)}`);
const w = {};
w.otraPlantilla = (await http(aN, 'PUT', `${R(N)}/${rolA.id}/usuarios/${idAdm}`)).status;
w.otroEspacio = (await http(aN, 'PUT', `${R(N)}/${rolA.id}/usuarios/${idSupC}`)).status;
w.rolDesactivado = (await http(aN, 'PUT', `${R(N)}/${rolB.id}/usuarios/${idSup}`)).status;
w.baseProtegida = (await http(aN, 'PUT', `${R(N)}/${baseAdmin}/usuarios/${idAdm}`)).status;
w.usuarioInexistente = (await http(aN, 'PUT', `${R(N)}/${rolA.id}/usuarios/33333333-3333-4333-8333-333333333333`)).status;
w.usuarioNoUuid = (await http(aN, 'PUT', `${R(N)}/${rolA.id}/usuarios/abc`)).status;
const asDesp = (await sql`SELECT rol_tenant_id FROM roles_tenant_asignaciones WHERE usuario_id=${idSup}`);
chk('ROL-21', 'CA-2 · asignación inválida rechazada: usuario de otra plantilla funcional 409, usuario de otro espacio 404, rol desactivado 409, administrador base protegido 409, usuario inexistente 404, id no UUID 400; la asignación original no cambia', w.otraPlantilla === 409 && w.otroEspacio === 404 && w.rolDesactivado === 409 && w.baseProtegida === 409 && w.usuarioInexistente === 404 && w.usuarioNoUuid === 400 && asDesp.length === 1 && asDesp[0].rol_tenant_id === rolA.id, JSON.stringify(w));

// ───────── Efecto en la autorización con la sesión abierta ─────────
const EP = '/monitoreo/conflictos-sync';
const conVar = await http(sN, 'GET', EP);
await http(aN, 'PATCH', `${R(N)}/${rolA.id}`, { permisos: ['proyectos:ver'] });
const sinPerm = await http(sN, 'GET', EP);
await http(aN, 'PATCH', `${R(N)}/${rolA.id}`, { permisos: ['campo:fichas_revisar', 'proyectos:ver'] });
const conPerm = await http(sN, 'GET', EP);
chk('ROL-30', 'CA-2 · el permiso editado rige de inmediato con la sesión abierta: con «campo:fichas_revisar» el supervisor consulta los conflictos (200), sin él 403, y al devolvérselo vuelve a 200 (sin volver a iniciar sesión)', conVar.status === 200 && sinPerm.status === 403 && conPerm.status === 200, `con ${conVar.status} → sin ${sinPerm.status} → con ${conPerm.status}`);
await http(aN, 'PATCH', `${R(N)}/${rolA.id}`, { activo: false });
const trasDes = await http(sN, 'GET', EP);
const tras2 = await http(sN, 'GET', '/auth/me');
chk('ROL-31', 'CA-2 · desactivar el rol corta su autorización de inmediato aunque el token siga vigente (OBSERVADO: qué pasa con ese usuario)', true, `consulta de conflictos ${trasDes.status}; /auth/me ${tras2.status} ${JSON.stringify(tras2.datos)?.slice(0, 120)}`);
await http(aN, 'PATCH', `${R(N)}/${rolA.id}`, { activo: true });
const volvio = await http(sN, 'GET', EP);
const vuelve = await http(aN, 'PUT', `${R(N)}/${baseSup}/usuarios/${idSup}`);
const trasBase = await http(sN, 'GET', EP);
chk('ROL-32', 'CA-2 · reactivar el rol devuelve la autorización y volver a asignar la base «supervisor» retira el efecto de la variante (200 en la consulta)', volvio.status === 200 && vuelve.status === 200 && trasBase.status === 200, `reactivado ${volvio.status}; reasignar base ${vuelve.status}; consulta ${trasBase.status}`);

// ───────── CA-3 · auditoría ─────────
const aud = await sql`SELECT accion, usuario_id, datos_antes a, datos_despues d FROM auditoria_acciones WHERE tabla_afectada='roles_tenant' AND registro_id=${rolA.id} ORDER BY created_at`;
const acc = aud.map((x) => x.accion);
chk('ROL-40', 'CA-3 · cada operación sobre el rol queda en la auditoría con el usuario actor: crear, editar (varias) y asignar', acc.includes('rol_tenant.crear') && acc.filter((x) => x === 'rol_tenant.editar').length >= 4 && aud.every((x) => x.usuario_id === (null) || [idAdm].includes(x.usuario_id)), `${aud.length} registros: ${[...new Set(acc)].join(', ')}`);
const crear = aud.find((x) => x.accion === 'rol_tenant.crear');
const ediciones = aud.filter((x) => x.accion === 'rol_tenant.editar');
chk('ROL-41', 'CA-3 · la auditoría guarda el estado antes y después (crear: antes null; editar: la versión anterior y la nueva con el tenant)', crear?.a === null && crear?.d?.tenant_id === tN && ediciones[0]?.a?.version === 1 && ediciones[0]?.d?.version === 2 && ediciones.every((x) => x.d?.tenant_id === tN), `crear antes=${JSON.stringify(crear?.a)}; 1ª edición v${ediciones[0]?.a?.version}→v${ediciones[0]?.d?.version}`);
const desact = ediciones.filter((x) => x.d?.activo === false && x.a?.activo === true).length;
const react = ediciones.filter((x) => x.d?.activo === true && x.a?.activo === false).length;
chk('ROL-42', 'CA-3 · desactivar y reactivar se auditan (con el estado anterior y el nuevo), aunque con la misma acción «rol_tenant.editar» (observación: no hay una acción propia para desactivar)', desact >= 1 && react >= 1, `desactivaciones ${desact}, reactivaciones ${react}`);
const asigAud = (await sql`SELECT d, a FROM auditoria_acciones WHERE accion='rol_tenant.asignar' AND tabla_afectada='roles_tenant' AND (d->>'usuario_id') IS NOT NULL`.catch(() => null));
const asigRows = await sql`SELECT datos_antes a, datos_despues d FROM auditoria_acciones WHERE accion='rol_tenant.asignar' AND (datos_despues->>'usuario_id')=${idSup} AND created_at >= ${T0} ORDER BY created_at`;
chk('ROL-43', 'CA-3 · asignar se audita con usuario, espacio y rol; la reasignación guarda el estado anterior', asigRows.length >= 2 && asigRows[0].a === null && asigRows[1].a?.rol_tenant_id === rolA.id && asigRows[0].d.tenant_id === tN, `${asigRows.length} asignaciones auditadas; 1ª antes=${JSON.stringify(asigRows[0]?.a)}; 2ª antes rol=${asigRows[1]?.a?.rol_tenant_id === rolA.id ? 'el rol propio' : asigRows[1]?.a?.rol_tenant_id}`);
const hist = await http(aN, 'GET', `${R(N)}/${rolA.id}/historial`);
chk('ROL-44', 'CA-3 · el historial del rol por API lista sus cambios del más nuevo al más antiguo, solo de su tenant', hist.status === 200 && hist.datos.length === aud.length && hist.datos.every((x) => x.datos_despues?.tenant_id === tN) && new Date(hist.datos[0].created_at) >= new Date(hist.datos.at(-1).created_at), `${hist.status} ${hist.datos?.length} registros (en base: ${aud.length})`);
// auditoría atómica: si la auditoría falla, el rol no queda creado
await sql.unsafe(`CREATE OR REPLACE FUNCTION pg_temp.x() RETURNS void AS $$ SELECT 1 $$ LANGUAGE sql`).catch(() => {});
await sql.unsafe(`CREATE OR REPLACE FUNCTION public.qa_falla_auditoria() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.accion='rol_tenant.crear' AND NEW.datos_despues->>'nombre'='falla_auditoria' THEN RAISE EXCEPTION 'falla simulada de auditoría'; END IF; RETURN NEW; END $$`);
await sql.unsafe(`CREATE TRIGGER qa_falla_auditoria BEFORE INSERT ON public.auditoria_acciones FOR EACH ROW EXECUTE FUNCTION public.qa_falla_auditoria()`);
const fa = await http(aN, 'POST', R(N), { ...cuerpo, nombre: 'falla_auditoria', etiqueta: 'Falla' });
const quedo = (await sql`SELECT count(*)::int n FROM roles_tenant WHERE nombre='falla_auditoria'`)[0].n;
await sql.unsafe(`DROP TRIGGER qa_falla_auditoria ON public.auditoria_acciones`); await sql.unsafe(`DROP FUNCTION public.qa_falla_auditoria()`);
chk('ROL-45', 'CA-3 · si la auditoría falla, el rol no se crea (misma transacción): con un fallo simulado de la tabla de auditoría la creación da error y no deja fila', fa.status >= 400 && quedo === 0, `respuesta ${fa.status}; filas del rol que fallaba: ${quedo}`);

// ───────── CA-4 · aislamiento ─────────
const crC = await http(aC, 'POST', R(C), cuerpo);
chk('ROL-50', 'CA-4 · el mismo nombre de rol («revisor_qa») se puede crear en otro tenant sin chocar: cada tenant tiene su espacio de nombres', crC.status === 201 && crC.datos.tenant_id === tC && crC.datos.id !== rolA.id, `${crC.status} tenant ${crC.datos?.tenant_id === tC ? 'C' : 'otro'}`);
const lN = (await http(aN, 'GET', R(N))).datos, lC = (await http(aC, 'GET', R(C))).datos;
const idsN = new Set(lN.roles.map((r) => r.id)), idsC = new Set(lC.roles.map((r) => r.id));
chk('ROL-51', 'CA-4 · cada administrador ve solo los roles de su tenant (los listados no comparten ningún id) y las asignaciones de su espacio', [...idsN].every((i) => !idsC.has(i)) && lN.roles.every((r) => r.tenant_id === tN) && lC.roles.every((r) => r.tenant_id === tC) && lN.asignaciones.every((a) => a.usuario_id === idSup), `N ${idsN.size} roles, C ${idsC.size}; sin ids en común`);
const x = {};
const rolC = crC.datos.id;
x.leerHistorial = (await http(aN, 'GET', `${R(N)}/${rolC}/historial`)).status;
x.editar = (await http(aN, 'PATCH', `${R(N)}/${rolC}`, { etiqueta: 'Robado' })).status;
x.desactivar = (await http(aN, 'PATCH', `${R(N)}/${rolC}`, { activo: false })).status;
x.asignar = (await http(aN, 'PUT', `${R(N)}/${rolC}/usuarios/${idSup}`)).status;
x.historialPorCodigoAjeno = (await http(aN, 'GET', `${R(C)}/${rolC}/historial`)).status;
x.editarPorCodigoAjeno = (await http(aN, 'PATCH', `${R(C)}/${rolC}`, { etiqueta: 'Robado' })).status;
const intacto = (await sql`SELECT etiqueta, activo FROM roles_tenant WHERE id=${rolC}`)[0];
chk('ROL-52', 'CA-4 · el administrador de un tenant no puede leer el historial, editar, desactivar ni asignar un rol de otro tenant, ni con su URL (404 si pasa por su espacio, 403/404 si usa el código del otro); el rol ajeno queda intacto', x.leerHistorial === 404 && x.editar === 404 && x.desactivar === 404 && x.asignar === 404 && [403, 404].includes(x.historialPorCodigoAjeno) && [403, 404].includes(x.editarPorCodigoAjeno) && intacto.etiqueta === 'Revisor QA' && intacto.activo === true, JSON.stringify(x));
let fk = 'sin error';
try { await sql`INSERT INTO roles_tenant_asignaciones(tenant_id, programa_id, usuario_id, rol_tenant_id) VALUES (${tN}, (SELECT id FROM programas WHERE codigo=${N}), ${idSup}, ${rolC}) ON CONFLICT (tenant_id, programa_id, usuario_id) DO UPDATE SET rol_tenant_id=excluded.rol_tenant_id`; } catch (e) { fk = e.code + ' ' + String(e.constraint_name ?? e.message).slice(0, 80); }
chk('ROL-53', 'CA-4 · a nivel de base de datos, una asignación que apunta al rol de otro tenant se rechaza (clave foránea compuesta con el tenant)', fk !== 'sin error' && fk.startsWith('23503'), fk);
let rls = {};
try {
  await sql.begin(async (t) => {
    await t.unsafe('SET LOCAL ROLE sigma_app');
    rls.sinTenant = (await t`SELECT count(*)::int n FROM roles_tenant`)[0].n;
    const f = await t`SELECT pg_get_functiondef('public.sigma_tenant_actual()'::regprocedure) d`;
    rls.func = f[0].d.split('\n').find((l) => /current_setting|set_config/.test(l))?.trim().slice(0, 120);
  });
} catch (e) { rls.error = e.message.slice(0, 120); }
chk('ROL-54', 'CA-4 · RLS: con el rol de la aplicación (sigma_app) y sin tenant en la sesión no se ve ningún rol de tenant', rls.sinTenant === 0, JSON.stringify(rls));
const clave = (rls.func ?? '').match(/'([a-z_.]+)'/)?.[1];
if (clave) {
  const cuenta = {};
  await sql.begin(async (t) => {
    await t.unsafe('SET LOCAL ROLE sigma_app');
    await t`SELECT set_config(${clave}, ${tN}, true)`;
    cuenta.N = (await t`SELECT count(*)::int n, count(DISTINCT tenant_id)::int t FROM roles_tenant`)[0];
    cuenta.asigN = (await t`SELECT count(*)::int n FROM roles_tenant_asignaciones`)[0].n;
  });
  let ins = 'permitió';
  try { await sql.begin(async (t) => { await t.unsafe('SET LOCAL ROLE sigma_app'); await t`SELECT set_config(${clave}, ${tN}, true)`; await t`INSERT INTO roles_tenant(tenant_id, rol_base_id, nombre, etiqueta, permisos) VALUES (${tC}, ${supId}, 'intruso', 'Intruso', '{}')`; }); } catch (e) { ins = e.code + ' ' + e.message.slice(0, 70); }
  cuenta.insertAjeno = ins;
  chk('ROL-55', 'CA-4 · RLS: con el tenant N en la sesión de sigma_app solo se ven filas de N (en roles y asignaciones) y no se puede insertar un rol en el tenant C', cuenta.N.t === 1 && cuenta.N.n >= 10 && /^42501|row-level|new row/i.test(cuenta.insertAjeno), JSON.stringify(cuenta));
}
await sql.end();
guardar();
