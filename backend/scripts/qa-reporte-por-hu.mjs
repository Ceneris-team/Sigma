/**
 * Corre las pruebas de cada historia del MIN Sprint 2 POR SEPARADO y deja un
 * reporte de Jest por historia, para adjuntarlo en su tarjeta de Jira.
 *
 *   npm run test:por-hu                    (las 11 historias)
 *   npm run test:por-hu -- --hu=MIN-39     (una sola)
 *
 * Cada historia es un proceso de Jest aparte con sus suites y las que tocan el
 * mismo código: si una historia solo pasa cuando corre junto a otras, aquí se
 * nota. Deja `reportes/por-hu/<clave>.html` (jest-html-reporter, el mismo
 * cuadro de Suites/Tests que el reporte general) y `reportes/por-hu/resumen.json`.
 *
 * MIN-57 prueba código del frontend con su propia configuración
 * (`test/jest-frontend-xlsx.json`) y la xlsx de `frontend/node_modules`.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const salida = join(raiz, 'reportes', 'por-hu');
mkdirSync(salida, { recursive: true });

const M = 'modules/monitoreo/';
/**
 * Por historia: sus suites propias y las correlacionadas (mismo código o mismo
 * dato). `porque` va al resumen para que se vea por qué entra cada una.
 */
export const HISTORIAS = [
  { clave: 'MIN-9', hu: 'HU-02', titulo: 'Importar exportaciones de Crowcon', casos: ['CP-006'],
    suites: [`${M}qa-cp-importacion.spec.ts`, `${M}analisis-datos.obligatorios.spec.ts`, `${M}analisis-datos.parser.spec.ts`],
    porque: 'CP-006 y la canalización de importación que comparte (detección de tipo, obligatorios, parseo).' },
  { clave: 'MIN-53', hu: 'HT-02', titulo: 'Aislamiento por programa activo (multi-tenant)', casos: ['CP-052'],
    suites: [`${M}qa-cp-ht02-aislamiento.spec.ts`, 'common/guards/proyecto-del-programa.guard.spec.ts', 'modules/programas/programa-contexto.middleware.spec.ts', 'common/programa-contexto.spec.ts', 'common/acceso-programa.spec.ts'],
    porque: 'CP-052 con datos de Minsur y las piezas que resuelven el programa de cada petición.' },
  { clave: 'MIN-54', hu: 'HT-03', titulo: 'Permisos propios del módulo', casos: ['CP-035', 'CP-036'],
    suites: [`${M}qa-cp-ejecucion.spec.ts`, 'common/guards/modulo-activo.guard.spec.ts', 'modules/usuarios/usuarios.service.acceso.spec.ts', 'common/acceso-programa.spec.ts'],
    porque: 'CP-035 y CP-036 y los guards de permiso y de módulo por rol.' },
  { clave: 'MIN-52', hu: 'HT-01', titulo: 'Separar el módulo de Cerro Verde', casos: ['CP-051'],
    suites: [`${M}qa-cp-ht01-modulo.spec.ts`, 'common/guards/modulo-activo.guard.spec.ts', 'modules/configuracion-espacio/reglas-configuracion.spec.ts', 'modules/configuracion-espacio/segmentos-reservados.spec.ts'],
    porque: 'CP-051 contra la base y las reglas que encienden un módulo en un espacio.' },
  { clave: 'MIN-32', hu: 'HU-36', titulo: 'Filtrar el rango con fecha y hora', casos: ['CP-033', 'CP-044'],
    suites: [`${M}qa-cp-hu36-filtro.spec.ts`, `${M}analisis-datos.obligatorios.spec.ts`, `${M}qa-cp-exposicion.spec.ts`],
    porque: 'CP-033 automático, rangoFechas() y los cálculos que dependen del rango (TWA del día, DEF-02).' },
  { clave: 'MIN-55', hu: 'HT-08', titulo: 'Revisar el alta de invitados en demos', casos: ['CP-049'],
    suites: [`${M}qa-cp-ht08-demos.spec.ts`, 'modules/programas/programas.service.eliminar.spec.ts', 'modules/usuarios/usuarios.service.acceso.spec.ts'],
    porque: 'CP-049 y quién puede crear cuentas y borrar demos.' },
  { clave: 'MIN-56', hu: 'HT-11', titulo: 'Procesos de arranque sin tocar otros programas', casos: ['CP-050'],
    suites: [`${M}qa-cp-ht11-arranque.spec.ts`, `${M}qa-def07-cola-bump.spec.ts`, `${M}qa-cp-jornada.spec.ts`],
    porque: 'CP-050, DEF-07 (la misma consulta de la cola del bump) y las pruebas del bump en la jornada.' },
  { clave: 'MIN-39', hu: 'HU-17', titulo: 'Auditar cambios de límites', casos: ['CP-048'],
    suites: [`${M}qa-cp-hu17-auditoria.spec.ts`, `${M}qa-cp-ejecucion.spec.ts`, `${M}qa-cp-registro.spec.ts`],
    porque: 'CP-048, los umbrales sembrados y su permiso (CP-018, CP-035) y la caché que caduca al cambiar un umbral (CP-031).' },
  { clave: 'MIN-17', hu: 'HU-30', titulo: 'Vaciar las importaciones del módulo', casos: ['CP-054'],
    suites: [`${M}qa-cp-hu30-vaciar.spec.ts`, `${M}qa-cp-importacion.spec.ts`],
    porque: 'CP-054 y el borrado de una importación (CP-034), que usa las mismas cascadas.' },
  { clave: 'MIN-57', hu: 'HT-12', titulo: 'Actualizar la librería xlsx del frontend', casos: ['CP-053'],
    config: 'test/jest-frontend-xlsx.json', suites: [],
    porque: 'CP-053 sobre el código del frontend que usa xlsx: detectar el tipo de export y exportar a Excel.' },
  { clave: 'MIN-18', hu: 'HU-07', titulo: 'Eliminar una importación', casos: ['CP-034'],
    suites: [`${M}qa-cp-importacion.spec.ts`, `${M}qa-cp-hu30-vaciar.spec.ts`],
    porque: 'CP-034 y el vaciado del módulo (CP-054), que borra por el mismo camino.' },
];

