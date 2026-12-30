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
 * Exporta la cadena de Plomo con plantilla Excel en el formato oficial CEN.DS-01.1
 * v2022. La plantilla `templates/cadena-plomo-plantilla.xlsx` se derivó celda por celda
 * del Excel emitido real
 * `23.05_PB-01_Ventas_Controlador Calidad Ventas_67894.xlsx`, vaciando solo las
 * 65 celdas de dato (138 fusiones y los 71 rótulos intactos, fotos del
 * trabajador purgadas: 22 KB con el logo como única imagen).
 *
 * ⚠ Igual que en Arsénico y Humos Metálicos hay **una sola plantilla**: el
 * formato de Plomo que emite el cliente no tiene celda de "NÚMERO EQUIPO" en la
 * sección A, y su bloque inferior derecho solo cambia de encabezado (`AH44`)
 * según si hay número de equipo — no son dos layouts distintos como en Polvo.
 * Si algún día llega una cadena real de Plomo **con** número de equipo y resulta
 * traer columnas distintas, hay que compararla contra esta y partir en dos
 * plantillas, como se hizo con Polvo.
 *
 * ⚠ `datosAgente` de Plomo viene **anidado** (`informacionTecnica`,
 * `resultadosEvaluacion`, `condicionesAmbientales`, `protectorRespiratorio`),
 * no plano como el de Polvo: se leen ambas formas por si un borrador viejo trae
 * la otra.
 */

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

/** Direcciones tomadas del Excel real (celda maestra de cada fusión). */
const CELDAS = {
  // A. Datos del puesto y personal evaluado
  codigoCadena: 'H4',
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
  temperatura: 'AQ7',
  presion: 'AQ10',
  humedad: 'AQ12',
  clima: 'AQ14',
  tipoProtector: 'AQ20',
  marcaModeloProtector: 'AQ22',
  filtrosUsados: 'AQ24',
  // B. Información técnica
  bombaModelo: 'C31',
  numeroSerieBomba: 'F31',
  calibrador: 'M31',
  precalibracion: 'X32',
  postcalibracion: 'AF32',
  promedioCalibracion: 'AP36',
  metodologiaMuestreo: 'C37',
  medioMuestreo: 'F37',
  ciclon: 'M37',
  flujoEvaluacion: 'T37',
  leo: 'U39',
  periodoEvaluacion: 'C40',
  estatusOperacion: 'G40',
  estrategiaMuestreo: 'N40',
  // C. Resultados de evaluación
  horaInicio: 'C45',
  horaFin: 'D45',
  tiempoTotalTexto: 'K45',
  tiempoTotalMinCassette: 'L45',
  codigoFiltro: 'O45',
  descripcionActividades: 'S45',
  observaciones: 'AB45',
  fuentesExposicion: 'AB49',
  tituloEstadoEquipo: 'AH44',
  estadoEquipoFilas: [
    { campo: 'AH45', bueno: 'AM45', deficiente: 'AO45', detalles: 'AS45' },
    { campo: 'AH46', bueno: 'AM46', deficiente: 'AO46', detalles: 'AS46' },
    { campo: 'AH47', bueno: 'AM47', deficiente: 'AO47', detalles: 'AS47' },
    { campo: 'AH48', bueno: 'AM48', deficiente: 'AO48', detalles: 'AS48' },
  ],
  otros: 'AM49',
  comentariosAdicionales: 'AM50',
  zonasTrabajo: 'AM51',
  tiempoTotalMin: 'C53',
  volumenAire: 'J53',
  actividadMayorInfluencia: 'R53',
  fuenteExposicionAsociada: 'AA53',
  consideraciones: ['AH53', 'AH54', 'AH55', 'AH56'],
  // D. Registro fotográfico y responsables
  avisoSinFotos: 'C60',
  responsableEvaluacion: 'H62',
  supervisorResponsable: 'W62',
  responsableRevision: 'AL62',
} as const;

