// SIG-669 · QA HU-39 (T04) · Extraer resultados de PDF por plantilla de equipo.
// API real + base desechable sigma_hu39. Datos y PDFs sintéticos (no hay PDFs reales de equipos en el repo).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire('C:/Proyectos/Sigma/backend/package.json');
const PDFDocument = require('pdfkit');
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const psql = (q) => execFileSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_hu39', '-Atc', q], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const pass = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
const API = 'http://localhost:3001';
mkdirSync('pdfs', { recursive: true });
const res = [];
const reg = (id, ca, prueba, esperado, obtenido, ok) => {
  res.push({ id, ca, prueba, esperado: String(esperado), obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 300), ok: !!ok });
  console.log(ok ? 'OK  ' : 'FAIL', id, `[${ca}]`, prueba, '→', String(obtenido).replace(/\s+/g, ' ').slice(0, 170));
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
async function subir(ck, agenteId, buffer, nombre = 'reporte.pdf', extra = '') {
  const fd = new FormData();
  if (buffer) fd.append('pdf', new Blob([buffer], { type: 'application/pdf' }), nombre);
  const r = await fetch(`${API}/monitoreo/plantillas-extraccion-pdf/extraer?agenteId=${agenteId}${extra}`, { method: 'POST', headers: { cookie: ck }, body: fd });
  let json = null; try { json = await r.json(); } catch {}
  return { status: r.status, json };
}
function pdf(lineas, opciones = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ compress: false, ...opciones });
    const partes = [];
    doc.on('data', (p) => partes.push(p)); doc.on('end', () => resolve(Buffer.concat(partes))); doc.on('error', reject);
    for (const l of lineas) doc.text(l);
    doc.end();
  });
}
const guardarPdf = (nombre, b) => { writeFileSync(`pdfs/${nombre}`, b); return b; };
const msg = (r) => (Array.isArray(r.json?.message) ? r.json.message.join(' | ') : r.json?.message) ?? '';

const admin = await login('minsur.admin@local.test'), sup = await login('minsur.higienista@local.test'), smAdmin = await login('sm.admin@local.test');
const t = Date.now().toString(36).slice(-4);
const P = '/monitoreo/plantillas-extraccion-pdf';
const E = '/configuracion-espacio/MINSUR/editor-agentes';
const hdr = (ck) => ck; // el espacio sale de la sesión (MINSUR)

// ── Preparación: dos agentes de formulario diseñado (HU-28), activos en campo (HT-43) ──
const dos = (await api('POST', `${E}/clonar`, admin, { origen: 'dosimetria', nombre: `QA HU39 Dosímetro ${t}` })).json;
const son = (await api('POST', `${E}/clonar`, admin, { origen: 'sonometria', nombre: `QA HU39 Sonómetro ${t}` })).json;
// Con HT-43 la fecha, horas y equipo van en la CABECERA común de la ficha, fuera
// del formulario del agente. Para probar todos los tipos de campo se agregan al
// formulario (editor de HU-28) una sección propia con serie, fecha y horas.
async function agregarCamposEquipo(agente) {
  const det = (await api('GET', `${E}/${agente.id}`, admin)).json;
  const f = structuredClone(det.formulario);
  f.secciones.unshift({ id: 's_equipo_pdf', titulo: 'Datos del reporte del equipo', campos: [
    { id: 'c_serie', clave: 'serie', etiqueta: 'N.° de serie del equipo', tipo: 'texto', obligatorio: false },
    { id: 'c_fecha_med', clave: 'fecha_medicion', etiqueta: 'Fecha de la medición', tipo: 'fecha', obligatorio: false },
    { id: 'c_hora_ini', clave: 'hora_inicio', etiqueta: 'Hora de inicio', tipo: 'hora', obligatorio: false },
    { id: 'c_hora_fin', clave: 'hora_fin', etiqueta: 'Hora de fin', tipo: 'hora', obligatorio: false },
  ] });
  return api('POST', `${E}/${agente.id}/publicar`, admin, { versionActual: det.versionActual, formulario: f, motivo: 'QA HU-39: campos del reporte del equipo' });
}
const pub1 = await agregarCamposEquipo(dos), pub2 = await agregarCamposEquipo(son);
reg('P00', 'Preparación', 'Formulario de los agentes de prueba con serie, fecha y horas (v2 publicada)', '201 y 201', `${pub1.status} ${pub2.status}`, pub1.status === 201 && pub2.status === 201);
const camposCabecera = psql(`select jsonb_path_query_array(definicion->'formulario', '$.secciones[*].campos[*].clave') from agente_definicion_versiones where agente_id='${dos.id}' and version=1`);
const act = await api('PUT', '/configuracion-espacio/MINSUR/agentes', admin, { agentes: [{ clave: dos.clave, activo: true }, { clave: son.clave, activo: true }] });
reg('P01', 'Preparación', 'Agentes de formulario diseñado clonados y activados en campo (HT-43)', '200 y activos', `${act.status} ${psql(`select string_agg(activo::text, ',') from agentes_monitoreo where id in ('${dos.id}','${son.id}')`)}`, act.status === 200);
const codigo = psql("select id from agentes_monitoreo where clave='qa_sig645_dosimetria'");
reg('P02', 'Observación', 'El formulario base de un agente clonado (v1) no tiene fecha, horas ni serie: van en la cabecera de la ficha (HT-43)', 'solo campos de la medición', camposCabecera, !/fecha|serie|hora/.test(camposCabecera));

