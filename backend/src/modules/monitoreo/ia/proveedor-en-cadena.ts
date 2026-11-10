import {
  ErrorProveedorIA,
  elegirError,
  PeticionIA,
  ProveedorIA,
  RespuestaIA,
  TurnoIA,
  tiempoRestante,
} from './proveedor-ia';

/**
 * Varios proveedores en orden: si el primero falla (límite del plan
 * gratuito, saturación, red, clave), responde el siguiente. Para el
 * asistente es un proveedor más; si fallan todos, sale el último error y
 * el asistente cae al motor de reglas como siempre.
 *
 * El turno nativo (`crudo`) de cada respuesta se guarda marcado con quién lo
 * produjo y solo se le devuelve a ese mismo proveedor: las firmas de
 * razonamiento de Gemini no le sirven a Groq, ni al revés. Los demás
 * rearman el turno desde el texto y las llamadas.
 */

interface CrudoMarcado {
  de: string;
  crudo: unknown;
}

function esMarcado(v: unknown): v is CrudoMarcado {
  return v !== null && typeof v === 'object' && 'de' in v && 'crudo' in v;
}

/** Cuánto se queda en un proveedor de respaldo antes de volver a probar el primero. */
const FIJAR_RESPALDO_MS = 2 * 60_000;
/**
 * Parte del tiempo que queda que puede gastar un proveedor que no es el
 * último: el resto se guarda para que el siguiente alcance a responder.
 */
const FRACCION_PARA_NO_ULTIMO = 0.6;

export class ProveedorEnCadena implements ProveedorIA {
  private fijado: { indice: number; hasta: number } | null = null;

  constructor(private readonly proveedores: ProveedorIA[]) {
    if (proveedores.length === 0)
      throw new Error('La cadena necesita al menos un proveedor');
  }

  /** Nombre y modelo del principal: con él se guarda en caché el análisis. */
  get nombre() {
    return this.proveedores[0].nombre;
  }
  get modelo() {
    return this.proveedores[0].modelo;
  }
  /** Para el registro de arranque: `gemini (m1) → groq (m2)`. */
  describir(): string {
    return this.proveedores.map((p) => `${p.nombre} (${p.modelo})`).join(' → ');
  }
  /** Basta con que uno pueda usar los datos para que la pantalla lo advierta. */
  get usaDatosParaMejorar() {
    return this.proveedores.some((p) => p.usaDatosParaMejorar);
  }

  /** Los de la cadena en su orden de prioridad: A, B, C… para la pantalla. */
  get miembros(): readonly ProveedorIA[] {
    return this.proveedores;
  }

  /**
   * Índices en el orden en que se probarán ahora. El que respondió hace poco
   * va primero, como en el respaldo de modelos de Gemini: no se vuelve a
   * golpear al que está en su límite. Los que agotaron la cuota del día van
   * al final: probarlos primero solo gasta tiempo en un 429 seguro.
   */
  orden(): number[] {
    const orden = this.proveedores.map((_, i) => i);
    if (this.fijado && this.fijado.hasta > Date.now()) {
      const f = this.fijado.indice;
      orden.splice(orden.indexOf(f), 1);
      orden.unshift(f);
    }
    const agotado = (i: number) => this.proveedores[i].medidor?.agotado ?? false;
    return [...orden.filter((i) => !agotado(i)), ...orden.filter(agotado)];
  }

  async generar(p: PeticionIA): Promise<RespuestaIA> {
    const orden = this.orden();
    const errores: ErrorProveedorIA[] = [];
    for (const [n, i] of orden.entries()) {
      const proveedor = this.proveedores[i];
      const esUltimo = n === orden.length - 1;
      const restante = tiempoRestante(p.plazo);
      if (errores.length && restante <= 0) break;
      const plazo =
        p.plazo === undefined || esUltimo
          ? p.plazo
          : Date.now() + restante * FRACCION_PARA_NO_ULTIMO;
      try {
        const r = await proveedor.generar({
          ...p,
          plazo,
          turnos: p.turnos.map((t) => this.paraProveedor(t, proveedor.nombre)),
        });
        this.fijado =
          i === 0 ? null : { indice: i, hasta: Date.now() + FIJAR_RESPALDO_MS };
        return {
          ...r,
          crudo: {
            de: proveedor.nombre,
            crudo: r.crudo,
          } satisfies CrudoMarcado,
          modelo: r.modelo ?? proveedor.modelo,
          proveedor: proveedor.nombre,
        };
      } catch (e) {
        if (!(e instanceof ErrorProveedorIA)) throw e;
        errores.push(e);
      }
    }
    throw elegirError(errores);
  }

  /** El crudo solo vuelve a quien lo produjo; los demás lo reciben sin él. */
  private paraProveedor(t: TurnoIA, nombre: string): TurnoIA {
    if (t.rol !== 'modelo' || t.crudo === undefined) return t;
    const propio = esMarcado(t.crudo) && t.crudo.de === nombre;
    return {
      ...t,
      crudo: propio ? (t.crudo as CrudoMarcado).crudo : undefined,
    };
  }
}
