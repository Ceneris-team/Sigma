import {
  ErrorProveedorIA,
  FetchIA,
  LlamadaHerramienta,
  PeticionIA,
  ProveedorIA,
  RespuestaIA,
  TIMEOUT_IA_MS,
  TurnoIA,
  segundosRetryAfter,
} from './proveedor-ia';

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

export class ProveedorGemini implements ProveedorIA {
  readonly nombre = 'gemini' as const;

  constructor(
    private readonly apiKey: string,
    readonly modelo: string = MODELO_GEMINI_POR_DEFECTO,
    /** Falso solo si la clave es de un proyecto con facturación (nivel de pago). */
    readonly usaDatosParaMejorar: boolean = true,
    private readonly fetchImpl: FetchIA = (url, init) => fetch(url, init),
  ) {}

  async generar(p: PeticionIA): Promise<RespuestaIA> {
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
        `${URL_GEMINI}/${encodeURIComponent(this.modelo)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(TIMEOUT_IA_MS),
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
    return { texto, llamadas, crudo: contenido ?? null };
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
      return new ErrorProveedorIA(detalle, 'limite', retry);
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
