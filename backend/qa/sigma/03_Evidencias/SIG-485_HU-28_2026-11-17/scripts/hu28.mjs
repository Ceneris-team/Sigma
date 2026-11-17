// SIG-485 · QA HU-28 (T04) · API real + base de datos. Datos sintéticos en MINSUR (agentes QA-T04-*).
// Casos derivados de los CA de Jira (SIG-104), no del script de desarrollo.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const psql = (q) => execFileSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-Atc', q], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const psqlErr = (q) => { try { psql(q); return 'SIN ERROR'; } catch (e) { return (String(e.stderr || e.message).split('\n').find((l) => l.includes('ERROR')) || 'ERROR').trim(); } };
const pass = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
const API = 'http://localhost:3001';
const res = [];
const reg = (id, ca, prueba, esperado, obtenido, ok) => {
  res.push({ id, ca, prueba, esperado: String(esperado), obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 260), ok: !!ok });
  console.log(ok ? 'OK  ' : 'FAIL', id, `[${ca}]`, prueba, '→', String(obtenido).replace(/\s+/g, ' ').slice(0, 150));
};
async function login(email) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pass }) });
  return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
}
async function api(m, ruta, ck, cuerpo) {
  const r = await fetch(API + ruta, { method: m, headers: { ...(ck ? { cookie: ck } : {}), ...(cuerpo !== undefined ? { 'content-type': 'application/json' } : {}) }, body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined });
  let json = null; try { json = await r.json(); } catch {}
  return { status: r.status, json };
}
const admin = await login('minsur.admin@local.test'), sup = await login('minsur.higienista@local.test'), smAdmin = await login('sm.admin@local.test');
const B = '/configuracion-espacio/MINSUR/editor-agentes';
const t = Date.now().toString(36).slice(-5);
const versiones = (id) => Number(psql(`select count(*) from agente_definicion_versiones where agente_id='${id}'`));

// ── Línea base: agentes existentes (formulario en código) ────────────────────
const codigo = psql("select id from agentes_monitoreo where clave='qa_sig645_dosimetria'");
const difs = psql(`select count(*) from (select distinct on (agente_id) agente_id, definicion from agente_definicion_versiones order by agente_id, version desc) v join agentes_monitoreo a on a.id=v.agente_id where a.formulario_esquema is null and v.definicion is distinct from definicion_agente_actual(a)`);
reg('CP-01', 'No regresión', 'Agentes de código: su definición vigente no cambió con la migración 0129', '0 diferencias', `${difs} diferencias`, difs === '0');
const motor = psql(`select string_agg(distinct (definicion_agente_actual(a)->>'motor') || ':' || (definicion_agente_actual(a) ? 'formulario')::text, ',') from agentes_monitoreo a where formulario_esquema is null`);
reg('CP-02', 'No regresión', 'Agentes de código siguen en motor formularios-codigo-v1 sin formulario', 'formularios-codigo-v1:false', motor, motor === 'formularios-codigo-v1:false');