// ── CA2 · Plantillas de extracción por marca y modelo ─────────────────────────
const reglasSpartan = [
  { campo: 'serie', rotulo: 'N.° de serie', lineaSiguiente: false },
  { campo: 'fecha_medicion', rotulo: 'Fecha:', lineaSiguiente: false },
  { campo: 'hora_inicio', rotulo: 'Hora inicio', lineaSiguiente: false },
  { campo: 'hora_fin', rotulo: 'Hora fin', lineaSiguiente: false },
  { campo: 'resultado', rotulo: 'LAeq 8h', lineaSiguiente: false },
  { campo: 'condicion', rotulo: 'Condición', lineaSiguiente: false },
  { campo: 'usa_epp', rotulo: 'Usa EPP', lineaSiguiente: false },
];
const spartan = { agenteId: dos.id, marca: 'Larson Davis', modelo: 'Spartan 730', identificadores: ['Larson Davis', 'Spartan 730'], separadorDecimal: ',', reglas: reglasSpartan, activa: true };
let r = await api('GET', P, sup);
reg('CA2-01', 'CA2', 'Supervisor no puede ver ni configurar plantillas', '403', r.status, r.status === 403);
r = await api('POST', P, sup, spartan);
reg('CA2-02', 'CA2', 'Supervisor no puede crear plantillas', '403', r.status, r.status === 403);
r = await api('POST', P, admin, spartan);
const idSpartan = r.json?.id;
reg('CA2-03', 'CA2', 'Administrador crea la plantilla Larson Davis · Spartan 730', '201 con id', `${r.status} ${idSpartan}`, r.status === 201 && idSpartan);
const quest = { agenteId: son.id, marca: 'Quest', modelo: 'SoundPro SE', identificadores: ['Quest Technologies', 'SoundPro SE'], separadorDecimal: '.', activa: true,
  reglas: [{ campo: 'serie', rotulo: 'Serial', lineaSiguiente: false }, { campo: 'fecha_medicion', rotulo: 'Date', lineaSiguiente: false }, { campo: 'resultado', rotulo: 'Leq', lineaSiguiente: false }, { campo: 'observaciones', rotulo: 'Notes', lineaSiguiente: true }] };
