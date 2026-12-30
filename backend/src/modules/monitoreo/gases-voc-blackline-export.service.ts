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
 * Exporta la cadena de Gases VOC Blackline con plantilla Excel en el formato
 * oficial del cliente (`CEN.GAS-01.1`, distinto del `CEN.DS-01.1` de Gases
 * VOC con bomba). La plantilla `templates/cadena-gases-voc-blackline-plantilla.xlsx`
 * se derivó celda por celda del Excel emitido real
 * `07.08_VOC-01_Pta Confiable Area Humeda C2_Técnico Mto Mecánico -
 * Moly_9990410391.xlsx` (compartido 2026-08-12), vaciando solo las celdas de
 * dato y purgando las 3 fotos reales (trabajador, ambiente y la gráfica del
 * analito): queda solo el logo, ~26 KB.
 *
 * A diferencia de Gases VOC (con bomba), este formato NO tiene sección
 * "Información Técnica" de bomba/calibrador/ciclón: el equipo es de lectura
 * directa (Modelo + Número de Serie), y tampoco trae "Actividad de Mayor
 * Influencia" ni "Fuente de Exposición Asociada" al pie de Resultados de
 * Evaluación — salta directo a "RESULTADOS DE MONITOREO DE GASES (VOC)".
 *
 * ⚠ La plantilla trae **una sola fila de muestreo** (bloque de la fila 22) y
 * **una sola fila de resultado de gas** (fila 31, el analito Isobutileno):
 * si la ficha trae más de un tramo horario o más de un analito, se exporta
 * el primero de cada uno y se deja constancia en el log — mismo criterio que
 * el resto de agentes de plantilla Excel de esta familia (Neblina Ácida, SO2/H2S, Ácido
 * Inorgánico Volátil).
 *
 * Las horas de inicio/fin (`A22`/`B22`) son celdas de TIPO HORA reales. El
 * "Tiempo Total" (`C22`/`D22`) **no se escribe**: son fórmulas del propio
 * Excel (`=+B22-A22` y `=C22*24*60`) que la plantilla conserva intactas.
 */

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

/** Direcciones tomadas del Excel real (celda maestra de cada fusión). */
const CELDAS = {
  // A. Datos del puesto y personal evaluado
  codigoCadena: 'D3',
  superintendencia: 'A6',
  supervisor: 'D6',
  puestoSap: 'A8',
  seg: 'D8',
  nombreColaborador: 'A10',
  nRegistro: 'D10',
  fecha: 'A12',
  jornadaLaboral: 'A14',
  regimen: 'D15',
  // Condiciones ambientales + protector respiratorio
  temperatura: 'S6',
  presion: 'S7',
  humedad: 'S8',
  clima: 'S9',
  tipoProtector: 'S13',
  marcaModeloProtector: 'S14',
  filtrosUsados: 'S15',
  // B. Información técnica (equipo de lectura directa)
  modeloEquipo: 'A19',
  numeroSerieEquipo: 'C19',
  metodologiaMuestreo: 'E19',
  periodoEvaluacion: 'J19',
  estatusOperacion: 'L19',
  estrategiaMuestreo: 'O19',
  twa: 'R19',
  // C. Resultados de evaluación (un solo tramo: fila 22)
  horaInicio: 'A22',
  horaFin: 'B22',
  descripcionActividades: 'E22',
  observaciones: 'M22',
  controlFilas: [
    { campo: 'N22', bueno: 'Q22', deficiente: 'R22', detalles: 'S22' },
    { campo: 'N23', bueno: 'Q23', deficiente: 'R23', detalles: 'S23' },
    { campo: 'N24', bueno: 'Q24', deficiente: 'R24', detalles: 'S24' },
    { campo: 'N25', bueno: 'Q25', deficiente: 'R25', detalles: 'S25' },
  ],
  fuentesExposicion: 'M26',
  otros: 'O26',
  comentariosAdicionales: 'Q27',
  zonaTransito: 'Q28',
  // Resultados de monitoreo de gases (VOC): un solo analito, fila 31
  agente: 'A31',
  max: 'B31',
  min: 'D31',
  avg: 'F31',
  // Responsables
  responsableEvaluacion: 'C37',
  supervisorResponsable: 'K37',
  responsableRevision: 'Q37',
} as const;

const IMAGENES = {
  /** "REGISTRO FOTOGRÁFICO" de la sección A: merge `G6:O15`. */
  registroFotografico: { tl: { col: 6, row: 5 }, br: { col: 14, row: 15 } } as Ancla,
  /** Gráfica del analito: merge `G31:S32`. */
  grafica: { tl: { col: 6, row: 30 }, br: { col: 19, row: 32 } } as Ancla,
  /** "D. REGISTRO FOTOGRÁFICO - AMBIENTE DE TRABAJO": fila 34 (`A34:S34`, sin
   *  fila de pie de foto aparte, igual que Gases SO2/H2S). */
  ambiente: { tl: { col: 0, row: 33 }, br: { col: 19, row: 34 } } as Ancla,
};

const MAX_FOTOS_AMBIENTE = 4;
const PLANTILLA = 'cadena-gases-voc-blackline-plantilla.xlsx';

/**
 * Reparte un ancla en N cajas iguales a lo ancho, por PUNTOS visibles de
 * columna. Igual que en Gases SO2/H2S y Ácido Inorgánico Volátil: sin un
 * Excel real con 2+ fotos para calcar los cortes a mano, se calculan.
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

/** Prefijo de `fotoNombre` de las gráficas del bloque VOC — mismo criterio
 *  que `gases-voc-blackline/page.tsx` (`nombreFotoGrafica`). */
