/**
 * SS-55 / HT-32 · QA ronda 1 · verificación independiente del servicio unificado de PDF.
 *
 * No reutiliza los specs del desarrollador: ataca la lista blanca del sobre, los
 * límites del renderizador, el escáner AST del frontend con fuentes maliciosas
 * fabricadas aquí, el resumidor de p95 con archivos corruptos y la caída del
 * servicio sin Redis. Solo lectura; no toca la base de datos ni la red.
 *
 * Uso (desde backend/, con `npm run build` hecho):
 *   node qa/sigma/scripts_ss55/qa-ss55-pdf-unificado.mjs
 */
import { createRequire } from 'node:module';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
const RAIZ = path.resolve(process.cwd());
const d = (p) => require(path.join(RAIZ, 'dist/src/pdf-worker', p));

const contrato = d('contrato.js');
const contexto = d('contexto.js');
const html = d('html.js');
const escaner = await import(
  pathToFileURL(path.join(RAIZ, 'scripts/verificar-pdf-frontend.mjs')).href
);
const p95 = await import(
  pathToFileURL(path.join(RAIZ, 'scripts/resumir-p95-cadenas.mjs')).href
);

const resultados = [];
let fallos = 0;
function registrar(cp, titulo, ok, esperado, obtenido) {
  resultados.push({ cp, titulo, ok, esperado, obtenido });
  if (!ok) fallos += 1;
  console.log(
    `${ok ? 'PASA ' : 'FALLA'} ${cp} · ${titulo}\n       esperado: ${esperado}\n       obtenido: ${obtenido}`,
  );
}
const lanza = async (fn) => {
  try {
    await fn();
    return null;
  } catch (e) {
    return e;
  }
};
const sobre = (extra = {}) => ({
  version: 1,
  id: randomUUID(),
  tenantId: randomUUID(),
  tipo: 'cadena',
  metodo: 'generar',
  argumentos: [{}],
  venceEn: Date.now() + 30000,
  ...extra,
});

// ───────── CP-494 · lista blanca del sobre
{
  const ataques = [
    ['método ajeno al catálogo', { metodo: 'generarLoQueSea' }],
    ['método heredado de Object', { metodo: 'constructor' }],
    ['acceso a __proto__', { metodo: '__proto__' }],
    ['toString del prototipo', { metodo: 'toString' }],
    ['método de otro tipo (informe en cadena)', { metodo: 'generarPdf' }],
    ['tipo inexistente', { tipo: 'exportar', metodo: 'generar' }],
    ['id que no es UUID', { id: '../../etc/passwd' }],
    ['tenant que no es UUID', { tenantId: 'otro-programa' }],
    ['sobre vencido', { venceEn: Date.now() - 1 }],
    ['venceEn no numérico', { venceEn: Number.NaN }],
    ['argumentos que no son lista', { argumentos: { 0: {} } }],
  ];
  let rechazados = 0;
  for (const [nombre, extra] of ataques) {
    let rechazado = false;
    try {
      contrato.validarSolicitud(sobre(extra));
    } catch {
      rechazado = true;
    }
    if (rechazado) rechazados += 1;
    else console.log(`       ATAQUE ACEPTADO: ${nombre}`);
  }
  registrar(
    'CP-494',
    'validarSolicitud rechaza métodos y sobres fuera del contrato',
    rechazados === ataques.length,
    `${ataques.length} rechazos`,
    `${rechazados} rechazos`,
  );
  const grande = sobre({ argumentos: ['x'.repeat(13 * 1024 * 1024)] });
  const e = await lanza(() => contrato.validarSolicitud(grande));
  registrar(
    'CP-494',
    'un sobre mayor que MAX_ENTRADA (12 MiB) se rechaza',
    !!e,
    'error "Solicitud PDF demasiado grande"',
    e ? e.message : 'aceptado',
  );
  const bueno = sobre();
  const e2 = await lanza(() => contrato.validarSolicitud(bueno));
  registrar(
    'CP-494',
    'un sobre legítimo de los 17 métodos de cadena se acepta',
    !e2 && contrato.METODOS_CADENA.length === 17,
    '17 métodos y sobre válido aceptado',
    `${contrato.METODOS_CADENA.length} métodos · ${e2 ? e2.message : 'aceptado'}`,
  );
}