r = await api('POST', P, admin, quest);
const idQuest = r.json?.id;
reg('CA2-04', 'CA2', 'Segunda plantilla (Quest · SoundPro SE) en otro agente, separador punto y valor en la línea siguiente', '201', r.status, r.status === 201);
r = await api('GET', P, admin);
const marcas = (r.json ?? []).filter((p) => [idSpartan, idQuest].includes(p.id)).map((p) => `${p.marca} ${p.modelo}`);
reg('CA2-05', 'CA2', 'El listado muestra las plantillas por marca y modelo', 'Larson Davis Spartan 730 y Quest SoundPro SE', marcas.join(', '), marcas.length === 2);
r = await api('POST', P, admin, { ...spartan, marca: 'LARSON davis', modelo: ' spartan 730 ' });
reg('CA2-06', 'CA2', 'Misma marca y modelo con otras mayúsculas en el mismo agente', '409', `${r.status} ${msg(r)}`, r.status === 409);
const casos400 = [
  ['regla a un campo que no existe en la ficha', { ...spartan, modelo: 'X1', reglas: [{ campo: 'no_existe', rotulo: 'A', lineaSiguiente: false }] }],
  ['dos reglas para el mismo campo', { ...spartan, modelo: 'X2', reglas: [{ campo: 'serie', rotulo: 'A', lineaSiguiente: false }, { campo: 'serie', rotulo: 'B', lineaSiguiente: false }] }],
  ['rótulo de dos líneas', { ...spartan, modelo: 'X3', reglas: [{ campo: 'serie', rotulo: 'Serie\nN', lineaSiguiente: false }] }],
  ['sin reglas', { ...spartan, modelo: 'X4', reglas: [] }],
  ['9 identificadores', { ...spartan, modelo: 'X5', identificadores: Array.from({ length: 9 }, (_, i) => `id${i}`) }],
  ['separador decimal «;»', { ...spartan, modelo: 'X6', separadorDecimal: ';' }],
  ['marca solo con símbolos', { ...spartan, marca: '###', modelo: 'X7' }],
  ['agenteId que no es UUID', { ...spartan, agenteId: 'abc', modelo: 'X8' }],
];
let n = 7;
for (const [desc, cuerpo] of casos400) {
  r = await api('POST', P, admin, cuerpo);
  reg(`CA2-${String(n++).padStart(2, '0')}`, 'CA2', `Validación: ${desc}`, '400', `${r.status} ${msg(r)}`, r.status === 400);
}
r = await api('POST', P, admin, { ...spartan, agenteId: codigo, modelo: 'Código' });
reg(`CA2-${n++}`, 'CA2', 'Plantilla sobre un agente de formulario en código', '422 con explicación', `${r.status} ${msg(r)}`, r.status === 422);
r = await api('PATCH', `${P}/${idQuest}`, admin, { ...quest, modelo: 'SoundPro SE/DL' });
const modeloNuevo = psql(`select modelo from plantillas_extraccion_pdf where id='${idQuest}'`);
reg(`CA2-${n++}`, 'CA2', 'Editar el modelo de una plantilla', '200 y modelo actualizado', `${r.status} ${modeloNuevo}`, r.status === 200 && modeloNuevo === 'SoundPro SE/DL');
r = await api('PATCH', `${P}/00000000-0000-4000-8000-000000000000`, admin, quest);
reg(`CA2-${n++}`, 'CA2', 'Editar una plantilla inexistente', '404', r.status, r.status === 404);
r = await api('GET', P, smAdmin);
const fuga = Array.isArray(r.json) && r.json.some((p) => [idSpartan, idQuest].includes(p.id));
reg(`CA2-${n++}`, 'CA2', 'El administrador de otro espacio (SM) no ve las plantillas de MINSUR', '403 o lista sin las de MINSUR', `${r.status} visibles=${fuga} ${msg(r)}`, [200, 403].includes(r.status) && !fuga);
r = await api('PATCH', `${P}/${idSpartan}`, smAdmin, spartan);
reg(`CA2-${n++}`, 'CA2', 'El administrador de SM no puede editar una plantilla de MINSUR', '403, 404 o 422', `${r.status} ${msg(r)}`, [403, 404, 422].includes(r.status));
reg(`CA2-${n++}`, 'CA2', 'La base guarda la plantilla con tenant y RLS activo', 'tenant = MINSUR, RLS t', psql(`select (t.tenant_id = p.id)::text || ' ' || (select relrowsecurity::text from pg_class where relname='plantillas_extraccion_pdf') from plantillas_extraccion_pdf t join programas p on p.codigo='MINSUR' where t.id='${idSpartan}'`), psql(`select (t.tenant_id = p.id)::text from plantillas_extraccion_pdf t join programas p on p.codigo='MINSUR' where t.id='${idSpartan}'`) === 'true');

