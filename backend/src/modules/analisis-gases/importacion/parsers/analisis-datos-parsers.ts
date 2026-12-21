import type {
  AporteExport,
  OrigenLecturas,
  TipoExport,
} from '../../analisis-datos.contrato';
import type { ParserDetector } from './analisis-datos-parser';
import { parserBlackline } from './analisis-datos-parser-blackline';
import { parserCrowcon } from './analisis-datos-parser-crowcon';
import { parserHanwei } from './analisis-datos-parser-hanwei';

/**
 * Registro de parsers por fabricante (HT-88). Es el único sitio del backend
 * que sabe qué fabricantes hay: la importación, la cobertura, los obligatorios
 * y el catálogo de detectores preguntan aquí en vez de comparar con
 * `'crowcon'` o `'blackline'`.
 *
 * Para añadir un fabricante (p. ej. Hanwei, HU-04):
 * 1. Añadir su clave a `OrigenLecturas` y sus tipos a `TipoExport` en
 *    `analisis-datos.contrato.ts`. Desde ese momento el backend no compila
 *    hasta completar el paso 3, y el frontend tampoco hasta darle nombre en
 *    su selector de marca.
 * 2. Escribir `analisis-datos-parser-<marca>.ts` con un `ParserDetector`
 *    declarado con `satisfies ParserDetector`.
 * 3. Ponerlo en `PARSERS`, antes del parser por defecto.
 *
 * Nada más: el resto del módulo trabaja con lo que el parser declara
 * (`analisis-datos-parsers.spec.ts` lo comprueba con un fabricante de prueba).
 */

/**
 * En orden de consulta: gana el primero que acepta el archivo. El último es
 * el parser por defecto y acepta cualquier cosa, para que un archivo
 * irreconocible reciba su mensaje de "no tiene lecturas" y no un genérico.
 */
export const PARSERS = [parserHanwei, parserCrowcon, parserBlackline] as const;

// Comprobaciones de compilación: cada origen y cada tipo de export (salvo
// `desconocido`) tienen dueño en `PARSERS`. Si se añade uno al contrato sin
// su parser, el error sale aquí y no en producción.
type Registrado = (typeof PARSERS)[number];
/** Distributivo: `keyof (A | B)` daría solo las claves comunes. */
type TiposDe<P> = P extends { aportes: infer A } ? keyof A : never;
type OrigenSinParser = Exclude<OrigenLecturas, Registrado['origen']>;
type TipoSinParser = Exclude<TipoExport, 'desconocido' | TiposDe<Registrado>>;
const origenesCubiertos: [OrigenSinParser] extends [never]
  ? true
  : OrigenSinParser = true;
const tiposCubiertos: [TipoSinParser] extends [never] ? true : TipoSinParser =
  true;
void origenesCubiertos;
void tiposCubiertos;

/** Orden de los aportes en el checklist de cobertura. */
const ORDEN_APORTES: readonly AporteExport[] = [
  'lecturas',
  'eventos',
  'exposicion',
  'limites',
];

type ArchivoConEquipos = { tipo: TipoExport; equipos: string[] };

export interface FaltantesDeOrigen {
  parser: ParserDetector;
  faltantes: Array<{ equipo: string | null; faltan: TipoExport[] }>;
}

/**
 * Todo lo que el módulo pregunta sobre los fabricantes, resuelto sobre una
 * lista de parsers. La aplicación usa la de `PARSERS`; las pruebas pueden
 * armar otra con un fabricante inventado para comprobar que basta con su
 * parser.
 */
