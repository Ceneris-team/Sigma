// SIG-818 · HT-88: verificaciones que no son pruebas de Jest.
//
//   CP-106 · un origen nuevo sin parser no compila; no quedan 'crowcon'/'blackline' fuera del registro.
//   CP-110 · backend y frontend compilan con los tipos del contrato único.
//   CP-115 · lint del módulo (backend) y de la pantalla (frontend) sin errores.
//   CP-116 · las pruebas detectan un cambio de regla (mutación) y el código queda restaurado.
//
// Uso (desde backend/): node qa/sigma/scripts_ht88/verificaciones.mjs
// Deja 03_Evidencias/HT-88/verificaciones.html y verificaciones.json.
// Cada mutación se aplica a una copia en memoria del archivo, se prueba y se
// restaura el original byte a byte; al final se comprueba con git que no queda
// ningún cambio en el código.
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const raiz = path.resolve(backend, '..');
const frontend = path.join(raiz, 'frontend');
const mon = path.join(backend, 'src', 'modules', 'monitoreo');
const salida = path.join(backend, 'qa', 'sigma', '03_Evidencias', 'HT-88');
mkdirSync(salida, { recursive: true });

const commit = execSync('git rev-parse --short HEAD', { cwd: raiz }).toString().trim();
const resultados = [];

