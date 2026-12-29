import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export function resumir(mediciones, ilegibles = 0) {
  const relevantes = mediciones.filter(m => m?.evento === 'cadena_pdf_generada');
  const validas = relevantes.filter(
    (m) =>
      m.evento === 'cadena_pdf_generada' &&
      Number.isFinite(m.ms) &&
      m.ms >= 0 &&
      typeof m.exito === 'boolean',
  );
  const exitos = validas
    .filter((m) => m.exito)
    .map((m) => m.ms)
    .sort((a, b) => a - b);
  const errores = validas.filter((m) => !m.exito).length;
  const invalidas = ilegibles + relevantes.length - validas.length;
  const p95Ms = exitos.length
    ? exitos[Math.ceil(0.95 * exitos.length) - 1]
    : null;
  return {
    alcance: 'Caso de uso completo de generación de cadena en API',
    muestras: validas.length,
    exitos: exitos.length,
    errores,
    invalidas,
    p95Ms,
    cumple: exitos.length >= 20 && errores === 0 && invalidas === 0 && p95Ms < 10000,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  if (!process.argv[2])
    throw new Error('Indica el archivo JSONL de métricas de la API.');
  let ilegibles = 0;
  const datos = (await readFile(process.argv[2], 'utf8'))
    .split('\n')
    .flatMap((line) => {
      if (!line.trim()) return [];
      try {
        const dato = JSON.parse(line);
        if (!dato || typeof dato !== 'object' || typeof dato.evento !== 'string') {
          ilegibles++;
          return [];
        }
        return [dato];
      } catch {
        ilegibles++;
        return [];
      }
    });
  const resultado = resumir(datos, ilegibles);
  console.log(JSON.stringify(resultado, null, 2));
  if (!resultado.cumple) process.exitCode = 1;
}
