import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import { existsSync } from 'fs';
import { join } from 'path';
import * as schema from '../../db/schema';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import { agentesMonitoreo, proyectos } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';

/**
 * Exporta la cadena de Sonometría de Cerro Verde en el formato oficial
 * CEN.SN-01. La plantilla `templates/cadena-sonometria-cv.xlsx` se derivó de
 * un Excel real emitido por el cliente
 * (`28.01_SON-01_C2 Produccion Segura Area Seca_Chancado Secundario -
 * Nivel Superior Túnel CV023.xlsx`), vaciando las celdas de dato y dejando:
 *  - 10 filas de "B. Información técnica" (9..18) — un sonómetro por fila,
 *    ocultas salvo la primera — porque el formulario permite agregar más de
 *    un equipo por cadena (botón "Agregar sonómetro").
 *  - 40 filas de "C. Resultados de evaluación" (22..61), mismo criterio que
 *    Iluminación (agente hermano: también monitoreo por punto, no por
 *    colaborador).
 * Este servicio revela y llena solo las filas que hagan falta.
 *
 * A diferencia del Excel real que sirvió de base, la celda de "Tiempo total"
 * de cada sonómetro (K) ya no lleva la fórmula original (`=horaFin-horaInicio`,
 * con formato de hora): se reemplazó por un número plano de horas decimales,
 * que es lo que ya calcula `sonometria/page.tsx` en el navegador
 * (`tiempoTotalHoras`) — así el valor no depende de que Excel recalcule la
 * fórmula al abrir el archivo.
 */

const PRIMERA_FILA_TECNICA = 9;
const TOTAL_FILAS_TECNICA = 10;
const ULTIMA_FILA_TECNICA = PRIMERA_FILA_TECNICA + TOTAL_FILAS_TECNICA - 1; // 18

const PRIMERA_FILA_RESULTADO = 22;
const TOTAL_FILAS_RESULTADO = 40;
const ULTIMA_FILA_RESULTADO = PRIMERA_FILA_RESULTADO + TOTAL_FILAS_RESULTADO - 1; // 61

const FILA_COMENTARIOS = ULTIMA_FILA_RESULTADO + 2; // 63 ("Comentarios:" vive en la fila anterior)
const FILA_FOOTER = FILA_COMENTARIOS + 3; // 66

const CELDAS = {
  codigoCadena: 'C5',
  areaUbicacion: 'C6',
  fechaMuestreo: 'J6',
  comentarios: `A${FILA_COMENTARIOS}`,
  responsableEvaluacion: `C${FILA_FOOTER}`,
  supervisorResponsable: `F${FILA_FOOTER}`,
  responsableRevision: `K${FILA_FOOTER}`,
} as const;

/** Columnas de una fila de "B. Información técnica" (9..18). */
const COLS_TECNICA = {
  sonometro: 'A',
  calibrador: 'B',
  preCalibracion: 'D',
  postCalibracion: 'E',
  respuesta: 'F',
  tasaCambio: 'G',
  ponderacion: 'H',
  horaInicio: 'I',
  horaFin: 'J',
  tiempoTotalHoras: 'K',
} as const;

/** Columnas de una fila de "C. Resultados de evaluación" (22..61). */
const COLS_RESULTADO = {
  item: 'A',
  codigoData: 'B',
  zonaEvaluacion: 'D',
  tiempoEvaluacion: 'F',
  lmax: 'G',
  lmin: 'H',
  lpico: 'I',
  leq: 'J',
  observaciones: 'K',
} as const;

const PLANTILLA = 'cadena-sonometria-cv.xlsx';