// ───────── CP-490 · el renderizador solo vive dentro del worker
{
  const e = await lanza(() => html.renderizarHtml('<p>fuera</p>'));
  registrar(
    'CP-490',
    'renderizarHtml llamado desde la API falla antes de abrir Chromium',
    !!e && /worker PDF independiente/.test(e.message),
    'error de contexto de worker',
    e ? e.message : 'generó el PDF fuera del worker',
  );
}

// ───────── CP-491 · límites de entrada del renderizador
{
  const casos = [
    ['entrada que no es texto', 12345],
    ['HTML de 8 MiB + 1 byte', 'x'.repeat(8 * 1024 * 1024 + 1)],
  ];
  let ok = 0;
  for (const [nombre, entrada] of casos) {
    const e = await lanza(() =>
      contexto.ejecutarEnWorkerPdf(() => html.renderizarHtml(entrada)),
    );
    if (e && /HTML inválido/.test(e.message)) ok += 1;
    else console.log(`       LÍMITE NO APLICADO: ${nombre}`);
  }
  registrar(
    'CP-491',
    'el renderizador rechaza entradas inválidas y mayores de 8 MiB sin abrir el navegador',
    ok === casos.length,
    '2 rechazos con "HTML inválido"',
    `${ok} rechazos`,
  );
}

// ───────── CP-498 · el escáner del frontend detecta lo que prohíbe
{
  const maliciosos = [
    ['import directo de jsPDF', `import { jsPDF } from 'jspdf';\nexport const a = 1;`],
    ['import de subruta de pdfkit', `import PDF from 'pdfkit/js/pdfkit.standalone';\nexport const b = PDF;`],
    ['import dinámico', `export async function f(){ const m = await import('pdf-lib'); return m; }`],
    ['require de html2pdf', `const h = require('html2pdf.js');\nmodule.exports = h;`],
    ['re-export de @react-pdf', `export * from '@react-pdf/renderer';`],
    ['impresión del navegador', `export function p(){ window.print(); }`],
    ['impresión por globalThis', `export function p(){ globalThis.print(); }`],
    ['constructor jsPDF', `export function g(){ return new jsPDF(); }`],
    ['PDFDocument.create', `export async function g(){ return PDFDocument.create(); }`],
    ['playwright en el navegador', `import { chromium } from 'playwright';\nexport const c = chromium;`],
  ];
  let detectados = 0;
  for (const [nombre, codigo] of maliciosos) {
    const h = escaner.generadoresEnFuente(codigo, 'malicioso.tsx');
    if (h.length > 0) detectados += 1;
    else console.log(`       NO DETECTADO: ${nombre}`);
  }
  registrar(
    'CP-498',
    'el escáner AST detecta cada forma de generar PDF en el navegador',
    detectados === maliciosos.length,
    `${maliciosos.length} detecciones`,
    `${detectados} detecciones`,
  );
  const permitidos = [
    ['lector pdf.js', `import * as pdfjs from 'pdfjs-dist';\nexport const v = pdfjs;`],
    ['descarga del backend', `export async function d(){ const r = await fetch('/api/informes/1/pdf'); return r.blob(); }`],
    ['texto que menciona jspdf', `export const nota = 'no usamos jspdf en el navegador';`],
  ];
  let limpios = 0;
  for (const [nombre, codigo] of permitidos) {
    const h = escaner.generadoresEnFuente(codigo, 'permitido.tsx');
    if (h.length === 0) limpios += 1;
    else console.log(`       FALSO POSITIVO: ${nombre} → ${JSON.stringify(h)}`);
  }
  registrar(
    'CP-498',
    'el escáner no marca lectura con pdf.js ni descargas del backend',
    limpios === permitidos.length,
    '0 falsos positivos',
    `${permitidos.length - limpios} falsos positivos`,
  );
}

