import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/**
 * Marca qué roles pueden acceder a un endpoint.
 * Uso: @Roles('administrador', 'lider_proyecto')
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
