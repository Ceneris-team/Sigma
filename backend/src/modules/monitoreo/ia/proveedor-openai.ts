import {
  ErrorProveedorIA,
  alcanceDelLimite,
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
 * Cualquier API con el formato de Chat Completions de OpenAI (fetch nativo,
 * sin SDK). Hoy se usa para Groq, el respaldo gratuito de Gemini; con otra
 * URL y otra clave sirve igual para OpenRouter, Mistral o xAI.
 *
 * Formato verificado el 2026-10-16 contra Groq (`openai/gpt-oss-120b`):
 * `messages[].role` = system | user | assistant | tool, `tool_calls[]`
 * { id, type: 'function', function: { name, arguments } } con los
 * argumentos como texto JSON, y `tool_call_id` en la respuesta de cada
 * herramienta. La clave va en `Authorization: Bearer`.
 */

export const URL_GROQ = 'https://api.groq.com/openai/v1';
/**
 * El modelo abierto más capaz del plan gratuito de Groq que admite
 * herramientas (1 000 peticiones al día y 8 000 tokens por minuto, según las
 * cabeceras del 16/10). Se cambia con `GROQ_MODEL`.
 */
export const MODELO_GROQ_POR_DEFECTO = 'openai/gpt-oss-120b';

/** Nuevos intentos cuando el modelo nombra mal una herramienta o el límite pide esperar. */
const REINTENTOS_HERRAMIENTA = 2;
/** Más que esto no se espera por un límite por minuto: mejor que responda el siguiente. */
const MAX_ESPERA_LIMITE_SEG = 15;

/** Groq dice cuánto esperar en el texto: "Please try again in 4.74s". */
function segundosDelMensaje(texto: string): number | null {
  const m = /try again in (\d+(?:\.\d+)?)s/i.exec(texto);
  return m ? Math.ceil(Number(m[1])) : null;
}

interface LlamadaOpenAI {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

type MensajeOpenAI =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: LlamadaOpenAI[] }
  | { role: 'tool'; tool_call_id: string; content: string };

/**
 * El historial en formato OpenAI. Los turnos del modelo se rearman desde el
 * texto y las llamadas: el `crudo` puede venir de otro proveedor (la cadena
 * pasa de Gemini a Groq a mitad de una pregunta) y aquí no sirve. Las
 * llamadas sin id, que Gemini no siempre pone, reciben uno por posición, y
 * la respuesta de cada herramienta se empareja con el mismo.
 */
export function mensajesOpenAI(
  sistema: string,
  turnos: TurnoIA[],
): MensajeOpenAI[] {
  const mensajes: MensajeOpenAI[] = [{ role: 'system', content: sistema }];
  let pendientes: string[] = [];
  turnos.forEach((t, i) => {
    if (t.rol === 'usuario') {
      mensajes.push({ role: 'user', content: t.texto });
    } else if (t.rol === 'modelo') {
      const llamadas = (t.llamadas ?? []).map(
        (l, j): LlamadaOpenAI => ({
          id: l.id ?? `llamada-${i}-${j}`,
          type: 'function',
          function: { name: l.nombre, arguments: JSON.stringify(l.argumentos) },
        }),
      );
      pendientes = llamadas.map((l) => l.id);
      mensajes.push({
        role: 'assistant',
        content: t.texto || null,
        ...(llamadas.length ? { tool_calls: llamadas } : {}),
      });
    } else {
      t.resultados.forEach((r, k) =>
        mensajes.push({
          role: 'tool',
          tool_call_id: r.id ?? pendientes[k] ?? r.nombre,
          content: JSON.stringify(r.resultado),
        }),
      );
      pendientes = [];
    }
  });
  return mensajes;
}

/** Los argumentos llegan como texto JSON; si el modelo lo escribe mal, la herramienta recibe `{}`. */
function argumentosDe(texto: string | undefined): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(texto || '{}');
    return v !== null && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export class ProveedorOpenAI implements ProveedorIA {
  /** Límite y restantes del día salen de las cabeceras de cada respuesta. */
  readonly medidor = new MedidorCuota(null, 'UTC', undefined, true);

  constructor(
    readonly nombre: 'groq',
    private readonly urlBase: string,
    private readonly apiKey: string,
    readonly modelo: string,
    /**
     * Verdadero mientras no conste que el plan es de pago: un plan gratuito
     * puede guardar o usar lo enviado.
     */
    readonly usaDatosParaMejorar: boolean = true,
    private readonly fetchImpl: FetchIA = (url, init) => fetch(url, init),
    /** Espera ante un límite por minuto; las pruebas pasan una que no espera. */
    private readonly esperar: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
  ) {}

  generar(p: PeticionIA): Promise<RespuestaIA> {
    return medir(this.medidor, () => this.generarUna(p));
  }

  private async generarUna(p: PeticionIA): Promise<RespuestaIA> {
    const cuerpo: Record<string, unknown> = {
      model: this.modelo,
      messages: mensajesOpenAI(p.sistema, p.turnos),
      temperature: p.temperatura ?? 0.2,
      // El plan gratuito de Groq cuenta tokens por minuto: no se pide más de
      // lo que una respuesta del asistente necesita.
      max_tokens: p.maxTokens ?? 1200,
      ...(p.json ? { response_format: { type: 'json_object' } } : {}),
    };
    if (p.herramientas?.length)
      cuerpo.tools = p.herramientas.map((h) => ({
        type: 'function',
        function: {
          name: h.nombre,
          description: h.descripcion,
          parameters: h.parametros,
        },
      }));

    let res: Response;
    for (let intento = 0; ; intento++) {
      try {
        res = await this.fetchImpl(`${this.urlBase}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${this.apiKey}`,
          },
          body: JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(Math.max(1, tiempoRestante(p.plazo))),
        });
      } catch (e) {
        throw new ErrorProveedorIA(
          `${this.nombre} sin respuesta: ${(e as Error).message}`,
          'red',
        );
      }
      this.medidor.cabeceras(res.headers);
      if (res.ok) break;
      const crudo = await res.text().catch(() => '');
      // `tool_use_failed`: el modelo pidió una herramienta con otro nombre
      // (gpt-oss tradujo `calidad_sensor` a `quality_sensor` el 16/10) y
      // Groq la rechaza antes de devolverla. Es un desliz al azar del
      // modelo: otra generación suele salir bien.
      if (
        res.status === 400 &&
        crudo.includes('tool_use_failed') &&
        intento < REINTENTOS_HERRAMIENTA &&
        tiempoRestante(p.plazo) > 3_000
      )
        continue;
      const detalle = `${this.nombre} ${res.status}: ${crudo.slice(0, 300)}`;
      if (res.status === 429) {
        const espera =
          segundosRetryAfter(res.headers.get('retry-after')) ??
          segundosDelMensaje(crudo);
        const alcance = alcanceDelLimite(crudo);
        // El plan gratuito de Groq tiene 8 000 tokens por minuto y una
        // pregunta con herramientas los gasta en dos o tres vueltas. Si pide
        // esperar unos segundos y el plazo lo permite, se espera.
        if (
          alcance !== 'dia' &&
          espera !== null &&
          espera <= MAX_ESPERA_LIMITE_SEG &&
          intento < REINTENTOS_HERRAMIENTA &&
          tiempoRestante(p.plazo) > espera * 1000 + 5_000
        ) {
          await this.esperar(espera * 1000);
          continue;
        }
        throw new ErrorProveedorIA(detalle, 'limite', espera, alcance);
      }
      if (res.status === 401 || res.status === 403)
        throw new ErrorProveedorIA(detalle, 'autenticacion');
      throw new ErrorProveedorIA(
        detalle,
        res.status >= 500 ? 'servicio' : 'respuesta',
      );
    }

    const data = (await res.json().catch(() => ({}))) as {
      choices?: Array<{
        message?: { content?: string | null; tool_calls?: LlamadaOpenAI[] };
        finish_reason?: string;
      }>;
    };
    const eleccion = data.choices?.[0];
    const texto = eleccion?.message?.content ?? '';
    const llamadas: LlamadaHerramienta[] = (eleccion?.message?.tool_calls ?? [])
      .filter((l) => l.function?.name)
      .map((l) => ({
        id: l.id,
        nombre: l.function.name,
        argumentos: argumentosDe(l.function.arguments),
      }));
    if (!texto.trim() && llamadas.length === 0)
      throw new ErrorProveedorIA(
        `${this.nombre} respondió vacío (${eleccion?.finish_reason ?? 'sin opciones'})`,
        eleccion?.finish_reason === 'content_filter' ? 'bloqueo' : 'respuesta',
      );
    return { texto, llamadas, crudo: null, modelo: this.modelo };
  }
}
