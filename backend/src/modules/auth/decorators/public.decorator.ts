import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marca un endpoint como público (no requiere JWT).
 * Uso: @Public()
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Fuerza autenticación en un método puntual dentro de un controller marcado
 * con `@Public()` a nivel de clase (p. ej. MonitoreoController). La metadata
 * de método gana sobre la de clase en `Reflector.getAllAndOverride`, así que
 * esto no afecta a los demás endpoints del mismo controller.
 * Uso: @RequiereAuth()
 */
export const RequiereAuth = () => SetMetadata(IS_PUBLIC_KEY, false);
