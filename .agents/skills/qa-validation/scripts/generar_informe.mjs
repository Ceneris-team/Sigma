#!/usr/bin/env node
// generar_informe.mjs — Informe QA (HTML → PDF → PNG por página) a partir del JSON de datos.
//
// Uso:
//   node generar_informe.mjs --datos <alcance>/_trabajo/{CLAVE}_{HU}_datos.json --alcance backend/qa/sigma
//        [--salida ruta.pdf] [--png-dir dir] [--plantilla assets/plantilla-informe.html]
//        [--borrador] [--sobrescribir] [--solo-validar]
//
// Códigos de salida: 0 OK · 1 datos inválidos · 2 falta dependencia · 3 PDF generado pero requiere revisión
// No instala nada. Necesita Node ≥ 18 y Playwright (o Chrome/Edge instalado) y pdftoppm (o PyMuPDF) para el PNG.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR_SCRIPT = path.dirname(fileURLToPath(import.meta.url));
const DIR_SKILL = path.resolve(DIR_SCRIPT, '..');

// ───────────────────────── argumentos ─────────────────────────
function args(argv) {
  const o = { flags: new Set() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) o[k] = argv[++i];
    else o.flags.add(k);
  }
  return o;
}
const A = args(process.argv.slice(2));
if (!A.datos || !A.alcance) {
  console.error('Uso: node generar_informe.mjs --datos <json> --alcance <dir del alcance> [--salida pdf] [--png-dir dir] [--borrador] [--sobrescribir] [--solo-validar]');
  process.exit(1);
}
const ALCANCE = path.resolve(A.alcance);
const BORRADOR = A.flags.has('borrador');

// ───────────────────────── utilidades ─────────────────────────
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const fechaDMA = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || ''); };
const lista = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[,;]\s*/)).map((x) => String(x).trim()).filter(Boolean);
const vacio = (v) => v === undefined || v === null || String(v).trim() === '' || String(v).trim() === '—';

function clsEstado(s) {
  const n = norm(s);
  if (!n) return 's-gris';
  if (/^(listo|terminado|aprobado|pasa|permitido|apto|cerrado|vigente|si|ok)/.test(n)) return 's-verde';
  if (/^(fallido|no pasa|no apto|bloqueado|critica|rechazado|por corregir)/.test(n)) return 's-rojo';
  if (/^(en curso|en testeo|revision|inestable|abierto|abierta|po|alta|media|pendiente de validacion|decide el po)/.test(n)) return 's-ambar';
  if (/^(denegado|oculto|dev|qa|baja)/.test(n)) return 's-azul';
  return 's-gris';
}
// Agrupa CP-201, CP-202, CP-203, CP-205 → "CP-201 a 203, CP-205"
function rangos(ids) {
  const v = [...new Set(lista(ids))];
  const num = v.map((x) => { const m = /^([A-Z]+-)(\d+)$/.exec(x); return m ? { p: m[1], n: +m[2], w: m[2].length } : null; });
  if (num.some((x) => !x) || new Set(num.map((x) => x.p)).size > 1) return v.join(', ');
  num.sort((a, b) => a.n - b.n);
  const out = []; let i = 0;
  while (i < num.length) {
    let j = i; while (j + 1 < num.length && num[j + 1].n === num[j].n + 1) j++;
    const f = (x) => String(x.n).padStart(x.w, '0');
    out.push(j > i ? `${num[i].p}${f(num[i])} a ${f(num[j])}` : `${num[i].p}${f(num[i])}`);
    i = j + 1;
  }
  return out.join(', ');
}

// ───────────────────────── carga ─────────────────────────
let D;
try { D = JSON.parse(fs.readFileSync(A.datos, 'utf8')); }
catch (e) { console.error(`ERROR: no se pudo leer el JSON de datos (${A.datos}): ${e.message}`); process.exit(1); }
const M = D.meta || {};
const esCeneris = /^CAV-\d+$/.test(M.clave || '');
const PLANTILLA = path.resolve(A.plantilla || path.join(DIR_SKILL, 'assets', 'plantilla-informe.html'));
if (!fs.existsSync(PLANTILLA)) { console.error(`ERROR: falta la plantilla HTML: ${PLANTILLA}`); process.exit(2); }
const casos = D.casos || [], reqs = D.requisitos || [], evs = D.evidencias || [], defs = D.defectos || [];
const obs = D.observaciones || [], subt = D.subtareas || [], herr = D.herramientas || [];
const errores = [], avisos = [];
const adjuntarOriginales = !BORRADOR && evs.length > 0;

// ───────────────────────── validación ─────────────────────────
const ESTADOS = ['Aprobado', 'Fallido', 'Bloqueado', 'Pendiente', 'No aplica'];
const SEVS = ['Crítica', 'Alta', 'Media', 'Baja'];
for (const k of ['proyecto', 'alcance', 'clave', 'hu', 'titulo', 'version', 'fecha', 'commit', 'estado_integracion', 'nivel'])
  if (vacio(M[k])) errores.push(`meta.${k} es obligatorio`);
if (!M.subtarea_qa || vacio(M.subtarea_qa.clave)) errores.push('meta.subtarea_qa.clave es obligatorio (usa "{CLAVE-SUBTAREA pendiente}" si no existe aún)');
if (M.clave && !/^[A-Z][A-Z0-9]+-\d+$/.test(M.clave)) errores.push(`meta.clave «${M.clave}» no parece una clave real de Jira (p. ej. SIG-742)`);
if (M.hu && !/^H[UT]-\d+$/.test(M.hu)) avisos.push(`meta.hu «${M.hu}» no sigue HU-nn / HT-nn`);
if (M.version && !/^\d+\.\d+$/.test(M.version)) errores.push(`meta.version «${M.version}» debe ser X.Y (p. ej. 1.0)`);
if (M.fecha && !/^\d{4}-\d{2}-\d{2}$/.test(M.fecha)) errores.push('meta.fecha debe ser aaaa-mm-dd');

function duplicados(arr, nombre) {
  const vistos = new Set();
  for (const x of arr) { if (vacio(x.id)) { errores.push(`${nombre}: elemento sin id`); continue; } if (vistos.has(x.id)) errores.push(`${nombre}: id duplicado ${x.id}`); vistos.add(x.id); }
}
duplicados(casos, 'casos'); duplicados(reqs, 'requisitos'); duplicados(evs, 'evidencias'); duplicados(defs, 'defectos'); duplicados(obs, 'observaciones');

const evPorId = new Map(evs.map((e) => [e.id, e]));
const reqPorId = new Map(reqs.map((r) => [r.id, r]));
const casoPorId = new Map(casos.map((c) => [c.id, c]));
const defPorId = new Map(defs.map((d) => [d.id, d]));

function casosDeEvidencia(e) {
  const ids = new Set();
  for (const ref of lista(e.casos ?? e.caso)) {
    if (casoPorId.has(ref)) ids.add(ref);
    const rango = /^CP-(\d+)\s+a\s+(?:CP-)?(\d+)$/i.exec(ref);
    if (rango) for (const c of casos) {
      const numero = /^CP-(\d+)$/.exec(c.id);
      if (numero && +numero[1] >= +rango[1] && +numero[1] <= +rango[2]) ids.add(c.id);
    }
  }
  return [...ids].map((id) => casoPorId.get(id));
}

const subtareasEvidencia = (e, asociados) => [...new Set(lista(e.subtareas ?? e.subtarea ?? asociados.flatMap((c) => lista(c.subtarea))))];
const historiaDeRegresion = (e) => /^CP-\d+\s*\(([A-Z][A-Z0-9]+-\d+)\)$/.exec(e.caso || '')?.[1];

