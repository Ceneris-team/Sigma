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
 * Anclas (col/fila 0-indexadas) de cada imagen en la plantilla CEN.VB-01, extraídas
 * del Excel emitido de referencia (20.07_VIBCC-01_..._73065.xlsx) con
 * `ws.getImages()`. `br` es un límite EXCLUSIVO (mismo cuidado que en Dosimetría):
 * los valores de ExcelJS ya vienen así de fábrica (p.ej. `25.99999...` en vez de
 * `26`), así que basta redondear al entero más cercano.
 */
const ANCLAS_IMAGEN: Record<string, { tl: { col: number; row: number }; br: { col: number; row: number } }> = {
  'Fotografía 1': { tl: { col: 18, row: 7 }, br: { col: 26, row: 17 } },
  'Fotografía 2': { tl: { col: 27, row: 7 }, br: { col: 36, row: 17 } },
};
/**
 * El gráfico ancla su `to` en la MISMA fila que el `from` (fila 45 = índice 44,
 * la fila del monitoreo mide 339.75 pt de alto): el `rowOff` de 4305300 EMU
 * (339 pt) es lo que da la altura real, no un salto a otra fila. Se calculó a
 * mano desde el XML crudo (`xl/drawings/drawing1.xml`) porque `ws.getImages()`
 * devuelve `br.col = -Infinity` para esta imagen en particular (algo en el
 * ancho de la columna 43 hace que ExcelJS falle al calcularlo).
 */
const ANCLA_GRAFICO = { tl: { col: 8, row: 44 }, br: { col: 43, row: 44 + 339 / 339.75 } };
/** Los tres bloques de "Registro fotográfico - ambiente de trabajo" (fila 49/leyenda fila 51). */
const ANCLAS_AMBIENTE = [
  { tl: { col: 8, row: 48 }, br: { col: 14, row: 49 }, leyenda: 'I51' },
  { tl: { col: 19, row: 48 }, br: { col: 30, row: 49 }, leyenda: 'T51' },
  { tl: { col: 33, row: 48 }, br: { col: 46, row: 49 }, leyenda: 'AH51' },
];

/**
 * "Coeficiente de frecuencia" ponderación por eje: X/Y horizontales usan Wd, Z
 * (vertical) usa Wk. Es un valor fijo de la norma ISO 2631-1 para cuerpo
 * completo, no un dato variable — el Excel emitido de referencia lo trae
 * exactamente así (Wd/Wd/Wk) y el propio reporte HVM200 del vibrómetro también
 * (línea "Ponderacion" del PDF).
 */
const PONDERACION_EJE = { x: 'Wd', y: 'Wd', z: 'Wk' } as const;

