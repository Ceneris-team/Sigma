import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { comoPlataforma, comoTenant } from '../../db/contexto-rls';
import { archivoProtegidoSql } from '../retencion/archivo-protegido';
import { CertificadoBajaService } from './certificado-baja.service';
import {
  cerrojoBaja,
  ExportacionOrganizacionService,
} from './exportacion-organizacion.service';
import {
  archivosCompartidos,
  archivosDeBaja,
  eliminarAdjunto,
  eliminarExportaciones,
  esperaRetencion,
} from './baja-organizacion.archivos';

export interface EstadoBaja extends Record<string, unknown> {
  organizacion_id: string;
  exportacion_id: string;
  solicitada_en: string;
  elegible_desde: string;
  estado: 'pendiente' | 'retenida' | 'limpiando' | 'verificada';
  rutas_pendientes: string[] | null;
  filas_borradas: Record<string, number> | null;
  archivos_borrados: number;
  archivos_ausentes: number;
  archivos_compartidos: number;
  verificada_en: string | null;
}

const camposPublicos = sql`organizacion_id, solicitada_en, elegible_desde, estado, verificada_en,
  filas_borradas, archivos_borrados, archivos_ausentes, archivos_compartidos`;

@Injectable()
export class BajaOrganizacionService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(BajaOrganizacionService.name);
  private readonly dias = Number(process.env.SIGMA_RETENCION_BAJA_DIAS ?? 30);
  private timer?: NodeJS.Timeout;
  private trabajo?: Promise<void>;

  constructor(
    private readonly exportaciones: ExportacionOrganizacionService,
    private readonly certificados: CertificadoBajaService,
  ) {
    if (!Number.isSafeInteger(this.dias) || this.dias < 1 || this.dias > 3650) {
      throw new Error(
        'SIGMA_RETENCION_BAJA_DIAS debe ser un entero de 1 a 3650.',
      );
    }
  }

  onApplicationBootstrap() {
    const iniciar = () => {
      this.trabajo ??= this.procesarVencidas()
        .catch(() =>
          this.logger.error(
            'No se pudo consultar la cola de bajas de organización.',
          ),
        )
        .finally(() => {
          this.trabajo = undefined;
        });
    };
    iniciar();
    this.timer = setInterval(iniciar, 60_000).unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.trabajo;
  }

  async estado(tenant: string, plataforma = false) {
    const consultar = async () =>
      db.execute<EstadoBaja>(sql`
      SELECT ${camposPublicos} FROM bajas_organizacion WHERE organizacion_id=${tenant}::uuid`);
    const { rows } = await (plataforma
      ? comoPlataforma('consultar evidencia de baja', consultar)
      : comoTenant(tenant, consultar));
    return rows[0] ?? null;
  }

  async solicitar(tenant: string, usuarioId: string, exportacionId: string) {
    const existente = await this.estado(tenant);
    if (existente) return existente;

    const exportacion = await this.exportaciones.estado(
      tenant,
      usuarioId,
      exportacionId,
    );
    if (exportacion.estado !== 'completado' || !exportacion.expiraEn) {
      throw new ConflictException(
        'La exportación debe estar lista antes de solicitar la baja.',
      );
    }

    return comoPlataforma(
      'registrar baja autorizada por el administrador del tenant',
      () =>
        db.transaction(async (tx) => {
          await tx.execute(cerrojoBaja(tenant));
          await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
          const { rows: anterior } = await tx.execute<EstadoBaja>(sql`
          SELECT ${camposPublicos} FROM bajas_organizacion WHERE organizacion_id=${tenant}::uuid`);
          if (anterior[0]) return anterior[0];
          const { rows } = await tx.execute<EstadoBaja>(sql`
          INSERT INTO bajas_organizacion(organizacion_id,exportacion_id,elegible_desde)
          SELECT id,${exportacionId}::uuid,
            greatest(
              clock_timestamp() + ${this.dias}::int * interval '24 hours',
              ${exportacion.expiraEn}::timestamptz,
              (SELECT max(r.fecha_base + make_interval(days=>p.dias))
                FROM retencion_recursos r JOIN retencion_politicas p
                  ON p.tenant_id=r.tenant_id AND p.tipo=r.tipo
               WHERE r.tenant_id=${tenant}::uuid AND r.eliminado_en IS NULL AND p.activa)
            )
          FROM programas WHERE id=${tenant}::uuid
          RETURNING ${camposPublicos}`);
          if (!rows[0])
            throw new NotFoundException('Organización no encontrada.');
          await this.certificados.preparar(tx, tenant);
          return rows[0];
        }),
    );
  }

  async procesarVencidas() {
    return comoPlataforma(
      'ejecutar bajas de organizaciones vencidas',
      async () => {
        const { rows } = await db.execute<{ organizacion_id: string }>(sql`
        SELECT organizacion_id FROM bajas_organizacion
         WHERE estado <> 'verificada' AND elegible_desde <= clock_timestamp()
           AND proxima_revision <= clock_timestamp()
         ORDER BY proxima_revision, elegible_desde LIMIT 20`);
        for (const { organizacion_id: tenant } of rows) {
          try {
            if (await this.borrarDatos(tenant))
              await this.borrarArchivos(tenant);
          } catch (error) {
            this.logger.error(
              'Falló la baja de organización ' + tenant,
              error instanceof Error ? error.stack : undefined,
            );
            await db.execute(sql`UPDATE bajas_organizacion
            SET proxima_revision=clock_timestamp() + interval '5 minutes'
            WHERE organizacion_id=${tenant}::uuid AND estado<>'verificada'`);
          }
        }
        await this.certificados.emitirAnteriores();
      },
    );
  }

  private async borrarDatos(tenant: string) {
    return db.transaction(async (tx) => {
      await tx.execute(cerrojoBaja(tenant));
      await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
      const {
        rows: [baja],
      } = await tx.execute<EstadoBaja & { espera: boolean }>(sql`
        SELECT b.*, (${esperaRetencion}) AS espera
          FROM bajas_organizacion b WHERE organizacion_id=${tenant}::uuid
            AND elegible_desde<=clock_timestamp() FOR UPDATE`);
      if (!baja || baja.estado === 'verificada') return false;
      if (baja.estado === 'limpiando') return true;
      if (baja.espera) {
        await tx.execute(sql`UPDATE bajas_organizacion SET estado='retenida',
          proxima_revision=clock_timestamp() + interval '1 minute'
          WHERE organizacion_id=${tenant}::uuid`);
        return false;
      }

      const { rows: candidatos } = await tx.execute<{
        id: string;
        alterno: string | null;
        alterno_activo: boolean | null;
        owner: boolean;
      }>(sql`
        SELECT u.id, COALESCE(NULLIF(u.programa_id, ${tenant}::uuid), alterno.programa_id) AS alterno,
          alterno.activo AS alterno_activo,
          r.nombre='owner' AS owner
        FROM usuarios u JOIN roles r ON r.id=u.rol_id
        LEFT JOIN LATERAL (
          SELECT m.programa_id,m.activo FROM usuario_programa_rol m
          WHERE m.usuario_id=u.id AND m.programa_id<>${tenant}::uuid
          ORDER BY m.activo DESC,m.programa_id LIMIT 1
        ) alterno ON true
        WHERE u.programa_id=${tenant}::uuid OR EXISTS (
          SELECT 1 FROM usuario_programa_rol m WHERE m.usuario_id=u.id AND m.tenant_id=${tenant}::uuid
        ) FOR UPDATE OF u`);
      const cuentas = candidatos
        .filter((u) => !u.owner && !u.alterno)
        .map((u) => u.id);
      const { rows: adjuntos } = await tx.execute<{ ruta: string }>(
        archivosDeBaja(tenant, cuentas),
      );
      await tx.execute(
        sql`DELETE FROM sesiones WHERE programa_id=${tenant}::uuid`,
      );
      if (cuentas.length) {
        const ids = sql.join(
          cuentas.map((id) => sql`${id}::uuid`),
          sql`, `,
        );
        await tx.execute(
          sql`DELETE FROM sesiones WHERE usuario_id IN (${ids})`,
        );
        await tx.execute(
          sql`DELETE FROM push_tokens WHERE usuario_id IN (${ids})`,
        );
        // La clave interna queda para las FK de auditoría inmutable.
        await tx.execute(sql`UPDATE usuarios SET activo=false, nombres='Cuenta', apellidos='Eliminada',
          email=id || '@eliminada.invalid', password_hash='!', personal_id=NULL, programa_id=NULL,
          token_reset=NULL, token_reset_expira=NULL, firma_imagen_url=NULL, ultimo_acceso=NULL,
          intentos_fallidos=0, bloqueado_hasta=NULL, hibrido=false, hibrido_asignado_por=NULL,
          hibrido_asignado_en=NULL, hibrido_expira_en=NULL, hibrido_duracion_cantidad=NULL,
          hibrido_duracion_unidad=NULL, permisos_version=permisos_version+1, sesiones_revocadas_en=now()
          WHERE id IN (${ids})`);
      }
      for (const perfil of candidatos.filter((u) => u.owner || u.alterno)) {
        const programa = perfil.alterno_activo ? perfil.alterno : null;
        await tx.execute(sql`UPDATE usuarios SET programa_id=${programa}::uuid
          WHERE id=${perfil.id}::uuid AND programa_id=${tenant}::uuid`);
      }
      const {
        rows: [resultado],
      } = await tx.execute<{ filas: Record<string, number> }>(sql`
        SELECT hu47_borrar_filas(${tenant}::uuid) AS filas`);
      const filas = {
        ...resultado.filas,
        cuentas_anonimizadas: cuentas.length,
      };
      const rutas = JSON.stringify(adjuntos.map(({ ruta }) => ruta));
      await tx.execute(sql`UPDATE bajas_organizacion SET estado='limpiando',
        filas_borradas=${JSON.stringify(filas)}::jsonb,
        rutas_pendientes=ARRAY(SELECT jsonb_array_elements_text(${rutas}::jsonb))
        WHERE organizacion_id=${tenant}::uuid`);
      return true;
    });
  }

  private async borrarArchivos(tenant: string) {
    await db.transaction(async (tx) => {
      await tx.execute(cerrojoBaja(tenant));
      await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
      const {
        rows: [baja],
      } = await tx.execute<EstadoBaja>(sql`SELECT * FROM bajas_organizacion
        WHERE organizacion_id=${tenant}::uuid AND estado='limpiando' FOR UPDATE`);
      if (!baja) return;

      const rutas = baja.rutas_pendientes ?? [];
      const lote = rutas.slice(0, 100);
      const compartidos = new Set(
        lote.length
          ? (
              await tx.execute<{ ruta: string }>(archivosCompartidos(lote))
            ).rows.map((r) => r.ruta)
          : [],
      );
      let borrados = 0;
      let ausentes = 0;
      let conservados = 0;
      for (const ruta of lote) {
        const protegidos =
          ruta.startsWith('/uploads/') &&
          (await tx.execute<{ protegido: boolean }>(archivoProtegidoSql(ruta)))
            .rows[0]?.protegido;
        if (compartidos.has(ruta) || protegidos) conservados++;
        else if ((await eliminarAdjunto(ruta)) === 'eliminado') borrados++;
        else ausentes++;
      }

      const termina = rutas.length <= lote.length;
      if (termina)
        borrados += await eliminarExportaciones(tenant, baja.exportacion_id);
      await tx.execute(sql`UPDATE bajas_organizacion SET
        estado=CASE WHEN ${termina} THEN 'verificada' ELSE 'limpiando' END,
        verificada_en=CASE WHEN ${termina} THEN clock_timestamp() ELSE NULL END,
        rutas_pendientes=CASE WHEN ${termina} THEN NULL ELSE rutas_pendientes[${lote.length + 1}:] END,
        archivos_borrados=archivos_borrados+${borrados},
        archivos_ausentes=archivos_ausentes+${ausentes},
        archivos_compartidos=archivos_compartidos+${conservados}
        WHERE organizacion_id=${tenant}::uuid`);
      if (termina) await this.certificados.emitir(tx, tenant);
    });
  }
}