for (const c of casos) {
  const id = c.id;
  if (!ESTADOS.includes(c.estado)) errores.push(`${id}: estado «${c.estado}» no válido (${ESTADOS.join(' / ')})`);
  const evIds = lista(c.evidencia);
  for (const e of evIds) if (!evPorId.has(e)) errores.push(`${id}: la evidencia ${e} no está en "evidencias"`);
  if (c.estado === 'Aprobado' && evIds.length === 0) errores.push(`${id}: Aprobado sin evidencia mínima (EV-…). No puede quedar Aprobado.`);
  if (c.estado === 'Fallido') {
    if (!evIds.length) errores.push(`${id}: Fallido sin evidencia del resultado observado`);
    if (vacio(c.pasos) || vacio(c.obtenido)) errores.push(`${id}: Fallido requiere pasos reproducibles y resultado obtenido`);
    if (vacio(c.frecuencia)) errores.push(`${id}: Fallido requiere frecuencia (p. ej. 4/4)`);
  }
  if (c.estado === 'Bloqueado' && vacio(c.justificacion) && !evIds.length) errores.push(`${id}: Bloqueado requiere impedimento (justificacion) y evidencia del bloqueo`);
  if (['Pendiente', 'No aplica'].includes(c.estado) && vacio(c.justificacion)) errores.push(`${id}: ${c.estado} requiere justificacion`);
  if (c.inestable && vacio(c.frecuencia)) errores.push(`${id}: inestable requiere frecuencia y causa`);
  if (!vacio(c.requisito) && c.requisito !== 'Sin historia' && !reqPorId.has(c.requisito)) errores.push(`${id}: requisito ${c.requisito} no existe en "requisitos"`);
  for (const d of lista(c.defecto)) if (!defPorId.has(d)) errores.push(`${id}: defecto ${d} no existe en "defectos"`);
}
for (const r of reqs) for (const c of lista(r.casos)) if (!casoPorId.has(c) && !/^[A-Z]+:/.test(c)) errores.push(`${r.id}: caso ${c} no existe en "casos" (lo compartido se cita como SIG:CP-nnn)`);
for (const d of defs) {
  if (!SEVS.includes(d.severidad)) errores.push(`${d.id}: severidad «${d.severidad}» no válida (${SEVS.join(' / ')})`);
  if (d.aislamiento && d.severidad !== 'Crítica') errores.push(`${d.id}: un fallo de aislamiento entre programas es siempre Crítica`);
}

if (!BORRADOR) {
  for (const herramienta of herr) {
    const ids = lista(herramienta.reportes_html);
    const esperaHtml = /\b(?:jest|playwright)\b/.test(norm(herramienta.nombre));
    if (herramienta.usada !== false && esperaHtml && !ids.length && vacio(herramienta.html_no_disponible)) {
      errores.push(`${herramienta.nombre}: registra los HTML originales en reportes_html o explica su ausencia en html_no_disponible`);
    }
    for (const id of ids) {
      const original = evPorId.get(id);
      if (!original || original.captura !== false || !/\.html?$/i.test(original.archivo || '')) {
        errores.push(`${id}: reportes_html debe apuntar a un archivo HTML original registrado como evidencia`);
        continue;
      }
      if (vacio(original.reporter) || vacio(original.comando)) {
        errores.push(`${id}: registra el reporter y el comando de la ejecución que emitió el HTML`);
      }
      if (!evs.some((captura) => captura.captura === true && captura.html === original.archivo)) {
        errores.push(`${id}: falta una captura directa vinculada al HTML original`);
      }
    }
  }
  const claves = new Set(subt.map((s) => s.clave));
  for (const s of subt) {
    if (!['Pasa', 'No pasa', 'Pendiente'].includes(s.resultado) || vacio(s.estado) || vacio(s.fundamento)) {
      errores.push(`${s.clave}: completa resultado QA, estado Jira propuesto y fundamento`);
    }
  }
  for (const e of evs) {
    const asociados = casosDeEvidencia(e);
    const vinculadas = subtareasEvidencia(e, asociados);
    const regresionExterna = historiaDeRegresion(e);
    if ((!asociados.length && !regresionExterna) || vacio(e.herramienta) || vacio(e.tipo)) {
      errores.push(`${e.id}: indica un caso registrado o un caso de regresión con su historia Jira, la herramienta y el tipo de evidencia`);
    }
    if ((!regresionExterna && claves.size && !vinculadas.length) || vinculadas.some((clave) => !claves.has(clave))) {
      errores.push(`${e.id}: vincula la evidencia a sus subtareas de Jira`);
    }
    if (!/^[a-f\d]{64}$/i.test(String(e.sha256 ?? '').trim())) errores.push(`${e.id}: falta el SHA-256 del archivo original`);
    if (e.html && (!e.captura || !/\.html?$/i.test(e.html) || !evs.some((otra) => otra.archivo === e.html && otra.captura === false))) {
      errores.push(`${e.id}: vincula la captura directa con un archivo HTML original del inventario de evidencias`);
    }
  }
}

// Archivos de evidencia y sus huellas registradas.
for (const e of evs.filter((e) => adjuntarOriginales || e.captura || !vacio(e.sha256))) {
  const f = path.resolve(ALCANCE, e.archivo || '');
  if (vacio(e.archivo) || !fs.existsSync(f)) {
    (BORRADOR ? avisos : errores).push(`${e.id}: falta el archivo original ${e.archivo || '(sin ruta)'}`);
    e._falta = true;
  } else if (!vacio(e.sha256)) {
    const huella = createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    if (huella !== String(e.sha256).trim().toLowerCase()) {
      errores.push(`${e.id}: el SHA-256 difiere del registrado para ${e.archivo}`);
    }
  }
}

// ───────────────────────── métricas y veredicto ─────────────────────────
const abierto = (d) => !/^(cerrado|resuelto|terminado|listo|descartado)/.test(norm(d.estado));
const defectoAbierto = (d) => !/^(cerrad[oa]|terminad[oa]|descartad[oa])$/.test(norm(d.estado));
const bloqueaCierre = (d) => defectoAbierto(d) && (esCeneris || d.producto !== false || d.bloquea_cierre === true);
function estadoReq(r) {
  const cs = lista(r.casos).map((id) => casoPorId.get(id)).filter(Boolean).filter((c) => c.estado !== 'No aplica');
  const ext = lista(r.casos).filter((id) => /^[A-Z]+:/.test(id));
  if (!cs.length && !ext.length) return 'Sin cobertura';
  const estados = cs.map((c) => c.inestable && c.estado === 'Aprobado' ? 'Inestable' : c.estado);
  if (ext.length) estados.push(r.estado_compartido || 'Pendiente');
  for (const estado of ['Fallido', 'Bloqueado', 'Pendiente', 'Inestable']) {
    if (estados.includes(estado)) return estado;
  }
  return 'Aprobado';
}
for (const r of reqs) r._estado = estadoReq(r);
const oblig = reqs.filter((r) => r.obligatorio !== false);
const idsOblig = new Set(oblig.flatMap((r) => lista(r.casos)));
const casosOblig = casos.filter((c) => c.obligatorio === true && c.estado !== 'No aplica' && !idsOblig.has(c.id));
const defectosBloqueantes = defs.filter(bloqueaCierre);
const observacionesBloqueantes = obs.filter((o) => abierto(o) && o.bloquea_cierre === true);
const herramientasFallidas = herr.filter((h) => h.usada !== false && h.obligatoria !== false && (+h.fallidas > 0 || +h.failing_en_verde > 0));
const filasFallidas = (D.matriz?.filas || []).filter((f) => f.obligatoria !== false && /^(no pasa|fallid[oa]|no apto)\b/.test(norm(f.resultado)));
const subtareasFallidas = subt.filter((s) => s.obligatoria !== false && s.resultado === 'No pasa');
const subtareasSinAprobar = subt.filter((s) => s.obligatoria !== false && s.resultado === 'Pendiente');
const sinAlcanceObligatorio = !oblig.length && !casosOblig.length;

