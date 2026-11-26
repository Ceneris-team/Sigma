import { contextoRlsActual } from '../db/contexto-rls';
import { randomUUID, createHash } from 'node:crypto';
import { Queue, QueueEvents } from 'bullmq';
import IORedis from 'ioredis';
import { ServiceUnavailableException } from '@nestjs/common';
import { programaActual } from '../common/programa-contexto';
import {
  COLA_PDF,
  MAX_SALIDA,
  validarSolicitud,
  type SolicitudPdf,
  type ReferenciaPdf,
  type TipoPdf,
} from './contrato';

export class ClientePdf {
  private readonly conexion: IORedis;
  private readonly eventosConexion: IORedis;
  private readonly cola: Queue<SolicitudPdf, ReferenciaPdf>;
  private readonly eventos: QueueEvents;
  constructor(
    url: string,
    private readonly timeoutMs = 45000,
    private readonly prefijo = 'sigma',
  ) {
    this.conexion = new IORedis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 3000,
    });
    this.eventosConexion = new IORedis(url, {
      maxRetriesPerRequest: null,
      connectTimeout: 3000,
    });
    this.conexion.on('error', () => {});
    this.eventosConexion.on('error', () => {});
    this.cola = new Queue(COLA_PDF, {
      connection: this.conexion,
      prefix: prefijo,
    });
    this.cola.on('error', () => {});
    this.eventos = new QueueEvents(COLA_PDF, {
      connection: this.eventosConexion,
      prefix: prefijo,
    });
    this.eventos.on('error', () => {});
  }
  async generar(
    tipo: TipoPdf,
    metodo: string,
    argumentos: unknown[],
    tenantId: string,
  ): Promise<Buffer> {
    const inicio = performance.now();
    const sobre: SolicitudPdf = {
      version: 1,
      id: randomUUID(),
      tenantId,
      tipo,
      metodo,
      argumentos,
      venceEn: Date.now() + this.timeoutMs,
    };
    validarSolicitud(sobre);
    let job: Awaited<ReturnType<typeof this.cola.add>> | undefined;
    try {
      // La espera de disponibilidad también tiene límite; no bloquear indefinidamente si Redis cae.
      await this.limitar(this.eventos.waitUntilReady(), 3000);
      await this.limitar(this.cola.waitUntilReady(), 3000);
      job = await this.limitar(
        this.cola.add(tipo, sobre, {
          jobId: sobre.id,
          attempts: 1,
          removeOnComplete: { age: 60, count: 100 },
          removeOnFail: { age: 60, count: 100 },
        }),
        3000,
      );
      const restante = sobre.venceEn - Date.now();
      if (restante <= 0) throw new Error('Tiempo agotado');
      const salida = await job.waitUntilFinished(this.eventos, restante);
      if (!salida || salida.id !== sobre.id || salida.tenantId !== tenantId)
        throw new Error('Respuesta PDF inválida');
      const codificado = await this.limitar(
        this.conexion.get(this.prefijo + ':pdf-result:' + sobre.id),
        3000,
      );
      if (!codificado || codificado.length > Math.ceil(MAX_SALIDA / 3) * 4)
        throw new Error('Resultado PDF ausente o demasiado grande');
      const buffer = Buffer.from(codificado, 'base64');
      if (
        buffer.length > MAX_SALIDA ||
        buffer.subarray(0, 5).toString() !== '%PDF-' ||
        createHash('sha256').update(buffer).digest('hex') !== salida.sha256
      )
        throw new Error('Integridad de respuesta PDF inválida');
      // Métrica extremo a extremo: incluye espera en cola, transporte y renderizado.
      console.info(
        JSON.stringify({
          evento: 'pdf_finalizado',
          tipo,
          metodo,
          ms: performance.now() - inicio,
          renderMs: salida.renderMs,
          workerId: salida.workerId,
        }),
      );
      return buffer;
    } catch {
      throw new ServiceUnavailableException(
        'El servicio PDF no está disponible o superó el tiempo de espera. Intenta nuevamente.',
      );
    } finally {
      // El resultado no necesita persistir en Redis después de entregarse.
      if (job) {
        await this.limitar(job.remove(), 1000).catch(() => {});
        await this.limitar(
          this.conexion.del(this.prefijo + ':pdf-result:' + sobre.id),
          1000,
        ).catch(() => {});
      }
    }
  }
  private limitar<T>(p: Promise<T>, ms: number): Promise<T> {
    let timer: NodeJS.Timeout;
    return Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timeout PDF')), ms);
      }),
    ]).finally(() => clearTimeout(timer));
  }
  async cerrar() {
    try {
      await Promise.allSettled([
        this.limitar(this.cola.close(), 3000),
        this.limitar(this.eventos.close(), 3000),
      ]);
    } finally {
      this.conexion.disconnect();
      this.eventosConexion.disconnect();
    }
  }
}
let cliente: ClientePdf | undefined;
export function generarPdfRemoto(
  tipo: TipoPdf,
  metodo: string,
  argumentos: unknown[],
  tenantId = contextoRlsActual().tenantId || programaActual()?.id,
): Promise<Buffer> {
  if (!tenantId)
    throw new ServiceUnavailableException(
      'La generación PDF requiere el contexto de una organización.',
    );
  const url = process.env.REDIS_URL;
  if (!url)
    throw new ServiceUnavailableException(
      'Configura REDIS_URL y ejecuta el worker PDF independiente.',
    );
  cliente ??= new ClientePdf(
    url,
    45000,
    process.env.COLA_TRABAJOS_PREFIJO || 'sigma',
  );
  return cliente.generar(tipo, metodo, argumentos, tenantId);
}
export async function cerrarClientePdf() {
  await cliente?.cerrar();
  cliente = undefined;
}
