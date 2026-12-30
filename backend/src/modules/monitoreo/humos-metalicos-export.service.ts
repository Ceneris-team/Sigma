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
 * Exporta la cadena de Humos Metálicos con plantilla Excel en el formato oficial del
 * cliente. La plantilla `templates/cadena-humos-metalicos-plantilla.xlsx` se derivó
 * celda por celda del Excel emitido real
 * `02.07_HM-01_Pta Confiable Area Humeda C2_Técnico Mto Mecánico - Moly_73913.xlsx`,
 * vaciando solo las 64 celdas de dato (138 fusiones y todos los rótulos
 * intactos, fotos del trabajador purgadas de verdad: 22 KB con el logo como
 * única imagen embebida).
 *
 * ⚠ El layout es el de **Arsénico**, no el de Polvo: 43 columnas (A..AQ), caja
 * de registro fotográfico única en `S9:Z25`, bloque de controles en `AF43` y
 * responsables en la fila 61. Igual que en Arsénico hay **una sola plantilla**:
 * el formato de HM no tiene celda "NÚMERO EQUIPO" en la sección A, y su bloque
 * inferior derecho solo cambia de encabezado según si la ficha trae número de
 * equipo (confirmado con el usuario: "si tiene equipo se pone el otro campo,
 * como los agentes anteriores").
 *
 * ⚠ `datosAgente` de Humos Metálicos viene **anidado** (`informacionTecnica`,
 * `resultadosEvaluacion`, `condicionesAmbientales`, `protectorRespiratorio`),
 * no plano como el de Polvo. Se leen ambas formas por si un borrador viejo trae
 * la otra.
 */

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

/** Direcciones tomadas del Excel real (celda maestra de cada fusión). */
const CELDAS = {
  // A. Datos del puesto y personal evaluado
  codigoCadena: 'F4',
  superintendencia: 'B7',
  supervisor: 'F7',
  puestoSap: 'B13',
  seg: 'F13',
  nombreColaborador: 'B16',
  nRegistro: 'F16',
  fecha: 'B19',
  jornadaLaboral: 'B23',
  regimen: 'F25',
  // A. Condiciones ambientales + protector respiratorio
  temperatura: 'AO7',
  presion: 'AO10',
  humedad: 'AO12',
  clima: 'AO14',
  tipoProtector: 'AO20',
  marcaModeloProtector: 'AO22',
  filtrosUsados: 'AO24',
  // B. Información técnica
  bombaModelo: 'B31',
  numeroSerieBomba: 'E31',
  calibrador: 'K31',
  precalibracion: 'U31',
  postcalibracion: 'AC31',
  promedioCalibracion: 'AM34',
  metodologiaMuestreo: 'B35',
  medioMuestreo: 'E35',
  ciclon: 'K35',
  flujoEvaluacion: 'R35',
  leo: 'R37',
  periodoEvaluacion: 'B38',
  estatusOperacion: 'E38',
  estrategiaMuestreo: 'K38',
  // C. Resultados de evaluación
  horaInicio: 'B44',
  horaFin: 'C44',
  tiempoTotalTexto: 'I44',
  tiempoTotalMinCassette: 'J44',
  codigoFiltro: 'L44',
  descripcionActividades: 'P44',
  observaciones: 'X44',
  fuentesExposicion: 'X48',
  tituloEstadoEquipo: 'AF43',
  estadoEquipoFilas: [
    { campo: 'AF44', bueno: 'AJ44', deficiente: 'AN44', detalles: 'AQ44' },
    { campo: 'AF45', bueno: 'AJ45', deficiente: 'AN45', detalles: 'AQ45' },
    { campo: 'AF46', bueno: 'AJ46', deficiente: 'AN46', detalles: 'AQ46' },
    { campo: 'AF47', bueno: 'AJ47', deficiente: 'AN47', detalles: 'AQ47' },
  ],
  otros: 'AJ48',
  comentariosAdicionales: 'AJ49',
  zonasTrabajo: 'AJ50',
  tiempoTotalMin: 'B52',
  volumenAire: 'H52',
  actividadMayorInfluencia: 'Q52',
  fuenteExposicionAsociada: 'Y52',
  consideraciones: ['AF52', 'AF53', 'AF54', 'AF55'],
  // D. Registro fotográfico y responsables
  avisoSinFotos: 'B59',
  responsableEvaluacion: 'G61',
  supervisorResponsable: 'T61',
  responsableRevision: 'AI61',
} as const;

const IMAGENES = {
  /**
   * "REGISTRO FOTOGRÁFICO" de la sección A. El merge S9:Z25 (col 18..25) es
   * el que trae el Excel real del cliente para la celda de la foto, pero esa
   * celda es mucho más angosta que su propio encabezado — "REGISTRO
   * FOTOGRÁFICO" (fila 6) ocupa `N6:AF6`, col 13..31, y la siguiente sección
   * ("CONDICIONES AMBIENTALES") recién empieza en la 32 — así que con el
   * merge original las fotos quedaban centradas en el tercio medio del
   * encabezado, con franjas en blanco a los dos lados (reportado por el
   * cliente comparándolo con Dosimetría, donde la foto sí llena su
   * encabezado). Se verificó que las columnas 13..17 y 26..31 no tienen
   * ningún otro contenido — están libres — así que el ancla se agrandó para
   * cubrir el mismo ancho que el propio título de la sección, `col 13..32`.
   *
   * Con dos se parte **por ancho visible**, no por número de columnas: varias
   * columnas de este tramo están ocultas (0 pt), así que el corte parejo de
   * los 653.25 pt de la caja (ya ampliada) cae en `24.263`.
   *
   * ⚠ Las anclas fraccionarias solo caen donde dicen si se escriben con
   * `anclaNativa()` (ver `ancla-imagen.util.ts`): pasarlas crudas a
   * `ws.addImage` las guarda en una unidad interna de ExcelJS que el .xlsx
   * interpreta como EMU, y el corte sale desplazado.
   *
   * ⚠ Los puntos son los del motor de render: `(floor(width*7)+5)*0.75`, la
   * fórmula real de Excel. Calcularlo con `width*7+5` da píxeles, un 33% más
   * grande, y desplaza el corte.
   */
  registroFotografico: {
    una: { tl: { col: 13, row: 8 }, br: { col: 32, row: 25 } } as Ancla,
    dos: [
      { tl: { col: 13, row: 8 }, br: { col: 24.263, row: 25 } },
      { tl: { col: 24.263, row: 8 }, br: { col: 32, row: 25 } },
    ] as [Ancla, Ancla],
  },
  /** Merges `W33:AA38` y `AD33:AJ38`, los dos recuadros bajo TASA DE FLUJO. */
  precalibracion: { tl: { col: 22, row: 32 }, br: { col: 27, row: 38 } } as Ancla,
  postcalibracion: { tl: { col: 29, row: 32 }, br: { col: 36, row: 38 } } as Ancla,
  /**
   * Bloque D. La fila de las fotos es la **58** (0-indexado 57, `br` exclusivo
   * 58): es la única alta de la zona (258.6 pt) entre el encabezado de la 57
   * (20.1 pt) y la banda de aviso de la 59 (23.85 pt). Apuntar a una vecina
   * dejaría las fotos como tiras de ~20 pt encima de un texto. Verificado
   * además que **ninguna fusión toca la fila 58**, así que repartirla no invade
   * ninguna celda combinada.
   *
   * `leyenda: null` a propósito: este layout **no tiene pie de foto**. La fila
   * 59 es un único merge `B59:AQ59` a todo lo ancho (el aviso "No se cuenta con
   * registro fotográfico"), no tres celdas; escribir ahí pisaría ese aviso, y la
   * fila 61 son las etiquetas de responsables.
   *
   * Los tres huecos parten el ancho visible de B..AQ (1501.5 pt) en tercios:
   * los cortes caen en `16.353` y `28.524`.
   */
  ambiente: [
    { tl: { col: 1, row: 57 }, br: { col: 16.353, row: 58 }, leyenda: null },
    { tl: { col: 16.353, row: 57 }, br: { col: 28.524, row: 58 }, leyenda: null },
    { tl: { col: 28.524, row: 57 }, br: { col: 43, row: 58 }, leyenda: null },
  ] as (Ancla & { leyenda: string | null })[],
};

const PLANTILLA = 'cadena-humos-metalicos-plantilla.xlsx';

@Injectable()
export class HumosMetalicosExportService {
  private readonly logger = new Logger(HumosMetalicosExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(
        `No se encontró la plantilla Excel de Humos Metálicos (${PLANTILLA}).`,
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

  private fmtFecha(v: unknown): string {
    const s = String(v ?? '').slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
  }

  /**
   * En el Excel real de HM las horas de inicio/fin son **texto** (`"08:00"`),
   * no un valor de hora con `numFmt` como en Arsénico. Se escriben tal cual.
   */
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

    // Shape anidado de Humos Metálicos, con la forma plana (estilo Polvo) de respaldo.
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
    set(CELDAS.fecha, this.fmtFecha(f.fechaCampo));
    set(CELDAS.jornadaLaboral, dato('jornadaLaboral'));
    set(CELDAS.regimen, dato('regimen'));

    // Unidades incluidas en el texto, tal como las escribe el cliente
    // ("23 °C", "1028.1 hPa", "18 %").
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
    // En el Excel real el n.º de serie de la bomba es celda NUMÉRICA (86337).
    set(CELDAS.numeroSerieBomba, num(dato('numeroSerieBomba', tecnica)));
    set(CELDAS.calibrador, dato('calibrador', tecnica));
    const pre = num(dato('precalibracion', tecnica));
    const post = num(dato('postcalibracion', tecnica));
    set(CELDAS.precalibracion, pre);
    set(CELDAS.postcalibracion, post);
    // `AM34` es `=AVERAGE(U31:AK31)` en el Excel real: se calcula, no se pide.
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
    // En el Excel real esta celda es TEXTO ("2.5"), no número.
    const flujo = dato('flujoEvaluacion', tecnica);
    set(CELDAS.flujoEvaluacion, flujo != null ? String(flujo) : null);
    set(CELDAS.leo, dato('leo', tecnica));
    set(CELDAS.periodoEvaluacion, dato('periodoEvaluacion', tecnica));
    set(CELDAS.estatusOperacion, dato('estatusOperacion', tecnica));
    set(CELDAS.estrategiaMuestreo, dato('estrategiaMuestreo', tecnica));

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const muestreoRaw = dato('muestreo', resultados);
    const muestreo: any[] = Array.isArray(muestreoRaw) ? muestreoRaw : [];
    const primera = muestreo[0];
    if (primera) {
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
          `Humos Metálicos solo tiene una fila de muestreo: se exportó el primero.`,
      );
    }
    set(CELDAS.fuentesExposicion, dato('fuentesExposicion', resultados));

    // Mismo criterio que Dosimetría/Arsénico: el encabezado se deriva de
    // `numeroEquipo`, no de un flag aparte, para no depender de que el front lo
    // haya calculado bien (protege contra borradores viejos inconsistentes).
    ws.getCell(CELDAS.tituloEstadoEquipo).value = operaEquipo
      ? 'ESTADO DEL EQUIPO LINEA AMARILLA O PESADO'
      : 'VERIFICACIÓN DE CONTROLES IMPLEMENTADOS';

    const estadosRaw = dato('estadoEquipo', resultados);
    const estados: any[] = Array.isArray(estadosRaw) ? estadosRaw : [];
    CELDAS.estadoEquipoFilas.forEach((fila, i) => {
      const e = estados[i];
      if (!e) return;
      set(fila.campo, e.campo);
      // Cuando el monitorista marca la fila como no aplicable escribiendo "-" en
      // el control, el Excel real del cliente lleva "-" también en BUENO y
      // DEFICIENTE (`AJ44:AN47` de `02.07_HM-01_..._73913.xlsx`), no las deja en
      // blanco. El formulario solo tiene casillas para esas dos columnas, así
      // que el "-" se refleja desde el campo. Con un control real, cada casilla
      // marcada sigue saliendo como "X".
      const noAplica = String(e.campo ?? '').trim() === '-';
      if (e.bueno) set(fila.bueno, 'X');
      else if (noAplica) set(fila.bueno, '-');
      if (e.deficiente) set(fila.deficiente, 'X');
      else if (noAplica) set(fila.deficiente, '-');
      set(fila.detalles, e.detalles);
    });
    set(CELDAS.otros, dato('otrosEquipo', resultados));
    set(CELDAS.comentariosAdicionales, dato('comentariosAdicionales', resultados));
    set(CELDAS.zonasTrabajo, dato('zonasTrabajo', resultados));

    const tiempoTotal = num(dato('tiempoTotalMin', resultados));
    set(CELDAS.tiempoTotalMin, tiempoTotal);
    // `H52` es `=B52*AM34` (minutos × promedio de calibración) en el Excel real.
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

    const nombreBase = (f.codigoCadena || `humos-metalicos-${fichaId}`).replace(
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

    // `humos-metalicos/page.tsx` etiqueta estas dos SIN espacio en
    // "postcalibración" (Dosimetría usa "Foto de post calibración", con
    // espacio). Se aceptan las dos variantes para no depender de esa
    // divergencia entre pantallas.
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