function veredicto() {
  const m = [];
  const fallidos = oblig.filter((r) => r._estado === 'Fallido');
  const casosFallidos = casosOblig.filter((c) => c.estado === 'Fallido');
  if (fallidos.length || casosFallidos.length) {
    m.push(`obligatorios en Fallido: ${[...fallidos, ...casosFallidos].map((x) => x.id).join(', ')}`);
  }
  if (defectosBloqueantes.length) m.push(`defectos abiertos: ${defectosBloqueantes.map((d) => d.id).join(', ')}`);
  if (observacionesBloqueantes.length) m.push(`validaciones de cierre abiertas: ${observacionesBloqueantes.map((o) => o.id).join(', ')}`);
  if (herramientasFallidas.length) m.push(`comprobaciones obligatorias con fallos: ${herramientasFallidas.map((h) => h.nombre).join(', ')}`);
  if (filasFallidas.length) m.push(`validaciones fallidas en la matriz: ${filasFallidas.map((f) => f.accion).join(', ')}`);
  if (subtareasFallidas.length) m.push(`subtareas obligatorias fallidas: ${subtareasFallidas.map((s) => s.clave).join(', ')}`);
  if (m.length) return { valor: 'NO APTO', cierre: 'No pasa', color: 'rojo', motivos: m };

  const sinAprobar = oblig.filter((r) => r._estado !== 'Aprobado');
  const casosSinAprobar = casosOblig.filter((c) => c.estado !== 'Aprobado' || c.inestable);
  const deps = D.dependencias_abiertas || [];
  if (sinAprobar.length) m.push(`obligatorios sin aprobación: ${sinAprobar.map((r) => `${r.id} (${r._estado})`).join(', ')}`);
  if (casosSinAprobar.length) m.push(`casos obligatorios sin aprobación: ${casosSinAprobar.map((c) => c.id).join(', ')}`);
  if (subtareasSinAprobar.length) m.push(`subtareas obligatorias sin aprobación: ${subtareasSinAprobar.map((s) => s.clave).join(', ')}`);
  if (sinAlcanceObligatorio) m.push('sin alcance obligatorio identificado');
  if (norm(M.estado_integracion) !== 'integrado') m.push(`implementación ${M.estado_integracion} en la rama de integración`);
  if (deps.length) m.push(`dependencias abiertas: ${deps.join('; ')}`);
  if (m.length) return { valor: 'PENDIENTE DE VALIDACIÓN', cierre: 'No pasa', color: 'rojo', motivos: m };

  const obsAb = obs.filter((o) => abierto(o));
  const defAb = defs.filter(defectoAbierto);
  const inest = casos.filter((c) => c.inestable);
  const subtAb = subt.filter((s) => !/^(listo|terminado)/.test(norm(s.estado)));
  if (obsAb.length || defAb.length || inest.length) {
    if (obsAb.length) m.push(`${obsAb.length} observación(es) abierta(s)`);
    if (defAb.length) m.push(`defectos no bloqueantes abiertos: ${defAb.map((d) => d.id).join(', ')}`);
    if (inest.length) m.push(`casos inestables: ${inest.map((c) => c.id).join(', ')}`);
    return { valor: 'APTO CON OBSERVACIONES', cierre: 'Sí pasa', color: 'verde', motivos: m };
  }
  if (subtAb.length) avisos.push(`Veredicto APTO con subtareas no Listo: ${subtAb.map((s) => s.clave).join(', ')} — revisa el DoD`);
  return { valor: 'APTO', cierre: 'Sí pasa', color: 'verde', motivos: ['obligatorios y DoD aprobados, sin observaciones abiertas'] };
}
const V = veredicto();
if (D.veredicto?.cierre && D.veredicto.cierre !== V.cierre) {
  errores.push(`Cierre declarado «${D.veredicto.cierre}» ≠ calculado «${V.cierre}».`);
}
if (esCeneris && (!A.flags.has('solo-validar') || !vacio(M.informe_archivo))) {
  const nombre = M.informe_archivo;
  const prefijo = 'INFORME_QA_';
  const sufijo = `_v${M.version}_${V.valor.startsWith('APTO') ? 'APTO' : 'NO_APTO'}.pdf`;
  if (typeof nombre !== 'string' || !nombre.startsWith(prefijo) || !nombre.endsWith(sufijo) ||
      nombre.length <= prefijo.length + sufijo.length || /[<>:"/\\|?*\x00-\x1f]/.test(nombre)) {
    errores.push(`meta.informe_archivo debe ser ${prefijo}{NOMBRE_TICKET}${sufijo}`);
  }
}
if (D.veredicto?.declarado && D.veredicto.declarado !== V.valor)
  errores.push(`Veredicto declarado «${D.veredicto.declarado}» ≠ calculado «${V.valor}» (${V.motivos.join('; ')}). Corrige los datos o el veredicto; no se fuerza.`);

const cuenta = (e) => casos.filter((c) => c.estado === e).length;
const autoAprob = herr.reduce((s, h) => s + (+h.aprobadas || 0), 0);
const autoFall = herr.reduce((s, h) => s + (+h.fallidas || 0), 0);
const failing = herr.reduce((s, h) => s + (+h.failing_en_verde || 0), 0);
const reqAprob = reqs.filter((r) => r._estado === 'Aprobado').length;
const reqConCaso = reqs.filter((r) => r._estado !== 'Sin cobertura').length;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const MET = {
  disenados: casos.length, ejecutados: casos.filter((c) => ['Aprobado', 'Fallido'].includes(c.estado)).length,
  aprobados: cuenta('Aprobado'), fallidos: cuenta('Fallido'), bloqueados: cuenta('Bloqueado'), pendientes: cuenta('Pendiente'),
  no_aplica: cuenta('No aplica'), inestables: casos.filter((c) => c.inestable).length,
  cobertura_disenada: pct(reqConCaso, reqs.length), cobertura_aprobada: pct(reqAprob, reqs.length),
};

if (errores.length) {
  console.error(`DATOS INVÁLIDOS (${errores.length}):\n  - ${errores.join('\n  - ')}`);
  if (avisos.length) console.error(`Avisos:\n  - ${avisos.join('\n  - ')}`);
  process.exit(1);
}
if (A.flags.has('solo-validar')) {
  console.log(JSON.stringify({ ok: true, veredicto: V, metricas: MET, avisos }, null, 2));
  process.exit(0);
}

// ───────────────────────── HTML ─────────────────────────
const th = (cols) => `<thead><tr>${cols.map((c) => `<th${c.c ? ' class="c"' : ''}${c.w ? ` style="width:${c.w}"` : ''}>${esc(c.t ?? c)}</th>`).join('')}</tr></thead>`;
const tdS = (v) => `<td class="s ${clsEstado(v)}">${esc(v)}</td>`;
const tabla = (cols, filas) => `<table class="t">${th(cols)}<tbody>${filas.join('')}</tbody></table>`;
const h = [];

// Portada y decisión de cierre
const tituloHU = `${M.clave} · ${M.hu} · ${M.titulo}`;
const rama = M.rama_evaluada || M.rama_integracion || 'pendiente de confirmar';
const fichaCierre = (nombre, esperado, observado, justificacion) => ({ nombre, esperado, observado, resultado: 'No pasa', justificacion });
const bloqueos = [];
for (const r of oblig.filter((x) => x._estado !== 'Aprobado')) {
  const estado = r._estado;
  const representativo = lista(r.casos).map((id) => casoPorId.get(id))
    .find((c) => c && (c.estado === estado || estado === 'Inestable' && c.inestable));
  const texto = estado === 'Sin cobertura' ? 'Sin casos aplicables registrados.' : `Estado de la comprobación: ${estado.toLowerCase()}.`;
  const justificacion = representativo?.justificacion || (estado === 'Fallido'
    ? 'El resultado incumple un criterio obligatorio.'
    : 'Falta evidencia suficiente para aprobar este criterio.');
  const frecuencia = representativo?.frecuencia ? `Frecuencia ${representativo.frecuencia}.` : '';
  bloqueos.push(fichaCierre(r.nombre || r.texto, representativo?.esperado || r.texto, representativo?.obtenido || texto,
    [justificacion, frecuencia].filter(Boolean).join(' ')));
}
for (const fila of filasFallidas) {
  if (lista(fila.casos).some((id) => idsOblig.has(id) && casoPorId.get(id)?.estado === 'Fallido')) continue;
  bloqueos.push(fichaCierre(fila.accion, fila.esperado || 'Cumplir el comportamiento obligatorio.',
    fila.obtenido || fila.resultado, fila.justificacion || fila.porque || 'La matriz registra un resultado que impide el cierre.'));
}
for (const c of casosOblig.filter((x) => x.estado !== 'Aprobado' || x.inestable)) {
  bloqueos.push(fichaCierre(c.nombre || c.tipo || 'Comprobación obligatoria', c.esperado || 'Obtener un resultado aprobado y estable.',
    c.obtenido || (c.inestable ? 'La comprobación fue intermitente.' : c.estado), c.justificacion || 'Falta evidencia de un resultado aprobado y estable.'));
}
for (const d of defectosBloqueantes) {
  const c = casoPorId.get(d.caso);
  if (c && oblig.some((r) => r._estado === 'Fallido' && lista(r.casos).includes(c.id))) continue;
  bloqueos.push(fichaCierre(d.nombre || d.titulo, c?.esperado || 'Resolver el defecto y verificar la corrección.',
    c?.obtenido || `El defecto sigue abierto (${d.estado}).`, d.causa || 'El cierre requiere verificar la corrección.'));
}
for (const o of observacionesBloqueantes) {
  bloqueos.push(fichaCierre(o.nombre || 'Validación adicional de cierre', o.esperado || 'Completar la validación obligatoria.',
    o.observado || o.texto, o.justificacion || 'La regla forma parte de los criterios de cierre acordados.'));
}
for (const herramienta of herramientasFallidas) {
  const observado = [
    +herramienta.fallidas > 0 && `${herramienta.fallidas} comprobación(es) fallida(s).`,
    +herramienta.failing_en_verde > 0 && `${herramienta.failing_en_verde} prueba(s) marcada(s) como fallo esperado siguen evidenciando un problema.`,
  ].filter(Boolean).join(' ');
  bloqueos.push(fichaCierre(herramienta.nombre, 'Ejecutar todas las comprobaciones obligatorias con éxito.', herramienta.observado || observado,
    'El resultado de la herramienta incumple el criterio de cierre.'));
}
for (const s of [...subtareasFallidas, ...subtareasSinAprobar]) {
  const tieneCasoDetallado = casos.some((c) => lista(c.subtarea).includes(s.clave) &&
    (idsOblig.has(c.id) || c.obligatorio === true) && (c.estado === 'Fallido' || c.estado === 'Bloqueado' || c.estado === 'Pendiente' || c.inestable));
  if (tieneCasoDetallado) continue;
  bloqueos.push(fichaCierre(s.tarea, s.esperado || 'Cumplir los criterios obligatorios de la subtarea.',
    s.observado || s.fundamento, s.justificacion || 'El resultado actual de la subtarea impide el cierre.'));
}
if (norm(M.estado_integracion) !== 'integrado') {
  bloqueos.push(fichaCierre('Integración de los cambios', `Cambios integrados en ${M.rama_integracion || 'la rama de integración'}.`,
    M.estado_integracion, 'La validación de cierre requiere el cambio integrado.'));
}
for (const dependencia of D.dependencias_abiertas || []) {
  bloqueos.push(fichaCierre('Dependencia abierta', 'Resolver la condición de la que depende la validación.', dependencia,
    'La dependencia impide confirmar el resultado de cierre.'));
}
if (sinAlcanceObligatorio) {
  bloqueos.push(fichaCierre('Cobertura obligatoria', 'Identificar y comprobar los criterios aplicables.',
    'El informe no registra criterios obligatorios aplicables.', 'La aprobación necesita evidencia vinculada a un criterio de cierre.'));
}

const nombreVisible = (nombre) => String(nombre ?? '')
  .replace(/^(?:\[[A-Z][A-Z0-9-]*\]\s*)+/i, '')
  .replace(/^(?:H[UT]-\d+(?:-T\d+)?|[A-Z][A-Z0-9]+-\d+)\s*(?:[·|:–—-]\s*|\s+)/i, '');
const tablaHallazgos = (filas) => tabla([
  { t: 'Hallazgo', w: '22%' }, { t: 'Esperado', w: '20%' }, { t: 'Observado', w: '21%' }, { t: 'Veredicto', w: '13%', c: 1 }, 'Justificación',
], filas.length
  ? filas.map((f) => `<tr><td><b>${esc(nombreVisible(f.nombre))}</b></td><td>${md(f.esperado || '—')}</td><td>${md(f.observado || '—')}</td>${tdS(f.resultado)}<td>${md(f.justificacion || '—')}</td></tr>`)
  : ['<tr><td colspan="5" class="nota">Sin hallazgos registrados.</td></tr>']);
const cerrados = defs.filter((d) => /^(cerrad[oa]|terminad[oa])$/.test(norm(d.estado)));
const abiertas = obs.filter(abierto);
const otrosHallazgos = [
  ...cerrados.map((d) => {
    const c = casoPorId.get(d.caso);
    return {
      nombre: d.nombre || d.titulo,
      esperado: c?.esperado || d.esperado,
      observado: c?.obtenido || d.observado,
      resultado: 'Cerrado',
      justificacion: d.reprueba || d.justificacion,
    };
  }),
  ...abiertas.filter((o) => !observacionesBloqueantes.includes(o)).map((o) => ({
    nombre: o.nombre || o.titulo || o.tipo || 'Observación de QA',
    esperado: o.esperado,
    observado: o.observado || o.texto,
    resultado: norm(o.decide) === 'po' ? 'Decisión del PO' : 'Observación',
    justificacion: o.justificacion || o.criterio_qa,
  })),
];
const noPasa = V.cierre === 'No pasa';
const filasPortada = [...bloqueos, ...otrosHallazgos].slice(0, 3);
const resumenCierre = noPasa
  ? 'El cierre exige aprobar las validaciones obligatorias y resolver los defectos abiertos del alcance.'
  : 'Se aprobaron las comprobaciones obligatorias y el alcance cumple el criterio de cierre.';
h.push(`<div class="titulo"><h1>${esc(tituloHU)}</h1>
<p>Fecha ${esc(fechaDMA(M.fecha))} · Rama ${esc(rama)} · Commit ${esc(M.commit)} · Ronda ${esc(M.ronda ?? 'sin registrar')}</p></div>
<section class="veredicto v-${V.color}"><div class="sello">Veredicto general · ${esc(V.cierre.toUpperCase())}</div>
<div class="resumen"><p><strong>${esc(resumenCierre)}</strong>${vacio(D.veredicto?.resumen) ? '' : ` ${md(D.veredicto.resumen)}`}</p>
${tablaHallazgos(filasPortada)}
</div></section>`);

const funcionales = casos.filter((c) => c.estado !== 'No aplica' && c.funcional !== false);
const funcionalesAprobados = funcionales.filter((c) => c.estado === 'Aprobado' && !c.inestable).length;
const defectosProdAbiertos = defs.filter((d) => d.producto !== false && defectoAbierto(d));
const herramientasConAprobadas = herr.filter((x) => x.usada !== false && +x.aprobadas > 0);
const detalleHerramientas = herramientasConAprobadas.slice(0, 2).map((x) => `${x.aprobadas} ${x.nombre}`).join(' + ');
const kpi = (n, label, color = 'verde') => `<div class="kpi"><div class="n ${color}">${esc(n)}</div><div class="l">${label}</div></div>`;
h.push(`<div class="kpis">
${kpi(`${funcionalesAprobados} / ${funcionales.length}`, 'casos funcionales<br>aprobados', funcionalesAprobados < funcionales.length ? 'ambar' : 'verde')}
${kpi(defectosProdAbiertos.length, `defectos abiertos${cerrados.length ? `<br>${cerrados.length} cerrados` : ''}`, defectosProdAbiertos.length ? 'rojo' : 'verde')}
${kpi(autoAprob, `pruebas automatizadas<br>aprobadas${detalleHerramientas ? ` (${esc(detalleHerramientas)}${herramientasConAprobadas.length > 2 ? ` y ${herramientasConAprobadas.length - 2} más` : ''})` : ''}${failing ? `<br>${failing} con fallo esperado` : ''}`, autoFall || failing ? 'rojo' : 'verde')}
${kpi(`${reqAprob} / ${reqs.length}`, 'requisitos aprobados<br>(RTM)', reqAprob < reqs.length ? 'ambar' : 'verde')}
${kpi(abiertas.length, `observaciones<br>(${abiertas.filter((o) => norm(o.decide) === 'po').length} para el PO)`, abiertas.length ? 'ambar' : 'verde')}
</div><p class="linea-metricas">Diseñados ${MET.disenados} · ejecutados ${MET.ejecutados} · fallidos ${MET.fallidos} · bloqueados ${MET.bloqueados} · pendientes ${MET.pendientes} · inestables ${MET.inestables} · cobertura diseñada ${MET.cobertura_disenada} % y ejecutada-aprobada ${MET.cobertura_aprobada} %</p>`);

// 1. Subtareas
h.push(`<h2>1. Subtareas y estado propuesto</h2>`);
const muestraResultado = subt.some((s) => !vacio(s.resultado));
const columnasSubtareas = [{ t: 'Subtarea', w: '11%' }, { t: 'Tarea', w: '25%' }];
if (muestraResultado) columnasSubtareas.push({ t: 'Resultado QA', w: '13%', c: 1 });
columnasSubtareas.push({ t: 'Estado propuesto', w: '12%', c: 1 }, 'Fundamento');
h.push(subt.length ? tabla(columnasSubtareas,
  subt.map((s) => {
    const fundamento = [s.observado, s.justificacion].filter(Boolean).join(' ');
    return `<tr><td class="id">${esc(s.clave)}</td><td>${esc(s.tarea)}</td>${muestraResultado ? tdS(s.resultado || '—') : ''}${tdS(s.estado)}<td>${md(fundamento || s.fundamento)}</td></tr>`;
  })) : '<p class="nota">Sin subtareas registradas.</p>');
if (Array.isArray(D.actividades_vinculadas) && D.actividades_vinculadas.length) {
  h.push('<h3>Actividades vinculadas</h3>');
  h.push(tabla([{ t: 'Ticket', w: '12%' }, 'Actividad', { t: 'Vínculo', w: '22%' }, { t: 'Estado en Jira', w: '20%' }],
    D.actividades_vinculadas.map((a) => `<tr><td class="id">${esc(a.clave)}</td><td>${esc(a.titulo)}</td><td>${esc(a.vinculo)}</td>${tdS(a.estado)}</tr>`)));
}
if (bloqueos.length > filasPortada.length) {
  h.push('<h3>Validaciones adicionales que impiden el cierre</h3>', tablaHallazgos(bloqueos.slice(filasPortada.length)));
}

// 2. Fallos previos
const fp = D.fallos_previos || [];
const nProd = fp.filter((f) => norm(f.origen) === 'producto').length;
const colFP = nProd ? 'rojo' : fp.length ? 'ambar' : 'verde';
const tituloFP = nProd ? 'Fallos previos y cómo se resolvieron' : 'Ajustes durante la ejecución';
h.push(`<div class="aviso ${colFP}"><h2>2. ${tituloFP}</h2>${
  fp.length ? fp.map((f) => `<p><b>[${esc(f.origen)}${f.etiqueta ? ` (${esc(f.etiqueta)})` : ''}].</b> <i>Síntoma:</i> ${md(f.sintoma)} <i>Causa:</i> ${md(f.causa)} <i>Solución:</i> ${md(f.solucion)}</p>`).join('')
  : '<p>La ronda se ejecutó sin ajustes de entorno ni de automatización.</p>'}</div>`);

// 3. Cobertura por CA
h.push(`<h2>3. Cobertura por criterio de aceptación</h2>`);
{
  const orden = [...new Set(reqs.map((r) => r.ca || 'Transversal'))];
  const filas = [];
  for (const ca of orden) {
    reqs.filter((r) => (r.ca || 'Transversal') === ca).forEach((r, i) => {
      const nota = [r.observacion, ...lista(r.defectos), ...casos.filter((c) => lista(r.casos).includes(c.id)).flatMap((c) => lista(c.defecto))].filter((x) => !vacio(x));
      const tag = r.obligatorio === false ? ` <span class="nota">· ${esc(r.clasificacion || 'no obligatorio')}</span>` : '';
      filas.push(`<tr><td class="id">${i === 0 ? esc(ca) : ''}</td><td>${esc(r.id)} · ${esc(r.texto)}${tag}</td><td class="nw">${esc(rangos(r.casos) || '—')}</td>${tdS(r._estado)}<td>${esc([...new Set(nota)].join(', ') || '—')}</td></tr>`);
    });
  }
  h.push(tabla([{ t: 'Criterio', w: '11%' }, 'Requisito verificado', { t: 'Casos', w: '16%' }, { t: 'Resultado', w: '12%', c: 1 }, { t: 'Obs.', w: '10%' }], filas));
}

// 4. Matriz
{
  const mz = D.matriz;
  if (mz && mz.tipo === 'roles' && (mz.filas || []).length) {
    h.push(`<h2>4. ${esc(mz.titulo || 'Matriz rol × acción verificada')}</h2>`);
    if (mz.intro) h.push(`<p class="intro">${md(mz.intro)}</p>`);
    const cols = [{ t: 'Acción', w: '20%' }, ...mz.columnas.map((c) => ({ t: c, c: 1 })), { t: 'Por qué es lo esperado', w: '21%' }, { t: 'Casos', w: '11%' }, { t: 'Resultado', w: '10%', c: 1 }];
    h.push(tabla(cols, mz.filas.map((f) => `<tr><td>${esc(f.accion)}</td>${f.valores.map((v) => `<td class="s ${clsEstado(v)}" style="white-space:normal">${esc(v).replace(/ (\d{3})$/, '<br>$1')}</td>`).join('')}<td>${md(f.porque)}</td><td>${esc(f.casos)}</td>${tdS(f.resultado)}</tr>`)));
  } else {
    const filas = (mz && mz.tipo === 'esperado' && mz.filas?.length) ? mz.filas : casos.map((c) => ({ accion: `${c.id} · ${c.tipo}`, esperado: c.esperado, obtenido: c.obtenido, casos: c.id, resultado: c.estado }));
    h.push(`<h2>4. ${esc(mz?.titulo || 'Comportamiento esperado vs. obtenido')}</h2>`);
    h.push(`<p class="intro">${md(mz?.intro || 'Cada fila compara el **comportamiento esperado** según el criterio de aceptación con lo que hizo el sistema. **Aprobado** significa que coincidió exactamente.')}</p>`);
    h.push(tabla([{ t: 'Escenario', w: '22%' }, 'Esperado', 'Obtenido', { t: 'Casos', w: '10%' }, { t: 'Resultado', w: '11%', c: 1 }],
      filas.map((f) => `<tr><td>${esc(f.accion)}</td><td>${md(f.esperado)}</td><td>${md(f.obtenido)}</td><td class="nw">${esc(f.casos)}</td>${tdS(f.resultado)}</tr>`)));
  }
  if (mz?.nota) h.push(`<p class="nota">${md(mz.nota)}</p>`);
}

// 5. Herramientas
h.push(`<h2>5. Herramientas y tipo de prueba</h2>`);
const salidaHerramienta = (x) => {
  if (x.usada === false) return tdS('No aplica');
  return `<td class="s ${(+x.fallidas || +x.failing_en_verde) ? 's-rojo' : 's-verde'}">${+x.aprobadas || 0} aprobadas · ${+x.fallidas || 0} fallidas${+x.omitidas > 0 ? ` · ${+x.omitidas} omitidas` : ''}${x.failing_en_verde ? `<br>${+x.failing_en_verde} por it.failing` : ''}${!vacio(x.html_no_disponible) ? `<br><span class="nota">HTML no disponible. ${md(x.html_no_disponible)}</span>` : ''}</td>`;
};
h.push(tabla([{ t: 'Herramienta', w: '17%' }, { t: 'Tipo de prueba', w: '24%' }, 'Por qué', { t: 'Resultado', w: '22%', c: 1 }],
  herr.map((x) => `<tr><td class="id" style="white-space:normal">${esc(x.nombre)}</td><td>${esc(x.tipo)}</td><td>${md(x.porque)}</td>${salidaHerramienta(x)}</tr>`)));
if (herr.length) h.push(`<p class="nota">${autoAprob} resultados automatizados aprobados · ${autoFall} fallidos${failing ? ` · ${failing} contabilizados por el runner como aprobados con fallo esperado` : ''}.</p>`);

// Zona de datos extra (antes de la sección 6, como en la plantilla)
if (!vacio(D.datos_extra)) h.push(`<p class="nota" style="font-size:7.8pt">${md(D.datos_extra)}</p>`);
if (defs.length) {
  h.push(`<h3>Detalle de defectos</h3>`);
  h.push(tabla([{ t: 'ID', w: '8%' }, { t: 'Jira', w: '11%' }, 'Defecto', { t: 'Sev.', w: '8%', c: 1 }, { t: 'Estado', w: '10%', c: 1 }, { t: 'Bloquea', w: '8%', c: 1 }, { t: 'Solución sugerida', w: '27%' }],
    defs.map((d) => `<tr><td class="id">${esc(d.id)}</td><td>${esc(d.jira || '—')}</td><td>${esc(d.titulo)}${d.causa ? `<br><span class="nota">${md(d.causa)}</span>` : ''}</td>${tdS(d.severidad)}${tdS(d.estado)}<td class="c">${bloqueaCierre(d) ? 'Sí' : 'No'}</td><td>${md(d.solucion_sugerida || '—')}</td></tr>`)));
}
if (D.carga && (D.carga.filas || []).length) {
  h.push(`<h3>Rendimiento y carga</h3>`);
  if (D.carga.condiciones) h.push(`<p class="nota">${md(D.carga.condiciones)}</p>`);
  h.push(tabla(['Métrica', { t: 'Meta', w: '20%' }, { t: 'Obtenido', w: '20%' }, { t: 'Resultado', w: '13%', c: 1 }],
    D.carga.filas.map((f) => `<tr><td>${esc(f.metrica)}</td><td>${esc(f.meta)}</td><td>${esc(f.obtenido)}</td>${tdS(f.resultado)}</tr>`)));
}
if ((D.retest || []).length) {
  h.push(`<h3>Retest y regresión</h3>`);
  h.push(tabla([{ t: 'Caso', w: '10%' }, 'Antes', 'Después', { t: 'Commit', w: '12%' }, { t: 'Resultado', w: '12%', c: 1 }],
    D.retest.map((r) => `<tr><td class="id">${esc(r.caso)}</td><td>${md(r.antes)}</td><td>${md(r.despues)}</td><td>${esc(r.commit || '')}</td>${tdS(r.resultado)}</tr>`)));
}
if ((D.acciones || []).length) {
  h.push(`<h3>Tickets recomendados</h3>`);
  h.push(tabla(['Acción requerida', { t: 'Tipo Jira', w: '12%' }, 'Título', { t: 'Responsable', w: '12%' }, { t: 'Prioridad', w: '10%', c: 1 }, { t: 'Bloquea', w: '8%', c: 1 }],
    D.acciones.map((a) => `<tr><td>${md(a.accion)}</td><td>${esc(a.tipo)}</td><td>${esc(a.titulo)}</td><td>${esc(a.responsable)}</td>${tdS(a.prioridad)}<td class="c">${a.bloquea_cierre ? 'Sí' : 'No'}</td></tr>`)));
}

// 6. Evidencias
h.push('<h2>6. Evidencias de ejecución</h2>');
{
  function fichaEvidencia(e) {
    const asociados = casosDeEvidencia(e);
    const subtareas = subtareasEvidencia(e, asociados);
    const estados = new Set(asociados.map((c) => c.estado));
    const estado = e.resultado_caso || (estados.size === 1 ? asociados[0].estado : estados.size > 1 ? 'Mixto' : '');
    const resultado = { Aprobado: 'Pasa', Fallido: 'No pasa' }[estado] || estado || '—';
    const regresion = historiaDeRegresion(e);
    return {
      subtareas: subtareas.join(', ') || (regresion ? `Regresión de ${regresion}` : !subt.length ? M.clave : '—'),
      casos: lista(e.casos ?? e.caso).join(', '),
      resultado,
    };
  }

  function capturaEvidencia(e) {
    let img;
    if (e._falta) img = `<div class="vacio">[Captura pendiente — BORRADOR]<br>${esc(e.archivo || '')}</div>`;
    else {
      const f = path.resolve(ALCANCE, e.archivo);
      const ext = path.extname(f).slice(1).toLowerCase().replace('jpg', 'jpeg');
      img = `<img alt="${esc(e.id)}" src="data:image/${ext};base64,${fs.readFileSync(f).toString('base64')}">`;
    }
    const ficha = fichaEvidencia(e);
    const clase = e.html ? ' ev-reporte' : norm(e.tipo).includes('visor de consola') ? ' ev-consola' : '';
    const caso = ficha.casos ? ` · ${esc(ficha.casos)}` : '';
    return `<div class="ev${clase}"><div class="cab"><b>${esc(e.id)}${caso} · ${esc(ficha.subtareas)}</b> ·
<b class="${clsEstado(ficha.resultado)}">${esc(ficha.resultado)}</b><br>
${esc(e.herramienta || e.tipo)} · ${md(e.que_muestra)}</div>
<figure>${img}</figure><figcaption>${e.html ? `HTML: ${esc(e.html)} · ` : ''}${esc(e.archivo)}</figcaption></div>`;
  }

  const capt = evs.filter((e) => e.captura);
  if (!vacio(D.nota_capturas)) h.push(`<p class="nota">${md(D.nota_capturas)}</p>`);
  if (!capt.length) h.push('<p class="nota">Sin capturas registradas.</p>');
  const restantes = new Set(capt);
  for (const grupo of D.grupos_capturas ?? []) {
    const capturasGrupo = capt.filter((e) => grupo.herramientas.includes(e.herramienta) && restantes.has(e));
    if (!capturasGrupo.length) continue;
    h.push(`<section class="evidencia-herramienta"><h3>${esc(grupo.titulo)}</h3>`);
    for (const e of capturasGrupo) {
      h.push(capturaEvidencia(e));
      restantes.delete(e);
    }
    if (grupo.resultados?.length) {
      h.push(tabla([{ t: 'Caso', w: '18%' }, 'Prueba', { t: 'Resultado', w: '18%' }],
        grupo.resultados.map((r) => `<tr><td class="id">${esc(r.caso)}</td><td>${esc(r.prueba)}</td>${tdS(r.resultado)}</tr>`)));
    }
    h.push('</section>');
  }
  for (const e of restantes) h.push(capturaEvidencia(e));
  const otras = evs.filter((e) => !e.captura);
  if (otras.length) {
    h.push('<h3>Archivos de ejecución por subtarea</h3>');
    if (!vacio(D.nota_salidas)) h.push(`<p class="nota">${md(D.nota_salidas)}</p>`);
    h.push(tabla([{ t: 'Evidencia / caso', w: '15%' }, { t: 'Subtarea', w: '13%' }, { t: 'Resultado', w: '12%' }, { t: 'Herramienta y salida', w: '24%' }, 'Archivo y contenido'],
      otras.map((e) => {
        const ficha = fichaEvidencia(e);
        const archivo = e.nombre_adjunto || (e.archivo ? path.basename(e.archivo) : '—');
        return `<tr><td class="id" style="white-space:normal">${esc(e.id)}<br><span class="nota">${esc(ficha.casos)}</span></td>
<td>${esc(ficha.subtareas)}</td>${tdS(ficha.resultado)}
<td><b>${esc(e.herramienta || '—')}</b><br>${esc(e.tipo)}</td>
<td style="overflow-wrap:anywhere"><b>${esc(archivo)}</b><br>${md(e.que_muestra)}${e.html ? `<br>HTML: ${esc(e.html)}` : ''}</td></tr>`;
      })));
  }
}

// 7. Observaciones
h.push(`<h2>7. Observaciones</h2>`);
h.push(obs.length ? tabla([{ t: 'ID', w: '9%' }, 'Observación', { t: 'Decide', w: '9%', c: 1 }],
  obs.map((o) => `<tr><td class="id">${esc(o.id)}</td><td>${md(o.texto)}${o.tipo ? ` <span class="nota">· ${esc(o.tipo)}</span>` : ''}${o.criterio_qa ? `<br><b>Criterio QA.</b> ${md(o.criterio_qa)}` : ''}</td>${tdS(o.decide)}</tr>`)) : '<p class="nota">Sin observaciones.</p>');

// 8. Conclusión
const conclusion = String(D.conclusion || '').replace(
  /^\s*(?:\*\*)?Veredicto general\s*[:·]\s*(?:NO PASA|S[IÍ] PASA|NO APTO|APTO CON OBSERVACIONES|APTO|PENDIENTE DE VALIDACI[ÓO]N)\s*\.?(?:\*\*)?\s*/iu, '');
h.push(`<h2>8. Conclusión y pendientes</h2><p><b>Veredicto general · ${esc(V.cierre.toUpperCase())}</b></p>${conclusion ? `<p>${md(conclusion)}</p>` : ''}`);
const pend = D.pendientes || [];
if (pend.length) h.push(tabla([{ t: '#', w: '4%' }, 'Pendiente', { t: 'Responsable', w: '12%', c: 1 }], pend.map((p, i) => `<tr><td>${i + 1}</td><td>${md(p.texto)}</td>${tdS(p.responsable)}</tr>`)));

// Ensamblado
const plantilla = fs.readFileSync(PLANTILLA, 'utf8');
const bloque = (n) => { const m = new RegExp(`<!--${n}-->([\\s\\S]*?)<!--/${n}-->`).exec(plantilla); if (!m) { console.error(`ERROR: la plantilla no tiene el bloque ${n}`); process.exit(2); } return m[1]; };
const sello = M.sello || `Creado por ${M.responsable_qa || 'Elliot_QA'} | Aseguramiento de Calidad`;
const tok = {
  TITULO_DOC: `Informe de QA · ${tituloHU}`,
  BANDA_IZQ: `${String(M.proyecto).toUpperCase()}  ·  Informe de QA`,
  BANDA_DER: `${M.hu} · Evidencia de ${M.subtarea_qa.clave}`,
  PIE_IZQ: `Informe QA ${M.hu} · v${M.version} · ${fechaDMA(M.fecha)} · ${sello}`,
};
const rep = (s) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => (k === 'CONTENIDO' ? h.join('\n') : esc(tok[k] ?? '')));
const html = rep(plantilla.replace(/<!--CABECERA-->[\s\S]*?<!--\/CABECERA-->|<!--PIE-->[\s\S]*?<!--\/PIE-->/g, ''));
const cabecera = rep(bloque('CABECERA')).replace(/&amp;nbsp;/g, '&nbsp;');
const pie = rep(bloque('PIE'));

