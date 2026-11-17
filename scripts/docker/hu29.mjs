/** HU-29: integración real, solo contra la composición demo y sus datos ficticios. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';

const project = process.env.HU29_COMPOSE_PROJECT || 'sigma-local';
assert.ok(['sigma-local', 'sigma-hu29'].includes(project), 'Solo se permite la composición ficticia de pruebas');
const base = `http://127.0.0.1:${process.env.SIGMA_WEB_PORT || '3000'}/api`;
const directory = path.resolve(process.env.HT30_REPORT_DIR || '.artifacts/hu29');
mkdirSync(directory, { recursive: true });
const compose = args => execFileSync('docker', ['compose', '-p', project, ...args], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
assert.equal(compose(['exec', '-T', 'backend', 'node', '-p', 'process.env.SIGMA_LOCAL_DEMO']), 'true');
const password = compose(['exec', '-T', 'backend', 'node', '-e', "process.stdout.write(require('fs').readFileSync('/run/sigma-secrets/demo-password','utf8').trim())"]);
const db = query => compose(['exec', '-T', 'postgres', 'psql', '-U', 'sigma', '-d', 'sigma_local', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', query]);
const checks = [];
async function check(name, fn) { await fn(); checks.push({ name, passed: true }); console.log(`APROBADO: ${name}`); }
async function request(route, cookie, body, method = 'GET') {
  return fetch(`${base}${route}`, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
}
async function json(route, cookie, body, method = 'GET') {
  const r = await request(route, cookie, body, method);
  assert.ok(r.ok, `${method} ${route}: HTTP ${r.status}: ${await r.clone().text()}`);
  return r.json();
}
async function login(email) {
  const r = await request('/auth/login', '', { email, password }, 'POST');
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
}
const q = (tipo, agenteId) => `?tipo=${tipo}${agenteId ? `&agenteId=${agenteId}` : ''}`;
const get = (cookie, tipo = 'informe', agenteId = '') => json(`/plantillas-entregables/SM${q(tipo, agenteId)}`, cookie);
const save = (cookie, tipo, agenteId, ajustes, revision) => json('/plantillas-entregables/SM', cookie, { tipo, ...(agenteId ? { agenteId } : {}), ajustes, revision }, 'PUT');
const hash = buffer => createHash('sha256').update(buffer).digest('hex');
const sourceFiles = [
  '.github/workflows/containers.yml', 'backend/drizzle/0121b_plantillas_entregables.sql',
  'backend/src/modules/plantillas-entregables/plantilla.model.ts',
  'backend/src/modules/plantillas-entregables/plantillas-entregables.service.ts',
  'backend/src/modules/plantillas-entregables/plantillas-entregables.controller.ts',
  'backend/src/modules/plantillas-entregables/entregable-pdf.service.ts',
  'backend/src/modules/informes/informes.service.ts',
  'backend/src/modules/cadenas-custodia/cadenas-custodia.service.ts',
  'backend/src/db/schema/plantillas-entregables.ts', 'backend/src/db/schema/monitoreo.ts',
  'frontend/components/espacios/panel/PlantillasEntregablesPanel.tsx',
  'frontend/components/espacios/panel/VistaPreviaPdf.tsx',
  'frontend/modules/espacios/plantillas-api.ts', 'scripts/docker/hu29.mjs',
];
// El analizador se alimenta por stdin para no exponer datos ni depender de un lector del host.
function pdfText(buffer) {
  const result = execFileSync('docker', ['compose', '-p', project, 'exec', '-T', 'backend', 'node', '-e', "let s='';process.stdin.on('data',c=>s+=c);process.stdin.on('end',async()=>{const p=await require('pdf-parse/lib/pdf-parse.js')(new Uint8Array(Buffer.from(s,'base64')));process.stdout.write(JSON.stringify({text:p.text,pages:p.numpages}));});"], { encoding: 'utf8', input: buffer.toString('base64') });
  return JSON.parse(result);
}
try {
  const sm = await login('sm@local.sigma.test');
  const cv = await login('cv@local.sigma.test');
  const fixture = JSON.parse(db(`SELECT row_to_json(x) FROM (SELECT p.id AS proyecto, p.programa_id AS programa, a.id AS agente FROM proyectos p JOIN agentes_monitoreo a ON a.programa_id=p.programa_id WHERE p.codigo='SM-LOCAL-0001' ORDER BY a.nombre LIMIT 1) x`));
  const otherAgent = db(`SELECT a.id FROM agentes_monitoreo a JOIN programas p ON p.id=a.programa_id WHERE p.codigo='CV' ORDER BY a.nombre LIMIT 1`);
  const { proyecto, programa, agente } = fixture;
  const admin = db("SELECT id FROM usuarios WHERE email='sm@local.sigma.test'");
  db(`INSERT INTO usuarios (rol_id,nombres,apellidos,email,password_hash,programa_id) SELECT r.id,'Lector','HU29','hu29-lector@local.sigma.test',u.password_hash,u.programa_id FROM usuarios u CROSS JOIN roles r WHERE u.email='sm@local.sigma.test' AND r.nombre='lider_proyecto' ON CONFLICT(email) DO NOTHING`);
  const reader = await login('hu29-lector@local.sigma.test');
  await check('Rol sin administración no puede leer, editar ni previsualizar plantillas', async () => {
    for (const [route, body, method] of [['/plantillas-entregables/SM?tipo=informe', undefined, 'GET'], ['/plantillas-entregables/SM', { tipo: 'informe', ajustes: {}, revision: 'base-0:agente-0' }, 'PUT'], ['/plantillas-entregables/SM/vista-previa', { tipo: 'informe', ajustes: {} }, 'POST']]) assert.equal((await request(route, reader, body, method)).status, 403);
  });
  await check('API sin sesión rechazada', async () => assert.equal((await request('/plantillas-entregables/SM?tipo=informe')).status, 401));
  await check('Administrador de otro tenant rechazado incluso con cabecera falsificada', async () => {
    const r = await fetch(`${base}/plantillas-entregables/SM?tipo=informe`, { headers: { Cookie: cv, 'X-Programa': 'SM' } });
    assert.equal(r.status, 403);
  });
  await check('Agente de otro tenant no puede configurar ni previsualizar', async () => {
    assert.equal((await request(`/plantillas-entregables/SM?tipo=informe&agenteId=${otherAgent}`, sm)).status, 404);
    assert.equal((await request('/plantillas-entregables/SM/vista-previa', sm, { tipo: 'cadena', agenteId: otherAgent, ajustes: {} }, 'POST')).status, 404);
  });
  await check('Validación rechaza orden incompleto, tipo desconocido e intento de asignar tenant', async () => {
    for (const body of [{ tipo: 'informe', ajustes: { orden: ['legal'] } }, { tipo: 'otro', ajustes: {} }, { tipo: 'cadena', tenantId: programa, ajustes: {} }]) {
      assert.equal((await request('/plantillas-entregables/SM/vista-previa', sm, body, 'POST')).status, 400);
    }
  });

  const orden = ['legal', 'proyecto', 'resumen', 'resultados', 'sustento', 'firmas'];
  const marker = randomUUID().slice(0, 8);
  let baseState = await get(sm);
  baseState = await save(sm, 'informe', '', { titulo: `Informe cliente ${marker}`, textoLegal: 'Texto legal anterior', omitirVacios: true, orden }, baseState.resuelta.revision);
  let agentState = await get(sm, 'informe', agente);
  agentState = await save(sm, 'informe', agente, { secciones: { resultados: { titulo: 'Mediciones por agente' } } }, agentState.resuelta.revision);
  await check('CA1: herencia de título, texto legal y orden con ajuste propio por agente', async () => {
    assert.equal(agentState.resuelta.configuracion.titulo, `Informe cliente ${marker}`);
    assert.equal(agentState.resuelta.configuracion.secciones.resultados.titulo, 'Mediciones por agente');
    assert.deepEqual(agentState.resuelta.configuracion.orden, orden);
  });
  await check('CA2 y CA4: vista previa no guarda revisiones; omite vacíos y conserva cero y No', async () => {
    const before = await json(`/plantillas-entregables/SM/historial${q('informe', agente)}`, sm);
    const r = await request('/plantillas-entregables/SM/vista-previa', sm, { tipo: 'informe', agenteId: agente, ajustes: agentState.ajustes }, 'POST');
    assert.equal(r.status, 201);
    const buffer = Buffer.from(await r.arrayBuffer());
    const { text } = pdfText(buffer);
    assert.ok(text.includes('DATOS FICTICIOS'));
    assert.ok(text.includes('Alertas: 0') && text.includes('Revisión pendiente: No'));
    assert.ok(!text.includes('Contacto opcional') && !text.includes('Archivo adicional'));
    writeFileSync(path.join(directory, 'HU29_vista_previa.pdf'), buffer);
    const after = await json(`/plantillas-entregables/SM/historial${q('informe', agente)}`, sm);
    assert.equal(after.length, before.length);
    const r2 = await request('/plantillas-entregables/SM/vista-previa', sm, { tipo: 'informe', agenteId: agente, ajustes: { ...agentState.ajustes, omitirVacios: false } }, 'POST');
    assert.ok(pdfText(Buffer.from(await r2.arrayBuffer())).text.includes('Contacto opcional: Sin registrar'));
  });
  await check('Conflicto de edición y concurrencia: una revisión gana y la otra devuelve 409', async () => {
    const revision = baseState.resuelta.revision;
    const bodies = [1, 2].map(n => ({ tipo: 'informe', ajustes: { ...baseState.ajustes, textoLegal: `Texto legal carrera ${n}` }, revision }));
    const replies = await Promise.all(bodies.map(b => request('/plantillas-entregables/SM', sm, b, 'PUT')));
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
    baseState = await get(sm);
    baseState = await save(sm, 'informe', '', { ...baseState.ajustes, textoLegal: 'Texto legal anterior' }, baseState.resuelta.revision);
    assert.equal((await request('/plantillas-entregables/SM', sm, { tipo: 'informe', agenteId: agente, ajustes: {}, revision: agentState.resuelta.revision }, 'PUT')).status, 409);
    agentState = await get(sm, 'informe', agente);
  });
  // Datos de campo ficticios, aislados en la composición demo verificada arriba.
  db(`INSERT INTO fichas_monitoreo (tenant_id, proyecto_id, agente_id, fecha_campo, hora_inicio, hora_fin, unidad, estado, nombre_evaluado, valor_twa, creado_por) VALUES ('${programa}', '${proyecto}', '${agente}', '2026-11-10', '08:00', '09:00', 'mg/m3', 'completa', 'Evaluado ficticio HU29', 0, '${admin}')`);
  const informe = await json('/informes/generar', sm, { proyectoId: proyecto, agenteId: agente }, 'POST');
  const initialPdf = Buffer.from(await (await request(`/informes/version/${informe.versionId}/descargar`, sm)).arrayBuffer());
  const initialMeta = await json(`/informes/version/${informe.versionId}`, sm);
  await check('CA3: informe emitido conserva snapshot, versión visible y metadatos', async () => {
    assert.equal(initialMeta.plantillaSnapshot.revision, agentState.resuelta.revision);
    const { text } = pdfText(initialPdf);
    assert.ok(text.includes('Texto legal anterior') && text.includes('Mediciones por agente'));
    assert.ok(!text.includes('Fuente de exposición: —'), 'Un marcador de ausencia del payload antiguo no debe reaparecer como dato');
    assert.ok(text.includes(`base v${baseState.resuelta.versionBase}`));
    writeFileSync(path.join(directory, 'HU29_informe_emitido.pdf'), initialPdf);
  });
  await check('Editar la base actualiza herencia pero no cambia el PDF ya emitido', async () => {
    await save(sm, 'informe', '', { ...baseState.ajustes, textoLegal: 'Texto legal nuevo' }, baseState.resuelta.revision);
    assert.equal((await get(sm, 'informe', agente)).resuelta.configuracion.textoLegal, 'Texto legal nuevo');
    const old = Buffer.from(await (await request(`/informes/version/${informe.versionId}/descargar`, sm)).arrayBuffer());
    assert.equal(hash(old), hash(initialPdf));
    const nuevo = await json('/informes/generar', sm, { proyectoId: proyecto, agenteId: agente }, 'POST');
    const meta = await json(`/informes/version/${nuevo.versionId}`, sm);
    assert.notEqual(nuevo.archivoNombre, informe.archivoNombre);
    assert.equal(meta.plantillaSnapshot.configuracion.textoLegal, 'Texto legal nuevo');
  });
  await check('Compatibilidad: al regenerar un informe histórico se fija el formato inicial v0', async () => {
    const legacy = db(`INSERT INTO informes (tenant_id,proyecto_id,tipo_informe,titulo,periodo_inicio,periodo_fin,estado,version_actual,generado_por) SELECT tenant_id,proyecto_id,tipo_informe,titulo || ' (historico-${marker})',periodo_inicio,periodo_fin,'en_revision',1,generado_por FROM informes WHERE id='${informe.informeId}' RETURNING id`);
    const legacyVersion = db(`INSERT INTO informe_versiones (tenant_id,informe_id,numero_version,archivo_url,archivo_nombre,formato,estado,generado_por) VALUES ('${programa}','${legacy}',1,'/uploads/informes/hu29-historico-${marker}.pdf','hu29-historico-${marker}.pdf','pdf','borrador','${admin}') RETURNING id`);
    const r = await request(`/informes/version/${legacyVersion}/descargar`, sm);
    assert.equal(r.status, 200);
    const buffer = Buffer.from(await r.arrayBuffer());
    assert.ok(pdfText(buffer).text.includes('base v0 | agente v0'));
    const meta = await json(`/informes/version/${legacyVersion}`, sm);
    assert.equal(meta.plantillaSnapshot.versionBase, 0);
    assert.equal(meta.plantillaSnapshot.baseId, null);
    const next = Buffer.from(await (await request(`/informes/version/${legacyVersion}/descargar`, sm)).arrayBuffer());
    assert.equal(hash(buffer), hash(next));
  });
  let chainState = await get(sm, 'cadena');
  chainState = await save(sm, 'cadena', '', { titulo: `Cadena minera ${marker}`, textoLegal: 'Custodia ficticia', omitirVacios: true, orden }, chainState.resuelta.revision);
  const cadena = await json('/cadenas-custodia/generar', sm, { proyectoId: proyecto, agenteId: agente, periodoInicio: '2026-11-10', periodoFin: '2026-11-10' }, 'POST');
  await check('CA1 y CA3: cadena real usa plantilla heredada y registra su versión', async () => {
    assert.equal(cadena.plantillaSnapshot.versionBase, chainState.resuelta.versionBase);
    const r = await request(`/cadenas-custodia/${cadena.id}/descargar`, sm);
    assert.equal(r.status, 200);
    const buffer = Buffer.from(await r.arrayBuffer());
    assert.ok(pdfText(buffer).text.includes('Custodia ficticia'));
    writeFileSync(path.join(directory, 'HU29_cadena_emitida.pdf'), buffer);
  });
  await check('Descarga y metadatos de documentos ajenos devuelven 404', async () => {
    for (const route of [`/informes/version/${informe.versionId}`, `/informes/version/${informe.versionId}/descargar`, `/cadenas-custodia/${cadena.id}/descargar`]) assert.equal((await request(route, cv)).status, 404);
  });
  await check('Base de datos impide modificar revisiones y snapshots emitidos', async () => {
    assert.throws(() => db(`UPDATE plantillas_entregables SET ajustes='{}'::jsonb WHERE id='${baseState.resuelta.baseId}'`));
    assert.throws(() => db(`UPDATE informe_versiones SET plantilla_snapshot='{}'::jsonb WHERE id='${informe.versionId}'`));
    assert.throws(() => db(`UPDATE cadenas_custodia SET plantilla_snapshot=NULL WHERE id='${cadena.id}'`));
    assert.throws(() => db(`INSERT INTO plantillas_entregables (tenant_id,programa_id,agente_id,ambito,tipo,version,ajustes,creado_por) VALUES ('${programa}','${programa}','${otherAgent}','${otherAgent}','informe',999,'{}','${admin}')`));
  });
  await check('Restablecer ajustes recupera herencia sin borrar el historial', async () => {
    const current = await get(sm, 'informe', agente);
    const reset = await save(sm, 'informe', agente, {}, current.resuelta.revision);
    assert.deepEqual(reset.ajustes, {});
    assert.equal(reset.resuelta.configuracion.secciones.resultados.titulo, reset.heredada.secciones.resultados.titulo);
    assert.ok((await json(`/plantillas-entregables/SM/historial${q('informe', agente)}`, sm)).length >= 2);
  });
  writeFileSync(path.join(directory, 'hu29-integracion.json'), JSON.stringify({ task: 'HU-29 / SIG-105', checkedAt: new Date().toISOString(), passed: true, checks, documents: { informeVersionId: informe.versionId, cadenaId: cadena.id, originalInformeSha256: hash(initialPdf) }, fixtures: 'Exclusivamente datos ficticios de Docker Compose', gitHead: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), execution: process.env.GITHUB_ACTIONS ? 'GitHub Actions' : 'Docker Desktop local', runUrl: process.env.GITHUB_ACTIONS ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null, workingTreeHasChanges: !!execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(), sourceFiles: sourceFiles.map(file => ({ file, sha256: hash(readFileSync(file)) })) }, null, 2));
} catch (error) {
  writeFileSync(path.join(directory, 'hu29-integracion.json'), JSON.stringify({ task: 'HU-29', checkedAt: new Date().toISOString(), passed: false, checks, error: error instanceof Error ? error.message : 'Error de prueba' }, null, 2));
  console.error(error instanceof Error ? error.message : 'Falló la integración HU29');
  process.exitCode = 1;
}
