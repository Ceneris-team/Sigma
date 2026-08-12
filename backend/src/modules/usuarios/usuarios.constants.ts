// Los "espacios" del frontend conocen 6 roles: monitorista, gabinete,
// administrador, lider, owner y administrador_contrato. La tabla `roles` real
// tiene más granularidad (soporte_tecnico, solo_lectura, etc.); ese resto no
// se expone en este panel.
// owner no está en ROL_FRONTEND_A_DB porque no se puede asignar desde la UI.
// administrador_contrato es de Cerro Verde: firma final de cadenas ya
// aprobadas por gabinete — pensado para un único usuario (ver 0060).
export const ROL_FRONTEND_A_DB = {
  monitorista: 'monitorista',
  gabinete: 'gabinete',
  administrador: 'administrador',
  lider: 'lider_proyecto',
  supervisor: 'supervisor',
  administrador_contrato: 'administrador_contrato',
} as const;

export type RolFrontend = keyof typeof ROL_FRONTEND_A_DB | 'owner';

export const ROL_FRONTEND_VALUES = Object.keys(ROL_FRONTEND_A_DB) as (keyof typeof ROL_FRONTEND_A_DB)[];

const ROL_DB_A_FRONTEND: Record<string, RolFrontend> = {
  monitorista: 'monitorista',
  gabinete: 'gabinete',
  administrador: 'administrador',
  lider_proyecto: 'lider',
  supervisor: 'supervisor',
  owner: 'owner',
  administrador_contrato: 'administrador_contrato',
};

export function rolDbAFrontend(rolNombre: string): RolFrontend {
  return ROL_DB_A_FRONTEND[rolNombre] ?? 'monitorista';
}
