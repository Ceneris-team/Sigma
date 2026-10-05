/**
 * Gating por módulo en el API (Fase 3, tarea 4).
 *
 * `@RequiereModulo('comercial')` en un controlador (o en un método, que manda
 * sobre el del controlador) hace que sus endpoints respondan 403 cuando el
 * programa de la petición tiene ese módulo apagado en `programa_modulos`.
 * Con varias claves basta con que UNA esté encendida: sirve para endpoints que
 * comparten dos módulos (p. ej. leer las opciones de catálogo lo hacen tanto
 * "Catálogos" como los formularios de "Fichas de campo").
 *
 * El programa es el del contexto de la petición (`ProgramaContextoMiddleware`:
 * JWT, o X-Programa para el owner). Aplica también al owner: dentro de un
 * espacio sin el módulo, el módulo no existe para nadie.
 *
 * Sin contexto de programa no hay nada que comprobar y se deja pasar: ese
 * caso ya lo cierra la tenencia (`filtroPrograma` falla cerrado con
 * TENANCY_ESTRICTA) y no es lo que esta capa resuelve.
 *
 * Es un APP_GUARD global (app.module), detrás de JwtAuthGuard. Los
 * controladores que quedan sin cubrir, y por qué, están en
 * FASE3_GATING_API.md (raíz del repo).
 */
import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { REQUEST_PROGRAMA_KEY, type ProgramaContexto } from '../programa-contexto';
import { ModulosActivosService } from '../../modules/configuracion-espacio/modulos-activos.service';

export const REQUIERE_MODULO_KEY = 'requiereModulo';

/** Claves de `modulos.clave`. Pasa si al menos una está encendida en el programa. */
export const RequiereModulo = (...claves: string[]) => SetMetadata(REQUIERE_MODULO_KEY, claves);

@Injectable()
export class ModuloActivoGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly modulosActivos: ModulosActivosService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const claves = this.reflector.getAllAndOverride<string[] | undefined>(REQUIERE_MODULO_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!claves?.length) return true;

    const request = context.switchToHttp().getRequest<Record<string, unknown>>();
    const programa = request[REQUEST_PROGRAMA_KEY] as ProgramaContexto | null | undefined;
    if (!programa) return true;

    const activos = await this.modulosActivos.activos(programa.id);
    if (claves.some((c) => activos.has(c))) return true;

    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      message: `El módulo ${claves.join(' / ')} no está activo en ${programa.codigo}.`,
      moduloInactivo: claves,
    });
  }
}
