/**
 * HU-35: columnas configurables por agente para la exportación Excel de la
 * Base de Datos. Funciones puras (sin BD) para poder probarlas aisladas.
 *
 * El catálogo de columnas es el mismo de la Base de Datos auditada
 * (`COLUMNAS_BASE_DATOS`): el administrador elige cuáles salen y en qué
 * orden, pero no inventa columnas nuevas. Sin configuración guardada, un
 * agente exporta el layout completo de siempre.
 */
import { BadRequestException } from '@nestjs/common';
import { COLUMNAS_BASE_DATOS, type ColumnaBaseDatos } from './base-datos.util';

export type ClaveBloque =
  | 'comunes'
  | 'ruido'
  | 'vibracion'
  | 'polvoArea'
  | 'iluminacion'
  | 'gases'
  | 'cassettes';

/** Bloques del Excel auditado, en el orden en que aparecen. `desde` es la
 *  primera columna del bloque; se extiende hasta la siguiente. */
const BLOQUES: { clave: ClaveBloque; etiqueta: string; desde: string }[] = [
  { clave: 'comunes', etiqueta: 'Datos comunes', desde: 'fecha' },
  { clave: 'ruido', etiqueta: 'Datos de ruido', desde: 'lmax' },
  { clave: 'vibracion', etiqueta: 'Datos de vibración', desde: 'ejeX' },
  {
    clave: 'polvoArea',
    etiqueta: 'Datos de polvo de área',
    desde: 'polvoAreaAvg',
  },
  {
    clave: 'iluminacion',
    etiqueta: 'Datos de iluminación',
    desde: 'iluminacionMax',
  },
  {
    clave: 'gases',
    etiqueta: 'Datos de gases CO y CO2',
    desde: 'gasesNivelBaseSinGente',
  },
  {
    clave: 'cassettes',
    etiqueta: 'Desglose por cassette',
    desde: 'cassette1HoraInicio',
  },
];

/** "N° ORDEN" va al final del Excel, pero es un dato común a cualquier agente. */
const COLUMNAS_COMUNES_FINALES = new Set(['numeroOrden']);

function bloqueDeIndice(indice: number): ClaveBloque {
  let actual: ClaveBloque = 'comunes';
  for (const b of BLOQUES) {
    if (COLUMNAS_BASE_DATOS.findIndex((c) => c.codigo === b.desde) <= indice)
      actual = b.clave;
  }
  return actual;
}

export interface ColumnaCatalogo extends ColumnaBaseDatos {
  bloque: ClaveBloque;
  bloqueEtiqueta: string;
}

/** Catálogo completo de columnas exportables, con su bloque. */
export const CATALOGO_COLUMNAS: ColumnaCatalogo[] = COLUMNAS_BASE_DATOS.map(
  (col, i) => {
    const bloque = COLUMNAS_COMUNES_FINALES.has(col.codigo)
      ? 'comunes'
      : bloqueDeIndice(i);
    return {
      ...col,
      bloque,
      bloqueEtiqueta: BLOQUES.find((b) => b.clave === bloque)!.etiqueta,
    };
  },
);

const CODIGOS_VALIDOS = new Set(COLUMNAS_BASE_DATOS.map((c) => c.codigo));

/** Bloques propios de cada agente (nombres de `agentes_monitoreo`), los mismos
 *  que `mapearFichaABaseDatos` llena hoy para ese agente. */
const BLOQUES_POR_AGENTE: Record<string, ClaveBloque[]> = {
  Dosimetría: ['ruido'],
  Sonometría: ['ruido'],
  'Vibración Cuerpo Completo': ['vibracion'],
  'Vibración Mano Brazo': ['vibracion'],
  Iluminación: ['iluminacion'],
  'Polvo Respirable y Sílice': ['cassettes'],
  Arsénico: ['cassettes'],
  'Humos Metálicos': ['cassettes'],
  Plomo: ['cassettes'],
  'Ácido Sulfúrico (Neblinas Ácidas)': ['cassettes'],
  'Metales Pesados': ['cassettes'],
};

/** Columnas que se proponen al configurar un agente por primera vez: las
 *  comunes más las de su bloque, en el orden del Excel auditado. */