const NOMBRE_FOTO_GRAFICA = 'Gráfica VOC';
const nombreFotoGrafica = (idx: number) => `${NOMBRE_FOTO_GRAFICA} ${idx + 1}`;

@Injectable()
export class GasesVocBlacklineExportService {
  private readonly logger = new Logger(GasesVocBlacklineExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(`No se encontró la plantilla Excel de Gases VOC Blackline (${PLANTILLA}).`);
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
    const tecnica = obj(da.informacionTecnica);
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
    set(CELDAS.nRegistro, num(d.codSap));
    set(CELDAS.fecha, this.fechaExcel(f.fechaCampo));
    set(CELDAS.jornadaLaboral, da.jornadaLaboral);
    set(CELDAS.regimen, da.regimen);

    set(CELDAS.temperatura, num(condiciones.temperatura));
    set(CELDAS.presion, num(condiciones.presion));
    const humedad = num(condiciones.humedad);
    set(CELDAS.humedad, typeof humedad === 'number' ? humedad / 100 : '');
    set(CELDAS.clima, condiciones.clima);
    set(CELDAS.tipoProtector, protector.tipo);
    set(CELDAS.marcaModeloProtector, protector.marcaModelo);
    set(CELDAS.filtrosUsados, protector.filtrosUsados);

    // ── B. Información técnica (equipo de lectura directa) ─────────────────
    set(CELDAS.modeloEquipo, tecnica.modeloEquipo);
    set(CELDAS.numeroSerieEquipo, num(tecnica.numeroSerieEquipo));
    set(CELDAS.metodologiaMuestreo, tecnica.metodologiaMuestreo);
    set(CELDAS.periodoEvaluacion, tecnica.periodoEvaluacion);
    set(CELDAS.estatusOperacion, tecnica.estatusOperacion);
    set(CELDAS.estrategiaMuestreo, tecnica.estrategiaMuestreo);
    set(CELDAS.twa, tecnica.twa);

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const muestreoRaw = resultados.muestreo;
    const muestreo: any[] = Array.isArray(muestreoRaw) ? muestreoRaw : [];
    const primera = muestreo[0];
    if (primera) {
      set(CELDAS.horaInicio, this.horaExcel(primera.horaInicio));
      set(CELDAS.horaFin, this.horaExcel(primera.horaFin));
      set(CELDAS.descripcionActividades, primera.descripcionActividades);
      set(CELDAS.observaciones, primera.observaciones);
    }
    if (muestreo.length > 1) {
      this.logger.warn(
        `La ficha ${fichaId} tiene ${muestreo.length} tramos y el formato de ` +
          `Gases VOC Blackline solo tiene una fila de muestreo: se exportó el primero.`,
      );
    }
    set(CELDAS.fuentesExposicion, resultados.fuentesExposicion);

    const controlesRaw = resultados.estadoEquipo;
    const controles: any[] = Array.isArray(controlesRaw) ? controlesRaw : [];
    CELDAS.controlFilas.forEach((fila, i) => {
      const c = controles[i];
      if (!c) return;
      set(fila.campo, c.campo || '-');
      set(fila.bueno, c.bueno ? 'X' : '-');
      set(fila.deficiente, c.deficiente ? 'X' : '-');
      set(fila.detalles, c.detalles);
    });
    set(CELDAS.otros, resultados.otrosEquipo);
    set(CELDAS.comentariosAdicionales, resultados.comentariosAdicionales);
    set(CELDAS.zonaTransito, resultados.zonasTrabajo);

    // ── Resultados de monitoreo de gases (VOC) ──────────────────────────────
    const monitoreoRaw = resultados.monitoreoGases;
    const monitoreoGases: any[] = Array.isArray(monitoreoRaw) ? monitoreoRaw : [];
    const primerGas = monitoreoGases[0];
    if (primerGas) {
      set(CELDAS.agente, primerGas.agente);
      set(CELDAS.max, num(primerGas.max));
      set(CELDAS.min, num(primerGas.min));
      set(CELDAS.avg, num(primerGas.avg));
    }
    if (monitoreoGases.length > 1) {
      this.logger.warn(
        `La ficha ${fichaId} tiene ${monitoreoGases.length} analitos y el formato de ` +
          `Gases VOC Blackline solo tiene una fila de resultado: se exportó el primero.`,
      );
    }

    // ── Responsables ─────────────────────────────────────────────────────────
    set(CELDAS.responsableEvaluacion, da.responsableEvaluacion);
    set(CELDAS.supervisorResponsable, da.supervisorResponsable);
    set(CELDAS.responsableRevision, da.responsableRevision);

    // ── Imágenes ─────────────────────────────────────────────────────────────
    this.insertarImagenes(wb, ws, d.fotos);

    const nombreBase = (f.codigoCadena || `gases-voc-blackline-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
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

    // Gráfica del primer (único) analito exportado.
    const idxGrafica = fotos.findIndex((ft, i) => !usadas.has(i) && ft.fotoNombre === nombreFotoGrafica(0));
    if (idxGrafica >= 0 && agregar(fotos[idxGrafica].fotoUrl, IMAGENES.grafica)) usadas.add(idxGrafica);

    // ── Bloque D: de 1 a 4 fotos de ambiente, repartidas parejo ──────────────
    const restantes = fotos.filter((_, i) => !usadas.has(i) && !(fotos[i].fotoNombre ?? '').startsWith(NOMBRE_FOTO_GRAFICA));
    const cuantas = Math.min(restantes.length, MAX_FOTOS_AMBIENTE);
    if (cuantas > 0) {
      const cajas = repartirHorizontal(ws, IMAGENES.ambiente, cuantas);
      cajas.forEach((caja, i) => {
        const ft = restantes[i];
        if (ft) agregar(ft.fotoUrl, caja);
      });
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
