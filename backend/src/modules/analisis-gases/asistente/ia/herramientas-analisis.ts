import type { EstadoGas } from '../../analisis-datos.service';
import type { DeclaracionHerramienta } from './proveedor-ia';
import type { Seudonimos } from './seudonimos';

/**
 * Herramientas que el chat ofrece al modelo. Todas son de solo lectura y
 * trabajan sobre el equipo y el rango que fijó la pantalla: el modelo elige
 * el gas, nunca el programa ni el equipo, así que no puede salir del
 * aislamiento por programa ni ver otro equipo.
 *
 * Devuelven solo lo que la persona ve en la pantalla —el resultado por gas y
 * la exposición frente a la norma con sus alarmas y lo registrado—: el
 * asistente no cita cifras que no estén a la vista. El motor estadístico
 * (perfil horario, anomalías, correlación, puntos GPS) se retiró el
 * 2026-10-21 junto con su panel. Los nombres de equipos y personas van con
 * seudónimo.
 */

export const NOMBRES_HERRAMIENTAS = [
  'inventario',
  'resumen_exposicion',
] as const;
export type NombreHerramienta = (typeof NOMBRES_HERRAMIENTAS)[number];

export function declararHerramientas(
  gases: readonly string[],
): DeclaracionHerramienta[] {
  const gas = {
    type: 'string',
    enum: gases.length ? [...gases] : ['(sin datos)'],
    description: 'Gas a consultar, tal como figura en el inventario.',
  };
  return [
    {
      nombre: 'inventario',
      descripcion:
        'Qué hay en la pantalla: el rango elegido y, por gas, su unidad, horas con lectura, horas fuera de límite, pico y mínimo. Úsala primero si no sabes qué gases hay.',
      parametros: { type: 'object', properties: {} },
    },
    {
      nombre: 'resumen_exposicion',
      descripcion:
        'Exposición del gas frente a la norma: pico, mínimo, TWA y STEL con su % del límite, horas fuera de límite, alarmas del detector, cobertura, cortes y lo registrado de cada jornada (evacuación y a quién se comunicó).',
      parametros: { type: 'object', properties: { gas }, required: ['gas'] },
    },
  ];
}

export interface ContextoHerramientas {
  equipo: string;
  desde: string | null;
  hasta: string | null;
  /** El resultado por gas de la pantalla (`estadoGases`). */
  gases: EstadoGas[];
  seudonimos: Seudonimos;
  /** Hechos de exposición del gas, ya con seudónimos. Los arma el asistente. */
  resumenExposicion: (gas: string) => Promise<unknown>;
}

function gasSeguro(gas: string): string {
  return /^(?:O2|H2S|SO2|CO|CO2|NO2|NO|NH3|CH4|LEL|CL2|HCN|VOC)$/i.test(gas) ? gas.toUpperCase() : 'GAS';
}

function unidadSegura(unidad: string): string {
  return /^(?:ppm|ppb|%vol|%LEL|mg\/m3)$/i.test(unidad) ? unidad : 'unidad';
}

/** Ejecuta una herramienta pedida por el modelo. Nunca lanza: un error vuelve como `{ error }` para que el modelo lo explique. */
export async function ejecutarHerramienta(
  nombre: string,
  args: Record<string, unknown>,
  ctx: ContextoHerramientas,
): Promise<unknown> {
  switch (nombre as NombreHerramienta) {
    case 'inventario':
      return {
        equipo: ctx.seudonimos.de(ctx.equipo, 'EQUIPO'),
        desde: ctx.desde,
        hasta: ctx.hasta,
        gases: ctx.gases.map((g) => ({
          gas: gasSeguro(g.gas),
          unidad: unidadSegura(g.unidad),
          horasConDatos: g.horasConDatos,
          horasFuera: g.horasFuera,
          pico: g.pico,
          minimo: g.minimo,
        })),
      };
    case 'resumen_exposicion': {
      const pedido =
        typeof args.gas === 'string' ? args.gas.trim().toUpperCase() : '';
      const g = ctx.gases.find((x) => x.gas.toUpperCase() === pedido);
      if (!g)
        return {
          error: 'No hay lecturas del gas solicitado en este equipo.',
        };
      return ctx.resumenExposicion(g.gas);
    }
    default:
      return { error: 'La herramienta solicitada no está disponible.' };
  }
}