export function columnasSugeridas(agenteNombre: string): string[] {
  const propios = new Set<ClaveBloque>([
    'comunes',
    ...(BLOQUES_POR_AGENTE[agenteNombre] ?? []),
  ]);
  return CATALOGO_COLUMNAS.filter((c) => propios.has(c.bloque)).map(
    (c) => c.codigo,
  );
}

/** Todas las columnas, en el orden del Excel auditado (layout por defecto). */
export function columnasCompletas(): string[] {
  return COLUMNAS_BASE_DATOS.map((c) => c.codigo);
}

/** Valida y normaliza una selección de columnas: al menos una, sin repetir y
 *  todas del catálogo. Devuelve la lista en el orden recibido. */
export function validarColumnas(columnas: unknown): string[] {
  if (!Array.isArray(columnas) || columnas.length === 0) {
    throw new BadRequestException('Elige al menos una columna.');
  }
  const desconocidas = columnas.filter(
    (c) => typeof c !== 'string' || !CODIGOS_VALIDOS.has(c),
  );
  if (desconocidas.length) {
    throw new BadRequestException(
      `Columnas que no existen en la Base de Datos: ${desconocidas.join(', ')}.`,
    );
  }
  const repetidas = columnas.filter((c, i) => columnas.indexOf(c) !== i);
  if (repetidas.length) {
    throw new BadRequestException(
      `Columnas repetidas: ${[...new Set(repetidas)].join(', ')}.`,
    );
  }
  return columnas as string[];
}

/** Definiciones de columna en el orden de `codigos` (ya validados). */
export function definicionesDe(codigos: string[]): ColumnaBaseDatos[] {
  return codigos.map(
    (codigo) => COLUMNAS_BASE_DATOS.find((c) => c.codigo === codigo)!,
  );
}

/** Nombre del archivo: base-datos-<programa>-<agente>-<aaaammdd-hhmm>.xlsx */
export function nombreArchivoExportacion(
  programa: string,
  agente: string | null,
  fecha: Date,
): string {
  const limpio = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  const p = (n: number) => String(n).padStart(2, '0');
  const sello = `${fecha.getFullYear()}${p(fecha.getMonth() + 1)}${p(fecha.getDate())}-${p(fecha.getHours())}${p(fecha.getMinutes())}`;
  return `base-datos-${limpio(programa) || 'espacio'}-${agente ? limpio(agente) : 'todos'}-${sello}.xlsx`;
}

/** Normaliza un nombre para comparar el filtro de monitorista (sin tildes, sin mayúsculas, espacios simples). */
export function normalizarNombre(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * OBS-43: une en una sola opción las formas de escribir al mismo monitorista
 * («Luis Pérez», «LUIS PEREZ»), con la misma normalización que el filtro.
 * Muestra la forma mejor escrita: la que no está toda en mayúsculas, después
 * la que conserva tildes y, si aún empatan, la más usada en las fichas.
 */
export function agruparMonitoristas(
  variantes: readonly { nombre: string; fichas: number }[],
): string[] {
  const grupos = new Map<string, { nombre: string; fichas: number }>();
  const tildes = (s: string) => s.normalize('NFD').length - s.length;
  const mejor = (
    a: { nombre: string; fichas: number },
    b: { nombre: string; fichas: number },
  ) => {
    const aMay = a.nombre === a.nombre.toUpperCase();
    const bMay = b.nombre === b.nombre.toUpperCase();
    if (aMay !== bMay) return !aMay;
    if (tildes(a.nombre) !== tildes(b.nombre))
      return tildes(a.nombre) > tildes(b.nombre);
    if (a.fichas !== b.fichas) return a.fichas > b.fichas;
    return a.nombre.localeCompare(b.nombre, 'es') < 0;
  };
  for (const v of variantes) {
    const candidato = {
      nombre: v.nombre.replace(/\s+/g, ' ').trim(),
      fichas: v.fichas,
    };
    const clave = normalizarNombre(candidato.nombre);
    if (!clave) continue;
    const actual = grupos.get(clave);
    if (!actual || mejor(candidato, actual)) grupos.set(clave, candidato);
  }
  return [...grupos.values()]
    .map((g) => g.nombre)
    .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}
