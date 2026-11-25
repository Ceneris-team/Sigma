import { IdentidadService } from '../identidad/identidad.service';
/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return -- el lint con tipos resuelve como `any` las tablas de Drizzle de schema/proyectos y schema/auth (programas, agentes, personal), aunque tsc las tipa bien; mismo caso que el resto de servicios que las consultan. */
/**
 * HU-35: exportación Excel de la Base de Datos por agente.
 *
 * - Columnas por agente: qué columnas salen y en qué orden
 *   (`exportacion_columnas_agente`).
 * - Generación asíncrona: la petición solo encola (`exportaciones_excel`) y
 *   responde al instante; el archivo se genera en segundo plano, dentro del
 *   mismo proceso del API (hay un solo servidor, no hace falta Redis). Las
 *   exportaciones se procesan de a una para no competir por CPU con el API.
 * - Aviso: al terminar, la exportación queda "lista" con su aviso pendiente
 *   para quien la pidió, y se registra en las notificaciones del espacio.
 */
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { promises as fs } from 'fs';
import { resolve } from 'path';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { comoPlataforma } from '../../db/contexto-rls';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import {
  agentesMonitoreo,
  programas,
  proyectos,
  sedesMineras,
} from '../../db/schema/proyectos';
import { notificacionesEspacio } from '../../db/schema/configuracion';
import {
  exportacionColumnasAgente,
  exportacionesExcel,
} from '../../db/schema/exportaciones';
import { estadoFicha } from '../../db/schema/enums';
import {
  esProgramaDeLaPeticion,
  filtroPrograma,
  programaActual,
  programaContextoStorage,
  type ProgramaContexto,
} from '../../common/programa-contexto';
import {
  BaseDatosService,
  type EstadoFicha,
  type FiltrosBaseDatos,
} from './base-datos.service';
import {
  agruparMonitoristas,
  CATALOGO_COLUMNAS,
  columnasCompletas,
  columnasSugeridas,
  nombreArchivoExportacion,
  validarColumnas,
} from './exportacion-excel.util';

/** Días que se conserva el archivo generado. */
export const DIAS_VIGENCIA_EXPORTACION = 7;
const RAIZ_EXPORTACIONES = resolve(process.cwd(), 'storage', 'exportaciones');
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ESTADOS_FICHA = estadoFicha.enumValues;

export interface SolicitudExportacion {
  agenteId?: string | null;
  filtros?: FiltrosBaseDatos;
}

@Injectable()
export class ExportacionExcelService implements OnModuleInit {
  private readonly logger = new Logger(ExportacionExcelService.name);
  /** Cola en memoria: una exportación a la vez. */
  private cola: Promise<void> = Promise.resolve();

  constructor(
    private readonly identidad: IdentidadService,
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly baseDatos: BaseDatosService,
  ) {}

  /** Lo que quedó a medias por un reinicio no se va a terminar solo: se marca
   *  como error para que quien la pidió sepa que debe volver a pedirla. */
  async onModuleInit(): Promise<void> {
    try {
      // HT-21: al arrancar no hay petición; se cierran las de todos los espacios.
      await comoPlataforma('arranque: cerrar exportaciones interrumpidas', () =>
        this.db
          .update(exportacionesExcel)
          .set({
            estado: 'error',
            error:
              'Se interrumpió porque el servidor se reinició. Vuelve a pedir la exportación.',
            terminadoEn: new Date().toISOString(),
          })
          .where(inArray(exportacionesExcel.estado, ['pendiente', 'procesando'])),
      );
    } catch (e) {
      // Una BD sin la migración 0120 no debe tumbar el arranque del API.
      this.logger.warn(
        `No se pudieron cerrar exportaciones pendientes: ${(e as Error).message}`,
      );
    }
  }

  private contexto(): ProgramaContexto {
    const ctx = programaActual();
    if (!ctx) throw new BadRequestException('No hay un espacio activo.');
    return ctx;
  }

