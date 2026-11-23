import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';

const {
  organizaciones,
  usuarios,
  usuarioProgramaRol,
  invitacionesOrganizacion,
} = schema;
type Database = PostgresJsDatabase<typeof schema>;
export type UsuariosTransaction = Parameters<
  Parameters<Database['transaction']>[0]
>[0];

export async function bloquearCupo(tx: UsuariosTransaction, tenantId: string) {
  // Todas las operaciones que reservan o consumen cupo toman este bloqueo primero.
  const [organizacion] = await tx
    .select({ plan: organizaciones.plan })
    .from(organizaciones)
    .where(eq(organizaciones.id, tenantId))
    .for('no key update');
  return organizacion?.plan;
}

export function limiteConfigurado(plan: string): number | undefined {
  const config = process.env.LIMITES_USUARIOS_POR_PLAN;
  const porDefecto = plan === 'estandar' ? 25 : undefined;
  if (!config) return porDefecto;
  try {
    const limites: unknown = JSON.parse(config);
    if (limites && typeof limites === 'object' && !Array.isArray(limites)) {
      const valores = limites as Record<string, unknown>;
      if (
        !Object.values(valores).every(
          (valor) =>
            typeof valor === 'number' &&
            Number.isSafeInteger(valor) &&
            valor >= 0,
        )
      ) {
        throw new Error('Límite inválido');
      }
      return Object.prototype.hasOwnProperty.call(valores, plan)
        ? (valores[plan] as number)
        : porDefecto;
    }
  } catch {
    throw new ServiceUnavailableException(
      'La configuración de cupos por plan no es válida.',
    );
  }
  throw new ServiceUnavailableException(
    'La configuración de cupos por plan no es válida.',
  );
}

/**
 * HU-46: planes a los que el owner puede pasar una organización. Son los que
 * tienen cupo definido: 'estandar' (25 por defecto) y las claves de
 * LIMITES_USUARIOS_POR_PLAN. Un plan sin cupo no se ofrece, porque con
 * `exigeLimite` sus invitaciones responderían 503.
 */
export function planesConfigurados(): string[] {
  const planes = new Set<string>(['estandar']);
  const config = process.env.LIMITES_USUARIOS_POR_PLAN;
  if (config) {
    try {
      const limites: unknown = JSON.parse(config);
      if (limites && typeof limites === 'object' && !Array.isArray(limites)) {
        for (const plan of Object.keys(limites)) {
          if (plan.trim()) planes.add(plan);
        }
      }
    } catch {
      // Configuración rota: limiteConfigurado ya responde 503 donde importa.
    }
  }
  return [...planes].sort((a, b) => a.localeCompare(b, 'es'));
}

export async function exigirCupo(
  tx: UsuariosTransaction,
  tenantId: string,
  plan: string | undefined,
  opciones: { exigeLimite?: boolean; excluirInvitacion?: string } = {},
) {
  const limite = plan === undefined ? undefined : limiteConfigurado(plan);
  if (limite === undefined) {
    if (opciones.exigeLimite) {
      throw new ServiceUnavailableException(
        'El plan de esta organización aún no tiene un cupo de usuarios configurado.',
      );
    }
    return;
  }

  // Una cuenta cuenta una vez, incluso si su programa principal y su membresía coinciden.
  // Una invitación vigente reserva un lugar hasta vencer, revocarse o convertirse en cuenta.
  const [fila] = await tx.execute<{ ocupados: number }>(sql`
    WITH cuentas AS (
      SELECT u.id, lower(u.email) AS email FROM ${usuarios} u WHERE u.programa_id = ${tenantId}
      UNION
      SELECT u.id, lower(u.email) FROM ${usuarios} u JOIN ${usuarioProgramaRol} m ON m.usuario_id = u.id
      WHERE m.tenant_id = ${tenantId} AND m.activo
    )
    SELECT (
      (SELECT count(*) FROM cuentas) +
      (SELECT count(*) FROM ${invitacionesOrganizacion} i
       WHERE i.tenant_id = ${tenantId} AND i.consumida_en IS NULL AND i.revocada_en IS NULL
       AND i.expira_en > clock_timestamp()
       AND i.id IS DISTINCT FROM ${opciones.excluirInvitacion ?? null}::uuid
       AND NOT EXISTS (SELECT 1 FROM cuentas c WHERE c.email = i.email))
    )::int AS ocupados
  `);
  if (fila.ocupados >= limite) {
    throw new ConflictException(
      'Se alcanzó el límite de usuarios del plan de esta organización.',
    );
  }
}
