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
import { agentesMonitoreo, proyectos } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { anclaNativa } from './ancla-imagen.util';

/**
 * Exporta la cadena de Iluminación con plantilla Excel en el formato oficial
 * CEN.SN-01. La plantilla `templates/cadena-iluminacion-plantilla.xlsx` se derivó
 * de un Excel real emitido por el cliente
 * (`14.05_IL-01_C1 Produccion Segura_Laboratorio Metalúrgico C1.xlsx`),
 * vaciando las celdas de dato y dejando 40 filas de resultado (13..52) —
 * cada una con el mismo estilo/fusiones de la fila 13 del original — ocultas
 * salvo la primera; este servicio revela y llena solo las que hagan falta.
 *
 * A diferencia de los demás agentes de plantilla Excel, "Iluminación" es un monitoreo por
 * PUNTO (hasta 40 por cadena, no un solo cassette), y cada punto trae hasta
 * dos fotos propias — por eso, a diferencia de Arsénico/Dosimetría/Polvo
 * (anclas de imagen fijas), aquí las fotos se reparten en la hoja
 * "Registro Fotográfico" en una cuadrícula de 4 puntos por fila-bloque que
 * arma este servicio, no la plantilla.
 */

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

const PRIMERA_FILA_RESULTADO = 13;
const TOTAL_FILAS_RESULTADO = 40;
const ULTIMA_FILA_RESULTADO = PRIMERA_FILA_RESULTADO + TOTAL_FILAS_RESULTADO - 1; // 52
const FILA_FOOTER_1 = ULTIMA_FILA_RESULTADO + 1; // 53
const FILA_FOOTER_2 = FILA_FOOTER_1 + 1; // 54

const CELDAS = {
  codigoCadena: 'C5',
  areaUbicacion: 'C6',
  fechaMuestreo: 'J6',
  luxometroMarcaModelo: 'A9',
  luxometroNumeroSerie: 'D9',
  rangoLux: 'E9',
  horaInicio: 'G9',
  horaFin: 'K9',
  tiempoTotalMin: 'O9',
  responsableEvaluacion: 'C53',
  supervisorResponsable: 'G53',
  responsableRevision: 'M53',
} as const;

/** Columnas de una fila de resultado (13..52), en el mismo orden del formato oficial. */
const COLS_RESULTADO = {
  item: 'A',
  puntoReferencial: 'B',
  puestosActividades: 'D',
  tipoLuminaria: 'F',
  max: 'H',
  min: 'I',
  avg: 'J',
  nivelLux: 'K',
  tipoNivel: 'L',
  desviacionLux: 'M',
  estado: 'N',
  descripcionAmbiente: 'O',
} as const;

/**
 * Cuadrícula de "Registro Fotográfico": 4 puntos por fila-bloque, cada uno en
 * una franja de 6 columnas (0-indexado, igual reparto visual que el Excel
 * real del cliente — bloques de fila cada 13 filas, de a 4 puntos por fila).
 * Fila 0 del bloque = rótulo "Item NN"; filas 1-11 = las dos fotos, una al
 * lado de la otra (3 columnas cada una).
 */
const FOTO_ITEMS_POR_FILA = 4;
const FOTO_ANCHO_ITEM = 6;
const FOTO_ALTO_BLOQUE = 13;

function anclaFotoItem(indice0: number): { rotulo: Ancla; foto1: Ancla; foto2: Ancla; fotoUnica: Ancla } {
  const bloqueFila = Math.floor(indice0 / FOTO_ITEMS_POR_FILA);
  const bloqueCol = indice0 % FOTO_ITEMS_POR_FILA;
  const filaBase = bloqueFila * FOTO_ALTO_BLOQUE;
  const colBase = bloqueCol * FOTO_ANCHO_ITEM;
  return {
    rotulo: { tl: { col: colBase, row: filaBase }, br: { col: colBase + FOTO_ANCHO_ITEM, row: filaBase + 1 } },
    foto1: { tl: { col: colBase, row: filaBase + 1 }, br: { col: colBase + 3, row: filaBase + FOTO_ALTO_BLOQUE } },
    foto2: { tl: { col: colBase + 3, row: filaBase + 1 }, br: { col: colBase + FOTO_ANCHO_ITEM, row: filaBase + FOTO_ALTO_BLOQUE } },
    // Cuando el punto trae una sola foto, ocupa el ancho completo del ítem en
    // vez de quedarse pegada a la mitad izquierda (que es lo que pasaba antes
    // reusando siempre `foto1`) — así queda centrada en su celda, no lopsided.
    fotoUnica: { tl: { col: colBase, row: filaBase + 1 }, br: { col: colBase + FOTO_ANCHO_ITEM, row: filaBase + FOTO_ALTO_BLOQUE } },
  };
}