  private async tenantDelPrograma(programaId: string): Promise<string> {
    const [p] = await this.db
      .select({ tenantId: programas.tenantId })
      .from(programas)
      .where(eq(programas.id, programaId))
      .limit(1);
    if (!p) throw new NotFoundException('Espacio no encontrado.');
    return p.tenantId;
  }

  private async agenteDelPrograma(
    agenteId: string,
  ): Promise<{ id: string; nombre: string }> {
    const [a] = await this.db
      .selectDistinct({
        id: agentesMonitoreo.id,
        nombre: agentesMonitoreo.nombre,
      })
      .from(agentesMonitoreo)
      .where(
        and(
          eq(agentesMonitoreo.id, agenteId),
          filtroPrograma(agentesMonitoreo.programaId),
        ),
      )
      .limit(1);
    if (!a)
      throw new NotFoundException('El agente no pertenece a este espacio.');
    return a;
  }

  // ── Opciones de filtro ──────────────────────────────────────────────────

  /** Agentes con fichas en el espacio, sedes del espacio, monitoristas que
   *  figuran como responsables y estados posibles de una ficha. */
  async opciones() {
    const delPrograma = and(
      eq(fichasMonitoreo.proyectoId, proyectos.id),
      esProgramaDeLaPeticion(proyectos.programaId),
    );
    const [agentes, sedes, monitoristas] = await Promise.all([
      this.db
        .selectDistinct({
          id: agentesMonitoreo.id,
          nombre: agentesMonitoreo.nombre,
        })
        .from(fichasMonitoreo)
        .innerJoin(proyectos, delPrograma)
        .innerJoin(
          agentesMonitoreo,
          eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
        )
        .orderBy(agentesMonitoreo.nombre),
      this.db
        .select({ id: sedesMineras.id, nombre: sedesMineras.nombre })
        .from(sedesMineras)
        .where(filtroPrograma(sedesMineras.programaId))
        .orderBy(sedesMineras.nombre),
      this.db
        .select({
          nombre: sql<string>`trim(${fichasMonitoreo.datosAgente}->>'responsableEvaluacion')`,
          fichas: sql<number>`count(*)::int`,
        })
        .from(fichasMonitoreo)
        .innerJoin(proyectos, delPrograma)
        .where(
          sql`coalesce(trim(${fichasMonitoreo.datosAgente}->>'responsableEvaluacion'), '') <> ''`,
        )
        .groupBy(sql`1`),
    ]);
    return {
      agentes,
      sedes,
      // OBS-43: una opción por persona, igual que la compara el filtro.
      monitoristas: agruparMonitoristas(monitoristas),
      estados: ESTADOS_FICHA,
      catalogoColumnas: CATALOGO_COLUMNAS,
    };
  }

  // ── Columnas por agente (SIG-642) ───────────────────────────────────────

  async obtenerColumnas(agenteId: string) {
    const ctx = this.contexto();
    const agente = await this.agenteDelPrograma(agenteId);
    const [guardada] = await this.db
      .select({
        columnas: exportacionColumnasAgente.columnas,
        updatedAt: exportacionColumnasAgente.updatedAt,
      })
      .from(exportacionColumnasAgente)
      .where(
        and(
          eq(exportacionColumnasAgente.programaId, ctx.id),
          eq(exportacionColumnasAgente.agenteId, agenteId),
        ),
      )
      .limit(1);
    return {
      agenteId,
      agenteNombre: agente.nombre,
      configurada: !!guardada,
      columnas: guardada?.columnas ?? columnasCompletas(),
      sugeridas: columnasSugeridas(agente.nombre),
      actualizadaEn: guardada?.updatedAt ?? null,
    };
  }

  async guardarColumnas(
    agenteId: string,
    columnas: unknown,
    usuarioId: string | null,
  ) {
    const ctx = this.contexto();
    await this.agenteDelPrograma(agenteId);
    const validas = validarColumnas(columnas);
    const tenantId = await this.tenantDelPrograma(ctx.id);
    const ahora = new Date().toISOString();
    await this.db
      .insert(exportacionColumnasAgente)
      .values({
        tenantId,
        programaId: ctx.id,
        agenteId,
        columnas: validas,
        actualizadoPor: usuarioId,
        updatedAt: ahora,
      })
      .onConflictDoUpdate({
        target: [
          exportacionColumnasAgente.programaId,
          exportacionColumnasAgente.agenteId,
        ],
        set: { columnas: validas, actualizadoPor: usuarioId, updatedAt: ahora },
      });
    return this.obtenerColumnas(agenteId);
  }

