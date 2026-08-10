import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import * as schema from '../../db/schema';
import { fichaFotos, fichasMonitoreo } from '../../db/schema/monitoreo';
import { agentesMonitoreo, clientes, proyectos, sedesMineras } from '../../db/schema/proyectos';
import { personal } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { anclaNativa } from './ancla-imagen.util';
/**
 * Exporta la cadena de Ácido Sulfúrico (Neblinas Ácidas) de Cerro Verde en el
 * formato oficial del cliente. La plantilla
 * `templates/cadena-neblina-acida-cv.xlsx` se derivó celda por celda del Excel
 * emitido real
 * `27.01_NAC-01_Logistica, Contratos y Servicios_Analista Logistica - Matarani_74454.xlsx`,
 * vaciando solo las 67 celdas de dato (141 fusiones y todos los rótulos
 * intactos, fotos del trabajador purgadas: 24 KB con el logo como única
 * imagen).
 *
 * ⚠ Igual que en Arsénico, Humos Metálicos y Plomo hay **una sola plantilla**:
 * la sección A de este formato no tiene celda de "NÚMERO EQUIPO", y su bloque
 * inferior derecho solo cambia de encabezado (`AL44`) según si hay número de
 * equipo — no son dos layouts distintos como en Polvo.
 *
 * ⚠ `datosAgente` de Neblina Ácida viene **anidado** (`informacionTecnica`,
 * `resultadosEvaluacion`, `condicionesAmbientales`, `protectorRespiratorio`),
 * no plano como el de Polvo: se leen ambas formas por si un borrador viejo trae
 * la otra.
 */

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

/** Direcciones tomadas del Excel real (celda maestra de cada fusión). */
const CELDAS = {
  // A. Datos del puesto y personal evaluado
  codigoCadena: 'J4',
  superintendencia: 'C7',
  supervisor: 'I7',
  puestoSap: 'C13',
  seg: 'I13',
  nombreColaborador: 'C16',
  nRegistro: 'I16',
  fecha: 'C19',
  jornadaLaboral: 'C23',
  regimen: 'I25',
  // A. Condiciones ambientales + protector respiratorio
  temperatura: 'AV7',
  presion: 'AV10',
  humedad: 'AV12',
  clima: 'AV14',
  tipoProtector: 'AV20',
  marcaModeloProtector: 'AV22',
  filtrosUsados: 'AV24',
  // B. Información técnica
  bombaModelo: 'C31',
  numeroSerieBomba: 'F31',
  calibrador: 'N31',
  precalibracion: 'AA32',
  postcalibracion: 'AJ32',
  promedioCalibracion: 'AU36',
  metodologiaMuestreo: 'C37',
  medioMuestreo: 'F37',
  ciclon: 'N37',
  flujoEvaluacion: 'V37',
  leo: 'W39',
  periodoEvaluacion: 'C40',
  estatusOperacion: 'G40',
  estrategiaMuestreo: 'O40',
  // C. Resultados de evaluación
  horaInicio: 'C45',
  horaFin: 'D45',
  tiempoTotalTexto: 'L45',
  tiempoTotalMinCassette: 'M45',
  codigoFiltro: 'P45',
  descripcionActividades: 'U45',
  observaciones: 'AE45',
  fuentesExposicion: 'AE49',
  tituloEstadoEquipo: 'AL44',
  estadoEquipoFilas: [
    { campo: 'AL45', bueno: 'AR45', deficiente: 'AT45', detalles: 'AX45' },
    { campo: 'AL46', bueno: 'AR46', deficiente: 'AT46', detalles: 'AX46' },
    { campo: 'AL47', bueno: 'AR47', deficiente: 'AT47', detalles: 'AX47' },
    { campo: 'AL48', bueno: 'AR48', deficiente: 'AT48', detalles: 'AX48' },
  ],
  otros: 'AR49',
  comentariosAdicionales: 'AR50',
  zonasTrabajo: 'AR51',
  tiempoTotalMin: 'C53',
  volumenAire: 'K53',
  actividadMayorInfluencia: 'T53',
  fuenteExposicionAsociada: 'AD53',
  consideraciones: ['AL53', 'AL54', 'AL55', 'AL56'],
  // D. Registro fotográfico y responsables
  responsableEvaluacion: 'H66',
  supervisorResponsable: 'Z66',
  responsableRevision: 'AQ66',
} as const;