// ── CA-4 · Biblioteca global y clonado ───────────────────────────────────────
let r = await api('GET', `${B}/biblioteca`, admin);
const bib = r.json ?? [];
reg('CP-03', 'CA-4', 'La biblioteca global lista el catálogo oficial', '200 y 17 agentes', `${r.status} y ${bib.length}`, r.status === 200 && bib.length === 17);
let validas = 0;
for (const a of bib) { const v = await api('POST', `${B}/validar`, admin, { formulario: a.formulario }); if (v.json?.valido) validas++; }
reg('CP-04', 'CA-4', 'Cada formulario de partida de la biblioteca pasa la validación', '17/17 válidos', `${validas}/17`, validas === 17);
r = await api('POST', `${B}/clonar`, admin, { origen: 'silice', nombre: `QA-T04 Sílice ${t}` });
const clon = r.json;
reg('CP-05', 'CA-4', 'Clonar «Sílice» de la biblioteca', '201 con clave derivada', `${r.status} ${clon?.clave}`, r.status === 201 && clon?.clave === `qa-t04-silice-${t}`);
const filaClon = psql(`select activo||'|'||clonado_de||'|'||tipo_referencia||'|'||meta_puntos_por_dia from agentes_monitoreo where id='${clon.id}'`);
reg('CP-06', 'CA-4', 'La copia guarda origen, tipo y meta del catálogo y queda inactiva', 'false|silice|puesto|5.00', filaClon, filaClon === 'false|silice|puesto|5.00');
const v1 = psql(`select version||'|'||origen||'|'||autor_nombre||'|'||(definicion->>'motor')||'|'||(definicion->'formulario'->'secciones'->2->'campos'->0->>'unidad') from agente_definicion_versiones where agente_id='${clon.id}'`);
reg('CP-07', 'CA-4', 'La copia nace con su versión 1 y el formulario (resultado en mg/m³)', '1|linea_base|Sistema · línea base|formularios-editor-v1|mg/m³', v1, v1 === '1|linea_base|Sistema · línea base|formularios-editor-v1|mg/m³');
r = await api('GET', `${B}/biblioteca`, admin);
const igual = r.json?.length === 17 && JSON.stringify(r.json.find((a) => a.clave === 'silice')?.formulario) === JSON.stringify(bib.find((a) => a.clave === 'silice')?.formulario);
const marca = r.json?.find((a) => a.clave === 'silice')?.enEspacio;
reg('CP-08', 'CA-4', 'Clonar no modifica la biblioteca global (17 agentes, mismo formulario de Sílice)', '17 iguales', `${r.json?.length} agentes, formulario igual=${igual}, «en tu espacio»=${marca}`, igual);
r = await api('POST', `${B}/clonar`, admin, { origen: 'silice', nombre: `QA-T04 Sílice ${t}` });
reg('CP-09', 'CA-4', 'Clonar con un nombre que ya existe', '409', `${r.status} ${r.json?.message}`, r.status === 409);
r = await api('POST', `${B}/clonar`, admin, { origen: 'inventado', nombre: `QA-T04 X ${t}` });
reg('CP-10', 'CA-4', 'Clonar un agente que no está en la biblioteca', '404', `${r.status} ${r.json?.message}`, r.status === 404);
r = await api('POST', `${B}/clonar`, admin, { origen: 'silice', nombre: `QA-T04 Sílice B ${t}`, clave: 'Clave Inválida' });
reg('CP-11', 'CA-4', 'Clonar con clave en formato inválido', '400', `${r.status} ${JSON.stringify(r.json?.message)}`, r.status === 400);

// ── CA-1 · Crear y ajustar ───────────────────────────────────────────────────
r = await api('POST', B, admin, { nombre: `QA-T04 Vibración ${t}`, tipoReferencia: 'fuente', metaPuntosPorDia: 2.5, descripcion: 'Agente creado en QA' });
const nuevo = r.json;
reg('CP-12', 'CA-1', 'Crear un agente desde cero', '201', `${r.status} ${nuevo?.clave}`, r.status === 201);
r = await api('GET', `${B}/${nuevo.id}`, admin);
const det = r.json;
const camposRef = det?.formulario?.secciones?.[0]?.campos?.map((c) => c.clave).join(',');
reg('CP-13', 'CA-1', 'El agente nuevo trae formulario base editable según su referencia (fuente)', 'editable, v1, incluye «fuente»', `editable=${det?.editable} v=${det?.versionActual} ${camposRef}`, det?.editable && det.versionActual === 1 && camposRef.includes('fuente') && !camposRef.includes('trabajador'));
r = await api('POST', B, admin, { nombre: `QA-T04 Vibración ${t}`.toUpperCase(), tipoReferencia: 'fuente', metaPuntosPorDia: 2 });
reg('CP-14', 'CA-1', 'Crear con el mismo nombre en otra capitalización', '409', `${r.status} ${r.json?.message}`, r.status === 409);
for (const [id, cuerpo, desc] of [
  ['CP-15', { nombre: 'Q', tipoReferencia: 'fuente', metaPuntosPorDia: 2 }, 'nombre de 1 carácter'],
  ['CP-16', { nombre: `QA-T04 M ${t}`, tipoReferencia: 'fuente', metaPuntosPorDia: 0 }, 'meta 0'],
  ['CP-17', { nombre: `QA-T04 M ${t}`, tipoReferencia: 'otro', metaPuntosPorDia: 2 }, 'tipo de referencia inexistente'],
  ['CP-18', { nombre: '¡¡¡', tipoReferencia: 'area', metaPuntosPorDia: 2 }, 'nombre sin letras ni números (clave vacía)'],
]) {
  r = await api('POST', B, admin, cuerpo);
  reg(id, 'CA-1', `Crear con ${desc}`, '400', `${r.status} ${JSON.stringify(r.json?.message)}`, r.status === 400);
}

