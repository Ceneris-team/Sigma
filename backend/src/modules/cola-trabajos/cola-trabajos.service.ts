/**
 * HT-34-T01: punto único para encolar trabajos en segundo plano.
 *
 * Uso desde otro módulo (T02 traslada PDF/Excel, importaciones y alertas):
 *
 *   constructor(private readonly cola: ColaTrabajosService) {
 *     cola.registrar('excel.base-datos', (sobre, ctx) => this.generar(sobre, ctx));
 *   }
 *   await this.cola.encolar({ tipo: 'excel.base-datos', version: 1,
 *     programaId, usuarioId, claveIdempotencia: exportacionId, datos });
 *
 * Con `REDIS_URL` usa BullMQ (durable, reintentos, cola de fallos); sin ella,
 * el motor en línea con las mismas reglas pero en memoria.
 */
import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import type { ConfigColaTrabajos } from './cola-trabajos.config';
import { idTrabajo, leerConfigColaTrabajos } from './cola-trabajos.config';
import {
  ContextoTrabajo,
  ErrorPermanente,
  EstadoTrabajo,
  ModoCola,
  OpcionesEncolado,
  ProcesadorTrabajo,
  SobreTrabajo,
  TrabajoEncolado,
  TrabajoFallido,
} from './cola-trabajos.tipos';
import type { MotorCola } from './cola-trabajos.tipos';
import { MotorBullmq } from './motor-bullmq';
import { MotorEnLinea } from './motor-en-linea';

export const LIMITE_FALLIDOS = 200;

@Injectable()
export class ColaTrabajosService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger('ColaTrabajos');
  private readonly procesadores = new Map<string, ProcesadorTrabajo>();
  private readonly config: ConfigColaTrabajos;
  private readonly motor: MotorCola;
  private iniciado?: Promise<void>;

  constructor(config?: ConfigColaTrabajos, motor?: MotorCola) {
    this.config = config ?? leerConfigColaTrabajos();
    this.motor =
      motor ??
      (this.config.redisUrl
        ? new MotorBullmq(this.config)
        : new MotorEnLinea(this.config));
  }

  get modo(): ModoCola {
    return this.motor.modo;
  }

  /** Registra quién procesa un tipo. Llamar en el constructor del módulo dueño. */
  registrar<D, R>(tipo: string, procesador: ProcesadorTrabajo<D, R>): void {
    if (this.procesadores.has(tipo)) {
      throw new Error(`Ya hay un procesador registrado para «${tipo}»`);
    }
    this.procesadores.set(tipo, procesador);
  }

  onApplicationBootstrap(): Promise<void> {
    return this.iniciar();
  }

  /** Arranca el consumidor. Idempotente; Nest lo llama al terminar de cargar. */
  iniciar(): Promise<void> {
    this.iniciado ??= this.motor
      .iniciar((s, c) => this.despachar(s, c))
      .then(() => {
        if (this.motor.modo === 'redis') {
          this.logger.log(
            `Cola de trabajos con Redis (${this.config.intentos} intentos, backoff ${this.config.esperaBaseMs} ms, concurrencia ${this.config.concurrencia}).`,
          );
        } else {
          this.logger.warn(
            'Cola de trabajos EN LÍNEA (sin REDIS_URL): reintenta y registra fallos, pero lo pendiente se pierde si el proceso se reinicia.',
          );
        }
      });
    return this.iniciado;
  }

  async encolar<D>(
    sobre: SobreTrabajo<D>,
    opciones: OpcionesEncolado = {},
  ): Promise<TrabajoEncolado> {
    validarSobre(sobre);
    await this.iniciar();
    const resueltas: Required<OpcionesEncolado> = {
      intentos: opciones.intentos ?? this.config.intentos,
      esperaBaseMs: opciones.esperaBaseMs ?? this.config.esperaBaseMs,
      retrasoMs: opciones.retrasoMs ?? 0,
    };
    if (!Number.isInteger(resueltas.intentos) || resueltas.intentos < 1) {
      throw new Error('intentos debe ser un entero mayor o igual a 1');
    }
    return this.motor.encolar(
      idTrabajo(sobre.tipo, sobre.claveIdempotencia),
      sobre,
      resueltas,
    );
  }

  estado(id: string): Promise<EstadoTrabajo | null> {
    return this.motor.estado(id);
  }

  listarFallidos(limite = 50): Promise<TrabajoFallido[]> {
    return this.motor.listarFallidos(
      Math.max(1, Math.min(LIMITE_FALLIDOS, limite)),
    );
  }

  reintentarFallido(id: string): Promise<TrabajoEncolado | null> {
    return this.motor.reintentarFallido(id);
  }

  async onModuleDestroy(): Promise<void> {
    await this.motor.cerrar();
  }

  /** Lo que corre el worker: busca el procesador y lo ejecuta. */
  private async despachar(
    sobre: SobreTrabajo,
    contexto: ContextoTrabajo,
  ): Promise<unknown> {
    const procesador = this.procesadores.get(sobre.tipo);
    if (!procesador) {
      // Reintentar no lo arregla: nadie en este proceso sabe hacerlo.
      throw new ErrorPermanente(
        `No hay procesador registrado para «${sobre.tipo}»`,
      );
    }
    return await procesador(sobre, contexto);
  }
}

function validarSobre(sobre: SobreTrabajo<unknown>): void {
  const faltan: string[] = [];
  if (!sobre.tipo?.trim()) faltan.push('tipo');
  if (!Number.isInteger(sobre.version) || sobre.version < 1)
    faltan.push('version');
  if (!sobre.claveIdempotencia?.trim()) faltan.push('claveIdempotencia');
  if (sobre.programaId === undefined) faltan.push('programaId');
  if (sobre.usuarioId === undefined) faltan.push('usuarioId');
  if (faltan.length) {
    throw new Error(`Sobre de trabajo incompleto: falta ${faltan.join(', ')}`);
  }
}
