import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { exigirAdministrarPrograma } from '../../common/acceso-programa';
import { comoPlataforma, comoTenant } from '../../db/contexto-rls';
import * as schema from '../../db/schema';
import {
  CANALES_NOTIFICACION,
  EVENTOS_NOTIFICACION,
  reglaInicial,
  renderizarPlantilla,
  type CanalNotificacion,
  type ContextoNotificacion,
  type EventoNotificacion,
  type ReglaNotificacion,
} from '../../db/schema/notificaciones-tipos';
import { DB } from '../../db/tokens';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ColaTrabajosService } from '../cola-trabajos/cola-trabajos.service';
import {
  CanalesNotificacionService,
  type ResultadoEnvio,
} from './canales-notificacion.service';

const {
  notificacionReglas: reglas,
  notificacionPreferencias: preferencias,
  notificacionEventos: eventos,
  notificacionEnvios: envios,
  organizaciones,
  programas,
  usuarios,
  usuarioProgramaRol: membresias,
} = schema;
type Base = PostgresJsDatabase<typeof schema>;
type BaseTransaccion = Pick<Base, 'insert'>;
const TRABAJO_NOTIFICACIONES = 'notificaciones.organizacion';
const envioInterrumpido = and(
  eq(envios.estado, 'en_proceso'),
  sql`${envios.iniciadoEn} < now() - interval '30 minutes'`,
);

export async function registrarEventoNotificacion(
  db: BaseTransaccion,
  tenantId: string,
  evento: EventoNotificacion,
  clave: string,
  datos: ContextoNotificacion,
) {
  await db
    .insert(eventos)
    .values({ tenantId, evento, clave, datos })
    .onConflictDoNothing();
}

export function eventoValido(valor: string): EventoNotificacion {
  const evento = EVENTOS_NOTIFICACION.find((e) => e === valor);
  if (!evento)
    throw new BadRequestException('Evento de notificación desconocido.');
  return evento;
}

@Injectable()
export class NotificacionesOrganizacionService {
  private readonly logger = new Logger(NotificacionesOrganizacionService.name);

  constructor(
    @Inject(DB) private readonly db: Base,
    private readonly canales: CanalesNotificacionService,
    private readonly cola: ColaTrabajosService,
  ) {
    this.cola.registrar(TRABAJO_NOTIFICACIONES, async ({ programaId }) => {
      if (!programaId) return;
      return comoTenant(programaId, async () => {
        const [tenant] = await this.db
          .select({ id: organizaciones.id, nombre: organizaciones.nombre })
          .from(organizaciones)
          .where(
            and(
              eq(organizaciones.id, programaId),
              eq(organizaciones.estado, 'activo'),
              isNull(organizaciones.suspendidaEn),
            ),
          );
        if (tenant) await this.procesarOrganizacion(tenant);
      });
    });
  }

  async tenantAdministrable(codigo: string, usuario: JwtPayload) {
    const [programa] = await this.db
      .select({
        id: programas.id,
        tenantId: programas.tenantId,
        nombre: programas.nombre,
      })
      .from(programas)
      .where(eq(programas.codigo, codigo.toUpperCase()));
    if (!programa) throw new NotFoundException('Espacio no encontrado.');
    exigirAdministrarPrograma(usuario, programa);
    return programa.tenantId;
  }

  private miembros(
    db: Pick<Base, 'selectDistinct'>,
    tenantId: string,
    ids?: string[],
  ) {
    return db
      .selectDistinct({
        id: usuarios.id,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
        email: usuarios.email,
      })
      .from(membresias)
      .innerJoin(usuarios, eq(usuarios.id, membresias.usuarioId))
      .where(
        and(
          eq(membresias.tenantId, tenantId),
          eq(membresias.activo, true),
          eq(usuarios.activo, true),
          ids ? inArray(usuarios.id, ids) : undefined,
        ),
      )
      .orderBy(
        asc(usuarios.apellidos),
        asc(usuarios.nombres),
        asc(usuarios.id),
      );
  }

