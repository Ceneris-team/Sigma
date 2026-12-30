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
 * Exporta la cadena de Gases SO2 y H2S con plantilla Excel en el formato oficial
 * del cliente. La plantilla `templates/cadena-gases-so2-h2s-plantilla.xlsx` se
 * derivó celda por celda del Excel emitido real
 * `06.08_SO2YH2S-01_Pta Confiable Area Humeda C1_Técnico Mto Mecánico - Moly
 * y Filtros C1_67216.xlsx` (compartido 2026-08-12), vaciando solo las celdas
 * de dato y purgando la foto del trabajador (queda solo el logo, ~27 KB).
 *
 * A diferencia de la familia de Polvo (Neblina Ácida, Plomo, Arsénico...),
 * este agente NO tiene sección "B. Información Técnica": se lee directo de un
 * detector portátil (equipo "Blackline" en el Excel real), no con
 * bomba+filtro+calibración de flujo — el formato oficial salta de A a C.
 *
 * ⚠ Igual que en Neblina Ácida/Plomo/Arsénico, la plantilla trae **una sola
 * fila de muestreo** (bloque de filas 18-26 del Excel real): si la ficha trae
 * más de un cassette, se exporta el primero y se deja constancia en el log.
 *
 * Las horas de inicio/fin (`A18`/`B18`) son celdas de TIPO HORA reales, no
 * texto — el Excel real las guarda con `numFmt: 'h:mm'`, igual que Plomo. El
 * "Tiempo Total (min)" (`C18`/`D18`) **no se escribe**: son fórmulas del
 * propio Excel (`=B18-A18` y `=IF(C18="","",C18*24*60)`) que la plantilla
 * conserva intactas y Excel recalcula solo al abrir el archivo.
 */

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

/** Direcciones tomadas del Excel real (celda maestra de cada fusión). */
const CELDAS = {
  // A. Datos del puesto y personal evaluado
  codigoCadena: 'E3',
  superintendencia: 'A6',
  supervisor: 'E6',
  puestoSap: 'A8',
  seg: 'E8',
  nombreColaborador: 'A10',
  nRegistro: 'E10',
  fecha: 'A12',
  jornadaLaboral: 'A14',
  regimen: 'E15',
  // Condiciones ambientales + protector respiratorio
  temperatura: 'U6',
  presion: 'U7',
  humedad: 'U8',
  clima: 'U9',
  tipoProtector: 'U13',
  marcaModeloProtector: 'U14',
  filtrosUsados: 'U15',
  // C. Resultados de evaluación (un solo cassette: filas 18-26)
  horaInicio: 'A18',
  horaFin: 'B18',
  codigoEquipo: 'H18',
  so2Max: 'E18',
  so2Min: 'F18',
  so2Avg: 'G18',
  h2sMax: 'E23',
  h2sMin: 'F23',
  h2sAvg: 'G23',
  descripcionActividades: 'I18',
  observaciones: 'O18',
  fuentesExposicion: 'O24',
  // "Verificación de Controles Implementados": 4 filas fijas, igual que en
  // los demás agentes de esta familia (el Excel real trae 6 posibles filas
  // de control — P18/P19/P20/P21/P22/P23 — pero el cliente solo usa 4 en la
  // cadena real: P18, P19, P22 y P23).
  controlFilas: [
    { campo: 'P18', bueno: 'S18', deficiente: 'T18', detalles: 'U18' },
    { campo: 'P19', bueno: 'S19', deficiente: 'T19', detalles: 'U19' },
    { campo: 'P22', bueno: 'S22', deficiente: 'T22', detalles: 'U22' },
    { campo: 'P23', bueno: 'S23', deficiente: 'T23', detalles: 'U23' },
  ],
  otros: 'Q24',
  comentariosAdicionales: 'S25',
  zonaTransito: 'S26',
  actividadMayorInfluencia: 'A28',
  fuenteExposicionAsociada: 'I28',
  consideraciones: ['P28', 'P29', 'P30', 'P31'],
  // Responsables
  responsableEvaluacion: 'D36',
  supervisorResponsable: 'J36',
  responsableRevision: 'O36',
} as const;

/** Fallback de la fila 34 cuando la ficha no trae ninguna foto de ambiente. */
const TEXTO_SIN_FOTOS = 'No se cuenta con registro fotográfico';
const CELDA_SIN_FOTOS = 'A34';

const IMAGENES = {
  /** "REGISTRO FOTOGRÁFICO" de la sección A: un único merge `I6:Q15`
   *  (0-indexado col 8..16, `br` exclusivo 17, filas 5..14). */
  registroFotografico: { tl: { col: 8, row: 5 }, br: { col: 17, row: 15 } } as Ancla,
  /** "D. REGISTRO FOTOGRÁFICO - AMBIENTE DE TRABAJO": una sola fila alta y
   *  ancha (`A33:U33`, 0-indexado col 0..21, fila 32), a diferencia de otros
   *  agentes que usan 2 filas — no tiene fila de "pie de foto" aparte. */
  ambiente: { tl: { col: 0, row: 32 }, br: { col: 21, row: 33 } } as Ancla,
};

