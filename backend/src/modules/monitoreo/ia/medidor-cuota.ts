import { ErrorProveedorIA } from './proveedor-ia';

/**
 * Cuánto le queda hoy a un proveedor de IA, para que la pantalla diga quién
 * responde y cuántas preguntas quedan.
 *
 * Las APIs no lo informan igual (verificado el 2026-10-16):
 * - Groq manda en cada respuesta `x-ratelimit-limit-requests` y
 *   `x-ratelimit-remaining-requests` (1 000 y 999 en el plan gratuito):
 *   esas cifras mandan.
 * - Gemini no manda ninguna cabecera de cuota. Se cuentan las peticiones que
 *   salieron bien desde la última renovación (medianoche del Pacífico, como
 *   la cuota de Google) contra `GEMINI_LIMITE_DIARIO`. Sin ese dato el
 *   límite se desconoce y no se inventa.
 *
 * Todo vive en memoria del proceso: un reinicio del backend vuelve a cero el
 * conteo propio (no las cifras de Groq, que llegan con la siguiente
 * respuesta). La cuota es de la clave del servidor: la comparten todas las
 * personas que usan el asistente.
 */

export interface EstadoCuota {
  /** Peticiones que salieron bien hoy desde este proceso. */
  usadasHoy: number;
  limiteDiario: number | null;
  /** Peticiones que quedan hoy; null si nadie lo sabe. */
  restantes: number | null;
  /**
   * De dónde sale `restantes`: lo dijo la API, lo cuenta el servidor, o la
   * API lo dirá con su primera respuesta (`pendiente`). Null: nadie lo sabe.
   */
  fuente: 'api' | 'conteo' | 'pendiente' | null;
  /** Agotado hasta esta hora (ISO); null si responde. */
  agotadoHasta: string | null;
}

/** Cuánto se fía de las cabeceras de la API: pasado esto se ignoran. */
const VIGENCIA_CABECERAS_MS = 24 * 3600_000;

export class MedidorCuota {
  private dia: string;
  private usadas = 0;
  private hasta: number | null = null;
  private informado: { limite: number; restantes: number; en: number } | null =
    null;

  constructor(
    private readonly limite: number | null = null,
    /** Zona en la que el proveedor renueva su cuota diaria. */
    private readonly zona = 'America/Los_Angeles',
    private readonly reloj: () => number = () => Date.now(),
    /** La API manda límite y restantes en cabeceras (Groq): mientras no llegue la primera, está pendiente. */
    private readonly informaLaApi = false,
  ) {
    this.dia = this.diaDe(this.reloj());
  }

  /** La petición salió bien: gastó una de la cuota y el proveedor responde. */
  exito(): void {
    this.alDia();
    this.usadas++;
    this.hasta = null;
  }

  /** Solo la cuota del día agotada deja al proveedor fuera hasta que se renueve. */
  fallo(e: unknown): void {
    if (
      !(e instanceof ErrorProveedorIA) ||
      e.tipo !== 'limite' ||
      e.alcance !== 'dia'
    )
      return;
    const ahora = this.reloj();
    this.hasta =
      e.reintentarEnSeg !== null && e.reintentarEnSeg > 0
        ? ahora + e.reintentarEnSeg * 1000
        : ahora + this.msHastaMedianoche(ahora);
  }

  /** Cabeceras `x-ratelimit-*-requests` (Groq y las APIs al estilo OpenAI). */
  cabeceras(h: Headers): void {
    const limite = Number(h.get('x-ratelimit-limit-requests'));
    const restantes = Number(h.get('x-ratelimit-remaining-requests'));
    if (
      h.get('x-ratelimit-remaining-requests') === null ||
      !Number.isFinite(limite) ||
      !Number.isFinite(restantes)
    )
      return;
    this.informado = { limite, restantes, en: this.reloj() };
  }

  /** Sin cuota hasta que se renueve. */
  get agotado(): boolean {
    return this.hasta !== null && this.hasta > this.reloj();
  }

  estado(): EstadoCuota {
    this.alDia();
    const agotadoHasta = this.agotado ? new Date(this.hasta!).toISOString() : null;
    const api =
      this.informado &&
      this.reloj() - this.informado.en < VIGENCIA_CABECERAS_MS
        ? this.informado
        : null;
    if (api)
      return {
        usadasHoy: this.usadas,
        limiteDiario: api.limite,
        restantes: agotadoHasta ? 0 : api.restantes,
        fuente: 'api',
        agotadoHasta,
      };
    return {
      usadasHoy: this.usadas,
      limiteDiario: this.limite,
      restantes: agotadoHasta
        ? 0
        : this.limite === null
          ? null
          : Math.max(0, this.limite - this.usadas),
      fuente: this.limite !== null ? 'conteo' : this.informaLaApi ? 'pendiente' : null,
      agotadoHasta,
    };
  }

  /** Cambió el día en la zona del proveedor: el conteo propio vuelve a cero. */
  private alDia(): void {
    const hoy = this.diaDe(this.reloj());
    if (hoy === this.dia) return;
    this.dia = hoy;
    this.usadas = 0;
  }

  private diaDe(ms: number): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: this.zona }).format(ms);
  }

  private msHastaMedianoche(ms: number): number {
    const partes = new Intl.DateTimeFormat('en-GB', {
      timeZone: this.zona,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(ms);
    const n = (t: string) => Number(partes.find((p) => p.type === t)?.value ?? 0);
    const transcurrido = (n('hour') * 3600 + n('minute') * 60 + n('second')) * 1000;
    return 24 * 3600_000 - transcurrido;
  }
}

/** Mide una llamada al proveedor: suma si salió bien, anota si agotó el día. */
export async function medir<T>(
  medidor: MedidorCuota,
  llamada: () => Promise<T>,
): Promise<T> {
  try {
    const r = await llamada();
    medidor.exito();
    return r;
  } catch (e) {
    medidor.fallo(e);
    throw e;
  }
}