const base = `Informe_QA_${M.clave}_${M.hu}_v${M.version}`;
const salidaPorDefecto = path.join(ALCANCE, '_trabajo', esCeneris ? M.informe_archivo : `${base}.pdf`);
const SALIDA = path.resolve(A.salida || salidaPorDefecto);
const PNGDIR = path.resolve(A['png-dir'] || path.join(ALCANCE, '_local', 'revision_informe', base));
if (fs.existsSync(SALIDA) && !A.flags.has('sobrescribir')) {
  console.error(`ERROR: ya existe ${SALIDA}. Versiona (sube meta.version) en lugar de sobrescribir, o usa --sobrescribir si es un borrador propio.`);
  process.exit(1);
}
fs.mkdirSync(PNGDIR, { recursive: true });
fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
const HTMLTMP = path.join(PNGDIR, `${base}.html`);
fs.writeFileSync(HTMLTMP, html);

// ───────────────────────── PDF ─────────────────────────
const PDF_OPTS = { format: 'A4', landscape: false, printBackground: true, displayHeaderFooter: true, headerTemplate: cabecera, footerTemplate: pie,
  margin: { top: '19mm', bottom: '15mm', left: '0mm', right: '0mm' }, preferCSSPageSize: false };

const AUDITORIA = `(() => {
  const r = { desbordes: [], imagenes_rotas: [] };
  for (const el of document.querySelectorAll('td,th,p,div,h1,h2,h3,figcaption')) {
    if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== 'visible') r.desbordes.push((el.innerText||'').slice(0,60));
  }
  const ancho = document.body.clientWidth;
  for (const t of document.querySelectorAll('table,img,figure')) if (t.scrollWidth > ancho + 2) r.desbordes.push(t.tagName + ' más ancho que la página: ' + (t.innerText||t.alt||'').slice(0,50));
  for (const i of document.images) if (!i.complete || i.naturalWidth === 0) r.imagenes_rotas.push(i.alt || i.src.slice(0,40));
  return r;
})()`;

