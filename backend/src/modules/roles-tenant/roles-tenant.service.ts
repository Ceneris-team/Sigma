import { consultar } from './consulta';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { DB } from '../../db/tokens';
import { programas } from '../../db/schema/proyectos';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { exigirAdministrarPrograma } from '../../common/acceso-programa';
import { exigirRolEditable, permisosDelegables } from './roles-tenant.reglas';
import type { CrearRolTenantDto, EditarRolTenantDto } from './roles-tenant.dto';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Ejecutor = Pick<Db, 'execute'>;
export interface RolFila extends Record<string, unknown> {
  id: string;
  tenant_id: string;
  rol_base_id: string;
  nombre: string;
  etiqueta: string;
  descripcion: string | null;
  permisos: string[];
  protegido: boolean;
  activo: boolean;
  es_base: boolean;
  version: number;
}

@Injectable()
export class RolesTenantService {
  constructor(@Inject(DB) private readonly db: Db) {}

  private async alcance(codigo: string, actor: JwtPayload) {
    const [p] = await this.db
      .select({
        id: programas.id,
        tenantId: programas.tenantId,
        nombre: programas.nombre,
      })
      .from(programas)
      .where(eq(programas.codigo, codigo.toUpperCase()))
      .limit(1);
    if (!p) throw new NotFoundException('Espacio no encontrado.');
    exigirAdministrarPrograma(actor, p);
    return p;
  }

  async listar(codigo: string, actor: JwtPayload) {
    const p = await this.alcance(codigo, actor);
    const roles = await consultar(
      this.db,
      sql`
      SELECT r.*, b.nombre AS rol_base FROM roles_tenant r JOIN roles b ON b.id=r.rol_base_id
      WHERE r.tenant_id=${p.tenantId} ORDER BY r.es_base DESC, r.etiqueta, r.id`,
    );
    const plantillas = await consultar(
      this.db,
      sql`
      SELECT r.id, r.nombre, r.etiqueta,
        coalesce(array_agg(p.modulo || ':' || p.accion ORDER BY p.modulo, p.accion)
          FILTER (WHERE p.id IS NOT NULL), '{}') AS permisos
      FROM roles r LEFT JOIN roles_permisos rp ON rp.rol_id=r.id
      LEFT JOIN permisos p ON p.id=rp.permiso_id
      WHERE r.activo AND r.nombre NOT IN ('owner','administrador')
      GROUP BY r.id ORDER BY r.etiqueta`,
    );
    const asignaciones = await consultar(
      this.db,
      sql`
      SELECT a.usuario_id, a.rol_tenant_id FROM roles_tenant_asignaciones a
      WHERE a.tenant_id=${p.tenantId} AND a.programa_id=${p.id}`,
    );
    return {
      roles: roles.rows,
      plantillas: plantillas.rows,
      asignaciones: asignaciones.rows,
    };
  }

  private async rol(
    e: Ejecutor,
    tenant: string,
    id: string,
    bloqueo = false,
  ): Promise<RolFila> {
    const r = await consultar<RolFila>(
      e,
      sql`SELECT * FROM roles_tenant
      WHERE tenant_id=${tenant} AND id=${id} ${bloqueo ? sql`FOR UPDATE` : sql``}`,
    );
    if (!r.rows[0]) throw new NotFoundException('Rol no encontrado.');
    return r.rows[0];
  }

  private async permisosBase(e: Ejecutor, id: string): Promise<string[]> {
    const b = await consultar<{ nombre: string; activo: boolean }>(
      e,
      sql`SELECT nombre, activo FROM roles WHERE id=${id}`,
    );
    if (
      !b.rows[0]?.activo ||
      ['owner', 'administrador'].includes(b.rows[0].nombre)
    ) {
      throw new ForbiddenException(
        'Esta plantilla funcional no se puede delegar.',
      );
    }
    const r = await consultar<{ clave: string }>(
      e,
      sql`
      SELECT p.modulo || ':' || p.accion AS clave FROM roles_permisos rp
      JOIN permisos p ON p.id=rp.permiso_id WHERE rp.rol_id=${id}`,
    );
    return r.rows.map((p) => p.clave);
  }

  private async auditar(
    tx: Tx,
    actor: JwtPayload,
    id: string,
    accion: string,
    antes: unknown,
    despues: unknown,
  ) {
    await consultar(
      tx,
      sql`INSERT INTO auditoria_acciones
      (usuario_id, accion, tabla_afectada, registro_id, datos_antes, datos_despues)
      VALUES (${actor.sub}, ${accion}, 'roles_tenant', ${id},
        ${antes === null ? null : JSON.stringify(antes)}::jsonb, ${JSON.stringify(despues)}::jsonb)`,
    );
  }