  /** Vuelve al layout completo auditado. */
  async restablecerColumnas(agenteId: string) {
    const ctx = this.contexto();
    await this.agenteDelPrograma(agenteId);
    await this.db
      .delete(exportacionColumnasAgente)
      .where(
        and(
          eq(exportacionColumnasAgente.programaId, ctx.id),
          eq(exportacionColumnasAgente.agenteId, agenteId),
        ),
      );
    return this.obtenerColumnas(agenteId);
  }

  // ── Exportación asíncrona (SIG-643) y filtros (SIG-644) ─────────────────

  /** Valida los filtros que llegan del cliente; nada de lo que no se conoce pasa. */
  normalizarFiltros(entrada: FiltrosBaseDatos | undefined): FiltrosBaseDatos {
    const f = entrada ?? {};
    const salida: FiltrosBaseDatos = {};
    for (const campo of ['fechaDesde', 'fechaHasta'] as const) {
      const v = f[campo];
      if (v) {
        if (typeof v !== 'string' || !FECHA.test(v))
          throw new BadRequestException(
            `${campo} debe tener el formato AAAA-MM-DD.`,
          );
        salida[campo] = v;
      }
    }
    if (
      salida.fechaDesde &&
      salida.fechaHasta &&
      salida.fechaDesde > salida.fechaHasta
    ) {
      throw new BadRequestException(
        'La fecha "desde" es posterior a la fecha "hasta".',
      );
    }
    if (f.estados?.length) {
      const invalidos = f.estados.filter((e) => !ESTADOS_FICHA.includes(e));
      if (invalidos.length)
        throw new BadRequestException(
          `Estados no válidos: ${invalidos.join(', ')}.`,
        );
      salida.estados = [...new Set(f.estados)] as EstadoFicha[];
    }
    if (f.sedeId) salida.sedeId = String(f.sedeId);
    if (f.monitorista?.trim()) salida.monitorista = f.monitorista.trim();
    return salida;
  }

  async solicitar(solicitud: SolicitudExportacion, usuarioId: string | null) {
    const ctx = this.contexto();
    const agenteId = solicitud.agenteId || null;
    if (agenteId) await this.agenteDelPrograma(agenteId);
    const filtros = this.normalizarFiltros(solicitud.filtros);
    if (filtros.sedeId) {
      const [sede] = await this.db
        .select({ id: sedesMineras.id })
        .from(sedesMineras)
        .where(
          and(
            eq(sedesMineras.id, filtros.sedeId),
            filtroPrograma(sedesMineras.programaId),
          ),
        )
        .limit(1);
      if (!sede)
        throw new BadRequestException('La sede no pertenece a este espacio.');
    }
    const tenantId = await this.tenantDelPrograma(ctx.id);
    await this.limpiarCaducadas(ctx.id);

    const [fila] = await this.db
      .insert(exportacionesExcel)
      .values({
        tenantId,
        programaId: ctx.id,
        agenteId,
        solicitadoPor: usuarioId,
        filtros: { ...filtros },
      })
      .returning();

    this.encolar(ctx, fila.id);
    return this.aVista(fila, null);
  }

  /** Encadena la generación detrás de las anteriores, con el contexto del
   *  espacio que la pidió (fuera de la petición no hay AsyncLocalStorage). */
  private encolar(ctx: ProgramaContexto, id: string): void {
    this.cola = this.cola
      .then(() => programaContextoStorage.run(ctx, () => this.procesar(id)))
      .catch((e) =>
        this.logger.error(`Exportación ${id}: ${(e as Error).message}`),
      );
  }