/** `fotoNombre` de las fotos de un punto de monitoreo, igual criterio que `iluminacion/page.tsx`. */
function nombreFotoResultado(idx: number, slot: 1 | 2): string {
  return `Resultado ${idx + 1} - Foto ${slot}`;
}

/**
 * Colores de "Desviación en Lux" / "Estado" según cumple o no cumple —
 * mismos pares fondo/texto que el Excel real del cliente traía como formato
 * condicional (rojo `FFF9BAA9`/`FFFF0000` para NO CUMPLE, verde
 * `FFC6EFCE`/`FF006100` para SI CUMPLE, este último el mismo verde
 * "Good"/estándar de Excel). Se pintan por código en vez de con una regla de
 * formato condicional para no repetir el problema real de la sesión del
 * 2026-08-20: esas reglas venían heredadas del Excel original sin re-escalar
 * a las 40 filas de la plantilla extendida, y una de ellas (con rango hasta
 * la fila 1 048 576) contribuyó a que el archivo saliera corrupto en Excel.
 * Pintar la celda ya resuelta es más simple y no depende de que Excel
 * reevalúe nada.
 */
const COLOR_NO_CUMPLE = { fill: 'FFF9BAA9', fuente: 'FFFF0000' } as const;
const COLOR_SI_CUMPLE = { fill: 'FFC6EFCE', fuente: 'FF006100' } as const;

function colorearEstado(cell: ExcelJS.Cell, estado: string) {
  const color = estado === 'NO CUMPLE' ? COLOR_NO_CUMPLE : estado === 'SI CUMPLE' ? COLOR_SI_CUMPLE : null;
  if (!color) return;
  // `duplicateRow` clona el `style` de cada celda por REFERENCIA entre las
  // 40 filas de la plantilla (verificado: `ws.getCell('M13').style ===
  // ws.getCell('M14').style` antes de tocar nada) — sin clonarlo acá,
  // colorear una fila reescribe el color en las demás 39 también (todas
  // apuntan al mismo objeto), y en el archivo final solo se ve el color de
  // la última fila que se procesó.
  cell.style = { ...cell.style };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color.fill } };
  cell.font = { ...(cell.font ?? {}), color: { argb: color.fuente } };
}

const PLANTILLA = 'cadena-iluminacion-plantilla.xlsx';

