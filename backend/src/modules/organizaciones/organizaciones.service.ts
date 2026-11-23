import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import {
  calcularIndicadores,
  leerPrecios,
  type Indicadores,
} from './organizaciones-indicadores.logic';
import { comoPlataforma } from '../../db/contexto-rls';
import {
  limiteConfigurado,
  planesConfigurados,
} from '../usuarios/cupo-usuarios';
import {
  ACCION_AUDITORIA,
  armarListado,
  estadoVisible,
  reglaCambioPlan,
  reglaReactivar,
  reglaSuspender,
  type FiltrosOrganizaciones,
  type ListadoOrganizaciones,
  type OrganizacionListado,
  type ResultadoRegla,
} from './organizaciones.logic';

const { auditoriaAcciones, organizaciones, usuarios } = schema;
type Db = PostgresJsDatabase<typeof schema>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Quién hace la operación y desde dónde, para la auditoría. */
export interface AutorOperacion {
  usuarioId: string;
  ip: string | null;
}

/** Lo que devuelve cada operación: el estado nuevo de la organización. */
export interface OrganizacionActualizada {
  id: string;
  nombre: string;
  plan: string;
  estado: string;
  suspension: { desde: string; motivo: string } | null;
}

export interface EntradaAuditoria {
  id: string;
  accion: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  usuario: { id: string; nombre: string; email: string } | null;
  ip: string | null;
  fecha: string;
}

interface FilaOrganizacion extends Record<string, unknown> {
  id: string;
  nombre: string;
  codigo: string;
  plan: string;
  estado: string;
  suspendida_en: string | null;
  motivo_suspension: string | null;
  es_demo: boolean;
  activo: boolean;
  creada_en: string;
  usuarios: number;
  proyectos: number;
  ultimo_acceso: string | null;
}

@Injectable()
export class OrganizacionesService {
  constructor(
    @Inject(DB)
    private readonly db: Db,
  ) {}

  /**
   * Todas las organizaciones que tienen espacio, con su plan, estado y uso.
   * Las de un demo ya borrado (organización 'inactivo' sin programa) no se
   * listan: no queda nada que administrar en ellas.
   */
  async listar(filtros: FiltrosOrganizaciones): Promise<ListadoOrganizaciones> {
    const filas = await comoPlataforma(
      'owner: panel Ceneris, listado de organizaciones',
      () =>
        this.db.execute<FilaOrganizacion>(sql`
        WITH cuentas AS (
          SELECT u.programa_id AS tenant_id, u.id, u.ultimo_acceso
          FROM usuarios u WHERE u.activo AND u.programa_id IS NOT NULL
          UNION
          SELECT m.tenant_id, u.id, u.ultimo_acceso
          FROM usuario_programa_rol m JOIN usuarios u ON u.id = m.usuario_id
          WHERE m.activo AND u.activo
        ),
        uso_usuarios AS (
          SELECT tenant_id, count(DISTINCT id)::int AS usuarios, max(ultimo_acceso) AS ultimo_acceso
          FROM cuentas GROUP BY tenant_id
        ),
        uso_proyectos AS (
          SELECT tenant_id, count(*)::int AS proyectos FROM proyectos GROUP BY tenant_id
        )
        SELECT o.id, o.nombre, p.codigo, o.plan, o.estado,
               o.suspendida_en, o.motivo_suspension,
               p.es_demo, p.activo,
               o.created_at AS creada_en,
               coalesce(uu.usuarios, 0) AS usuarios,
               coalesce(up.proyectos, 0) AS proyectos,
               uu.ultimo_acceso
        FROM organizaciones o
        JOIN programas p ON p.id = o.id
        LEFT JOIN uso_usuarios uu ON uu.tenant_id = o.id
        LEFT JOIN uso_proyectos up ON up.tenant_id = o.id
      `),
    );
    return armarListado(
      filas.map((f) => this.mapear(f)),
      filtros,
      planesConfigurados(),
    );
  }

  /** SIG-595: cambia el plan. El cupo nuevo rige desde la próxima invitación. */
  cambiarPlan(
    id: string,
    plan: string,
    motivo: string,
    autor: AutorOperacion,
  ): Promise<OrganizacionActualizada> {
    return this.operar(
      id,
      'owner: panel Ceneris, cambio de plan',
      async (tx, actual) => {
        exigir(reglaCambioPlan(actual.plan, plan, planesConfigurados()));
        const [nueva] = await tx
          .update(organizaciones)
          .set({ plan, updatedAt: sql`now()` })
          .where(eq(organizaciones.id, id))
          .returning();
        await auditar(
          tx,
          autor,
          ACCION_AUDITORIA.cambiarPlan,
          id,
          { plan: actual.plan },
          { plan, motivo },
        );
        return nueva;
      },
    );
  }