  /** Genera el archivo. Público para poder probarlo sin la cola. */
  async procesar(id: string): Promise<void> {
    const ctx = this.contexto();
    const [exp] = await this.db
      .update(exportacionesExcel)
      .set({ estado: 'procesando' })
      .where(
        and(
          eq(exportacionesExcel.id, id),
          eq(exportacionesExcel.programaId, ctx.id),
        ),
      )
      .returning();
    if (!exp) return;

    try {
      const agente = exp.agenteId
        ? await this.agenteDelPrograma(exp.agenteId)
        : null;
      const filtros: FiltrosBaseDatos = {
        ...(exp.filtros as FiltrosBaseDatos),
        agenteId: exp.agenteId ?? undefined,
      };
      const filas = await this.baseDatos.obtenerFilas(filtros);

      let buffer: Buffer;
      if (agente) {
        const { columnas, configurada } = await this.obtenerColumnas(agente.id);
        buffer = configurada
          ? await this.baseDatos.construirExcelColumnas(filas, columnas)
          : await this.baseDatos.construirExcelAuditado(filas);
      } else {
        buffer = await this.baseDatos.construirExcelAuditado(filas);
      }

      const nombre = nombreArchivoExportacion(
        ctx.codigo,
        agente?.nombre ?? null,
        new Date(),
      );
      const relativo = `${ctx.id}/${exp.id}.xlsx`;
      await fs.mkdir(resolve(RAIZ_EXPORTACIONES, ctx.id), { recursive: true });
      await fs.writeFile(resolve(RAIZ_EXPORTACIONES, relativo), await this.identidad.aplicar(buffer, 'exportacion.xlsx', ctx.id));

      const ahora = new Date();
      await this.db
        .update(exportacionesExcel)
        .set({
          estado: 'lista',
          filas: filas.length,
          nombreArchivo: nombre,
          archivo: relativo,
          terminadoEn: ahora.toISOString(),
          expiraEn: new Date(
            ahora.getTime() + DIAS_VIGENCIA_EXPORTACION * 86_400_000,
          ).toISOString(),
        })
        .where(eq(exportacionesExcel.id, exp.id));

      await this.notificar(
        exp.tenantId,
        ctx.id,
        exp.id,
        `Excel listo: ${agente?.nombre ?? 'Base de Datos completa'}`,
        `La exportación de la Base de Datos está lista (${filas.length} ${filas.length === 1 ? 'fila' : 'filas'}). ` +
          `Descárgala en Base de Datos → Exportaciones; el archivo se conserva ${DIAS_VIGENCIA_EXPORTACION} días.`,
      );
    } catch (e) {
      const mensaje = e instanceof Error ? e.message : String(e);
      this.logger.error(`Exportación ${exp.id} falló: ${mensaje}`);
      await this.db
        .update(exportacionesExcel)
        .set({
          estado: 'error',
          error: 'No se pudo generar el Excel. Vuelve a intentarlo.',
          terminadoEn: new Date().toISOString(),
        })
        .where(eq(exportacionesExcel.id, exp.id));
    }
  }

  private async notificar(
    tenantId: string,
    programaId: string,
    id: string,
    titulo: string,
    mensaje: string,
  ) {
    try {
      await this.db
        .insert(notificacionesEspacio)
        .values({ tenantId, programaId, titulo, mensaje });
    } catch (e) {
      // El aviso al solicitante vive en la propia exportación; esto es extra.
      this.logger.warn(
        `Exportación ${id}: no se registró la notificación del espacio (${(e as Error).message}).`,
      );
    }
  }

  /** Las exportaciones de quien pregunta en este espacio, más recientes primero. */
  async listar(usuarioId: string | null) {
    const ctx = this.contexto();
    const filas = await this.db
      .select({
        exp: exportacionesExcel,
        agenteNombre: agentesMonitoreo.nombre,
      })
      .from(exportacionesExcel)
      .leftJoin(
        agentesMonitoreo,
        eq(exportacionesExcel.agenteId, agentesMonitoreo.id),
      )
      .where(
        and(
          eq(exportacionesExcel.programaId, ctx.id),
          usuarioId
            ? eq(exportacionesExcel.solicitadoPor, usuarioId)
            : isNull(exportacionesExcel.solicitadoPor),
        ),
      )
      .orderBy(desc(exportacionesExcel.createdAt))
      .limit(20);
    return filas.map((f) => this.aVista(f.exp, f.agenteNombre));
  }