// ── CA1 · Detección automática del tipo de PDF ───────────────────────────────
const pdfSpartan = guardarPdf('A_larson_davis_spartan730.pdf', await pdf([
  'Larson Davis', 'Spartan 730 - Reporte de dosimetría personal', 'N.° de serie: SP730-0451', 'Fecha: 2026-11-20',
  'Hora inicio: 08:00', 'Hora fin: 16:00:00', 'LAeq 8h: 85,3 dB(A)', 'Condición: normal', 'Usa EPP: Sí', 'Fecha de calibración: 2026-01-10',
]));
r = await subir(admin, dos.id, pdfSpartan, 'cualquier_nombre.pdf');
const v = r.json?.valores ?? {};
reg('CA1-01', 'CA1', 'Detecta el equipo Larson Davis Spartan 730 por el contenido (no por el nombre del archivo)', 'plantilla Spartan 730', `${r.status} ${r.json?.plantilla?.marca} ${r.json?.plantilla?.modelo}`, r.status === 200 && r.json?.plantilla?.id === idSpartan);
reg('CA1-02', 'CA1', 'Extrae y normaliza los 7 valores', 'serie, fecha, horas (16:00:00→16:00), 85.3 (coma y unidad), lista «Normal», sí/no «si»', JSON.stringify(v),
  v.serie === 'SP730-0451' && v.fecha_medicion === '2026-11-20' && v.hora_inicio === '08:00' && v.hora_fin === '16:00' && v.resultado === 85.3 && v.condicion === 'Normal' && v.usa_epp === 'si');
reg('CA1-03', 'CA1', 'Sin advertencias cuando todo coincide', '0 advertencias', JSON.stringify(r.json?.advertencias), (r.json?.advertencias ?? []).length === 0);
const pdfQuest = guardarPdf('B_quest_soundpro.pdf', await pdf(['Quest Technologies', 'SoundPro SE Sound Level Meter', 'Serial: QSP-778', 'Date: 2026-11-21', 'Leq: 72.45 dB(A)', 'Notes', 'Medición junto a la chancadora primaria']));
r = await subir(admin, son.id, pdfQuest);
reg('CA1-04', 'CA1', 'Detecta el Quest SoundPro (otro agente, punto decimal, valor en la línea siguiente)', 'plantilla Quest con 4 valores', `${r.status} ${r.json?.plantilla?.modelo} ${JSON.stringify(r.json?.valores)}`, r.status === 200 && r.json?.valores?.resultado === 72.45 && r.json?.valores?.observaciones === 'Medición junto a la chancadora primaria');
r = await subir(admin, son.id, pdfSpartan);
reg('CA1-05', 'CA1', 'Un PDF de otro equipo en el agente equivocado no se reconoce', '422 «No se identificó el equipo»', `${r.status} ${msg(r)}`, r.status === 422 && /No se identificó/.test(msg(r)));
r = await subir(admin, dos.id, guardarPdf('C_casella.pdf', await pdf(['Casella', 'CEL-350 dBadge2', 'LAeq 8h: 80,1 dB(A)'])));
reg('CA1-06', 'CA1', 'PDF de un equipo sin plantilla', '422 «No se identificó el equipo»', `${r.status} ${msg(r)}`, r.status === 422 && /No se identificó/.test(msg(r)));
const ambigua = await api('POST', P, admin, { ...spartan, modelo: 'Spartan 706', identificadores: ['Larson Davis'] });
r = await subir(admin, dos.id, pdfSpartan);
reg('CA1-07', 'CA1', 'PDF que coincide con dos plantillas activas', '422 «coincide con varias plantillas»', `${r.status} ${msg(r)}`, r.status === 422 && /varias plantillas/.test(msg(r)));
await api('PATCH', `${P}/${ambigua.json?.id}`, admin, { ...spartan, modelo: 'Spartan 706', identificadores: ['Larson Davis'], activa: false });
r = await subir(admin, dos.id, pdfSpartan);
reg('CA1-08', 'CA1', 'Al desactivar la plantilla ambigua vuelve a detectarse una sola', '200 Spartan 730', `${r.status} ${r.json?.plantilla?.modelo}`, r.status === 200 && r.json?.plantilla?.modelo === 'Spartan 730');
r = await subir(admin, dos.id, await pdf(['Larson', 'Davis Spartan 7300', 'LAeq 8h: 80,1 dB(A)']));
reg('CA1-09', 'CA1', 'Identificadores parciales («Spartan 7300», «Larson» y «Davis» separados) no se confunden', '422', `${r.status} ${msg(r)}`, r.status === 422);
r = await subir(sup, dos.id, pdfSpartan);
reg('CA1-10', 'CA1', 'El supervisor (quien llena la ficha) sí puede aplicar la plantilla', '200', `${r.status} ${r.json?.plantilla?.modelo}`, r.status === 200);

