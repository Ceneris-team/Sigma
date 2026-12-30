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
 * Exporta la cadena de Gases VOC con plantilla Excel en el formato oficial
 * CEN.DS-01.1 v1. La plantilla `templates/cadena-gases-voc-plantilla.xlsx` se derivó
 * celda por celda del Excel emitido real
 * `06.08_VOC-01_Pta Confiable Area Humeda C1_Técnico Mto Mecánico - Aguas C2_71129.xlsx`
 * (compartido por el cliente el 2026-08-11), vaciando solo las celdas de dato
 * (139 fusiones y todos los rótulos intactos, fotos del trabajador/calibración
 * purgadas: se conserva únicamente el logo).
 *
 * ⚠ Igual que Arsénico: la sección A no tiene celda de "NÚMERO EQUIPO" (el
 * campo del front solo decide qué título mostrar en el bloque de la derecha
 * de Resultados de Evaluación, no se escribe en ninguna celda propia).
 *
 * ⚠ El recuadro "TASA DE FLUJO (L/min)" de la derecha (AJ28:AN34/AJ35:AN41 en
 * el Excel real) es, en realidad, "PROMEDIO DE CALIBRACIÓN": se calcula como
 * el promedio de pre/post calibración, igual que en Arsénico. El campo del
 * front (`tasaFlujoDer`) queda como respaldo por si el promedio no se puede
 * calcular (borradores viejos sin pre/post).
 *
 * ⚠ `datosAgente` de VOC viene **anidado** (mismo shape que Arsénico:
 * `informacionTecnica`, `resultadosEvaluacion`, `condicionesAmbientales`,
 * `protectorRespiratorio`), no plano como el de Polvo.
 */

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

/** Direcciones tomadas del Excel real (celda maestra de cada fusión). */
const CELDAS = {
  // A. Datos del puesto y personal evaluado
  codigoCadena: 'H4',
  superintendencia: 'B8',
  supervisor: 'H8',
  puestoSap: 'B12',
  seg: 'H12',
  nombreColaborador: 'B16',
  nRegistro: 'H16',
  fecha: 'B18',
  jornadaLaboral: 'B22',
  regimen: 'H24',
  // A. Condiciones ambientales + protector respiratorio
  temperatura: 'AM8',
  presion: 'AM11',
  humedad: 'AM13',
  clima: 'AM15',
  tipoProtector: 'AM19',
  marcaModeloProtector: 'AM21',
  filtrosUsados: 'AM23',
  // B. Información técnica
  bombaModelo: 'B30',
  numeroSerieBomba: 'E30',
  calibrador: 'I30',
  precalibracion: 'Q31',
  postcalibracion: 'Y31',
  promedioCalibracion: 'AJ35',
  metodologiaMuestreo: 'B36',
  medioMuestreo: 'E36',
  ciclon: 'I36',
  flujoEvaluacion: 'L36',
  leo: 'L39',
  periodoEvaluacion: 'B40',
  estatusOperacion: 'E40',
  estrategiaMuestreo: 'I40',
  // C. Resultados de evaluación
  horaInicio: 'B45',
  horaFin: 'C45',
  tiempoTotalTexto: 'G45',
  tiempoTotalMinCassette: 'J45',
  codigoFiltro: 'K45',
  descripcionActividades: 'N45',
  observaciones: 'V45',
  fuentesExposicion: 'V50',
  tituloEstadoEquipo: 'AD44',
  estadoEquipoFilas: [
    { campo: 'AD45', bueno: 'AH45', deficiente: 'AL45', detalles: 'AN45' },
    { campo: 'AD46', bueno: 'AH46', deficiente: 'AL46', detalles: 'AN46' },
    { campo: 'AD47', bueno: 'AH47', deficiente: 'AL47', detalles: 'AN47' },
    { campo: 'AD49', bueno: 'AH49', deficiente: 'AL49', detalles: 'AN49' },
  ],
  otros: 'AH50',
  comentariosAdicionales: 'AH51',
  zonasTrabajo: 'AH52',
  tiempoTotalMin: 'B55',
  volumenAire: 'G55',
  actividadMayorInfluencia: 'N55',
  fuenteExposicionAsociada: 'W55',
  consideraciones: ['AD55', 'AD56', 'AD57', 'AD58'],
  // D. Registro fotográfico y responsables
  avisoSinFotos: 'B62',
  responsableEvaluacion: 'F64',
  supervisorResponsable: 'U64',
  responsableRevision: 'AK64',
} as const;

const IMAGENES = {
  /**
   * "REGISTRO FOTOGRÁFICO" de la sección A: merge `T9:Z24`, idéntico al de
   * Arsénico (misma plantilla base CEN.DS-01.1). Ver el comentario largo en
   * `arsenico-export.service.ts` sobre la geometría del corte en dos fotos.
   */
  registroFotografico: {
    una: { tl: { col: 19, row: 8 }, br: { col: 26, row: 24 } } as Ancla,
    dos: [
      { tl: { col: 19, row: 8 }, br: { col: 22.643, row: 24 } },
      { tl: { col: 22.643, row: 8 }, br: { col: 26, row: 24 } },
    ] as [Ancla, Ancla],
  },
  /** Merges `S34:W40` y `Z34:AF40`, idénticos a los de Arsénico. */
  precalibracion: { tl: { col: 18, row: 33 }, br: { col: 23, row: 40 } } as Ancla,
  postcalibracion: { tl: { col: 25, row: 33 }, br: { col: 32, row: 40 } } as Ancla,
  /**
   * Bloque D. A diferencia de Arsénico, todo el bloque D de VOC está corrido
   * una fila hacia abajo en el Excel real (encabezado en la 60, foto en la
   * 61, aviso en la 62): la fila de fotos es la **61** (0-indexado 60), única
   * alta de la zona (258.6 pt). Mismos anchos de columna que Arsénico (misma
   * plantilla base), así que los cortes en tercios del ancho visible B..AN
   * caen en los mismos puntos: 13.291 y 29.195.
   */
  ambiente: [
    { tl: { col: 1, row: 60 }, br: { col: 13.291, row: 61 }, leyenda: null },
    { tl: { col: 13.291, row: 60 }, br: { col: 29.195, row: 61 }, leyenda: null },
    { tl: { col: 29.195, row: 60 }, br: { col: 40, row: 61 }, leyenda: null },
  ] as (Ancla & { leyenda: string | null })[],
};

