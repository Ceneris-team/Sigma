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
 * Exporta la cadena de Ácido Sulfúrico (Neblinas Ácidas) con plantilla Excel en el
 * formato oficial del cliente. La plantilla `templates/cadena-neblina-acida-plantilla.xlsx`
 * se derivó celda por celda del Excel emitido real
 * `30.07_NAC-01_Laboratorio Quimico y Caracterizacion_Supervisor Mantenimiento
 * Mecánico_66798.xlsx` (compartido 2026-08-12), vaciando solo las celdas de
 * dato y purgando las 3 fotos reales (trabajador + 2 dispositivos de
 * calibración): queda solo el logo, ~23 KB.
 *
 * ⚠ RECONSTRUIDA 2026-08-12: la plantilla anterior (50 columnas, derivada de
 * `27.01_NAC-01_..._74454.xlsx`) quedó OBSOLETA — el cliente migró a un
 * formato más angosto de 46 columnas, el mismo que ya usan Ácido Inorgánico
 * Volátil, Gases SO2/H2S y Gases VOC Blackline (confirmado comparando
 * celda por celda contra ambos Excel reales: cada campo de esta cadena cae
 * exactamente en la misma dirección que en Ácido Inorgánico Volátil). Si
 * llega una cadena vieja con el layout de 50 columnas, este mapeo ya NO
 * sirve — pero no debería volver a pasar: el cliente ya no genera ese
 * formato.
 *
 * A diferencia de Ácido Inorgánico Volátil, en ESTE archivo real:
 * - La fecha (`C19`) y las horas (`C45`/`D45`/`L45`) son celdas de TEXTO, no
 *   de fecha/hora con `numFmt` — se escriben como texto plano.
 * - `AQ36` (promedio de calibración) y `C53` (tiempo total agregado) son
 *   celdas PLANAS, no fórmulas: se calculan en TypeScript y se escriben
 *   directamente. `K53` (volumen de aire) SÍ es fórmula (`=AQ36*C53`) y se
 *   conserva intacta — Excel la recalcula sola a partir de lo que sí se
 *   escribe.
 *
 * ⚠ Igual que en Arsénico, Humos Metálicos y Plomo hay **una sola
 * plantilla**: la sección A de este formato no tiene celda de "NÚMERO
 * EQUIPO" en el Excel real (no se usó en esta cadena), pero el formulario de
 * campo sí lo pide — se conserva el toggle "Estado del Equipo Línea Amarilla
 * o Pesado" / "Verificación de Controles Implementados" por si algún día se
 * usa.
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
  // A. Condiciones ambientales + protector respiratorio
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
  promedioCalibracion: 'AQ36',
  metodologiaMuestreo: 'C37',
  medioMuestreo: 'F37',
  ciclon: 'N37',
  flujoEvaluacion: 'U37',
  leo: 'V39',
  periodoEvaluacion: 'C40',
  estatusOperacion: 'G40',
  estrategiaMuestreo: 'O40',
  // C. Resultados de evaluación
  horaInicio: 'C45',
  horaFin: 'D45',
  tiempoTotalTexto: 'L45',
  tiempoTotalMinCassette: 'M45',
  codigoFiltro: 'P45',
  descripcionActividades: 'T45',
  observaciones: 'AC45',
  fuentesExposicion: 'AC49',
  tituloEstadoEquipo: 'AI44',
  estadoEquipoFilas: [
    { campo: 'AI45', bueno: 'AN45', deficiente: 'AP45', detalles: 'AT45' },
    { campo: 'AI46', bueno: 'AN46', deficiente: 'AP46', detalles: 'AT46' },
    { campo: 'AI47', bueno: 'AN47', deficiente: 'AP47', detalles: 'AT47' },
    { campo: 'AI48', bueno: 'AN48', deficiente: 'AP48', detalles: 'AT48' },
  ],
  otros: 'AN49',
  comentariosAdicionales: 'AN50',
  zonasTrabajo: 'AN51',
  tiempoTotalMin: 'C53',
  volumenAire: 'K53',
  actividadMayorInfluencia: 'S53',
  fuenteExposicionAsociada: 'AB53',
  consideraciones: ['AI53', 'AI54', 'AI55', 'AI56'],
  // D. Registro fotográfico y responsables
  responsableEvaluacion: 'H63',
  supervisorResponsable: 'X63',
  responsableRevision: 'AM63',
} as const;

const TEXTO_SIN_FOTOS = 'No se cuenta con registro fotográfico';
const CELDA_SIN_FOTOS = 'C61';

const IMAGENES = {
  /** "REGISTRO FOTOGRÁFICO" de la sección A: merge `W9:AD25`. */
  registroFotografico: { tl: { col: 22, row: 8 }, br: { col: 30, row: 25 } } as Ancla,
  /** Recuadros bajo TASA DE FLUJO: `AA35:AE40` y `AH35:AN40`. */
  precalibracion: { tl: { col: 26, row: 34 }, br: { col: 31, row: 40 } } as Ancla,
  postcalibracion: { tl: { col: 33, row: 34 }, br: { col: 40, row: 40 } } as Ancla,
  /** "D. REGISTRO FOTOGRÁFICO - AMBIENTE DE TRABAJO": fila 60 (sin fusionar,
   *  alta y ancha, igual que en Ácido Inorgánico Volátil y Gases SO2/H2S). */
  ambiente: { tl: { col: 2, row: 59 }, br: { col: 46, row: 60 } } as Ancla,
};

