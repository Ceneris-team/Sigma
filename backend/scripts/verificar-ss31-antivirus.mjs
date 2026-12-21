import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
require('dotenv').config({ quiet: true });

async function guardarReporte(evidencia) {
  const indice = process.argv.indexOf('--salida');
  if (indice === -1) return;
  if (!process.argv[indice + 1]) throw new Error('Falta la ruta después de --salida.');
  const destino = resolve(process.argv[indice + 1]);
  await mkdir(dirname(destino), { recursive: true });
  await writeFile(destino, JSON.stringify(evidencia, null, 2) + '\n');
}

try {
  const { AntivirusService } = require('../dist/src/modules/upload/antivirus.service.js');
  const antivirus = new AntivirusService();
  const limpio = await antivirus.escanear(Buffer.from('SS-31: documento de prueba sin contenido peligroso.'));
  // Cadena de prueba estándar EICAR, inofensiva. Solo memoria; no se escribe un archivo.
  const muestra = Buffer.from(['X5O!P%@AP[4\\PZX54(P^)7CC)7}', '$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join(''));
  const deteccion = await antivirus.escanear(muestra);
  if (limpio !== 'limpio' || deteccion !== 'infectado') throw new Error('El motor no aprobó el archivo limpio o no detectó la muestra EICAR.');
  const evidencia = { historia: 'SS-31 / HU-26', fecha: new Date().toISOString(), motor: 'ClamAV real mediante INSTREAM',
    archivoLimpio: limpio, muestraEicar: deteccion, muestraGuardadaEnDisco: false, resultado: 'APROBADO' };
  if (process.argv.includes('--integracion')) {
    const { verificarAlmacenamientoReal } = await import('./ss31-almacenamiento-real.mjs');
    evidencia.integracion = await verificarAlmacenamientoReal(antivirus, Buffer.from('SS-31: documento limpio de prueba.'), muestra);
    evidencia.muestraGuardadaEnDisco = true;
    evidencia.detalleAlmacenamiento = 'Solo cuarentena del fixture temporal; esquema y archivos de prueba eliminados al terminar.';
  }
  await guardarReporte(evidencia);
  console.log(JSON.stringify(evidencia, null, 2));
} catch (error) {
  console.error('SS-31: verificación de antivirus NO APROBADA.', error instanceof Error ? error.message : 'Error no identificado.');
  console.error('Comprueba ClamD, sus firmas y CLAMAV_HOST/CLAMAV_PORT. Ejecuta npm run build antes de este verificador.');
  // Evita que un reporte aprobado de una ejecución antigua parezca el resultado actual.
  try { await guardarReporte({ historia: 'SS-31 / HU-26', fecha: new Date().toISOString(), resultado: 'NO_APROBADO',
    motivo: 'No se completó la verificación de ClamAV y almacenamiento. Revisar la salida del comando.',
    integracionSolicitada: process.argv.includes('--integracion') }); }
  catch { console.error('No se pudo guardar el reporte de fallo.'); }
  process.exitCode = 1;
}
