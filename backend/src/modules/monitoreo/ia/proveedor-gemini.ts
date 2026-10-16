import {
  ErrorProveedorIA,
  alcanceDelLimite,
  elegirError,
  FetchIA,
  LlamadaHerramienta,
  PeticionIA,
  ProveedorIA,
  RespuestaIA,
  tiempoRestante,
  TurnoIA,
  segundosRetryAfter,
} from './proveedor-ia';
import { MedidorCuota, medir } from './medidor-cuota';

/**
 * Gemini por `generateContent` de la API REST v1beta (fetch nativo, sin SDK).
 *
 * Campos verificados el 2026-10-12 contra el documento de descubrimiento
 * oficial (`generativelanguage.googleapis.com/$discovery/rest?version=v1beta`):
 * `systemInstruction`, `contents[].role` = user | model, `parts[].functionCall`
 * { id, name, args }, `parts[].functionResponse` { id, name, response },
 * `parts[].thoughtSignature`, `generationConfig.responseMimeType` y
 * `tools[].functionDeclarations[].parametersJsonSchema`. La clave va en la
 * cabecera `x-goog-api-key`, nunca en la URL: así no queda en ningún log.
 */

export const URL_GEMINI =
  'https://generativelanguage.googleapis.com/v1beta/models';
/**
 * Modelo estable con nivel gratuito, recomendado por Google para proyectos
 * nuevos junto con `gemini-3.8-flash` (página de modelos, 2026-10-12). Se
 * elige el Flash-Lite porque el chat hace varias llamadas por pregunta y el
 * nivel gratuito limita peticiones por minuto. Se cambia con `GEMINI_MODEL`.
 */
export const MODELO_GEMINI_POR_DEFECTO = 'gemini-3.5-flash-lite';

interface ParteGemini {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
}

interface ContenidoGemini {
  role: 'user' | 'model';
  parts: ParteGemini[];
}

interface RespuestaGemini {
  candidates?: Array<{ content?: ContenidoGemini; finishReason?: string }>;
  promptFeedback?: { blockReason?: string };
}

interface ErrorGemini {
  error?: {
    code?: number;
    status?: string;
    message?: string;
    details?: Array<{ '@type'?: string; retryDelay?: string; reason?: string }>;
  };
}

/** `"17s"` o `"1.5s"` → segundos enteros hacia arriba. */
function segundosDeDuracion(d: string | undefined): number | null {
  const m = d ? /^(\d+(?:\.\d+)?)s$/.exec(d.trim()) : null;
  return m ? Math.ceil(Number(m[1])) : null;
}

/**
 * La respuesta de una función tiene que ser un objeto JSON. Los resultados de
 * las herramientas ya lo son casi siempre; lo que no, va envuelto.
 */
function comoObjeto(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : { resultado: v };
}

export function contenidosGemini(turnos: TurnoIA[]): ContenidoGemini[] {
  return turnos.map((t): ContenidoGemini => {
    if (t.rol === 'usuario')
      return { role: 'user', parts: [{ text: t.texto }] };
    if (t.rol === 'herramientas')
      return {
        role: 'user',
        parts: t.resultados.map((r) => ({
          functionResponse: {
            ...(r.id ? { id: r.id } : {}),
            name: r.nombre,
            response: comoObjeto(r.resultado),
          },
        })),
      };
    // Turno del modelo: el crudo va tal cual, con sus firmas de razonamiento.
    if (t.crudo && typeof t.crudo === 'object')
      return t.crudo as ContenidoGemini;
    const parts: ParteGemini[] = [];
    if (t.texto) parts.push({ text: t.texto });
    for (const l of t.llamadas ?? [])
      parts.push({
        functionCall: {
          ...(l.id ? { id: l.id } : {}),
          name: l.nombre,
          args: l.argumentos,
        },
      });
    return { role: 'model', parts };
  });
}

/**
 * Modelos a los que se pasa cuando el principal está saturado. El 16/10 el
 * Flash-Lite gratuito devolvía 503 "high demand" en dos de cada tres
 * llamadas, mientras `gemini-3.5-flash` respondía en 2-3 s. Se cambia con
 * `GEMINI_MODELOS_RESPALDO` (lista separada por comas).
 */