  /**
   * SIG-595: suspende la organización. Desde la siguiente petición nadie de
   * ella salvo el owner usa el API (JwtStrategy) ni inicia sesión.
   */
  suspender(
    id: string,
    motivo: string,
    autor: AutorOperacion,
  ): Promise<OrganizacionActualizada> {
    return this.operar(
      id,
      'owner: panel Ceneris, suspensión',
      async (tx, actual) => {
        exigir(reglaSuspender(actual.suspendidaEn));
        const [nueva] = await tx
          .update(organizaciones)
          .set({
            suspendidaEn: sql`now()`,
            motivoSuspension: motivo,
            suspendidaPor: autor.usuarioId,
            updatedAt: sql`now()`,
          })
          .where(eq(organizaciones.id, id))
          .returning();
        await auditar(
          tx,
          autor,
          ACCION_AUDITORIA.suspender,
          id,
          { suspendida: false },
          { suspendida: true, motivo },
        );
        return nueva;
      },
    );
  }

  /** SIG-595: levanta la suspensión; los usuarios vuelven a entrar sin más. */
  reactivar(
    id: string,
    motivo: string,
    autor: AutorOperacion,
  ): Promise<OrganizacionActualizada> {
    return this.operar(
      id,
      'owner: panel Ceneris, reactivación',
      async (tx, actual) => {
        exigir(reglaReactivar(actual.suspendidaEn));
        const [nueva] = await tx
          .update(organizaciones)
          .set({
            suspendidaEn: null,
            motivoSuspension: null,
            suspendidaPor: null,
            updatedAt: sql`now()`,
          })
          .where(eq(organizaciones.id, id))
          .returning();
        await auditar(
          tx,
          autor,
          ACCION_AUDITORIA.reactivar,
          id,
          {
            suspendida: true,
            // ISO, no el texto de Postgres con la zona del servidor.
            suspendidaEn: actual.suspendidaEn
              ? aIso(actual.suspendidaEn)
              : null,
            motivoSuspension: actual.motivoSuspension,
          },
          { suspendida: false, motivo },
        );
        return nueva;
      },
    );
  }

  /**
   * SIG-596: MRR, churn y tenants activos, hoy y en los últimos `meses`.
   * Solo organizaciones reales: los demos no facturan. Las definiciones
   * están en organizaciones-indicadores.logic.
   */
  async indicadores(meses: number, ahora = new Date()): Promise<Indicadores> {
    const { eventos, historiaDesde } = await comoPlataforma(
      'owner: panel Ceneris, indicadores',
      async () => {
        const filas = await this.db.execute<{
          organizacion_id: string;
          activa: boolean;
          plan: string;
          desde: string | Date;
        }>(sql`
          SELECT a.organizacion_id, a.activa, a.plan, a.desde
          FROM organizaciones_actividad a
          JOIN programas p ON p.id = a.organizacion_id AND NOT p.es_demo
          ORDER BY a.desde
        `);
        // Desde cuándo hay historia real: el día que se aplicó 0134.
        const [migracion] = await this.db.execute<{
          applied_at: string | Date;
        }>(sql`
          SELECT applied_at FROM _manual_migrations
          WHERE filename = '0134_organizaciones_actividad.sql'
        `);
        return { eventos: filas, historiaDesde: migracion?.applied_at ?? null };
      },
    );
    return calcularIndicadores(
      eventos.map((f) => ({
        organizacionId: f.organizacion_id,
        activa: f.activa,
        plan: f.plan,
        desde: new Date(f.desde),
      })),
      leerPrecios(
        process.env.PRECIOS_PLANES_MENSUALES,
        process.env.MONEDA_PLANES,
      ),
      ahora,
      meses,
      historiaDesde ? new Date(historiaDesde) : null,
    );
  }