function candidatosNavegador() {
  const c = [process.env.QA_CHROME_PATH];
  if (process.platform === 'win32') {
    const pf = [process.env['PROGRAMFILES(X86)'], process.env.PROGRAMFILES, process.env.LOCALAPPDATA].filter(Boolean);
    for (const b of pf) c.push(path.join(b, 'Microsoft/Edge/Application/msedge.exe'), path.join(b, 'Google/Chrome/Application/chrome.exe'));
  } else if (process.platform === 'darwin') {
    c.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  } else {
    c.push('/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  }
  return c.filter((p) => p && fs.existsSync(p));
}

function cargarPlaywright() {
  const dirs = [process.cwd(), ALCANCE, DIR_SCRIPT];
  // sube desde el alcance buscando package.json (raíz del repo, frontend/, backend/, e2e/)
  let d = ALCANCE;
  for (let i = 0; i < 6; i++) { d = path.dirname(d); for (const s of ['', 'frontend', 'backend', 'e2e']) dirs.push(path.join(d, s)); }
  for (const dir of dirs) for (const mod of ['playwright', '@playwright/test', 'playwright-core']) {
    try { const req = createRequire(path.join(dir, 'noop.js')); const p = req(mod); if (p.chromium) return { pw: p, desde: `${mod} (${dir})` }; } catch {}
  }
  return null;
}

async function pdfConPlaywright(pw, pdfRenderizado) {
  let browser, via = 'Chromium de Playwright';
  try { browser = await pw.chromium.launch(); }
  catch (e) {
    const exe = candidatosNavegador()[0];
    if (!exe) throw new Error(`Playwright sin navegador instalado y sin Chrome/Edge local (${e.message.split('\n')[0]})`);
    browser = await pw.chromium.launch({ executablePath: exe }); via = `navegador instalado (${exe})`;
  }
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(HTMLTMP).href, { waitUntil: 'load' });
    await page.emulateMedia({ media: 'print' });
    const audit = await page.evaluate(AUDITORIA);
    await page.pdf({ path: pdfRenderizado, ...PDF_OPTS });
    return { via, audit };
  } finally { await browser.close(); }
}