  async configuracion(tenantId: string) {
    const [configuradas, miembros] = await Promise.all([
      this.db.select().from(reglas).where(eq(reglas.tenantId, tenantId)),
      this.miembros(this.db, tenantId),
    ]);
    return {
      reglas: Object.fromEntries(
        EVENTOS_NOTIFICACION.map((evento) => [
          evento,
          configuradas.find((fila) => fila.evento === evento)?.regla ??
            reglaInicial(evento),
        ]),
      ),
      miembros: miembros.map(({ id, nombres, apellidos }) => ({
        id,
        nombre: `${nombres} ${apellidos}`,
      })),
    };
  }

  async guardarRegla(
    tenantId: string,
    evento: EventoNotificacion,
    regla: ReglaNotificacion,
  ) {
    if (
      regla.destinatarios.length &&
      (await this.miembros(this.db, tenantId, regla.destinatarios)).length !==
        regla.destinatarios.length
    ) {
      throw new BadRequestException(
        'Selecciona destinatarios activos de esta organización.',
      );
    }
    if (
      regla.canales.length &&
      !regla.destinatarios.length &&
      !(evento.startsWith('ficha_') && regla.autorFicha)
    ) {
      throw new BadRequestException(
        'Selecciona al menos un destinatario para activar la alerta.',
      );
    }
    await this.db
      .insert(reglas)
      .values({ tenantId, evento, regla })
      .onConflictDoUpdate({
        target: [reglas.tenantId, reglas.evento],
        set: { regla },
      });
    return regla;
  }

  private async tenantPreferencias(usuario: JwtPayload) {
    if (!usuario.programaId)
      throw new ForbiddenException('Selecciona tu organización.');
    const [registro] = await this.db
      .select({ tenantId: programas.tenantId })
      .from(programas)
      .where(eq(programas.id, usuario.programaId));
    if (
      !registro ||
      !(await this.miembros(this.db, registro.tenantId, [usuario.sub])).length
    ) {
      throw new ForbiddenException('Necesitas una membresía activa.');
    }
    return registro.tenantId;
  }

  async misPreferencias(usuario: JwtPayload) {
    const tenantId = await this.tenantPreferencias(usuario);
    const filas = await this.db
      .select()
      .from(preferencias)
      .where(
        and(
          eq(preferencias.tenantId, tenantId),
          eq(preferencias.usuarioId, usuario.sub),
        ),
      );
    return Object.fromEntries(
      EVENTOS_NOTIFICACION.map((evento) => [
        evento,
        filas.find((fila) => fila.evento === evento)?.canales ??
          CANALES_NOTIFICACION,
      ]),
    );
  }

  async guardarPreferencia(
    usuario: JwtPayload,
    evento: EventoNotificacion,
    canales: CanalNotificacion[],
  ) {
    const tenantId = await this.tenantPreferencias(usuario);
    await this.db
      .insert(preferencias)
      .values({ tenantId, usuarioId: usuario.sub, evento, canales })
      .onConflictDoUpdate({
        target: [
          preferencias.tenantId,
          preferencias.usuarioId,
          preferencias.evento,
        ],
        set: { canales },
      });
    return { canales };
  }

  historial(tenantId: string) {
    return this.db
      .select({
        id: envios.id,
        evento: eventos.evento,
        canal: envios.canal,
        estado: envios.estado,
        titulo: envios.titulo,
        detalle: envios.detalle,
        creadoEn: envios.creadoEn,
        enviadoEn: envios.enviadoEn,
        rebotadoEn: envios.rebotadoEn,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
      })
      .from(envios)
      .innerJoin(
        eventos,
        and(
          eq(eventos.id, envios.eventoId),
          eq(eventos.tenantId, envios.tenantId),
        ),
      )
      .leftJoin(usuarios, eq(usuarios.id, envios.usuarioId))
      .where(eq(envios.tenantId, tenantId))
      .orderBy(desc(envios.creadoEn), desc(envios.id))
      .limit(100);
  }