// Archivos inválidos
const escaneado = guardarPdf('D_escaneado_sin_texto.pdf', await new Promise((res2, rej) => { const d = new PDFDocument(); const p = []; d.on('data', (x) => p.push(x)); d.on('end', () => res2(Buffer.concat(p))); d.on('error', rej); d.rect(50, 50, 300, 200).fill('#888'); d.end(); }));
r = await subir(admin, dos.id, escaneado);
reg('CA1-11', 'CA1', 'PDF escaneado (sin texto)', '422 «no contiene texto extraíble»', `${r.status} ${msg(r)}`, r.status === 422 && /texto extraíble/.test(msg(r)));
r = await subir(admin, dos.id, Buffer.from('esto no es un pdf, es texto'), 'falso.pdf');
reg('CA1-12', 'CA1', 'Archivo que no es PDF con extensión .pdf', '422 «Selecciona un archivo PDF válido»', `${r.status} ${msg(r)}`, r.status === 422 && /PDF válido/.test(msg(r)));
r = await subir(admin, dos.id, Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2000, 7)]), 'danado.pdf');
reg('CA1-13', 'CA1', 'PDF dañado', '422 «No se pudo leer el PDF»', `${r.status} ${msg(r)}`, r.status === 422 && /No se pudo leer/.test(msg(r)));
const protegido = guardarPdf('E_protegido.pdf', await pdf(['Larson Davis', 'Spartan 730', 'LAeq 8h: 80,1 dB(A)'], { userPassword: 'clave-qa', ownerPassword: 'clave-qa' }));
r = await subir(admin, dos.id, protegido);
reg('CA1-14', 'CA1', 'PDF protegido con contraseña', '422', `${r.status} ${msg(r)}`, r.status === 422);
r = await subir(admin, dos.id, Buffer.concat([pdfSpartan, Buffer.alloc(5 * 1024 * 1024)]), 'grande.pdf');
reg('CA1-15', 'CA1', 'PDF de más de 5 MB', '413 o 400 (rechazado por tamaño)', `${r.status} ${msg(r)}`, [400, 413].includes(r.status));
r = await subir(admin, dos.id, null);
reg('CA1-16', 'CA1', 'Enviar sin archivo', '400 «Selecciona el PDF»', `${r.status} ${msg(r)}`, r.status === 400);
const largo = guardarPdf('F_51_paginas.pdf', await new Promise((res2, rej) => { const d = new PDFDocument(); const p = []; d.on('data', (x) => p.push(x)); d.on('end', () => res2(Buffer.concat(p))); d.on('error', rej); d.text('Larson Davis Spartan 730'); for (let i = 0; i < 50; i++) { d.addPage(); d.text(`Página ${i + 2}`); } d.end(); }));
r = await subir(admin, dos.id, largo);
reg('CA1-17', 'CA1', 'PDF de 51 páginas (límite 50)', '422 «supera el límite»', `${r.status} ${msg(r)}`, r.status === 422 && /límite/.test(msg(r)));

