import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { eq, and, desc, sql, gte, lte, inArray, isNull } from 'drizzle-orm';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { ausencias } from '../../db/schema/personal';
import { usuarios, personal } from '../../db/schema/auth';
import {
  clientes,
  sedesMineras,
  proyectos,
  proyectoPersonal,
  cronogramaDias,
  cronogramaBloques,
} from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { CrearAusenciaDto } from './dto/crear-ausencia.dto';
import {
  buscarAusenciaContenedora,
  mensajeConflictoAusencia,
} from './ausencias-solape.logic';
import { ValidarLiderDto, AprobarRrhhDto } from './dto/flujo-aprobacion.dto';
import { EmailService } from '../emos-sync/services/email.service';

@Injectable()
export class AusenciasService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly emailService: EmailService,
  ) {}

  // ─── Crear ausencia (HU-44) ─────────────────────────────────────────────────

  async crear(dto: CrearAusenciaDto, usuarioId: string) {
    const [trabajador] = await this.db
      .select({ id: personal.id, nombres: personal.nombres, apellidos: personal.apellidos })
      .from(personal)
      .where(and(eq(personal.id, dto.personalId), eq(personal.activo, true)))
      .limit(1);

    if (!trabajador) {
      throw new NotFoundException(`Trabajador con ID ${dto.personalId} no encontrado o inactivo.`);
    }

    const inicio = new Date(dto.fechaInicio + 'T00:00:00');
    const fin = new Date(dto.fechaFin + 'T00:00:00');
    if (fin < inicio) {
      throw new BadRequestException('La fecha de fin debe ser mayor o igual a la fecha de inicio.');
    }

    const conflicto = await buscarAusenciaContenedora(
      this.db,
      dto.personalId,
      dto.fechaInicio,
      dto.fechaFin,
    );
    if (conflicto) {
      throw new BadRequestException(mensajeConflictoAusencia(conflicto));
    }

    const [ausencia] = await this.db
      .insert(ausencias)
      .values({
        personalId: dto.personalId,
        tipo: dto.tipo,
        fechaInicio: dto.fechaInicio,
        fechaFin: dto.fechaFin,
        motivo: dto.motivo ?? null,
        estado: 'pendiente_rrhh',
        solicitadoPor: usuarioId,
        fuente: 'manual',
      })
      .returning();

    return {
      id: ausencia.id,
      mensaje:
        'Ausencia registrada correctamente. Queda pendiente de validación en RRHH.',
    };
  }

  // ─── Bandeja de solicitudes (HU-46) ─────────────────────────────────────────

  async listarBandeja(usuarioId: string, rolNombre: string) {
    const baseColumns = {
      id: ausencias.id,
      tipo: ausencias.tipo,
      fechaInicio: ausencias.fechaInicio,
      fechaFin: ausencias.fechaFin,
      motivo: ausencias.motivo,
      estado: ausencias.estado,
      motivoRechazo: ausencias.motivoRechazo,
      solicitadoPor: ausencias.solicitadoPor,
      validadoLiderPor: ausencias.validadoLiderPor,
      validadoLiderEn: ausencias.validadoLiderEn,
      aprobadoRrhhPor: ausencias.aprobadoRrhhPor,
      aprobadoRrhhEn: ausencias.aprobadoRrhhEn,
      createdAt: ausencias.createdAt,
      trabajadorNombres: personal.nombres,
      trabajadorApellidos: personal.apellidos,
      trabajadorDni: personal.dni,
      trabajadorCargo: personal.cargo,
    };

    if (rolNombre === 'lider_proyecto') {
      return this.db
        .select(baseColumns)
        .from(ausencias)
        .innerJoin(personal, eq(ausencias.personalId, personal.id))
        .where(eq(ausencias.estado, 'pendiente'))
        .orderBy(desc(ausencias.createdAt));
    }

    if (rolNombre === 'administrador') {
      return this.db
        .select(baseColumns)
        .from(ausencias)
        .innerJoin(personal, eq(ausencias.personalId, personal.id))
        .where(
          and(
            inArray(ausencias.estado, ['pendiente', 'aprobado_lider', 'pendiente_rrhh']),
            inArray(ausencias.tipo, ['permiso', 'vacaciones']),
          ),
        )
        .orderBy(desc(ausencias.createdAt));
    }

    return [];
  }

  async contarPendientes(usuarioId: string, rolNombre: string): Promise<number> {
    const rows = await this.listarBandeja(usuarioId, rolNombre);
    return rows.length;
  }

  // ─── Validación por Líder (HU-46) ──────────────────────────────────────────

  async validarLider(ausenciaId: string, dto: ValidarLiderDto, usuarioId: string) {
    const [ausencia] = await this.db
      .select({
        id: ausencias.id,
        personalId: ausencias.personalId,
        tipo: ausencias.tipo,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        motivo: ausencias.motivo,
        estado: ausencias.estado,
      })
      .from(ausencias)
      .where(eq(ausencias.id, ausenciaId))
      .limit(1);

    if (!ausencia) {
      throw new NotFoundException('Solicitud de ausencia no encontrada.');
    }

    if (ausencia.estado !== 'pendiente') {
      throw new BadRequestException(`La solicitud ya no está pendiente (estado actual: ${ausencia.estado}).`);
    }

    const ahora = new Date().toISOString();

    if (!dto.aprobar) {
      if (!dto.motivoRechazo || dto.motivoRechazo.trim().length === 0) {
        throw new BadRequestException('El motivo del rechazo es obligatorio.');
      }

      await this.db
        .update(ausencias)
        .set({
          estado: 'rechazada',
          motivoRechazo: dto.motivoRechazo.trim(),
          validadoLiderPor: usuarioId,
          validadoLiderEn: ahora,
          updatedAt: ahora,
        })
        .where(eq(ausencias.id, ausenciaId));

      await this._notificarRechazo(ausencia, usuarioId, dto.motivoRechazo.trim());

      return { id: ausenciaId, mensaje: 'Solicitud rechazada. El trabajador ha sido notificado.' };
    }

    await this.db
      .update(ausencias)
      .set({
        estado: 'aprobado_lider',
        validadoLiderPor: usuarioId,
        validadoLiderEn: ahora,
        updatedAt: ahora,
      })
      .where(eq(ausencias.id, ausenciaId));

    await this._notificarPendienteRrhh(ausencia, usuarioId);

    return { id: ausenciaId, mensaje: 'Solicitud validada. Enviada a RRHH para aprobación administrativa.' };
  }

  // ─── Aprobación por RRHH / Administrador (HU-46) ────────────────────────────

  async aprobarRrhh(ausenciaId: string, dto: AprobarRrhhDto, usuarioId: string) {
    const [ausencia] = await this.db
      .select({
        id: ausencias.id,
        personalId: ausencias.personalId,
        tipo: ausencias.tipo,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        motivo: ausencias.motivo,
        estado: ausencias.estado,
        validadoLiderPor: ausencias.validadoLiderPor,
      })
      .from(ausencias)
      .where(eq(ausencias.id, ausenciaId))
      .limit(1);

    if (!ausencia) {
      throw new NotFoundException('Solicitud de ausencia no encontrada.');
    }

    if (ausencia.estado !== 'aprobado_lider' && ausencia.estado !== 'pendiente_rrhh') {
      throw new BadRequestException(`La solicitud no está en estado válido para aprobación RRHH (estado actual: ${ausencia.estado}).`);
    }

    const ahora = new Date().toISOString();

    if (!dto.aprobar) {
      if (!dto.motivoRechazo || dto.motivoRechazo.trim().length === 0) {
        throw new BadRequestException('El motivo del rechazo es obligatorio.');
      }

      await this.db
        .update(ausencias)
        .set({
          estado: 'rechazada',
          motivoRechazo: dto.motivoRechazo.trim(),
          aprobadoRrhhPor: usuarioId,
          aprobadoRrhhEn: ahora,
          updatedAt: ahora,
        })
        .where(eq(ausencias.id, ausenciaId));

      await this._notificarRechazo(ausencia, usuarioId, dto.motivoRechazo.trim(), true);

      return { id: ausenciaId, mensaje: 'Solicitud rechazada por RRHH. El trabajador ha sido notificado.' };
    }

    await this.db
      .update(ausencias)
      .set({
        estado: 'aprobada',
        aprobadoRrhhPor: usuarioId,
        aprobadoRrhhEn: ahora,
        updatedAt: ahora,
      })
      .where(eq(ausencias.id, ausenciaId));

    // Bloquear fechas en cronograma de proyectos activos donde está asignado
    await this._bloquearFechasCronograma(ausencia, usuarioId);

    // Actualizar disponibilidad del personal si es vacaciones
    if (ausencia.tipo === 'vacaciones') {
      await this.db
        .update(personal)
        .set({ disponibilidad: 'vacaciones', fechaRetornoEstimada: ausencia.fechaFin, updatedAt: ahora })
        .where(eq(personal.id, ausencia.personalId));
    }

    await this._notificarAprobacionDefinitiva(ausencia, usuarioId);

    return { id: ausenciaId, mensaje: 'Solicitud aprobada definitivamente. Fechas bloqueadas en el cronograma.' };
  }

  // ─── Reporte mensual exportable (HU-46) ──────────────────────────────────────

  async reporteMensual(anio: number, mes: number) {
    if (mes < 1 || mes > 12) {
      throw new BadRequestException('El mes debe estar entre 1 y 12.');
    }

    const mesStr = String(mes).padStart(2, '0');
    const desde = `${anio}-${mesStr}-01`;
    const hasta = this._ultimoDiaMesIso(anio, mes);

    const rows = await this.db
      .select({
        id: ausencias.id,
        tipo: ausencias.tipo,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        motivo: ausencias.motivo,
        estado: ausencias.estado,
        motivoRechazo: ausencias.motivoRechazo,
        validadoLiderEn: ausencias.validadoLiderEn,
        aprobadoRrhhEn: ausencias.aprobadoRrhhEn,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
        cargo: personal.cargo,
        liderNombres: sql<string>`COALESCE(${usuarios.nombres}, '')`,
        liderApellidos: sql<string>`COALESCE(${usuarios.apellidos}, '')`,
      })
      .from(ausencias)
      .innerJoin(personal, eq(ausencias.personalId, personal.id))
      .leftJoin(usuarios, eq(ausencias.validadoLiderPor, usuarios.id))
      .where(
        and(
          lte(ausencias.fechaInicio, hasta),
          gte(ausencias.fechaFin, desde),
          inArray(ausencias.estado, ['aprobada', 'aprobado_lider', 'pendiente_rrhh', 'rechazada']),
        ),
      )
      .orderBy(desc(ausencias.fechaInicio));

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Reporte Ausencias');

    sheet.columns = [
      { header: 'ID', key: 'id', width: 38 },
      { header: 'Trabajador', key: 'trabajador', width: 30 },
      { header: 'DNI', key: 'dni', width: 12 },
      { header: 'Cargo', key: 'cargo', width: 25 },
      { header: 'Tipo', key: 'tipo', width: 15 },
      { header: 'Fecha Inicio', key: 'fechaInicio', width: 14 },
      { header: 'Fecha Fin', key: 'fechaFin', width: 14 },
      { header: 'Días', key: 'dias', width: 8 },
      { header: 'Motivo', key: 'motivo', width: 40 },
      { header: 'Estado', key: 'estado', width: 18 },
      { header: 'Validado Líder', key: 'validadoLiderEn', width: 20 },
      { header: 'Aprobado RRHH', key: 'aprobadoRrhhEn', width: 20 },
      { header: 'Motivo Rechazo', key: 'motivoRechazo', width: 40 },
    ];

    for (const r of rows) {
      const dias = Math.max(1, Math.ceil((new Date(r.fechaFin).getTime() - new Date(r.fechaInicio).getTime()) / (1000 * 60 * 60 * 24)) + 1);
      sheet.addRow({
        id: r.id,
        trabajador: `${r.nombres} ${r.apellidos}`,
        dni: r.dni,
        cargo: r.cargo ?? '—',
        tipo: r.tipo,
        fechaInicio: r.fechaInicio,
        fechaFin: r.fechaFin,
        dias,
        motivo: r.motivo ?? '—',
        estado: r.estado,
        validadoLiderEn: r.validadoLiderEn ? new Date(r.validadoLiderEn).toLocaleString('es-PE') : '—',
        aprobadoRrhhEn: r.aprobadoRrhhEn ? new Date(r.aprobadoRrhhEn).toLocaleString('es-PE') : '—',
        motivoRechazo: r.motivoRechazo ?? '—',
      });
    }

    // Estilo header
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF185FA5' } };

    const buffer = await workbook.xlsx.writeBuffer();
    return { buffer, filename: `reporte-ausencias-${anio}-${String(mes).padStart(2, '0')}.xlsx`, count: rows.length };
  }

  // ─── Saldo de vacaciones e historial ────────────────────────────────────────

  async getSaldoVacaciones(personalId: string) {
    const [trabajador] = await this.db
      .select({
        id: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        saldoVacaciones: personal.saldoVacaciones,
      })
      .from(personal)
      .where(eq(personal.id, personalId))
      .limit(1);

    if (!trabajador) {
      throw new NotFoundException(`Trabajador con ID ${personalId} no encontrado.`);
    }

    const historial = await this.db
      .select({
        id: ausencias.id,
        tipo: ausencias.tipo,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        motivo: ausencias.motivo,
        estado: ausencias.estado,
        aprobadoPorNombre: sql<string>`COALESCE(${usuarios.nombres} || ' ' || ${usuarios.apellidos}, 'Sistema')`,
        aprobadoEn: ausencias.aprobadoRrhhEn,
        dias: sql<number>`EXTRACT(DAY FROM (${ausencias.fechaFin}::timestamp - ${ausencias.fechaInicio}::timestamp)) + 1`,
      })
      .from(ausencias)
      .leftJoin(usuarios, eq(ausencias.aprobadoRrhhPor, usuarios.id))
      .where(
        and(
          eq(ausencias.personalId, personalId),
          eq(ausencias.tipo, 'vacaciones'),
          eq(ausencias.estado, 'aprobada'),
        ),
      )
      .orderBy(desc(ausencias.fechaInicio));

    return {
      personalId: trabajador.id,
      nombre: `${trabajador.nombres} ${trabajador.apellidos}`,
      saldoVacaciones: trabajador.saldoVacaciones,
      historialVacaciones: historial,
    };
  }

  // ─── Obtener ausencias de un trabajador para calendario ─────────────────────

  async getAusenciasPorPersonal(personalId: string, desde?: string, hasta?: string) {
    const condiciones = [eq(ausencias.personalId, personalId)];

    if (desde) condiciones.push(gte(ausencias.fechaFin, desde));
    if (hasta) condiciones.push(lte(ausencias.fechaInicio, hasta));

    return this.db
      .select({
        id: ausencias.id,
        tipo: ausencias.tipo,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        estado: ausencias.estado,
        motivo: ausencias.motivo,
        documentoRespaldoUrl: ausencias.documentoRespaldoUrl,
        documentoRespaldoNombre: ausencias.documentoRespaldoNombre,
        fuente: ausencias.fuente, // HU-10
      })
      .from(ausencias)
      .where(and(...condiciones))
      .orderBy(desc(ausencias.fechaInicio));
  }

  // ─── Obtener asignaciones de proyectos para calendario ──────────────────────

  async getAsignacionesPorPersonal(personalId: string) {
    return this.db
      .select({
        id: proyectoPersonal.id,
        proyectoId: proyectoPersonal.proyectoId,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        estado: proyectos.estado,
        clienteNombre: clientes.razonSocial,
        proyectoSedeNombre: sedesMineras.nombre,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
          inArray(proyectos.estado, ['activo', 'en_planificacion', 'reprogramado']),
        ),
      )
      .orderBy(desc(proyectos.fechaInicio));
  }

  // ─── Bloques traslado / inducción de proyectos asignados (calendario personal) ─

  async getBloquesCronogramaPorPersonal(personalId: string) {
    const asignaciones = await this.db
      .select({ proyectoId: proyectoPersonal.proyectoId })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
          inArray(proyectos.estado, ['activo', 'en_planificacion', 'reprogramado']),
        ),
      );

    const proyectoIds = [...new Set(asignaciones.map((a) => a.proyectoId))];
    if (proyectoIds.length === 0) return [];

    const filas = await this.db
      .select({
        tipoBloque: cronogramaBloques.tipoBloque,
        fechaInicio: cronogramaBloques.fechaInicio,
        fechaFin: cronogramaBloques.fechaFin,
        proyectoId: cronogramaBloques.proyectoId,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
      })
      .from(cronogramaBloques)
      .innerJoin(proyectos, eq(cronogramaBloques.proyectoId, proyectos.id))
      .where(
        and(
          inArray(cronogramaBloques.proyectoId, proyectoIds),
          inArray(cronogramaBloques.tipoBloque, ['traslado', 'induccion']),
        ),
      )
      .orderBy(cronogramaBloques.fechaInicio);

    return filas.map((f) => ({
      tipo: f.tipoBloque as 'traslado' | 'induccion',
      fechaInicio: f.fechaInicio,
      fechaFin: f.fechaFin,
      proyectoId: f.proyectoId,
      proyectoNombre: f.proyectoNombre,
      proyectoCodigo: f.proyectoCodigo,
    }));
  }

  // ─── Privados ───────────────────────────────────────────────────────────────

  private async _notificarRechazo(
    ausencia: { personalId: string; tipo: string; fechaInicio: string; fechaFin: string; motivo: string | null },
    usuarioId: string,
    motivoRechazo: string,
    esRrhh = false,
  ) {
    const [trabajador] = await this.db
      .select({ nombres: personal.nombres, apellidos: personal.apellidos, email: usuarios.email })
      .from(personal)
      .leftJoin(usuarios, eq(personal.id, usuarios.personalId))
      .where(eq(personal.id, ausencia.personalId))
      .limit(1);

    const [rechazador] = await this.db
      .select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);

    if (trabajador?.email) {
      await this.emailService.enviarNotificacionRechazo({
        destinatarioEmail: trabajador.email,
        trabajadorNombre: `${trabajador.nombres} ${trabajador.apellidos}`,
        tipoAusencia: ausencia.tipo,
        fechaInicio: ausencia.fechaInicio,
        fechaFin: ausencia.fechaFin,
        motivoRechazo,
        rechazadoPor: rechazador ? `${rechazador.nombres} ${rechazador.apellidos} (${esRrhh ? 'RRHH' : 'Líder'})` : 'Sistema',
      });
    }
  }

  private async _notificarPendienteRrhh(
    ausencia: { personalId: string; tipo: string; fechaInicio: string; fechaFin: string; motivo: string | null },
    usuarioId: string,
  ) {
    const [trabajador] = await this.db
      .select({ nombres: personal.nombres, apellidos: personal.apellidos })
      .from(personal)
      .where(eq(personal.id, ausencia.personalId))
      .limit(1);

    const [validador] = await this.db
      .select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);

    await this.emailService.enviarNotificacionPendienteRrhh({
      trabajadorNombre: trabajador ? `${trabajador.nombres} ${trabajador.apellidos}` : '—',
      tipoAusencia: ausencia.tipo,
      fechaInicio: ausencia.fechaInicio,
      fechaFin: ausencia.fechaFin,
      motivo: ausencia.motivo,
      validadoPor: validador ? `${validador.nombres} ${validador.apellidos}` : 'Sistema',
    });
  }

  private async _notificarAprobacionDefinitiva(
    ausencia: { personalId: string; tipo: string; fechaInicio: string; fechaFin: string; motivo: string | null; validadoLiderPor: string | null },
    usuarioId: string,
  ) {
    const [trabajador] = await this.db
      .select({ nombres: personal.nombres, apellidos: personal.apellidos, email: usuarios.email })
      .from(personal)
      .leftJoin(usuarios, eq(personal.id, usuarios.personalId))
      .where(eq(personal.id, ausencia.personalId))
      .limit(1);

    const [aprobador] = await this.db
      .select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })
      .from(usuarios)
      .where(eq(usuarios.id, usuarioId))
      .limit(1);

    let ccLiderEmail: string | undefined;
    if (ausencia.validadoLiderPor) {
      const [lider] = await this.db
        .select({ email: usuarios.email })
        .from(usuarios)
        .where(eq(usuarios.id, ausencia.validadoLiderPor))
        .limit(1);
      ccLiderEmail = lider?.email ?? undefined;
    }

    if (trabajador?.email) {
      await this.emailService.enviarNotificacionAprobacionDefinitiva({
        destinatarioEmail: trabajador.email,
        trabajadorNombre: `${trabajador.nombres} ${trabajador.apellidos}`,
        tipoAusencia: ausencia.tipo,
        fechaInicio: ausencia.fechaInicio,
        fechaFin: ausencia.fechaFin,
        aprobadoPor: aprobador ? `${aprobador.nombres} ${aprobador.apellidos}` : 'Sistema',
        ccLiderEmail,
      });
    }
  }

  private async _bloquearFechasCronograma(
    ausencia: { personalId: string; fechaInicio: string; fechaFin: string },
    usuarioId: string,
  ) {
    // Obtener proyectos activos donde está asignado el trabajador
    const asignaciones = await this.db
      .select({ proyectoId: proyectoPersonal.proyectoId })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, ausencia.personalId),
          eq(proyectos.estado, 'activo'),
          lte(proyectos.fechaInicio, ausencia.fechaFin),
          gte(proyectos.fechaFin, ausencia.fechaInicio),
        ),
      );

    if (asignaciones.length === 0) return;

    // Generar lista de fechas en el rango
    const fechas: string[] = [];
    const inicio = new Date(ausencia.fechaInicio + 'T00:00:00');
    const fin = new Date(ausencia.fechaFin + 'T00:00:00');
    for (let d = new Date(inicio); d <= fin; d.setDate(d.getDate() + 1)) {
      fechas.push(d.toISOString().split('T')[0]);
    }

    for (const asig of asignaciones) {
      for (const fecha of fechas) {
        // Insertar o ignorar si ya existe (la constraint unique evita duplicados)
        await this.db
          .insert(cronogramaDias)
          .values({
            proyectoId: asig.proyectoId,
            fecha,
            tipoDia: 'descanso',
            notas: `Bloqueado por ausencia aprobada (${ausencia.personalId})`,
            registradoPor: usuarioId,
          })
          .onConflictDoNothing({
            target: [cronogramaDias.fecha, cronogramaDias.proyectoId, cronogramaDias.tipoDia],
          });
      }
    }
  }

  /** Último día del mes en ISO (evita fechas inválidas como 2026-06-31). */
  private _ultimoDiaMesIso(anio: number, mes: number): string {
    const ultimo = new Date(anio, mes, 0);
    const y = ultimo.getFullYear();
    const m = String(ultimo.getMonth() + 1).padStart(2, '0');
    const d = String(ultimo.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}
