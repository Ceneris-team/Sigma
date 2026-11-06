// src/modules/equipos/services/calibracion-alert.service.ts

import { Injectable, Inject } from '@nestjs/common';
import { filtroPrograma } from '../../../common/programa-contexto';
import { and, eq, inArray, ne, notInArray, or, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../db/schema';
import { equipos, certificadosCalibracion, alertasVencimiento } from '../../../db/schema/equipos';
import { tiposEquipo } from '../../../db/schema/equipos';
import { DB } from '../../../db/tokens';

@Injectable()
export class CalibracionAlertService {
    constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    ) {}

  // ─── Hook: limpiar alertas al cargar nuevo certificado ───────────────────
  // Llamar desde EquiposService.cargarCertificado() después de insertar

  async alertasCesanConNuevoCertificado(equipoId: string): Promise<void> {
    await this.db
      .update(alertasVencimiento)
      .set({
        leida:   true,
        leidaEn: new Date().toISOString(),
      })
      .where(
        and(
          eq(alertasVencimiento.tipoEntidad, 'equipo_calibracion'),
          eq(alertasVencimiento.entidadId, equipoId),
          eq(alertasVencimiento.leida, false),
        ),
      );
  }

  // ─── Listar alertas activas (endpoint in-app) ─────────────────────────────

  async listarAlertasActivas() {
    await this.sincronizarEstadoPorFecha();
    await this.sincronizarAlertasDesdeEstadoEquipos();

    return this.db
      .select({
        id:              alertasVencimiento.id,
        tipoAlerta:      alertasVencimiento.tipoAlerta,
        enviadaEn:       alertasVencimiento.enviadaEn,
        leida:           alertasVencimiento.leida,
        leidaEn:         alertasVencimiento.leidaEn,
        equipoId:        equipos.id,
        numeroSerie:     equipos.numeroSerie,
        nombreModelo:    equipos.nombreModelo,
        estadoCalibracion: equipos.estadoCalibracion,
        tipoEquipo:      tiposEquipo.nombre,
        fechaVencimiento: certificadosCalibracion.fechaVencimiento,
      })
      .from(alertasVencimiento)
      .innerJoin(equipos,     eq(alertasVencimiento.entidadId, equipos.id))
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .leftJoin(
        certificadosCalibracion,
        and(
          eq(certificadosCalibracion.equipoId, equipos.id),
          eq(certificadosCalibracion.vigente, true),
        ),
      )
      .where(
        and(
          eq(alertasVencimiento.tipoEntidad, 'equipo_calibracion'),
          eq(alertasVencimiento.leida, false),
          filtroPrograma(equipos.programaId),
        ),
      )
      .orderBy(alertasVencimiento.enviadaEn);
  }

  /**
   * equipos.estado_calibracion no cambia solo al pasar la fecha ni al cargar un
   * certificado, y desde HT-11 no hay cron diario. Se recalcula aquí desde el
   * certificado vigente, con la regla de detectores.ts (30 días = por vencer),
   * para que alertas, inventario, listados y bloqueos de asignación digan lo
   * mismo. Un equipo sin certificado vigente conserva su estado.
   */
  async sincronizarEstadoPorFecha(): Promise<void> {
    await this.db.execute(sql`
      UPDATE equipos e
      SET estado_calibracion = c.estado::estado_calibracion, updated_at = now()
      FROM (
        SELECT equipo_id, CASE
          WHEN max(fecha_vencimiento) < (now() AT TIME ZONE 'America/Lima')::date THEN 'vencida'
          WHEN max(fecha_vencimiento) <= (now() AT TIME ZONE 'America/Lima')::date + 30 THEN 'por_vencer'
          ELSE 'vigente' END AS estado
        FROM certificados_calibracion
        WHERE vigente AND fecha_vencimiento IS NOT NULL
        GROUP BY equipo_id
      ) c
      WHERE c.equipo_id = e.id AND e.activo AND e.estado_calibracion::text <> c.estado`);
  }

  /**
   * Alinea alertas_vencimiento con equipos.estado_calibracion (por_vencer / vencida).
   * Crea filas faltantes y cierra las obsoletas. Es la única alerta de
   * calibración: se ve en la app, por programa, y no se envía por correo
   * (HT-11: ya no hay cron diario que mande un correo con los equipos de
   * todos los programas).
   */
  async sincronizarAlertasDesdeEstadoEquipos(): Promise<void> {
    const ahora = new Date().toISOString();

    const equiposSinAlerta = this.db
      .select({ id: equipos.id })
      .from(equipos)
      .where(
        or(
          eq(equipos.activo, false),
          notInArray(equipos.estadoCalibracion, ['por_vencer', 'vencida']),
        ),
      );

    await this.db
      .update(alertasVencimiento)
      .set({ leida: true, leidaEn: ahora })
      .where(
        and(
          eq(alertasVencimiento.tipoEntidad, 'equipo_calibracion'),
          eq(alertasVencimiento.leida, false),
          inArray(alertasVencimiento.entidadId, equiposSinAlerta),
        ),
      );

    const equiposAlertables = await this.db
      .select({
        equipoId:            equipos.id,
        tenantId:            equipos.tenantId,
        estadoCalibracion:   equipos.estadoCalibracion,
      })
      .from(equipos)
      .where(
        and(
          eq(equipos.activo, true),
          inArray(equipos.estadoCalibracion, ['por_vencer', 'vencida']),
        ),
      );

    for (const fila of equiposAlertables) {
      const tipoAlerta = fila.estadoCalibracion as 'por_vencer' | 'vencida';

      await this.db
        .update(alertasVencimiento)
        .set({ leida: true, leidaEn: ahora })
        .where(
          and(
            eq(alertasVencimiento.tipoEntidad, 'equipo_calibracion'),
            eq(alertasVencimiento.entidadId, fila.equipoId),
            eq(alertasVencimiento.leida, false),
            ne(alertasVencimiento.tipoAlerta, tipoAlerta),
          ),
        );

      const yaExiste = await this.db
        .select({ id: alertasVencimiento.id })
        .from(alertasVencimiento)
        .where(
          and(
            eq(alertasVencimiento.tipoEntidad, 'equipo_calibracion'),
            eq(alertasVencimiento.entidadId, fila.equipoId),
            eq(alertasVencimiento.tipoAlerta, tipoAlerta),
            eq(alertasVencimiento.leida, false),
          ),
        )
        .limit(1);

      if (yaExiste.length > 0) continue;

      await this.db.insert(alertasVencimiento).values({
        // La tabla no tiene referencia verificable: la organización la da el equipo.
        tenantId:     fila.tenantId,
        tipoEntidad:  'equipo_calibracion',
        entidadId:    fila.equipoId,
        tipoAlerta,
        // Columna NOT NULL de cuando la alerta se enviaba por correo.
        emailDestino: '',
      });
    }
  }

  // ─── Marcar alerta como leída ─────────────────────────────────────────────

  async marcarLeida(alertaId: string): Promise<void> {
    await this.db
      .update(alertasVencimiento)
      .set({ leida: true, leidaEn: new Date().toISOString() })
      .where(eq(alertasVencimiento.id, alertaId));
  }
}
