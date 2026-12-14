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
 * Anclas (col/fila 0-indexadas) de cada imagen en la plantilla CEN.DS-01.1, copiadas
 * del Excel emitido de referencia.
 *
 * OJO con `br`: es un límite **exclusivo**. Para que una imagen ocupe hasta la fila 73
 * inclusive hay que poner `br.row = 74`; con `br.row = 73` y `tl.row = 73` el ancla sale
 * de altura cero y la imagen queda invisible en Excel (así estaban los tres bloques del
 * registro fotográfico del ambiente, que por eso no aparecían).
 */
const ANCLAS_IMAGEN: Record<string, { tl: { col: number; row: number }; br: { col: number; row: number } }> = {
  'Fotografía 1': { tl: { col: 21, row: 7 }, br: { col: 32, row: 27 } },
  'Fotografía 2': { tl: { col: 32, row: 7 }, br: { col: 42, row: 27 } },
  'Foto de precalibración': { tl: { col: 37, row: 42 }, br: { col: 57, row: 48 } },
  'Gráfico histórico de ruido': { tl: { col: 2, row: 47 }, br: { col: 30, row: 52 } },
  'Foto de post calibración': { tl: { col: 37, row: 51 }, br: { col: 57, row: 53 } },
};
/** Los tres bloques de "Registro fotográfico - ambiente de trabajo" (fila 73). */
const ANCLAS_AMBIENTE = [
  { tl: { col: 5, row: 73 }, br: { col: 15, row: 74 }, leyenda: 'F76' },
  { tl: { col: 23, row: 73 }, br: { col: 35, row: 74 }, leyenda: 'Y76' },
  { tl: { col: 40, row: 73 }, br: { col: 53, row: 74 }, leyenda: 'AP76' },
];

const FILAS_ACTIVIDAD = [9, 11, 13, 15, 17];
const FILAS_FUENTE_RUIDO = [57, 58, 60, 62, 64, 66, 68, 70];
const FILAS_ESTADO_EQUIPO = [57, 59, 61, 63];