  /** Historial de cambios de plan, suspensiones y reactivaciones, del más reciente al más antiguo. */
  async historial(id: string): Promise<EntradaAuditoria[]> {
    return comoPlataforma('owner: panel Ceneris, auditoría', async () => {
      await this.exigirExiste(this.db, id);
      const filas = await this.db
        .select({
          id: auditoriaAcciones.id,
          accion: auditoriaAcciones.accion,
          antes: auditoriaAcciones.datosAntes,
          despues: auditoriaAcciones.datosDespues,
          ip: auditoriaAcciones.ipOrigen,
          fecha: auditoriaAcciones.createdAt,
          usuarioId: usuarios.id,
          nombres: usuarios.nombres,
          apellidos: usuarios.apellidos,
          email: usuarios.email,
        })
        .from(auditoriaAcciones)
        .leftJoin(usuarios, eq(usuarios.id, auditoriaAcciones.usuarioId))
        .where(
          and(
            eq(auditoriaAcciones.tablaAfectada, 'organizaciones'),
            eq(auditoriaAcciones.registroId, id),
          ),
        )
        .orderBy(desc(auditoriaAcciones.createdAt))
        .limit(200);
      return filas.map((f) => ({
        id: f.id,
        accion: f.accion,
        antes: (f.antes as Record<string, unknown> | null) ?? null,
        despues: (f.despues as Record<string, unknown> | null) ?? null,
        usuario: f.usuarioId
          ? {
              id: f.usuarioId,
              nombre: `${f.nombres ?? ''} ${f.apellidos ?? ''}`.trim(),
              email: f.email ?? '',
            }
          : null,
        ip: f.ip,
        fecha: aIso(f.fecha),
      }));
    });
  }

  /**
   * Las tres operaciones: una transacción que bloquea la fila (dos owners a
   * la vez no pueden suspender dos veces) y escribe el cambio y su auditoría
   * juntos. Si la auditoría falla, el cambio no ocurre.
   */
  private operar(
    id: string,
    motivoPlataforma: string,
    fn: (
      tx: Tx,
      actual: typeof organizaciones.$inferSelect,
    ) => Promise<typeof organizaciones.$inferSelect>,
  ): Promise<OrganizacionActualizada> {
    return comoPlataforma(motivoPlataforma, () =>
      this.db.transaction(async (tx) => {
        const [actual] = await tx
          .select()
          .from(organizaciones)
          .where(eq(organizaciones.id, id))
          .for('update');
        if (!actual) throw new NotFoundException('La organización no existe.');
        const nueva = await fn(tx, actual);
        return {
          id: nueva.id,
          nombre: nueva.nombre,
          plan: nueva.plan,
          estado: estadoVisible(nueva.estado, nueva.suspendidaEn),
          suspension: nueva.suspendidaEn
            ? {
                desde: aIso(nueva.suspendidaEn),
                motivo: nueva.motivoSuspension ?? '',
              }
            : null,
        };
      }),
    );
  }

  private async exigirExiste(db: Db | Tx, id: string): Promise<void> {
    const [fila] = await db
      .select({ id: organizaciones.id })
      .from(organizaciones)
      .where(eq(organizaciones.id, id))
      .limit(1);
    if (!fila) throw new NotFoundException('La organización no existe.');
  }

  private mapear(f: FilaOrganizacion): OrganizacionListado {
    return {
      id: f.id,
      nombre: f.nombre,
      codigo: f.codigo,
      plan: f.plan,
      estado: estadoVisible(f.estado, f.suspendida_en),
      tipo: f.es_demo ? 'demo' : 'real',
      visibleEnSelector: f.activo,
      creadaEn: aIso(f.creada_en),
      uso: {
        usuarios: Number(f.usuarios),
        cupoUsuarios: cupoDelPlan(f.plan),
        proyectos: Number(f.proyectos),
        ultimoAcceso: f.ultimo_acceso ? aIso(f.ultimo_acceso) : null,
      },
      suspension: f.suspendida_en
        ? { desde: aIso(f.suspendida_en), motivo: f.motivo_suspension ?? '' }
        : null,
    };
  }
}

/** Plan inexistente: 422. Operación que no cambia nada (ya suspendida, mismo plan): 409. */
function exigir(regla: ResultadoRegla): void {
  if (regla.ok) return;
  if (regla.tipo === 'invalido')
    throw new UnprocessableEntityException(regla.error);
  throw new ConflictException(regla.error);
}

async function auditar(
  tx: Tx,
  autor: AutorOperacion,
  accion: string,
  registroId: string,
  datosAntes: Record<string, unknown>,
  datosDespues: Record<string, unknown>,
): Promise<void> {
  await tx.insert(auditoriaAcciones).values({
    usuarioId: autor.usuarioId,
    accion,
    tablaAfectada: 'organizaciones',
    registroId,
    datosAntes,
    datosDespues,
    ipOrigen: autor.ip?.slice(0, 45) ?? null,
  });
}

/** Un LIMITES_USUARIOS_POR_PLAN mal escrito no debe tumbar el listado entero. */
function cupoDelPlan(plan: string): number | null {
  try {
    return limiteConfigurado(plan) ?? null;
  } catch {
    return null;
  }
}

function aIso(valor: string | Date): string {
  return valor instanceof Date
    ? valor.toISOString()
    : new Date(valor).toISOString();
}