export const MODELOS_GEMINI_RESPALDO_POR_DEFECTO = [
  'gemini-3.5-flash',
  'gemini-flash-lite-latest',
];

export interface OpcionesGemini {
  /** Se prueban en orden si el modelo principal sigue saturado tras los reintentos. */
  respaldo?: string[];
  /** Reintentos por modelo ante un 503 o un fallo de red. Cero por defecto. */
  reintentos?: number;
  /** Espera entre reintentos; las pruebas pasan una que no espera. */
  esperar?: (ms: number) => Promise<void>;
  /**
   * Peticiones por día del plan (`GEMINI_LIMITE_DIARIO`). Gemini no lo
   * informa en sus respuestas: sin este dato la pantalla no dice cuántas
   * quedan, solo cuántas se usaron.
   */
  limiteDiario?: number | null;
}

/** Fallos pasajeros: la saturación (5xx) y la red. El 429 y la clave no se arreglan reintentando. */
function esPasajero(e: unknown): boolean {
  return (
    e instanceof ErrorProveedorIA && (e.tipo === 'servicio' || e.tipo === 'red')
  );
}

/** Por debajo de esto no vale la pena otro intento: no le daría tiempo a responder. */
const MARGEN_MINIMO_MS = 5_000;

/** Cuánto se queda en el modelo de respaldo antes de volver a probar el principal. */
const FIJAR_RESPALDO_MS = 2 * 60_000;

export class ProveedorGemini implements ProveedorIA {
  readonly nombre = 'gemini' as const;
  private fijado: { modelo: string; hasta: number } | null = null;
  readonly medidor: MedidorCuota;

  constructor(
    private readonly apiKey: string,
    readonly modelo: string = MODELO_GEMINI_POR_DEFECTO,
    /** Falso solo si la clave es de un proyecto con facturación (nivel de pago). */
    readonly usaDatosParaMejorar: boolean = true,
    private readonly fetchImpl: FetchIA = (url, init) => fetch(url, init),
    private readonly opciones: OpcionesGemini = {},
  ) {
    this.medidor = new MedidorCuota(opciones.limiteDiario ?? null);
  }

  /**
   * Pide al modelo principal y, si está saturado, reintenta con espera
   * creciente y luego pasa a los de respaldo. Si agotó su cuota (429) pasa
   * directo al siguiente: en el nivel gratuito cada modelo tiene la suya.
   * La clave o un bloqueo salen tal cual: otro modelo no lo arreglaría.
   */
  generar(p: PeticionIA): Promise<RespuestaIA> {
    return medir(this.medidor, () => this.generarConRespaldo(p));
  }

  private async generarConRespaldo(p: PeticionIA): Promise<RespuestaIA> {
    const lista = [
      this.modelo,
      ...(this.opciones.respaldo ?? []).filter((m) => m !== this.modelo),
    ];
    // El que respondió hace poco va primero: no se vuelve a golpear al
    // saturado en cada vuelta, y las vueltas de herramientas de una misma
    // pregunta no cambian de modelo a mitad (las firmas de razonamiento son
    // de cada modelo).
    const fijo =
      this.fijado && this.fijado.hasta > Date.now() ? this.fijado.modelo : null;
    const modelos = fijo ? [fijo, ...lista.filter((m) => m !== fijo)] : lista;
    const reintentos = this.opciones.reintentos ?? 0;
    const esperar =
      this.opciones.esperar ??
      ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const errores: ErrorProveedorIA[] = [];
    for (const modelo of modelos) {
      for (let intento = 0; intento <= reintentos; intento++) {
        // Sin margen para otra llamada completa no se intenta: se devuelve el
        // fallo y el asistente cae a reglas antes de que corte el proxy.
        if (errores.length && tiempoRestante(p.plazo) < MARGEN_MINIMO_MS)
          throw elegirError(errores);
        try {
          const r = await this.generarCon(modelo, p);
          this.fijado =
            modelo === this.modelo
              ? null
              : { modelo, hasta: Date.now() + FIJAR_RESPALDO_MS };
          return r;
        } catch (e) {
          const limite = e instanceof ErrorProveedorIA && e.tipo === 'limite';
          if (!esPasajero(e) && !limite) throw e;
          errores.push(e as ErrorProveedorIA);
          if (limite) break;
          if (intento < reintentos) await esperar(800 * 2 ** intento);
        }
      }
    }
    throw elegirError(errores);
  }

