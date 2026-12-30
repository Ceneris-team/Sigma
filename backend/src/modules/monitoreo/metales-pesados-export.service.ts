import { nombreAgenteDeFicha } from '../agentes/definicion-ficha.sql';
import { optionalUploadPath } from '../../common/upload-path';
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
 * Exporta la cadena de Metales Pesados con plantilla Excel en el formato oficial del
 * cliente. La plantilla `templates/cadena-metales-pesados-plantilla.xlsx` se derivó del
 * Excel emitido real
 * `23.04_MT.A-01_C1 Produccion Segura_Patio Concentrado C1_01.xlsx`, vaciando
 * solo las 62 celdas de dato (114 fusiones y todos los rótulos intactos, fotos
 * del trabajador purgadas: 24 KB con el logo como única imagen).
 *
 * ## ⚠ Este layout NO es el de sus cinco hermanos
 *
 * Polvo, Arsénico, Humos Metálicos, Plomo y Neblina Ácida comparten servicio de
 * guardado con este agente, pero **no formato**: los suyos son A4 vertical de
 * ~40-45 columnas y evalúan exposición personal. Metales Pesados es una hoja
 * **A4 apaisada de 19 columnas × 45 filas** (`printArea A1:S45`) pensada para
 * **monitoreo de área**: en el Excel real NOMBRE DEL COLABORADOR, N° REGISTRO y
 * RÉGIMEN dicen "No aplica", el PUESTO DE TRABAJO es el área evaluada
 * ("Patio Concentrado C1"), el SEG es el punto dentro de ella ("Costado de zona
 * de descarga") y la columna de resultados se titula "Descripción del área".
 *
 * La ficha admite las dos formas (con y sin colaborador, ver
 * `AGENTES_CV_CADENA_DE_AREA` en `monitoreo-polvo.service.ts`); cuando no hay
 * trabajador, los tres campos personales salen con "No aplica", que es como
 * rellena el cliente su propio formato.
 *
 * ⚠ `datosAgente` de Metales Pesados viene **anidado** (`informacionTecnica`,
 * `resultadosEvaluacion`, `condicionesAmbientales`, `protectorRespiratorio`),
 * no plano como el de Polvo: se leen ambas formas por si un borrador viejo trae
 * la otra.
 */

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

/** Direcciones tomadas del Excel real (celda maestra de cada fusión). */
const CELDAS = {
  // Cabecera
  codigoCadena: 'D3',
  // A. Datos del puesto y personal evaluado
  superintendencia: 'A6',
  supervisor: 'D6',
  puestoSap: 'A8',
  seg: 'D8',
  nombreColaborador: 'A10',
  nRegistro: 'D10',
  fecha: 'A12',
  jornadaLaboral: 'A14',
  regimen: 'D15',
  // A. Condiciones ambientales + protector respiratorio
  temperatura: 'S6',
  presion: 'S7',
  humedad: 'S8',
  clima: 'S9',
  tipoProtector: 'S13',
  marcaModeloProtector: 'S14',
  filtrosUsados: 'S15',
  // B. Información técnica
  bombaModelo: 'A19',
  numeroSerieBomba: 'C19',
  calibrador: 'E19',
  precalibracion: 'J19',
  postcalibracion: 'N19',
  promedioCalibracion: 'S22',
  metodologiaMuestreo: 'A21',
  medioMuestreo: 'C21',
  ciclon: 'E21',
  flujoEvaluacion: 'G21',
  leo: 'G24',
  periodoEvaluacion: 'A25',
  estatusOperacion: 'C25',
  estrategiaMuestreo: 'E25',
  // C. Resultados de evaluación
  horaInicio: 'A28',
  horaFin: 'B28',
  tiempoTotalHora: 'D28',
  tiempoTotalMinCassette: 'E28',
  codigoFiltro: 'F28',
  descripcionArea: 'G28',
  observaciones: 'M28',
  fuentesExposicion: 'M32',
  tituloEstadoEquipo: 'N27',
  estadoEquipoFilas: [
    { campo: 'N28', bueno: 'Q28', deficiente: 'R28', detalles: 'S28' },
    { campo: 'N29', bueno: 'Q29', deficiente: 'R29', detalles: 'S29' },
    { campo: 'N30', bueno: 'Q30', deficiente: 'R30', detalles: 'S30' },
    { campo: 'N31', bueno: 'Q31', deficiente: 'R31', detalles: 'S31' },
  ],
  otros: 'O32',
  comentariosAdicionales: 'Q33',
  zonasTrabajo: 'Q34',
  tiempoTotalMin: 'A36',
  volumenAire: 'D36',
  actividadMayorInfluencia: 'G36',
  fuenteExposicionAsociada: 'L36',
  consideraciones: ['N36', 'N37', 'N38', 'N39'],
  // D. Registro fotográfico y responsables
  pieRegistroFotografico: 'A42',
  responsableEvaluacion: 'C44',
  supervisorResponsable: 'H44',
  responsableRevision: 'M44',
} as const;

/** El formato nunca deja estos tres en blanco: sin colaborador van con "No aplica". */
const NO_APLICA = 'No aplica';

const IMAGENES = {
  /**
   * "REGISTRO FOTOGRÁFICO" de la sección A: un único merge `G6:O15`
   * (0-indexado col 6..14, `br` exclusivo 15; filas 5..14, `br` exclusivo 15).
   * Con una sola foto ocupa el recuadro entero; con dos se parte **por ancho
   * visible** (G..O mide 789.75 pt, la mitad cae dentro de la M, en `11.189`),
   * no por número de columnas.
   */
  registroFotografico: {
    una: { tl: { col: 6, row: 5 }, br: { col: 15, row: 15 } } as Ancla,
    dos: [
      { tl: { col: 6, row: 5 }, br: { col: 11.189, row: 15 } },
      { tl: { col: 11.189, row: 5 }, br: { col: 15, row: 15 } },
    ] as [Ancla, Ancla],
  },
  /** Merges `J20:M25` y `N20:R25`, los dos recuadros bajo TASA DE FLUJO. */
  precalibracion: { tl: { col: 9, row: 19 }, br: { col: 13, row: 25 } } as Ancla,
  postcalibracion: { tl: { col: 13, row: 19 }, br: { col: 18, row: 25 } } as Ancla,
};

/**
 * Bloque D ("REGISTRO FOTOGRÁFICO - AMBIENTE DE TRABAJO"). La fila de las fotos
 * es la **41** (0-indexado 40, `br` exclusivo 41): es la única alta de la zona
 * (246 pt) entre la banda de la 40 (15 pt) y la 42 (15 pt). Apuntar a una
 * vecina dejaría las fotos como tiras finas sobre un texto.
 *
 * **El reparto de 3 es el del propio Excel emitido**, no uno calculado: las tres
 * cajas del cliente caen en 301.5..642.8, 666.5..1180.5 y 1180.5..1510.2 pt, que
 * ni siquiera son del mismo ancho. Los repartos de 1, 2 y 4 se calcularon sobre
 * esa misma banda (301.5..1510.2 pt, columnas ocultas contadas en cero), con
 * cajas de 420 pt para 1 y 2 — parecido al promedio de las del cliente, porque
 * las imágenes se estiran al rectángulo del ancla y cambiarles la proporción las
 * achata.
 *
 * ⚠ Las anclas fraccionarias solo caen donde dicen si se escriben con
 * `anclaNativa()` (ver `ancla-imagen.util.ts`).
 *
 * Este layout **no tiene pie por foto**: debajo hay un único merge a todo lo
 * ancho (`A42:S42`), que en el Excel real es la fórmula `=Q34`, o sea la ZONA DE
 * TRÁNSITO. Por eso la leyenda se escribe una sola vez, con ese valor, y no con
 * el nombre de cada foto.
 */
const AMBIENTE: Record<number, Ancla[]> = {
  1: [{ tl: { col: 8.731, row: 40 }, br: { col: 12.651, row: 41 } }],
  2: [
    { tl: { col: 4.976, row: 40 }, br: { col: 10.663, row: 41 } },
    { tl: { col: 11.056, row: 40 }, br: { col: 15.18, row: 41 } },
  ],
  3: [
    { tl: { col: 3, row: 40 }, br: { col: 7.625, row: 41 } },
    { tl: { col: 8.119, row: 40 }, br: { col: 13, row: 41 } },
    { tl: { col: 13, row: 40 }, br: { col: 17.243, row: 41 } },
  ],
  4: [
    { tl: { col: 3.125, row: 40 }, br: { col: 6.791, row: 41 } },
    { tl: { col: 6.957, row: 40 }, br: { col: 10.794, row: 41 } },
    { tl: { col: 10.907, row: 40 }, br: { col: 13.435, row: 41 } },
    { tl: { col: 13.677, row: 40 }, br: { col: 17.172, row: 41 } },
  ],
};

const MAX_FOTOS_AMBIENTE = 4;
const PLANTILLA = 'cadena-metales-pesados-plantilla.xlsx';

@Injectable()
export class MetalesPesadosExportService {
  private readonly logger = new Logger(MetalesPesadosExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(
        `No se encontró la plantilla Excel de Metales Pesados (${PLANTILLA}).`,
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
        agenteNombre: nombreAgenteDeFicha,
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
   * `2026-04-23` -> Date. En este formato `A12` es una celda de FECHA real, con
   * `numFmt: 'mm-dd-yy'` propio: escribir un string la dejaría alineada a la
   * izquierda y sin formato (mismo criterio que Plomo).
   */
  private fechaExcel(v: unknown): Date | string | null {
    const s = String(v ?? '').slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return s || null;
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  }

  /**
   * "08:00" -> Date con la epoch de Excel. El Excel real guarda las horas de
   * inicio/fin (y la duración de `D28`) como valor de hora con `numFmt: 'h:mm'`,
   * no como texto.
   */
  private horaExcel(v: unknown): Date | string | null {
    const s = String(v ?? '');
    const m = s.match(/^(\d{2}):(\d{2})/);
    if (!m) return s || null;
    return new Date(Date.UTC(1899, 11, 30, Number(m[1]), Number(m[2]), 0));
  }

  /** Minutos -> Date con la epoch de Excel, para las celdas `h:mm` de duración. */
  private duracionExcel(minutos: number | null): Date | null {
    if (minutos == null || Number.isNaN(minutos)) return null;
    return new Date(Date.UTC(1899, 11, 30, Math.floor(minutos / 60), Math.round(minutos % 60), 0));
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

    // Shape anidado de Metales Pesados, con la forma plana (estilo Polvo) de respaldo.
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

    // ── Cabecera ─────────────────────────────────────────────────────────────
    // El código de cadena sale SIEMPRE de la ficha, nunca de datosAgente.
    set(CELDAS.codigoCadena, f.codigoCadena);

    // ── A. Datos del puesto y personal evaluado ──────────────────────────────
    set(CELDAS.superintendencia, dato('superintendencia'));
    set(CELDAS.supervisor, dato('supervisor'));
    set(CELDAS.puestoSap, f.puestoEvaluado);
    set(CELDAS.seg, dato('seg'));
    // Cadena de área: el formato oficial escribe "No aplica", no lo deja en blanco.
    set(CELDAS.nombreColaborador, f.nombreEvaluado || NO_APLICA);
    set(CELDAS.nRegistro, d.codSap ? num(d.codSap) : NO_APLICA);
    set(CELDAS.fecha, this.fechaExcel(f.fechaCampo));
    set(CELDAS.jornadaLaboral, dato('jornadaLaboral'));
    set(CELDAS.regimen, dato('regimen') ?? NO_APLICA);

    // Las tres son celdas NUMÉRICAS con la unidad en el `numFmt` de la plantilla
    // (`## °C`, `#.# "hPa"`, `0%`), no texto — al revés que Neblina Ácida, que
    // las escribe con la unidad dentro de la cadena.
    set(CELDAS.temperatura, num(dato('temperatura', condiciones)));
    set(CELDAS.presion, num(dato('presion', condiciones)));
    // ⚠ `0%` multiplica por 100 al mostrar: el 42 del formulario se guarda 0.42,
    // que es exactamente lo que trae el Excel real del cliente.
    const humedad = num(dato('humedad', condiciones));
    set(CELDAS.humedad, typeof humedad === 'number' ? humedad / 100 : humedad);
    set(CELDAS.clima, dato('clima', condiciones));
    set(CELDAS.tipoProtector, dato('tipo', protector));
    set(CELDAS.marcaModeloProtector, dato('marcaModelo', protector));
    set(CELDAS.filtrosUsados, dato('filtrosUsados', protector));

    // ── B. Información técnica ───────────────────────────────────────────────
    set(CELDAS.bombaModelo, dato('bombaModelo', tecnica));
    // En el Excel real es celda NUMÉRICA (99251), no texto.
    set(CELDAS.numeroSerieBomba, num(dato('numeroSerieBomba', tecnica)));
    set(CELDAS.calibrador, dato('calibrador', tecnica));
    const pre = num(dato('precalibracion', tecnica));
    const post = num(dato('postcalibracion', tecnica));
    set(CELDAS.precalibracion, pre);
    set(CELDAS.postcalibracion, post);
    // `S22` es el promedio de pre/post en el Excel real (fórmula `=(J19+N19)/2`,
    // 2.005 + 2.007 -> 2.006): se calcula, no se pide al monitorista.
    const promedioCalculado =
      typeof pre === 'number' && typeof post === 'number'
        ? Math.round(((pre + post) / 2) * 100000) / 100000
        : null;
    set(CELDAS.promedioCalibracion, promedioCalculado);
    set(CELDAS.metodologiaMuestreo, dato('metodologiaMuestreo', tecnica));
    set(CELDAS.medioMuestreo, dato('medioMuestreo', tecnica));
    set(CELDAS.ciclon, dato('ciclon', tecnica));
    // En el Excel real esta celda es NUMÉRICA (2), no texto.
    set(CELDAS.flujoEvaluacion, num(dato('flujoEvaluacion', tecnica)));
    // `G24` no es un número en la cadena real: dice "Según analito." — el límite
    // depende del metal que reporte el laboratorio. Se escribe lo que haya.
    set(CELDAS.leo, dato('leo', tecnica));
    set(CELDAS.periodoEvaluacion, dato('periodoEvaluacion', tecnica));
    set(CELDAS.estatusOperacion, dato('estatusOperacion', tecnica));
    set(CELDAS.estrategiaMuestreo, dato('estrategiaMuestreo', tecnica));

    // ── C. Resultados de evaluación ──────────────────────────────────────────
    const muestreoRaw = dato('muestreo', resultados);
    const muestreo: any[] = Array.isArray(muestreoRaw) ? muestreoRaw : [];
    const primera = muestreo[0];
    let minutosPrimera: number | null = null;
    if (primera) {
      set(CELDAS.horaInicio, this.horaExcel(primera.horaInicio));
      set(CELDAS.horaFin, this.horaExcel(primera.horaFin));
      minutosPrimera =
        typeof primera.tiempoTotalMin === 'number'
          ? primera.tiempoTotalMin
          : this.calcularMinutos(primera.horaInicio, primera.horaFin);
      set(CELDAS.tiempoTotalHora, this.duracionExcel(minutosPrimera));
      set(CELDAS.tiempoTotalMinCassette, minutosPrimera);
      set(CELDAS.codigoFiltro, primera.codigoFiltro);
      set(CELDAS.descripcionArea, primera.descripcionActividades);
      set(CELDAS.observaciones, primera.observaciones);
    }
    if (muestreo.length > 1) {
      this.logger.warn(
        `La ficha ${fichaId} tiene ${muestreo.length} cassettes y el formato de ` +
          `Metales Pesados solo tiene una fila de muestreo (A28:A34 está fusionada ` +
          `de la 28 a la 34): se exportó el primero.`,
      );
    }
    set(CELDAS.fuentesExposicion, dato('fuentesExposicion', resultados));

    // Mismo criterio que Dosimetría/Arsénico/Plomo/Neblina: el encabezado se
    // deriva de `numeroEquipo`, no de un flag aparte, para no depender de que el
    // front lo calculara bien. La plantilla trae por defecto el de "sin equipo",
    // que es el del Excel emitido real.
    ws.getCell(CELDAS.tituloEstadoEquipo).value = operaEquipo
      ? 'ESTADO DEL EQUIPO LINEA AMARILLA O PESADO'
      : 'VERIFICACIÓN DE CONTROLES IMPLEMENTADOS';

    const estadosRaw = dato('estadoEquipo', resultados);
    const estados: any[] = Array.isArray(estadosRaw) ? estadosRaw : [];
    CELDAS.estadoEquipoFilas.forEach((fila, i) => {
      const e = estados[i];
      if (!e) return;
      // Las tres casillas que no llevan dato salen con "-", no en blanco: es
      // como rellena el cliente su formato (las 4 filas del Excel real salen con
      // "-" en el control, en BUENO y en DEFICIENTE, y "No Aplica" en detalles).
      set(fila.campo, e.campo || '-');
      set(fila.bueno, e.bueno ? 'X' : '-');
      set(fila.deficiente, e.deficiente ? 'X' : '-');
      set(fila.detalles, e.detalles);
    });
    set(CELDAS.otros, dato('otrosEquipo', resultados));
    set(CELDAS.comentariosAdicionales, dato('comentariosAdicionales', resultados));
    const zonasTrabajo = dato('zonasTrabajo', resultados);
    set(CELDAS.zonasTrabajo, zonasTrabajo);

    // `A36` es el tiempo del cassette, no una suma aparte: en el Excel real es
    // la fórmula `=E28`.
    const tiempoTotal =
      minutosPrimera ?? (num(dato('tiempoTotalMin', resultados)) || null);
    set(CELDAS.tiempoTotalMin, tiempoTotal);
    // `D36` es `=A36*S22`: minutos × promedio de calibración (510 × 2.006 =
    // 1023.06), no minutos × flujo nominal.
    const volumenCalculado =
      typeof tiempoTotal === 'number' && promedioCalculado != null
        ? Math.round(tiempoTotal * promedioCalculado * 10000) / 10000
        : (num(dato('volumenAire', resultados)) || null);
    set(CELDAS.volumenAire, volumenCalculado);
    set(CELDAS.actividadMayorInfluencia, dato('actividadMayorInfluencia', resultados));
    set(CELDAS.fuenteExposicionAsociada, dato('fuenteExposicionAsociada', resultados));
    const considRaw = dato('consideracionesAdicionales', resultados);
    const consideraciones: string[] = Array.isArray(considRaw) ? considRaw : [];
    CELDAS.consideraciones.forEach((addr, i) => set(addr, consideraciones[i]));

    // ── D. Pie del registro fotográfico y responsables ───────────────────────
    // `A42` es la fórmula `=Q34` en el Excel real: la leyenda del bloque de
    // fotos es la ZONA DE TRÁNSITO, una sola para las 1-4 fotos.
    set(CELDAS.pieRegistroFotografico, zonasTrabajo);
    set(CELDAS.responsableEvaluacion, dato('responsableEvaluacion'));
    set(CELDAS.supervisorResponsable, dato('supervisorResponsable'));
    set(CELDAS.responsableRevision, dato('responsableRevision'));

    // ── Imágenes ─────────────────────────────────────────────────────────────
    this.insertarImagenes(wb, ws, d.fotos);

    const nombreBase = (f.codigoCadena || `metales-pesados-${fichaId}`).replace(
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
      const abs = optionalUploadPath(ruta);
      if (!existsSync(abs)) {
        this.logger.warn(`Foto no disponible en almacenamiento: ${ruta}`);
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

    // `metales-pesados/page.tsx` etiqueta estas dos SIN espacio en
    // "postcalibración" (Dosimetría usa "Foto de post calibración", con
    // espacio). Se aceptan las dos variantes para no depender de esa divergencia.
    const nombresFijos: [string[], Ancla][] = [
      [['Foto de precalibración', 'Foto de pre calibración'], IMAGENES.precalibracion],
      [['Foto de postcalibración', 'Foto de post calibración'], IMAGENES.postcalibracion],
    ];
    for (const [nombres, ancla] of nombresFijos) {
      const idx = fotos.findIndex((ft, i) => !usadas.has(i) && nombres.includes(ft.fotoNombre ?? ''));
      if (idx >= 0 && agregar(fotos[idx].fotoUrl, ancla)) usadas.add(idx);
    }

    // ── Bloque D: de 1 a 4 fotos de ambiente ─────────────────────────────────
    const restantes = fotos.filter((_, i) => !usadas.has(i));
    const cuantas = Math.min(restantes.length, MAX_FOTOS_AMBIENTE);
    if (cuantas > 0) {
      AMBIENTE[cuantas].forEach((ancla, i) => {
        const ft = restantes[i];
        if (ft) agregar(ft.fotoUrl, ancla);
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
}