  /** El aviso se muestra una vez: al verlo, se marca. */
  async marcarAvisoVisto(id: string, usuarioId: string | null) {
    const ctx = this.contexto();
    await this.db
      .update(exportacionesExcel)
      .set({ avisoVistoEn: new Date().toISOString() })
      .where(
        and(
          eq(exportacionesExcel.id, id),
          eq(exportacionesExcel.programaId, ctx.id),
          usuarioId
            ? eq(exportacionesExcel.solicitadoPor, usuarioId)
            : isNull(exportacionesExcel.solicitadoPor),
        ),
      );
    return { ok: true };
  }

  async archivoParaDescargar(
    id: string,
  ): Promise<{ ruta: string; nombre: string }> {
    const ctx = this.contexto();
    const [exp] = await this.db
      .select()
      .from(exportacionesExcel)
      .where(
        and(
          eq(exportacionesExcel.id, id),
          eq(exportacionesExcel.programaId, ctx.id),
        ),
      )
      .limit(1);
    if (!exp || exp.estado !== 'lista' || !exp.archivo)
      throw new NotFoundException('La exportación no está lista.');
    if (exp.expiraEn && new Date(exp.expiraEn) < new Date()) {
      throw new NotFoundException(
        `El archivo caducó (se conserva ${DIAS_VIGENCIA_EXPORTACION} días). Vuelve a pedir la exportación.`,
      );
    }
    const ruta = resolve(RAIZ_EXPORTACIONES, exp.archivo);
    if (!ruta.startsWith(RAIZ_EXPORTACIONES)) throw new NotFoundException();
    try {
      await fs.access(ruta);
    } catch {
      throw new NotFoundException(
        'El archivo ya no está disponible. Vuelve a pedir la exportación.',
      );
    }
    return { ruta, nombre: exp.nombreArchivo ?? `${exp.id}.xlsx` };
  }

  /** Borra del disco los archivos caducados del espacio. */
  private async limpiarCaducadas(programaId: string): Promise<void> {
    const caducadas = await this.db
      .select({
        id: exportacionesExcel.id,
        archivo: exportacionesExcel.archivo,
      })
      .from(exportacionesExcel)
      .where(
        and(
          eq(exportacionesExcel.programaId, programaId),
          isNotNull(exportacionesExcel.archivo),
          lt(exportacionesExcel.expiraEn, new Date().toISOString()),
        ),
      );
    for (const c of caducadas) {
      await fs
        .rm(resolve(RAIZ_EXPORTACIONES, c.archivo!), { force: true })
        .catch(() => undefined);
      await this.db
        .update(exportacionesExcel)
        .set({ archivo: null })
        .where(eq(exportacionesExcel.id, c.id));
    }
  }

  private aVista(
    exp: typeof exportacionesExcel.$inferSelect,
    agenteNombre: string | null,
  ) {
    const caducada = !!exp.expiraEn && new Date(exp.expiraEn) < new Date();
    return {
      id: exp.id,
      agenteId: exp.agenteId,
      agenteNombre:
        agenteNombre ?? (exp.agenteId ? null : 'Base de Datos completa'),
      filtros: exp.filtros,
      estado: exp.estado,
      filas: exp.filas,
      nombreArchivo: exp.nombreArchivo,
      error: exp.error,
      creadaEn: exp.createdAt,
      terminadaEn: exp.terminadoEn,
      expiraEn: exp.expiraEn,
      descargable: exp.estado === 'lista' && !!exp.archivo && !caducada,
      avisoPendiente:
        (exp.estado === 'lista' || exp.estado === 'error') && !exp.avisoVistoEn,
    };
  }
}
