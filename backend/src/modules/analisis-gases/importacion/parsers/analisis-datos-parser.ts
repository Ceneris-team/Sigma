import type { EventoDetector } from '../../detectores';
import type {
  AporteExport,
  OrigenLecturas,
  TipoExport,
} from '../../analisis-datos.contrato';

/**
 * Interfaz común de los parsers de exports de detectores (HT-88). Cada
 * fabricante tiene el suyo (`analisis-datos-parser-<marca>.ts`) y todos
 * entregan lo mismo: `FilaLectura` con la hora local del detector y un hash
 * que no depende del archivo. A partir de ahí la importación, la serie y las
 * alarmas no saben de qué marca vino la lectura. Cómo dar de alta uno nuevo:
 * `analisis-datos-parsers.ts`.
 */

export type {
  AporteExport,
  OrigenLecturas,
  TipoExport,
} from '../../analisis-datos.contrato';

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
  /** La serie está ausente/inservible en ciertos exports Hanwei: exigir selección explícita. */
  serieEnArchivo?: boolean;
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

/**
 * Exports de un fabricante que tienen que llegar juntos, por equipo. Sin uno
 * de ellos la serie tiene huecos que no existieron (ver `faltantesPorOrigen`).
 */
export interface ExportsObligatorios {
  tipos: readonly TipoExport[];
  /** Cómo los llama la consola del fabricante, para decir qué falta. */
  nombres: Partial<Record<TipoExport, string>>;
  /** Por qué se exigen juntos; va al final del mensaje de rechazo. */
  explicacion: string;
}

export interface ParserDetector {
  /** Clave del fabricante; es lo que se guarda en `gas_importaciones.origen`. */
  origen: OrigenLecturas;
  /** Nombre comercial: la marca con que se registra el detector en el inventario. */
  marca: string;
  /**
   * Qué tipos de export produce este parser y qué aporta cada uno. Un tipo
   * pertenece a un solo fabricante; `analisis-datos-parsers.ts` lo comprueba.
   */
  aportes: Partial<Record<TipoExport, readonly AporteExport[]>>;
  /**
   * El export trae el número de serie del detector (Blackline). Si no
   * (el CSV de Crowcon), la persona elige el detector al importar.
   */
  serieEnArchivo: boolean;
  obligatorios?: ExportsObligatorios;
  /**
   * ¿Es este archivo de este fabricante? Se pregunta antes de parsear y debe
   * ser barato: el nombre, o una mirada a los primeros bytes.
   */
  acepta(nombreArchivo: string, buffer?: Buffer): boolean;
  parsear(buffer: Buffer): ResultadoParseo | Promise<ResultadoParseo>;
  /** Qué se esperaba encontrar, para cuando el archivo no deja ni una lectura. */
  mensajeSinDatos: string;
  /** Si sus lecturas entran en la revisión de cadencia antes de importar. */
  comprobarCadencia(resultado: ResultadoParseo): boolean;
}

/**
 * El tipo con que se exporta un parser: los métodos con la firma de la
 * interfaz y, además, lo que ese parser declara de verdad (su origen, sus
 * tipos de export y sus obligatorios). Lo segundo lo usa
 * `analisis-datos-parsers.ts` para comprobar al compilar que cada origen y
 * cada tipo tienen parser; lo primero evita que el tipo inferido de un método
 * concreto (`acepta: () => true`) reemplace al de la interfaz (DEF-18).
 */
export type ParserDeclarado<P extends ParserDetector> = Omit<
  ParserDetector,
  'origen' | 'aportes' | 'obligatorios'
> &
  // Sin intersectar con los de la interfaz: `aportes` heredaría todas las
  // claves de TipoExport y la comprobación del registro pasaría siempre.
  Pick<P, 'origen' | 'aportes'> &
  (P extends { obligatorios: infer O }
    ? { obligatorios: O }
    : { obligatorios?: undefined });

/** Declara un parser comprobando que cumple la interfaz común. */
export function declararParser<const P extends ParserDetector>(
  parser: P,
): ParserDeclarado<P> {
  // TypeScript no resuelve el tipo condicional sobre un P genérico; en el
  // punto de llamada sí, y ahí se comprueba cada parser.
  return parser as ParserDeclarado<P>;
}
