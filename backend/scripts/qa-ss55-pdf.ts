import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import type { SolicitudPdf, ResultadoPdf } from '../src/pdf-worker/contrato';

type Medicion = {
  ms: number;
  renderMs: number;
  bytes: number;
  paginas: number;
  workerPid: number;
};
type Respuesta = {
  listo?: boolean;
  pid?: number;
  id?: string;
  resultado?: ResultadoPdf;
  error?: string;
};
interface Replica {
  proceso: ChildProcess;
  pedir: () => Promise<Medicion>;
  cerrar: () => Promise<void>;
}
async function main() {
  const salida = resolve(
    process.env.SS55_REPORTE_RENDER ||
      'docs/evidencias/SS-55_render-local.json',
  );
  const cantidad = Number(process.env.SS55_MUESTRAS || 40);
  if (
    !Number.isInteger(cantidad) ||
    cantidad < 20 ||
    cantidad > 200 ||
    cantidad % 2
  )
    throw new Error('SS55_MUESTRAS debe ser par, entre 20 y 200.');
  await mkdir(resolve(salida, '..'), { recursive: true });
  const cwdWorker = resolve(salida, '../worker-cwd');
  await mkdir(cwdWorker, { recursive: true });
  const replicas: Replica[] = [];
  const tenantId = randomUUID();
  const datos = {
    codigo: 'SS55-PRUEBA',
    proyectoCodigo: 'SINTETICO',
    proyectoNombre: 'Proyecto de prueba sin datos personales',
    sedeNombre: 'Sede de pruebas',
    agenteNombre: 'Ruido',
    periodoInicio: '2026-12-01',
    periodoFin: '2026-12-14',
    items: Array.from({ length: 30 }, (_, i) => ({
      numeroMuestra: i + 1,
      fechaMuestra: '2026-12-14',
      nombreTrabajador: `Persona sintética ${i + 1}`,
      valorTwa: '0',
      unidad: 'dB(A)',
    })),
  };
  const contexto = {
    historia: 'SS-55 / HT-32',
    fecha: new Date().toISOString(),
    plataforma: process.platform,
    node: process.version,
    transporte: 'IPC local de benchmark',
    incluyeRedis: false,
    incluyeApiNegocio: false,
    alcance:
      'Productor, transporte IPC, dispatcher real y Playwright en procesos independientes. No acredita p95 del endpoint de negocio ni transporte BullMQ.',
    productorPid: process.pid,
    concurrencia: 2,
    elementosPorCadena: 30,
  };
  async function nuevaReplica(): Promise<Replica> {
    const entorno = { ...process.env };
    for (const key of Object.keys(entorno))
      if (
        /SECRET|PASSWORD|TOKEN|DATABASE_URL|REDIS_URL|SMTP|EMOS|AWS_ACCESS/i.test(
          key,
        )
      )
        delete entorno[key];
    const proceso = spawn(
      process.execPath,
      [resolve(__dirname, 'qa-ss55-render-worker.js')],
      {
        cwd: cwdWorker,
        windowsHide: true,
        env: entorno,
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      },
    );
    proceso.stderr?.resume();
    const pendientes = new Map<
      string,
      { resolver: (r: ResultadoPdf) => void; rechazar: (e: Error) => void }
    >();
    const pedir = async () => {
      const id = randomUUID(),
        inicio = performance.now();
      const sobre: SolicitudPdf = {
        version: 1,
        id,
        tenantId,
        tipo: 'cadena',
        metodo: 'generar',
        argumentos: [datos],
        venceEn: Date.now() + 45000,
      };
      const resultado = await new Promise<ResultadoPdf>(
        (resolver, rechazar) => {
          const timer = setTimeout(() => {
            pendientes.delete(id);
            rechazar(new Error('La réplica superó 45 s.'));
          }, 45000);
          pendientes.set(id, {
            resolver: (r) => {
              clearTimeout(timer);
              resolver(r);
            },
            rechazar: (e) => {
              clearTimeout(timer);
              rechazar(e);
            },
          });
          proceso.send({ sobre }, (error) => {
            if (error) {
              pendientes.get(id)?.rechazar(error);
              pendientes.delete(id);
            }
          });
        },
      );
      const bytes = Buffer.from(resultado.pdf, 'base64');
      if (
        resultado.id !== id ||
        resultado.tenantId !== tenantId ||
        resultado.sha256 !== createHash('sha256').update(bytes).digest('hex')
      )
        throw new Error('Respuesta PDF fuera de contexto o alterada.');
      const pdf = await PDFDocument.load(bytes);
      if (!pdf.getPageCount()) throw new Error('Documento sin páginas.');
      return {
        ms: performance.now() - inicio,
        renderMs: resultado.renderMs,
        bytes: bytes.length,
        paginas: pdf.getPageCount(),
        workerPid: proceso.pid!,
      };
    };
    const cerrar = () =>
      new Promise<void>((r) => {
        if (proceso.exitCode !== null || proceso.signalCode !== null) {
          r();
          return;
        }
        const timer = setTimeout(() => {
          proceso.kill();
          r();
        }, 5000);
        proceso.once('exit', () => {
          clearTimeout(timer);
          r();
        });
        if (proceso.connected) proceso.send({ cerrar: true });
        else proceso.kill();
      });
    const replica = { proceso, pedir, cerrar };
    replicas.push(replica);
    await new Promise<void>((resolver, rechazar) => {
      const timer = setTimeout(
        () => rechazar(new Error('Chromium no inició en 45 s.')),
        45000,
      );
      proceso.on('message', (m: Respuesta) => {
        if (m.listo) {
          clearTimeout(timer);
          resolver();
        }
        if (m.error && !m.id) {
          clearTimeout(timer);
          rechazar(new Error(m.error));
        }
        if (m.id) {
          const p = pendientes.get(m.id);
          if (m.resultado) p?.resolver(m.resultado);
          else p?.rechazar(new Error(m.error));
          pendientes.delete(m.id);
        }
      });
      proceso.once('error', (e) => {
        clearTimeout(timer);
        rechazar(e);
      });
      proceso.once('exit', () => {
        clearTimeout(timer);
        rechazar(new Error('El worker terminó.'));
        for (const p of pendientes.values())
          p.rechazar(
            new Error('El worker terminó con solicitudes pendientes.'),
          );
        pendientes.clear();
      });
    });
    return replica;
  }
  const fases: {
    replicas: number;
    muestras: number;
    p95Ms: number;
    cadenasPorSegundo: number;
    porProceso: Record<string, number>;
    mediciones: Medicion[];
  }[] = [];
  try {
    const a = await nuevaReplica();
    for (const numero of [1, 2]) {
      const activas = numero === 1 ? [a] : [a, await nuevaReplica()];
      const inicio = performance.now(),
        mediciones: Medicion[] = [];
      for (let i = 0; i < cantidad; i += 2)
        mediciones.push(
          ...(await Promise.all([
            activas[i % numero].pedir(),
            activas[(i + 1) % numero].pedir(),
          ])),
        );
      const duracion = performance.now() - inicio;
      const orden = mediciones.map((m) => m.ms).sort((x, y) => x - y);
      const porProceso: Record<string, number> = {};
      for (const m of mediciones)
        porProceso[m.workerPid] = (porProceso[m.workerPid] || 0) + 1;
      if (Object.keys(porProceso).length !== numero)
        throw new Error('No trabajaron todas las réplicas.');
      fases.push({
        replicas: numero,
        muestras: mediciones.length,
        p95Ms: orden[Math.ceil(0.95 * orden.length) - 1],
        cadenasPorSegundo: cantidad / (duracion / 1000),
        porProceso,
        mediciones,
      });
    }
    await a.cerrar();
    const continuidad = await replicas[1].pedir();
    const evidencia = {
      ...contexto,
      estado: 'correcta',
      fases,
      razonCapacidadDosSobreUna:
        fases[1].cadenasPorSegundo / fases[0].cadenasPorSegundo,
      continuaConUnaReplica: continuidad.workerPid === replicas[1].proceso.pid,
      p95EndpointApiMs: null,
    };
    await writeFile(salida, JSON.stringify(evidencia, null, 2) + '\n');
    console.info(
      JSON.stringify({
        estado: evidencia.estado,
        fases: fases.map(({ mediciones, ...f }) => ({
          ...f,
          mediciones: mediciones.length,
        })),
        continuaConUnaReplica: evidencia.continuaConUnaReplica,
      }),
    );
  } catch (e) {
    await writeFile(
      salida,
      JSON.stringify(
        {
          ...contexto,
          estado: 'fallida',
          fases,
          error: e instanceof Error ? e.message : 'Error de medición',
          p95EndpointApiMs: null,
        },
        null,
        2,
      ) + '\n',
    );
    throw e;
  } finally {
    await Promise.all(replicas.map((r) => r.cerrar()));
  }
}
void main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
