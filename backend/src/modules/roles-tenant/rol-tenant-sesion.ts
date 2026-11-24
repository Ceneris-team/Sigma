import { consultar } from './consulta';
import { UnauthorizedException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { comoPlataforma } from '../../db/contexto-rls';
import type { JwtPayload } from '../auth/jwt-payload.interface';

export interface RolSesion extends Record<string, unknown> {
  id: string;
  etiqueta: string;
  activo: boolean;
  es_base: boolean;
  version: number;
  permisos: string[];
}
export function aplicarPerfilTenant(
  payload: JwtPayload,
  rol: RolSesion | null,
): JwtPayload {
  if (!rol)
    throw new UnauthorizedException(
      'No se pudo resolver el rol de tu organización.',
    );
  if (!rol.activo)
    throw new UnauthorizedException(
      'El rol de tu organización está desactivado.',
    );
  // Las bases sin cambios conservan la semántica de híbridos existente.
  const restringido = !rol.es_base || rol.version > 1;
  return {
    ...payload,
    rolTenantId: rol.id,
    rolTenantEtiqueta: rol.etiqueta,
    permisosTenant: restringido,
    permisos: rol.permisos,
  };
}

/** Se consulta en cada petición. El alcance de plataforma solo sirve para resolver la sesión firmada. */
export async function resolverPerfilTenant(
  db: Pick<Db, 'execute'>,
  payload: JwtPayload,
): Promise<JwtPayload> {
  if (payload.rolNombre === 'owner' || !payload.programaId) return payload;
  return comoPlataforma(
    'HU-20: rol vigente de la sesión autenticada',
    async () => {
      const r = await consultar<RolSesion>(
        db,
        sql`
      SELECT rt.id, rt.etiqueta, rt.activo, rt.es_base, rt.version,
        CASE WHEN rt.es_base AND rt.version=1 THEN
          coalesce((SELECT array_agg(p.modulo || ':' || p.accion) FROM roles_permisos rp
            JOIN permisos p ON p.id=rp.permiso_id WHERE rp.rol_id=b.id), '{}')
          ELSE rt.permisos END AS permisos
      FROM programas pr JOIN usuarios u ON u.id=${payload.sub}
      LEFT JOIN usuario_programa_rol m ON m.programa_id=pr.id AND m.usuario_id=u.id
        AND m.tenant_id=pr.tenant_id AND m.activo
      JOIN roles b ON b.id=coalesce(m.rol_id,u.rol_id) AND b.id=${payload.rolId}
      LEFT JOIN roles_tenant_asignaciones a ON a.tenant_id=pr.tenant_id AND a.programa_id=pr.id AND a.usuario_id=u.id
      LEFT JOIN roles_tenant propio ON propio.id=a.rol_tenant_id AND propio.tenant_id=pr.tenant_id AND propio.rol_base_id=b.id
      JOIN roles_tenant rt ON rt.tenant_id=pr.tenant_id AND
        (rt.id=propio.id OR (propio.id IS NULL AND rt.es_base AND rt.rol_base_id=b.id))
      WHERE pr.id=${payload.programaId} AND (u.programa_id=pr.id OR m.id IS NOT NULL)
      LIMIT 1`,
      );
      return aplicarPerfilTenant(payload, r.rows[0] ?? null);
    },
  );
}
