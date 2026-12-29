import { exigirSustentoPropio } from '../upload/propiedad-upload';
import { filtroPrograma } from '../../common/programa-contexto';
// src/modules/cronograma/cronograma.service.ts
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { addDays, format, parseISO, isBefore } from 'date-fns';
import { db } from '../../db/client';
import {
  proyectos,
  sedesMineras,
  cronogramaBloques,
  cronogramaDias,
  proyectoSustentos,
  proyectosHistorial,
  regimenesLaborales,
  clientes,
  proyectoPersonal,
} from '../../db/schema/proyectos';
import { proyectoEquipos, equipos } from '../../db/schema/equipos';
import { ausencias } from '../../db/schema/personal';
import { personal } from '../../db/schema/auth';
import { and, eq, inArray, desc, isNull, ne, lte, gte, sql } from 'drizzle-orm';
import { ActivarCronogramaDto } from './dto/activar-cronograma.dto';
import { ActualizarCronogramaDto } from './dto/actualizar-cronograma.dto';
import { ActualizarSustentoDto } from './dto/actualizar-sustento.dto';
import { PreviewBloquesQueryDto } from './dto/preview-bloques-query.dto';
import { PreviewReprogramacionDto } from './dto/preview-reprogramacion.dto';
import { RegistrarDiasCampoDto } from './dto/registrar-dias-campo.dto';
import { RegistrarDiasTrasladoDto } from './dto/registrar-dias-traslado.dto';
import { RegistrarDiasInduccionDto } from './dto/registrar-dias-induccion.dto';
import { RegistrarDiasGabineteDto } from './dto/registrar-dias-gabinete.dto';
import { RegistrarDiasDescansoDto } from './dto/registrar-dias-descanso.dto';
import {
  BloqueConsolidado,
  BloqueProyectado,
  ConsolidadoProyectoResponse,
  CronogramaActivadoResponse,
  DiaCampoRegistrado,
  DiaConsolidado,
  DiaDescansoRegistrado,
  DiaGabineteRegistrado,
  DiaInduccionRegistrado,
  DiaTrasladoRegistrado,
  EliminarDiaCampoResponse,
  EliminarDiaDescansoResponse,
  EliminarDiaGabineteResponse,
  EliminarDiaInduccionResponse,
  EliminarDiaTrasladoResponse,
  ListaDiasCampoResponse,
  ListaDiasDescansoResponse,
  ListaDiasGabineteResponse,
  ListaDiasInduccionResponse,
  ListaDiasTrasladoResponse,
  PreviewBloquesResponse,
  ProyectoConsolidado,
  RegistrarDiasCampoResponse,
  RegistrarDiasDescansoResponse,
  RegistrarDiasGabineteResponse,
  RegistrarDiasInduccionResponse,
  RegistrarDiasTrasladoResponse,
  RegimenLaboral,
  ResumenDiasProyecto,
  SolapamientoItem,
  VistaGeneralResponse,
} from './interfaces/cronograma.interfaces';

@Injectable()
export class CronogramaService {
  // ─────────────────────────────────────────────────────────────────────────────
  // PRIVADOS — helpers generales
  // ─────────────────────────────────────────────────────────────────────────────

  private toDateStr(date: Date): string {
    return format(date, 'yyyy-MM-dd');
  }

  /** Normaliza una fecha devuelta por Drizzle (string o Date) a 'YYYY-MM-DD'. */
  private normalizeFecha(fecha: string | Date): string {
    if (typeof fecha === 'string') return fecha;
    return this.toDateStr(fecha);
  }

  private calcularAlertaFacturacion(fechaFin: string): boolean {
    // Alerta si fecha_fin SUPERA el 7 de diciembre (desde el 8 en adelante).
    const [, month, day] = fechaFin.split('-').map(Number);
    if (month < 12) return false;
    return day > 7;
  }

  private calcularBloques(
    fechaInicioStr: string,
    fechaFinStr: string,
    diasTraslado: number,
    diasInduccion: number,
  ): BloqueProyectado[] {
    const bloques: BloqueProyectado[] = [];
    let cursor = parseISO(fechaInicioStr);
    const fechaFin = parseISO(fechaFinStr);
    let orden = 1;

    // ── Bloque TRASLADO ───────────────────────────────────────────────────────
    if (diasTraslado > 0) {
      const inicio = cursor;
      const fin = addDays(cursor, diasTraslado - 1);
      bloques.push({
        tipo_bloque: 'traslado',
        fecha_inicio: this.toDateStr(inicio),
        fecha_fin: this.toDateStr(fin),
        orden: orden++,
        duracion_dias: diasTraslado,
      });
      cursor = addDays(fin, 1);
    }

    // ── Bloque INDUCCIÓN ──────────────────────────────────────────────────────
    if (diasInduccion > 0) {
      const inicio = cursor;
      const fin = addDays(cursor, diasInduccion - 1);
      bloques.push({
        tipo_bloque: 'induccion',
        fecha_inicio: this.toDateStr(inicio),
        fecha_fin: this.toDateStr(fin),
        orden: orden++,
        duracion_dias: diasInduccion,
      });
      cursor = addDays(fin, 1);
    }

    // ── Bloque CAMPO ──────────────────────────────────────────────────────────
    if (cursor > fechaFin) {
      throw new BadRequestException(
        'El rango de fechas del proyecto es insuficiente. Los días de traslado e ' +
          `inducción de esta sede (${diasTraslado + diasInduccion} días) ocupan todo el rango. ` +
          'Por favor extiende la fecha de fin del proyecto.',
      );
    }

    const duracionCampo =
      Math.round(
        (fechaFin.getTime() - cursor.getTime()) / (1000 * 60 * 60 * 24),
      ) + 1;

    bloques.push({
      tipo_bloque: 'campo',
      fecha_inicio: this.toDateStr(cursor),
      fecha_fin: this.toDateStr(fechaFin),
      orden,
      duracion_dias: duracionCampo,
    });

    return bloques;
  }

