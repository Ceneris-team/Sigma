import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marca un endpoint como público (no requiere JWT).
 * Uso: @Public()
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Fuerza autenticación en un método puntual dentro de un controller marcado
 * con `@Public()` a nivel de clase. La metadata de método gana sobre la de
 * clase en `Reflector.getAllAndOverride`, así que esto no afecta a los demás
 * endpoints del mismo controller.
 * Uso: @RequiereAuth()
 *
 * OJO: desde el cierre de endpoints públicos ya NO queda ningún controller
 * `@Public()` a nivel de clase, así que este decorador no tiene hoy ningún
 * efecto real — los ~72 usos que sobreviven en `monitoreo.controller.ts` y
 * `equipos.controller.ts` son redundantes y se limpian aparte, para no mezclar
 * ese ruido con el diff de seguridad. Se conserva el decorador porque sigue
 * siendo la ÚNICA forma de revertir un `@Public()` de clase: un
 * `@UseGuards(JwtAuthGuard)` por método no basta, ya que el guard vuelve a
 * leer la metadata, la encuentra en la clase y deja pasar la petición.
 */
export const RequiereAuth = () => SetMetadata(IS_PUBLIC_KEY, false);