@Injectable()
export class VibracionPlantillaExportService {
  private readonly logger = new Logger(VibracionPlantillaExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', 'cadena-vibracion-plantilla.xlsx'),
      join(__dirname, '..', '..', '..', 'templates', 'cadena-vibracion-plantilla.xlsx'),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException('No se encontró la plantilla Excel CEN.VB-01.');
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

  /** dd/mm/aaaa a partir de un date de Postgres, o de una fecha "YYYY-MM-DD" ya en texto. */
  private fmtFecha(v: unknown): string {
    const s = String(v ?? '').slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
  }

  private hhmm(v: unknown): string {
    const s = String(v ?? '');
    return /^\d{2}:\d{2}/.test(s) ? s.slice(0, 5) : s;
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
    const num = (v: unknown): number | string => {
      if (v === null || v === undefined || v === '') return '';
      const n = Number(v);
      return Number.isNaN(n) ? String(v) : n;
    };

    // ── A. Datos del puesto y personal evaluado ─────────────────────────────
    set('F4', f.codigoCadena);
    set('AN4', d.clienteRazonSocial ?? d.proyectoNombre);
    set('B7', da.superintendencia);
    set('G7', da.supervisor);
    set('AN7', da.tareasPuesto);
    set('B10', f.puestoEvaluado);
    set('C10', num(da.numeroEquipo));
    set('G10', da.seg);
    set('B12', f.nombreEvaluado);
    set('G12', num(d.codSap));
    set('B14', this.fmtFecha(f.fechaCampo));
    set('B16', da.jornadaLaboral);
    set('G17', da.regimen);

    // ── B. Información técnica ──────────────────────────────────────────────
    set('N20', da.vibrometroModelo);
    set('AT20', num(da.numeroSerie));
    // "Cuerpo completo" o "Mano - Brazo": una marca excluye a la otra.
    if (da.tipoVibracion === 'Cuerpo Completo') set('N21', 'X');
    else if (da.tipoVibracion === 'Mano - Brazo') set('AT21', 'X');

    // Posición del colaborador: Sentado/Parado/Recostado, una sola marca.
    const FILA_POSICION: Record<string, number> = { Sentado: 23, Parado: 24, Recostado: 25 };
    const filaPosicion = FILA_POSICION[da.posicionColaborador as string];
    if (filaPosicion) set(`H${filaPosicion}`, 'X');

    // Ponderación (Wd/Wd/Wk): pasó de constante fija a campo editable del
    // formulario (2026-08-10). Si la ficha es de antes de ese cambio y no
    // trae `ponderacion` en datosAgente, se cae al valor ISO 2631-1 de siempre.
    const ponderacion = da.ponderacion ?? {};
    set('Y23', ponderacion.ejeX ?? PONDERACION_EJE.x);
    set('Y24', ponderacion.ejeY ?? PONDERACION_EJE.y);
    set('Y25', ponderacion.ejeZ ?? PONDERACION_EJE.z);
    // Coeficiente de frecuencia (factor k): ya no viaja envuelto en "serie1"
    // (nomenclatura vieja y confusa del formulario — nunca hubo una segunda
    // serie real, el reporte del vibrómetro solo trae un set de factores).
    // Fichas guardadas antes de ese cambio siguen leyéndose desde `.serie1`.
    const coefFrecuencia = da.coeficienteFrecuencia ?? {};
    const coefFrecuenciaLegacy = coefFrecuencia.serie1 ?? {};
    set('AT23', num(coefFrecuencia.ejeX ?? coefFrecuenciaLegacy.ejeX));
    set('AT24', num(coefFrecuencia.ejeY ?? coefFrecuenciaLegacy.ejeY));
    set('AT25', num(coefFrecuencia.ejeZ ?? coefFrecuenciaLegacy.ejeZ));

    set('AP26', this.hhmm(f.horaInicio));
    set('AP27', this.hhmm(f.horaFin));

    // Ciclo de trabajo: el formulario siempre tiene 2 filas, pero el Excel de
    // referencia solo numera la fila ("1"/"2") si esa fila tiene dato — la
    // segunda queda en blanco por completo si el monitorista no la llenó
    // (verificado: B30 sale `null`, no "2", cuando solo hay un ciclo).
    const obs: any[] = Array.isArray(da.dataObservaciones) ? da.dataObservaciones : [];
    const FILA_CICLO = [
      { fila: 29, numero: '1' },
      { fila: 30, numero: '2' },
    ];
    FILA_CICLO.forEach(({ fila, numero }, i) => {
      const o = obs[i];
      if (!o?.data && !o?.observaciones) return;
      set(`B${fila}`, numero);
      set(`D${fila}`, this.fmtFecha(o.data));
      set(`J${fila}`, o.observaciones);
    });

    set('J31', da.guanteAntivibracion);
    set('V31', da.guanteMarca);
    set('AV31', da.guanteUso);

    set('K33', da.marcaModelo);
    set('K34', da.fechaFuncionamiento);
    set('K35', da.tiempoMantenimiento);
    set('K36', da.tiempoUsoDia);

    // Estado de asiento del equipo línea amarilla o pesado (solo si opera equipo;
    // si no, estos campos ya llegan con "-" desde el formulario).
    if (da.sistemaAmortiguacionBueno) set('AJ33', 'X');
    if (da.sistemaAmortiguacionDeficiente) set('AO33', 'X');
    set('AQ33', da.sistemaAmortiguacion);
    if (da.estadoAsientoBueno) set('AJ34', 'X');
    if (da.estadoAsientoDeficiente) set('AO34', 'X');
    set('AQ34', da.estadoAsiento);
    set('AD35', da.otros);
    set('AJ36', da.estadoViasSuperficie);

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const aeq = da.aeq ?? {};
    set('B40', num(aeq.ejeX));
    set('L40', num(aeq.ejeY));
    set('Z40', num(aeq.ejeZ));
    set('AM40', num(da.nivelAccion));
    const aeq8 = da.aeq8 ?? {};
    set('B42', num(aeq8.ejeX));
    set('L42', num(aeq8.ejeY));
    set('Z42', num(aeq8.ejeZ));
    set('AM42', num(da.lmp));

    // ── D. Responsables ──────────────────────────────────────────────────────
    set('E53', da.responsableEvaluacion);
    set('U53', da.supervisorResponsable);
    set('AR53', da.responsableRevision);

    // ── Imágenes ─────────────────────────────────────────────────────────────
    this.insertarImagenes(wb, ws, d.fotos);

    const nombreBase = (f.codigoCadena || `vibracion-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
    return { wb, nombreBase };
  }

  private insertarImagenes(
    wb: ExcelJS.Workbook,
    ws: ExcelJS.Worksheet,
    fotos: { fotoUrl: string; fotoNombre: string | null; orden: number | null }[],
  ) {
    const set = (addr: string, valor: unknown) => {
      if (valor === null || valor === undefined || valor === '') return;
      ws.getCell(addr).value = valor as ExcelJS.CellValue;
    };

    const agregar = (
      ruta: string,
      ancla: { tl: { col: number; row: number }; br: { col: number; row: number } },
    ) => {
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
    // 1) Slots con nombre fijo (fotografía 1/2, gráfico histórico)
    const nombreFijo = { ...ANCLAS_IMAGEN, 'Gráfico Histórico de Vibración en Minutos': ANCLA_GRAFICO };
    for (const [nombre, ancla] of Object.entries(nombreFijo)) {
      const idx = fotos.findIndex((ft, i) => !usadas.has(i) && ft.fotoNombre === nombre);
      if (idx >= 0) {
        if (agregar(fotos[idx].fotoUrl, ancla)) usadas.add(idx);
      }
    }
    // 2) El resto va al registro fotográfico del ambiente, con su leyenda
    const restantes = fotos.filter((_, i) => !usadas.has(i));
    ANCLAS_AMBIENTE.forEach((ancla, i) => {
      const ft = restantes[i];
      if (!ft) return;
      if (agregar(ft.fotoUrl, ancla)) set(ancla.leyenda, ft.fotoNombre ?? '');
    });
    if (restantes.length > ANCLAS_AMBIENTE.length) {
      const sobran = restantes.slice(ANCLAS_AMBIENTE.length).map((f) => f.fotoNombre ?? '(sin nombre)');
      this.logger.warn(
        `La ficha tiene ${restantes.length} fotos de ambiente y el formato solo admite ` +
          `${ANCLAS_AMBIENTE.length}. No se exportaron: ${sobran.join(', ')}`,
      );
    }
  }
}
