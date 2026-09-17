import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { REQUEST_PROGRAMA_KEY, type ProgramaContexto } from '../../common/programa-contexto';

/**
 * Contexto de programa de la petición, resuelto por ProgramaContextoGuard.
 * Uso: `@ProgramaActual() programa: ProgramaContexto | null`
 */
export const ProgramaActual = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ProgramaContexto | null => {
    const request = ctx.switchToHttp().getRequest<Record<string, unknown>>();
    return (request[REQUEST_PROGRAMA_KEY] as ProgramaContexto | null | undefined) ?? null;
  },
);
