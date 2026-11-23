/**
 * HT-34-T01: motor de la cola sobre BullMQ + Redis.
 *
 * - Cola principal `trabajos`: reintentos con backoff exponencial.
 * - Cola de fallos `trabajos-fallidos` (dead-letter): cuando un trabajo agota
 *   sus intentos, o el procesador lanza `ErrorPermanente`, se copia aquí con
 *   el sobre, el error y los intentos. Nadie la consume: queda para revisión y
 *   para `reintentarFallido`. El trabajo original sigue en estado `failed` de
 *   la cola principal durante la retención, así que si el proceso cae justo
 *   antes de copiarlo a la cola de fallos el rastro no se pierde.
 */
import { Logger } from '@nestjs/common';
import { Job, Queue, UnrecoverableError, Worker } from 'bullmq';
import IORedis, { RedisOptions } from 'ioredis';
import {
  ConfigColaTrabajos,
  NOMBRE_COLA,
  NOMBRE_COLA_FALLOS,
} from './cola-trabajos.config';
import {
  ColaNoDisponibleError,
  ErrorPermanente,
  EstadoTrabajo,
  EstadoTrabajoCola,
  MotorCola,
  OpcionesEncolado,
  ProcesadorTrabajo,
  SobreTrabajo,
  TrabajoEncolado,
  TrabajoFallido,
} from './cola-trabajos.tipos';

interface DatosFallido {
  sobre: SobreTrabajo;
  error: string;
  intentosHechos: number;
  permanente: boolean;
  fallidoEn: string;
  opciones: { intentos: number; esperaBaseMs: number };
}

/** Lo justo de `new IORedis(...)` que usa el motor; permite sustituirlo en pruebas. */
export type FabricaConexion = (url: string, opciones: RedisOptions) => IORedis;

const MS_LIMITE_OPERACION = 3_000;
const MS_LIMITE_CIERRE = 5_000;

const fabricaPorDefecto: FabricaConexion = (url, opciones) =>
  new IORedis(url, opciones);

export class MotorBullmq implements MotorCola {
  readonly modo = 'redis' as const;
  private readonly logger = new Logger('ColaTrabajos');
  private conexionCola?: IORedis;
  private conexionWorker?: IORedis;
  private cola?: Queue<SobreTrabajo>;
  private colaFallos?: Queue<DatosFallido>;
  private worker?: Worker<SobreTrabajo>;
  private ultimoAvisoError = 0;

  constructor(
    private readonly config: ConfigColaTrabajos,
    private readonly fabrica: FabricaConexion = fabricaPorDefecto,
  ) {}

