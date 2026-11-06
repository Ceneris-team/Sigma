import type { EventoDetector } from './detectores';

export type OrigenLecturas = 'blackline' | 'crowcon';

/**
 * Cuál de los exports de la consola es el archivo. No es una etiqueta
 * decorativa: decide si sus filas entran como serie y qué aporta al conjunto.
 * Se reconoce por las columnas, nunca por el nombre — "PROMEDIO", "STEL" y
 * "TWA" no son nombres de Blackline sino los que alguien escribió al armar el
 * pivot en la consola, y cambian entre operadores.
 */
export type TipoExport =
  | 'device-log'
  | 'device-report'
  | 'largo'
  | 'pivot-promedio'
  | 'pivot-twa'
  | 'crowcon'
  | 'desconocido';

export interface FilaLectura {
  gas: string;
  equipo: string;
  origen: OrigenLecturas;
  usuario: string | null;
  organizacion: string | null;
  grupo: string | null;
  zona: string | null;
  fechaLocal: string;
  zonaHoraria: string | null;
  modo: string | null;
  bomba: string | null;
  valor: number;
  unidad: string;
  longitud: number | null;
  latitud: number | null;
  /** Event Type del export ancho ('Location', 'High threshold detected'…); el más informativo de `eventos`. */
  evento: string | null;
  /** Todos los Event Type con que llegó esta misma lectura, sin repetir. */
  eventos: string[];
  /** Fila de calibración (Gas bump): no es exposición del trabajador. */
  esPrueba: boolean;
  /** STEL y TWA que calculó el propio detector, cuando el export los trae. */
  stelEquipo: number | null;
  twaEquipo: number | null;
  hash: string;
}

/** Límites que el export trae en columnas, ya agrupados por gas. */
export interface LimitesLeidos {
  gas: string;
  unidad: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  stel: number | null;
  twa: number | null;
  sobreLimite: number | null;
}

export interface ResultadoParseo {
  eventosDetectores?: EventoDetector[];
  filas: FilaLectura[];
  total: number;
  omitidas: number;
  /** Solo las tablas dinámicas de la consola traen columnas de límite. */
  limites?: LimitesLeidos[];
  tipo: TipoExport;
  /**
   * Por qué el archivo no dejó lecturas aunque se importara bien. Sin esto, un
   * pivot se anuncia como "405 filas sin lectura válida", que suena a error.
   */
  nota?: string;
}

export interface ParserDetector {
  origen: OrigenLecturas;
  esCsv: boolean;
  acepta(nombreArchivo: string): boolean;
  parsear(buffer: Buffer): ResultadoParseo | Promise<ResultadoParseo>;
  mensajeSinDatos: string;
  comprobarCadencia(resultado: ResultadoParseo): boolean;
}

export type AporteExport = 'lecturas' | 'eventos' | 'exposicion' | 'limites';

export const APORTES: Record<TipoExport, AporteExport[]> = {
  'device-log': ['lecturas', 'eventos'],
  'device-report': ['lecturas', 'eventos'],
  largo: ['lecturas', 'exposicion'],
  'pivot-promedio': ['limites'],
  'pivot-twa': ['limites'],
  crowcon: ['lecturas'],
  desconocido: [],
};
