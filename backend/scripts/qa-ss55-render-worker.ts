/** Proceso de medición local. Ejecuta el dispatcher real, sin simular Chromium.
 * El transporte IPC es exclusivo del benchmark y no sustituye BullMQ en producción.
 */
import { procesarPdf } from '../src/pdf-worker/procesar';
import { ejecutarEnWorkerPdf } from '../src/pdf-worker/contexto';
import {
  documentoHtml,
  renderizarHtml,
  cerrarNavegadorPdf,
} from '../src/pdf-worker/html';
import type { SolicitudPdf } from '../src/pdf-worker/contrato';

let cola = Promise.resolve();
process.on('message', (mensaje: { cerrar?: boolean; sobre?: SolicitudPdf }) => {
  if (mensaje.cerrar) {
    void cola.finally(async () => {
      await cerrarNavegadorPdf();
      process.disconnect?.();
    });
    return;
  }
  const sobre = mensaje.sobre;
  cola = cola.then(async () => {
    try {
      if (!sobre) throw new Error('Falta el sobre PDF.');
      const resultado = await procesarPdf(sobre);
      process.send?.({ id: sobre.id, resultado });
    } catch {
      process.send?.({
        id: sobre?.id,
        error: 'Falló el renderizado real del documento de prueba.',
      });
    }
  });
});
void ejecutarEnWorkerPdf(() =>
  renderizarHtml(
    documentoHtml('Preparación SS-55', '<p>Worker de pruebas</p>'),
  ),
)
  .then(() => process.send?.({ listo: true, pid: process.pid }))
  .catch((error: unknown) => {
    process.send?.({
      error:
        error instanceof Error ? error.message : 'No se pudo abrir Chromium.',
    });
    process.disconnect?.();
    process.exitCode = 1;
  });
