import { rolCanonico } from '../../db/rbac-catalogo';

// Los "espacios" del frontend conocen estos roles: monitorista, gabinete,
// administrador, lider, supervisor, owner y aprobador_firmante. La tabla
// `roles` real tiene más granularidad (soporte_tecnico, solo_lectura, etc.);
// ese resto no se expone en este panel.
// owner no está en ROL_FRONTEND_A_DB porque no se puede asignar desde la UI.
// aprobador_firmante (antes administrador_contrato, 0101): firma final de
// cadenas ya aprobadas, en los programas cuyo preset la tiene. Se asigna por
// programa como cualquier otro rol.
export const ROL_FRONTEND_A_DB = {
  monitorista: 'monitorista',
  gabinete: 'gabinete',
  administrador: 'administrador',
  lider: 'lider_proyecto',
  supervisor: 'supervisor',
  aprobador_firmante: 'aprobador_firmante',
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
  aprobador_firmante: 'aprobador_firmante',
};

export function rolDbAFrontend(rolNombre: string): RolFrontend {
  return ROL_DB_A_FRONTEND[rolCanonico(rolNombre)] ?? 'monitorista';
}