const MAX_FOTOS_AMBIENTE = 4;
const PLANTILLA = 'cadena-gases-so2-h2s-plantilla.xlsx';

/**
 * Reparte un ancla en N cajas iguales a lo ancho, por PUNTOS visibles de
 * columna (no por número de columnas: hay columnas angostas mezcladas con
 * anchas en este formato). A diferencia de otros agentes de plantilla Excel, aquí no hay un
 * Excel real con 2+ fotos para calcar los cortes a mano — se calculan.
 */
function repartirHorizontal(ws: ExcelJS.Worksheet, ancla: Ancla, n: number): Ancla[] {
  const anchoCol = (col: number): number => {
    const c = ws.getColumn(col + 1);
    const w = c.width ?? ws.properties.defaultColWidth ?? 8.43;
    return (Math.floor(w * 7) + 5) * 0.75;
  };
  const acumulado: number[] = [0];
  for (let c = ancla.tl.col; c < ancla.br.col; c++) {
    acumulado.push(acumulado[acumulado.length - 1] + anchoCol(c));
  }
  const total = acumulado[acumulado.length - 1];
  const colEnPunto = (pts: number): number => {
    for (let i = 0; i < acumulado.length - 1; i++) {
      if (pts <= acumulado[i + 1]) {
        const inicio = acumulado[i];
        const fin = acumulado[i + 1];
        return ancla.tl.col + i + (fin > inicio ? (pts - inicio) / (fin - inicio) : 0);
      }
    }
    return ancla.br.col;
  };
  const cajas: Ancla[] = [];
  for (let i = 0; i < n; i++) {
    cajas.push({
      tl: { col: colEnPunto((total * i) / n), row: ancla.tl.row },
      br: { col: colEnPunto((total * (i + 1)) / n), row: ancla.br.row },
    });
  }
  return cajas;
}