/**
 * Pies de foto que trae la plantilla dibujados (con su recuadro). Son
 * exactamente los dos que usa la cadena real. Cuando la ficha no trae 2 fotos
 * de ambiente se reconstruyen para que queden bajo cada foto — ver
 * `reconstruirPiesDeFoto`.
 */
const PIES_PLANTILLA = ['Q63:W63', 'AG63:AO63'];

const IMAGENES = {
  /**
   * "REGISTRO FOTOGRÁFICO" de la sección A: un único merge `Y9:AG25`
   * (0-indexado col 24..32, `br` exclusivo 33). Con una sola foto ocupa el
   * recuadro entero — así sale el Excel real del cliente.
   *
   * Con dos se parte **por ancho visible**, no por número de columnas: AA está
   * oculta (0 pt) y AE mide 157.5 pt ella sola, así que el corte parejo de los
   * 290.3 pt de la caja cae dentro de AE, en `30.383`.
   *
   * ⚠ Los puntos son los del motor de render: `(floor(width*7)+5)*0.75`, la
   * fórmula real de Excel, con las columnas ocultas contadas como cero.
   *
   * ⚠ Las anclas fraccionarias **solo** caen donde dicen si se escriben con
   * `anclaNativa()` (ver `ancla-imagen.util.ts`): pasarlas crudas a
   * `ws.addImage` las guarda en una unidad interna de ExcelJS que el .xlsx
   * interpreta como EMU, y el corte sale ~32/68 en vez de mitad y mitad.
   */
  registroFotografico: {
    una: { tl: { col: 24, row: 8 }, br: { col: 33, row: 25 } } as Ancla,
    dos: [
      { tl: { col: 24, row: 8 }, br: { col: 30.383, row: 25 } },
      { tl: { col: 30.383, row: 8 }, br: { col: 33, row: 25 } },
    ] as [Ancla, Ancla],
  },
  /** Merges `AC35:AH40` y `AK35:AR40`, los dos recuadros bajo TASA DE FLUJO. */
  precalibracion: { tl: { col: 28, row: 34 }, br: { col: 34, row: 40 } } as Ancla,
  postcalibracion: { tl: { col: 36, row: 34 }, br: { col: 44, row: 40 } } as Ancla,
};

/**
 * Bloque D. La fila de las fotos es la **61** (0-indexado 60, `br` exclusivo
 * 61): es la única alta de la zona (216 pt) entre la banda de la 60 (23.45 pt)
 * y la 62 (9.75 pt). Apuntar a una vecina dejaría las fotos como tiras finas.
 *
 * A diferencia de Polvo/Arsénico/Plomo, **este formato sí tiene pie de foto**:
 * la fila 63 trae dos recuadros dibujados (`Q63:W63` y `AG63:AO63`) alineados
 * con los dos huecos de imagen del Excel real (`Q61:W61` y `AG61:AO61`).
 *
 * El cliente pidió admitir de 1 a 4 fotos, repartidas parejo y centradas cuando
 * hay una sola. Los repartos de 1, 3 y 4 se calcularon sobre el ancho visible
 * de la banda C..AX (1533.0 pt, columnas ocultas en cero), con cajas del mismo
 * tamaño que las del cliente (224 pt) para no deformar las fotos — se estiran
 * al rectángulo del ancla, así que cambiarles la proporción las achata.
 *
 * **El reparto de 2 es el del propio Excel emitido**, no el calculado: las dos
 * cajas del cliente caen en 404.3..628.5 y 973.5..1197.0, no en los tercios
 * teóricos, y sus pies ya vienen dibujados ahí.
 */
