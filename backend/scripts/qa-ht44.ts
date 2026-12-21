import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import IORedis from 'ioredis';
import { ClientePdf } from '../src/pdf-worker/cliente';
import { COLA_PDF } from '../src/pdf-worker/contrato';

async function main() {
  const url = process.env.HT44_REDIS_URL;
  if (
    !url ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)
  )
    throw new Error(
      'HT44_REDIS_URL debe señalar Redis de pruebas local; no se limpia una cola de negocio.',
    );
  const prefix = 'qa-ht44-' + randomUUID();
  const workers: ChildProcess[] = [];
  const redis = new IORedis(url, { maxRetriesPerRequest: 1 });
  const cliente = new ClientePdf(url, 45000, prefix);
  const cantidad = Number(process.env.HT44_MUESTRAS || 40);
  if (!Number.isInteger(cantidad) || cantidad < 20 || cantidad > 200)
    throw new Error('HT44_MUESTRAS: entre 20 y 200.');
  const muestras: {
    replicas: number;
    ms: number;
    paginas: number;
    bytes: number;
  }[] = [];
  let replicasActivas = 1;
  const atendidos = new Map<string, number>();
  function worker(id: string): Promise<void> {
    return new Promise((resolveReady, reject) => {
      const p = spawn(
        process.execPath,
        [resolve('dist/src/pdf-worker/main.js')],
        {
          cwd: process.cwd(),
          windowsHide: true,
          env: {
            ...process.env,
            REDIS_URL: url,
            COLA_TRABAJOS_PREFIJO: prefix,
            PDF_WORKER_ID: id,
            PDF_WORKER_CONCURRENCIA: '1',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      workers.push(p);
      const timer = setTimeout(
        () => reject(new Error('El worker no arrancó en 30 s.')),
        30000,
      );
      let listo = false,
        buffer = '';
      p.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString();
        const lines = buffer.split('\n');
        buffer = lines.pop()!;
        for (const line of lines)
          try {
            const m = JSON.parse(line) as { evento: string; workerId?: string };
            if (m.evento === 'pdf_worker_listo' && !listo) {
              listo = true;
              clearTimeout(timer);
              resolveReady();
            }
            if (m.evento === 'pdf_renderizado' && m.workerId)
              atendidos.set(m.workerId, (atendidos.get(m.workerId) || 0) + 1);
          } catch {
            /* otros logs no son métricas */
          }
      });
      p.stderr.on('data', () => {
        /* los fallos se reflejan en el trabajo; no imprimir payloads */
      });
      p.once('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
      p.once('exit', (code) => {
        if (!listo) {
          clearTimeout(timer);
          reject(new Error('Worker terminó antes de iniciar: ' + code));
        }
      });
    });
  }
  const tenantId = randomUUID();
  const cadena = {
    codigo: 'QA-HT44',
    proyectoCodigo: 'PRUEBA',
    proyectoNombre: 'Proyecto ficticio de rendimiento',
    sedeNombre: 'Sede QA',
    agenteNombre: 'Ruido',
    periodoInicio: '2026-11-01',
    periodoFin: '2026-11-24',
    items: Array.from({ length: 30 }, (_, i) => ({
      numeroMuestra: i + 1,
      fechaMuestra: '2026-11-24',
      nombreTrabajador: 'Persona ficticia ' + (i + 1),
      valorTwa: '80.5',
      unidad: 'dB(A)',
    })),
  };
  async function medir() {
    const inicio = performance.now();
    const buffer = await cliente.generar(
      'cadena',
      'generar',
      [cadena],
      tenantId,
    );
    const ms = performance.now() - inicio;
    const pdf = await PDFDocument.load(buffer);
    if (pdf.getPageCount() < 1) throw new Error('PDF vacío');
    muestras.push({
      replicas: replicasActivas,
      ms,
      paginas: pdf.getPageCount(),
      bytes: buffer.length,
    });
  }
  try {
    await redis.ping();
    await worker('replica-A');
    const fases: {
      replicas: number;
      muestras: number;
      p95Ms: number;
      cadenasPorSegundo: number;
    }[] = [];
    // Sin calentamiento excluido: las primeras solicitudes también forman parte de la muestra.
    for (const numero of [1, 2]) {
      if (numero === 2) await worker('replica-B');
      replicasActivas = numero;
      const inicio = performance.now();
      for (let i = 0; i < cantidad; i += 2)
        await Promise.all([medir(), ...(i + 1 < cantidad ? [medir()] : [])]);
      const duracion = performance.now() - inicio;
      const ms = muestras
        .filter((m) => m.replicas === numero)
        .map((m) => m.ms)
        .sort((a, b) => a - b);
      fases.push({
        replicas: numero,
        muestras: ms.length,
        p95Ms: ms[Math.ceil(0.95 * ms.length) - 1],
        cadenasPorSegundo: ms.length / (duracion / 1000),
      });
    }
    if (atendidos.size !== 2)
      throw new Error(
        'No se demostró procesamiento por dos procesos independientes.',
      );
    // Retirar una réplica y comprobar que la otra sigue respondiendo.
    const retirado = workers.shift()!;
    const muerto = new Promise<void>((r) => retirado.once('exit', () => r()));
    retirado.kill('SIGTERM');
    await muerto;
    const buffer = await cliente.generar(
      'cadena',
      'generar',
      [cadena],
      tenantId,
    );
    if (!(await PDFDocument.load(buffer)).getPageCount())
      throw new Error('No continuó la réplica restante.');
    const orden = muestras.map((m) => m.ms).sort((a, b) => a - b);
    const p95 = orden[Math.ceil(0.95 * orden.length) - 1];
    const cumpleP95 = fases.every((fase) => fase.p95Ms < 10000);
    const evidencia = {
      historia:
        process.env.SS55_MEDICION === 'true' ? 'SS-55 / HT-32' : 'HT-44',
      subtareas:
        process.env.SS55_MEDICION === 'true'
          ? ['SS-160', 'SS-161', 'SS-163']
          : ['SIG-418', 'SIG-419', 'SIG-420', 'SIG-421'],
      fecha: new Date().toISOString(),
      entorno: process.platform,
      node: process.version,
      alcance:
        'Cola → worker HTML/Playwright → bytes PDF; no incluye consultas ni persistencia HTTP de la cadena.',
      procesos: 2,
      productorPid: process.pid,
      fases,
      apiConsumidoresPdf: 0,
      concurrenciaSolicitudes: 2,
      elementosPorCadena: 30,
      muestras: muestras.length,
      p95Ms: p95,
      cumpleP95,
      porReplica: Object.fromEntries(atendidos),
      continuaConUnaReplica: true,
      mediciones: muestras,
    };
    await mkdir(resolve('docs/evidencias'), { recursive: true });
    await writeFile(
      resolve(
        process.env.SS55_MEDICION === 'true'
          ? 'docs/evidencias/SS-55_cola.json'
          : 'docs/evidencias/ht44-rendimiento.local.json',
      ),
      JSON.stringify(evidencia, null, 2) + '\n',
    );
    console.info(
      JSON.stringify({
        p95Ms: p95,
        muestras: muestras.length,
        cumple: cumpleP95,
        replicas: 2,
      }),
    );
    if (!cumpleP95) process.exitCode = 1;
  } finally {
    for (const p of workers) p.kill('SIGTERM');
    await cliente.cerrar();
    // Solo claves del prefijo aleatorio creado por esta ejecución. Nunca FLUSHDB/FLUSHALL.
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(
        cursor,
        'MATCH',
        prefix + ':' + COLA_PDF + ':*',
        'COUNT',
        100,
      );
      cursor = next;
      if (keys.length) await redis.del(...keys);
    } while (cursor !== '0');
    redis.disconnect();
  }
}
void main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
