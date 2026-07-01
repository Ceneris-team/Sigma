// Los "espacios" del frontend solo conocen 3 roles (monitorista, administrador,
// lider). La tabla `roles` real tiene más granularidad (gabinete, soporte_tecnico,
// solo_lectura, etc.); ese resto no se expone en este panel.
export const ROL_FRONTEND_A_DB = {
  monitorista: 'monitorista',
  administrador: 'administrador',
  lider: 'lider_proyecto',
} as const;

export type RolFrontend = keyof typeof ROL_FRONTEND_A_DB;

export const ROL_FRONTEND_VALUES = Object.keys(ROL_FRONTEND_A_DB) as RolFrontend[];

const ROL_DB_A_FRONTEND: Record<string, RolFrontend> = {
  monitorista: 'monitorista',
  administrador: 'administrador',
  lider_proyecto: 'lider',
};

export function rolDbAFrontend(rolNombre: string): RolFrontend {
  return ROL_DB_A_FRONTEND[rolNombre] ?? 'monitorista';
}
