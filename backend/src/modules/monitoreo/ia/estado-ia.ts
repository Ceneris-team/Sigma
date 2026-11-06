import { EstadoCuota } from './medidor-cuota';
import { ProveedorEnCadena } from './proveedor-en-cadena';
import { ProveedorIA } from './proveedor-ia';

/**
 * Qué IA tiene el asistente ahora mismo, para que la persona sepa quién le
 * responde y cuánto le queda. Los modelos se nombran por su lugar en la
 * cadena (Modelo A el principal, B el respaldo…); cuando no responde
 * ninguno, contesta el motor de reglas, que no gasta cuota.
 */

const NOMBRE: Record<ProveedorIA['nombre'], string> = {
  gemini: 'Gemini',
  groq: 'Groq',
  anthropic: 'Claude',
};

export interface EstadoModeloIA {
  /** "A", "B"…: el orden de la cadena. */
  letra: string;
  proveedor: ProveedorIA['nombre'];
  /** Nombre comercial para la pantalla: Gemini, Groq, Claude. */
  nombre: string;
  modelo: string;
  cuota: EstadoCuota | null;
  /**
   * Preguntas que caben en lo que queda: restantes / llamadas por pregunta.
   * Null si no se sabe cuántas peticiones quedan.
   */
  preguntasRestantes: number | null;
}

export interface EstadoIA {
  modelos: EstadoModeloIA[];
  /** Letra del que atenderá la próxima pregunta; null: responde el motor de reglas. */
  activo: string | null;
  /** Peticiones a la IA que gasta en promedio una pregunta (las vueltas de herramientas cuentan). */
  llamadasPorPregunta: number;
}

const letra = (i: number) => String.fromCharCode(65 + i);

function miembros(p: ProveedorIA | null): readonly ProveedorIA[] {
  if (!p) return [];
  return p instanceof ProveedorEnCadena ? p.miembros : [p];
}

/** Letra del proveedor que respondió, o null si no está en la cadena. */
export function letraDe(
  p: ProveedorIA | null,
  nombre: ProveedorIA['nombre'] | undefined,
): string | null {
  const i = miembros(p).findIndex((m) => m.nombre === nombre);
  return i < 0 ? null : letra(i);
}

export function estadoIA(
  p: ProveedorIA | null,
  llamadasPorPregunta: number,
): EstadoIA {
  const lista = miembros(p);
  const modelos = lista.map((m, i): EstadoModeloIA => {
    const cuota = m.medidor?.estado() ?? null;
    return {
      letra: letra(i),
      proveedor: m.nombre,
      nombre: NOMBRE[m.nombre],
      modelo: m.modelo,
      cuota,
      preguntasRestantes:
        cuota?.restantes == null
          ? null
          : Math.floor(cuota.restantes / llamadasPorPregunta),
    };
  });
  const primero = p instanceof ProveedorEnCadena ? p.orden()[0] : 0;
  const activo =
    lista.length && !lista[primero].medidor?.agotado ? letra(primero) : null;
  return { modelos, activo, llamadasPorPregunta };
}