// ── CA-2 · Validación del esquema ────────────────────────────────────────────
const base = () => structuredClone(det.formulario);
const casos = [
  ['clave repetida', (f) => { f.secciones[1].campos[0].clave = f.secciones[0].campos[0].clave; }, 'secciones[1].campos[0].clave'],
  ['clave con mayúsculas y espacios', (f) => { f.secciones[0].campos[0].clave = 'Mi Clave'; }, 'secciones[0].campos[0].clave'],
  ['lista con una opción', (f) => { f.secciones[2].campos[1].opciones = ['Única']; }, 'secciones[2].campos[1].opciones'],
  ['lista con opciones repetidas', (f) => { f.secciones[2].campos[1].opciones = ['Normal', 'NORMAL']; }, 'secciones[2].campos[1].opciones'],
  ['número con mínimo mayor que máximo', (f) => { Object.assign(f.secciones[2].campos[0], { min: 10, max: 1 }); }, 'secciones[2].campos[0].min'],
  ['número con 9 decimales', (f) => { f.secciones[2].campos[0].decimales = 9; }, 'secciones[2].campos[0].decimales'],
  ['sección sin título', (f) => { f.secciones[1].titulo = '   '; }, 'secciones[1].titulo'],
  ['sección sin campos', (f) => { f.secciones[1].campos = []; }, 'secciones[1].campos'],
  ['formulario sin secciones', (f) => { f.secciones = []; }, 'secciones'],
  ['tipo de campo inexistente (firma)', (f) => { f.secciones[0].campos[0].tipo = 'firma'; }, 'secciones[0].campos[0].tipo'],
  ['propiedad no permitida (script)', (f) => { f.secciones[0].campos[0].onload = 'alert(1)'; }, 'secciones[0].campos[0]'],
  ['unidad en un campo de fecha', (f) => { f.secciones[0].campos[0].unidad = 'ppm'; }, 'secciones[0].campos[0].unidad'],
  ['etiqueta vacía', (f) => { f.secciones[0].campos[0].etiqueta = ''; }, 'secciones[0].campos[0].etiqueta'],
  ['versión de esquema 2', (f) => { f.version = 2; }, 'version'],
  ['más de 200 campos', (f) => { for (let s = 0; s < 4; s++) f.secciones.push({ id: `sx${s}`, titulo: `S${s}`, campos: Array.from({ length: 55 }, (_, i) => ({ id: `cx${s}_${i}`, clave: `x_${s}_${i}`, etiqueta: `X${i}`, tipo: 'texto', obligatorio: false })) }); }, 'secciones'],
];
let n = 19;
for (const [desc, mutar, ruta] of casos) {
  const f = base(); mutar(f);
  r = await api('POST', `${B}/validar`, admin, { formulario: f });
  const rutas = (r.json?.errores ?? []).map((e) => e.ruta);
  reg(`CP-${n++}`, 'CA-2', `Validar: ${desc}`, `inválido, error en ${ruta}`, `${r.status} valido=${r.json?.valido} ${rutas.join(' ; ')} «${r.json?.errores?.[0]?.mensaje ?? ''}»`, r.status === 200 && r.json?.valido === false && rutas.includes(ruta));
}
r = await api('POST', `${B}/validar`, admin, { formulario: 'no soy un objeto' });
reg(`CP-${n++}`, 'CA-2', 'Validar algo que no es un objeto', '400', r.status, r.status === 400);
r = await api('POST', `${B}/validar`, admin, { formulario: base() });
reg(`CP-${n++}`, 'CA-2', 'Validar el formulario base', 'válido', `${r.status} valido=${r.json?.valido}`, r.status === 200 && r.json?.valido === true);
const antesInv = versiones(nuevo.id);
const inv = base(); inv.secciones[0].campos[0].clave = 'MAL';
r = await api('POST', `${B}/${nuevo.id}/publicar`, admin, { versionActual: 1, formulario: inv, motivo: 'QA inválido' });
reg(`CP-${n++}`, 'CA-2', 'Publicar un esquema inválido saltándose la pantalla', '422 y ninguna versión nueva', `${r.status} versiones ${antesInv}→${versiones(nuevo.id)}`, r.status === 422 && versiones(nuevo.id) === antesInv);

