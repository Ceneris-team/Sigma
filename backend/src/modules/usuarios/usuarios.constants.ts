// Los "espacios" del frontend conocen 4 roles: monitorista, administrador,
// lider y owner. La tabla `roles` real tiene más granularidad (gabinete,
// soporte_tecnico, solo_lectura, etc.); ese resto no se expone en este panel.
// owner no está en ROL_FRONTEND_A_DB porque no se puede asignar desde la UI.
export const ROL_FRONTEND_A_DB = {
  monitorista: 'monitorista',
  administrador: 'administrador',
  lider: 'lider_proyecto',
} as const;

export type RolFrontend = keyof typeof ROL_FRONTEND_A_DB | 'owner';

export const ROL_FRONTEND_VALUES = Object.keys(ROL_FRONTEND_A_DB) as (keyof typeof ROL_FRONTEND_A_DB)[];

const ROL_DB_A_FRONTEND: Record<string, RolFrontend> = {
  monitorista: 'monitorista',
  administrador: 'administrador',
  lider_proyecto: 'lider',
  owner: 'owner',
};

export function rolDbAFrontend(rolNombre: string): RolFrontend {
  return ROL_DB_A_FRONTEND[rolNombre] ?? 'monitorista';
}