  private async generarCon(
    modelo: string,
    p: PeticionIA,
  ): Promise<RespuestaIA> {
    const cuerpo: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: p.sistema }] },
      contents: contenidosGemini(p.turnos),
      generationConfig: {
        temperature: p.temperatura ?? 0.2,
        // Incluye los tokens de razonamiento: con poco margen la respuesta sale cortada.
        maxOutputTokens: p.maxTokens ?? 4096,
        ...(p.json ? { responseMimeType: 'application/json' } : {}),
      },
    };
    if (p.herramientas?.length) {
      cuerpo.tools = [
        {
          functionDeclarations: p.herramientas.map((h) => ({
            name: h.nombre,
            description: h.descripcion,
            parametersJsonSchema: h.parametros,
          })),
        },
      ];
    }

    let res: Response;
    try {
      res = await this.fetchImpl(
        `${URL_GEMINI}/${encodeURIComponent(modelo)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(Math.max(1, tiempoRestante(p.plazo))),
        },
      );
    } catch (e) {
      throw new ErrorProveedorIA(
        `Gemini sin respuesta: ${(e as Error).message}`,
        'red',
      );
    }

    if (!res.ok) throw await this.errorDe(res);

    const data = (await res.json().catch(() => ({}))) as RespuestaGemini;
    if (data.promptFeedback?.blockReason)
      throw new ErrorProveedorIA(
        `Gemini bloqueó la consulta: ${data.promptFeedback.blockReason}`,
        'bloqueo',
      );
    const candidato = data.candidates?.[0];
    const contenido = candidato?.content;
    const partes = contenido?.parts ?? [];
    // Las partes de razonamiento (`thought`) no son respuesta: no se muestran.
    const texto = partes
      .filter((x) => typeof x.text === 'string' && !x.thought)
      .map((x) => x.text)
      .join('');
    const llamadas: LlamadaHerramienta[] = partes
      .filter((x) => x.functionCall?.name)
      .map((x) => ({
        ...(x.functionCall!.id ? { id: x.functionCall!.id } : {}),
        nombre: x.functionCall!.name,
        argumentos: x.functionCall!.args ?? {},
      }));
    if (!texto.trim() && llamadas.length === 0) {
      const motivo = candidato?.finishReason ?? 'sin candidatos';
      throw new ErrorProveedorIA(
        `Gemini respondió vacío (${motivo})`,
        ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(motivo)
          ? 'bloqueo'
          : 'respuesta',
      );
    }
    return { texto, llamadas, crudo: contenido ?? null, modelo };
  }

  private async errorDe(res: Response): Promise<ErrorProveedorIA> {
    const crudo = await res.text().catch(() => '');
    let err: ErrorGemini['error'];
    try {
      err = (JSON.parse(crudo) as ErrorGemini).error;
    } catch {
      err = undefined;
    }
    const detalle = `Gemini ${res.status} ${err?.status ?? ''}: ${(err?.message ?? crudo).slice(0, 300)}`;
    if (res.status === 429) {
      const retry =
        segundosDeDuracion(
          err?.details?.find((d) => d['@type']?.endsWith('RetryInfo'))
            ?.retryDelay,
        ) ?? segundosRetryAfter(res.headers.get('retry-after'));
      return new ErrorProveedorIA(
        detalle,
        'limite',
        retry,
        alcanceDelLimite(crudo),
      );
    }
    const claveInvalida = err?.details?.some(
      (d) => d.reason === 'API_KEY_INVALID',
    );
    if (res.status === 401 || res.status === 403 || claveInvalida)
      return new ErrorProveedorIA(detalle, 'autenticacion');
    return new ErrorProveedorIA(
      detalle,
      res.status >= 500 ? 'servicio' : 'respuesta',
    );
  }
}
