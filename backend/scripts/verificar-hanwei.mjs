/** SS-25: revisar un export real sin conexión a la BD ni escrituras de negocio. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
require('ts-node').register({ project: path.join(backend, 'tsconfig.json'), transpileOnly: true });
const { parsearHanwei } = require(path.join(backend, 'src/modules/analisis-gases/importacion/parsers/analisis-datos-parser-hanwei.ts'));
const args = process.argv.slice(2);
const parametro = clave => args.includes(clave) ? args[args.indexOf(clave) + 1] : undefined;
try {
  const entrada = parametro('--archivo');
  if (!entrada) throw Error('Uso: node scripts/verificar-hanwei.mjs --archivo "DATOS_HANWEI.xls" [--salida "reportes/ss25-hanwei.json"]');
  const buffer = fs.readFileSync(path.resolve(entrada));
  const hash = () => createHash('sha256').update(buffer).digest('hex');
  const sha256 = hash();
  const resultado = parsearHanwei(buffer);
  if (hash() !== sha256) throw Error('El contenido original cambió durante la lectura.');
  if (resultado.total !== resultado.filas.length + resultado.omitidas) throw Error('No se concilian las filas.');
  const fechas = resultado.filas.map(f => f.fechaLocal).sort();
  const informe = {
    historia: 'SS-25 / HU-25', alcance: 'Lectura local del archivo completo con el parser real; no conecta ni importa a ninguna base de datos.',
    fuente: path.basename(entrada), sha256, bytes: buffer.length,
    filasOrigen: resultado.total, lecturasValidas: resultado.filas.length, filasOmitidas: resultado.omitidas,
    hashesUnicosAntesDeIdentificarDetector: new Set(resultado.filas.map(f => f.hash)).size,
    requiereSeleccionDetector: !resultado.serieEnArchivo,
    gases: Object.fromEntries([...new Set(resultado.filas.map(f => f.gas))].map(gas => [gas, resultado.filas.filter(f => f.gas === gas).length])),
    desde: fechas[0], hasta: fechas.at(-1), nota: resultado.nota, veredictoParseo: 'PASA',
  };
  const salida = parametro('--salida');
  if (salida) {
    const destino = path.resolve(salida);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, JSON.stringify(informe, null, 2) + '\n');
  }
  console.log(JSON.stringify(informe, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'No se pudo verificar Hanwei.');
  process.exitCode = 1;
}