  async crear(codigo: string, dto: CrearRolTenantDto, actor: JwtPayload) {
    const p = await this.alcance(codigo, actor);
    try {
      return await this.db.transaction(async (tx) => {
        const permitidos = permisosDelegables(
          dto.permisos,
          await this.permisosBase(tx, dto.rolBaseId),
        );
        if (!dto.etiqueta.trim())
          throw new ConflictException('Indica una etiqueta para el rol.');
        const r = await consultar<RolFila>(
          tx,
          sql`INSERT INTO roles_tenant
          (tenant_id, rol_base_id, nombre, etiqueta, descripcion, permisos)
          VALUES (${p.tenantId}, ${dto.rolBaseId}, ${dto.nombre}, ${dto.etiqueta.trim()}, ${dto.descripcion ?? null},
            ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(permitidos)}::jsonb))) RETURNING *`,
        );
        const rol = r.rows[0];
        await this.auditar(tx, actor, rol.id, 'rol_tenant.crear', null, rol);
        return rol;
      });
    } catch (e) {
      return this.conflicto(e);
    }
  }

  async editar(
    codigo: string,
    id: string,
    dto: EditarRolTenantDto,
    actor: JwtPayload,
  ) {
    const p = await this.alcance(codigo, actor);
    try {
      return await this.db.transaction(async (tx) => {
        const anterior = await this.rol(tx, p.tenantId, id, true);
        exigirRolEditable(anterior.protegido);
        const permitidos =
          dto.permisos === undefined
            ? anterior.permisos
            : permisosDelegables(
                dto.permisos,
                await this.permisosBase(tx, anterior.rol_base_id),
              );
        if (dto.etiqueta !== undefined && !dto.etiqueta.trim())
          throw new ConflictException('Indica una etiqueta para el rol.');
        const r = await consultar<RolFila>(
          tx,
          sql`UPDATE roles_tenant SET
          nombre=${dto.nombre ?? anterior.nombre}, etiqueta=${dto.etiqueta?.trim() ?? anterior.etiqueta},
          descripcion=${dto.descripcion ?? anterior.descripcion}, activo=${dto.activo ?? anterior.activo},
          permisos=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(permitidos)}::jsonb)),
          version=version+1, actualizado_en=now() WHERE tenant_id=${p.tenantId} AND id=${id} RETURNING *`,
        );
        await this.auditar(
          tx,
          actor,
          id,
          'rol_tenant.editar',
          anterior,
          r.rows[0],
        );
        return r.rows[0];
      });
    } catch (e) {
      return this.conflicto(e);
    }
  }

  async asignar(
    codigo: string,
    rolId: string,
    usuarioId: string,
    actor: JwtPayload,
  ) {
    const p = await this.alcance(codigo, actor);
    return this.db.transaction(async (tx) => {
      const rol = await this.rol(tx, p.tenantId, rolId, true);
      if (!rol.activo || rol.protegido)
        throw new ConflictException(
          'El rol no está disponible para asignación.',
        );
      const usuario = await consultar<{ rol_id: string }>(
        tx,
        sql`SELECT coalesce(m.rol_id, u.rol_id) AS rol_id
        FROM usuarios u LEFT JOIN usuario_programa_rol m ON m.usuario_id=u.id AND m.programa_id=${p.id}
          AND m.tenant_id=${p.tenantId} AND m.activo
        WHERE u.id=${usuarioId} AND u.activo AND (u.programa_id=${p.id} OR m.id IS NOT NULL)
        FOR UPDATE OF u`,
      );
      if (!usuario.rows[0])
        throw new NotFoundException('Usuario no encontrado en este espacio.');
      if (usuario.rows[0].rol_id !== rol.rol_base_id) {
        throw new ConflictException(
          'Elige un rol propio de la misma plantilla funcional del usuario. Cambia primero su rol funcional en Usuarios.',
        );
      }
      const antes = await consultar(
        tx,
        sql`SELECT * FROM roles_tenant_asignaciones
        WHERE tenant_id=${p.tenantId} AND programa_id=${p.id} AND usuario_id=${usuarioId}`,
      );
      await consultar(
        tx,
        sql`INSERT INTO roles_tenant_asignaciones(tenant_id, programa_id, usuario_id, rol_tenant_id)
        VALUES (${p.tenantId}, ${p.id}, ${usuarioId}, ${rolId})
        ON CONFLICT (tenant_id, programa_id, usuario_id) DO UPDATE
        SET rol_tenant_id=excluded.rol_tenant_id, actualizado_en=now()`,
      );
      const despues = {
        tenant_id: p.tenantId,
        programa_id: p.id,
        usuario_id: usuarioId,
        rol_tenant_id: rolId,
      };
      await this.auditar(
        tx,
        actor,
        rolId,
        'rol_tenant.asignar',
        antes.rows[0] ?? null,
        despues,
      );
      return despues;
    });
  }

  async historial(codigo: string, id: string, actor: JwtPayload) {
    const p = await this.alcance(codigo, actor);
    await this.rol(this.db, p.tenantId, id);
    const r = await consultar(
      this.db,
      sql`SELECT id, usuario_id, accion, datos_antes, datos_despues, created_at
      FROM auditoria_acciones WHERE tabla_afectada='roles_tenant' AND registro_id=${id}
      AND (datos_despues->>'tenant_id')=${p.tenantId} ORDER BY created_at DESC, id LIMIT 200`,
    );
    return r.rows;
  }
  private conflicto(e: unknown): never {
    const error = e as { code?: string; cause?: { code?: string } };
    if (error.code === '23505' || error.cause?.code === '23505')
      throw new ConflictException(
        'Ya existe un rol con ese nombre en tu tenant.',
      );
    throw e;
  }
}