  /**
   * Expande un bloque (rango [fecha_inicio, fecha_fin]) a fechas diarias individuales.
   * Usado para poblar cronograma_dias desde los bloques calculados por activar/actualizar.
   */
  private expandirBloqueAFechas(
    fechaInicio: string,
    fechaFin: string,
  ): string[] {
    const inicio = parseISO(fechaInicio);
    const fin = parseISO(fechaFin);
    const fechas: string[] = [];
    const cursor = new Date(inicio);
    while (cursor <= fin) {
      fechas.push(this.toDateStr(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return fechas;
  }

  /**
   * Puebla cronograma_dias con los días individuales de los bloques generados,
   * SOLO si no existen ya (no pisa trabajo manual del usuario).
   * - Bloque traslado     -> tipo_dia = 'traslado'
   * - Bloque induccion    -> tipo_dia = 'induccion'
   * - Bloque campo/gabinete -> tipo_dia = 'campo'
   * - Bloque descanso NO se genera desde bloques (se registra manualmente en HU-19)
   */
  private async poblarDiasDesdeBloques(
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    proyectoId: string,
    bloques: BloqueProyectado[],
  ): Promise<{
    insertados: number;
    traslados: number;
    inducciones: number;
    campos: number;
  }> {
    let insertados = 0;
    let traslados = 0;
    let inducciones = 0;
    let campos = 0;

    for (const bloque of bloques) {
      if (bloque.tipo_bloque === 'gabinete') continue; // no se traducen a días individuales
      // 'descanso' no está en TipoBloque — se registra manualmente vía HU-19

      const tipoDia: 'traslado' | 'induccion' | 'campo' =
        bloque.tipo_bloque === 'traslado'
          ? 'traslado'
          : bloque.tipo_bloque === 'induccion'
            ? 'induccion'
            : 'campo';

      const fechas = this.expandirBloqueAFechas(
        bloque.fecha_inicio,
        bloque.fecha_fin,
      );
      if (fechas.length === 0) continue;

      // Verificar cuáles ya existen (no pisar) — HU-49: NO insertar si ya hay
      // cualquier día (de cualquier tipo) en esa fecha para este proyecto,
      // porque los días manuales (registrados por la líder) tienen prioridad
      // sobre los días automáticos generados por los bloques.
      const existentes = await tx
        .select({ fecha: cronogramaDias.fecha })
        .from(cronogramaDias)
        .where(
          and(
            eq(cronogramaDias.proyectoId, proyectoId),
            inArray(cronogramaDias.fecha, fechas),
          ),
        );
      const setExistentes = new Set(
        existentes.map((e) => this.normalizeFecha(e.fecha)),
      );
      const fechasNuevas = fechas.filter((f) => !setExistentes.has(f));

      if (fechasNuevas.length > 0) {
        await tx.insert(cronogramaDias).values(
          fechasNuevas.map((fecha) => ({
            proyectoId,
            fecha,
            tipoDia,
            notas: null,
            registradoPor: null,
          })),
        );
        insertados += fechasNuevas.length;
        if (tipoDia === 'traslado') traslados += fechasNuevas.length;
        else if (tipoDia === 'induccion') inducciones += fechasNuevas.length;
        else campos += fechasNuevas.length;
      }
    }

    return { insertados, traslados, inducciones, campos };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO: Preview (sin persistir)
  // ─────────────────────────────────────────────────────────────────────────────

  async previewBloques(
    query: PreviewBloquesQueryDto,
  ): Promise<PreviewBloquesResponse> {
    const [sede] = await db
      .select()
      .from(sedesMineras)
      .where(
        and(eq(sedesMineras.id, query.sede_id), eq(sedesMineras.activa, true)),
      )
      .limit(1);

    if (!sede) {
      throw new NotFoundException(
        `Sede minera con id ${query.sede_id} no encontrada o inactiva.`,
      );
    }

    const diasTraslado = query.dias_traslado ?? sede.diasTraslado;
    const diasInduccion = query.dias_induccion ?? sede.diasInduccion;

    const bloques = this.calcularBloques(
      query.fecha_inicio,
      query.fecha_fin,
      diasTraslado,
      diasInduccion,
    );

    const alerta = this.calcularAlertaFacturacion(query.fecha_fin);

    return {
      sede: {
        id: sede.id,
        nombre: sede.nombre,
        dias_traslado: diasTraslado,
        dias_induccion: diasInduccion,
      },
      bloques,
      fecha_fin_calculada: query.fecha_fin,
      alerta_facturacion: alerta,
      alerta_facturacion_mensaje: alerta
        ? 'Advertencia: el cierre del proyecto supera la primera semana de diciembre. Riesgo para la facturación anual.'
        : null,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO: Activar cronograma (persiste bloques)
  // ─────────────────────────────────────────────────────────────────────────────

  async activarCronograma(
    proyectoId: string,
    dto: ActivarCronogramaDto,
    usuarioId: string | null,
  ): Promise<CronogramaActivadoResponse> {
    // 1. Verificar que el proyecto existe
    const [proyecto] = await db
      .select()
      .from(proyectos)
      .where(
        and(eq(proyectos.id, proyectoId), filtroPrograma(proyectos.programaId)),
      )
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }
    await exigirSustentoPropio(dto.sustento_doc_url, proyecto.programaId);

    // 2. Verificar que no tenga bloques ya generados (idempotencia)
    const bloquesExistentes = await db
      .select({ id: cronogramaBloques.id })
      .from(cronogramaBloques)
      .where(eq(cronogramaBloques.proyectoId, proyectoId))
      .limit(1);

    if (bloquesExistentes.length > 0) {
      throw new ConflictException(
        'Este proyecto ya tiene un cronograma activado. ' +
          'Para modificarlo usa el flujo de reprogramación.',
      );
    }

    // 3. Obtener sede
    const [sede] = await db
      .select()
      .from(sedesMineras)
      .where(eq(sedesMineras.id, proyecto.sedeMineraId))
      .limit(1);

    if (!sede) {
      throw new NotFoundException(
        'La sede asociada al proyecto no fue encontrada.',
      );
    }

    // 4. Validar fechas
    if (isBefore(parseISO(dto.fecha_fin), parseISO(dto.fecha_inicio))) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    const diasTraslado = dto.dias_traslado ?? sede.diasTraslado;
    const diasInduccion = dto.dias_induccion ?? sede.diasInduccion;

    // 5. Calcular bloques
    const bloques = this.calcularBloques(
      dto.fecha_inicio,
      dto.fecha_fin,
      diasTraslado,
      diasInduccion,
    );

    const alerta = this.calcularAlertaFacturacion(dto.fecha_fin);

    // 6. Persistir: actualizar proyecto + insertar bloques
    await db.transaction(async (tx) => {
      await tx
        .update(proyectos)
        .set({
          fechaInicio: dto.fecha_inicio,
          fechaFin: dto.fecha_fin,
          diasTraslado,
          diasInduccion,
          estado: 'activo',
          sustentoDocUrl: dto.sustento_doc_url,
          sustentoDocNombre: dto.sustento_doc_nombre,
          alertaFacturacion: alerta,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(proyectos.id, proyectoId));

      await tx.insert(cronogramaBloques).values(
        bloques.map((b) => ({
          proyectoId,
          tipoBloque: b.tipo_bloque,
          fechaInicio: b.fecha_inicio,
          fechaFin: b.fecha_fin,
          orden: b.orden,
        })),
      );

      // 6b. Poblar cronograma_dias con los días individuales de cada bloque
      //     (solo si no existen, para no pisar trabajo manual del usuario)
      await this.poblarDiasDesdeBloques(tx, proyectoId, bloques);

      await tx.insert(proyectoSustentos).values({
        proyectoId,
        docUrl: dto.sustento_doc_url,
        docNombre: dto.sustento_doc_nombre,
        registradoPor: usuarioId,
      });
    });

    // 7. Releer proyecto actualizado
    const [proyectoActualizado] = await db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    return {
      proyecto: {
        id: proyectoActualizado.id,
        nombre: proyectoActualizado.nombre,
        estado: proyectoActualizado.estado,
        fecha_inicio: proyectoActualizado.fechaInicio,
        fecha_fin: proyectoActualizado.fechaFin,
        alerta_facturacion: proyectoActualizado.alertaFacturacion ?? false,
        sustento_doc_url: proyectoActualizado.sustentoDocUrl ?? '',
        sustento_doc_nombre: proyectoActualizado.sustentoDocNombre ?? '',
      },
      bloques,
      alerta_facturacion_mensaje: alerta
        ? 'Advertencia: el cierre del proyecto supera la primera semana de diciembre. Riesgo para la facturación anual.'
        : null,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO: Actualizar bloques de ejecución (reprogramación)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * HU-49: Detecta conflictos de disponibilidad con personal, equipos y
   * ausencias vigentes en el rango de fechas indicado. Devuelve un objeto
   * agrupado por tipo para que la UI pueda mostrarlo y el backend lanzarlo
   * como ConflictException (409) si el caller lo decide.
   */
  async detectarConflictosCronograma(
    proyectoId: string,
    fechaInicio: string,
    fechaFin: string,
  ) {
    const conflictosPersonales: Array<{
      personalId: string;
      nombres: string;
      apellidos: string;
      dni: string;
      proyectoNombre: string;
      proyectoId: string;
    }> = [];
    const conflictosEquipos: Array<{
      equipoId: string;
      equipoCodigo: string;
      proyectoNombre: string;
      proyectoId: string;
    }> = [];
    const ausenciasEnRango: Array<{
      personalId: string;
      nombres: string;
      apellidos: string;
      dni: string;
      fechaInicio: string;
      fechaFin: string;
      tipoAusencia: string;
      estadoAusencia: string;
    }> = [];

    // 1. Personales asignados a OTROS proyectos con solapamiento
    const personalesConflicto = await db
      .select({
        personalId: proyectoPersonal.personalId,
        personalNombres: personal.nombres,
        personalApellidos: personal.apellidos,
        personalDni: personal.dni,
        proyectoId: proyectos.id,
        proyectoNombre: proyectos.nombre,
      })
      .from(proyectoPersonal)
      .innerJoin(personal, eq(personal.id, proyectoPersonal.personalId))
      .innerJoin(proyectos, eq(proyectos.id, proyectoPersonal.proyectoId))
      .where(
        and(
          isNull(proyectoPersonal.fechaDesasignacion),
          ne(proyectoPersonal.proyectoId, proyectoId),
          lte(proyectos.fechaInicio, fechaFin),
          gte(proyectos.fechaFin, fechaInicio),
        ),
      );

    for (const p of personalesConflicto) {
      conflictosPersonales.push({
        personalId: p.personalId,
        nombres: p.personalNombres,
        apellidos: p.personalApellidos,
        dni: p.personalDni,
        proyectoId: p.proyectoId,
        proyectoNombre: p.proyectoNombre,
      });
    }

    // 2. Equipos asignados a OTROS proyectos con solapamiento
    const equiposConflicto = await db
      .select({
        equipoId: proyectoEquipos.equipoId,
        proyectoId: proyectos.id,
        proyectoNombre: proyectos.nombre,
      })
      .from(proyectoEquipos)
      .innerJoin(proyectos, eq(proyectos.id, proyectoEquipos.proyectoId))
      .where(
        and(
          isNull(proyectoEquipos.fechaDevolucion),
          ne(proyectoEquipos.proyectoId, proyectoId),
          lte(proyectos.fechaInicio, fechaFin),
          gte(proyectos.fechaFin, fechaInicio),
        ),
      );

    if (equiposConflicto.length > 0) {
      const eqIds = [...new Set(equiposConflicto.map((e) => e.equipoId))];
      const equiposInfo = await db
        .select({
          id: equipos.id,
          numeroSerie: equipos.numeroSerie,
          nombreModelo: equipos.nombreModelo,
        })
        .from(equipos)
        .where(inArray(equipos.id, eqIds));
      const eqMap = new Map(
        equiposInfo.map((e) => [
          e.id,
          e.nombreModelo
            ? `${e.nombreModelo} (${e.numeroSerie})`
            : e.numeroSerie,
        ]),
      );
      for (const e of equiposConflicto) {
        conflictosEquipos.push({
          equipoId: e.equipoId,
          equipoCodigo: eqMap.get(e.equipoId) ?? e.equipoId,
          proyectoId: e.proyectoId,
          proyectoNombre: e.proyectoNombre,
        });
      }
    }

    // 3. Ausencias vigentes de los personales ASIGNADOS a este proyecto
    //    (los personales que van a verse afectados por el nuevo rango)
    const personalesAsignados = await db
      .select({ personalId: proyectoPersonal.personalId })
      .from(proyectoPersonal)
      .where(
        and(
          eq(proyectoPersonal.proyectoId, proyectoId),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      );

    if (personalesAsignados.length > 0) {
      const paIds = personalesAsignados.map((p) => p.personalId);
      const ausenciasVigentes = await db
        .select({
          personalId: ausencias.personalId,
          nombres: personal.nombres,
          apellidos: personal.apellidos,
          dni: personal.dni,
          fechaInicio: ausencias.fechaInicio,
          fechaFin: ausencias.fechaFin,
          tipoAusencia: ausencias.tipo,
          estadoAusencia: ausencias.estado,
        })
        .from(ausencias)
        .innerJoin(personal, eq(personal.id, ausencias.personalId))
        .where(
          and(
            inArray(ausencias.personalId, paIds),
            inArray(ausencias.estado, ['aprobada', 'aprobado_lider']),
            lte(ausencias.fechaInicio, fechaFin),
            gte(ausencias.fechaFin, fechaInicio),
          ),
        );
      for (const a of ausenciasVigentes) {
        ausenciasEnRango.push({
          personalId: a.personalId,
          nombres: a.nombres,
          apellidos: a.apellidos,
          dni: a.dni,
          fechaInicio: a.fechaInicio,
          fechaFin: a.fechaFin,
          tipoAusencia: a.tipoAusencia,
          estadoAusencia: a.estadoAusencia,
        });
      }
    }

    return {
      personales: conflictosPersonales,
      equipos: conflictosEquipos,
      ausencias: ausenciasEnRango,
      tieneConflictos:
        conflictosPersonales.length > 0 ||
        conflictosEquipos.length > 0 ||
        ausenciasEnRango.length > 0,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-49: Previsualizar reprogramación sin guardar
  // ─────────────────────────────────────────────────────────────────────────────

  async previewReprogramacion(
    proyectoId: string,
    dto: PreviewReprogramacionDto,
  ) {
    const [proyecto] = await db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    if (['completado', 'cerrado'].includes(proyecto.estado)) {
      throw new BadRequestException(
        'No se puede reprogramar un proyecto completado o cerrado.',
      );
    }

    if (isBefore(parseISO(dto.fecha_fin), parseISO(dto.fecha_inicio))) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    const [sede] = await db
      .select()
      .from(sedesMineras)
      .where(eq(sedesMineras.id, proyecto.sedeMineraId))
      .limit(1);

    if (!sede) {
      throw new NotFoundException(
        'La sede asociada al proyecto no fue encontrada.',
      );
    }

    const diasTraslado = dto.dias_traslado ?? sede.diasTraslado;
    const diasInduccion = dto.dias_induccion ?? sede.diasInduccion;

    const bloques = this.calcularBloques(
      dto.fecha_inicio,
      dto.fecha_fin,
      diasTraslado,
      diasInduccion,
    );

    const conflictos = await this.detectarConflictosCronograma(
      proyectoId,
      dto.fecha_inicio,
      dto.fecha_fin,
    );

    return {
      bloques,
      conflictos,
      dias_traslado: diasTraslado,
      dias_induccion: diasInduccion,
    };
  }

  async actualizarCronograma(
    proyectoId: string,
    dto: ActualizarCronogramaDto,
    usuarioId: string | null,
  ): Promise<CronogramaActivadoResponse> {
    const [proyecto] = await db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const bloquesExistentes = await db
      .select({ id: cronogramaBloques.id })
      .from(cronogramaBloques)
      .where(eq(cronogramaBloques.proyectoId, proyectoId))
      .limit(1);

    if (bloquesExistentes.length === 0) {
      throw new BadRequestException(
        'El cronograma aún no está activado. Usa el flujo de activación inicial.',
      );
    }

    if (['completado', 'cerrado'].includes(proyecto.estado)) {
      throw new BadRequestException(
        'No se puede reprogramar un proyecto completado o cerrado.',
      );
    }

    const [sede] = await db
      .select()
      .from(sedesMineras)
      .where(eq(sedesMineras.id, proyecto.sedeMineraId))
      .limit(1);

    if (!sede) {
      throw new NotFoundException(
        'La sede asociada al proyecto no fue encontrada.',
      );
    }

    if (isBefore(parseISO(dto.fecha_fin), parseISO(dto.fecha_inicio))) {
      throw new BadRequestException(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    const diasTraslado = dto.dias_traslado ?? sede.diasTraslado;
    const diasInduccion = dto.dias_induccion ?? sede.diasInduccion;

    const bloques = this.calcularBloques(
      dto.fecha_inicio,
      dto.fecha_fin,
      diasTraslado,
      diasInduccion,
    );

    const alerta = this.calcularAlertaFacturacion(dto.fecha_fin);
    const nuevoEstado =
      proyecto.estado === 'activo' ? 'reprogramado' : proyecto.estado;

    // HU-49: Validar conflictos con personal, equipos y ausencias antes de aplicar
    const conflictos = await this.detectarConflictosCronograma(
      proyectoId,
      dto.fecha_inicio,
      dto.fecha_fin,
    );
    if (conflictos.tieneConflictos) {
      throw new ConflictException({
        message:
          'La nueva fecha del proyecto se cruza con otros compromisos. ' +
          'Revisa los conflictos antes de reprogramar.',
        conflictos,
        motivo_registrado: dto.motivo,
      });
    }

    await db.transaction(async (tx) => {
      const [vigente] = await tx
        .select()
        .from(proyectos)
        .where(eq(proyectos.id, proyectoId))
        .for('update');
      if (!vigente || vigente.updatedAt !== proyecto.updatedAt) {
        throw new ConflictException(
          'El proyecto cambió. Recarga antes de reprogramar.',
        );
      }

      // HU-49: capturar snapshot del estado original (bloques + días) ANTES del cambio
      const bloquesOriginales = await tx
        .select()
        .from(cronogramaBloques)
        .where(eq(cronogramaBloques.proyectoId, proyectoId))
        .for('update');
      const diasOriginales = await tx
        .select()
        .from(cronogramaDias)
        .where(eq(cronogramaDias.proyectoId, proyectoId))
        .for('update');

      await tx
        .update(proyectos)
        .set({
          fechaInicio: dto.fecha_inicio,
          fechaFin: dto.fecha_fin,
          diasTraslado,
          diasInduccion,
          ...(dto.headcount !== undefined && { headcount: dto.headcount }),
          estado: nuevoEstado,
          alertaFacturacion: alerta,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(proyectos.id, proyectoId));

      await tx
        .delete(cronogramaBloques)
        .where(eq(cronogramaBloques.proyectoId, proyectoId));

      await tx.insert(cronogramaBloques).values(
        bloques.map((b) => ({
          proyectoId,
          tipoBloque: b.tipo_bloque,
          fechaInicio: b.fecha_inicio,
          fechaFin: b.fecha_fin,
          orden: b.orden,
        })),
      );

      // 6b. Al reprogramar: eliminar dias viejos de cronograma_dias y repoblar
      //     desde los nuevos bloques. Esto asegura que los modales de traslado
      //     e induccion reflejen siempre los dias que corresponden al cronograma
      //     actual. Los dias confirmados manualmente (registrados por un usuario
      //     desde el calendario de campo) tambien se regeneran — son los dias
      //     "oficiales" del cronograma hasta que la Lider los modifique desde
      //     el modal de dias individuales.
      await tx
        .delete(cronogramaDias)
        .where(eq(cronogramaDias.proyectoId, proyectoId));

      await this.poblarDiasDesdeBloques(tx, proyectoId, bloques);

      await tx.insert(proyectosHistorial).values({
        proyectoId,
        tipoCambio: 'reprogramacion',
        campoModificado: 'cronograma_bloques',
        valorAnterior: JSON.stringify({
          fecha_inicio: proyecto.fechaInicio,
          fecha_fin: proyecto.fechaFin,
        }),
        valorNuevo: JSON.stringify({
          fecha_inicio: dto.fecha_inicio,
          fecha_fin: dto.fecha_fin,
          dias_traslado: diasTraslado,
          dias_induccion: diasInduccion,
        }),
        motivo: dto.motivo,
        estadoAnterior: proyecto.estado,
        estadoNuevo: nuevoEstado,
        fechaInicioAnterior: proyecto.fechaInicio,
        fechaFinAnterior: proyecto.fechaFin,
        snapshotOriginal: {
          bloques: bloquesOriginales,
          dias: diasOriginales,
        },
        registradoPor: usuarioId,
      });
    });

    const [proyectoActualizado] = await db
      .select()
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    return {
      proyecto: {
        id: proyectoActualizado.id,
        nombre: proyectoActualizado.nombre,
        estado: proyectoActualizado.estado,
        fecha_inicio: proyectoActualizado.fechaInicio,
        fecha_fin: proyectoActualizado.fechaFin,
        alerta_facturacion: proyectoActualizado.alertaFacturacion ?? false,
        sustento_doc_url: proyectoActualizado.sustentoDocUrl ?? '',
        sustento_doc_nombre: proyectoActualizado.sustentoDocNombre ?? '',
      },
      bloques,
      alerta_facturacion_mensaje: alerta
        ? 'Advertencia: el cierre del proyecto supera la primera semana de diciembre. Riesgo para la facturación anual.'
        : null,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO: Actualizar sustento documental (sin re-activar bloques)
  // ─────────────────────────────────────────────────────────────────────────────

  async actualizarSustento(
    proyectoId: string,
    dto: ActualizarSustentoDto,
    usuarioId: string | null,
  ) {
    const [proyecto] = await db
      .select()
      .from(proyectos)
      .where(
        and(eq(proyectos.id, proyectoId), filtroPrograma(proyectos.programaId)),
      )
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }
    await exigirSustentoPropio(dto.sustento_doc_url, proyecto.programaId);

    const bloquesExistentes = await db
      .select({ id: cronogramaBloques.id })
      .from(cronogramaBloques)
      .where(eq(cronogramaBloques.proyectoId, proyectoId))
      .limit(1);

    if (bloquesExistentes.length === 0) {
      throw new BadRequestException(
        'El cronograma aún no está activado. Usa el flujo de activación inicial.',
      );
    }

    await db.transaction(async (tx) => {
      await tx.insert(proyectoSustentos).values({
        proyectoId,
        docUrl: dto.sustento_doc_url,
        docNombre: dto.sustento_doc_nombre,
        registradoPor: usuarioId,
      });

      await tx
        .update(proyectos)
        .set({
          sustentoDocUrl: dto.sustento_doc_url,
          sustentoDocNombre: dto.sustento_doc_nombre,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(proyectos.id, proyectoId));

      if (proyecto.sustentoDocUrl) {
        await tx.insert(proyectosHistorial).values({
          proyectoId,
          tipoCambio: 'edicion_basica',
          campoModificado: 'sustento_doc',
          valorAnterior: JSON.stringify({
            url: proyecto.sustentoDocUrl,
            nombre: proyecto.sustentoDocNombre,
          }),
          valorNuevo: JSON.stringify({
            url: dto.sustento_doc_url,
            nombre: dto.sustento_doc_nombre,
          }),
          registradoPor: usuarioId,
        });
      }
    });

    return this.listarSustentos(proyectoId);
  }

  async listarSustentos(proyectoId: string) {
    const [proyecto] = await db
      .select({
        id: proyectos.id,
        sustentoDocUrl: proyectos.sustentoDocUrl,
        sustentoDocNombre: proyectos.sustentoDocNombre,
      })
      .from(proyectos)
      .where(
        and(eq(proyectos.id, proyectoId), filtroPrograma(proyectos.programaId)),
      )
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const filas = await db
      .select({
        id: proyectoSustentos.id,
        docUrl: proyectoSustentos.docUrl,
        docNombre: proyectoSustentos.docNombre,
        createdAt: proyectoSustentos.createdAt,
      })
      .from(proyectoSustentos)
      .where(eq(proyectoSustentos.proyectoId, proyectoId))
      .orderBy(desc(proyectoSustentos.createdAt));

    return {
      vigente: proyecto.sustentoDocUrl
        ? {
            url: proyecto.sustentoDocUrl,
            nombre: proyecto.sustentoDocNombre ?? '',
          }
        : null,
      historial: filas.map((f) => ({
        id: f.id,
        url: f.docUrl,
        nombre: f.docNombre,
        created_at: f.createdAt,
        es_vigente: f.docUrl === proyecto.sustentoDocUrl,
      })),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO: Obtener bloques persistidos
  // ─────────────────────────────────────────────────────────────────────────────

  async getBloquesByProyecto(proyectoId: string): Promise<BloqueProyectado[]> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(`Proyecto ${proyectoId} no encontrado.`);
    }

    const bloques = await db
      .select()
      .from(cronogramaBloques)
      .where(eq(cronogramaBloques.proyectoId, proyectoId))
      .orderBy(cronogramaBloques.orden);

    return bloques.map((b) => ({
      tipo_bloque: b.tipoBloque,
      fecha_inicio: b.fechaInicio,
      fecha_fin: b.fechaFin,
      orden: b.orden,
      duracion_dias:
        Math.round(
          (parseISO(b.fechaFin).getTime() - parseISO(b.fechaInicio).getTime()) /
            (1000 * 60 * 60 * 24),
        ) + 1,
    }));
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PRIVADOS — helpers HU-15
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Valida que una fecha (YYYY-MM-DD) esté dentro del rango del proyecto.
   * Comparación lexicográfica — funciona porque el formato es fijo ISO 8601.
   */
  private esFechaEnRango(
    fecha: string,
    fechaInicio: string,
    fechaFin: string,
  ): boolean {
    return fecha >= fechaInicio && fecha <= fechaFin;
  }

  /**
   * Mapea una fila de cronograma_dias al tipo de respuesta de la API.
   */
  private mapDiaCampo(
    row: typeof cronogramaDias.$inferSelect,
  ): DiaCampoRegistrado {
    return {
      id: row.id,
      proyecto_id: row.proyectoId,
      fecha: row.fecha,
      tipo_dia: row.tipoDia,
      notas: row.notas ?? null,
      registrado_por: row.registradoPor ?? null,
      created_at: row.createdAt,
    };
  }

  /**
   * Obtiene todos los días de tipo 'campo' de un proyecto, ordenados por fecha.
   * Reutilizado por registrar y eliminar para devolver la lista actualizada.
   */
  private async fetchDiasCampo(
    proyectoId: string,
  ): Promise<DiaCampoRegistrado[]> {
    const filas = await db
      .select()
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'campo'),
        ),
      )
      .orderBy(cronogramaDias.fecha);

    return filas.map((f) => this.mapDiaCampo(f));
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-15: Registrar días de campo (bulk)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * POST /cronograma/proyectos/:proyectoId/dias-campo
   *
   * Registra uno o varios días de tipo 'campo'.
   * Reglas:
   *   - Fechas deben estar dentro de [fecha_inicio, fecha_fin] del proyecto (CA #3)
   *   - No se permiten duplicados: mismo proyecto + misma fecha + tipo 'campo' (CA #4)
   *   - Permite bulk insert (CA #1)
   */
  async registrarDiasCampo(
    proyectoId: string,
    dto: RegistrarDiasCampoDto,
    usuarioId: string | null,
  ): Promise<RegistrarDiasCampoResponse> {
    // 1. Verificar que el proyecto existe y obtener su rango
    const [proyecto] = await db
      .select({
        id: proyectos.id,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    // 2. Deduplicar dentro del mismo payload
    const fechasUnicas = [...new Set(dto.fechas)].sort();

    // 3. Validar que todas las fechas estén en el rango (CA #3)
    const fechasFueraDeRango = fechasUnicas.filter(
      (f) => !this.esFechaEnRango(f, proyecto.fechaInicio, proyecto.fechaFin),
    );

    if (fechasFueraDeRango.length > 0) {
      throw new BadRequestException(
        `La fecha ingresada está fuera del rango del proyecto. ` +
          `Fechas inválidas: ${fechasFueraDeRango.join(', ')}. ` +
          `Rango permitido: ${proyecto.fechaInicio} — ${proyecto.fechaFin}.`,
      );
    }

    // 4. Detectar duplicados ya existentes en BD (CA #4)
    const existentes = await db
      .select({ fecha: cronogramaDias.fecha })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'campo'),
          inArray(cronogramaDias.fecha, fechasUnicas),
        ),
      );

    const fechasExistentes = new Set(
      existentes.map((e) => this.normalizeFecha(e.fecha)),
    );
    const fechasDuplicadas = fechasUnicas.filter((f) =>
      fechasExistentes.has(f),
    );
    const fechasNuevas = fechasUnicas.filter((f) => !fechasExistentes.has(f));

    // 5. Insertar solo las nuevas
    if (fechasNuevas.length > 0) {
      await db.insert(cronogramaDias).values(
        fechasNuevas.map((fecha) => ({
          proyectoId,
          fecha,
          tipoDia: 'campo' as const,
          notas: dto.notas ?? null,
          registradoPor: usuarioId,
        })),
      );
    }

    // 6. Devolver lista fresca para que el frontend refresque el calendario (CA #2)
    const diasActualizados = await this.fetchDiasCampo(proyectoId);

    return {
      insertados: fechasNuevas.length,
      duplicados: fechasDuplicadas,
      dias: diasActualizados,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-15: Listar días de campo
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * GET /cronograma/proyectos/:proyectoId/dias-campo
   *
   * Lista todos los días registrados como tipo 'campo', ordenados por fecha asc.
   */
  async getDiasCampo(proyectoId: string): Promise<ListaDiasCampoResponse> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const dias = await this.fetchDiasCampo(proyectoId);

    return {
      proyecto_id: proyectoId,
      total: dias.length,
      dias,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-15: Eliminar un día de campo
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * DELETE /cronograma/proyectos/:proyectoId/dias-campo/:diaId
   *
   * Elimina un día de campo por su UUID.
   * Solo elimina días de tipo 'campo' para proteger los demás tipos (CA #5).
   */
  async eliminarDiaCampo(
    proyectoId: string,
    diaId: string,
  ): Promise<EliminarDiaCampoResponse> {
    // 1. Verificar que existe el proyecto
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    // 2. Verificar que el día existe, pertenece al proyecto y es tipo 'campo'
    const [dia] = await db
      .select()
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.id, diaId),
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'campo'),
        ),
      )
      .limit(1);

    if (!dia) {
      throw new NotFoundException(
        `Día de campo con id ${diaId} no encontrado en este proyecto.`,
      );
    }

    // 3. Eliminar
    await db.delete(cronogramaDias).where(eq(cronogramaDias.id, diaId));

    // 4. Contar días restantes para el response
    const diasRestantes = await this.fetchDiasCampo(proyectoId);

    return {
      message: `Día de campo ${dia.fecha} eliminado correctamente.`,
      dia_eliminado: {
        id: dia.id,
        fecha: dia.fecha,
      },
      dias_restantes: diasRestantes.length,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PRIVADOS — helpers HU-Traslado
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Mapea una fila de cronograma_dias al tipo de respuesta de la API.
   */
  private mapDiaTraslado(
    row: typeof cronogramaDias.$inferSelect,
  ): DiaTrasladoRegistrado {
    return {
      id: row.id,
      proyecto_id: row.proyectoId,
      fecha: row.fecha,
      tipo_dia: 'traslado',
      notas: row.notas ?? null,
      registrado_por: row.registradoPor ?? null,
      created_at: row.createdAt,
    };
  }

  /**
   * Obtiene todos los días de tipo 'traslado' de un proyecto, ordenados por fecha.
   */
  private async fetchDiasTraslado(
    proyectoId: string,
  ): Promise<DiaTrasladoRegistrado[]> {
    const filas = await db
      .select()
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'traslado'),
        ),
      )
      .orderBy(cronogramaDias.fecha);

    return filas.map((f) => this.mapDiaTraslado(f));
  }

  /**
   * Sincroniza el campo legado proyectos.dias_traslado (smallint count)
   * con el conteo real de filas en cronograma_dias tipo 'traslado'.
   * Mantiene compatibilidad con la UI que muestra el número.
   */
  private async sincronizarConteoTraslado(proyectoId: string): Promise<number> {
    const result = await db
      .select({ fecha: cronogramaDias.fecha })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'traslado'),
        ),
      );
    const total = result.length;
    await db
      .update(proyectos)
      .set({ diasTraslado: total, updatedAt: new Date().toISOString() })
      .where(eq(proyectos.id, proyectoId));
    return total;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-Traslado: Registrar días de traslado (bulk)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * POST /cronograma/proyectos/:proyectoId/dias-traslado
   *
   * Registra uno o varios días de tipo 'traslado'.
   * Reglas:
   *   - Fechas deben estar dentro de [fecha_inicio, fecha_fin] del proyecto (CA #3)
   *   - No se permiten duplicados: mismo proyecto + misma fecha + tipo 'traslado' (CA #4)
   *   - Permite bulk insert (CA #1)
   *   - Sincroniza proyectos.dias_traslado con el nuevo conteo
   */
  async registrarDiasTraslado(
    proyectoId: string,
    dto: RegistrarDiasTrasladoDto,
    usuarioId: string | null,
  ): Promise<RegistrarDiasTrasladoResponse> {
    const [proyecto] = await db
      .select({
        id: proyectos.id,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const fechasUnicas = [...new Set(dto.fechas)].sort();

    const fechasFueraDeRango = fechasUnicas.filter(
      (f) => !this.esFechaEnRango(f, proyecto.fechaInicio, proyecto.fechaFin),
    );

    if (fechasFueraDeRango.length > 0) {
      throw new BadRequestException(
        `La fecha ingresada está fuera del rango del proyecto. ` +
          `Fechas inválidas: ${fechasFueraDeRango.join(', ')}. ` +
          `Rango permitido: ${proyecto.fechaInicio} — ${proyecto.fechaFin}.`,
      );
    }

    const existentes = await db
      .select({ fecha: cronogramaDias.fecha })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'traslado'),
          inArray(cronogramaDias.fecha, fechasUnicas),
        ),
      );

    const fechasExistentes = new Set(
      existentes.map((e) => this.normalizeFecha(e.fecha)),
    );
    const fechasDuplicadas = fechasUnicas.filter((f) =>
      fechasExistentes.has(f),
    );
    const fechasNuevas = fechasUnicas.filter((f) => !fechasExistentes.has(f));

    if (fechasNuevas.length > 0) {
      await db.insert(cronogramaDias).values(
        fechasNuevas.map((fecha) => ({
          proyectoId,
          fecha,
          tipoDia: 'traslado' as const,
          notas: dto.notas ?? null,
          registradoPor: usuarioId,
        })),
      );
    }

    const proyectosCount = await this.sincronizarConteoTraslado(proyectoId);
    const diasActualizados = await this.fetchDiasTraslado(proyectoId);

    return {
      insertados: fechasNuevas.length,
      duplicados: fechasDuplicadas,
      dias: diasActualizados,
      proyectos_dias_traslado_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-Traslado: Listar días de traslado
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * GET /cronograma/proyectos/:proyectoId/dias-traslado
   *
   * Lista todos los días registrados como tipo 'traslado', ordenados por fecha asc.
   */
  async getDiasTraslado(
    proyectoId: string,
  ): Promise<ListaDiasTrasladoResponse> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const dias = await this.fetchDiasTraslado(proyectoId);
    const proyectosCount = await this.sincronizarConteoTraslado(proyectoId);

    return {
      proyecto_id: proyectoId,
      total: dias.length,
      dias,
      proyectos_dias_traslado_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-Traslado: Eliminar un día de traslado
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * DELETE /cronograma/proyectos/:proyectoId/dias-traslado/:diaId
   *
   * Elimina un día de traslado por su UUID.
   * Solo elimina días de tipo 'traslado' para proteger los demás tipos (CA #5).
   */
  async eliminarDiaTraslado(
    proyectoId: string,
    diaId: string,
  ): Promise<EliminarDiaTrasladoResponse> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const [dia] = await db
      .select()
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.id, diaId),
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'traslado'),
        ),
      )
      .limit(1);

    if (!dia) {
      throw new NotFoundException(
        `Día de traslado con id ${diaId} no encontrado en este proyecto.`,
      );
    }

    await db.delete(cronogramaDias).where(eq(cronogramaDias.id, diaId));

    const proyectosCount = await this.sincronizarConteoTraslado(proyectoId);
    const diasRestantes = await this.fetchDiasTraslado(proyectoId);

    return {
      message: `Día de traslado ${dia.fecha} eliminado correctamente.`,
      dia_eliminado: {
        id: dia.id,
        fecha: dia.fecha,
      },
      dias_restantes: diasRestantes.length,
      proyectos_dias_traslado_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PRIVADOS — helpers HU-17
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Mapea una fila de cronograma_dias al tipo de respuesta de la API.
   */
  private mapDiaInduccion(
    row: typeof cronogramaDias.$inferSelect,
  ): DiaInduccionRegistrado {
    return {
      id: row.id,
      proyecto_id: row.proyectoId,
      fecha: row.fecha,
      tipo_dia: 'induccion',
      notas: row.notas ?? null,
      registrado_por: row.registradoPor ?? null,
      created_at: row.createdAt,
    };
  }

  /**
   * Obtiene todos los días de tipo 'induccion' de un proyecto, ordenados por fecha.
   */
  private async fetchDiasInduccion(
    proyectoId: string,
  ): Promise<DiaInduccionRegistrado[]> {
    const filas = await db
      .select()
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'induccion'),
        ),
      )
      .orderBy(cronogramaDias.fecha);

    return filas.map((f) => this.mapDiaInduccion(f));
  }

  /**
   * Sincroniza el campo legado proyectos.dias_induccion (smallint count)
   * con el conteo real de filas en cronograma_dias tipo 'induccion'.
   * Mantiene compatibilidad con la UI que muestra el número.
   */
  private async sincronizarConteoInduccion(
    proyectoId: string,
  ): Promise<number> {
    const result = await db
      .select({ fecha: cronogramaDias.fecha })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'induccion'),
        ),
      );
    const total = result.length;
    await db
      .update(proyectos)
      .set({ diasInduccion: total, updatedAt: new Date().toISOString() })
      .where(eq(proyectos.id, proyectoId));
    return total;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-17: Registrar días de inducción (bulk)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * POST /cronograma/proyectos/:proyectoId/dias-induccion
   *
   * Registra uno o varios días de tipo 'induccion'.
   * Reglas:
   *   - Fechas deben estar dentro de [fecha_inicio, fecha_fin] del proyecto (CA #3)
   *   - No se permiten duplicados: mismo proyecto + misma fecha + tipo 'induccion' (CA #4)
   *   - Permite bulk insert (CA #1)
   *   - Sincroniza proyectos.dias_induccion con el nuevo conteo
   */
  async registrarDiasInduccion(
    proyectoId: string,
    dto: RegistrarDiasInduccionDto,
    usuarioId: string | null,
  ): Promise<RegistrarDiasInduccionResponse> {
    const [proyecto] = await db
      .select({
        id: proyectos.id,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const fechasUnicas = [...new Set(dto.fechas)].sort();

    const fechasFueraDeRango = fechasUnicas.filter(
      (f) => !this.esFechaEnRango(f, proyecto.fechaInicio, proyecto.fechaFin),
    );

    if (fechasFueraDeRango.length > 0) {
      throw new BadRequestException(
        `La fecha ingresada está fuera del rango del proyecto. ` +
          `Fechas inválidas: ${fechasFueraDeRango.join(', ')}. ` +
          `Rango permitido: ${proyecto.fechaInicio} — ${proyecto.fechaFin}.`,
      );
    }

    const existentes = await db
      .select({ fecha: cronogramaDias.fecha })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'induccion'),
          inArray(cronogramaDias.fecha, fechasUnicas),
        ),
      );

    const fechasExistentes = new Set(
      existentes.map((e) => this.normalizeFecha(e.fecha)),
    );
    const fechasDuplicadas = fechasUnicas.filter((f) =>
      fechasExistentes.has(f),
    );
    const fechasNuevas = fechasUnicas.filter((f) => !fechasExistentes.has(f));

    if (fechasNuevas.length > 0) {
      await db.insert(cronogramaDias).values(
        fechasNuevas.map((fecha) => ({
          proyectoId,
          fecha,
          tipoDia: 'induccion' as const,
          notas: dto.notas ?? null,
          registradoPor: usuarioId,
        })),
      );
    }

    const proyectosCount = await this.sincronizarConteoInduccion(proyectoId);
    const diasActualizados = await this.fetchDiasInduccion(proyectoId);

    return {
      insertados: fechasNuevas.length,
      duplicados: fechasDuplicadas,
      dias: diasActualizados,
      proyectos_dias_induccion_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-17: Listar días de inducción
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * GET /cronograma/proyectos/:proyectoId/dias-induccion
   *
   * Lista todos los días registrados como tipo 'induccion', ordenados por fecha asc.
   */
  async getDiasInduccion(
    proyectoId: string,
  ): Promise<ListaDiasInduccionResponse> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const dias = await this.fetchDiasInduccion(proyectoId);
    const proyectosCount = await this.sincronizarConteoInduccion(proyectoId);

    return {
      proyecto_id: proyectoId,
      total: dias.length,
      dias,
      proyectos_dias_induccion_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-17: Eliminar un día de inducción
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * DELETE /cronograma/proyectos/:proyectoId/dias-induccion/:diaId
   *
   * Elimina un día de inducción por su UUID.
   * Solo elimina días de tipo 'induccion' para proteger los demás tipos (CA #5).
   */
  async eliminarDiaInduccion(
    proyectoId: string,
    diaId: string,
  ): Promise<EliminarDiaInduccionResponse> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const [dia] = await db
      .select()
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.id, diaId),
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'induccion'),
        ),
      )
      .limit(1);

    if (!dia) {
      throw new NotFoundException(
        `Día de inducción con id ${diaId} no encontrado en este proyecto.`,
      );
    }

    await db.delete(cronogramaDias).where(eq(cronogramaDias.id, diaId));

    const proyectosCount = await this.sincronizarConteoInduccion(proyectoId);
    const diasRestantes = await this.fetchDiasInduccion(proyectoId);

    return {
      message: `Día de inducción ${dia.fecha} eliminado correctamente.`,
      dia_eliminado: {
        id: dia.id,
        fecha: dia.fecha,
      },
      dias_restantes: diasRestantes.length,
      proyectos_dias_induccion_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PRIVADOS — helpers HU-18
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Mapea una fila de cronograma_dias al tipo de respuesta de la API.
   */
  private mapDiaGabinete(
    row: typeof cronogramaDias.$inferSelect,
  ): DiaGabineteRegistrado {
    return {
      id: row.id,
      proyecto_id: row.proyectoId,
      fecha: row.fecha,
      tipo_dia: 'gabinete',
      notas: row.notas ?? null,
      registrado_por: row.registradoPor ?? null,
      created_at: row.createdAt,
    };
  }

  /**
   * Obtiene todos los días de tipo 'gabinete' de un proyecto, ordenados por fecha.
   */
  private async fetchDiasGabinete(
    proyectoId: string,
  ): Promise<DiaGabineteRegistrado[]> {
    const filas = await db
      .select()
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'gabinete'),
        ),
      )
      .orderBy(cronogramaDias.fecha);

    return filas.map((f) => this.mapDiaGabinete(f));
  }

  /**
   * Sincroniza el campo legado proyectos.dias_gabinete (smallint count)
   * con el conteo real de filas en cronograma_dias tipo 'gabinete'.
   * Mantiene compatibilidad con la UI que muestra el número.
   * Usa SQL raw porque el schema TS de proyectos no declara la columna
   * (vive solo en BD vía migración).
   */
  private async sincronizarConteoGabinete(proyectoId: string): Promise<number> {
    const result = await db
      .select({ fecha: cronogramaDias.fecha })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'gabinete'),
        ),
      );
    const total = result.length;
    await db.execute(
      sql`UPDATE proyectos SET dias_gabinete = ${total}, updated_at = now() WHERE id = ${proyectoId}`,
    );
    return total;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-18: Registrar días de gabinete (bulk)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * POST /cronograma/proyectos/:proyectoId/dias-gabinete
   *
   * Registra uno o varios días de tipo 'gabinete'.
   * Reglas:
   *   - Fechas deben estar dentro de [fecha_inicio, fecha_fin] del proyecto (CA #3)
   *   - No se permiten duplicados: mismo proyecto + misma fecha + tipo 'gabinete' (CA #4)
   *   - Permite bulk insert (CA #1)
   *   - Sincroniza proyectos.dias_gabinete con el nuevo conteo
   *
   * Por convención estos días se registran DESPUÉS de los días de campo,
   * como parte del cierre operativo (análisis y elaboración de informes).
   */
  async registrarDiasGabinete(
    proyectoId: string,
    dto: RegistrarDiasGabineteDto,
    usuarioId: string | null,
  ): Promise<RegistrarDiasGabineteResponse> {
    const [proyecto] = await db
      .select({
        id: proyectos.id,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const fechasUnicas = [...new Set(dto.fechas)].sort();

    const fechasFueraDeRango = fechasUnicas.filter(
      (f) => !this.esFechaEnRango(f, proyecto.fechaInicio, proyecto.fechaFin),
    );

    if (fechasFueraDeRango.length > 0) {
      throw new BadRequestException(
        `La fecha ingresada está fuera del rango del proyecto. ` +
          `Fechas inválidas: ${fechasFueraDeRango.join(', ')}. ` +
          `Rango permitido: ${proyecto.fechaInicio} — ${proyecto.fechaFin}.`,
      );
    }

    const existentes = await db
      .select({ fecha: cronogramaDias.fecha })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'gabinete'),
          inArray(cronogramaDias.fecha, fechasUnicas),
        ),
      );

    const fechasExistentes = new Set(
      existentes.map((e) => this.normalizeFecha(e.fecha)),
    );
    const fechasDuplicadas = fechasUnicas.filter((f) =>
      fechasExistentes.has(f),
    );
    const fechasNuevas = fechasUnicas.filter((f) => !fechasExistentes.has(f));

    if (fechasNuevas.length > 0) {
      await db.insert(cronogramaDias).values(
        fechasNuevas.map((fecha) => ({
          proyectoId,
          fecha,
          tipoDia: 'gabinete' as const,
          notas: dto.notas ?? null,
          registradoPor: usuarioId,
        })),
      );
    }

    const proyectosCount = await this.sincronizarConteoGabinete(proyectoId);
    const diasActualizados = await this.fetchDiasGabinete(proyectoId);

    return {
      insertados: fechasNuevas.length,
      duplicados: fechasDuplicadas,
      dias: diasActualizados,
      proyectos_dias_gabinete_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-18: Listar días de gabinete
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * GET /cronograma/proyectos/:proyectoId/dias-gabinete
   *
   * Lista todos los días registrados como tipo 'gabinete', ordenados por fecha asc.
   */
  async getDiasGabinete(
    proyectoId: string,
  ): Promise<ListaDiasGabineteResponse> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const dias = await this.fetchDiasGabinete(proyectoId);
    const proyectosCount = await this.sincronizarConteoGabinete(proyectoId);

    return {
      proyecto_id: proyectoId,
      total: dias.length,
      dias,
      proyectos_dias_gabinete_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-18: Eliminar un día de gabinete
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * DELETE /cronograma/proyectos/:proyectoId/dias-gabinete/:diaId
   *
   * Elimina un día de gabinete por su UUID.
   * Solo elimina días de tipo 'gabinete' para proteger los demás tipos (CA #5).
   */
  async eliminarDiaGabinete(
    proyectoId: string,
    diaId: string,
  ): Promise<EliminarDiaGabineteResponse> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const [dia] = await db
      .select()
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.id, diaId),
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'gabinete'),
        ),
      )
      .limit(1);

    if (!dia) {
      throw new NotFoundException(
        `Día de gabinete con id ${diaId} no encontrado en este proyecto.`,
      );
    }

    await db.delete(cronogramaDias).where(eq(cronogramaDias.id, diaId));

    const proyectosCount = await this.sincronizarConteoGabinete(proyectoId);
    const diasRestantes = await this.fetchDiasGabinete(proyectoId);

    return {
      message: `Día de gabinete ${dia.fecha} eliminado correctamente.`,
      dia_eliminado: {
        id: dia.id,
        fecha: dia.fecha,
      },
      dias_restantes: diasRestantes.length,
      proyectos_dias_gabinete_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-19: Listar régimenes laborales
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * GET /cronograma/regimenes-laborales
   *
   * Devuelve el catálogo completo de regimenes laborales (HU-19 punto 1).
   * Incluye 11 regimenes comunes (14x7, 4x3, 14x14, 7x7, 10x5, 21x7,
   * 21x14, 28x14, 11x9, 5x2, 6x1) + la opcion "manual" para personal sin
   * regimen establecido.
   */
  async listarRegimenes(): Promise<RegimenLaboral[]> {
    const rows = await db
      .select({
        id: regimenesLaborales.id,
        codigo: regimenesLaborales.codigo,
        nombre: regimenesLaborales.nombre,
        diasTrabajo: regimenesLaborales.diasTrabajo,
        diasDescanso: regimenesLaborales.diasDescanso,
        descripcion: regimenesLaborales.descripcion,
        activo: regimenesLaborales.activo,
      })
      .from(regimenesLaborales)
      .where(
        and(
          eq(regimenesLaborales.activo, true),
          filtroPrograma(regimenesLaborales.tenantId),
        ),
      )
      .orderBy(regimenesLaborales.diasTrabajo, regimenesLaborales.diasDescanso);
    return rows.map((r) => ({
      id: r.id,
      codigo: r.codigo,
      nombre: r.nombre,
      dias_trabajo: r.diasTrabajo,
      dias_descanso: r.diasDescanso,
      descripcion: r.descripcion,
      activo: r.activo,
    }));
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PRIVADOS — helpers HU-19
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Mapea una fila de cronograma_dias al tipo de respuesta de la API.
   * Incluye los datos del regimen asociado via JOIN.
   */
  private mapDiaDescanso(
    row: typeof cronogramaDias.$inferSelect,
    regimen: typeof regimenesLaborales.$inferSelect | null,
  ): DiaDescansoRegistrado {
    return {
      id: row.id,
      proyecto_id: row.proyectoId,
      fecha: row.fecha,
      tipo_dia: 'descanso',
      notas: row.notas ?? null,
      registrado_por: row.registradoPor ?? null,
      regimen_id: row.regimenId ?? null,
      regimen: regimen
        ? {
            id: regimen.id,
            codigo: regimen.codigo,
            nombre: regimen.nombre,
            dias_trabajo: regimen.diasTrabajo,
            dias_descanso: regimen.diasDescanso,
          }
        : null,
      created_at: row.createdAt,
    };
  }

  /**
   * Sincroniza el campo legado proyectos.dias_descanso (smallint count)
   * con el conteo real de filas en cronograma_dias tipo 'descanso'.
   * Mantiene compatibilidad con la UI que muestra el número.
   * Usa SQL raw porque la columna vive solo en BD por la migracion.
   */
  private async sincronizarConteoDescanso(proyectoId: string): Promise<number> {
    const result = await db
      .select({ fecha: cronogramaDias.fecha })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'descanso'),
        ),
      );
    const total = result.length;
    await db.execute(
      sql`UPDATE proyectos SET dias_descanso = ${total}, updated_at = now() WHERE id = ${proyectoId}`,
    );
    return total;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-19: Registrar días de descanso (bulk)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * POST /cronograma/proyectos/:proyectoId/dias-descanso
   *
   * Registra uno o varios días de tipo 'descanso' (HU-19).
   * Reglas:
   *   - Fechas deben estar dentro de [fecha_inicio, fecha_fin] del proyecto (CA #3)
   *   - No se permiten duplicados: mismo proyecto + misma fecha + tipo 'descanso' (CA #4)
   *   - Permite bulk insert (CA #1)
   *   - Sincroniza proyectos.dias_descanso con el nuevo conteo
   *   - regimenId es opcional (HU-19 punto 1: "opción de poner manualmente")
   */
  async registrarDiasDescanso(
    proyectoId: string,
    dto: RegistrarDiasDescansoDto,
    usuarioId: string | null,
  ): Promise<RegistrarDiasDescansoResponse> {
    const [proyecto] = await db
      .select({
        id: proyectos.id,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    // Si se proporciona regimenId, verificar que existe
    if (dto.regimenId) {
      const [reg] = await db
        .select({ id: regimenesLaborales.id })
        .from(regimenesLaborales)
        .where(
          and(
            eq(regimenesLaborales.id, dto.regimenId),
            filtroPrograma(regimenesLaborales.tenantId),
          ),
        )
        .limit(1);
      if (!reg) {
        throw new NotFoundException(
          `Régimen laboral con id ${dto.regimenId} no encontrado.`,
        );
      }
    }

    const fechasUnicas = [...new Set(dto.fechas)].sort();

    const fechasFueraDeRango = fechasUnicas.filter(
      (f) => !this.esFechaEnRango(f, proyecto.fechaInicio, proyecto.fechaFin),
    );

    if (fechasFueraDeRango.length > 0) {
      throw new BadRequestException(
        `La fecha ingresada está fuera del rango del proyecto. ` +
          `Fechas inválidas: ${fechasFueraDeRango.join(', ')}. ` +
          `Rango permitido: ${proyecto.fechaInicio} — ${proyecto.fechaFin}.`,
      );
    }

    const existentes = await db
      .select({ fecha: cronogramaDias.fecha })
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'descanso'),
          inArray(cronogramaDias.fecha, fechasUnicas),
        ),
      );

    const fechasExistentes = new Set(
      existentes.map((e) => this.normalizeFecha(e.fecha)),
    );
    const fechasDuplicadas = fechasUnicas.filter((f) =>
      fechasExistentes.has(f),
    );
    const fechasNuevas = fechasUnicas.filter((f) => !fechasExistentes.has(f));

    if (fechasNuevas.length > 0) {
      await db.insert(cronogramaDias).values(
        fechasNuevas.map((fecha) => ({
          proyectoId,
          fecha,
          tipoDia: 'descanso' as const,
          notas: dto.notas ?? null,
          registradoPor: usuarioId,
          regimenId: dto.regimenId ?? null,
        })),
      );
    }

    const proyectosCount = await this.sincronizarConteoDescanso(proyectoId);

    // Devolver lista con JOIN a regimenes_laborales
    const diasActualizados = await this.fetchDiasDescanso(proyectoId);

    return {
      insertados: fechasNuevas.length,
      duplicados: fechasDuplicadas,
      dias: diasActualizados,
      proyectos_dias_descanso_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-19: Listar días de descanso
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * GET /cronograma/proyectos/:proyectoId/dias-descanso
   *
   * Lista todos los días registrados como tipo 'descanso', ordenados por fecha asc.
   * Incluye el regimen laboral asociado (JOIN a regimenes_laborales).
   */
  async getDiasDescanso(
    proyectoId: string,
  ): Promise<ListaDiasDescansoResponse> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const dias = await this.fetchDiasDescanso(proyectoId);
    const proyectosCount = await this.sincronizarConteoDescanso(proyectoId);

    return {
      proyecto_id: proyectoId,
      total: dias.length,
      dias,
      proyectos_dias_descanso_count: proyectosCount,
    };
  }

  private async fetchDiasDescanso(
    proyectoId: string,
  ): Promise<DiaDescansoRegistrado[]> {
    const filas = await db
      .select({
        dia: cronogramaDias,
        regimen: regimenesLaborales,
      })
      .from(cronogramaDias)
      .leftJoin(
        regimenesLaborales,
        eq(cronogramaDias.regimenId, regimenesLaborales.id),
      )
      .where(
        and(
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'descanso'),
        ),
      )
      .orderBy(cronogramaDias.fecha);

    return filas.map((f) => this.mapDiaDescanso(f.dia, f.regimen));
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-19: Eliminar un día de descanso
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * DELETE /cronograma/proyectos/:proyectoId/dias-descanso/:diaId
   *
   * Elimina un día de descanso por su UUID.
   * Solo elimina días de tipo 'descanso' para proteger los demás tipos (CA #5).
   */
  async eliminarDiaDescanso(
    proyectoId: string,
    diaId: string,
  ): Promise<EliminarDiaDescansoResponse> {
    const [proyecto] = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    const [dia] = await db
      .select()
      .from(cronogramaDias)
      .where(
        and(
          eq(cronogramaDias.id, diaId),
          eq(cronogramaDias.proyectoId, proyectoId),
          eq(cronogramaDias.tipoDia, 'descanso'),
        ),
      )
      .limit(1);

    if (!dia) {
      throw new NotFoundException(
        `Día de descanso con id ${diaId} no encontrado en este proyecto.`,
      );
    }

    await db.delete(cronogramaDias).where(eq(cronogramaDias.id, diaId));

    const proyectosCount = await this.sincronizarConteoDescanso(proyectoId);
    const diasRestantes = await this.fetchDiasDescanso(proyectoId);

    return {
      message: ` Día de descanso ${dia.fecha} eliminado correctamente.`,
      dia_eliminado: {
        id: dia.id,
        fecha: dia.fecha,
      },
      dias_restantes: diasRestantes.length,
      proyectos_dias_descanso_count: proyectosCount,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-20: Consolidado del cronograma de un proyecto
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * GET /cronograma/proyectos/:proyectoId/cronograma-completo
   *
   * Devuelve TODO el cronograma de un proyecto en una sola llamada:
   * - Bloques automáticos (traslado, induccion, campo, gabinete)
   * - Días individuales (traslado, induccion, campo, gabinete, descanso)
   * - Resumen por tipo de día
   *
   * Optimización: una sola consulta con JOIN para evitar 5+ endpoints.
   */
  async getConsolidadoByProyecto(
    proyectoId: string,
  ): Promise<ConsolidadoProyectoResponse> {
    const [proyecto] = await db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        estado: proyectos.estado,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        sedeId: proyectos.sedeMineraId,
        clienteId: proyectos.clienteId,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException(
        `Proyecto con id ${proyectoId} no encontrado.`,
      );
    }

    // Sede y cliente (joins opcionales via SQL raw para una sola query)
    const metaRows = await db.execute<{
      sede_nombre: string | null;
      cliente_razon_social: string | null;
    }>(sql`
      SELECT
        (SELECT nombre FROM sedes_mineras WHERE id = ${proyecto.sedeId}) AS sede_nombre,
        (SELECT razon_social FROM clientes WHERE id = ${proyecto.clienteId}) AS cliente_razon_social
    `);
    // FIXME: con node-postgres las filas vienen en `metaRows.rows`; este índice
    // no existe y sede y cliente salen siempre vacíos.
    const meta = (
      metaRows as unknown as Partial<
        Record<
          number,
          { sede_nombre: string | null; cliente_razon_social: string | null }
        >
      >
    )[0] ?? {
      sede_nombre: null,
      cliente_razon_social: null,
    };

    // Bloques
    const bloquesRaw = await db
      .select()
      .from(cronogramaBloques)
      .where(eq(cronogramaBloques.proyectoId, proyectoId))
      .orderBy(cronogramaBloques.orden);

    const bloques: BloqueConsolidado[] = bloquesRaw.map((b) => {
      const inicio = parseISO(b.fechaInicio);
      const fin = parseISO(b.fechaFin);
      const duracion =
        Math.round((fin.getTime() - inicio.getTime()) / 86_400_000) + 1;
      return {
        id: b.id,
        tipo_bloque: b.tipoBloque,
        fecha_inicio: b.fechaInicio,
        fecha_fin: b.fechaFin,
        duracion_dias: duracion,
      };
    });

    // Días individuales con regimen
    // Orden: 1) fecha asc, 2) createdAt DESC (manuales más recientes primero),
    //        3) id asc (tiebreaker determinista)
    // Esto garantiza que en el dedup, cuando hay 2 filas para la misma fecha
    // (una automática y una manual), la manual gana porque llega primero al Map.
    const diasRaw = await db
      .select({
        dia: cronogramaDias,
        regimen: regimenesLaborales,
      })
      .from(cronogramaDias)
      .leftJoin(
        regimenesLaborales,
        eq(cronogramaDias.regimenId, regimenesLaborales.id),
      )
      .where(eq(cronogramaDias.proyectoId, proyectoId))
      .orderBy(
        cronogramaDias.fecha,
        desc(cronogramaDias.createdAt),
        cronogramaDias.id,
      );

    // HU-49 fix: dedup por (fecha, tipo_dia) — permite múltiples tipos en la
    // misma fecha (traslado + campo, etc.) pero elimina duplicados exactos del
    // mismo tipo en la misma fecha. Prioriza los días MANUALES
    // (registradosPor !== null) sobre los AUTOMÁTICOS del mismo tipo.
    // Tiebreaker: gracias al orderBy createdAt DESC, los manuales (insertados
    // después) llegan primero al Map y ganan automáticamente.
    const mapaDiasUnicos = new Map<string, (typeof diasRaw)[number]>();
    for (const row of diasRaw) {
      const fecha = this.normalizeFecha(row.dia.fecha);
      const tipo = row.dia.tipoDia;
      const clave = `${fecha}#${tipo}`;
      const esManual = row.dia.registradoPor !== null;
      const existente = mapaDiasUnicos.get(clave);
      if (!existente) {
        mapaDiasUnicos.set(clave, row);
        continue;
      }
      const existenteEsManual = existente.dia.registradoPor !== null;
      // Si el actual es manual y el existente NO, gana el actual.
      if (esManual && !existenteEsManual) {
        mapaDiasUnicos.set(clave, row);
      }
      // Si ambos son manuales o ambos son automáticos, conservar el primero
      // (que gracias al orderBy createdAt DESC será el más reciente).
    }

    const dias: DiaConsolidado[] = Array.from(mapaDiasUnicos.values()).map(
      (r) => ({
        id: r.dia.id,
        fecha: r.dia.fecha,
        tipo_dia: r.dia.tipoDia,
        notas: r.dia.notas ?? null,
        regimen: r.regimen
          ? {
              id: r.regimen.id,
              codigo: r.regimen.codigo,
              nombre: r.regimen.nombre,
            }
          : null,
      }),
    );

    const resumen_dias: ResumenDiasProyecto = {
      campo: dias.filter((d) => d.tipo_dia === 'campo').length,
      traslado: dias.filter((d) => d.tipo_dia === 'traslado').length,
      induccion: dias.filter((d) => d.tipo_dia === 'induccion').length,
      gabinete: dias.filter((d) => d.tipo_dia === 'gabinete').length,
      descanso: dias.filter((d) => d.tipo_dia === 'descanso').length,
    };

    return {
      proyecto: {
        id: proyecto.id,
        codigo: proyecto.codigo,
        nombre: proyecto.nombre,
        estado: proyecto.estado,
        fecha_inicio: proyecto.fechaInicio,
        fecha_fin: proyecto.fechaFin,
        sede: meta.sede_nombre
          ? { id: proyecto.sedeId, nombre: meta.sede_nombre }
          : null,
        cliente: meta.cliente_razon_social
          ? { id: proyecto.clienteId, razon_social: meta.cliente_razon_social }
          : null,
        bloques,
        dias,
        resumen_dias,
      },
      fecha_consulta: new Date().toISOString(),
    };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PÚBLICO HU-20: Vista general de todos los proyectos activos
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * GET /cronograma/vista-general
   *
   * Devuelve el consolidado de TODOS los proyectos activos o en reprogramación,
   * junto con los solapamientos detectados entre proyectos.
   * Filtros opcionales: sedeId, clienteId, agenteId (opcional, futuro).
   */
  async getConsolidadoProyectosActivos(
    filtros: {
      sedeId?: string;
      clienteId?: string;
    } = {},
  ): Promise<VistaGeneralResponse> {
    const conditions: any[] = [
      sql`${proyectos.estado} IN ('activo', 'reprogramado')`,
    ];
    if (filtros.sedeId) {
      conditions.push(sql`${proyectos.sedeMineraId} = ${filtros.sedeId}`);
    }
    if (filtros.clienteId) {
      conditions.push(sql`${proyectos.clienteId} = ${filtros.clienteId}`);
    }

    // Proyectos activos
    const proyectosRaw = await db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        estado: proyectos.estado,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        sedeId: proyectos.sedeMineraId,
        clienteId: proyectos.clienteId,
      })
      .from(proyectos)
      .where(and(...conditions))
      .orderBy(proyectos.fechaInicio);

    if (proyectosRaw.length === 0) {
      return {
        rango: { fecha_min: '', fecha_max: '' },
        total_proyectos: 0,
        proyectos: [],
        solapamientos: [],
        generado_en: new Date().toISOString(),
      };
    }

    const proyectoIds = proyectosRaw.map((p) => p.id);
    const fechaMin = proyectosRaw[0].fechaInicio;
    const fechaMax = proyectosRaw[proyectosRaw.length - 1].fechaFin;

    // Traer metadatos de sede y cliente en bulk
    const sedeIds = [...new Set(proyectosRaw.map((p) => p.sedeId))];
    const clienteIds = [...new Set(proyectosRaw.map((p) => p.clienteId))];

    const sedes = await db
      .select({ id: sedesMineras.id, nombre: sedesMineras.nombre })
      .from(sedesMineras)
      .where(inArray(sedesMineras.id, sedeIds));
    const clientesRows = await db
      .select({ id: clientes.id, razonSocial: clientes.razonSocial })
      .from(clientes)
      .where(inArray(clientes.id, clienteIds));
    const sedeMap = new Map(sedes.map((s) => [s.id, s.nombre]));
    const clienteMap = new Map(clientesRows.map((c) => [c.id, c.razonSocial]));

    // Bloques de todos los proyectos activos
    const bloquesRaw = await db
      .select()
      .from(cronogramaBloques)
      .where(inArray(cronogramaBloques.proyectoId, proyectoIds))
      .orderBy(cronogramaBloques.orden);

    const bloquesPorProyecto = new Map<string, BloqueConsolidado[]>();
    for (const b of bloquesRaw) {
      const inicio = parseISO(b.fechaInicio);
      const fin = parseISO(b.fechaFin);
      const duracion =
        Math.round((fin.getTime() - inicio.getTime()) / 86_400_000) + 1;
      const cons: BloqueConsolidado = {
        id: b.id,
        tipo_bloque: b.tipoBloque,
        fecha_inicio: b.fechaInicio,
        fecha_fin: b.fechaFin,
        duracion_dias: duracion,
      };
      const list = bloquesPorProyecto.get(b.proyectoId) ?? [];
      list.push(cons);
      bloquesPorProyecto.set(b.proyectoId, list);
    }

    // Días individuales de todos los proyectos activos
    const diasRaw = await db
      .select({
        dia: cronogramaDias,
        regimen: regimenesLaborales,
      })
      .from(cronogramaDias)
      .leftJoin(
        regimenesLaborales,
        eq(cronogramaDias.regimenId, regimenesLaborales.id),
      )
      .where(inArray(cronogramaDias.proyectoId, proyectoIds))
      .orderBy(cronogramaDias.fecha);

    const diasPorProyecto = new Map<string, DiaConsolidado[]>();
    for (const r of diasRaw) {
      const d: DiaConsolidado = {
        id: r.dia.id,
        fecha: r.dia.fecha,
        tipo_dia: r.dia.tipoDia,
        notas: r.dia.notas ?? null,
        regimen: r.regimen
          ? {
              id: r.regimen.id,
              codigo: r.regimen.codigo,
              nombre: r.regimen.nombre,
            }
          : null,
      };
      const list = diasPorProyecto.get(r.dia.proyectoId) ?? [];
      list.push(d);
      diasPorProyecto.set(r.dia.proyectoId, list);
    }

    // Ensamblar proyectos
    const proyectosCons: ProyectoConsolidado[] = proyectosRaw.map((p) => {
      const bloques = bloquesPorProyecto.get(p.id) ?? [];
      const dias = diasPorProyecto.get(p.id) ?? [];
      const resumen_dias: ResumenDiasProyecto = {
        campo: dias.filter((d) => d.tipo_dia === 'campo').length,
        traslado: dias.filter((d) => d.tipo_dia === 'traslado').length,
        induccion: dias.filter((d) => d.tipo_dia === 'induccion').length,
        gabinete: dias.filter((d) => d.tipo_dia === 'gabinete').length,
        descanso: dias.filter((d) => d.tipo_dia === 'descanso').length,
      };
      return {
        id: p.id,
        codigo: p.codigo,
        nombre: p.nombre,
        estado: p.estado,
        fecha_inicio: p.fechaInicio,
        fecha_fin: p.fechaFin,
        sede: sedeMap.has(p.sedeId)
          ? { id: p.sedeId, nombre: sedeMap.get(p.sedeId)! }
          : null,
        cliente: clienteMap.has(p.clienteId)
          ? { id: p.clienteId, razon_social: clienteMap.get(p.clienteId)! }
          : null,
        bloques,
        dias,
        resumen_dias,
      };
    });

    // Detectar solapamientos: comparar cada par de proyectos
    const solapamientos: SolapamientoItem[] = [];
    for (let i = 0; i < proyectosCons.length; i++) {
      for (let j = i + 1; j < proyectosCons.length; j++) {
        const a = proyectosCons[i];
        const b = proyectosCons[j];
        if (a.fecha_fin < b.fecha_inicio || b.fecha_fin < a.fecha_inicio)
          continue;
        const inicioSolap =
          a.fecha_inicio > b.fecha_inicio ? a.fecha_inicio : b.fecha_inicio;
        const finSolap = a.fecha_fin < b.fecha_fin ? a.fecha_fin : b.fecha_fin;
        const diasSolap =
          Math.round(
            (parseISO(finSolap).getTime() - parseISO(inicioSolap).getTime()) /
              86_400_000,
          ) + 1;
        if (diasSolap > 0) {
          solapamientos.push({
            proyecto_a_id: a.id,
            proyecto_a_nombre: a.nombre,
            proyecto_b_id: b.id,
            proyecto_b_nombre: b.nombre,
            fecha_inicio: inicioSolap,
            fecha_fin: finSolap,
            dias_solapados: diasSolap,
            proyectos_involucrados: [a.id, b.id],
          });
        }
      }
    }

    return {
      rango: { fecha_min: fechaMin, fecha_max: fechaMax },
      total_proyectos: proyectosCons.length,
      proyectos: proyectosCons,
      solapamientos,
      generado_en: new Date().toISOString(),
    };
  }
}
