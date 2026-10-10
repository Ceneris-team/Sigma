// src/modules/equipos/services/calibracion-alert.service.ts

import { Injectable, Inject } from '@nestjs/common';
import { filtroPrograma } from '../../../common/programa-contexto';
import { and, eq, inArray, ne, notInArray, or } from 'drizzle-orm';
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