  async registrarEmo(tenantId: string, eventoId: string, fecha: string) {
    await comoTenant(tenantId, async () => {
      const [org] = await this.db
        .select({ id: organizaciones.id })
        .from(organizaciones)
        .where(
          and(
            eq(organizaciones.id, tenantId),
            eq(organizaciones.estado, 'activo'),
            isNull(organizaciones.suspendidaEn),
          ),
        );
      if (!org) throw new NotFoundException('Organización no disponible.');
      await registrarEventoNotificacion(
        this.db,
        tenantId,
        'emo',
        `${eventoId}:${fecha}`,
        { fecha, referencia: '' },
      );
    });
  }

  @Cron('0 7 * * *', {
    name: 'notificaciones-calibracion',
    timeZone: 'America/Lima',
    waitForCompletion: true,
    disabled: process.env.NODE_ENV === 'test',
  })
  async revisarCalibraciones() {
    for (const { id } of await this.organizacionesActivas()) {
      try {
        await comoTenant(id, () => this.registrarCalibraciones(id));
      } catch {
        this.logger.error(
          `No se pudo revisar la calibración de equipos de ${id}.`,
        );
      }
    }
  }

  async registrarCalibraciones(tenantId: string) {
    // Para una misma serie y programa, el catálogo de detectores tiene prioridad
    // cuando registra una fecha. Una renovación genera un aviso para la fecha nueva.
    await this.db.execute(sql`
      WITH fechas AS (
        SELECT programa_id, lower(btrim(serie)) AS serie, serie AS referencia,
               fecha_vencimiento AS fecha, 0 AS prioridad, id
        FROM gas_detectores WHERE tenant_id = ${tenantId} AND fecha_vencimiento IS NOT NULL
        UNION ALL
        SELECT e.programa_id, lower(btrim(e.numero_serie)), e.numero_serie,
               coalesce(c.fecha, e.fecha_proxima_calibracion), 1, e.id
        FROM equipos e
        LEFT JOIN LATERAL (
          SELECT max(fecha_vencimiento) AS fecha FROM certificados_calibracion
          WHERE equipo_id = e.id AND tenant_id = e.tenant_id AND vigente
        ) c ON true
        WHERE e.tenant_id = ${tenantId} AND e.activo
          AND coalesce(c.fecha, e.fecha_proxima_calibracion) IS NOT NULL
      ), vigentes AS (
        SELECT DISTINCT ON (programa_id, serie) programa_id, serie, referencia, fecha
        FROM fechas ORDER BY programa_id, serie, prioridad, fecha DESC, id
      )
      INSERT INTO notificacion_eventos (tenant_id, evento, clave, datos)
      SELECT ${tenantId}, 'calibracion', programa_id || ':' || serie || ':' || fecha,
             jsonb_build_object('referencia', referencia, 'fecha', to_char(fecha, 'YYYY-MM-DD'))
      FROM vigentes
      WHERE fecha BETWEEN (now() AT TIME ZONE 'America/Lima')::date
                      AND (now() AT TIME ZONE 'America/Lima')::date + 30
        AND EXISTS (SELECT 1 FROM notificacion_reglas
                    WHERE tenant_id = ${tenantId} AND evento = 'calibracion'
                      AND regla->'canales' <> '[]'::jsonb)
      ON CONFLICT (tenant_id, evento, clave) DO NOTHING
    `);
  }

  async registrarRebote(envioId: string) {
    await comoPlataforma('notificaciones: confirmar rebote SMTP', () =>
      this.db
        .update(envios)
        .set({
          estado: 'rebotado',
          detalle: 'smtp_rebote_posterior',
          rebotadoEn: sql`now()`,
        })
        .where(
          and(
            eq(envios.id, envioId),
            eq(envios.canal, 'correo'),
            inArray(envios.estado, ['aceptado', 'en_proceso', 'sin_confirmar']),
          ),
        ),
    );
  }

