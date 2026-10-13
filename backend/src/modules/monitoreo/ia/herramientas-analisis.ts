import type {
  EstadisticaEquipo,
  EstadisticaGas,
} from '../analisis-datos-estadistica.service';
import type { DeclaracionHerramienta } from './proveedor-ia';
import type { Seudonimos } from './seudonimos';

/**
 * Herramientas que el chat ofrece al modelo. Todas son de solo lectura y
 * trabajan sobre el equipo y el rango que fijó la pantalla: el modelo elige
 * el gas y el método, nunca el programa ni el equipo, así que no puede salir
 * del aislamiento por programa ni ver otro equipo.
 *
 * Lo que devuelven son cifras ya calculadas por el motor estadístico. Antes de
 * salir se quitan las coordenadas GPS absolutas (quedan metros relativos al
 * centro del recorrido) y los nombres de equipos y zonas van con seudónimo.
 */

/** Celdas que se le pasan al modelo: las peores bastan para responder. */
const MAX_CELDAS_IA = 10;

export const NOMBRES_HERRAMIENTAS = [
  'inventario',
  'resumen_exposicion',
  'perfil_horario',
  'anomalias',
  'correlacion_gases',
  'calidad_sensor',
  'puntos_calientes',
  'comparativos',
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
  const soloGas = { type: 'object', properties: { gas }, required: ['gas'] };
  return [
    {
      nombre: 'inventario',
      descripcion:
        'Qué hay para analizar: gases con lectura, periodo, minutos y jornadas con datos, límites configurados por gas y advertencias sobre el alcance de los datos. Úsala primero si no sabes qué gases hay.',
      parametros: { type: 'object', properties: {} },
    },
    {
      nombre: 'resumen_exposicion',
      descripcion:
        'Exposición del gas frente a la norma: pico, mínimo, TWA y STEL con su % del límite, horas fuera de límite, alarmas del detector, cobertura, cortes y lo registrado de cada jornada (evacuación y a quién se comunicó).',
      parametros: soloGas,
    },
    {
      nombre: 'perfil_horario',
      descripcion:
        'Por cada hora del día con lectura: n (minutos), media, mediana, desviación estándar, percentiles 5/25/75/95, mínimo, máximo de las medias por minuto y máximo absoluto de las lecturas crudas.',
      parametros: soloGas,
    },
    {
      nombre: 'anomalias',
      descripcion:
        'Minutos que se salen de lo habitual de la propia serie (no de la norma) y los episodios que forman. Método z_robusto (mediana/MAD, |z| > 3,5) o iqr (Tukey 1,5·IQR).',
      parametros: {
        type: 'object',
        properties: {
          gas,
          metodo: { type: 'string', enum: ['z_robusto', 'iqr'] },
        },
        required: ['gas'],
      },
    },
    {
      nombre: 'correlacion_gases',
      descripcion:
        'Correlación de Pearson entre cada par de gases sobre los minutos en que ambos tienen lectura, con n y si n alcanza para concluir (n ≥ 30).',
      parametros: { type: 'object', properties: {} },
    },
    {
      nombre: 'calidad_sensor',
      descripcion:
        'Calidad del dato del sensor: minutos con lectura negativa y el peor valor, línea base frente al aire limpio, deriva por hora, valor congelado, mayor hueco y resolución.',
      parametros: soloGas,
    },
    {
      nombre: 'puntos_calientes',
      descripcion:
        'Celdas de 25 m del recorrido GPS ordenadas por el peor valor (para O2, el más bajo), con posición relativa en metros al centro del recorrido, minutos, media, extremo y horario.',
      parametros: soloGas,
    },
    {
      nombre: 'comparativos',
      descripcion:
        'Tendencia entre jornadas (Mann-Kendall) y comparación entre equipos, turnos y zonas (Kruskal-Wallis, p < 0,05), y línea base por zona. Cada uno dice si está disponible o por qué no lo está.',
      parametros: soloGas,
    },
  ];
}

export interface ContextoHerramientas {
  estadistica: EstadisticaEquipo;
  seudonimos: Seudonimos;
  /** Hechos de exposición del gas, ya con seudónimos. Los arma el asistente. */
  resumenExposicion: (gas: string) => Promise<unknown>;
}

