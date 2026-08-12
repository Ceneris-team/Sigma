/**
 * Siembra idempotente del RBAC base (roles, permisos y asignaciones).
 *
 * Recibe la conexión ya abierta para poder engancharse al final de
 * `run-migrations.ts` sin abrir un pool aparte. Solo inserta lo que falta:
 * es seguro correrlo en cada `npm run db:migrate`, incluso en producción.
 *
 * Va DESPUÉS de las migraciones a propósito: 0002 y 0049 crean permisos y los
 * asignan con `SELECT ... WHERE r.nombre IN (...)`, que no hace nada si los
 * roles todavía no existen. Al cerrar la fila, este paso repone esas
 * asignaciones (ver PERMISOS_DE_MIGRACIONES).
 */
import type postgres from 'postgres';
import {
  ROLES_BASE,
  PERMISOS_BASE,
  PERMISOS_DE_MIGRACIONES,
  permisosDeRol,
} from '../src/db/rbac-catalogo';

export type ResumenRbac = { roles: number; permisos: number; asignaciones: number };

export async function sembrarRbacBase(sql: postgres.Sql): Promise<ResumenRbac> {
  const rolesNuevos = await sql`
    INSERT INTO roles ${sql(ROLES_BASE, 'nombre', 'etiqueta', 'descripcion')}
    ON CONFLICT (nombre) DO NOTHING
    RETURNING id
  `;

  const permisosNuevos = await sql`
    INSERT INTO permisos ${sql(PERMISOS_BASE, 'modulo', 'accion', 'descripcion')}
    ON CONFLICT (modulo, accion) DO NOTHING
    RETURNING id
  `;

  const rol: string[] = [];
  const modulo: string[] = [];
  const accion: string[] = [];
  const agregar = (r: string, m: string, a: string) => {
    rol.push(r);
    modulo.push(m);
    accion.push(a);
  };

  for (const base of ROLES_BASE) {
    permisosDeRol(base.nombre).forEach((ref) => agregar(base.nombre, ref.modulo, ref.accion));
  }
  for (const p of PERMISOS_DE_MIGRACIONES) {
    p.roles.forEach((r) => agregar(r, p.modulo, p.accion));
  }

  // El JOIN descarta en silencio los pares cuyo rol o permiso no exista, así
  // que la siembra no depende de qué migraciones alcanzó a correr la base.
  const asignacionesNuevas = await sql`
    INSERT INTO roles_permisos (rol_id, permiso_id)
    SELECT r.id, p.id
    FROM unnest(
      ${sql.array(rol)}::text[],
      ${sql.array(modulo)}::text[],
      ${sql.array(accion)}::text[]
    ) AS v(rol, modulo, accion)
    JOIN roles r ON r.nombre = v.rol
    JOIN permisos p ON p.modulo = v.modulo AND p.accion = v.accion
    ON CONFLICT (rol_id, permiso_id) DO NOTHING
    RETURNING id
  `;

  return {
    roles: rolesNuevos.length,
    permisos: permisosNuevos.length,
    asignaciones: asignacionesNuevas.length,
  };
}