@Injectable()
export class DosimetriaExportService {
  private readonly logger = new Logger(DosimetriaExportService.name);

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  private plantillaPath(): string {
    // En dev corre desde src/ y en build desde dist/: la plantilla vive junto al proyecto.
    const candidatos = [
      join(process.cwd(), 'templates', 'cadena-dosimetria-plantilla.xlsx'),
      join(__dirname, '..', '..', '..', 'templates', 'cadena-dosimetria-plantilla.xlsx'),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException('No se encontró la plantilla Excel CEN.DS-01.1.');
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

    // Con ORDER BY explícito: los bloques del registro fotográfico del ambiente se
    // llenan por posición, así que sin orden estable la misma ficha podía exportar
    // las fotos en distinto bloque cada vez.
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

  /** dd/mm/aaaa a partir de un date de Postgres. */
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

  /**
   * Rellena la plantilla y devuelve el workbook en memoria. Lo usa `generarExcel` y
   * también el export a PDF, que renderiza esta misma hoja: así el PDF no reimplementa
   * el formato CEN.DS-01.1 ni el mapeo de datos, y sigue a la plantilla si esta cambia.
   */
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

    // ── A. Encabezado y datos del puesto ───────────────────────────────────
    set('N3', f.codigoCadena);
    set('AX3', d.clienteRazonSocial ?? d.proyectoNombre);
    set('B6', da.superintendencia);
    set('J6', da.supervisor); // aún no existe en el formulario (ver nota de alcance)
    set('B12', f.puestoEvaluado);
    set('E12', da.numeroEquipo);
    set('J12', da.seg);
    set('B16', f.nombreEvaluado);
    set('J16', d.codSap);
    set('B21', this.fmtFecha(f.fechaCampo));
    set('B25', da.jornadaLaboral);
    set('J27', da.regimen);

    // ── EPP auditivo ───────────────────────────────────────────────────────
    const orejeras = [da.protOrejerasMarca, da.protOrejerasModelo].filter(Boolean).join(' / ');
    const tapones = [da.protTaponesMarca, da.protTaponesModelo].filter(Boolean).join(' / ');
    set('AU22', orejeras);
    set('BD22', da.protOrejerasNrr ? `${da.protOrejerasNrr} dB` : '');
    set('AU24', tapones);
    set('BD24', da.protTaponesNrr ? `${da.protTaponesNrr} dB` : '');
    set('AU26', da.obsEpp);

    // ── Actividades durante la medición ────────────────────────────────────
    const tareas: any[] = Array.isArray(da.tareasMonitoreo) ? da.tareasMonitoreo : [];
    FILAS_ACTIVIDAD.forEach((fila, i) => {
      const t = tareas[i];
      if (!t) return;
      set(`AR${fila}`, this.hhmm(t.hora));
      set(`AS${fila}`, this.hhmm(t.ubicacion)); // "ubicacion" almacena la hora fin
      set(`AU${fila}`, t.descripcion);
    });

    // ── B. Información técnica ─────────────────────────────────────────────
    set('B35', da.modeloDosimetro);
    set('G35', da.numeroSerieDosimetro);
    set('L35', da.modeloCalibrador);
    set('T35', da.numeroSerieCalibrador);
    set('Z35', da.respuesta);
    set('AI35', da.tasaCambio);
    set('AN35', da.ponderacion);
    set('AT35', da.periodoEvaluacion);

    set('B38', this.hhmm(f.horaInicio));
    set('G38', this.hhmm(f.horaFin));
    set('L38', num(da.tiempoTotal));
    set('T38', num(da.precalibracionDb));
    set('Z38', num(da.postcalibracionDb));
    set('AI38', da.estatusOperacion);
    set('AN38', da.estrategiaMuestreo);
    set('AT38', num(f.limitePermisible ?? da.lmp));

    // ── C. Resultados de evaluación ────────────────────────────────────────
    set('B42', num(f.valorMax));
    set('D42', num(f.valorMin));
    set('I42', num(f.valorPico));
    set('M42', num(da.lpAeqT));
    set('Q42', num(da.dosisPorcentaje));
    set('W42', num(da.twa12DbA));

    // ── Fuentes de ruido / observaciones ───────────────────────────────────
    const fuentes: any[] = Array.isArray(da.fuentesRuido) ? da.fuentesRuido : [];
    FILAS_FUENTE_RUIDO.forEach((fila, i) => {
      const fr = fuentes[i];
      if (!fr) return;
      set(`B${fila}`, fr.fuente);
      set(`K${fila}`, fr.comentario);
    });
    set('R57', da.actividadMayorInfluencia);
    set('R64', da.fuentesExposicionAsociadas);
    set('AD57', da.zonasTrabajo);

    // ── Estado del equipo / verificación de controles ──────────────────────
    // El encabezado del bloque cambia según si el colaborador opera equipo, igual
    // que en los Excel emitidos: DOS-01 (con equipo) trae "ESTADO DEL EQUIPO...",
    // y DOS-05 / DOS.MC-09 (sin equipo) traen "VERIFICACIÓN DE CONTROLES...".
    //
    // La condición es "¿tiene número de equipo?", no un flag aparte: el cliente
    // confirmó que todo equipo de línea amarilla tiene naturalmente un número, así
    // que basta con eso para condicionarlo ("si el monitorista llena el número de
    // equipo, aparece la línea amarilla; si no lo rellena, verificación de
    // controles"). Se deriva de `numeroEquipo` en vez de leer `da.operaEquipo` para
    // que el export no dependa de que el frontend calcule bien ese flag.
    const operaEquipo = !!String(da.numeroEquipo ?? '').trim();
    ws.getCell('AK56').value = operaEquipo
      ? 'ESTADO DEL EQUIPO LINEA AMARILLA O PESADO'
      : 'VERIFICACIÓN DE CONTROLES IMPLEMENTADOS';

    const estados: any[] = Array.isArray(da.estadoEquipo) ? da.estadoEquipo : [];
    FILAS_ESTADO_EQUIPO.forEach((fila, i) => {
      const e = estados[i];
      if (!e) return;
      set(`AK${fila}`, e.campo);
      if (e.bueno) set(`AV${fila}`, 'X');
      if (e.deficiente) set(`AY${fila}`, 'X');
      set(`BC${fila}`, e.detalles);
    });
    set('AV67', da.zonasTrabajoEquipo);
    set('AV69', da.comentariosAdicionalesEquipo);

    // ── D. Responsables ────────────────────────────────────────────────────
    set('H78', da.responsableEvaluacion);
    set('AB78', da.supervisorResponsable);
    set('BA78', da.responsableRevision);

    // ── Imágenes ───────────────────────────────────────────────────────────
    this.insertarImagenes(wb, ws, d.fotos, set);

    const nombreBase = (f.codigoCadena || `dosimetria-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
    return { wb, nombreBase };
  }

  private insertarImagenes(
    wb: ExcelJS.Workbook,
    ws: ExcelJS.Worksheet,
    fotos: { fotoUrl: string; fotoNombre: string | null; orden: number | null }[],
    set: (addr: string, valor: unknown) => void,
  ) {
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
    // 1) Slots con nombre fijo (fotografía 1/2, pre/post calibración, gráfico)
    for (const [nombre, ancla] of Object.entries(ANCLAS_IMAGEN)) {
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
      // El formato CEN.DS-01.1 solo tiene 3 bloques; el resto no cabe en la hoja.
      const sobran = restantes.slice(ANCLAS_AMBIENTE.length).map((f) => f.fotoNombre ?? '(sin nombre)');
      this.logger.warn(
        `La ficha tiene ${restantes.length} fotos de ambiente y el formato solo admite ` +
          `${ANCLAS_AMBIENTE.length}. No se exportaron: ${sobran.join(', ')}`,
      );
    }
  }
}