// ───────── CP-502 · resumen de p95 ante datos imperfectos
{
  const exito = (ms) => ({ evento: 'cadena_pdf_generada', ms, exito: true });
  const veinte = Array.from({ length: 20 }, (_, i) => exito(1000 + i));
  const r1 = p95.resumir(veinte);
  registrar(
    'CP-502',
    'veinte éxitos rápidos cumplen el criterio de ADR-007',
    r1.cumple === true && r1.muestras === 20,
    'cumple=true con 20 muestras',
    `cumple=${r1.cumple} muestras=${r1.muestras} p95=${r1.p95Ms}`,
  );
  const r2 = p95.resumir([
    ...veinte,
    { evento: 'cadena_pdf_generada', ms: 'rapido', exito: true },
  ]);
  registrar(
    'CP-502',
    'una muestra inválida en memoria impide el aprobado',
    r2.cumple === false && r2.invalidas === 1,
    'cumple=false con 1 inválida',
    `cumple=${r2.cumple} invalidas=${r2.invalidas}`,
  );
  const r3 = p95.resumir(Array.from({ length: 19 }, (_, i) => exito(1000 + i)));
  registrar(
    'CP-502',
    'diecinueve éxitos no alcanzan el mínimo exigido',
    r3.cumple === false,
    'cumple=false',
    `cumple=${r3.cumple} exitos=${r3.exitos}`,
  );
  // Borde: el archivo real de la API con líneas truncadas por rotación de log.
  const dir = mkdtempSync(path.join(tmpdir(), 'qa-ss55-'));
  const archivo = path.join(dir, 'metricas-cadenas.jsonl');
  const lineas = [
    ...veinte.map((m) => JSON.stringify(m)),
    '{"evento":"cadena_pdf_generada","ms":98', // línea truncada
    'ruido sin json',
    '{"evento":"cadena_pdf_generada","ms":null,"exito":true}',
  ];
  writeFileSync(archivo, lineas.join('\n') + '\n');
  let salida = '';
  let codigo = 0;
  try {
    salida = execFileSync(
      process.execPath,
      [path.join(RAIZ, 'scripts/resumir-p95-cadenas.mjs'), archivo],
      { encoding: 'utf8' },
    );
  } catch (e) {
    salida = String(e.stdout || '');
    codigo = e.status ?? 1;
  }
  const json = JSON.parse(salida);
  registrar(
    'CP-502',
    'la CLI no aprueba un JSONL con líneas truncadas o ilegibles',
    json.cumple === false,
    'cumple=false y salida distinta de 0',
    `cumple=${json.cumple} invalidas=${json.invalidas} muestras=${json.muestras} exit=${codigo}`,
  );
}

// ───────── CP-495 · sin Redis la API no renderiza en su proceso
{
  const cliente = d('cliente.js');
  const antes = process.env.REDIS_URL;
  delete process.env.REDIS_URL;
  const e = await lanza(() =>
    cliente.generarPdfRemoto('html', 'renderizar', ['<p>x</p>'], randomUUID()),
  );
  if (antes !== undefined) process.env.REDIS_URL = antes;
  const es503 =
    !!e && (e.status === 503 || /no está disponible|Configura REDIS_URL/.test(e.message));
  registrar(
    'CP-495',
    'sin REDIS_URL la generación falla con 503 y no abre Chromium en la API',
    es503,
    'ServiceUnavailableException (503)',
    e ? `${e.constructor.name}: ${e.message}` : 'devolvió un PDF sin worker',
  );
  const e2 = await lanza(() =>
    cliente.generarPdfRemoto('html', 'renderizar', ['<p>x</p>'], ''),
  );
  registrar(
    'CP-495',
    'sin contexto de organización la generación se rechaza (aislamiento)',
    !!e2,
    'error de contexto de organización',
    e2 ? e2.message : 'generó sin tenant',
  );
}

// ───────── CP-496 · el servicio de cadenas no conserva salidas locales
{
  const servicio = require(
    path.join(
      RAIZ,
      'dist/src/modules/cadenas-custodia/cadenas-custodia-pdf.service.js',
    ),
  ).CadenasCustodiaPdfService;
  const publicos = Object.getOwnPropertyNames(servicio.prototype).filter(
    (m) => m !== 'constructor' && /^generar/.test(m),
  );
  const fuera = publicos.filter((m) => !contrato.METODOS_CADENA.includes(m));
  registrar(
    'CP-496',
    'cada método "generar*" del servicio de cadenas está en la lista blanca del sobre',
    fuera.length === 0,
    '0 métodos fuera del contrato',
    fuera.length ? fuera.join(', ') : '0 métodos fuera',
  );
}

console.log(
  `\nResumen QA SS-55: ${resultados.length - fallos} de ${resultados.length} comprobaciones pasan.`,
);
const salida = process.env.SS55_QA_REPORTE;
if (salida)
  writeFileSync(
    salida,
    JSON.stringify(
      {
        historia: 'SS-55 / HT-32',
        ronda: 1,
        fecha: new Date().toISOString(),
        node: process.version,
        resultados,
        fallos,
      },
      null,
      2,
    ) + '\n',
  );
process.exitCode = fallos ? 1 : 0;
