import type { MedidorCuota } from './medidor-cuota';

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
  /** Proveedor que respondió; lo pone la cadena cuando hay respaldo. */
  proveedor?: ProveedorIA['nombre'];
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
  /** Cuota del día que le queda. La cadena no tiene propio: lo tiene cada uno. */
  readonly medidor?: MedidorCuota;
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

/**
 * De qué es el límite alcanzado. El de minuto se pasa en segundos; el de día
 * no vuelve hasta que la cuota se renueva, y ofrecer "reintentar" confunde.
 */
export type AlcanceLimite = 'minuto' | 'dia';

export class ErrorProveedorIA extends Error {
  constructor(
    mensaje: string,
    readonly tipo: TipoErrorIA,
    /** Segundos que pide esperar la API antes de reintentar, si los dice. */
    readonly reintentarEnSeg: number | null = null,
    /** Solo en `limite`: por minuto o por día. Null si la API no lo dice. */
    readonly alcance: AlcanceLimite | null = null,
  ) {
    super(mensaje);
    this.name = 'ErrorProveedorIA';
  }

  /** Se arregla esperando un poco: tiene sentido ofrecer volver a preguntar. */
  get pasajero(): boolean {
    return (
      this.tipo === 'servicio' ||
      this.tipo === 'red' ||
      this.tipo === 'respuesta' ||
      (this.tipo === 'limite' && this.alcance !== 'dia')
    );
  }
}

/**
 * Lee de qué es el límite en el cuerpo del 429. Gemini lo pone en el
 * `quotaId` (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`) y Groq en
 * el mensaje (`tokens per day (TPD)`, `requests per minute (RPM)`). Si hay
 * de los dos, manda el de día: aunque pase el minuto, seguirá agotado.
 */
export function alcanceDelLimite(texto: string): AlcanceLimite | null {
  if (/per ?day|\b(?:TPD|RPD)\b|daily/i.test(texto)) return 'dia';
  if (/per ?minute|\b(?:TPM|RPM)\b/i.test(texto)) return 'minuto';
  return null;
}

/**
 * Un solo error a partir de varios intentos fallidos (modelos o
 * proveedores), con todos los mensajes para el registro. El tipo es el que
 * mejor describe la situación para la persona: si alguno se arregla
 * esperando un poco (límite por minuto, saturación, red), manda ese, porque
 * volver a preguntar en unos segundos sí funcionará. Solo cuando no queda
 * ninguno así y alguno agotó su cuota del día, se dice que hoy ya no hay IA.
 */
export function elegirError(errores: ErrorProveedorIA[]): ErrorProveedorIA {
  if (errores.length === 0)
    return new ErrorProveedorIA('Sin tiempo para la IA', 'red');
  if (errores.length === 1) return errores[0];
  const principal =
    errores.find((e) => e.tipo === 'limite' && e.pasajero) ??
    errores.find((e) => e.tipo === 'servicio' || e.tipo === 'red') ??
    errores.find((e) => e.tipo === 'limite') ??
    errores[errores.length - 1];
  return new ErrorProveedorIA(
    errores.map((e) => e.message).join(' | '),
    principal.tipo,
    principal.reintentarEnSeg,
    principal.alcance,
  );
}

/**
 * Frase para la pantalla según el tipo de fallo, en palabras de quien usa el
 * asistente: nada de "proveedor" ni de códigos. Nunca incluye el cuerpo de
 * la API. `respaldo` dice qué se muestra en su lugar.
 */
export function avisoDeError(e: unknown, respaldo: string): string {
  if (!(e instanceof ErrorProveedorIA))
    return `La IA no respondió; ${respaldo}`;
  switch (e.tipo) {
    case 'limite':
      if (e.alcance === 'dia')
        return `Se agotaron las consultas a la IA de hoy; vuelve a estar disponible mañana. Mientras tanto, ${respaldo}`;
      return `La IA está atendiendo muchas consultas en este momento; vuelve a intentarlo en ${
        e.reintentarEnSeg !== null && e.reintentarEnSeg <= 90
          ? `unos ${e.reintentarEnSeg} s`
          : 'un minuto'
      }. Mientras tanto, ${respaldo}`;
    case 'autenticacion':
      return `La IA no está disponible: su clave no es válida o no tiene permiso (avisa a quien administra la plataforma). Mientras tanto, ${respaldo}`;
    case 'bloqueo':
      return `La IA rechazó la consulta por sus filtros de contenido. Mientras tanto, ${respaldo}`;
    case 'respuesta':
      return `La IA devolvió una respuesta que no se pudo usar. Mientras tanto, ${respaldo}`;
    default:
      return `La IA no respondió a tiempo. Mientras tanto, ${respaldo}`;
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
