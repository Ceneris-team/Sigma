/**
 * HT-34-T01: tipos de la cola de trabajos asíncronos.
 *
 * Cada trabajo viaja en un sobre con lo que pide ADR-004: tipo y versión del
 * payload, programa, identidad de quien lo pidió y clave de idempotencia. El
 * trabajo corre fuera de la petición HTTP y NO hereda el AsyncLocalStorage del
 * programa: el procesador debe resolver y validar el programa con `programaId`.
 */

/** Lo que se encola. `datos` es lo propio de cada tipo de trabajo. */
export interface SobreTrabajo<D = unknown> {
  /** Nombre del procesador registrado, p. ej. `excel.base-datos`. */
  tipo: string;
  /** Versión del formato de `datos`; el procesador rechaza la que no conoce. */
  version: number;
  /** Programa (espacio) dueño del trabajo; null solo en tareas de plataforma. */
  programaId: string | null;
  /** Usuario que lo pidió; null en trabajos del sistema (cron). */
  usuarioId: string | null;
  /**
   * Clave de idempotencia: dos encolados con el mismo tipo y clave son el
   * mismo trabajo (no se duplica mientras el primero exista en la cola).
   */
  claveIdempotencia: string;
  datos: D;
}

export interface OpcionesEncolado {
  /** Intentos totales, incluido el primero. Por defecto, el de la config. */
  intentos?: number;
  /** Espera base del backoff exponencial (ms): base, 2·base, 4·base… */
  esperaBaseMs?: number;
  /** Retraso antes del primer intento (ms). */
  retrasoMs?: number;
}

export type ModoCola = 'redis' | 'en-linea';

export interface TrabajoEncolado {
  id: string;
  modo: ModoCola;
  /** false si ya existía un trabajo con la misma clave de idempotencia. */
  nuevo: boolean;
}

export type EstadoTrabajoCola =
  | 'en_espera'
  | 'activo'
  | 'reintentando'
  | 'completado'
  | 'fallido';

export interface EstadoTrabajo {
  id: string;
  tipo: string;
  programaId: string | null;
  usuarioId: string | null;
  estado: EstadoTrabajoCola;
  /** 0 a 100. */
  avance: number;
  intentosHechos: number;
  intentosMaximos: number;
  error: string | null;
  resultado: unknown;
  creadoEn: Date;
  terminadoEn: Date | null;
}

/** Entrada de la cola de fallos (dead-letter). */
export interface TrabajoFallido {
  /** Id del registro en la cola de fallos (= id del trabajo original). */
  id: string;
  sobre: SobreTrabajo;
  error: string;
  intentosHechos: number;
  /** true si el procesador declaró el fallo como permanente (sin reintentos). */
  permanente: boolean;
  fallidoEn: Date;
}

export interface ContextoTrabajo {
  id: string;
  /** Intento en curso, empezando en 1. */
  intento: number;
  intentosMaximos: number;
  actualizarAvance(porcentaje: number): Promise<void>;
}

export type ProcesadorTrabajo<D = unknown, R = unknown> = (
  sobre: SobreTrabajo<D>,
  contexto: ContextoTrabajo,
) => Promise<R>;

/**
 * Fallo que no se arregla reintentando (payload inválido, versión desconocida,
 * registro borrado): el trabajo pasa directo a la cola de fallos.
 */
export class ErrorPermanente extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorPermanente';
  }
}

/** Redis no responde: el llamador decide si avisa o reintenta más tarde. */
export class ColaNoDisponibleError extends Error {
  constructor(causa: unknown) {
    super(
      `La cola de trabajos no está disponible: ${causa instanceof Error ? causa.message : String(causa)}`,
    );
    this.name = 'ColaNoDisponibleError';
  }
}

/** Motor que guarda y ejecuta los trabajos (Redis o en memoria). */
export interface MotorCola {
  readonly modo: ModoCola;
  iniciar(ejecutar: ProcesadorTrabajo): Promise<void>;
  encolar(
    id: string,
    sobre: SobreTrabajo,
    opciones: Required<OpcionesEncolado>,
  ): Promise<TrabajoEncolado>;
  estado(id: string): Promise<EstadoTrabajo | null>;
  listarFallidos(limite: number): Promise<TrabajoFallido[]>;
  /** Devuelve el trabajo fallido a la cola principal con sus intentos en cero. */
  reintentarFallido(id: string): Promise<TrabajoEncolado | null>;
  cerrar(): Promise<void>;
}
