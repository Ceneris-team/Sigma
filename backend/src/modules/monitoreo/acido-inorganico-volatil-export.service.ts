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
 * Exporta la cadena de Ácido Inorgánico Volátil con plantilla Excel en el formato
 * oficial del cliente. La plantilla `templates/cadena-acido-inorganico-volatil-plantilla.xlsx`
 * se derivó celda por celda del Excel emitido real
 * `28.07_ACIV-01_Laboratorio Quimico y Caracterizacion_Técnico Lab. Químico
 * Abastecimiento de Reactivos_80284.xlsx` (compartido 2026-08-12), vaciando
 * solo las celdas de dato y purgando las 3 fotos reales (trabajador +
 * 2 dispositivos de calibración): queda solo el logo, ~23 KB.
 *
 * Misma familia que Neblina Ácida/Plomo/Arsénico: SÍ tiene sección
 * "B. Información Técnica" (bomba + filtro + calibración de flujo) y **una
 * sola fila de muestreo** (bloque de la fila 45 del Excel real) — si la
 * ficha trae más de un cassette, se exporta el primero.
 *
 * ⚠ El Excel real de este agente calcula "Hora de Finalización" y "Tiempo
 * Total" con una fórmula que asume una duración fija según la Jornada
 * Laboral (`=IF(C23="12 Horas","08:30","08:00")`), ignorando la hora real
 * que ponga el monitorista. Se decidió NO replicar esa fórmula (confirmado
 * con el usuario 2026-08-12): la Hora de Finalización y el Tiempo Total que
 * se exportan son los REALES que capturó el formulario, igual que en el
 * resto de agentes de plantilla Excel — se sobrescriben esas celdas con el dato real en vez
 * de dejar la fórmula original.
 *
 * El resto de fórmulas del Excel real SÍ se conservan intactas (no se
 * tocan): `AQ36` (promedio de calibración), `C53` (tiempo total, =M45) y
 * `K53` (volumen de aire, =AQ36*C53) — Excel las recalcula solas al abrir el
 * archivo a partir de las celdas de dato que sí se escriben (Y32/AG32 y
 * M45).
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
  // Condiciones ambientales + protector respiratorio
  temperatura: 'AR7',
  presion: 'AR10',
  humedad: 'AR12',
  clima: 'AR14',
  tipoProtector: 'AR20',
  marcaModeloProtector: 'AR22',
  filtrosUsados: 'AR24',
  // B. Información técnica
  bombaModelo: 'C31',
  numeroSerieBomba: 'F31',
  calibrador: 'N31',
  precalibracion: 'Y32',
  postcalibracion: 'AG32',
  metodologiaMuestreo: 'C37',
  medioMuestreo: 'F37',
  ciclon: 'N37',
  flujoEvaluacion: 'U37',
  leo: 'V39',
  periodoEvaluacion: 'C40',
  estatusOperacion: 'G40',
  estrategiaMuestreo: 'O40',
  // C. Resultados de evaluación (un solo cassette: fila 45)
  horaInicio: 'C45',
  horaFin: 'D45',
  tiempoTotalTexto: 'L45',
  tiempoTotalMinCassette: 'M45',
  codigoFiltro: 'P45',
  descripcionActividades: 'T45',
  observaciones: 'AC45',
  fuentesExposicion: 'AC49',
  controlFilas: [
    { campo: 'AI45', bueno: 'AN45', deficiente: 'AP45', detalles: 'AT45' },
    { campo: 'AI46', bueno: 'AN46', deficiente: 'AP46', detalles: 'AT46' },
    { campo: 'AI47', bueno: 'AN47', deficiente: 'AP47', detalles: 'AT47' },
    { campo: 'AI48', bueno: 'AN48', deficiente: 'AP48', detalles: 'AT48' },
  ],
  otros: 'AN49',
  comentariosAdicionales: 'AN50',
  zonaTransito: 'AN51',
  actividadMayorInfluencia: 'S53',
  fuenteExposicionAsociada: 'AB53',
  consideraciones: ['AI53', 'AI54', 'AI55', 'AI56'],
  // Responsables
  responsableEvaluacion: 'H63',
  supervisorResponsable: 'X63',
  responsableRevision: 'AM63',
} as const;

const TEXTO_SIN_FOTOS = 'No se cuenta con registro fotográfico';
const CELDA_SIN_FOTOS = 'C61';

const IMAGENES = {
  /** "REGISTRO FOTOGRÁFICO" de la sección A: merge `W9:AD25`. */
  registroFotografico: { tl: { col: 22, row: 8 }, br: { col: 30, row: 25 } } as Ancla,
  /** Recuadros bajo TASA DE FLUJO: `AA35:AE40` y `AG34:AO41`. */
  precalibracion: { tl: { col: 26, row: 34 }, br: { col: 31, row: 40 } } as Ancla,
  postcalibracion: { tl: { col: 32, row: 33 }, br: { col: 41, row: 41 } } as Ancla,
  /** "D. REGISTRO FOTOGRÁFICO - AMBIENTE DE TRABAJO": fila 60 (sin fusionar,
   *  alta y ancha, `C60:AT60` de facto — a diferencia de Gases SO2/H2S, aquí
   *  no está fusionada como una sola celda, pero se usa igual como un solo
   *  bloque). */
  ambiente: { tl: { col: 2, row: 59 }, br: { col: 46, row: 60 } } as Ancla,
};

