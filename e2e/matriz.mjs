/**
 * HT-52-T02 · matriz de trazabilidad paso del diagrama (#61) ↔ escenario E2E.
 *
 *   npm test          (deja reporte/resultados.json)
 *   npm run matriz    escribe MATRIZ.md y sale con código 1 si hay pasos sin
 *                     escenario o escenarios que fallan.
 *
 * El escenario declara en su título el espacio y los pasos que cubre:
 *   «[SM] F4.1–F4.5 · …», «[CV] F4.1, F4.2, F4.5 · …».
 * Los pasos y su «no aplica» por espacio salen de pasos.json.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const raiz = new URL('./', import.meta.url);
const carpetaReporte = new URL(`${process.env.E2E_REPORTE_DIR ?? 'reporte'}/`, raiz);
const catalogo = JSON.parse(readFileSync(new URL('pasos.json', raiz), 'utf8'));
const rutaJson = new URL('resultados.json', carpetaReporte);
if (!existsSync(rutaJson)) {
  console.error('No existe reporte/resultados.json: corre primero «npm test».');
  process.exit(2);
}
const reporte = JSON.parse(readFileSync(rutaJson, 'utf8'));

/** «F4.1–F4.5» → F4.1…F4.5; «F2.1, F2.3» → F2.1, F2.3. */
function expandir(pasos) {
  const ids = [];
  for (const trozo of pasos.split(',').map((t) => t.trim()).filter(Boolean)) {
    const m = /^F(\d+)\.(\d+)(?:\s*[–-]\s*F\1\.(\d+))?$/.exec(trozo);
    if (!m) throw new Error(`Rango de pasos ilegible: «${trozo}»`);
    const [, f, desde, hasta] = m;
    for (let n = Number(desde); n <= Number(hasta ?? desde); n++) ids.push(`F${f}.${n}`);
  }
  return ids;
}

/** Recorre el JSON de Playwright y devuelve un registro por prueba. */
function escenarios() {
  const salida = [];
  const visitar = (suite) => {
    for (const spec of suite.specs ?? []) {
      const m = /^\[(SM|CV)\]\s+(F[\d.,–\-\sF]+?)\s+·\s+(.*)$/.exec(spec.title);
      if (!m) continue;
      for (const t of spec.tests) {
        salida.push({
          espacio: m[1],
          pasos: expandir(m[2]),
          titulo: spec.title,
          archivo: `${spec.file}:${spec.line}`,
          // expected = resultado previsto (incluye la falla prevista de test.fail).
          estado: t.status,
          esperaFallar: t.expectedStatus === 'failed',
        });
      }
    }
    for (const s of suite.suites ?? []) visitar(s);
  };
  for (const s of reporte.suites) visitar(s);
  return salida;
}

const todos = escenarios();
const celdas = [];
let huecos = 0;
let fallas = 0;
let defectos = 0;

for (const flujo of catalogo.flujos) {
  for (const p of flujo.pasos) {
    const fila = { flujo, paso: p, por: {} };
    for (const esp of catalogo.espacios) {
      const na = p.na?.[esp];
      const cubren = todos.filter((e) => e.espacio === esp && e.pasos.includes(p.id));
      let marca;
      if (na) marca = `N/A — ${na}`;
      else if (!cubren.length) {
        marca = '✗ **Sin escenario**';
        huecos++;
      } else if (cubren.some((e) => e.estado === 'unexpected' || e.estado === 'flaky')) {
        marca = '✗ **Falla**';
        fallas++;
      } else if (cubren.some((e) => e.estado === 'skipped')) {
        marca = '— Omitido';
        huecos++;
      } else if (cubren.some((e) => e.esperaFallar)) {
        marca = '⚠ Defecto abierto';
        defectos++;
      } else marca = '✓';
      fila.por[esp] = { marca, cubren };
    }
    celdas.push(fila);
  }
}

const fecha = new Date(reporte.stats?.startTime ?? Date.now()).toLocaleString('es-PE', { timeZone: 'America/Lima' });
const s = reporte.stats ?? {};
const lineas = [
  '# Matriz de trazabilidad · flujos críticos (#61) ↔ escenarios E2E',
  '',
  `Generada por \`npm run matriz\` desde \`reporte/resultados.json\` (corrida del ${fecha}). No editar a mano.`,
  `Diagramas: [${catalogo.documento}](../${catalogo.documento}). Pasos: [pasos.json](pasos.json).`,
  '',
  `${catalogo.nota_minsur}`,
  '',
  '## Resumen',
  '',
  `| Escenarios OK | Fallas previstas (defecto abierto) | Fallas | Omitidos | Pasos sin escenario |`,
  '|---|---|---|---|---|',
  `| ${s.expected ?? '?'} | ${todos.filter((e) => e.esperaFallar && e.estado === 'expected').length} | ${s.unexpected ?? '?'} | ${s.skipped ?? '?'} | ${huecos} |`,
  '',
  '«Escenarios OK» cuenta también la falla prevista de una prueba marcada `test.fail` (defecto abierto).',
  '',
];

for (const flujo of catalogo.flujos) {
  lineas.push(`## ${flujo.id} · ${flujo.nombre}`, '', '| Paso | Qué ocurre | SM | CV |', '|---|---|---|---|');
  for (const fila of celdas.filter((c) => c.flujo === flujo)) {
    const celda = (esp) => {
      const { marca, cubren } = fila.por[esp];
      const refs = [...new Set(cubren.map((e) => e.archivo))].map((a) => `\`${a}\``).join('<br>');
      return refs ? `${marca}<br>${refs}` : marca;
    };
    lineas.push(`| ${fila.paso.id} | ${fila.paso.paso}<br><sub>${fila.paso.api}</sub> | ${celda('SM')} | ${celda('CV')} |`);
  }
  lineas.push('');
}

lineas.push('## Escenarios', '', '| Espacio | Escenario | Pasos | Resultado |', '|---|---|---|---|');
for (const e of todos) {
  const res = e.esperaFallar ? (e.estado === 'expected' ? 'falla prevista' : 'pasó: quitar test.fail') : e.estado === 'expected' ? 'pasó' : e.estado;
  lineas.push(`| ${e.espacio} | ${e.titulo.replace(/\|/g, '\\|')} | ${e.pasos.join(', ')} | ${res} |`);
}
lineas.push('');

writeFileSync(new URL('MATRIZ.md', raiz), lineas.join('\n'));
mkdirSync(carpetaReporte, { recursive: true });
writeFileSync(new URL('MATRIZ.md', carpetaReporte), lineas.join('\n'));
writeFileSync(new URL('matriz.json', carpetaReporte), JSON.stringify({
  inicio: reporte.stats?.startTime,
  pasos: celdas.length,
  espacios: catalogo.espacios,
  huecos, fallas, defectos,
  escenarios: todos,
}, null, 2));
console.log(`MATRIZ.md: ${celdas.length} pasos × 2 espacios · sin escenario ${huecos} · fallas ${fallas} · defectos abiertos ${defectos}`);
process.exit(huecos || fallas || defectos || reporte.errors?.length || !todos.length ? 1 : 0);