@Injectable()
export class GasesSo2H2sExportService {
  private readonly logger = new Logger(GasesSo2H2sExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(`No se encontró la plantilla Excel de Gases SO2 y H2S (${PLANTILLA}).`);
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

  /** "07:30" -> Date con la epoch de Excel, igual que Plomo. */
  private horaExcel(v: unknown): Date | string | null {
    const s = this.hhmm(v);
    const m = s.match(/^(\d{2}):(\d{2})$/);
    if (!m) return s || null;
    return new Date(Date.UTC(1899, 11, 30, Number(m[1]), Number(m[2]), 0));
  }

  async generarExcel(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.construirWorkbook(fichaId);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return { buffer, nombreArchivo: `${nombreBase}.xlsx` };
  }

  async construirWorkbook(fichaId: string): Promise<{ wb: ExcelJS.Workbook; nombreBase: string }> {
    const d = await this.obtenerDatos(fichaId);
    const f = d.ficha;
    const da = (f.datosAgente ?? {}) as Record<string, any>;

    const obj = (v: unknown): Record<string, any> => (v && typeof v === 'object' ? (v as Record<string, any>) : {});
    const condiciones = obj(da.condicionesAmbientales);
    const protector = obj(da.protectorRespiratorio);
    const resultados = obj(da.resultadosEvaluacion);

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
    set(CELDAS.superintendencia, da.superintendencia);
    set(CELDAS.supervisor, da.supervisor);
    set(CELDAS.puestoSap, f.puestoEvaluado);
    set(CELDAS.seg, da.seg);
    set(CELDAS.nombreColaborador, f.nombreEvaluado);
    set(CELDAS.nRegistro, num(d.codSap)); // en el Excel real es celda numérica
    set(CELDAS.fecha, this.fechaExcel(f.fechaCampo));
    set(CELDAS.jornadaLaboral, da.jornadaLaboral);
    set(CELDAS.regimen, da.regimen);

    set(CELDAS.temperatura, num(condiciones.temperatura));
    set(CELDAS.presion, num(condiciones.presion));
    // `U8` es celda numérica con formato `0%`: el monitorista escribe "5"
    // (queriendo decir 5 %), pero la celda guarda la fracción (0.05).
    const humedad = num(condiciones.humedad);
    set(CELDAS.humedad, typeof humedad === 'number' ? humedad / 100 : '');
    set(CELDAS.clima, condiciones.clima);
    set(CELDAS.tipoProtector, protector.tipo);
    set(CELDAS.marcaModeloProtector, protector.marcaModelo);
    set(CELDAS.filtrosUsados, protector.filtrosUsados);

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const muestreoRaw = resultados.muestreo;
    const muestreo: any[] = Array.isArray(muestreoRaw) ? muestreoRaw : [];
    const primera = muestreo[0];
    if (primera) {
      set(CELDAS.horaInicio, this.horaExcel(primera.horaInicio));
      set(CELDAS.horaFin, this.horaExcel(primera.horaFin));
      set(CELDAS.codigoEquipo, primera.codigoEquipo);
      set(CELDAS.so2Max, num(primera.so2Max));
      set(CELDAS.so2Min, num(primera.so2Min));
      set(CELDAS.so2Avg, num(primera.so2Avg));
      set(CELDAS.h2sMax, num(primera.h2sMax));
      set(CELDAS.h2sMin, num(primera.h2sMin));
      set(CELDAS.h2sAvg, num(primera.h2sAvg));
      set(CELDAS.descripcionActividades, primera.descripcionActividades);
      set(CELDAS.observaciones, primera.observaciones);
    }
    if (muestreo.length > 1) {
      this.logger.warn(
        `La ficha ${fichaId} tiene ${muestreo.length} cassettes y el formato de ` +
          `Gases SO2 y H2S solo tiene una fila de muestreo: se exportó el primero.`,
      );
    }
    set(CELDAS.fuentesExposicion, resultados.fuentesExposicion);

    const controlesRaw = resultados.controles;
    const controles: any[] = Array.isArray(controlesRaw) ? controlesRaw : [];
    CELDAS.controlFilas.forEach((fila, i) => {
      const c = controles[i];
      if (!c) return;
      // Mismo criterio que Neblina Ácida: sin dato, "-" en control/Bueno/
      // Deficiente y "No Aplica" en detalles — así rellena el cliente su
      // formato cuando no hay control que evaluar.
      set(fila.campo, c.campo || '-');
      set(fila.bueno, c.bueno ? 'X' : '-');
      set(fila.deficiente, c.deficiente ? 'X' : '-');
      set(fila.detalles, c.detalles);
    });
    set(CELDAS.otros, resultados.otros);
    set(CELDAS.comentariosAdicionales, resultados.comentariosAdicionales);
    set(CELDAS.zonaTransito, resultados.zonasTrabajo);
    set(CELDAS.actividadMayorInfluencia, resultados.actividadMayorInfluencia);
    set(CELDAS.fuenteExposicionAsociada, resultados.fuenteExposicionAsociada);
    const considRaw = resultados.consideracionesAdicionales;
    const consideraciones: string[] = Array.isArray(considRaw) ? considRaw : [];
    CELDAS.consideraciones.forEach((addr, i) => set(addr, consideraciones[i]));

    // ── Responsables ─────────────────────────────────────────────────────────
    set(CELDAS.responsableEvaluacion, da.responsableEvaluacion);
    set(CELDAS.supervisorResponsable, da.supervisorResponsable);
    set(CELDAS.responsableRevision, da.responsableRevision);

    // ── Imágenes ─────────────────────────────────────────────────────────────
    this.insertarImagenes(wb, ws, d.fotos);

    const nombreBase = (f.codigoCadena || `gases-so2-h2s-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
    return { wb, nombreBase };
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

    // Registro fotográfico de la sección A: 1 o 2 fotos del puesto de trabajo.
    const indicesPuesto: number[] = [];
    for (const nombre of ['Fotografía 1', 'Fotografía 2']) {
      const idx = fotos.findIndex((ft, i) => !indicesPuesto.includes(i) && ft.fotoNombre === nombre);
      if (idx >= 0) indicesPuesto.push(idx);
    }
    if (indicesPuesto.length > 0) {
      const cajas = repartirHorizontal(ws, IMAGENES.registroFotografico, indicesPuesto.length);
      indicesPuesto.forEach((idx, i) => agregar(fotos[idx].fotoUrl, cajas[i]));
      indicesPuesto.forEach((idx) => usadas.add(idx));
    }

    // ── Bloque D: de 1 a 4 fotos de ambiente, repartidas parejo ──────────────
    const restantes = fotos.filter((_, i) => !usadas.has(i));
    const cuantas = Math.min(restantes.length, MAX_FOTOS_AMBIENTE);
    if (cuantas > 0) {
      const cajas = repartirHorizontal(ws, IMAGENES.ambiente, cuantas);
      cajas.forEach((caja, i) => {
        const ft = restantes[i];
        if (ft) agregar(ft.fotoUrl, caja);
      });
    } else {
      ws.getCell(CELDA_SIN_FOTOS).value = TEXTO_SIN_FOTOS;
    }
    if (restantes.length > MAX_FOTOS_AMBIENTE) {
      const sobran = restantes.slice(MAX_FOTOS_AMBIENTE).map((ft) => ft.fotoNombre ?? '(sin nombre)');
      this.logger.warn(
        `La ficha tiene ${restantes.length} fotos de ambiente y el formato admite ` +
          `${MAX_FOTOS_AMBIENTE}. No se exportaron: ${sobran.join(', ')}`,
      );
    }
  }
}
