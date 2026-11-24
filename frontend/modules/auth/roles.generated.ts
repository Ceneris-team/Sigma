// ARCHIVO GENERADO — NO EDITAR A MANO.
// Fuente: backend/src/db/rbac-catalogo.ts. Regenerar con: npm --prefix backend run gen:roles
// scripts/guard-escalabilidad.sh falla si este archivo no coincide con el catálogo.

export const ROL_OWNER = 'owner';
export const ROL_ADMINISTRADOR = 'administrador';
export const ROL_MONITORISTA = 'monitorista';
export const ROL_GABINETE = 'gabinete';
export const ROL_SUPERVISOR = 'supervisor';
export const ROL_LIDER_PROYECTO = 'lider_proyecto';
export const ROL_APROBADOR_FIRMANTE = 'aprobador_firmante';

export const ROLES_ADMIN_MONITORISTAS: readonly string[] = ['owner', 'administrador', 'lider_proyecto'];
export const ROLES_EQUIPO_TRABAJO: readonly string[] = ['owner', 'lider_proyecto', 'supervisor'];
export const ROLES_GESTION_CATALOGOS: readonly string[] = ['owner', 'supervisor', 'administrador'];
export const ROLES_CON_FIRMA_PROPIA: readonly string[] = ['aprobador_firmante', 'monitorista'];
export const ROLES_BASE_DATOS: readonly string[] = ['gabinete', 'aprobador_firmante'];
export const ROLES_FIRMA_FINAL: readonly string[] = ['aprobador_firmante'];

/** Nombre anterior de un rol → nombre actual (roles.alias en la BD). */
export const ALIAS_ROLES: Readonly<Record<string, string>> = {
  administrador_contrato: 'aprobador_firmante',
};

/** Nombre vigente de un rol: traduce un nombre anterior por su alias. */
export function rolCanonico(nombre: string | null | undefined): string | null {
  if (!nombre) return null;
  return ALIAS_ROLES[nombre] ?? nombre;
}
