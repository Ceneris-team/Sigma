/**
 * Contrato común de los proveedores de IA del asistente de "Análisis de datos".
 *
 * El asistente no sabe con quién habla: arma una petición neutra (sistema,
 * turnos y herramientas) y el proveedor la traduce a su API. Así se cambia de
 * Gemini a Anthropic, o a un modelo local, sin tocar el servicio.
 *
 * Regla del módulo: el código calcula y la IA interpreta. Las herramientas que
 * se declaran aquí son de solo lectura y devuelven cifras ya calculadas.
 */

/** Una herramienta que el modelo puede pedir. `parametros` es JSON Schema de un objeto. */
export interface DeclaracionHerramienta {
  nombre: string;
  descripcion: string;
  parametros: Record<string, unknown>;
}

export interface LlamadaHerramienta {
  /** Lo pone el proveedor cuando su API empareja llamada y respuesta por id. */
  id?: string;
  nombre: string;
  argumentos: Record<string, unknown>;
}

export interface ResultadoHerramienta {
  id?: string;
  nombre: string;
  resultado: unknown;
}

export type TurnoIA =
  | { rol: 'usuario'; texto: string }
  | {
      rol: 'modelo';
      texto: string;
      llamadas?: LlamadaHerramienta[];
      /**
       * El turno tal como lo devolvió la API. Se reenvía sin tocar: Gemini 3
       * firma su razonamiento (`thoughtSignature`) dentro de las partes y
       * rechaza un historial que lo pierda.
       */
      crudo?: unknown;
    }
  | { rol: 'herramientas'; resultados: ResultadoHerramienta[] };

export interface PeticionIA {
  sistema: string;
  turnos: TurnoIA[];
  herramientas?: DeclaracionHerramienta[];
  /** Pide la respuesta en JSON. El llamador la valida igual: no se confía en el modelo. */
  json?: boolean;
  maxTokens?: number;
  temperatura?: number;
  /**
   * Hora límite (epoch ms) para tener respuesta, contando reintentos. Delante
   * del API hay proxies que cortan (el de Next a los 30 s): pasada esta hora
   * es mejor caer a reglas que dejar a la pantalla con un error 500.
   */
  plazo?: number;
}

export interface RespuestaIA {
  /** Texto final (vacío si el modelo solo pidió herramientas). */
  texto: string;
  llamadas: LlamadaHerramienta[];
  /** Turno nativo del proveedor, para devolverlo tal cual en la siguiente vuelta. */
  crudo: unknown;
  /** Modelo que respondió, si no fue el principal (respaldo ante saturación). */
  modelo?: string;
}

export interface ProveedorIA {
  readonly nombre: 'gemini' | 'anthropic' | 'groq';
  readonly modelo: string;
  /**
   * Verdadero cuando las condiciones del servicio permiten usar lo enviado para
   * mejorar sus productos (nivel gratuito de Gemini). La pantalla lo avisa y
   * el asistente nunca manda datos personales, pero con datos reales del
   * cliente no se debe usar.
   */
  readonly usaDatosParaMejorar: boolean;
  generar(peticion: PeticionIA): Promise<RespuestaIA>;
}

/**
 * Qué falló, para decidir qué se le dice a la persona. `limite` es el 429 del
 * nivel gratuito: no es una avería, hay que esperar.
 */
export type TipoErrorIA =
  | 'limite'
  | 'autenticacion'
  | 'bloqueo'
  | 'respuesta'
  | 'servicio'
  | 'red';

export class ErrorProveedorIA extends Error {
  constructor(
    mensaje: string,
    readonly tipo: TipoErrorIA,
    /** Segundos que pide esperar la API antes de reintentar, si los dice. */
    readonly reintentarEnSeg: number | null = null,
  ) {
    super(mensaje);
    this.name = 'ErrorProveedorIA';
  }
}

/** Frase para la pantalla según el tipo de fallo. Nunca incluye el cuerpo de la API. */
export function avisoDeError(e: unknown, respaldo: string): string {
  if (!(e instanceof ErrorProveedorIA))
    return `La IA no respondió; ${respaldo}`;
  switch (e.tipo) {
    case 'limite':
      return `Se alcanzó el límite de consultas del proveedor de IA${
        e.reintentarEnSeg !== null
          ? ` (reintenta en unos ${e.reintentarEnSeg} s)`
          : ' (reintenta en un minuto)'
      }; ${respaldo}`;
    case 'autenticacion':
      return `La clave del proveedor de IA no es válida o no tiene permiso; ${respaldo}`;
    case 'bloqueo':
      return `El proveedor de IA rechazó la consulta por sus filtros de contenido; ${respaldo}`;
    case 'respuesta':
      return `La IA devolvió una respuesta que no se pudo usar; ${respaldo}`;
    default:
      return `La IA no respondió; ${respaldo}`;
  }
}

/** Tipo de `fetch` inyectable: las pruebas pasan uno falso y no tocan la red. */
export type FetchIA = (url: string, init: RequestInit) => Promise<Response>;

export const TIMEOUT_IA_MS = 60_000;

/** Milisegundos para una llamada: lo que falte hasta el plazo, sin pasar de `TIMEOUT_IA_MS`. */
export function tiempoRestante(plazo: number | undefined): number {
  // Entero: `AbortSignal.timeout` rechaza milisegundos con decimales.
  return plazo === undefined
    ? TIMEOUT_IA_MS
    : Math.floor(Math.min(TIMEOUT_IA_MS, plazo - Date.now()));
}

/** Interpreta un `Retry-After` en segundos (el formato fecha no lo usan estas APIs). */
export function segundosRetryAfter(valor: string | null): number | null {
  if (!valor) return null;
  const n = Number(valor);
  return Number.isFinite(n) && n >= 0 ? Math.ceil(n) : null;
}