const PLANTILLA = 'cadena-gases-voc-plantilla.xlsx';

@Injectable()
export class GasesVocExportService {
  private readonly logger = new Logger(GasesVocExportService.name);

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

  private fmtFecha(v: unknown): string {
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
    set(CELDAS.codigoCadena, f.codigoCadena);
    set(CELDAS.superintendencia, dato('superintendencia'));
    set(CELDAS.supervisor, dato('supervisor'));
    set(CELDAS.puestoSap, f.puestoEvaluado);
    set(CELDAS.seg, dato('seg'));
    set(CELDAS.nombreColaborador, f.nombreEvaluado);
    set(CELDAS.nRegistro, num(d.codSap));
    set(CELDAS.fecha, this.fmtFecha(f.fechaCampo));
    set(CELDAS.jornadaLaboral, dato('jornadaLaboral'));
    set(CELDAS.regimen, dato('regimen'));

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
    set(CELDAS.numeroSerieBomba, dato('numeroSerieBomba', tecnica));
    set(CELDAS.calibrador, dato('calibrador', tecnica));
    const pre = num(dato('precalibracion', tecnica));
    const post = num(dato('postcalibracion', tecnica));
    set(CELDAS.precalibracion, pre);
    set(CELDAS.postcalibracion, post);
    // El recuadro derecho del Excel real es el PROMEDIO de pre/post, no un
    // valor manual: se calcula igual que en Arsénico. `tasaFlujoDer` (nombre
    // heredado de una etiqueta equivocada del front) queda como respaldo.
    const promedioManual = num(dato('tasaFlujoDer', tecnica));
    const promedioCalculado =
      typeof pre === 'number' && typeof post === 'number'
        ? Math.round(((pre + post) / 2) * 10000) / 10000
        : typeof promedioManual === 'number'
          ? promedioManual
          : null;
    set(CELDAS.promedioCalibracion, promedioCalculado);
    set(CELDAS.metodologiaMuestreo, dato('metodologiaMuestreo', tecnica));
    set(CELDAS.medioMuestreo, dato('medioMuestreo', tecnica));
    set(CELDAS.ciclon, dato('ciclon', tecnica));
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
      // A diferencia de Arsénico, en el Excel real de VOC estas celdas son
      // TEXTO plano ("08:15"), sin `numFmt` de hora — verificado con
      // `cell.numFmt` sobre el Excel real: undefined. Escribir un Date con
      // epoch de Excel (como hace Arsénico) las deja en blanco/"30/12/1899".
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
        `La ficha ${fichaId} tiene ${muestreo.length} cassettes y el formato ` +
          `CEN.DS-01.1 de Gases VOC solo tiene una fila de muestreo: se exportó el primero.`,
      );
    }
    set(CELDAS.fuentesExposicion, dato('fuentesExposicion', resultados));

    ws.getCell(CELDAS.tituloEstadoEquipo).value = operaEquipo
      ? 'ESTADO DEL EQUIPO LINEA AMARILLA O PESADO'
      : 'VERIFICACIÓN DE CONTROLES IMPLEMENTADOS';

    const estadosRaw = dato('estadoEquipo', resultados);
    const estados: any[] = Array.isArray(estadosRaw) ? estadosRaw : [];
    CELDAS.estadoEquipoFilas.forEach((fila, i) => {
      const e = estados[i];
      if (!e) return;
      set(fila.campo, e.campo);
      if (e.bueno) set(fila.bueno, 'X');
      if (e.deficiente) set(fila.deficiente, 'X');
      set(fila.detalles, e.detalles);
    });
    set(CELDAS.otros, dato('otrosEquipo', resultados));
    set(CELDAS.comentariosAdicionales, dato('comentariosAdicionales', resultados));
    set(CELDAS.zonasTrabajo, dato('zonasTrabajo', resultados));

    const tiempoTotal = num(dato('tiempoTotalMin', resultados));
    set(CELDAS.tiempoTotalMin, tiempoTotal);
    const volumen = num(dato('volumenAire', resultados));
    const volumenCalculado =
      typeof tiempoTotal === 'number' && typeof flujo === 'number'
        ? Math.round(tiempoTotal * Number(flujo) * 10000) / 10000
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

    const nombreBase = (f.codigoCadena || `gases-voc-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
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

    // `gases-voc/page.tsx` etiqueta estas dos SIN espacio en "postcalibración"
    // (Dosimetría usa "Foto de post calibración", con espacio). Se aceptan las
    // dos variantes por si un borrador viejo trae la otra.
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
