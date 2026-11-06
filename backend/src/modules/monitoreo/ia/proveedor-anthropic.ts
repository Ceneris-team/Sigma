import {
  ErrorProveedorIA,
  alcanceDelLimite,
  FetchIA,
  PeticionIA,
  ProveedorIA,
  RespuestaIA,
  tiempoRestante,
  TurnoIA,
  segundosRetryAfter,
} from './proveedor-ia';
import { MedidorCuota, medir } from './medidor-cuota';

/**
 * Anthropic por la Messages API (fetch nativo, sin SDK). Es la llamada que
 * tenía el asistente antes de existir la interfaz de proveedor, ampliada con
 * herramientas (`tool_use` / `tool_result`) para el chat.
 */

export const MODELO_ANTHROPIC_POR_DEFECTO = 'claude-sonnet-5-5';

type BloqueAnthropic =
  | { type: 'text'; text: string }
  | {
      type: 'tool_use';
      id: string;
      name: string;
      input: Record<string, unknown>;
    }
  | { type: 'tool_result'; tool_use_id: string; content: string };

interface MensajeAnthropic {
  role: 'user' | 'assistant';
  content: string | BloqueAnthropic[];
}

function mensajesAnthropic(turnos: TurnoIA[]): MensajeAnthropic[] {
  return turnos.map((t): MensajeAnthropic => {
    if (t.rol === 'usuario') return { role: 'user', content: t.texto };
    if (t.rol === 'herramientas')
      return {
        role: 'user',
        content: t.resultados.map((r) => ({
          type: 'tool_result' as const,
          tool_use_id: r.id ?? r.nombre,
          content: JSON.stringify(r.resultado),
        })),
      };
    if (Array.isArray(t.crudo))
      return { role: 'assistant', content: t.crudo as BloqueAnthropic[] };
    const bloques: BloqueAnthropic[] = [];
    if (t.texto) bloques.push({ type: 'text', text: t.texto });
    for (const l of t.llamadas ?? [])
      bloques.push({
        type: 'tool_use',
        id: l.id ?? l.nombre,
        name: l.nombre,
        input: l.argumentos,
      });
    return { role: 'assistant', content: bloques };
  });
}

export class ProveedorAnthropic implements ProveedorIA {
  readonly nombre = 'anthropic' as const;
  /** Por contrato comercial de la API, lo enviado no se usa para entrenar. */
  readonly usaDatosParaMejorar = false;
  /** Anthropic cobra por tokens: no hay cupo de peticiones contra el que contar. */
  readonly medidor = new MedidorCuota(null, 'UTC');

  constructor(
    private readonly apiKey: string,
    readonly modelo: string = MODELO_ANTHROPIC_POR_DEFECTO,
    private readonly fetchImpl: FetchIA = (url, init) => fetch(url, init),
  ) {}

  generar(p: PeticionIA): Promise<RespuestaIA> {
    return medir(this.medidor, () => this.generarUna(p));
  }

  private async generarUna(p: PeticionIA): Promise<RespuestaIA> {
    const cuerpo: Record<string, unknown> = {
      model: this.modelo,
      max_tokens: p.maxTokens ?? 1500,
      temperature: p.temperatura ?? 0.2,
      system: p.sistema,
      messages: mensajesAnthropic(p.turnos),
    };
    if (p.herramientas?.length)
      cuerpo.tools = p.herramientas.map((h) => ({
        name: h.nombre,
        description: h.descripcion,
        input_schema: h.parametros,
      }));

    let res: Response;
    try {
      res = await this.fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(Math.max(1, tiempoRestante(p.plazo))),
      });
    } catch (e) {
      throw new ErrorProveedorIA(
        `Anthropic sin respuesta: ${(e as Error).message}`,
        'red',
      );
    }
    if (!res.ok) {
      const crudo = await res.text().catch(() => '');
      const detalle = `Anthropic ${res.status}: ${crudo.slice(0, 300)}`;
      if (res.status === 429)
        throw new ErrorProveedorIA(
          detalle,
          'limite',
          segundosRetryAfter(res.headers.get('retry-after')),
          alcanceDelLimite(crudo),
        );
      if (res.status === 401 || res.status === 403)
        throw new ErrorProveedorIA(detalle, 'autenticacion');
      throw new ErrorProveedorIA(
        detalle,
        res.status >= 500 ? 'servicio' : 'respuesta',
      );
    }
    const data = (await res.json().catch(() => ({}))) as {
      content?: BloqueAnthropic[];
    };
    const bloques = data.content ?? [];
    const texto = bloques
      .filter(
        (b): b is Extract<BloqueAnthropic, { type: 'text' }> =>
          b.type === 'text',
      )
      .map((b) => b.text)
      .join('\n');
    const llamadas = bloques
      .filter(
        (b): b is Extract<BloqueAnthropic, { type: 'tool_use' }> =>
          b.type === 'tool_use',
      )
      .map((b) => ({ id: b.id, nombre: b.name, argumentos: b.input ?? {} }));
    if (!texto.trim() && llamadas.length === 0)
      throw new ErrorProveedorIA('Anthropic respondió vacío', 'respuesta');
    return { texto, llamadas, crudo: bloques };
  }
}