const MAX_FOTOS_AMBIENTE = 4;
const PLANTILLA = 'cadena-acido-inorganico-volatil-plantilla.xlsx';

/**
 * Reparte un ancla en N cajas iguales a lo ancho, por PUNTOS visibles de
 * columna (no por número de columnas). Igual que en Gases SO2/H2S: sin un
 * Excel real con 2+ fotos de ambiente para calcar los cortes a mano, se
 * calculan proporcionalmente.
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
export class AcidoInorganicoVolatilExportService {
  private readonly logger = new Logger(AcidoInorganicoVolatilExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(`No se encontró la plantilla Excel de Ácido Inorgánico Volátil (${PLANTILLA}).`);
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

  /** Minutos -> valor de HORA de Excel (fracción de día desde la epoch 1899-12-30). */
  private duracionExcel(minutos: number | null): Date | null {
    if (minutos == null || Number.isNaN(minutos)) return null;
    const h = Math.floor(minutos / 60);
    const m = Math.round(minutos % 60);
    return new Date(Date.UTC(1899, 11, 30, h, m, 0));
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

    // `AR7`/`AR10` son celdas de TEXTO con la unidad ya incluida en el Excel
    // real ("23°C", "1027.1 hPa") — a diferencia de Gases SO2/H2S, donde son
    // numéricas con `numFmt`.
    const temperatura = condiciones.temperatura;
    const presion = condiciones.presion;
    set(CELDAS.temperatura, temperatura != null && temperatura !== '' ? `${temperatura}°C` : null);
    set(CELDAS.presion, presion != null && presion !== '' ? `${presion} hPa` : null);
    // `AR12` es numérica con formato `0%`: el monitorista escribe "12"
    // (queriendo decir 12 %), la celda guarda la fracción (0.12).
    const humedad = num(condiciones.humedad);
    set(CELDAS.humedad, typeof humedad === 'number' ? humedad / 100 : '');
    set(CELDAS.clima, condiciones.clima);
    set(CELDAS.tipoProtector, protector.tipo);
    set(CELDAS.marcaModeloProtector, protector.marcaModelo);
    set(CELDAS.filtrosUsados, protector.filtrosUsados);

    // ── B. Información técnica ──────────────────────────────────────────────
    set(CELDAS.bombaModelo, tecnica.bombaModelo);
    set(CELDAS.numeroSerieBomba, num(tecnica.numeroSerieBomba));
    set(CELDAS.calibrador, tecnica.calibrador);
    set(CELDAS.precalibracion, num(tecnica.precalibracion));
    set(CELDAS.postcalibracion, num(tecnica.postcalibracion));
    // `AQ36` (promedio) es fórmula del propio Excel: no se toca.
    set(CELDAS.metodologiaMuestreo, tecnica.metodologiaMuestreo);
    set(CELDAS.medioMuestreo, tecnica.medioMuestreo);
    set(CELDAS.ciclon, tecnica.ciclon);
    set(CELDAS.flujoEvaluacion, num(tecnica.flujoEvaluacion));
    set(CELDAS.leo, tecnica.leo);
    set(CELDAS.periodoEvaluacion, tecnica.periodoEvaluacion);
    set(CELDAS.estatusOperacion, tecnica.estatusOperacion);
    set(CELDAS.estrategiaMuestreo, tecnica.estrategiaMuestreo);

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const muestreoRaw = resultados.muestreo;
    const muestreo: any[] = Array.isArray(muestreoRaw) ? muestreoRaw : [];
    const primera = muestreo[0];
    if (primera) {
      set(CELDAS.horaInicio, this.horaExcel(primera.horaInicio));
      // Hora de Finalización y Tiempo Total REALES (no la fórmula del Excel
      // original, que asumía una duración fija según la jornada — ver nota
      // arriba y decisión del usuario 2026-08-12).
      set(CELDAS.horaFin, this.horaExcel(primera.horaFin));
      const minutos =
        typeof primera.tiempoTotalMin === 'number'
          ? primera.tiempoTotalMin
          : this.calcularMinutos(primera.horaInicio, primera.horaFin);
      set(CELDAS.tiempoTotalTexto, this.duracionExcel(minutos));
      set(CELDAS.tiempoTotalMinCassette, minutos);
      set(CELDAS.codigoFiltro, primera.codigoFiltro);
      set(CELDAS.descripcionActividades, primera.descripcionActividades);
      set(CELDAS.observaciones, primera.observaciones);
    }
    if (muestreo.length > 1) {
      this.logger.warn(
        `La ficha ${fichaId} tiene ${muestreo.length} cassettes y el formato de ` +
          `Ácido Inorgánico Volátil solo tiene una fila de muestreo: se exportó el primero.`,
      );
    }
    set(CELDAS.fuentesExposicion, resultados.fuentesExposicion);

    const controlesRaw = resultados.controles;
    const controles: any[] = Array.isArray(controlesRaw) ? controlesRaw : [];
    CELDAS.controlFilas.forEach((fila, i) => {
      const c = controles[i];
      if (!c) return;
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

    const nombreBase = (f.codigoCadena || `acido-inorganico-volatil-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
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

    // Precalibración / postcalibración.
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
