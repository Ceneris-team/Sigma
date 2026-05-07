import { SetMetadata } from '@nestjs/common';

export const PERMISOS_KEY = 'permisos';

/**
 * Marca qué permiso granular requiere un endpoint.
 * Uso: @RequierePermiso('informes', 'aprobar')
 */
export const RequierePermiso = (modulo: string, accion: string) =>
  SetMetadata(PERMISOS_KEY, { modulo, accion });