const MAX_FOTOS_AMBIENTE = 4;
const PLANTILLA = 'cadena-neblina-acida-plantilla.xlsx';

/**
 * Reparte un ancla en N cajas iguales a lo ancho, por PUNTOS visibles de
 * columna. Igual que en el resto de agentes de esta familia (Ácido
 * Inorgánico Volátil, Gases SO2/H2S): sin un Excel real con 2+ fotos de
 * ambiente para calcar los cortes a mano, se calculan proporcionalmente.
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
export class NeblinaAcidaExportService {
  private readonly logger = new Logger(NeblinaAcidaExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(): string {
    const candidatos = [
      join(process.cwd(), 'templates', PLANTILLA),
      join(__dirname, '..', '..', '..', 'templates', PLANTILLA),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(
        `No se encontró la plantilla Excel de Neblina Ácida (${PLANTILLA}).`,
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

  /** `2026-01-27` -> `27/01/2026`. En este formato la fecha (`C19`) es una
   *  celda de TEXTO, no una celda de fecha con `numFmt`. */
  private fechaTexto(v: unknown): string {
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

    // Shape anidado de Neblina Ácida, con la forma plana (estilo Polvo) de respaldo.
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
    set(CELDAS.fecha, this.fechaTexto(f.fechaCampo));
    set(CELDAS.jornadaLaboral, dato('jornadaLaboral'));
    set(CELDAS.regimen, dato('regimen'));

    // Las tres van con la unidad ya incluida en el texto ("21 °C", "1028.1
    // hPa", "14 %"), tal como las escribe el cliente en el Excel real.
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
    // En el Excel real es celda NUMÉRICA, no texto.
    set(CELDAS.numeroSerieBomba, num(dato('numeroSerieBomba', tecnica)));
    set(CELDAS.calibrador, dato('calibrador', tecnica));
    const pre = num(dato('precalibracion', tecnica));
    const post = num(dato('postcalibracion', tecnica));
    set(CELDAS.precalibracion, pre);
    set(CELDAS.postcalibracion, post);
    // `AQ36` es el promedio de pre/post en el Excel real: es una celda PLANA
    // (no fórmula) en este formato, así que se calcula y se escribe.
    const promedio = num(dato('promedioCalibracion', tecnica));
    const promedioCalculado =
      typeof pre === 'number' && typeof post === 'number'
        ? Math.round(((pre + post) / 2) * 100000) / 100000
        : typeof promedio === 'number'
          ? promedio
          : null;
    set(CELDAS.promedioCalibracion, promedioCalculado);
    set(CELDAS.metodologiaMuestreo, dato('metodologiaMuestreo', tecnica));
    set(CELDAS.medioMuestreo, dato('medioMuestreo', tecnica));
    set(CELDAS.ciclon, dato('ciclon', tecnica));
    // En el Excel real esta celda es TEXTO ("2"), no numérica.
    const flujo = dato('flujoEvaluacion', tecnica);
    set(CELDAS.flujoEvaluacion, flujo != null ? String(flujo) : null);
    // `V39` no es un número: es el bloque de límites recalculados de los
    // ácidos que trae el formato oficial (ver `LEO_12_HORAS` en la pantalla).
    set(CELDAS.leo, dato('leo', tecnica));
    set(CELDAS.periodoEvaluacion, dato('periodoEvaluacion', tecnica));
    set(CELDAS.estatusOperacion, dato('estatusOperacion', tecnica));
    set(CELDAS.estrategiaMuestreo, dato('estrategiaMuestreo', tecnica));

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const muestreoRaw = dato('muestreo', resultados);
    const muestreo: any[] = Array.isArray(muestreoRaw) ? muestreoRaw : [];
    const primera = muestreo[0];
    if (primera) {
      // Horas como TEXTO ("08:00"), igual que el Excel real de este agente.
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
          `Neblina Ácida solo tiene una fila de muestreo: se exportó el primero.`,
      );
    }
    set(CELDAS.fuentesExposicion, dato('fuentesExposicion', resultados));

    // Mismo criterio que Dosimetría/Arsénico/Plomo: el encabezado se deriva de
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
      // Las tres casillas que no llevan dato salen con "-", no en blanco: es
      // como rellena el cliente su formato (las 4 filas del Excel real salen
      // con "-" en el control, en BUENO y en DEFICIENTE cuando no hay ningún
      // control que evaluar, y "No Aplica" en detalles).
      set(fila.campo, e.campo || '-');
      set(fila.bueno, e.bueno ? 'X' : '-');
      set(fila.deficiente, e.deficiente ? 'X' : '-');
      set(fila.detalles, e.detalles);
    });
    set(CELDAS.otros, dato('otrosEquipo', resultados));
    set(CELDAS.comentariosAdicionales, dato('comentariosAdicionales', resultados));
    set(CELDAS.zonasTrabajo, dato('zonasTrabajo', resultados));

    // `C53` (tiempo total agregado) es celda PLANA en este formato (no
    // fórmula): se escribe directo. `K53` (volumen de aire) SÍ es fórmula
    // (`=AQ36*C53`) y se deja intacta — Excel la recalcula sola.
    const tiempoTotal = num(dato('tiempoTotalMin', resultados));
    set(CELDAS.tiempoTotalMin, tiempoTotal);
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

    const nombreBase = (f.codigoCadena || `neblina-acida-${fichaId}`).replace(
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

    // Registro fotográfico de la sección A: una o dos fotos del puesto.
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

    // Precalibración / postcalibración: mismas etiquetas que el resto de
    // agentes de esta familia.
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