// ── CA-3 · Publicar como versión nueva sin romper fichas ─────────────────────
const fichaBase = psql("select id from fichas_monitoreo where agente_id=(select id from agentes_monitoreo where clave='qa_sig645_dosimetria') order by created_at limit 1");
const crearFicha = (agente) => psql(`WITH f AS (SELECT * FROM fichas_monitoreo WHERE id='${fichaBase}') INSERT INTO fichas_monitoreo SELECT (jsonb_populate_record(NULL::fichas_monitoreo, to_jsonb(f) - 'agente_version_id' - 'agente_definicion' || jsonb_build_object('id', gen_random_uuid(), 'agente_id', '${agente}', 'observaciones', 'QA-T04 SIG-485'))).* FROM f RETURNING id`).split('\n')[0];
const huella = (id) => psql(`select (agente_definicion->>'version')||'|'||md5((agente_definicion->'formulario')::text)||'|'||updated_at from fichas_monitoreo where id='${id}'`);
const fichaV1 = crearFicha(nuevo.id);
const h1 = huella(fichaV1);
reg(`CP-${n++}`, 'CA-3', 'Una ficha creada antes de publicar queda con la versión 1 y su formulario', 'versión 1', h1, h1.startsWith('1|'));
const P = `${B}/${nuevo.id}/publicar`;
r = await api('POST', P, admin, { versionActual: 1, formulario: base(), motivo: 'QA' });
reg(`CP-${n++}`, 'CA-3', 'Publicar sin cambios', '400', `${r.status} ${r.json?.message}`, r.status === 400);
const f2 = base();
f2.secciones[2].campos.splice(1, 0, { id: 'c_aceleracion', clave: 'aceleracion', etiqueta: 'Aceleración equivalente', tipo: 'numero', obligatorio: true, unidad: 'm/s²', min: 0, decimales: 3, ayuda: 'Valor A(8)' });
r = await api('POST', P, admin, { versionActual: 1, formulario: f2, motivo: '   ' });
reg(`CP-${n++}`, 'CA-3', 'Publicar con motivo en blanco', '400', `${r.status} ${r.json?.message}`, r.status === 400);
r = await api('POST', P, admin, { versionActual: 1, formulario: f2, motivo: 'Agrega aceleración equivalente A(8)' });
reg(`CP-${n++}`, 'CA-3', 'Publicar el formulario ajustado como versión 2', '201 versión 2 con autor', `${r.status} v${r.json?.version} ${r.json?.autor}`, r.status === 201 && r.json?.version === 2 && r.json?.autor === 'Mario Administrador');
reg(`CP-${n++}`, 'CA-3', 'La ficha previa no cambió tras publicar v2', h1, huella(fichaV1), huella(fichaV1) === h1);
const fichaV2 = crearFicha(nuevo.id);
const h2 = psql(`select (agente_definicion->>'version')||'|'||(agente_definicion->'formulario'->'secciones'->2->'campos'->1->>'clave') from fichas_monitoreo where id='${fichaV2}'`);
reg(`CP-${n++}`, 'CA-3', 'Una ficha nueva toma la versión 2 con el campo agregado', '2|aceleracion', h2, h2 === '2|aceleracion');
r = await api('POST', P, admin, { versionActual: 1, formulario: base(), motivo: 'QA versión vieja' });
reg(`CP-${n++}`, 'CA-3', 'Publicar con la versión esperada desactualizada', '409', `${r.status} ${r.json?.message}`, r.status === 409);
const f3 = structuredClone(f2); f3.secciones.reverse();
const f3b = structuredClone(f2); f3b.secciones[0].titulo = 'Datos del punto';
const [ra, rb] = await Promise.all([
  api('POST', P, admin, { versionActual: 2, formulario: f3, motivo: 'Concurrente A' }),
  api('POST', P, admin, { versionActual: 2, formulario: f3b, motivo: 'Concurrente B' }),
]);
const dup = psql(`select count(*) from agente_definicion_versiones where agente_id='${nuevo.id}' and version=3`);
reg(`CP-${n++}`, 'CA-3', 'Dos publicaciones simultáneas sobre la misma versión', 'una 201 y otra 409, una sola v3', `${[ra.status, rb.status].sort()} v3=${dup}`, [ra.status, rb.status].sort().join() === '201,409' && dup === '1');
reg(`CP-${n++}`, 'CA-3', 'Las dos fichas siguen con su versión tras publicar v3', 'v1 y v2 sin cambios', `${huella(fichaV1).split('|')[0]} y ${psql(`select agente_definicion->>'version' from fichas_monitoreo where id='${fichaV2}'`)}`, huella(fichaV1) === h1 && psql(`select agente_definicion->>'version' from fichas_monitoreo where id='${fichaV2}'`) === '2');
const histo = await api('GET', `/configuracion-espacio/MINSUR/agentes/${nuevo.id}/versiones`, admin);
const vs = (histo.json?.versiones ?? []).map((v) => `v${v.version}:${v.fichas}`).join(' ');
reg(`CP-${n++}`, 'CA-3', 'El historial (HU-26) muestra v3, v2 y v1 con sus fichas', 'v3:0 v2:1 v1:1', vs, vs === 'v3:0 v2:1 v1:1');
const verId = psql(`select id from agente_definicion_versiones where agente_id='${nuevo.id}' and version=2`);
const eUpd = psqlErr(`UPDATE agente_definicion_versiones SET definicion=definicion||'{"x":1}' WHERE id='${verId}'`);
reg(`CP-${n++}`, 'CA-3', 'La BD impide editar una versión publicada', 'error de inmutabilidad', eUpd, /inmutable/.test(eUpd));
const eFicha = psqlErr(`UPDATE fichas_monitoreo SET agente_definicion=agente_definicion||'{"formulario":{}}' WHERE id='${fichaV1}'`);
reg(`CP-${n++}`, 'CA-3', 'La BD impide cambiar el formulario guardado en una ficha', 'error', eFicha, /conserva su agente/.test(eFicha));
const eDirecto = psqlErr(`UPDATE agentes_monitoreo SET formulario_esquema='{"version":1,"secciones":[]}' WHERE id='${nuevo.id}'`);
reg(`CP-${n++}`, 'CA-3', 'La BD impide cambiar el formulario sin publicar', 'error de publicación', eDirecto, /publicar una nueva versión/.test(eDirecto));
const vig = (await api('GET', `${B}/${nuevo.id}`, admin)).json?.versionActual;
r = await api('POST', `/configuracion-espacio/MINSUR/agentes/${nuevo.id}/versiones`, admin, { versionActual: vig, descripcion: 'Descripción ajustada en QA', metaPuntosPorDia: 3, motivo: 'QA desde Versiones de agentes' });
const tras26 = psql(`select (definicion->>'motor')||'|'||jsonb_array_length(definicion->'formulario'->'secciones')||'|'||(definicion->>'descripcion') from agente_definicion_versiones where agente_id='${nuevo.id}' order by version desc limit 1`);
reg(`CP-${n++}`, 'CA-3', 'Publicar desde «Versiones de agentes» (HU-26) conserva el formulario', 'editor-v1, 3 secciones, descripción nueva', `${r.status} ${tras26}`, r.status === 201 && tras26 === 'formularios-editor-v1|3|Descripción ajustada en QA');