const arg = (n) => process.argv.slice(2).find((a) => a.startsWith(`--${n}=`))?.split('=')[1];
const soloUna = arg('hu');
const elegidas = HISTORIAS.filter((h) => !soloUna || h.clave === soloUna);
if (!elegidas.length) {
  console.error(`No hay ninguna historia ${soloUna}. Claves: ${HISTORIAS.map((h) => h.clave).join(', ')}`);
  process.exit(2);
}

const base = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).jest;
const resumen = [];
for (const h of elegidas) {
  const titulo = `${h.clave} · ${h.hu} · ${h.titulo}`;
  const html = join(salida, `${h.clave}.html`);
  const json = join(salida, `${h.clave}.json`);
  const reporter = ['jest-html-reporter', {
    pageTitle: `Reporte de ejecución de pruebas - ${titulo}`,
    outputPath: html, dateFormat: 'dd/mm/yyyy HH:MM', includeFailureMsg: true, includeSuiteFailure: true, sort: 'status',
  }];
  const cfg = h.config
    ? { ...JSON.parse(readFileSync(join(raiz, h.config), 'utf8')), rootDir: raiz, reporters: ['default', reporter] }
    : { ...base, rootDir: join(raiz, 'src'), reporters: ['default', reporter] };
  if (h.config) cfg.roots = cfg.roots.map((r) => r.replace('<rootDir>', raiz));
  const cfgPath = join(salida, `.${h.clave}.config.json`);
  writeFileSync(cfgPath, JSON.stringify(cfg));
  if (existsSync(json)) rmSync(json);
  console.log(`\n=== ${titulo}\n    suites: ${h.config ?? h.suites.join(', ')}`);
  const r = spawnSync('npx', ['jest', '-c', cfgPath, '--runInBand', '--json', `--outputFile=${json}`, ...(h.suites.length ? ['--runTestsByPath', ...h.suites.map((s) => join('src', s))] : [])], {
    cwd: raiz, stdio: ['ignore', 'inherit', 'inherit'], env: process.env,
  });
  rmSync(cfgPath, { force: true });
  const j = existsSync(json) ? JSON.parse(readFileSync(json, 'utf8')) : null;
  resumen.push({
    clave: h.clave, hu: h.hu, titulo: h.titulo, casos: h.casos, porque: h.porque,
    suites: j ? { total: j.numTotalTestSuites, ok: j.numPassedTestSuites, fallidas: j.numFailedTestSuites, pendientes: j.numPendingTestSuites } : null,
    tests: j ? { total: j.numTotalTests, ok: j.numPassedTests, fallidas: j.numFailedTests, pendientes: j.numPendingTests } : null,
    archivos: j ? j.testResults.map((t) => ({ archivo: t.name.replace(/\\/g, '/').split('/').slice(-2).join('/'), estado: t.status, pruebas: t.assertionResults.length })) : [],
    salida: r.status,
    reporte: `reportes/por-hu/${h.clave}.html`,
  });
}

const previo = existsSync(join(salida, 'resumen.json')) ? JSON.parse(readFileSync(join(salida, 'resumen.json'), 'utf8')) : [];
const todo = [...previo.filter((p) => !resumen.some((r) => r.clave === p.clave)), ...resumen];
writeFileSync(join(salida, 'resumen.json'), JSON.stringify(todo, null, 2));

console.log('\nRESUMEN POR HISTORIA (cada una en su propio proceso de Jest)');
for (const r of resumen)
  console.log(
    `  ${r.salida === 0 ? '[OK]     ' : '[FALLIDO]'} ${r.clave.padEnd(7)} ${r.hu}  suites ${r.suites?.ok ?? '?'}/${r.suites?.total ?? '?'}  tests ${r.tests?.ok ?? '?'}/${r.tests?.total ?? '?'}  → ${r.reporte}`,
  );
process.exitCode = resumen.some((r) => r.salida !== 0) ? 1 : 0;