  @Cron('* * * * *', {
    name: 'notificaciones-despacho',
    waitForCompletion: true,
    disabled: process.env.NODE_ENV === 'test',
  })
  async despacharPendientes() {
    const minuto = Math.floor(Date.now() / 60_000);
    for (const tenant of await this.organizacionesActivas(true)) {
      try {
        await this.cola.encolar({
          tipo: TRABAJO_NOTIFICACIONES,
          version: 1,
          programaId: tenant.id,
          usuarioId: null,
          claveIdempotencia: `${tenant.id}:${minuto}`,
          datos: {},
        });
      } catch {
        this.logger.error(
          `No se pudo encolar el despacho de notificaciones de ${tenant.id}.`,
        );
      }
    }
  }

  async procesarOrganizacion(tenant: { id: string; nombre: string }) {
    await this.prepararEnvios(tenant);
    // Si el proceso cayó durante la llamada al proveedor no se sabe si la aceptó.
    // Se registra ese resultado sin volver a enviar el aviso a ciegas.
    await this.db
      .update(envios)
      .set({ estado: 'sin_confirmar', detalle: 'envio_interrumpido' })
      .where(and(eq(envios.tenantId, tenant.id), envioInterrumpido));
    const pendientes = await this.db
      .select({ id: envios.id })
      .from(envios)
      .where(
        and(eq(envios.tenantId, tenant.id), eq(envios.estado, 'pendiente')),
      )
      .orderBy(asc(envios.creadoEn), asc(envios.id))
      .limit(50);
    // Límite de concurrencia para no saturar al proveedor ni el pool de la BD.
    for (let inicio = 0; inicio < pendientes.length; inicio += 5) {
      await Promise.all(
        pendientes
          .slice(inicio, inicio + 5)
          .map(({ id }) => this.enviar(tenant.id, id)),
      );
    }
  }

  private async prepararEnvios(tenant: { id: string; nombre: string }) {
    await this.db.transaction(async (tx) => {
      const pendientes = await tx
        .select()
        .from(eventos)
        .where(
          and(eq(eventos.tenantId, tenant.id), isNull(eventos.procesadoEn)),
        )
        .orderBy(asc(eventos.creadoEn), asc(eventos.id))
        .limit(30)
        .for('update', { skipLocked: true });
      const configuradas = await tx
        .select()
        .from(reglas)
        .where(eq(reglas.tenantId, tenant.id));
      for (const evento of pendientes) {
        const regla =
          configuradas.find((fila) => fila.evento === evento.evento)?.regla ??
          reglaInicial(evento.evento);
        const ids = [...regla.destinatarios];
        if (regla.autorFicha && evento.datos.autorId)
          ids.push(evento.datos.autorId);

        if (regla.canales.length && ids.length) {
          const miembros = await this.miembros(tx, tenant.id, ids);
          const mensajes = regla.canales.map((canal) => ({
            canal,
            ...renderizarPlantilla(regla.plantillas[canal], {
              organizacion: tenant.nombre,
              referencia: evento.datos.referencia,
              fecha: evento.datos.fecha ?? '',
            }),
          }));
          const filas = miembros.flatMap(({ id: usuarioId }) =>
            mensajes.map((mensaje) => ({
              ...mensaje,
              tenantId: tenant.id,
              usuarioId,
              eventoId: evento.id,
            })),
          );
          if (filas.length)
            await tx.insert(envios).values(filas).onConflictDoNothing();
        }
        await tx
          .update(eventos)
          .set({ procesadoEn: sql`now()` })
          .where(
            and(eq(eventos.id, evento.id), eq(eventos.tenantId, tenant.id)),
          );
      }
    });
  }