// ── Permisos y aislamiento ───────────────────────────────────────────────────
const rutas = [['GET', B], ['GET', `${B}/biblioteca`], ['GET', `${B}/${nuevo.id}`], ['POST', `${B}/validar`, { formulario: base() }], ['POST', B, { nombre: 'QA-T04 Sup', tipoReferencia: 'area', metaPuntosPorDia: 1 }], ['POST', `${B}/clonar`, { origen: 'silice', nombre: 'QA-T04 Sup' }], ['POST', P, { versionActual: 4, formulario: f2, motivo: 'x' }]];
const estados = async (ck) => { const o = []; for (const [m, u, c] of rutas) o.push((await api(m, u, ck, c)).status); return o; };
let e = await estados(sup);
reg(`CP-${n++}`, 'Seguridad', 'Supervisor en los 7 endpoints', '403 en todos', e.join(','), e.every((s) => s === 403));
e = await estados(smAdmin);
reg(`CP-${n++}`, 'Seguridad', 'Administrador de San Martín sobre el espacio MINSUR', '403 en todos', e.join(','), e.every((s) => s === 403));
e = await estados(null);
reg(`CP-${n++}`, 'Seguridad', 'Sin sesión', '401 en todos', e.join(','), e.every((s) => s === 401));
r = await api('GET', `/configuracion-espacio/SM/editor-agentes/${nuevo.id}`, smAdmin);
const r2 = await api('POST', `/configuracion-espacio/SM/editor-agentes/${nuevo.id}/publicar`, smAdmin, { versionActual: 4, formulario: f2, motivo: 'cruce' });
reg(`CP-${n++}`, 'Seguridad', 'Admin de SM usa su propio espacio con el id de un agente de MINSUR', '404 al leer y al publicar', `${r.status} / ${r2.status}`, r.status === 404 && r2.status === 404);
r = await api('GET', `${B}/no-es-uuid`, admin);
reg(`CP-${n++}`, 'Seguridad', 'Id de agente que no es UUID', '400', r.status, r.status === 400);
const xss = base(); xss.secciones[0].campos[0].etiqueta = '<img src=x onerror=alert(1)>'; xss.secciones[0].titulo = '<script>alert(1)</script>';
r = await api('POST', `${B}/validar`, admin, { formulario: xss });
reg(`CP-${n++}`, 'Seguridad', 'Etiquetas con HTML se aceptan como texto (se escapan en pantalla, ver UI)', 'válido como texto', `${r.status} valido=${r.json?.valido}`, r.status === 200 && r.json?.valido === true);