// Respaldo sin Playwright: Chrome/Edge por DevTools Protocol (Node ≥ 22 trae WebSocket global)
async function pdfConCDP(pdfRenderizado) {
  const exe = candidatosNavegador()[0];
  if (!exe) throw new Error('no hay Playwright ni Chrome/Edge instalado');
  if (typeof WebSocket === 'undefined') throw new Error('sin Playwright, el respaldo por DevTools necesita Node ≥ 22 (WebSocket global)');
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-cdp-'));
  const proc = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const wsUrl = await new Promise((res, rej) => {
      let buf = ''; const t = setTimeout(() => rej(new Error('el navegador no abrió DevTools')), 20000);
      proc.stderr.on('data', (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(t); res(m[1]); } });
    });
    const port = new URL(wsUrl).port;
    const lst = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const pg = lst.find((x) => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const pend = new Map(); const eventos = [];
    ws.onmessage = (m) => { const x = JSON.parse(m.data); if (x.id && pend.has(x.id)) { pend.get(x.id)(x); pend.delete(x.id); } else eventos.push(x.method); };
    const cmd = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, (x) => (x.error ? rej(new Error(x.error.message)) : res(x.result))); ws.send(JSON.stringify({ id: i, method, params })); });
    await cmd('Page.enable');
    await cmd('Page.navigate', { url: pathToFileURL(HTMLTMP).href });
    for (let i = 0; i < 100 && !eventos.includes('Page.loadEventFired'); i++) await new Promise((r) => setTimeout(r, 100));
    await cmd('Emulation.setEmulatedMedia', { media: 'print' });
    const audit = JSON.parse((await cmd('Runtime.evaluate', { expression: `JSON.stringify(${AUDITORIA})`, returnByValue: true })).result.value);
    const mm = (v) => parseFloat(v) / 25.4;
    const r = await cmd('Page.printToPDF', { printBackground: true, displayHeaderFooter: true, headerTemplate: cabecera, footerTemplate: pie,
      paperWidth: 8.27, paperHeight: 11.69, marginTop: mm(PDF_OPTS.margin.top), marginBottom: mm(PDF_OPTS.margin.bottom), marginLeft: 0, marginRight: 0 });
    fs.writeFileSync(pdfRenderizado, Buffer.from(r.data, 'base64'));
    ws.close();
    return { via: `DevTools de ${path.basename(exe)} (sin Playwright)`, audit };
  } finally { proc.kill(); try { fs.rmSync(perfil, { recursive: true, force: true }); } catch {} }
}