@Injectable()
export class SonometriaCvExportService {
  private readonly logger = new Logger(SonometriaCvExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(`No se encontró la plantilla Excel CEN.SN-01 de Sonometría (${PLANTILLA}).`);
    }
    return encontrada;
  }

  private async obtenerDatos(fichaId: string) {
    const [row] = await this.db
      .select({
        ficha: fichasMonitoreo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: agentesMonitoreo.nombre,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!row) throw new NotFoundException('Ficha no encontrada.');
    return row;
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

  /** "07:30" -> Date con la epoch de Excel, igual criterio que Iluminación/Dosimetría
   *  (el Excel real guarda estas horas como valor de hora con `numFmt`, no como texto). */
  private horaExcel(v: unknown): Date | string | null {
    const s = this.hhmm(v);
    const m = s.match(/^(\d{2}):(\d{2})$/);
    if (!m) return s || null;
    return new Date(Date.UTC(1899, 11, 30, Number(m[1]), Number(m[2]), 0));
  }

  private num(v: unknown): number | string {
    if (v === null || v === undefined || v === '') return '';
    const n = Number(v);
    return Number.isNaN(n) ? String(v) : n;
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

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(this.plantillaPath());
    const ws = wb.worksheets[0];

    const set = (addr: string, valor: unknown) => {
      if (valor === null || valor === undefined || valor === '') return;
      ws.getCell(addr).value = valor as ExcelJS.CellValue;
    };

    // ── A. Datos de la evaluación ───────────────────────────────────────────
    set(CELDAS.codigoCadena, f.codigoCadena);
    set(CELDAS.areaUbicacion, da.areaUbicacion ?? f.puestoEvaluado);
    set(CELDAS.fechaMuestreo, this.fmtFecha(f.fechaCampo));
    set(CELDAS.comentarios, da.comentarios ?? f.notasCampo);

    // ── B. Información técnica ──────────────────────────────────────────────
    const tecnicaRaw = da.informacionTecnica;
    const tecnica: any[] = Array.isArray(tecnicaRaw) ? tecnicaRaw : [];
    if (tecnica.length > TOTAL_FILAS_TECNICA) {
      this.logger.warn(
        `La ficha ${fichaId} trae ${tecnica.length} sonómetros y el formato CEN.SN-01 solo ` +
          `tiene ${TOTAL_FILAS_TECNICA} filas: se exportaron los primeros ${TOTAL_FILAS_TECNICA}.`,
      );
    }
    tecnica.slice(0, TOTAL_FILAS_TECNICA).forEach((r, idx) => {
      const fila = PRIMERA_FILA_TECNICA + idx;
      if (fila > PRIMERA_FILA_TECNICA) ws.getRow(fila).hidden = false;
      set(`${COLS_TECNICA.sonometro}${fila}`, r.sonometro);
      set(`${COLS_TECNICA.calibrador}${fila}`, r.calibrador);
      set(`${COLS_TECNICA.preCalibracion}${fila}`, this.num(r.preCalibracion));
      set(`${COLS_TECNICA.postCalibracion}${fila}`, this.num(r.postCalibracion));
      set(`${COLS_TECNICA.respuesta}${fila}`, r.respuesta);
      set(`${COLS_TECNICA.tasaCambio}${fila}`, r.tasaCambio);
      set(`${COLS_TECNICA.ponderacion}${fila}`, r.ponderacion);
      set(`${COLS_TECNICA.horaInicio}${fila}`, this.horaExcel(r.horaInicio));
      set(`${COLS_TECNICA.horaFin}${fila}`, this.horaExcel(r.horaFin));
      // Número plano de horas (ver nota de cabecera) — el `set()` genérico se
      // salta valores vacíos, así que aquí se escribe directo para no perder
      // el 0 si algún día `tiempoTotalHoras` llegara a serlo.
      if (r.tiempoTotalHoras !== null && r.tiempoTotalHoras !== undefined && r.tiempoTotalHoras !== '') {
        ws.getCell(`${COLS_TECNICA.tiempoTotalHoras}${fila}`).value = this.num(r.tiempoTotalHoras) as ExcelJS.CellValue;
      }
    });

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const resultadosRaw = da.resultadosEvaluacion;
    const resultados: any[] = Array.isArray(resultadosRaw) ? resultadosRaw : [];
    if (resultados.length > TOTAL_FILAS_RESULTADO) {
      this.logger.warn(
        `La ficha ${fichaId} trae ${resultados.length} puntos de monitoreo y el formato ` +
          `CEN.SN-01 solo tiene ${TOTAL_FILAS_RESULTADO} filas: se exportaron los primeros ${TOTAL_FILAS_RESULTADO}.`,
      );
    }
    resultados.slice(0, TOTAL_FILAS_RESULTADO).forEach((r, idx) => {
      const fila = PRIMERA_FILA_RESULTADO + idx;
      if (fila > PRIMERA_FILA_RESULTADO) ws.getRow(fila).hidden = false;
      ws.getCell(`${COLS_RESULTADO.item}${fila}`).value = idx + 1;
      set(`${COLS_RESULTADO.codigoData}${fila}`, r.codigoData);
      set(`${COLS_RESULTADO.zonaEvaluacion}${fila}`, r.zonaEvaluacion);
      set(`${COLS_RESULTADO.tiempoEvaluacion}${fila}`, r.tiempoEvaluacion);
      set(`${COLS_RESULTADO.lmax}${fila}`, this.num(r.lmax));
      set(`${COLS_RESULTADO.lmin}${fila}`, this.num(r.lmin));
      set(`${COLS_RESULTADO.lpico}${fila}`, this.num(r.lpico));
      set(`${COLS_RESULTADO.leq}${fila}`, this.num(r.leq));
      set(`${COLS_RESULTADO.observaciones}${fila}`, r.observaciones);
    });

    // ── D. Responsables ──────────────────────────────────────────────────────
    set(CELDAS.responsableEvaluacion, da.responsableEvaluacion);
    set(CELDAS.supervisorResponsable, da.supervisorResponsable);
    set(CELDAS.responsableRevision, da.responsableRevision);

    const nombreBase = (f.codigoCadena || `sonometria-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
    return { wb, nombreBase };
  }
}
