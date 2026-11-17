// SIG-341 · HU-26 · versión de agente por ficha. API real + base + exportaciones. Agente «Dosimetría» de MINSUR (8 fichas sintéticas QA-SIG645).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire('C:/Proyectos/Sigma/backend/package.json');
const ExcelJS = require('exceljs');
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const psql = (q) => execFileSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-Atc', q], { encoding: 'utf8' }).trim();
const pass = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
const API = 'http://localhost:3001';
mkdirSync('descargas', { recursive: true });
const res = [];
const reg = (id, prueba, esperado, obtenido, ok) => res.push({ id, prueba, esperado: String(esperado), obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 300), ok: !!ok });
async function login(email) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pass }) });
  return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
}
async function api(m, ruta, ck, cuerpo) {
  const r = await fetch(API + ruta, { method: m, headers: { ...(ck ? { cookie: ck } : {}), ...(cuerpo ? { 'content-type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const buf = Buffer.from(await r.arrayBuffer()); let json = null; try { json = JSON.parse(buf.toString('utf8')); } catch {}
  return { status: r.status, json, buf };
}
const agente = psql("select id from agentes_monitoreo where clave='qa_sig645_dosimetria'");
const fichas = psql(`select string_agg(id::text, ',' order by created_at) from fichas_monitoreo where agente_id='${agente}'`).split(',');
const huella = () => psql(`select md5(string_agg(id||'|'||agente_version_id||'|'||agente_definicion::text||'|'||updated_at::text, ';' order by id)) from fichas_monitoreo where agente_id='${agente}'`);
const admin = await login('minsur.admin@local.test'), sup = await login('minsur.higienista@local.test'), smAdmin = await login('sm.admin@local.test');
const R = `/configuracion-espacio/MINSUR/agentes/${agente}/versiones`;

// exportación de una ficha vieja: hoja oculta del Excel y adjunto del PDF
// Las exportaciones por HTTP exigen un preset de ficha de Cerro Verde que la base local no tiene (422).
// Se usa la MISMA función del backend compilado que las anota, con la definición guardada en la ficha.
const { conservarDefinicionEnArchivo } = require('C:/Proyectos/Sigma/backend/dist/src/modules/monitoreo/version-agente-export.service.js');
const { PDFDocument } = require('pdf-lib');
async function exportar(etq) {
  const f = fichas[0];
  const def = JSON.parse(psql(`select agente_definicion::text from fichas_monitoreo where id='${f}'`));
  const wb0 = new ExcelJS.Workbook(); wb0.addWorksheet('Cadena oficial').addRow(['QA']);
  const xlsx = await conservarDefinicionEnArchivo(Buffer.from(await wb0.xlsx.writeBuffer()), 'ficha.xlsx', def);
  const pdf0 = await PDFDocument.create(); pdf0.addPage();
  const pdf = await conservarDefinicionEnArchivo(Buffer.from(await pdf0.save()), 'ficha.pdf', def);
  writeFileSync(`descargas/ficha-${etq}.xlsx`, xlsx); writeFileSync(`descargas/ficha-${etq}.pdf`, pdf);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(xlsx); const ws = wb.getWorksheet('Definición del agente');
  const filas = []; ws?.eachRow((r) => filas.push(r.values.slice(1).map(String)));
  const kw = (await PDFDocument.load(pdf)).getKeywords() || '';
  return { versionGuardadaEnLaFicha: def.version, hoja: ws ? { estado: ws.state, version: filas[0]?.[1], descripcion: (filas.find((r) => r[0] === 'descripcion') || [])[1] } : null, pdfPalabrasClave: kw, hojaOficialIntacta: !!wb.getWorksheet('Cadena oficial') };
}
const antesH = huella();
const exp1 = await exportar('antes');
reg('X1', 'exportar una ficha antes de publicar: el Excel lleva la hoja oculta con la definición', 'hoja oculta «Definición del agente» con Versión 1; PDF con «SIGMA agente v1» y el JSON adjunto; la hoja oficial intacta', JSON.stringify(exp1), exp1.hoja?.version === 'Versión 1' && exp1.hoja?.estado === 'veryHidden' && /SIGMA agente v1/.test(exp1.pdfPalabrasClave) && exp1.hojaOficialIntacta);

// CA-3 historial
let h = await api('GET', R, admin);
const v1 = h.json?.versiones?.find((v) => v.version === 1);
reg('H1', 'CA-3: historial de versiones del agente (antes de publicar)', 'v1 con autor «Sistema · línea base», fecha, motivo, origen y 8 fichas', `${h.status}; versiones=${h.json?.versiones?.length}; v1: autor=${v1?.autor}; fecha=${v1?.fecha}; origen=${v1?.origen}; fichas=${v1?.fichas}`, h.status === 200 && v1 && v1.autor && v1.fecha && v1.fichas === fichas.length);
const vigente = Math.max(...h.json.versiones.map((v) => v.version));
const descOriginal = h.json.agente.descripcion ?? '';
const descV1 = String(JSON.parse(psql(`select definicion::text from agente_definicion_versiones where agente_id='${agente}' and version=1`)).descripcion ?? null);
const metaOriginal = Number(h.json.agente.metaPuntosPorDia);

// errores y permisos
const base = { versionActual: vigente, descripcion: descOriginal + ' · QA SIG-341', metaPuntosPorDia: metaOriginal, motivo: 'QA SIG-341: prueba de publicación' };
const casos = [
  ['E1', 'motivo vacío', { ...base, motivo: '   ' }, admin, R, [400]],
  ['E2', 'sin cambios respecto a lo vigente', { ...base, descripcion: descOriginal }, admin, R, [400]],
  ['E3', 'meta de puntos 0', { ...base, metaPuntosPorDia: 0 }, admin, R, [400]],
  ['E4', 'descripción de más de 4000 caracteres', { ...base, descripcion: 'x'.repeat(4001) }, admin, R, [400]],
  ['E5', 'versión esperada desactualizada', { ...base, versionActual: vigente + 5 }, admin, R, [409]],
  ['E6', 'agente que no existe', base, admin, `/configuracion-espacio/MINSUR/agentes/00000000-0000-4000-8000-000000000000/versiones`, [404]],
  ['E7', 'id que no es UUID', base, admin, `/configuracion-espacio/MINSUR/agentes/no-uuid/versiones`, [400]],
  ['E8', 'supervisor (no administra el espacio)', base, sup, R, [403, 404]],
  ['E9', 'administrador de OTRO espacio (SM) sobre el agente de MINSUR', base, smAdmin, R, [403, 404]],
  ['E10', 'sin sesión', base, '', R, [401]],
];
for (const [id, prueba, cuerpo, ck, ruta, esp] of casos) {
  const r = await api('POST', ruta, ck, cuerpo);
  reg(id, `error: ${prueba}`, esp.join(' o '), `${r.status} ${JSON.stringify(r.json?.message ?? '').slice(0, 110)}`, esp.includes(r.status));
}
const hs = await api('GET', R, sup);
reg('E11', 'el supervisor tampoco ve el historial de versiones (administración del espacio)', '403 o 404', hs.status, [403, 404].includes(hs.status));
reg('N0', 'los intentos fallidos no cambiaron nada', 'misma huella de las 8 fichas y mismas versiones', `${huella() === antesH ? 'fichas iguales' : 'FICHAS CAMBIARON'}; versiones=${psql(`select count(*) from agente_definicion_versiones where agente_id='${agente}'`)}`, huella() === antesH && Number(psql(`select count(*) from agente_definicion_versiones where agente_id='${agente}'`)) === h.json.versiones.length);

// CA-2 publicar v(n+1)
const t0 = Date.now();
const pub = await api('POST', R, admin, base);
reg('P1', 'publicar una versión nueva (descripción) con motivo', `versión ${vigente + 1} con autor y fecha`, `${pub.status}; ${JSON.stringify(pub.json)}`, [200, 201].includes(pub.status) && pub.json?.version === vigente + 1 && pub.json?.autor && pub.json?.fecha);
const despuesH = huella();
reg('CA2', 'CA-2: publicar no modifica las fichas existentes', 'las 8 fichas iguales: versión, definición guardada y fecha de modificación', despuesH === antesH ? 'idénticas' : 'CAMBIARON', despuesH === antesH);
h = await api('GET', R, admin);
const vn = h.json?.versiones?.find((v) => v.version === vigente + 1), v1b = h.json?.versiones?.find((v) => v.version === 1);
reg('CA3', 'CA-3: el historial muestra la nueva versión con autor, fecha y motivo; la v1 sigue con sus 8 fichas', 'nueva versión con autor (nombre del administrador), fecha, motivo; 0 fichas; v1 con 8', `v${vn?.version}: autor=${vn?.autor}; fecha=${vn?.fecha}; motivo=${vn?.motivo}; fichas=${vn?.fichas} · v1 fichas=${v1b?.fichas}`, vn && vn.autor && !/Sistema/.test(vn.autor) && vn.fecha && vn.motivo === base.motivo && vn.fichas === 0 && v1b?.fichas === fichas.length);
// CA-1 la ficha vieja se ve y exporta con su versión
const ficha = await api('GET', `/monitoreo/fichas/${fichas[0]}`, admin);
const defF = ficha.json?.agenteDefinicion ?? ficha.json?.agente_definicion;
reg('CA1a', 'CA-1: la ficha vieja sigue mostrando su versión (consulta)', 'versión 1 y la descripción de la v1, no la vigente', `${ficha.status}; versión=${defF?.version}; descripción guardada=${JSON.stringify(defF?.descripcion)} (la de la v1); descripción vigente del agente=${JSON.stringify(base.descripcion.slice(0, 60))}`, ficha.status === 200 && defF?.version === 1 && String(defF?.descripcion ?? null) === descV1);
const exp2 = await exportar('despues');
reg('CA1b', 'CA-1: la ficha vieja se exporta con su versión después de publicar', 'Excel con hoja «Definición del agente» Versión 1 y la descripción de la v1 (no la vigente); PDF «SIGMA agente v1»', JSON.stringify(exp2), exp2.hoja?.version === 'Versión 1' && String(exp2.hoja?.descripcion) === descV1 && /SIGMA agente v1/.test(exp2.pdfPalabrasClave));
// concurrencia: dos publicaciones con la misma versión esperada
const [c1, c2] = await Promise.all([1, 2].map((k) => api('POST', R, admin, { ...base, versionActual: vigente + 1, descripcion: descOriginal + ` · QA SIG-341 concurrente ${k}`, motivo: `QA concurrencia ${k}` })));
const estados = [c1.status, c2.status].sort();
reg('P2', 'dos administradores publican a la vez sobre la misma versión', 'una aceptada y otra 409; sin versiones duplicadas', `estados=${estados}; versiones totales=${psql(`select count(*) from agente_definicion_versiones where agente_id='${agente}'`)}; duplicadas=${psql(`select count(*) - count(distinct version) from agente_definicion_versiones where agente_id='${agente}'`)}`, estados.includes(409) && estados.some((s) => [200, 201].includes(s)) && psql(`select count(*) - count(distinct version) from agente_definicion_versiones where agente_id='${agente}'`) === '0');

// base de datos: inmutabilidad y ficha nueva (todo dentro de transacciones revertidas)
const sqlDb = `
\\set ON_ERROR_STOP off
\\pset tuples_only on
\\pset format unaligned
BEGIN;
DO $$ DECLARE vid uuid; BEGIN
 SELECT id INTO vid FROM agente_definicion_versiones WHERE agente_id='${agente}' AND version=1;
 BEGIN UPDATE agente_definicion_versiones SET motivo='x' WHERE id=vid; RAISE NOTICE 'D1|FALLA: se pudo editar una versión publicada'; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'D1|OK|%', SQLERRM; END;
 BEGIN DELETE FROM agente_definicion_versiones WHERE id=vid; RAISE NOTICE 'D2|FALLA: se pudo borrar una versión publicada'; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'D2|OK|%', SQLERRM; END;
 BEGIN UPDATE fichas_monitoreo SET agente_definicion = agente_definicion || '{"nombre":"alterado"}'::jsonb WHERE id='${fichas[0]}'; RAISE NOTICE 'D3|FALLA: se pudo alterar la definición guardada en la ficha'; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'D3|OK|%', SQLERRM; END;
 BEGIN UPDATE fichas_monitoreo SET agente_version_id=(SELECT id FROM agente_definicion_versiones WHERE agente_id='${agente}' ORDER BY version DESC LIMIT 1) WHERE id='${fichas[0]}'; RAISE NOTICE 'D4|FALLA: se pudo reasignar la ficha a la versión nueva'; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'D4|OK|%', SQLERRM; END;
 BEGIN UPDATE agentes_monitoreo SET descripcion='cambio directo' WHERE id='${agente}'; RAISE NOTICE 'D5|FALLA: se pudo cambiar la definición sin publicar'; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'D5|OK|%', SQLERRM; END;
END $$;
ROLLBACK;
`;
writeFileSync('db_hu26.sql', sqlDb);
const { spawnSync } = await import('node:child_process');
const corrida = spawnSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-f', 'db_hu26.sql'], { encoding: 'utf8', env: { ...process.env, PGCLIENTENCODING: 'UTF8' } });
const texto = (corrida.stdout || '') + (corrida.stderr || '');
writeFileSync('EV-HU26-02_base_de_datos.txt', texto);
const textos = { D1: 'editar una versión publicada', D2: 'borrar una versión publicada', D3: 'alterar la definición guardada en una ficha', D4: 'reasignar una ficha vieja a la versión nueva', D5: 'cambiar la descripción del agente sin publicar' };
for (const k of Object.keys(textos)) {
  const linea = texto.split(String.fromCharCode(10)).map((l) => l.trim().replace(/^.*NOTICE:\s*/, '')).find((l) => l.startsWith(k + '|')) || '(sin resultado)';
  reg(k, `base de datos: ${textos[k]}`, 'rechazado con mensaje', linea.slice(3), linea.slice(2, 6) === '|OK|');
}
writeFileSync('EV-HU26-01_resultados.json', JSON.stringify({ agente, fichas: fichas.length, vigenteAntes: vigente, resultados: res }, null, 1));
for (const r of res) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.id} · ${r.prueba} → esperado: ${r.esperado} | obtenido: ${r.obtenido}`);
