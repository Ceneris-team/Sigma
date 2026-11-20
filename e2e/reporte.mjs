/** SIG-456 · entregable #131. Consolida solo resultados de la misma corrida. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const raiz = new URL('./', import.meta.url);
const carpetaReporte = new URL(`${process.env.E2E_REPORTE_DIR ?? 'reporte'}/`, raiz);
const leer = (ruta) => {
  const url = new URL(ruta, carpetaReporte);
  return existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : null;
};
const resultados = leer('resultados.json');
const matriz = leer('matriz.json');
const casos = [];
function visitar(suite) {
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      const ultimo = test.results?.at(-1);
      casos.push({
        titulo: spec.title, archivo: `${spec.file}:${spec.line}`,
        estado: test.status, esperado: test.expectedStatus,
        obtenido: ultimo?.status ?? 'sin resultado',
        defectoAbierto: test.expectedStatus === 'failed',
        anotaciones: (test.annotations ?? []).map((a) => a.description ?? a.type),
      });
    }
  }
  for (const hija of suite.suites ?? []) visitar(hija);
}
for (const suite of resultados?.suites ?? []) visitar(suite);
const aprobados = casos.filter((c) => c.estado === 'expected' && c.obtenido === 'passed' && !c.defectoAbierto).length;
const defectos = casos.filter((c) => c.defectoAbierto).length;
const fallidos = casos.filter((c) => c.estado === 'unexpected').length;
const omitidos = casos.filter((c) => c.estado === 'skipped').length;
const inestables = casos.filter((c) => c.estado === 'flaky').length;
const consistente = !!resultados?.stats?.startTime && matriz?.inicio === resultados.stats.startTime;
const cobertura = consistente && matriz.huecos === 0 && matriz.escenarios.length === casos.length && casos.length > 0;
const completa = cobertura && aprobados === casos.length && !resultados.errors?.length && !matriz.fallas && !matriz.defectos;
const ci = process.env.GITHUB_ACTIONS === 'true';
const staging = process.env.E2E_ENTORNO === 'staging-efimero-compose';
let commit = process.env.GITHUB_SHA;
if (!commit) {
  try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', cwd: raiz }).trim(); }
  catch { commit = 'sin identificar'; }
}
const ejecucion = ci
  ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
  : null;
const informe = {
  entregable: 131, historia: 'SIG-97 / HT-52', subtarea: 'SIG-456',
  generado: new Date().toISOString(), inicio: resultados?.stats?.startTime ?? null,
  commit, entorno: process.env.E2E_ENTORNO ?? 'local',
  baseURL: resultados?.config?.projects?.[0]?.use?.baseURL ?? process.env.E2E_BASE_URL ?? 'sin identificar',
  ejecucion, ejecutor: process.env.RUNNER_ENVIRONMENT ?? 'local',
  veredicto: completa ? (ci && staging ? 'APTO' : 'VALIDADO FUERA DE CI DE STAGING') : 'VALIDACIÓN INCOMPLETA O FALLIDA',
  resumen: { total: casos.length, aprobados, fallidos, defectos, omitidos, inestables, erroresGlobales: resultados?.errors?.length ?? 0 },
  criterios: [
    { id: 'CA-01', requisito: 'Corre en CI contra staging', resultado: ci && staging && completa ? 'Cumple' : 'Pendiente o fallido' },
    { id: 'CA-02', requisito: 'Cubre flujos de secuencia #61', resultado: cobertura ? 'Cobertura estructural completa; revisar resultados de cada escenario' : 'Cobertura incompleta o sin evidencia de esta corrida' },
    { id: 'CA-03', requisito: 'Genera reporte #131', resultado: 'Generado; el veredicto depende de los resultados' },
  ],
  trazabilidad: consistente ? { pasos: matriz.pasos, espacios: matriz.espacios, huecos: matriz.huecos, fallas: matriz.fallas, defectos: matriz.defectos } : null,
  casos,
  limitaciones: [
    'Staging efímero Docker Compose: no valida DNS, TLS ni infraestructura de un staging permanente.',
    'MINSUR no tiene escenarios propios; consultar el alcance acordado en pasos.json.',
    'Una falla prevista (test.fail), una omisión o un reintento inestable impide aprobar la suite.',
    ...(!resultados ? ['No hay JSON de Playwright: no se acredita ejecución; revisar instalación, build, arranque o semilla en los logs del job.'] : []),
    ...(!consistente ? ['Falta matriz de esta misma ejecución; no se reutiliza evidencia anterior.'] : []),
  ],
};
const esc = (valor) => String(valor ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const filas = (lista) => lista.map((fila) => `<tr>${fila.map((celda) => `<td>${esc(celda)}</td>`).join('')}</tr>`).join('\n');
const tabla = (cabecera, lista) => `<table><thead><tr>${cabecera.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${filas(lista)}</tbody></table>`;
const html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SIGMA · Reporte E2E #131 · HT-52</title><style>
body{font:16px/1.5 system-ui,sans-serif;color:#172b42;background:#f4f6f8;margin:0}main{max-width:1100px;margin:auto;padding:32px}h1,h2{color:#1f3a5f}table{border-collapse:collapse;width:100%;background:white;margin:16px 0}th,td{padding:10px;text-align:left;border-bottom:1px solid #d5dbe1;overflow-wrap:anywhere}th{background:#1f3a5f;color:white}tr:nth-child(even){background:#eef2f6}.veredicto{padding:16px;border-left:6px solid ${completa ? '#1e7b4a' : '#9a5b00'};background:white}a{color:#235f94}@media print{body{background:white}main{padding:0}tr{break-inside:avoid}}</style>
<main><h1>SIGMA · Reporte E2E #131</h1><p>HT-52 / SIG-97 · SIG-456 · ${esc(informe.generado)}</p>
<p class="veredicto"><strong>${esc(informe.veredicto)}</strong></p>
${tabla(['Commit', 'Entorno', 'URL probada'], [[commit, informe.entorno, informe.baseURL]])}
${ejecucion ? `<p><a href="${esc(ejecucion)}">Ejecución y logs de GitHub Actions</a></p>` : '<p>Ejecución local: no acredita el criterio CI.</p>'}
<h2>Resultados</h2>${tabla(['Total', 'Aprobados reales', 'Fallidos', 'Defectos previstos', 'Omitidos', 'Inestables', 'Errores globales'], [Object.values(informe.resumen)])}
<h2>Criterios de aceptación</h2>${tabla(['CA', 'Requisito', 'Resultado'], informe.criterios.map((c) => [c.id, c.requisito, c.resultado]))}
<h2>Escenarios</h2>${tabla(['Escenario', 'Fuente', 'Estado', 'Obtenido', 'Observación'], casos.map((c) => [c.titulo, c.archivo, c.estado, c.obtenido, c.defectoAbierto ? `Defecto abierto: ${c.anotaciones.join('; ')}` : c.anotaciones.join('; ')]))}
<h2>Evidencias</h2><ul><li><a href="html/index.html">Reporte interactivo Playwright</a></li><li><a href="resultados.json">JSON original</a></li><li><a href="junit.xml">JUnit</a></li><li><a href="MATRIZ.md">Matriz de secuencias #61</a></li><li><a href="matriz.json">Trazabilidad JSON</a></li></ul>
<h2>Alcance y limitaciones</h2><ul>${informe.limitaciones.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></main></html>`;
mkdirSync(carpetaReporte, { recursive: true });
writeFileSync(new URL('SIGMA_ReporteE2E_v1.0.html', carpetaReporte), html);
writeFileSync(new URL('SIGMA_ReporteE2E_v1.0.json', carpetaReporte), JSON.stringify(informe, null, 2));
writeFileSync(new URL('resumen.md', carpetaReporte), [
  '## HT-52 · Reporte #131', '', `**${informe.veredicto}**`, '',
  `Commit: \`${commit}\` · entorno: ${informe.entorno}.`, '',
  `Casos: ${aprobados}/${casos.length} aprobados reales; ${fallidos} fallidos; ${defectos} defectos previstos; ${omitidos} omitidos; ${inestables} inestables.`, '',
  ...informe.criterios.map((c) => `- ${c.id}: ${c.resultado}.`), '',
  process.env.E2E_PUBLICACION === 'pc'
    ? 'Consultar los reportes completos en el directorio del PC indicado en el resumen de ejecución. No se usa almacenamiento de artefactos de GitHub por defecto.'
    : 'Consultar el directorio reporte o el artefacto ht52-reporte-131, cuando se haya solicitado su publicación en GitHub.',
].join('\n'));
console.log(`Reporte #131: ${informe.veredicto}; ${aprobados}/${casos.length} aprobados reales.`);
process.exitCode = completa ? 0 : 1;
