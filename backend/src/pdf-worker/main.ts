import { hostname } from 'node:os';
import { Worker, Queue, UnrecoverableError } from 'bullmq';
import IORedis from 'ioredis';
import { COLA_PDF, validarSolicitud, type SolicitudPdf } from './contrato';
import { procesarPdf } from './procesar';
import { cerrarNavegadorPdf, renderizarHtml, documentoHtml } from './html';
import { ejecutarEnWorkerPdf } from './contexto';

async function iniciar() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error('El worker PDF requiere REDIS_URL.');
  const concurrencia = Number(process.env.PDF_WORKER_CONCURRENCIA || 2);
  if (!Number.isInteger(concurrencia) || concurrencia < 1 || concurrencia > 8)
    throw new Error('PDF_WORKER_CONCURRENCIA debe estar entre 1 y 8.');
  // Readiness solo después de comprobar que Chromium puede generar un PDF.
  await ejecutarEnWorkerPdf(() =>
    renderizarHtml(documentoHtml('Preparación del worker PDF', '<p>Ready</p>')),
  );
  const prefix = process.env.COLA_TRABAJOS_PREFIJO || 'sigma';
  const connection = new IORedis(url, { maxRetriesPerRequest: null });
  connection.on('error', () => {});
  const queue = new Queue(COLA_PDF, { connection, prefix });
  queue.on('error', () => {});
  const heartbeatKey =
    prefix + ':pdf-worker:' + (process.env.PDF_WORKER_ID || hostname());
  const heartbeat = setInterval(() => {
    if (connection.status === 'ready')
      void connection.set(heartbeatKey, 'ready', 'EX', 30).catch(() => {});
  }, 10000);
  heartbeat.unref();
  const worker = new Worker<SolicitudPdf>(
    COLA_PDF,
    async (job) => {
      try {
        validarSolicitud(job.data);
      } catch {
        throw new UnrecoverableError('Solicitud PDF inválida o vencida.');
      }
      const result = await procesarPdf(job.data);
      console.info(
        JSON.stringify({
          evento: 'pdf_renderizado',
          tipo: job.data.tipo,
          ms: result.renderMs,
          workerId: result.workerId,
        }),
      );
      const { pdf, ...metadatos } = result;
      // Evita conservar bytes PDF en el stream de eventos de BullMQ.
      await connection.set(prefix + ':pdf-result:' + result.id, pdf, 'EX', 60);
      return metadatos;
    },
    { connection, prefix, concurrency: concurrencia, lockDuration: 60000 },
  );
  worker.on('error', () =>
    console.error('Worker PDF: conexión o procesamiento no disponible.'),
  );
  worker.on('failed', (job) =>
    console.error(
      JSON.stringify({ evento: 'pdf_fallido', tipo: job?.data.tipo }),
    ),
  );
  // BullMQ borra por edad al finalizar otros trabajos; este barrido también limpia colas inactivas.
  const limpieza = setInterval(() => {
    void Promise.all([
      queue.clean(60000, 1000, 'completed'),
      queue.clean(60000, 1000, 'failed'),
    ]).catch(() => {});
  }, 30000);
  limpieza.unref();
  let cerrando = false;
  const cerrar = async () => {
    if (cerrando) return;
    cerrando = true;
    clearInterval(limpieza);
    clearInterval(heartbeat);
    await worker.close();
    await cerrarNavegadorPdf();
    await queue.close();
    if (connection.status === 'ready') await connection.del(heartbeatKey);
    connection.disconnect();
  };
  process.once('SIGINT', () => {
    void cerrar();
  });
  process.once('SIGTERM', () => {
    void cerrar();
  });
  await worker.waitUntilReady();
  await connection.set(heartbeatKey, 'ready', 'EX', 30);
  console.info(
    JSON.stringify({
      evento: 'pdf_worker_listo',
      pid: process.pid,
      concurrencia,
    }),
  );
}
void iniciar().catch(() => {
  console.error('No se pudo iniciar el worker PDF. Revisa su configuración.');
  process.exitCode = 1;
});
