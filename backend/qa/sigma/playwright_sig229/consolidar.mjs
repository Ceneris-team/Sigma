import fs from 'node:fs';
import path from 'node:path';

const origen = path.resolve(process.argv[2]);
const salida = path.resolve(process.argv[3]);
const leer = (base, nombre) => JSON.parse(fs.readFileSync(path.join(base, nombre), 'utf8'));
const cierre = path.join(origen, 'cierre');
const api = leer(cierre, 'EV-SIG229_jest-api.json');
const ui = leer(cierre, 'EV-SIG229_playwright.json');
const casos = [];

function agregar(titulo, estado, herramienta, archivo) {
  const m = /^(CP-SIG229-(\d+)) · (.*)$/.exec(titulo);
  if (!m) throw new Error(`Caso sin identificador: ${titulo}`);
  const n = Number(m[2]);
  const ca = n <= 3 ? 1 : n <= 10 ? 2 : n <= 15 ? 3 : n <= 24 ? 4 : n <= 26 ? 2 : 3;
  casos.push({ id: m[1], titulo: m[3], estado, herramienta, archivo, ca });
}

for (const suite of api.testResults) {
  for (const t of suite.assertionResults) {
    agregar(t.title, t.status === 'passed' ? 'Aprobado' : 'Fallido', 'API', path.basename(suite.name));
  }
}
function recorrer(s) {
  for (const spec of s.specs ?? []) {
    agregar(spec.title, spec.ok ? 'Aprobado' : 'Fallido', 'UI', spec.file);
  }
  for (const hija of s.suites ?? []) recorrer(hija);
}
ui.suites.forEach(recorrer);
casos.sort((a, b) => a.id.localeCompare(b.id));
if (casos.length !== 28 || new Set(casos.map((c) => c.id)).size !== 28 || casos.some((c) => c.estado !== 'Aprobado')) {
  throw new Error('La ejecución de la HU requiere revisión antes de consolidarse.');
}

const regresion = ['defecto', 'ci'].map((modo) => {
  const r = leer(origen, `EV-SIG229_regresion-${modo}.json`);
  const config = modo === 'defecto' ? 'Configuración por defecto' : 'QA_EXIGIR_FRONTEND=1';
  const suitesFallidas = r.testResults.filter((s) => s.status === 'failed').map((s) => ({
    archivo: path.basename(s.name), fallos: s.assertionResults.filter((t) => t.status === 'failed').length,
  }));
  const porHacer = r.testResults.flatMap((s) => s.assertionResults.filter((t) => t.status === 'todo').map((t) => t.fullName));
  const flota = suitesFallidas.length === 1 && suitesFallidas[0].archivo === 'qa-hu23-flota.spec.ts';
  const totalFallos = r.numFailedTests;
  const observacion = flota ? 'OBS-49' : suitesFallidas.length ? 'Atribución pendiente' : 'Ninguna';
  return {
    modo, config, aprobados: r.numPassedTests, fallos: r.numFailedTests,
    omitidos: r.numPendingTests, todo: r.numTodoTests, suitesFallidas, porHacer, observacion,
    resumen: `${config}: ${r.numPassedTests} aprobadas, ${totalFallos} fallidas, ${r.numPendingTests} omitidas y ${r.numTodoTests} por hacer.`
      + (flota ? ' HU-23, qa-hu23-flota.spec.ts (OBS-49).' : ''),
  };
});
const base = leer(origen, 'EV-SIG229_regresion-base.json');
const baseFallos = base.testResults.flatMap((s) => s.assertionResults
  .filter((t) => t.status === 'failed').map((t) => t.fullName));
const nota_base = `Base e4055ce6, qa-hu23-flota.spec.ts: ${base.numPassedTests} aprobadas, ${base.numFailedTests} fallidas.`
  + (baseFallos.some((n) => n.includes('CP-HU23-13'))
    ? ' Se reprodujo el fallo del caso CP-HU23-13 (OBS-49).'
    : ' Esta repetición no reprodujo el timeout de CP-HU23-13. OBS-49 ya registra ejecuciones intermitentes.');
const criterios = [
  'Bloqueo temporal tras cinco intentos fallidos de inicio de sesión.',
  'Acceso de corta duración y renovación con refresh token rotativo.',
  'Cierre de sesión en todos los dispositivos de la cuenta.',
  'Recuperación de contraseña mediante correo electrónico.',
];
const nota_regresion = regresion.map((r) => r.resumen).join(' ');
fs.mkdirSync(salida, { recursive: true });
for (const name of ['EV-SIG229_jest-api.html', 'playwright']) {
  fs.cpSync(path.join(cierre, name), path.join(salida, name), { recursive: true });
}
for (const r of regresion) {
  const name = `EV-SIG229_regresion-${r.modo}.html`;
  fs.copyFileSync(path.join(origen, name), path.join(salida, name));
}
fs.copyFileSync(path.join(origen, 'EV-SIG229_regresion-base.html'), path.join(salida, 'EV-SIG229_regresion-base.html'));
fs.writeFileSync(path.join(salida, 'resultado.json'), JSON.stringify({ casos, regresion, criterios, nota_regresion, nota_base }, null, 2) + '\n');
console.log(nota_regresion);