const IMAGENES = {
  /**
   * "REGISTRO FOTOGRÁFICO" de la sección A: un único merge `V9:AC25`
   * (0-indexado col 21..28, `br` exclusivo 29). Con una sola foto ocupa el
   * recuadro entero; con dos se parte **por ancho visible**, no por número de
   * columnas: X está oculta (0 pt) y AB mide 224.25 pt ella sola, así que el
   * corte parejo de los 286.5 pt de la caja cae dentro de AB, en `27.371`.
   * ⚠ Las anclas fraccionarias solo caen donde dicen si se escriben con
   * `anclaNativa()` (ver `ancla-imagen.util.ts`): pasarlas crudas a
   * `ws.addImage` las guarda en una unidad interna de ExcelJS que el .xlsx
   * interpreta como EMU, y el corte sale desplazado.
   *
   * ⚠ Los puntos son los del motor de render: `(floor(width*7)+5)*0.75`, que es
   * la fórmula real de Excel, con las columnas ocultas contadas como cero.
   *
   * ⚠ El reparto en dos es geometría derivada: el único Excel real de Plomo
   * disponible trae una sola foto ocupando toda la caja. Se mantiene dentro del
   * merge verificado para no invadir celdas vecinas.
   */
  registroFotografico: {
    una: { tl: { col: 21, row: 8 }, br: { col: 29, row: 25 } } as Ancla,
    dos: [
      { tl: { col: 21, row: 8 }, br: { col: 27.371, row: 25 } },
      { tl: { col: 27.371, row: 8 }, br: { col: 29, row: 25 } },
    ] as [Ancla, Ancla],
  },
  /** Merges `Z35:AD40` y `AG35:AM40`, los dos recuadros bajo TASA DE FLUJO. */
  precalibracion: { tl: { col: 25, row: 34 }, br: { col: 30, row: 40 } } as Ancla,
  postcalibracion: { tl: { col: 32, row: 34 }, br: { col: 39, row: 40 } } as Ancla,
  /**
   * Bloque D. La fila de las fotos es la **59** (0-indexado 58, `br` exclusivo
   * 59): es la única alta de la zona (258.6 pt) entre el encabezado de la 58
   * (20.1 pt) y la banda de aviso de la 60 (23.85 pt). Apuntar a una vecina
   * dejaría las fotos como tiras de ~20 pt sobre un texto.
   *
   * `leyenda: null` a propósito: este layout **no tiene pie de foto**. La fila
   * 60 es un único merge `C60:AS60` a todo lo ancho (el aviso "No se cuenta con
   * registro fotográfico"), no tres celdas; escribir ahí pisaría ese aviso, y la
   * fila 62 son las etiquetas de responsables.
   *
   * Los tres huecos parten el ancho visible de C..AS (1517.3 pt) en tercios:
   * los cortes caen en 18.227 y 30.987. La fila 59 no tiene ninguna fusión, así
   * que no hay riesgo de invadir una celda combinada.
   */
  ambiente: [
    { tl: { col: 2, row: 58 }, br: { col: 18.227, row: 59 }, leyenda: null },
    { tl: { col: 18.227, row: 58 }, br: { col: 30.987, row: 59 }, leyenda: null },
    { tl: { col: 30.987, row: 58 }, br: { col: 45, row: 59 }, leyenda: null },
  ] as (Ancla & { leyenda: string | null })[],
};

const PLANTILLA = 'cadena-plomo-plantilla.xlsx';