// ───────────────────────── PNG por página ─────────────────────────
function rasterizar() {
  for (const f of fs.readdirSync(PNGDIR)) if (/^pagina-\d+\.png$/.test(f)) fs.unlinkSync(path.join(PNGDIR, f));
  const r = spawnSync('pdftoppm', ['-r', '80', '-png', SALIDA, path.join(PNGDIR, 'pagina')], { encoding: 'utf8' });
  if (r.status === 0) return 'pdftoppm';
  const py = process.platform === 'win32' ? 'python' : 'python3';
  const code = `import fitz,sys,os\nd=fitz.open(sys.argv[1])\nfor i,p in enumerate(d): p.get_pixmap(dpi=80).save(os.path.join(sys.argv[2],'pagina-%d.png'%(i+1)))`;
  const r2 = spawnSync(py, ['-c', code, SALIDA, PNGDIR], { encoding: 'utf8' });
  if (r2.status === 0) return 'PyMuPDF';
  return null;
}

// ───────────────────────── main ─────────────────────────
(async () => {
  let res;
  const pw = cargarPlaywright();
  const temporal = adjuntarOriginales ? fs.mkdtempSync(path.join(os.tmpdir(), 'qa-pdf-')) : null;
  const pdfRenderizado = temporal ? path.join(temporal, 'renderizado.pdf') : SALIDA;
  try {
    res = pw ? await pdfConPlaywright(pw.pw, pdfRenderizado) : await pdfConCDP(pdfRenderizado);
    if (pw) res.via += ` · módulo ${pw.desde}`;
  } catch (e) {
    console.error(`DEPENDENCIA: no se pudo generar el PDF — ${e.message}. No se instala nada sin autorización: instala Playwright (npx playwright install chromium) o define QA_CHROME_PATH.`);
    if (temporal) fs.rmSync(temporal, { recursive: true, force: true });
    return void (process.exitCode = 2);
  }
  if (temporal) {
    const python = process.env.QA_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
    const resultado = spawnSync(python, ['-X', 'utf8', path.join(DIR_SCRIPT, 'adjuntar_evidencias.py'),
      A.datos, ALCANCE, pdfRenderizado, SALIDA, ...(A.flags.has('sobrescribir') ? ['--sobrescribir'] : [])],
      { encoding: 'utf8' });
    fs.rmSync(temporal, { recursive: true, force: true });
    if (resultado.status !== 0) {
      console.error(`No se pudo adjuntar la evidencia original: ${resultado.stderr?.trim() || resultado.error?.message || 'error de Python'}`);
      return void (process.exitCode = 2);
    }
    res.adjuntos = Number(resultado.stdout.trim());
  }
  const rast = rasterizar();
  const pngs = fs.readdirSync(PNGDIR).filter((f) => /^pagina-\d+\.png$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/))).map((f) => path.join(PNGDIR, f));
  const problemas = [...res.audit.desbordes.map((x) => `desborde: ${x}`), ...res.audit.imagenes_rotas.map((x) => `imagen rota: ${x}`)];
  const salida = {
    pdf: SALIDA, html_intermedio: HTMLTMP, conversion: res.via, rasterizado: rast || 'NO DISPONIBLE',
    ...(adjuntarOriginales ? { adjuntos_originales_verificados: res.adjuntos } : {}),
    paginas_png: pngs, veredicto: V.valor, motivos: V.motivos, metricas: MET, avisos, problemas_maquetacion: problemas,
    siguiente_paso: rast ? 'Revisa visualmente cada PNG (tablas cortadas sin encabezado, texto superpuesto, desbordes, imágenes rotas) antes de declarar terminado el informe.' : 'Falta pdftoppm o PyMuPDF: el informe NO puede declararse terminado sin revisar las páginas en PNG.',
  };
  console.log(JSON.stringify(salida, null, 2));
  process.exit(!rast || problemas.length || BORRADOR ? 3 : 0);
})();
