import type {
  AporteExport,
  Cobertura,
  OrigenLecturas,
  TipoExport,
} from '../analisis-datos.contrato';
import { parserBlackline } from './parsers/analisis-datos-parser-blackline';
import { REGISTRO, type Registro } from './parsers/analisis-datos-parsers';

/**
 * Qué exports faltan para dar por completa una jornada, y qué cubre lo
 * importado. Las reglas son de cada fabricante (`obligatorios` y `aportes` de
 * su parser); aquí solo se aplican. Todas aceptan otro registro para poder
 * probarlas con un fabricante inventado.
 */

/** Los tres exports de Blackline que arman el gráfico (ver `parserBlackline.obligatorios`). */
export const EXPORTS_OBLIGATORIOS_BLACKLINE: readonly TipoExport[] =
  parserBlackline.obligatorios.tipos;

type ArchivoConEquipos = { tipo: TipoExport; equipos: string[] };

/**
 * Qué obligatorio le falta a cada equipo del lote, de cualquier fabricante que
 * los declare. Un Crowcon no cuenta (es un solo CSV) y los pivots tampoco dan
 * equipo: solo traen límites. Si el lote es solo pivots, falta todo sin
 * equipo al que atribuirlo.
 */
export function faltantesObligatorios(
  archivos: ArchivoConEquipos[],
  registro: Registro = REGISTRO,
): Array<{ equipo: string | null; faltan: TipoExport[] }> {
  return registro.faltantesPorOrigen(archivos).flatMap((o) => o.faltantes);
}

/**
 * Nombre anterior de `faltantesObligatorios`, de cuando solo Blackline exigía
 * un juego de exports. Lo usan los libros de QA.
 */
export const faltantesBlackline = (archivos: ArchivoConEquipos[]) =>
  faltantesObligatorios(archivos);

/** Por qué se rechaza el lote, con lo que le falta a cada equipo; `null` si no falta nada. */
export function mensajeFaltantes(
  archivos: ArchivoConEquipos[],
  registro: Registro = REGISTRO,
): string | null {
  const porOrigen = registro.faltantesPorOrigen(archivos);
  if (porOrigen.length === 0) return null;
  const partes = porOrigen.flatMap(({ faltantes }) =>
    faltantes.map(({ equipo, faltan }) => {
      const nombres = faltan.map(registro.nombreExport).join(', ');
      return equipo
        ? `al equipo ${equipo} le falta ${nombres}`
        : `faltan ${nombres}`;
    }),
  );
  const explicaciones = porOrigen
    .map(({ parser }) => parser.obligatorios?.explicacion)
    .filter((e): e is string => !!e);
  return `No se importó nada: ${partes.join('; ')}. ${explicaciones.join(' ')}`;
}

/** Un archivo importado tal como lo ve la cobertura (una fila de `gas_importaciones`). */
export interface ArchivoImportado {
  origen: string;
  tipo: string | null;
  equipos: string[] | null;
}

/**
 * Qué aporte tiene cubierto el programa con todo lo importado y qué le falta.
 * Se mira sobre el histórico, no sobre el último lote: subir hoy el Device Log
 * y mañana el largo deja el conjunto completo igual.
 *
 * Si todo lo importado es de un mismo fabricante, se le pide lo que su consola
 * puede dar; mezclado, o sin nada, se juzga con el fabricante por defecto.
 */
export function coberturaDe(
  filas: ArchivoImportado[],
  registro: Registro = REGISTRO,
): Cobertura {
  const origenes = new Set(filas.map((f) => registro.origenGuardado(f.origen)));
  const origen: OrigenLecturas =
    origenes.size === 1 ? [...origenes][0] : registro.porDefecto.origen;
  const archivos = filas.flatMap((f) =>
    registro.esTipoExport(f.tipo)
      ? [{ tipo: f.tipo, equipos: f.equipos ?? [] }]
      : [],
  );
  const cubierto = new Set<AporteExport>();
  for (const a of archivos)
    for (const aporte of registro.aportes[a.tipo]) cubierto.add(aporte);

  const esperados = registro.aportesEsperados(origen);

  // El mismo juicio que rechaza un lote incompleto, ahora sobre lo guardado.
  // Sin esto, perder un archivo a mitad de la subida —porque el proceso se
  // cayó entre dos— dejaba la jornada sin un obligatorio y la pantalla decía
  // que estaba todo cubierto: DEF-05. `faltantesObligatorios` ya se aplica al
  // importar, pero solo contra los archivos de ese lote, y un lote que nunca
  // llegó a terminar no vuelve a pasar por ahí.
  const jornadasIncompletas = faltantesObligatorios(archivos, registro).map(
    (j) => ({
      ...j,
      nombres: j.faltan.map(registro.nombreExport),
    }),
  );

  return {
    origen,
    cubierto: esperados.filter((a) => cubierto.has(a)),
    falta: esperados.filter((a) => !cubierto.has(a)),
    jornadasIncompletas,
  };
}
