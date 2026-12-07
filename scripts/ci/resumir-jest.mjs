import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function resumirJest(datos, env = {}) {
  const campos = ['numTotalTests', 'numPassedTests', 'numFailedTests', 'numPendingTests', 'numFailedTestSuites'];
  if (typeof datos?.success !== 'boolean' || !Array.isArray(datos.testResults) || campos.some(k => !Number.isSafeInteger(datos[k]) || datos[k] < 0)) throw Error('REPORTE_INVALIDO');
  if (datos.numPassedTests + datos.numFailedTests + datos.numPendingTests > datos.numTotalTests) throw Error('RECUENTO_INVALIDO');
  const pendientesTodo = datos.numTodoTests ?? 0;
  if (!Number.isSafeInteger(pendientesTodo) || pendientesTodo < 0) throw Error('RECUENTO_INVALIDO');
  const incompleto = datos.wasInterrupted === true || datos.numPendingTests > 0 || !datos.numTotalTests || datos.numPassedTests !== datos.numTotalTests;
  const estado = !datos.success || datos.numFailedTests || datos.numFailedTestSuites ? 'FALLIDAS' : incompleto ? 'INCOMPLETAS' : 'APROBADAS';
  const sha = /^[a-f0-9]{40,64}$/i.test(env.GITHUB_SHA ?? '') ? env.GITHUB_SHA : 'LOCAL_NO_PUBLICADO';
  const repo = /^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPOSITORY ?? '') ? env.GITHUB_REPOSITORY : null;
  const run = /^\d+$/.test(env.GITHUB_RUN_ID ?? '') ? env.GITHUB_RUN_ID : null;
  const ejecucion = repo && run ? `https://github.com/${repo}/actions/runs/${run}` : 'PENDIENTE_DE_EJECUCION_REMOTA';
  const fallidas = datos.testResults.filter(r => r.status === 'failed').map(r => basename(String(r.name).replaceAll('\\', '/'))).filter(n => /^[\w.-]+\.spec\.[jt]s$/.test(n));
  return { estado, sha, ejecucion, total: datos.numTotalTests, aprobadas: datos.numPassedTests, fallidas: datos.numFailedTests, omitidas: datos.numPendingTests,
    pendientesTodo, suitesFallidas: datos.numFailedTestSuites, archivosFallidos: [...new Set(fallidas)],
    alcance: 'Solo Jest; no acredita lint, tipos, build, escaneo, revisión del PR, despliegue ni aprobación de QA.' };
}

export function aMarkdown(r) {
  return `# Evidencia de pruebas Jest\n\n- Estado de las pruebas: **${r.estado}**.\n- Commit: \`${r.sha}\`.\n- Ejecución: ${r.ejecucion}.\n\n| Total | Aprobadas | Fallidas | Omitidas | Por implementar (todo) | Suites fallidas |\n|---|---|---|---|---|---|\n| ${r.total} | ${r.aprobadas} | ${r.fallidas} | ${r.omitidas} | ${r.pendientesTodo} | ${r.suitesFallidas} |\n\n${r.alcance}\n\n${r.archivosFallidos.length ? 'Suites por corregir:\n\n' + r.archivosFallidos.map(n => '- `' + n + '`').join('\n') : 'Sin suites fallidas informadas.'}\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [entrada, salida] = process.argv.slice(2);
  try {
    if (!entrada || !salida) throw Error('FALTAN_RUTAS');
    const md = aMarkdown(resumirJest(JSON.parse(readFileSync(resolve(entrada), 'utf8')), process.env));
    mkdirSync(dirname(resolve(salida)), { recursive: true });
    writeFileSync(resolve(salida), md);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
    console.log('Reporte sanitizado de pruebas guardado.');
  } catch {
    if (salida) {
      mkdirSync(dirname(resolve(salida)), { recursive: true });
      writeFileSync(resolve(salida), '# Evidencia de pruebas no disponible\n\nNo hay un reporte Jest completo y válido. No se acredita aprobación de las pruebas ni de CI. Revisar los pasos anteriores de la ejecución.\n');
    }
    console.error('No se pudo acreditar el resultado de Jest; revisa los pasos anteriores.');
    process.exitCode = 1;
  }
}