// Extracción: casos de borde
r = await subir(admin, dos.id, guardarPdf('G_rotulo_repetido.pdf', await pdf(['Larson Davis', 'Spartan 730', 'LAeq 8h: 85,3 dB(A)', 'LAeq 8h: 86,0 dB(A)', 'N.° de serie: SP730-0451', 'N.° de serie: SP730-0451'])));
const adv = (r.json?.advertencias ?? []).map((a) => `${a.campo}: ${a.mensaje}`).join(' | ');
reg('EXT-01', 'CA3', 'Rótulo con dos valores distintos: advertencia y el campo no se rellena; el mismo valor repetido sí', 'resultado con advertencia; serie extraída', `${r.status} serie=${r.json?.valores?.serie} resultado=${r.json?.valores?.resultado} · ${adv}`, r.status === 200 && r.json?.valores?.serie === 'SP730-0451' && r.json?.valores?.resultado === undefined && /resultado: El rótulo tiene varios valores/.test(adv));
r = await subir(admin, dos.id, guardarPdf('H_fecha_dd_mm_aaaa.pdf', await pdf(['Larson Davis', 'Spartan 730', 'Fecha: 20/11/2026', 'LAeq 8h: 85,3 dB(A)'])));
const advFecha = (r.json?.advertencias ?? []).find((a) => a.campo === 'fecha_medicion');
reg('EXT-02', 'CA3', 'Fecha en formato del equipo dd/mm/aaaa', 'advertencia «Fecha inválida» (el motor no convierte el formato)', `${r.status} fecha=${r.json?.valores?.fecha_medicion} · ${advFecha?.mensaje}`, r.status === 200 && r.json?.valores?.fecha_medicion === undefined && /Fecha inválida/.test(advFecha?.mensaje ?? ''));
r = await subir(admin, dos.id, await pdf(['Larson Davis', 'Spartan 730', 'LAeq 8h: 1.085,3 dB(A)', 'Condición: Desconocida', 'Usa EPP: Tal vez']));
const advM = Object.fromEntries((r.json?.advertencias ?? []).map((a) => [a.campo, a.mensaje])); const advs = ['resultado', 'condicion', 'usa_epp'].map((c) => `${c}: ${advM[c]}`).join(' | ');
reg('EXT-03', 'CA3', 'Valores que no encajan (miles con punto, opción fuera de la lista, sí/no inválido) quedan como advertencias', 'resultado «Debe ser un número», condicion «Elige una de las opciones», usa_epp «Responde Sí o No»', `${r.status} · ${advs}`, r.status === 200 && /número/.test(advM.resultado) && /opciones/.test(advM.condicion) && /Sí o No/.test(advM.usa_epp));
r = await subir(admin, dos.id, await pdf(['Larson Davis', 'Spartan 730', 'Serie del equipo: X', 'N.° de serie SP-1']));
reg('EXT-04', 'CA3', 'Rótulo seguido de espacio sin «:» se reconoce', 'serie = SP-1', `${r.status} ${r.json?.valores?.serie}`, r.json?.valores?.serie === 'SP-1');
r = await subir(admin, dos.id, await pdf(['Larson Davis', 'Spartan 730', 'Fecha: 2026-11-20', 'Fecha de calibración: 2026-01-10']));
reg('EXT-05', 'CA3', 'Un rótulo «Fecha:» con dos puntos no confunde «Fecha de calibración»', 'fecha = 2026-11-20', `${r.status} ${r.json?.valores?.fecha_medicion}`, r.json?.valores?.fecha_medicion === '2026-11-20');
const ficha = psql(`select id from fichas_monitoreo where agente_id='${codigo}' limit 1`);
r = await subir(admin, dos.id, pdfSpartan, 'a.pdf', `&fichaId=${ficha}`);
reg('EXT-06', 'CA3', 'fichaId de una ficha de otro agente', '400 «pertenece a otro agente»', `${r.status} ${msg(r)}`, r.status === 400);
r = await subir(smAdmin, dos.id, pdfSpartan);
reg('EXT-07', 'Seguridad', 'Admin de SM aplica plantillas con el agente de MINSUR', '403/404/422 (no ve el agente)', `${r.status} ${msg(r)}`, [403, 404, 422].includes(r.status));
r = await subir(null, dos.id, pdfSpartan);
reg('EXT-08', 'Seguridad', 'Sin sesión', '401', r.status, r.status === 401);
await api('PATCH', `${P}/${idSpartan}`, admin, { ...spartan, activa: false });
await api('PATCH', `${P}/${ambigua.json?.id}`, admin, { ...spartan, modelo: 'Spartan 706', identificadores: ['Larson Davis'], activa: false });
r = await subir(admin, dos.id, pdfSpartan);
reg('EXT-09', 'CA2', 'Sin plantillas activas para el agente', '404 «aún no tiene plantillas activas»', `${r.status} ${msg(r)}`, r.status === 404);
await api('PATCH', `${P}/${idSpartan}`, admin, spartan);
reg('EXT-10', 'CA3', 'Extraer no guarda nada en la ficha (la confirmación es de la pantalla)', '0 fichas del agente', psql(`select count(*) from fichas_monitoreo where agente_id='${dos.id}'`), psql(`select count(*) from fichas_monitoreo where agente_id='${dos.id}'`) === '0');

const ok = res.filter((x) => x.ok).length;
console.log(`\n${ok}/${res.length} OK`);
writeFileSync('EV-HU39-01_api_bd.json', JSON.stringify({ fecha: new Date().toISOString(), agentes: { dos, son }, plantillas: { idSpartan, idQuest }, ok, total: res.length, res }, null, 2));
writeFileSync('EV-HU39-01_api_bd.txt', res.map((x) => `${x.ok ? 'OK  ' : 'FALLA'} ${x.id} [${x.ca}] ${x.prueba}\n      esperado: ${x.esperado}\n      obtenido: ${x.obtenido}`).join('\n') + `\n\n${ok}/${res.length} OK\n`);
writeFileSync('datos_prueba.json', JSON.stringify({ dos, son, idSpartan, idQuest }, null, 2));
