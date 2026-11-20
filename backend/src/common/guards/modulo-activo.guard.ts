/**
 * Gating por módulo en el API (Fase 3, tarea 4).
 *
 * `@RequiereModulo('comercial')` en un controlador (o en un método, que manda
 * sobre el del controlador) hace que sus endpoints respondan 403 cuando el
 * programa de la petición tiene ese módulo deshabilitado para el espacio.
 * Con varias claves basta con que UNA esté encendida: sirve para endpoints que
 * comparten dos módulos (p. ej. leer las opciones de catálogo lo hacen tanto
 * "Catálogos" como los formularios de "Fichas de campo").
 *
 * El programa es el del contexto de la petición (`ProgramaContextoMiddleware`:
 * JWT, o X-Programa para el owner). Aplica también al owner: dentro de un
 * espacio sin el módulo, el módulo no existe para nadie.
 *
 * HT-03: además, el módulo tiene que ser VISIBLE para el rol de quien llama
 * en ese programa (`programa_rol_modulos`, lo que el panel configura en
 * "Roles y módulos"). Ocultarle un módulo a un rol ya no solo lo saca del
 * menú: sus endpoints le responden 403. Con varias claves basta una
 * encendida Y visible. Solo restringe una fila explícita con visible=false;
 * el owner ve todo. Un monitorista con híbrido vigente se juzga con el rol al
 * que está prestado (ver common/roles-hibridos).
 *
 * Los controladores con `@RequiereModuloEnEspacio` (gases) responden 403
 * también sin contexto. Los demás conservan la regla de tenencia existente.
 *
 * Es un APP_GUARD global (app.module), detrás de JwtAuthGuard. Los
 * controladores que quedan sin cubrir, y por qué, están en
 * FASE3_GATING_API.md (raíz del repo).
 */
import { applyDecorators, CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ROL_OWNER } from '../../db/rbac-catalogo';
import { REQUEST_PROGRAMA_KEY, type ProgramaContexto } from '../programa-contexto';
import { ModulosActivosService } from '../../modules/configuracion-espacio/modulos-activos.service';
import { MODULO_GASES } from '../../modules/configuracion-espacio/complementos-gases.service';

export const REQUIERE_MODULO_KEY = 'requiereModulo';
const REQUIERE_ESPACIO_KEY = 'moduloRequiereEspacio';

/** Claves de `modulos.clave`. Pasa si al menos una está encendida en el programa. */
export const RequiereModulo = (...claves: string[]) => SetMetadata(REQUIERE_MODULO_KEY, claves);

/** Módulos que nunca operan fuera de un espacio, incluso sin tenancy estricta. */
export const RequiereModuloEnEspacio = (...claves: string[]) => applyDecorators(
  RequiereModulo(...claves), SetMetadata(REQUIERE_ESPACIO_KEY, true),
);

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
    if (!programa) {
      const requiereEspacio = this.reflector.getAllAndOverride<boolean>(REQUIERE_ESPACIO_KEY, [
        context.getHandler(), context.getClass(),
      ]);
      if (requiereEspacio) throw new ForbiddenException('Entra desde un espacio para acceder al módulo.');
      return true;
    }

    const escrituraGases = claves.includes(MODULO_GASES) &&
      request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS';
    const activos = await this.modulosActivos.activos(programa.id, claves, escrituraGases);
    const encendidas = claves.filter((c) => activos.has(c));
    if (!encendidas.length) {
      if (escrituraGases && await this.modulosActivos.accesoGases(programa.id) === 'solo_lectura') {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          message: 'El complemento de gases está en solo lectura.',
        });
      }
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        message: `El módulo ${claves.join(' / ')} no está activo en ${programa.codigo}.`,
        moduloInactivo: claves,
      });
    }

    const usuario = request.user as { sub?: string; rolNombre?: string } | undefined;
    if (!usuario?.rolNombre || usuario.rolNombre === ROL_OWNER) return true;

    const rol = usuario.sub
      ? await this.modulosActivos.rolEfectivo(usuario.sub, usuario.rolNombre)
      : usuario.rolNombre;
    const ocultos = await this.modulosActivos.ocultos(programa.id, rol);
    if (encendidas.some((c) => !ocultos.has(c))) return true;

    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      message: `Tu rol no tiene acceso al módulo ${encendidas.join(' / ')} en ${programa.codigo}.`,
      moduloNoPermitido: encendidas,
    });
  }
}