export function registroDe(
  lista: readonly ParserDetector[],
  porDefecto: ParserDetector = lista[lista.length - 1],
) {
  /** El parser que lee este archivo. */
  function parserPara(nombreArchivo: string, buffer: Buffer): ParserDetector {
    return (
      lista.find((p) => p !== porDefecto && p.acepta(nombreArchivo, buffer)) ??
      porDefecto
    );
  }

  function esOrigen(v: unknown): v is OrigenLecturas {
    return lista.some((p) => p.origen === v);
  }

  /**
   * Lo guardado en `gas_importaciones.origen` / `gas_lecturas.origen` como
   * origen conocido. Las filas anteriores a 0075 no tienen otro valor que el
   * por defecto de la columna, que es el del parser por defecto.
   */
  function origenGuardado(v: unknown): OrigenLecturas {
    return esOrigen(v) ? v : porDefecto.origen;
  }

  function parserDeOrigen(origen: OrigenLecturas): ParserDetector {
    return lista.find((p) => p.origen === origen) ?? porDefecto;
  }

  /** El parser que produce ese tipo de export; `null` para `desconocido`. */
  function parserDeTipo(tipo: TipoExport): ParserDetector | null {
    return lista.find((p) => Object.hasOwn(p.aportes, tipo)) ?? null;
  }

  /**
   * Qué aporta cada export, medido sobre la jornada del 2026-08-24 (ver
   * drizzle/0083). Ninguno es prescindible del todo y ninguno basta solo:
   * DeviceLog trae el stream más completo pero le faltan 62 lecturas que solo
   * están en el Device Report, y el STEL/TWA por lectura solo lo trae el
   * largo. Sale de lo que declara cada parser.
   */
  const aportes = Object.fromEntries([
    ['desconocido', []],
    ...lista.flatMap((p) => Object.entries(p.aportes)),
  ]) as Record<TipoExport, readonly AporteExport[]>;

  function esTipoExport(v: string | null): v is TipoExport {
    return v !== null && Object.hasOwn(aportes, v);
  }

  /**
   * Lo que un origen puede llegar a cubrir: la unión de lo que aportan sus
   * exports. A Crowcon, que es un solo CSV sin eventos ni límites, no se le
   * pide más que lecturas; pedírselo sería marcarle para siempre un hueco que
   * su consola no puede llenar.
   */
  function aportesEsperados(origen: OrigenLecturas): AporteExport[] {
    const propios = new Set(
      Object.values(parserDeOrigen(origen).aportes).flatMap((a) => a ?? []),
    );
    return ORDEN_APORTES.filter((a) => propios.has(a));
  }

  /**
   * Qué obligatorio le falta a cada equipo, por fabricante. Solo cuenta el
   * fabricante que declara `obligatorios` (hoy Blackline). Los exports que no
   * dan equipo —los pivots— no cuentan para nadie: solo traen límites. Si del
   * fabricante solo llegaron esos, falta todo sin equipo al que atribuirlo.
   */
  function faltantesPorOrigen(
    archivos: ArchivoConEquipos[],
  ): FaltantesDeOrigen[] {
    const resultado: FaltantesDeOrigen[] = [];
    for (const parser of lista) {
      const obligatorios = parser.obligatorios?.tipos;
      if (!obligatorios?.length) continue;
      const propios = archivos.filter((a) =>
        Object.hasOwn(parser.aportes, a.tipo),
      );
      if (propios.length === 0) continue;
      const conSerie = propios.filter((a) => obligatorios.includes(a.tipo));
      const equipos = [...new Set(conSerie.flatMap((a) => a.equipos))].sort();
      const faltantes =
        equipos.length === 0
          ? [{ equipo: null, faltan: [...obligatorios] }]
          : equipos
              .map((equipo) => ({
                equipo,
                faltan: obligatorios.filter(
                  (t) =>
                    !conSerie.some(
                      (a) => a.tipo === t && a.equipos.includes(equipo),
                    ),
                ),
              }))
              .filter((e) => e.faltan.length > 0);
      if (faltantes.length > 0) resultado.push({ parser, faltantes });
    }
    return resultado;
  }

  /** Nombre con el que la consola del fabricante llama a ese export. */
  function nombreExport(tipo: TipoExport): string {
    return parserDeTipo(tipo)?.obligatorios?.nombres[tipo] ?? tipo;
  }

  return {
    parsers: lista,
    porDefecto,
    aportes,
    parserPara,
    esOrigen,
    origenGuardado,
    parserDeOrigen,
    parserDeTipo,
    esTipoExport,
    aportesEsperados,
    faltantesPorOrigen,
    nombreExport,
  };
}

export type Registro = ReturnType<typeof registroDe>;

/** El registro de la aplicación. */
export const REGISTRO: Registro = registroDe(PARSERS, parserBlackline);

/** El que se usa cuando nadie más acepta el archivo y cuando no se sabe el origen. */
export const PARSER_POR_DEFECTO = REGISTRO.porDefecto;
export const APORTES = REGISTRO.aportes;
export const {
  parserPara,
  esOrigen,
  origenGuardado,
  parserDeOrigen,
  parserDeTipo,
  esTipoExport,
  aportesEsperados,
  faltantesPorOrigen,
  nombreExport,
} = REGISTRO;