  private async enviar(tenantId: string, id: string) {
    const alcance = and(eq(envios.tenantId, tenantId), eq(envios.id, id));
    const [envio] = await this.db
      .update(envios)
      .set({ estado: 'en_proceso', iniciadoEn: sql`now()` })
      .where(and(alcance, eq(envios.estado, 'pendiente')))
      .returning();
    if (!envio) return;
    let resultado: ResultadoEnvio;
    try {
      resultado = await this.entregar(envio);
    } catch {
      resultado = { estado: 'error', detalle: 'error_de_envio' };
    }
    const [registrado] = await this.db
      .update(envios)
      .set({
        estado: resultado.estado,
        detalle: resultado.detalle ?? null,
        enviadoEn: resultado.estado === 'aceptado' ? sql`now()` : null,
        rebotadoEn: resultado.rebote ? sql`now()` : null,
      })
      .where(and(alcance, eq(envios.estado, 'en_proceso')))
      .returning({ id: envios.id });

    // El aviso de rebote puede llegar antes de que termine la llamada SMTP.
    if (!registrado && resultado.estado === 'aceptado') {
      await this.db
        .update(envios)
        .set({ enviadoEn: sql`now()` })
        .where(
          and(alcance, eq(envios.estado, 'rebotado'), isNull(envios.enviadoEn)),
        );
    }
  }

  private async entregar(
    envio: typeof envios.$inferSelect,
  ): Promise<ResultadoEnvio> {
    if (!envio.usuarioId)
      return { estado: 'omitido', detalle: 'destinatario_inactivo' };
    const [usuario] = await this.miembros(this.db, envio.tenantId, [
      envio.usuarioId,
    ]);
    if (!usuario)
      return { estado: 'omitido', detalle: 'destinatario_inactivo' };

    const [evento] = await this.db
      .select({
        evento: eventos.evento,
        datos: eventos.datos,
        regla: reglas.regla,
      })
      .from(eventos)
      .leftJoin(
        reglas,
        and(
          eq(reglas.tenantId, eventos.tenantId),
          eq(reglas.evento, eventos.evento),
        ),
      )
      .where(
        and(
          eq(eventos.id, envio.eventoId),
          eq(eventos.tenantId, envio.tenantId),
        ),
      );
    const regla = evento.regla ?? reglaInicial(evento.evento);
    const autor = regla.autorFicha && evento.datos.autorId === usuario.id;
    if (
      !regla.canales.includes(envio.canal) ||
      (!autor && !regla.destinatarios.includes(usuario.id))
    ) {
      return { estado: 'omitido', detalle: 'regla_actualizada' };
    }
    const [preferencia] = await this.db
      .select({ canales: preferencias.canales })
      .from(preferencias)
      .where(
        and(
          eq(preferencias.tenantId, envio.tenantId),
          eq(preferencias.usuarioId, usuario.id),
          eq(preferencias.evento, evento.evento),
        ),
      );
    if (preferencia && !preferencia.canales.includes(envio.canal)) {
      return { estado: 'omitido', detalle: 'preferencia_del_usuario' };
    }
    return envio.canal === 'correo'
      ? this.canales.correo(
          envio.id,
          usuario.email,
          envio.titulo,
          envio.mensaje,
        )
      : this.canales.movil(
          usuario.id,
          envio.titulo,
          envio.mensaje,
          evento.datos.fichaId,
        );
  }

  private async organizacionesActivas(conPendientes = false) {
    return comoPlataforma(
      'notificaciones: recorrer organizaciones activas',
      () =>
        this.db
          .select({ id: organizaciones.id, nombre: organizaciones.nombre })
          .from(organizaciones)
          .where(
            and(
              eq(organizaciones.estado, 'activo'),
              isNull(organizaciones.suspendidaEn),
              conPendientes
                ? or(
                    exists(
                      this.db
                        .select({ id: eventos.id })
                        .from(eventos)
                        .where(
                          and(
                            eq(eventos.tenantId, organizaciones.id),
                            isNull(eventos.procesadoEn),
                          ),
                        ),
                    ),
                    exists(
                      this.db
                        .select({ id: envios.id })
                        .from(envios)
                        .where(
                          and(
                            eq(envios.tenantId, organizaciones.id),
                            or(
                              eq(envios.estado, 'pendiente'),
                              envioInterrumpido,
                            ),
                          ),
                        ),
                    ),
                  )
                : undefined,
            ),
          ),
    );
  }
}