@Injectable()
export class IluminacionPlantillaExportService {
  private readonly logger = new Logger(IluminacionPlantillaExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(`No se encontró la plantilla Excel CEN.SN-01 (${PLANTILLA}).`);
    }
    return encontrada;
  }

  private async obtenerDatos(fichaId: string) {
    const [row] = await this.db
      .select({
        ficha: fichasMonitoreo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: nombreAgenteDeFicha,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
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

  private fmtFecha(v: unknown): string {
    const s = String(v ?? '').slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
  }

  private hhmm(v: unknown): string {
    const s = String(v ?? '');
    return /^\d{2}:\d{2}/.test(s) ? s.slice(0, 5) : s;
  }

  /** "07:30" -> Date con la epoch de Excel, igual criterio que los demás exportadores de plantilla Excel
   *  (el Excel real guarda estas horas como valor de hora con `numFmt`, no como texto). */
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
    const tecnica = obj(da.informacionTecnica);
    const num = (v: unknown): number | string => {
      if (v === null || v === undefined || v === '') return '';
      const n = Number(v);
      return Number.isNaN(n) ? String(v) : n;
    };

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(this.plantillaPath());
    const ws = wb.worksheets[0];
    const wsFoto = wb.worksheets[1];

    const set = (addr: string, valor: unknown) => {
      if (valor === null || valor === undefined || valor === '') return;
      ws.getCell(addr).value = valor as ExcelJS.CellValue;
    };

    // ── A. Datos de la evaluación ───────────────────────────────────────────
    set(CELDAS.codigoCadena, f.codigoCadena);
    set(CELDAS.areaUbicacion, da.areaUbicacion ?? f.puestoEvaluado);
    set(CELDAS.fechaMuestreo, this.fmtFecha(f.fechaCampo));

    // ── B. Información técnica ──────────────────────────────────────────────
    set(CELDAS.luxometroMarcaModelo, tecnica.luxometroMarcaModelo);
    set(CELDAS.luxometroNumeroSerie, tecnica.luxometroNumeroSerie);
    set(CELDAS.rangoLux, num(tecnica.rangoLux));
    set(CELDAS.horaInicio, this.horaExcel(f.horaInicio));
    set(CELDAS.horaFin, this.horaExcel(f.horaFin));
    // La plantilla real trae `O9` con formato de hora heredado de su fórmula
    // original (duración = hora fin − hora inicio); acá es un conteo plano de
    // minutos ("45"), así que sin resetear el numFmt Excel lo reinterpreta
    // como fecha serial (45 → 13/02/1900) en vez de mostrar "45".
    if (tecnica.tiempoTotalMin != null && tecnica.tiempoTotalMin !== '') {
      const celda = ws.getCell(CELDAS.tiempoTotalMin);
      celda.value = num(tecnica.tiempoTotalMin) as ExcelJS.CellValue;
      celda.numFmt = '0';
    }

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
      set(`${COLS_RESULTADO.puntoReferencial}${fila}`, r.puntoReferencial);
      set(`${COLS_RESULTADO.puestosActividades}${fila}`, r.puestosActividades);
      set(`${COLS_RESULTADO.tipoLuminaria}${fila}`, r.tipoLuminaria);
      set(`${COLS_RESULTADO.max}${fila}`, num(r.max));
      set(`${COLS_RESULTADO.min}${fila}`, num(r.min));
      set(`${COLS_RESULTADO.avg}${fila}`, num(r.avg));
      set(`${COLS_RESULTADO.nivelLux}${fila}`, num(r.nivelLux));
      set(`${COLS_RESULTADO.tipoNivel}${fila}`, r.tipoNivel);
      set(`${COLS_RESULTADO.desviacionLux}${fila}`, num(r.desviacionLux));
      set(`${COLS_RESULTADO.estado}${fila}`, r.estado);
      if (typeof r.estado === 'string') {
        colorearEstado(ws.getCell(`${COLS_RESULTADO.desviacionLux}${fila}`), r.estado);
        colorearEstado(ws.getCell(`${COLS_RESULTADO.estado}${fila}`), r.estado);
      }
      set(`${COLS_RESULTADO.descripcionAmbiente}${fila}`, r.descripcionAmbiente);
    });

    // ── D. Responsables ──────────────────────────────────────────────────────
    set(CELDAS.responsableEvaluacion, da.responsableEvaluacion);
    set(CELDAS.supervisorResponsable, da.supervisorResponsable);
    set(CELDAS.responsableRevision, da.responsableRevision);

    // ── Registro fotográfico ────────────────────────────────────────────────
    this.insertarFotos(wb, wsFoto, resultados.length, d.fotos);

    const nombreBase = (f.codigoCadena || `iluminacion-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
    return { wb, nombreBase };
  }

  private insertarFotos(
    wb: ExcelJS.Workbook,
    wsFoto: ExcelJS.Worksheet,
    cantidadPuntos: number,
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
      wsFoto.addImage(imageId, anclaNativa(wsFoto, ancla) as any);
      return true;
    };

    let itemsConFoto = 0;
    for (let idx = 0; idx < cantidadPuntos; idx++) {
      const foto1 = fotos.find((ft) => ft.fotoNombre === nombreFotoResultado(idx, 1));
      const foto2 = fotos.find((ft) => ft.fotoNombre === nombreFotoResultado(idx, 2));
      if (!foto1 && !foto2) continue;

      const { rotulo, foto1: anclaFoto1, foto2: anclaFoto2, fotoUnica } = anclaFotoItem(itemsConFoto);
      const colIni = String.fromCharCode(65 + rotulo.tl.col);
      const colFin = String.fromCharCode(65 + rotulo.br.col - 1);
      const filaRotulo = rotulo.tl.row + 1;
      wsFoto.mergeCells(`${colIni}${filaRotulo}:${colFin}${filaRotulo}`);
      wsFoto.getCell(`${colIni}${filaRotulo}`).value = `Item ${String(idx + 1).padStart(2, '0')}`;
      wsFoto.getCell(`${colIni}${filaRotulo}`).font = { bold: true };
      wsFoto.getCell(`${colIni}${filaRotulo}`).alignment = { horizontal: 'center', vertical: 'middle' };

      if (foto1 && foto2) {
        agregar(foto1.fotoUrl, anclaFoto1);
        agregar(foto2.fotoUrl, anclaFoto2);
      } else if (foto1 || foto2) {
        // Un solo punto con una sola foto: centrada en el ancho completo del
        // ítem, no pegada a la mitad izquierda.
        agregar((foto1 ?? foto2)!.fotoUrl, fotoUnica);
      }
      itemsConFoto++;
    }
  }
}