function correr(cmd, cwd) {
  const r = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { codigo: r.status, texto: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

function registrar(caso, comprobacion, comando, esperado, obtenido, aprobado, extracto) {
  resultados.push({ caso, comprobacion, comando, esperado, obtenido, aprobado, extracto: extracto.slice(0, 2500) });
  console.log(`${aprobado ? 'OK  ' : 'FALLA'} ${caso} · ${comprobacion} · ${obtenido}`);
}

/** Aplica `cambio` al archivo, ejecuta `prueba` y restaura el original pase lo que pase. */
function conMutacion(archivo, cambio, prueba) {
  const original = readFileSync(archivo);
  const texto = original.toString('utf8');
  const mutado = cambio(texto);
  if (mutado === texto) throw new Error(`La mutación no cambió ${archivo}`);
  writeFileSync(archivo, mutado);
  try {
    return prueba();
  } finally {
    writeFileSync(archivo, original);
  }
}

// ── CP-106 ───────────────────────────────────────────────────────────────────
{
  const permitidos = new Set([
    'analisis-datos-parser-blackline.ts',
    'analisis-datos-parser-crowcon.ts',
    'analisis-datos.contrato.ts',
  ]);
  const hallazgos = [];
  const archivos = [
    ...readdirSync(mon).map((f) => path.join(mon, f)),
    ...readdirSync(path.join(mon, 'ia')).map((f) => path.join(mon, 'ia', f)),
  ].filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts') && !permitidos.has(path.basename(f)));
  for (const f of archivos) {
    readFileSync(f, 'utf8').split(/\r?\n/).forEach((linea, i) => {
      const codigo = linea.trim();
      if (codigo.startsWith('*') || codigo.startsWith('//') || codigo.startsWith('/*')) return;
      if (/['"](crowcon|blackline)['"]/i.test(codigo)) hallazgos.push(`${path.basename(f)}:${i + 1}: ${codigo}`);
    });
  }
  registrar('CP-106', 'Ningún archivo de código compara con el nombre de un fabricante',
    "Búsqueda de 'crowcon'/'blackline' entre comillas en monitoreo/*.ts e ia/*.ts, sin specs, comentarios, los dos parsers ni el contrato",
    '0 coincidencias', `${hallazgos.length} coincidencias en ${archivos.length} archivos revisados`,
    hallazgos.length === 0, hallazgos.join('\n') || 'Sin coincidencias.');
}
{
  const contrato = path.join(mon, 'analisis-datos.contrato.ts');
  const r = conMutacion(contrato,
    (t) => t.replace("export type OrigenLecturas = 'blackline' | 'crowcon';", "export type OrigenLecturas = 'blackline' | 'crowcon' | 'hanwei';"),
    () => correr('npx tsc --noEmit -p tsconfig.json', backend));
  const enRegistro = /analisis-datos-parsers\.ts.*\n?.*hanwei/i.test(r.texto) || (r.texto.includes('analisis-datos-parsers.ts') && r.texto.includes('hanwei'));
  registrar('CP-106', "Agregar 'hanwei' al contrato sin registrar su parser no compila",
    "Se añade | 'hanwei' a OrigenLecturas y se corre npx tsc --noEmit -p tsconfig.json (backend); luego se restaura",
    'tsc falla y el error apunta al registro (analisis-datos-parsers.ts) nombrando hanwei',
    `tsc salió con código ${r.codigo}; error en el registro: ${enRegistro ? 'sí' : 'no'}`,
    r.codigo !== 0 && enRegistro, r.texto);
}
{
  const contrato = path.join(mon, 'analisis-datos.contrato.ts');
  const r = conMutacion(contrato,
    (t) => t.replace("  | 'crowcon'\n  | 'desconocido';", "  | 'crowcon'\n  | 'hanwei-log'\n  | 'desconocido';").replace("  | 'crowcon'\r\n  | 'desconocido';", "  | 'crowcon'\r\n  | 'hanwei-log'\r\n  | 'desconocido';"),
    () => correr('npx tsc --noEmit -p tsconfig.json', backend));
  const enRegistro = r.texto.includes('analisis-datos-parsers.ts') && r.texto.includes('hanwei-log');
  registrar('CP-106', 'Un tipo de export nuevo sin parser que lo produzca no compila',
    "Se añade | 'hanwei-log' a TipoExport y se corre npx tsc --noEmit -p tsconfig.json; luego se restaura",
    'tsc falla en analisis-datos-parsers.ts nombrando hanwei-log',
    `tsc salió con código ${r.codigo}; error en el registro: ${enRegistro ? 'sí' : 'no'}`,
    r.codigo !== 0 && enRegistro, r.texto);
}
{
  const contrato = path.join(mon, 'analisis-datos.contrato.ts');
  const r = conMutacion(contrato,
    (t) => t.replace("export type OrigenLecturas = 'blackline' | 'crowcon';", "export type OrigenLecturas = 'blackline' | 'crowcon' | 'hanwei';"),
    () => correr('npx tsc --noEmit -p tsconfig.json', frontend));
  registrar('CP-106', 'El frontend también avisa de que falta darle nombre al fabricante nuevo',
    "Misma mutación del contrato y npx tsc --noEmit -p tsconfig.json en frontend/; luego se restaura",
    'tsc del frontend falla (el selector de marca no conoce hanwei)',
    `tsc salió con código ${r.codigo}`, r.codigo !== 0, r.texto);
}

// ── CP-110 ───────────────────────────────────────────────────────────────────
for (const [nombre, cwd] of [['backend', backend], ['frontend', frontend]]) {
  const r = correr('npx tsc --noEmit -p tsconfig.json', cwd);
  registrar('CP-110', `${nombre} compila con los tipos de analisis-datos.contrato.ts`,
    `npx tsc --noEmit -p tsconfig.json (${nombre}/)`, 'Código 0, sin errores',
    `Código ${r.codigo}`, r.codigo === 0, r.texto || 'Sin salida: sin errores.');
}

// ── CP-115 ───────────────────────────────────────────────────────────────────
{
  const r = correr('npx eslint "src/modules/monitoreo/analisis-datos*.ts" src/modules/monitoreo/detectores-importacion.ts -f json', backend);
  let errores = -1, avisos = -1, archivos = 0;
  try {
    const json = JSON.parse(r.texto.slice(r.texto.indexOf('[')));
    archivos = json.length;
    errores = json.reduce((s, f) => s + f.errorCount, 0);
    avisos = json.reduce((s, f) => s + f.warningCount, 0);
  } catch { /* se informa abajo */ }
  registrar('CP-115', 'Lint del módulo de análisis (backend), Prettier incluido',
    'npx eslint "src/modules/monitoreo/analisis-datos*.ts" src/modules/monitoreo/detectores-importacion.ts',
    '0 errores', `${archivos} archivos, ${errores} errores, ${avisos} avisos`, errores === 0, `${archivos} archivos revisados.`);
}
{
  const r = correr('npx eslint "app/(espacios)/espacios/[codigo]/(app)/analisis-datos" modules/monitoreo', frontend);
  registrar('CP-115', 'Lint de la pantalla de análisis y su API (frontend)',
    'npx eslint "app/(espacios)/espacios/[codigo]/(app)/analisis-datos" modules/monitoreo',
    'Código 0', `Código ${r.codigo}`, r.codigo === 0, r.texto || 'Sin salida: sin errores ni avisos.');
}

// ── CP-116 ───────────────────────────────────────────────────────────────────
const jest = (patron) => correr(`npx jest --ci --runInBand "${patron}"`, backend);
const resumenJest = (t) => (t.match(/Tests:.*$/m) ?? ['Tests: sin resumen'])[0];
const mutaciones = [
  {
    nombre: 'Cruce estricto: <= pasa a < en el límite inferior (TS y SQL)',
    archivo: path.join(mon, 'analisis-datos-cruce.ts'),
    cambio: (t) => t.replace('valor <= limiteInferior;', 'valor < limiteInferior;')
      .replace('${valor} <= ${limiteInferior})', '${valor} < ${limiteInferior})'),
    patron: 'analisis-datos-cruce',
  },
  {
    nombre: 'Fecha: se acepta una hora mayor que 23 en Device Report y Crowcon',
    archivo: path.join(mon, 'analisis-datos-parseo-comun.ts'),
    cambio: (t) => t.replace('if (h > 23) return null;', ''),
    patron: 'analisis-datos-regresion-origenes',
  },
  {
    nombre: 'Jornada del TWA: la norma pasa de 8 h a 7 h',
    archivo: path.join(mon, 'analisis-datos-jornada-twa.ts'),
    cambio: (t) => t.replace('export const JORNADA_NORMA_H = 8;', 'export const JORNADA_NORMA_H = 7;'),
    patron: 'qa-cp-(jornada|exposicion)',
  },
  {
    nombre: 'Registro: Crowcon deja de reconocer los .csv',
    archivo: path.join(mon, 'analisis-datos-parser-crowcon.ts'),
    cambio: (t) => t.replace('/\\.csv$/i.test(nombreArchivo)', '/\\.tsv$/i.test(nombreArchivo)'),
    patron: 'analisis-datos-(parsers|regresion-origenes)',
  },
];
for (const m of mutaciones) {
  const r = conMutacion(m.archivo, m.cambio, () => jest(m.patron));
  registrar('CP-116', `Mutación detectada: ${m.nombre}`,
    `${path.basename(m.archivo)} mutado; npx jest --ci --runInBand "${m.patron}"; archivo restaurado`,
    'Jest falla (código distinto de 0)', `${resumenJest(r.texto)} · código ${r.codigo}`,
    r.codigo !== 0, r.texto.split(/\r?\n/).filter((l) => /✕|×|●|Tests:/.test(l)).slice(0, 25).join('\n'));
}
{
  const r = correr('git status --porcelain -- src', backend);
  const lineas = r.texto.split(/\r?\n/).filter((l) => l.trim());
  const deCodigo = lineas.filter((l) => !l.includes('.spec.ts') && !l.includes('__snapshots__'));
  registrar('CP-116', 'El código de producción queda igual que antes de las mutaciones',
    'git status --porcelain -- src (backend/)', '0 archivos de código con cambios (solo pueden aparecer specs de QA)',
    `${deCodigo.length} archivos de código con cambios · ${lineas.length - deCodigo.length} specs/instantáneas con los IDs de caso de QA, sin commit`,
    deCodigo.length === 0, r.texto.trim() || 'Sin cambios.');
}

// ── Informe ──────────────────────────────────────────────────────────────────
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ok = resultados.filter((r) => r.aprobado).length;
const fecha = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
const filas = resultados.map((r, i) => `
<tr class="${r.aprobado ? 'passed' : 'failed'}">
  <td>${i + 1}</td><td><b>${r.caso}</b></td><td>${esc(r.comprobacion)}</td>
  <td class="cmd">${esc(r.comando)}</td><td>${esc(r.esperado)}</td><td>${esc(r.obtenido)}</td>
  <td class="res">${r.aprobado ? 'Aprobado' : 'Fallido'}</td>
</tr>
<tr class="detalle"><td></td><td colspan="6"><details><summary>Salida</summary><pre>${esc(r.extracto)}</pre></details></td></tr>`).join('');
writeFileSync(path.join(salida, 'verificaciones.html'), `<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>HT-88 · verificaciones estáticas y de mutación</title>
<style>
body{font-family:Segoe UI,Arial,sans-serif;margin:24px;color:#1f2933}
h1{font-size:20px;color:#1F3A5F;margin:0 0 4px}
.meta{color:#5B6770;font-size:13px;margin-bottom:14px}
.resumen{display:inline-block;padding:6px 12px;border-radius:4px;font-weight:600;background:${ok === resultados.length ? '#E3F3EA;color:#1E7B4A' : '#F8E7E7;color:#8A2D2D'}}
table{border-collapse:collapse;width:100%;font-size:12.5px;margin-top:14px}
th{background:#1F3A5F;color:#fff;text-align:left;padding:6px}
td{padding:6px;border-bottom:1px solid #D5DBE1;vertical-align:top}
.cmd{font-family:Consolas,monospace;font-size:11.5px;color:#33536F}
tr.passed .res{color:#1E7B4A;font-weight:600}
tr.failed .res{color:#8A2D2D;font-weight:600}
tr.detalle td{border-bottom:2px solid #D5DBE1;padding-top:0}
pre{white-space:pre-wrap;font-size:11px;background:#F4F6F8;padding:8px;max-height:260px;overflow:auto}
</style></head><body>
<h1>HT-88 · verificaciones estáticas y de mutación (SIG-818)</h1>
<div class="meta">${esc(fecha)} · commit ${commit} (qa_jorge) · local · node qa/sigma/scripts_ht88/verificaciones.mjs</div>
<div class="resumen">${ok} de ${resultados.length} comprobaciones aprobadas · ${resultados.length - ok} fallidas</div>
<table><thead><tr><th>#</th><th>Caso</th><th>Comprobación</th><th>Comando</th><th>Esperado</th><th>Obtenido</th><th>Resultado</th></tr></thead>
<tbody>${filas}</tbody></table></body></html>`);
writeFileSync(path.join(salida, 'verificaciones.json'), JSON.stringify({ fecha, commit, resultados }, null, 2));
console.log(`\n${ok}/${resultados.length} aprobadas → ${path.join(salida, 'verificaciones.html')}`);
process.exit(ok === resultados.length ? 0 : 1);