const AMBIENTE: Record<number, { ancla: Ancla; pie: string }[]> = {
  1: [{ ancla: { tl: { col: 23.53, row: 60 }, br: { col: 30.683, row: 61 } }, pie: 'Y63:AE63' }],
  2: [
    { ancla: { tl: { col: 16, row: 60 }, br: { col: 23, row: 61 } }, pie: PIES_PLANTILLA[0] },
    { ancla: { tl: { col: 32, row: 60 }, br: { col: 41, row: 61 } }, pie: PIES_PLANTILLA[1] },
  ],
  3: [
    { ancla: { tl: { col: 4.503, row: 60 }, br: { col: 12.862, row: 61 } }, pie: 'F63:M63' },
    { ancla: { tl: { col: 23.53, row: 60 }, br: { col: 30.683, row: 61 } }, pie: 'Y63:AE63' },
    { ancla: { tl: { col: 40.547, row: 60 }, br: { col: 49.067, row: 61 } }, pie: 'AP63:AW63' },
  ],
  4: [
    { ancla: { tl: { col: 2.781, row: 60 }, br: { col: 11.879, row: 61 } }, pie: 'D63:L63' },
    { ancla: { tl: { col: 16.877, row: 60 }, br: { col: 24.056, row: 61 } }, pie: 'R63:X63' },
    { ancla: { tl: { col: 30.477, row: 60 }, br: { col: 38.199, row: 61 } }, pie: 'AE63:AL63' },
    { ancla: { tl: { col: 41.72, row: 60 }, br: { col: 49.482, row: 61 } }, pie: 'AQ63:AW63' },
  ],
};

const MAX_FOTOS_AMBIENTE = 4;
const PLANTILLA = 'cadena-neblina-acida-cv.xlsx';

function columnasDelRango(rango: string): { fila: number; desde: number; hasta: number } {
  const [a, b] = rango.split(':');
  const parse = (addr: string) => {
    const m = addr.match(/^([A-Z]+)(\d+)$/);
    if (!m) throw new Error(`Rango inválido: ${rango}`);
    let c = 0;
    for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
    return { c, r: Number(m[2]) };
  };
  const A = parse(a);
  const B = parse(b);
  return { fila: A.r, desde: A.c, hasta: B.c };
}