// ── Protección de agentes de código y de campo ───────────────────────────────
r = await api('GET', `${B}/${codigo}`, admin);
reg(`CP-${n++}`, 'No regresión', 'Un agente de código se abre en solo lectura', 'editable=false, sin formulario', `${r.status} editable=${r.json?.editable} formulario=${r.json?.formulario}`, r.status === 200 && r.json?.editable === false && r.json?.formulario === null);
const vc = versiones(codigo);
r = await api('POST', `${B}/${codigo}/publicar`, admin, { versionActual: vc, formulario: f2, motivo: 'convertir' });
reg(`CP-${n++}`, 'No regresión', 'No se puede publicar un formulario diseñado en un agente de código', '422 y sin versión nueva', `${r.status} versiones ${vc}→${versiones(codigo)}`, r.status === 422 && versiones(codigo) === vc);
const eConv = psqlErr(`BEGIN; SELECT set_config('sigma.publicando_agente','${codigo}',true); UPDATE agentes_monitoreo SET formulario_esquema='{"version":1}' WHERE id='${codigo}'; ROLLBACK;`);
reg(`CP-${n++}`, 'No regresión', 'La BD impide convertir un agente de código aunque se simule la publicación', 'error de motor', eConv, /motor de formulario/.test(eConv));
r = await api('PUT', '/configuracion-espacio/MINSUR/agentes', admin, { agentes: [{ clave: nuevo.clave, activo: true }] });
reg(`CP-${n++}`, 'No regresión', 'Activar en campo un agente diseñado', '422 con explicación', `${r.status} ${r.json?.message}`, r.status === 422);
r = await api('PUT', '/configuracion-espacio/MINSUR/agentes', admin, { agentes: [{ clave: 'qa_sig645_dosimetria', activo: true }] });
reg(`CP-${n++}`, 'No regresión', 'Guardar un agente de código activo sigue funcionando', '200', r.status, r.status === 200);
const lista = (await api('GET', '/configuracion-espacio/MINSUR/agentes', admin)).json ?? [];
const enCampo = lista.find((a) => a.clave === nuevo.clave);
reg(`CP-${n++}`, 'No regresión', 'El agente diseñado figura inactivo en el catálogo del espacio', 'activo=false', `activo=${enCampo?.activo}`, enCampo && enCampo.activo === false);

const ok = res.filter((x) => x.ok).length;
console.log(`\n${ok}/${res.length} OK`);
writeFileSync('EV-HU28-01_api_bd.json', JSON.stringify({ fecha: new Date().toISOString(), agente: nuevo, clon, ok, total: res.length, res }, null, 2));
writeFileSync('EV-HU28-01_api_bd.txt', res.map((x) => `${x.ok ? 'OK  ' : 'FALLA'} ${x.id} [${x.ca}] ${x.prueba}\n      esperado: ${x.esperado}\n      obtenido: ${x.obtenido}`).join('\n') + `\n\n${ok}/${res.length} OK\n`);