  iniciar(ejecutar: ProcesadorTrabajo): Promise<void> {
    const url = this.config.redisUrl;
    if (!url) throw new Error('MotorBullmq requiere REDIS_URL');

    // La cola falla rápido si Redis no está (no se queda colgada la petición
    // HTTP que encola); el worker sí espera indefinidamente a que vuelva.
    this.conexionCola = this.fabrica(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.conexionWorker = this.fabrica(url, { maxRetriesPerRequest: null });
    for (const c of [this.conexionCola, this.conexionWorker]) {
      c.on('error', (e: Error) => this.avisarError(e));
    }

    const prefix = this.config.prefijo;
    this.cola = new Queue<SobreTrabajo>(NOMBRE_COLA, {
      connection: this.conexionCola,
      prefix,
      defaultJobOptions: {
        removeOnComplete: { age: this.config.retencionCompletadosSeg },
        removeOnFail: { age: this.config.retencionFallidosSeg },
      },
    });
    this.colaFallos = new Queue<DatosFallido>(NOMBRE_COLA_FALLOS, {
      connection: this.conexionCola,
      prefix,
      defaultJobOptions: {
        removeOnComplete: { age: this.config.retencionFallidosSeg },
        removeOnFail: { age: this.config.retencionFallidosSeg },
      },
    });
    this.cola.on('error', (e) => this.avisarError(e));
    this.colaFallos.on('error', (e) => this.avisarError(e));

    this.worker = new Worker<SobreTrabajo>(
      NOMBRE_COLA,
      async (job) => {
        try {
          return await ejecutar(job.data, {
            id: String(job.id),
            intento: job.attemptsMade + 1,
            intentosMaximos: job.opts.attempts ?? 1,
            actualizarAvance: (p) =>
              job.updateProgress(Math.max(0, Math.min(100, Math.round(p)))),
          });
        } catch (e) {
          // BullMQ no reintenta un UnrecoverableError: va directo a `failed`.
          if (e instanceof ErrorPermanente)
            throw new UnrecoverableError(e.message);
          throw e;
        }
      },
      {
        connection: this.conexionWorker,
        prefix,
        concurrency: this.config.concurrencia,
      },
    );
    this.worker.on('error', (e) => this.avisarError(e));
    this.worker.on('failed', (job, error) => {
      if (job) void this.alFallar(job, error);
    });

    // No bloquea el arranque del API si Redis aún no responde: el worker se
    // conecta solo cuando vuelva y `encolar` responde ColaNoDisponibleError.
    void this.esperarConexion(MS_LIMITE_OPERACION).catch((e: Error) =>
      this.logger.error(
        `${e.message}; el API arranca igual y reintentará la conexión.`,
      ),
    );
    return Promise.resolve();
  }

  /** Copia a la cola de fallos el trabajo que ya no se reintentará. */
  async alFallar(job: Job<SobreTrabajo>, error: Error): Promise<void> {
    const permanente =
      error instanceof UnrecoverableError ||
      error.name === 'UnrecoverableError';
    const maximos = job.opts.attempts ?? 1;
    if (!permanente && job.attemptsMade < maximos) return; // habrá reintento
    try {
      const datos: DatosFallido = {
        sobre: job.data,
        error: error.message,
        intentosHechos: job.attemptsMade,
        permanente,
        fallidoEn: new Date().toISOString(),
        opciones: {
          intentos: maximos,
          esperaBaseMs: this.esperaBaseDe(job),
        },
      };
      await this.colaFallos!.add(job.data.tipo, datos, {
        jobId: String(job.id),
      });
      this.logger.warn(
        `Trabajo ${job.id} (${job.data.tipo}) a la cola de fallos tras ${job.attemptsMade} intento(s): ${error.message}`,
      );
    } catch (e) {
      this.logger.error(
        `No se pudo registrar ${job.id} en la cola de fallos; sigue en 'failed' de la cola principal`,
        e instanceof Error ? e.stack : String(e),
      );
    }
  }

  async encolar(
    id: string,
    sobre: SobreTrabajo,
    opciones: Required<OpcionesEncolado>,
  ): Promise<TrabajoEncolado> {
    const cola = this.exigirCola();
    try {
      return await this.conLimite(async () => {
        const existente = await cola.getJob(id);
        if (existente) return { id, modo: this.modo, nuevo: false };
        await cola.add(sobre.tipo, sobre, {
          jobId: id,
          attempts: opciones.intentos,
          backoff: { type: 'exponential', delay: opciones.esperaBaseMs },
          delay: opciones.retrasoMs || undefined,
        });
        return { id, modo: this.modo, nuevo: true };
      });
    } catch (e) {
      throw e instanceof ColaNoDisponibleError
        ? e
        : new ColaNoDisponibleError(e);
    }
  }

  async estado(id: string): Promise<EstadoTrabajo | null> {
    // Primero el estado y después el trabajo: al revés, un trabajo leído aún
    // en espera podía mostrarse «completado» sin su resultado.
    const [crudo, job] = await this.conLimite(async () => {
      const s = await this.exigirCola().getJobState(id);
      return [s, await this.exigirCola().getJob(id)] as const;
    });
    if (!job || crudo === 'unknown') return null;
    const estado: EstadoTrabajoCola =
      crudo === 'active'
        ? 'activo'
        : crudo === 'completed'
          ? 'completado'
          : crudo === 'failed'
            ? 'fallido'
            : crudo === 'delayed' && job.attemptsMade > 0
              ? 'reintentando'
              : 'en_espera';
    return {
      id,
      tipo: job.data.tipo,
      programaId: job.data.programaId,
      usuarioId: job.data.usuarioId,
      estado,
      avance:
        typeof job.progress === 'number'
          ? job.progress
          : estado === 'completado'
            ? 100
            : 0,
      intentosHechos: job.attemptsMade,
      intentosMaximos: job.opts.attempts ?? 1,
      error: job.failedReason || null,
      resultado: job.returnvalue ?? null,
      creadoEn: new Date(job.timestamp),
      terminadoEn: job.finishedOn ? new Date(job.finishedOn) : null,
    };
  }

  async listarFallidos(limite: number): Promise<TrabajoFallido[]> {
    const jobs = await this.conLimite(() =>
      this.exigirFallos().getJobs(['waiting'], 0, limite - 1, false),
    );
    return jobs.map((j) => ({
      id: String(j.id),
      sobre: j.data.sobre,
      error: j.data.error,
      intentosHechos: j.data.intentosHechos,
      permanente: j.data.permanente,
      fallidoEn: new Date(j.data.fallidoEn),
    }));
  }

  async reintentarFallido(id: string): Promise<TrabajoEncolado | null> {
    const registro = await this.conLimite(() => this.exigirFallos().getJob(id));
    if (!registro) return null;
    const original = await this.exigirCola().getJob(id);
    if (original && (await original.getState()) === 'failed') {
      await original.retry('failed', {
        resetAttemptsMade: true,
        resetAttemptsStarted: true,
      });
    } else {
      // El original ya se purgó por retención: se encola de nuevo con el sobre guardado.
      if (original) await original.remove();
      await this.exigirCola().add(
        registro.data.sobre.tipo,
        registro.data.sobre,
        {
          jobId: id,
          attempts: registro.data.opciones.intentos,
          backoff: {
            type: 'exponential',
            delay: registro.data.opciones.esperaBaseMs,
          },
        },
      );
    }
    await registro.remove();
    return { id, modo: this.modo, nuevo: true };
  }

  async cerrar(): Promise<void> {
    // Sin Redis, BullMQ espera la conexión para cerrar: se corta por tiempo
    // y se desconecta a la fuerza para no colgar el apagado del API.
    const cerrarTodo = async () => {
      await this.worker?.close();
      await this.cola?.close();
      await this.colaFallos?.close();
    };
    await Promise.race([
      cerrarTodo().catch(() => undefined),
      new Promise((r) => setTimeout(r, MS_LIMITE_CIERRE).unref()),
    ]);
    for (const c of [this.conexionWorker, this.conexionCola]) {
      if (!c || c.status === 'end') continue;
      if (c.status === 'ready') await c.quit().catch(() => c.disconnect());
      else c.disconnect();
    }
  }

  /** Espera a que la conexión de la cola esté lista, como mucho `ms`. */
  private async esperarConexion(ms: number): Promise<void> {
    const c = this.conexionCola;
    if (!c) throw new ColaNoDisponibleError('la cola no se inició');
    if (c.status === 'ready') return;
    let t: NodeJS.Timeout | undefined;
    let alListo: (() => void) | undefined;
    try {
      await new Promise<void>((resolver, rechazar) => {
        alListo = resolver;
        c.once('ready', alListo);
        t = setTimeout(
          () =>
            rechazar(
              new ColaNoDisponibleError(
                `Redis no está conectado (estado: ${c.status})`,
              ),
            ),
          ms,
        );
      });
    } finally {
      clearTimeout(t);
      if (alListo) c.off('ready', alListo);
    }
  }

  /**
   * Toda operación sobre Redis se corta a los MS_LIMITE_OPERACION (incluida
   * la espera de conexión), para que una petición HTTP nunca quede colgada.
   */
  private async conLimite<T>(op: () => Promise<T>): Promise<T> {
    const inicio = Date.now();
    await this.esperarConexion(MS_LIMITE_OPERACION);
    const restante = Math.max(1, MS_LIMITE_OPERACION - (Date.now() - inicio));
    let t: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        op(),
        new Promise<never>((_, rechazar) => {
          t = setTimeout(
            () =>
              rechazar(
                new ColaNoDisponibleError(
                  `sin respuesta en ${MS_LIMITE_OPERACION} ms`,
                ),
              ),
            restante,
          );
        }),
      ]);
    } finally {
      clearTimeout(t);
    }
  }

  private esperaBaseDe(job: Job): number {
    const b = job.opts.backoff;
    return typeof b === 'object' && b && typeof b.delay === 'number'
      ? b.delay
      : 0;
  }

  private exigirCola(): Queue<SobreTrabajo> {
    if (!this.cola) throw new ColaNoDisponibleError('la cola no se inició');
    return this.cola;
  }

  private exigirFallos(): Queue<DatosFallido> {
    if (!this.colaFallos)
      throw new ColaNoDisponibleError('la cola no se inició');
    return this.colaFallos;
  }

  /** ioredis emite un error por cada reconexión: se registra uno por minuto. */
  private avisarError(e: Error): void {
    const ahora = Date.now();
    if (ahora - this.ultimoAvisoError < 60_000) return;
    this.ultimoAvisoError = ahora;
    this.logger.error(`Redis/BullMQ: ${e.message}`);
  }
}
