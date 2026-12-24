/**
 * SS-55 / HT-32 · QA ronda 1 · sesión exploratoria del renderizador real.
 *
 * Charter: "¿qué hace el worker con una cadena de custodia cuyos datos son
 * hostiles o degenerados?" Inyección HTML, emojis y tildes, cadena sin ítems,
 * textos larguísimos y valores nulos. Chromium real, sin red ni base de datos.
 *
 * Uso (desde backend/, con `npm run build` hecho y Chromium disponible):
 *   PDF_CHROMIUM_EXECUTABLE_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" \
 *   node qa/sigma/scripts_ss55/qa-ss55-exploratoria.mjs
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const RAIZ = path.resolve(process.cwd());
const d = (p) => require(path.join(RAIZ, 'dist/src/pdf-worker', p));
const { ejecutarEnWorkerPdf } = d('contexto.js');
const { renderizarCadenaHtml } = d('cadena-html.js');
const { cerrarNavegadorPdf } = d('html.js');

const base = {
  codigo: 'QA-SS55',
  proyectoCodigo: 'P-QA',
  proyectoNombre: 'Proyecto ficticio de QA',
  sedeNombre: 'Sede de pruebas',
  agenteNombre: 'Ruido',
  periodoInicio: '2026-12-01',
  periodoFin: '2026-12-24',
  items: [
    {
      numeroMuestra: 1,
      fechaMuestra: '2026-12-24',
      nombreTrabajador: 'Persona sintética',
      valorTwa: '81.5',
      unidad: 'dB(A)',
    },
  ],
};
const casos = [
  [
    'inyección HTML en los datos',
    {
      ...base,
      proyectoNombre: '<script>alert(1)</script>',
      items: [
        {
          ...base.items[0],
          nombreTrabajador: '<img src=x onerror="alert(2)">',
          valorTwa: '"><b>negrita</b>',
        },
      ],
    },
  ],
  [
    'tildes, ñ y emojis',
    {
      ...base,
      proyectoNombre: 'Perforación Ñandú 🚧',
      sedeNombre: 'Tarma — altiplano',
      items: [{ ...base.items[0], nombreTrabajador: 'José Ñáñez 😀' }],
    },
  ],
  ['cadena sin ítems', { ...base, items: [] }],
  [
    'campos nulos',
    {
      ...base,
      proyectoCodigo: null,
      sedeNombre: null,
      items: [{ ...base.items[0], nombreTrabajador: null, valorTwa: null }],
    },
  ],
  [
    'texto de 20 000 caracteres y 200 muestras',
    {
      ...base,
      proyectoNombre: 'L'.repeat(20000),
      items: Array.from({ length: 200 }, (_, i) => ({
        numeroMuestra: i + 1,
        fechaMuestra: '2026-12-24',
        nombreTrabajador: 'Persona ' + i,
        valorTwa: String(i),
        unidad: 'dB(A)',
      })),
    },
  ],
];

const resultados = [];
let fallos = 0;
for (const [nombre, datos] of casos) {
  const t0 = Date.now();
  let ok = false;
  let detalle = '';
  try {
    const pdf = await ejecutarEnWorkerPdf(() => renderizarCadenaHtml(datos));
    const texto = pdf.toString('latin1');
    const esPdf = pdf.subarray(0, 5).toString() === '%PDF-';
    const sinScript = !/<script|onerror=/i.test(texto);
    ok = esPdf && sinScript;
    detalle = `${pdf.length} bytes · sha256 ${createHash('sha256').update(pdf).digest('hex').slice(0, 16)}… · ${Date.now() - t0} ms · marca %PDF-: ${esPdf} · sin script crudo: ${sinScript}`;
  } catch (e) {
    detalle = 'excepción: ' + e.message;
  }
  if (!ok) fallos += 1;
  resultados.push({ caso: nombre, ok, detalle });
  console.log(`${ok ? 'PASA ' : 'FALLA'} CP-506 · ${nombre}\n       ${detalle}`);
}
await cerrarNavegadorPdf();
console.log(
  `\nSesión exploratoria SS-55: ${resultados.length - fallos} de ${resultados.length} casos sin hallazgos.`,
);
const salida = process.env.SS55_QA_EXPLORATORIA;
if (salida)
  writeFileSync(
    salida,
    JSON.stringify(
      {
        historia: 'SS-55 / HT-32',
        caso: 'CP-506',
        charter:
          'Datos hostiles o degenerados en la cadena de custodia renderizada por el worker',
        fecha: new Date().toISOString(),
        resultados,
        fallos,
      },
      null,
      2,
    ) + '\n',
  );
process.exitCode = fallos ? 1 : 0;