@Injectable()
export class PlomoExportService {
  private readonly logger = new Logger(PlomoExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(`No se encontró la plantilla Excel CEN.DS-01.1 (${PLANTILLA}).`);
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

    // El orden importa: los bloques de ambiente se llenan por posición, así que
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
   * `2026-05-23` -> Date. A diferencia de Arsénico (que escribe la fecha como
   * texto "25/06/2026"), en el formato de Plomo la celda `C19` es una celda de
   * FECHA real, con `numFmt` propio: escribir un string la dejaría alineada a
   * la izquierda y sin formato.
   */
  private fechaExcel(v: unknown): Date | string | null {
    const s = String(v ?? '').slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return s || null;
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  }

  private hhmm(v: unknown): string {
    const s = String(v ?? '');
    return /^\d{2}:\d{2}/.test(s) ? s.slice(0, 5) : s;
  }

  /**
   * "07:30" -> Date con la epoch de Excel. El Excel real guarda las horas de
   * inicio/fin como valor de hora con `numFmt: 'h:mm'` (no como texto), y la
   * plantilla conserva ese formato: escribir un string las dejaría alineadas a
   * la izquierda como texto.
   */
  private horaExcel(v: unknown): Date | string | null {
    const s = this.hhmm(v);
    const m = s.match(/^(\d{2}):(\d{2})$/);
    if (!m) return s || null;
    return new Date(Date.UTC(1899, 11, 30, Number(m[1]), Number(m[2]), 0));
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

    // Shape anidado de Plomo, con la forma plana (estilo Polvo) de respaldo.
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
    set(CELDAS.fecha, this.fechaExcel(f.fechaCampo));
    set(CELDAS.jornadaLaboral, dato('jornadaLaboral'));
    set(CELDAS.regimen, dato('regimen'));

    // Temperatura y presión llevan la unidad dentro del texto, tal como las
    // escribe el cliente ("21°C" sin espacio, "1015.9 hPa" con espacio).
    const temperatura = dato('temperatura', condiciones);
    const presion = dato('presion', condiciones);
    set(CELDAS.temperatura, temperatura != null ? `${temperatura}°C` : null);
    set(CELDAS.presion, presion != null ? `${presion} hPa` : null);
    // La humedad NO es texto aquí: `AQ12` es numérica con formato `0%`, así que
    // el 67 % del Excel real está guardado como 0.67. El formulario la pide en
    // porcentaje ("Humedad (%)"), de modo que un valor > 1 se divide entre 100;
    // uno <= 1 ya viene como fracción y se escribe tal cual.
    const humedadNum = num(dato('humedad', condiciones));
    set(
      CELDAS.humedad,
      typeof humedadNum === 'number' ? (humedadNum > 1 ? humedadNum / 100 : humedadNum) : humedadNum,
    );
    set(CELDAS.clima, dato('clima', condiciones));
    set(CELDAS.tipoProtector, dato('tipo', protector));
    set(CELDAS.marcaModeloProtector, dato('marcaModelo', protector));
    set(CELDAS.filtrosUsados, dato('filtrosUsados', protector));

    // ── B. Información técnica ──────────────────────────────────────────────
    set(CELDAS.bombaModelo, dato('bombaModelo', tecnica));
    // En el Excel real es celda NUMÉRICA (86380), no texto.
    set(CELDAS.numeroSerieBomba, num(dato('numeroSerieBomba', tecnica)));
    set(CELDAS.calibrador, dato('calibrador', tecnica));
    const pre = num(dato('precalibracion', tecnica));
    const post = num(dato('postcalibracion', tecnica));
    set(CELDAS.precalibracion, pre);
    set(CELDAS.postcalibracion, post);
    // `AP36` es el promedio de pre/post en el Excel real (1.007 + 1.009 -> 1.008):
    // se calcula, no se pide.
    const promedio = num(dato('promedioCalibracion', tecnica));
    const promedioCalculado =
      typeof pre === 'number' && typeof post === 'number'
        ? Math.round(((pre + post) / 2) * 10000) / 10000
        : typeof promedio === 'number'
          ? promedio
          : null;
    set(CELDAS.promedioCalibracion, promedioCalculado);
    set(CELDAS.metodologiaMuestreo, dato('metodologiaMuestreo', tecnica));
    set(CELDAS.medioMuestreo, dato('medioMuestreo', tecnica));
    set(CELDAS.ciclon, dato('ciclon', tecnica));
    // A diferencia de Arsénico (texto "2.5"), en Plomo esta celda es numérica.
    set(CELDAS.flujoEvaluacion, num(dato('flujoEvaluacion', tecnica)));
    set(CELDAS.leo, dato('leo', tecnica));
    set(CELDAS.periodoEvaluacion, dato('periodoEvaluacion', tecnica));
    set(CELDAS.estatusOperacion, dato('estatusOperacion', tecnica));
    set(CELDAS.estrategiaMuestreo, dato('estrategiaMuestreo', tecnica));

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const muestreoRaw = dato('muestreo', resultados);
    const muestreo: any[] = Array.isArray(muestreoRaw) ? muestreoRaw : [];
    const primera = muestreo[0];
    if (primera) {
      set(CELDAS.horaInicio, this.horaExcel(primera.horaInicio));
      set(CELDAS.horaFin, this.horaExcel(primera.horaFin));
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
        `La ficha ${fichaId} tiene ${muestreo.length} cassettes y el formato ` +
          `CEN.DS-01.1 de Plomo solo tiene una fila de muestreo: se exportó el primero.`,
      );
    }
    set(CELDAS.fuentesExposicion, dato('fuentesExposicion', resultados));

    // Mismo criterio que Dosimetría/Arsénico: el encabezado se deriva de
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
      set(fila.campo, e.campo);
      // La casilla que no está marcada lleva "-", no se deja en blanco: es como
      // rellena el cliente su formato (las 4 filas del Excel real salen con "-"
      // en BUENO y en DEFICIENTE cuando no hay control que evaluar). Decisión
      // confirmada con el usuario; Arsénico y Humos Metálicos todavía las dejan
      // vacías, si se quiere igualar hay que tocarlos aparte.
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
    // (510 × 1.008 = 514.08), no minutos × flujo nominal.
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

    const nombreBase = (f.codigoCadena || `plomo-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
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

    // `plomo/page.tsx` etiqueta estas dos SIN espacio en "postcalibración"
    // (Dosimetría usa "Foto de post calibración", con espacio). Se aceptan las
    // dos variantes para no depender de esa divergencia entre pantallas.
    const nombresFijos: [string[], Ancla][] = [
      [['Foto de precalibración', 'Foto de pre calibración'], IMAGENES.precalibracion],
      [['Foto de postcalibración', 'Foto de post calibración'], IMAGENES.postcalibracion],
    ];
    for (const [nombres, ancla] of nombresFijos) {
      const idx = fotos.findIndex(
        (ft, i) => !usadas.has(i) && nombres.includes(ft.fotoNombre ?? ''),
      );
      if (idx >= 0 && agregar(fotos[idx].fotoUrl, ancla)) usadas.add(idx);
    }

    const restantes = fotos.filter((_, i) => !usadas.has(i));
    IMAGENES.ambiente.forEach((ancla, i) => {
      const ft = restantes[i];
      if (!ft) return;
      agregar(ft.fotoUrl, ancla);
    });
    if (restantes.length > 0) {
      // El aviso "No se cuenta con registro fotográfico" viene por defecto en la
      // plantilla (así sale la cadena real sin fotos de ambiente): si esta ficha
      // sí trae, hay que quitarlo o quedaría contradiciendo a las imágenes.
      ws.getCell(CELDAS.avisoSinFotos).value = null;
    }
    if (restantes.length > IMAGENES.ambiente.length) {
      const sobran = restantes
        .slice(IMAGENES.ambiente.length)
        .map((ft) => ft.fotoNombre ?? '(sin nombre)');
      this.logger.warn(
        `La ficha tiene ${restantes.length} fotos de ambiente y el formato solo admite ` +
          `${IMAGENES.ambiente.length}. No se exportaron: ${sobran.join(', ')}`,
      );
    }
  }
}
