import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const motores = /^(?:jspdf|pdfkit|pdf-lib|pdfmake|html2pdf\.js|html2canvas|@react-pdf\/renderer|puppeteer|playwright)(?:\/|$)/;
export function generadoresEnFuente(code, archivo = 'archivo.tsx') {
  const sf = ts.createSourceFile(archivo, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fallos = [];
  const agregar = (nodo, motivo) => fallos.push({ linea: sf.getLineAndCharacterOfPosition(nodo.getStart(sf)).line + 1, motivo });
  function visitar(n) {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) && motores.test(n.moduleSpecifier.text))
      agregar(n, `Motor PDF en navegador: ${n.moduleSpecifier.text}`);
    if (ts.isCallExpression(n)) {
      const fn = n.expression;
      if ((fn.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(fn) && fn.text === 'require')) && n.arguments[0] && ts.isStringLiteral(n.arguments[0]) && motores.test(n.arguments[0].text))
        agregar(n, `Motor PDF dinámico: ${n.arguments[0].text}`);
      const objeto = (ts.isPropertyAccessExpression(fn) || ts.isElementAccessExpression(fn)) ? fn.expression.getText(sf) : '';
      const metodo = ts.isPropertyAccessExpression(fn) ? fn.name.text : ts.isElementAccessExpression(fn) && fn.argumentExpression && ts.isStringLiteral(fn.argumentExpression) ? fn.argumentExpression.text : '';
      if ((['window', 'globalThis'].includes(objeto) && metodo === 'print') || (ts.isIdentifier(fn) && fn.text === 'print')) agregar(n, 'Impresión del navegador');
      if (objeto === 'PDFDocument' && metodo === 'create') agregar(n, 'Creación de PDF en navegador');
    }
    if (ts.isNewExpression(n) && n.expression.getText(sf) === 'jsPDF') agregar(n, 'Creación de jsPDF');
    ts.forEachChild(n, visitar);
  }
  visitar(sf);
  return fallos;
}

export async function verificarFrontend(root) {
  const archivos = [], hallazgos = [];
  async function revisar(dir) {
    let entradas;
    try { entradas = await readdir(dir, { withFileTypes: true }); }
    catch (e) { if (e.code === 'ENOENT') return; throw e; }
    for (const entry of entradas) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.next') || entry.name === 'coverage' || entry.isSymbolicLink()) continue;
      const file = resolve(dir, entry.name);
      if (entry.isDirectory()) await revisar(file);
      else if (/\.(tsx?|jsx?|mjs|cjs)$/.test(entry.name) && !/\.(?:test|spec)\./.test(entry.name)) {
        archivos.push(file.slice(root.length + 1).replaceAll('\\', '/'));
        for (const h of generadoresEnFuente(await readFile(file, 'utf8'), file)) hallazgos.push({ archivo: archivos.at(-1), ...h });
      }
    }
  }
  for (const dir of ['app', 'components', 'modules', 'lib', 'src', 'pages']) await revisar(resolve(root, dir));
  const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  for (const nombre of Object.keys(pkg.dependencies ?? {})) if (motores.test(nombre)) hallazgos.push({ archivo: 'package.json', motivo: `Dependencia de generación PDF: ${nombre}` });
  return { historia: 'SS-55 / HT-32', fecha: new Date().toISOString(), archivosRevisados: archivos.length, archivos, hallazgos, correcto: hallazgos.length === 0, alcance: 'Código de aplicación y dependencias runtime; pdf.js de lectura permitido; no analiza código construido dinámicamente.' };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const resultado = await verificarFrontend(resolve(dirname(fileURLToPath(import.meta.url)), '../../frontend'));
  const salida = process.env.SS55_FRONTEND_EVIDENCIA;
  if (salida) { await mkdir(dirname(resolve(salida)), { recursive: true }); await writeFile(salida, JSON.stringify(resultado, null, 2) + '\n'); }
  console.log(JSON.stringify({ archivos: resultado.archivosRevisados, correcto: resultado.correcto, hallazgos: resultado.hallazgos }));
  if (!resultado.correcto) process.exitCode = 1;
}
