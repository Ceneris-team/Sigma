/**
 * HT-43-T04 (SIG-345): genera las muestras de exportación de fichas con
 * formulario diseñado que acompañan la entrega (PDF en San Martín, Excel en
 * Cerro Verde), con el mismo servicio que usa el API.
 *
 * Uso, desde backend/:
 *   npx ts-node -T qa/sigma/03_Evidencias/HT-43/generar_muestras_export.ts <fichaId>:<pdf|xlsx> ...
 */
import { writeFileSync } from 'fs';
import { join } from 'path';
import { db } from '../../../../src/db/client';
import { MonitoreoFichaDinamicaExportService } from '../../../../src/modules/monitoreo/monitoreo-ficha-dinamica-export.service';

async function main() {
  const servicio = new MonitoreoFichaDinamicaExportService(db as never);
  for (const arg of process.argv.slice(2)) {
    const [fichaId, formato] = arg.split(':');
    const { buffer, nombre } =
      formato === 'xlsx'
        ? await servicio.generarExcel(fichaId).then((r) => ({ buffer: r.buffer, nombre: r.nombreArchivo }))
        : await servicio.generarPdf(fichaId).then((r) => ({ buffer: r.buffer, nombre: r.fileName }));
    const destino = join(__dirname, `muestra-${nombre}`);
    writeFileSync(destino, buffer);
    console.log(`${destino} (${buffer.length} bytes)`);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