function gasDe(
  ctx: ContextoHerramientas,
  args: Record<string, unknown>,
): EstadisticaGas | { error: string } {
  const pedido =
    typeof args.gas === 'string' ? args.gas.trim().toUpperCase() : '';
  const g = ctx.estadistica.gases.find((x) => x.gas.toUpperCase() === pedido);
  return (
    g ?? {
      error: `No hay lecturas de "${pedido || '(sin gas)'}". Gases disponibles: ${ctx.estadistica.gases.map((x) => x.gas).join(', ') || 'ninguno'}.`,
    }
  );
}

/** Ejecuta una herramienta pedida por el modelo. Nunca lanza: un error vuelve como `{ error }` para que el modelo lo explique. */
export async function ejecutarHerramienta(
  nombre: string,
  args: Record<string, unknown>,
  ctx: ContextoHerramientas,
): Promise<unknown> {
  const e = ctx.estadistica;
  const s = ctx.seudonimos;
  switch (nombre as NombreHerramienta) {
    case 'inventario':
      return {
        equipo: s.de(e.equipo, 'EQUIPO'),
        periodo: e.periodo,
        minutosConLectura: e.minutos,
        jornadas: e.jornadas,
        equiposEnPrograma: e.equiposEnPrograma,
        gases: e.gases.map((g) => ({
          gas: g.gas,
          unidad: g.unidad,
          minutos: g.resumen?.n ?? 0,
          limites: g.limites,
        })),
        advertencias: e.advertencias,
      };
    case 'correlacion_gases':
      return e.correlacion;
    case 'resumen_exposicion': {
      const g = gasDe(ctx, args);
      return 'error' in g ? g : ctx.resumenExposicion(g.gas);
    }
    case 'perfil_horario': {
      const g = gasDe(ctx, args);
      return 'error' in g
        ? g
        : {
            gas: g.gas,
            unidad: g.unidad,
            resumen: g.resumen,
            horas: g.perfilHorario,
          };
    }
    case 'anomalias': {
      const g = gasDe(ctx, args);
      if ('error' in g) return g;
      const metodo = args.metodo === 'iqr' ? 'iqr' : 'z_robusto';
      return {
        gas: g.gas,
        unidad: g.unidad,
        ...(metodo === 'iqr' ? g.anomalias.iqr : g.anomalias.zRobusto),
      };
    }
    case 'calidad_sensor': {
      const g = gasDe(ctx, args);
      return 'error' in g ? g : { gas: g.gas, unidad: g.unidad, ...g.calidad };
    }
    case 'puntos_calientes': {
      const g = gasDe(ctx, args);
      if ('error' in g) return g;
      const m = g.puntosCalientes;
      // Sin lat/lon: la ubicación absoluta de la operación no sale del servidor.
      return {
        gas: g.gas,
        unidad: g.unidad,
        celdaM: m.celdaM,
        minutosConGps: m.conGps,
        minutosSinGps: m.sinGps,
        celdas: m.celdas.slice(0, MAX_CELDAS_IA).map((c) => ({
          esteM: c.esteM,
          norteM: c.norteM,
          minutos: c.minutos,
          media: c.media,
          maximo: c.maximo,
          desde: c.desde,
          hasta: c.hasta,
        })),
      };
    }
    case 'comparativos': {
      const g = gasDe(ctx, args);
      if ('error' in g) return g;
      const seud = <T>(c: T, categoria: string): T => {
        const x = c as {
          disponible?: boolean;
          grupos?: Array<{ grupo: string }>;
        };
        if (!x || x.disponible === false || !x.grupos) return c;
        return {
          ...x,
          grupos: x.grupos.map((gr) => ({
            ...gr,
            grupo: s.de(gr.grupo, categoria) ?? gr.grupo,
          })),
        } as T;
      };
      const lb = g.lineaBaseZona;
      return {
        gas: g.gas,
        tendencia: g.tendencia,
        entreEquipos: seud(g.entreEquipos, 'EQUIPO'),
        entreTurnos: g.entreTurnos,
        entreZonas: seud(g.entreZonas, 'ZONA'),
        lineaBaseZona: Array.isArray(lb)
          ? lb.map((z) => ({ ...z, zona: s.de(z.zona, 'ZONA') }))
          : lb,
      };
    }
    default:
      return { error: `La herramienta "${nombre}" no existe.` };
  }
}