@Injectable()
export class NeblinaAcidaExportService {
  private readonly logger = new Logger(NeblinaAcidaExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(
        `No se encontró la plantilla Excel de Neblina Ácida (${PLANTILLA}).`,
      );
    }
    return encontrada;
  }

  private async obtenerDatos(fichaId: string) {
    const [row] = await this.db
      .select({
        ficha: fichasMonitoreo,
        proyectoNombre: proyectos.nombre,
        clienteRazonSocial: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
        agenteNombre: agentesMonitoreo.nombre,
        codSap: personal.codSap,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .leftJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .innerJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
      .leftJoin(personal, eq(fichasMonitoreo.personalId, personal.id))
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!row) throw new NotFoundException('Ficha no encontrada.');

    // El orden importa: los huecos de ambiente se llenan por posición, así que
    // sin ORDER BY la misma ficha podría exportar las fotos en distinto hueco.
    const fotos = await this.db
      .select({
        fotoUrl: fichaFotos.fotoUrl,
        fotoNombre: fichaFotos.fotoNombre,
        orden: fichaFotos.orden,
      })
      .from(fichaFotos)
      .where(eq(fichaFotos.fichaId, fichaId))
      .orderBy(fichaFotos.orden, fichaFotos.createdAt);

    return { ...row, fotos };
  }

  /**
   * `2026-01-27` -> `27/01/2026`. En este formato la fecha (`C19`) es una celda
   * de TEXTO, no una celda de fecha con `numFmt` como la de Plomo: el Excel
   * real la guarda como cadena.
   */
  private fechaTexto(v: unknown): string {
    const s = String(v ?? '').slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
  }

  private hhmm(v: unknown): string {
    const s = String(v ?? '');
    return /^\d{2}:\d{2}/.test(s) ? s.slice(0, 5) : s;
  }

  /** "510" (minutos) -> "08:30", igual que el Excel real. */
  private fmtDuracion(minutos: number | null): string {
    if (minutos == null || Number.isNaN(minutos)) return '';
    const h = Math.floor(minutos / 60);
    const m = Math.round(minutos % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  private calcularMinutos(horaInicio: string, horaFin: string): number | null {
    if (!/^\d{2}:\d{2}/.test(horaInicio) || !/^\d{2}:\d{2}/.test(horaFin)) return null;
    const [hi, mi] = horaInicio.slice(0, 5).split(':').map(Number);
    const [hf, mf] = horaFin.slice(0, 5).split(':').map(Number);
    const total = hf * 60 + mf - (hi * 60 + mi);
    return total > 0 ? total : null;
  }

  async generarExcel(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.construirWorkbook(fichaId);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return { buffer, nombreArchivo: `${nombreBase}.xlsx` };
  }

  async construirWorkbook(
    fichaId: string,
  ): Promise<{ wb: ExcelJS.Workbook; nombreBase: string; operaEquipo: boolean }> {
    const d = await this.obtenerDatos(fichaId);
    const f = d.ficha;
    const da = (f.datosAgente ?? {}) as Record<string, any>;

    // Shape anidado de Neblina Ácida, con la forma plana (estilo Polvo) de respaldo.
    const obj = (v: unknown): Record<string, any> =>
      v && typeof v === 'object' ? (v as Record<string, any>) : {};
    const condiciones = obj(da.condicionesAmbientales);
    const protector = obj(da.protectorRespiratorio);
    const tecnica = obj(da.informacionTecnica);
    const resultados = obj(da.resultadosEvaluacion);
    /** Primer valor no vacío entre el shape anidado y el plano. */
    const dato = (clave: string, ...contenedores: Record<string, any>[]): unknown => {
      for (const c of [...contenedores, da]) {
        const v = c?.[clave];
        if (v !== undefined && v !== null && v !== '') return v;
      }
      return undefined;
    };

    const operaEquipo = !!String(da.numeroEquipo ?? '').trim();

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(this.plantillaPath());
    const ws = wb.worksheets[0];

    const set = (addr: string | null, valor: unknown) => {
      if (!addr) return;
      if (valor === null || valor === undefined || valor === '') return;
      ws.getCell(addr).value = valor as ExcelJS.CellValue;
    };
    const num = (v: unknown): number | string => {
      if (v === null || v === undefined || v === '') return '';
      const n = Number(v);
      return Number.isNaN(n) ? String(v) : n;
    };

    // ── A. Datos del puesto y personal evaluado ────────────────────────────
    // El código de cadena sale SIEMPRE de la ficha, nunca de datosAgente.
    set(CELDAS.codigoCadena, f.codigoCadena);
    set(CELDAS.superintendencia, dato('superintendencia'));
    set(CELDAS.supervisor, dato('supervisor'));
    set(CELDAS.puestoSap, f.puestoEvaluado);
    set(CELDAS.seg, dato('seg'));
    set(CELDAS.nombreColaborador, f.nombreEvaluado);
    set(CELDAS.nRegistro, num(d.codSap)); // en el Excel real es celda numérica
    set(CELDAS.fecha, this.fechaTexto(f.fechaCampo));
    set(CELDAS.jornadaLaboral, dato('jornadaLaboral'));
    set(CELDAS.regimen, dato('regimen'));

    // Las tres llevan la unidad dentro del texto, tal como las escribe el
    // cliente en esta cadena: "26 °C", "1015.9 hPa", "65 %" — con espacio en
    // las tres (ojo: el formato de Plomo las escribe distinto, "21°C" sin
    // espacio y la humedad como celda numérica con formato `0%`).
    const temperatura = dato('temperatura', condiciones);
    const presion = dato('presion', condiciones);
    const humedad = dato('humedad', condiciones);
    set(CELDAS.temperatura, temperatura != null ? `${temperatura} °C` : null);
    set(CELDAS.presion, presion != null ? `${presion} hPa` : null);
    set(CELDAS.humedad, humedad != null ? `${humedad} %` : null);
    set(CELDAS.clima, dato('clima', condiciones));
    set(CELDAS.tipoProtector, dato('tipo', protector));
    set(CELDAS.marcaModeloProtector, dato('marcaModelo', protector));
    set(CELDAS.filtrosUsados, dato('filtrosUsados', protector));

    // ── B. Información técnica ──────────────────────────────────────────────
    set(CELDAS.bombaModelo, dato('bombaModelo', tecnica));
    // En el Excel real es celda NUMÉRICA (86337), no texto.
    set(CELDAS.numeroSerieBomba, num(dato('numeroSerieBomba', tecnica)));
    set(CELDAS.calibrador, dato('calibrador', tecnica));
    const pre = num(dato('precalibracion', tecnica));
    const post = num(dato('postcalibracion', tecnica));
    set(CELDAS.precalibracion, pre);
    set(CELDAS.postcalibracion, post);
    // `AU36` es el promedio de pre/post en el Excel real
    // (1.999 + 1.9497 -> 1.97435): se calcula, no se pide.
    const promedio = num(dato('promedioCalibracion', tecnica));
    const promedioCalculado =
      typeof pre === 'number' && typeof post === 'number'
        ? Math.round(((pre + post) / 2) * 100000) / 100000
        : typeof promedio === 'number'
          ? promedio
          : null;
    set(CELDAS.promedioCalibracion, promedioCalculado);
    set(CELDAS.metodologiaMuestreo, dato('metodologiaMuestreo', tecnica));
    set(CELDAS.medioMuestreo, dato('medioMuestreo', tecnica));
    set(CELDAS.ciclon, dato('ciclon', tecnica));
    // En el Excel real esta celda es TEXTO ("2"), no numérica.
    const flujo = dato('flujoEvaluacion', tecnica);
    set(CELDAS.flujoEvaluacion, flujo != null ? String(flujo) : null);
    // `W39` no es un número: es el bloque de límites recalculados de los 6
    // ácidos que trae el formato oficial (ver `LEO_12_HORAS` en la pantalla).
    set(CELDAS.leo, dato('leo', tecnica));
    set(CELDAS.periodoEvaluacion, dato('periodoEvaluacion', tecnica));
    set(CELDAS.estatusOperacion, dato('estatusOperacion', tecnica));
    set(CELDAS.estrategiaMuestreo, dato('estrategiaMuestreo', tecnica));

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const muestreoRaw = dato('muestreo', resultados);
    const muestreo: any[] = Array.isArray(muestreoRaw) ? muestreoRaw : [];
    const primera = muestreo[0];
    if (primera) {
      // Horas como TEXTO ("06:07"), que es como las guarda el Excel real de
      // este agente — no como valor de hora con `numFmt` (ese es Plomo).
      set(CELDAS.horaInicio, this.hhmm(primera.horaInicio));
      set(CELDAS.horaFin, this.hhmm(primera.horaFin));
      const minutos =
        typeof primera.tiempoTotalMin === 'number'
          ? primera.tiempoTotalMin
          : this.calcularMinutos(primera.horaInicio, primera.horaFin);
      set(CELDAS.tiempoTotalTexto, this.fmtDuracion(minutos));
      set(CELDAS.tiempoTotalMinCassette, minutos);
      set(CELDAS.codigoFiltro, primera.codigoFiltro);
      set(CELDAS.descripcionActividades, primera.descripcionActividades);
      set(CELDAS.observaciones, primera.observaciones);
    }
    if (muestreo.length > 1) {
      this.logger.warn(
        `La ficha ${fichaId} tiene ${muestreo.length} cassettes y el formato de ` +
          `Neblina Ácida solo tiene una fila de muestreo: se exportó el primero.`,
      );
    }
    set(CELDAS.fuentesExposicion, dato('fuentesExposicion', resultados));

    // Mismo criterio que Dosimetría/Arsénico/Plomo: el encabezado se deriva de
    // `numeroEquipo`, no de un flag aparte, para no depender de que el front lo
    // calculara bien.
    ws.getCell(CELDAS.tituloEstadoEquipo).value = operaEquipo
      ? 'ESTADO DEL EQUIPO LINEA AMARILLA O PESADO'
      : 'VERIFICACIÓN DE CONTROLES IMPLEMENTADOS';

    const estadosRaw = dato('estadoEquipo', resultados);
    const estados: any[] = Array.isArray(estadosRaw) ? estadosRaw : [];
    CELDAS.estadoEquipoFilas.forEach((fila, i) => {
      const e = estados[i];
      if (!e) return;
      // Las tres casillas que no llevan dato salen con "-", no en blanco: es
      // como rellena el cliente su formato (las 4 filas del Excel real salen
      // con "-" en el control, en BUENO y en DEFICIENTE cuando no hay ningún
      // control que evaluar, y "No Aplica" en detalles).
      set(fila.campo, e.campo || '-');
      set(fila.bueno, e.bueno ? 'X' : '-');
      set(fila.deficiente, e.deficiente ? 'X' : '-');
      set(fila.detalles, e.detalles);
    });
    set(CELDAS.otros, dato('otrosEquipo', resultados));
    set(CELDAS.comentariosAdicionales, dato('comentariosAdicionales', resultados));
    set(CELDAS.zonasTrabajo, dato('zonasTrabajo', resultados));

    const tiempoTotal = num(dato('tiempoTotalMin', resultados));
    set(CELDAS.tiempoTotalMin, tiempoTotal);
    // En el Excel real el volumen es minutos × promedio de calibración
    // (510 × 1.97435 = 1006.9185), no minutos × flujo nominal.
    const volumen = num(dato('volumenAire', resultados));
    const volumenCalculado =
      typeof tiempoTotal === 'number' && promedioCalculado != null
        ? Math.round(tiempoTotal * promedioCalculado * 10000) / 10000
        : typeof volumen === 'number'
          ? volumen
          : null;
    set(CELDAS.volumenAire, volumenCalculado);
    set(CELDAS.actividadMayorInfluencia, dato('actividadMayorInfluencia', resultados));
    set(CELDAS.fuenteExposicionAsociada, dato('fuenteExposicionAsociada', resultados));
    const considRaw = dato('consideracionesAdicionales', resultados);
    const consideraciones: string[] = Array.isArray(considRaw) ? considRaw : [];
    CELDAS.consideraciones.forEach((addr, i) => set(addr, consideraciones[i]));

    // ── D. Responsables ─────────────────────────────────────────────────────
    set(CELDAS.responsableEvaluacion, dato('responsableEvaluacion'));
    set(CELDAS.supervisorResponsable, dato('supervisorResponsable'));
    set(CELDAS.responsableRevision, dato('responsableRevision'));

    // ── Imágenes ─────────────────────────────────────────────────────────────
    this.insertarImagenes(wb, ws, d.fotos);

    const nombreBase = (f.codigoCadena || `neblina-acida-${fichaId}`).replace(
      /[\\/:*?"<>|]/g,
      '_',
    );
    return { wb, nombreBase, operaEquipo };
  }

  private insertarImagenes(
    wb: ExcelJS.Workbook,
    ws: ExcelJS.Worksheet,
    fotos: { fotoUrl: string; fotoNombre: string | null; orden: number | null }[],
  ) {
    const agregar = (ruta: string, ancla: Ancla) => {
      const abs = join(process.cwd(), ruta.replace(/^[/\\]/, ''));
      if (!existsSync(abs)) {
        this.logger.warn(`Foto no encontrada en disco: ${abs}`);
        return false;
      }
      const ext = abs.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
      const imageId = wb.addImage({ buffer: readFileSync(abs) as any, extension: ext });
      ws.addImage(imageId, anclaNativa(ws, ancla) as any);
      return true;
    };

    const usadas = new Set<number>();

    // Registro fotográfico de la sección A: una o dos fotos del puesto. Con una
    // sola ocupa todo el recuadro; con dos, se reparten. Lo decide cuántas trae
    // la ficha, no el layout.
    const indicesPuesto: number[] = [];
    for (const nombre of ['Fotografía 1', 'Fotografía 2']) {
      const idx = fotos.findIndex((ft, i) => !indicesPuesto.includes(i) && ft.fotoNombre === nombre);
      if (idx >= 0) indicesPuesto.push(idx);
    }
    const anclasPuesto: Ancla[] =
      indicesPuesto.length >= 2
        ? IMAGENES.registroFotografico.dos
        : [IMAGENES.registroFotografico.una];
    indicesPuesto.forEach((idx, i) => {
      const ancla = anclasPuesto[i];
      if (ancla && agregar(fotos[idx].fotoUrl, ancla)) usadas.add(idx);
    });

    // `neblina-acida/page.tsx` etiqueta estas dos SIN espacio en
    // "postcalibración" (Dosimetría usa "Foto de post calibración", con
    // espacio). Se aceptan las dos variantes para no depender de esa
    // divergencia entre pantallas.
    const nombresFijos: [string[], Ancla][] = [
      [['Foto de precalibración', 'Foto de pre calibración'], IMAGENES.precalibracion],
      [['Foto de postcalibración', 'Foto de post calibración'], IMAGENES.postcalibracion],
    ];
    for (const [nombres, ancla] of nombresFijos) {
      const idx = fotos.findIndex((ft, i) => !usadas.has(i) && nombres.includes(ft.fotoNombre ?? ''));
      if (idx >= 0 && agregar(fotos[idx].fotoUrl, ancla)) usadas.add(idx);
    }

    // ── Bloque D: de 1 a 4 fotos de ambiente, repartidas parejo ──────────────
    const restantes = fotos.filter((_, i) => !usadas.has(i));
    const cuantas = Math.min(restantes.length, MAX_FOTOS_AMBIENTE);
    if (cuantas > 0) {
      const huecos = AMBIENTE[cuantas];
      this.reconstruirPiesDeFoto(
        ws,
        huecos.map((h) => h.pie),
      );
      huecos.forEach((hueco, i) => {
        const ft = restantes[i];
        if (!ft) return;
        agregar(ft.fotoUrl, hueco.ancla);
        // El pie es la descripción que escribió el monitorista; los nombres
        // genéricos ("Registro fotográfico 3") no aportan nada en la cadena.
        const nombre = ft.fotoNombre ?? '';
        if (nombre && !/^Registro fotográfico \d+$/.test(nombre)) {
          ws.getCell(hueco.pie.split(':')[0]).value = nombre;
        }
      });
    }
    if (restantes.length > MAX_FOTOS_AMBIENTE) {
      const sobran = restantes
        .slice(MAX_FOTOS_AMBIENTE)
        .map((ft) => ft.fotoNombre ?? '(sin nombre)');
      this.logger.warn(
        `La ficha tiene ${restantes.length} fotos de ambiente y el formato admite ` +
          `${MAX_FOTOS_AMBIENTE}. No se exportaron: ${sobran.join(', ')}`,
      );
    }
  }

  /**
   * Deja la fila 63 con exactamente los recuadros de pie de foto que pidan los
   * huecos usados. Si son los dos que ya trae la plantilla (el caso de 2 fotos,
   * el del Excel real) no toca nada. Si no, deshace esos dos y dibuja los
   * nuevos con el mismo estilo, para que cada pie quede debajo de su foto.
   *
   * ⚠ El borde va en TODAS las celdas del rango, no solo en la maestra: el
   * motor de PDF dibuja el perímetro de una fusión tomando el estilo de las
   * celdas de cada lado (ver `dibujarBordes` en `hoja-excel-pdf.service.ts`).
   */
  private reconstruirPiesDeFoto(ws: ExcelJS.Worksheet, rangos: string[]) {
    const iguales =
      rangos.length === PIES_PLANTILLA.length &&
      rangos.every((r, i) => r === PIES_PLANTILLA[i]);
    if (iguales) return;

    const modelo = ws.getCell(PIES_PLANTILLA[0].split(':')[0]);
    const estilo = {
      border: modelo.border,
      alignment: modelo.alignment,
      font: modelo.font,
    };

    for (const rango of PIES_PLANTILLA) {
      const { fila, desde, hasta } = columnasDelRango(rango);
      ws.unMergeCells(rango);
      for (let c = desde; c <= hasta; c++) {
        const cell = ws.getCell(fila, c);
        cell.value = null;
        cell.border = {};
      }
    }

    for (const rango of rangos) {
      const { fila, desde, hasta } = columnasDelRango(rango);
      ws.mergeCells(rango);
      for (let c = desde; c <= hasta; c++) {
        const cell = ws.getCell(fila, c);
        cell.border = {
          top: estilo.border?.top,
          bottom: estilo.border?.bottom,
          left: c === desde ? estilo.border?.left : undefined,
          right: c === hasta ? estilo.border?.right : undefined,
        };
      }
      const maestra = ws.getCell(fila, desde);
      maestra.alignment = estilo.alignment;
      maestra.font = estilo.font;
    }
  }
}
