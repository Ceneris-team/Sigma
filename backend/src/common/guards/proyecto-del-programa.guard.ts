/**
 * Aislamiento por id (HT-02): un recurso de otro programa no existe.
 *
 * `filtroPrograma` / `proyectoDelPrograma` / `muroPersonal` aíslan los
 * LISTADOS, pero muchos endpoints reciben el recurso por la ruta
 * (`/monitoreo/fichas/:id`, `/informes/version/:versionId`, `/personal/dni/:dni`,
 * `/proyectos/:id/personal`…) y sus servicios buscan solo por ese id. Bastaba
 * conocer el UUID de una ficha de San Martín para leerla, con su PDF, desde una
 * sesión de Cerro Verde, con o sin TENANCY_ESTRICTA.
 *
 * Este guard lo cierra en un solo sitio para todo el API. `REGLAS` dice qué
 * parámetro de qué controlador es qué recurso; si la petición trae uno que no
 * pertenece al programa de la petición, responde 404. 404 y no 403 a propósito:
 * no confirma que el id exista en otro cliente. Como mira parámetros y no
 * verbos, cubre igual los GET que los PATCH/POST/DELETE sobre ese recurso.
 *
 * La regla de pertenencia es exactamente la de los listados, bandera incluida:
 * con TENANCY_ESTRICTA el recurso tiene que ser del programa de la petición (y
 * sin contexto no pasa ninguno); sin la bandera solo separa demos de no-demos.
 * Los módulos (qué pantallas tiene cada programa) son otra capa:
 * `ModuloActivoGuard`. Este guard solo mira de quién son los DATOS.
 *
 * Es un APP_GUARD global (app.module), detrás de JwtAuthGuard. En las rutas
 * públicas no hay sesión que comprobar, y se deja pasar.
 */
import { CanActivate, ExecutionContext, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PATH_METADATA } from '@nestjs/common/constants';
import { and, eq, type SQL } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { equipos } from '../../db/schema/equipos';
import { cadenasCustodia, fichasMonitoreo, informes, informeVersiones } from '../../db/schema/monitoreo';
import { clientes, programas, proyectos, sedesMineras } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { IS_PUBLIC_KEY } from '../../modules/auth/decorators/public.decorator';
import type { JwtPayload } from '../../modules/auth/jwt-payload.interface';
import { muroPersonal } from '../../modules/personal/muro-programa';
import {
  REQUEST_PROGRAMA_KEY,
  codigoProgramaEfectivo,
  filtroPrograma,
  proyectoDelPrograma,
  tenancyEstricta,
  type ProgramaContexto,
} from '../programa-contexto';

export type TipoRecurso =
  | 'proyecto'
  | 'ficha'
  | 'version'
  | 'equipo'
  | 'cliente'
  | 'sede'
  | 'cadena'
  | 'personal'
  | 'personalDni'
  | 'personalSap'
  | 'programa';

interface Regla {
  /** Ruta del @Controller sin barras; '*' = cualquiera. */
  controlador: string;
  /** Ruta del método (sin barras); si se da, tiene que encajar. */
  ruta?: RegExp;
  param: string;
  tipo: TipoRecurso;
}

const POR_ID = /^:id(\/|$)/;

/**
 * Qué parámetro es qué recurso. Un endpoint nuevo que reciba un id de estos
 * recursos con el mismo nombre de parámetro queda cubierto sin tocar nada; uno
 * con un nombre distinto tiene que entrar aquí.
 */
export const REGLAS: Regla[] = [
  { controlador: '*', param: 'proyectoId', tipo: 'proyecto' },
  { controlador: 'proyectos', ruta: POR_ID, param: 'id', tipo: 'proyecto' },
  { controlador: 'api/proyectos', ruta: POR_ID, param: 'id', tipo: 'proyecto' },
  { controlador: 'proyectos', ruta: /^programa\//, param: 'codigo', tipo: 'programa' },
  { controlador: 'programas', param: 'codigo', tipo: 'programa' },

  { controlador: 'monitoreo', ruta: /^(fichas|base-datos)\//, param: 'id', tipo: 'ficha' },
  { controlador: 'monitoreo', param: 'fichaId', tipo: 'ficha' },
  { controlador: 'monitoreo', param: 'dni', tipo: 'personalDni' },
  { controlador: 'cadenas-custodia', ruta: POR_ID, param: 'id', tipo: 'cadena' },
  { controlador: 'informes', param: 'versionId', tipo: 'version' },

  { controlador: 'equipos', ruta: POR_ID, param: 'id', tipo: 'equipo' },
  { controlador: 'clientes', ruta: POR_ID, param: 'id', tipo: 'cliente' },
  { controlador: 'sedes-mineras', ruta: POR_ID, param: 'id', tipo: 'sede' },

  // PersonalController no tiene prefijo: sus rutas empiezan por `personal/`.
  { controlador: '', ruta: /^personal\/(simple\/)?:id(\/|$)/, param: 'id', tipo: 'personal' },
  { controlador: '', ruta: /^personal\/dni\//, param: 'dni', tipo: 'personalDni' },
  { controlador: '', ruta: /^personal\/sap\//, param: 'codSap', tipo: 'personalSap' },
  { controlador: 'ausencias', ruta: /^personal\/:id/, param: 'id', tipo: 'personal' },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ES_UUID: Record<TipoRecurso, boolean> = {
  proyecto: true,
  ficha: true,
  version: true,
  equipo: true,
  cliente: true,
  sede: true,
  cadena: true,
  personal: true,
  personalDni: false,
  personalSap: false,
  programa: false,
};

export interface RecursoPedido {
  tipo: TipoRecurso;
  valor: string;
}

function limpiar(ruta: string | string[] | undefined): string[] {
  const rutas = Array.isArray(ruta) ? ruta : [ruta ?? ''];
  return rutas.map((r) => r.replace(/^\/+|\/+$/g, ''));
}

/**
 * Recursos que trae la petición, según `REGLAS`. Además del parámetro de ruta,
 * un `proyectoId` en el cuerpo o un `proyecto_id`/`proyectoId` en la query
 * también es un proyecto, y un `programa` en la query es un código de
 * programa. Los valores que no tienen la forma esperada (un
 * "completados" donde va un UUID) los rechaza después su ParseUUIDPipe.
 */
export function recursosDeLaPeticion(
  controladorPath: string | string[] | undefined,
  metodoPath: string | string[] | undefined,
  params: Record<string, unknown> | undefined,
  body: unknown,
  query?: Record<string, unknown>,
): RecursoPedido[] {
  const controladores = limpiar(controladorPath);
  const metodos = limpiar(metodoPath);
  const vistos = new Map<string, RecursoPedido>();
  const anadir = (tipo: TipoRecurso, v: unknown) => {
    if (typeof v !== 'string' || !v.trim()) return;
    if (ES_UUID[tipo] && !UUID.test(v)) return;
    vistos.set(`${tipo}:${v}`, { tipo, valor: v.trim() });
  };

  for (const regla of REGLAS) {
    if (regla.controlador !== '*' && !controladores.includes(regla.controlador)) continue;
    if (regla.ruta && !metodos.some((m) => regla.ruta!.test(m))) continue;
    anadir(regla.tipo, params?.[regla.param]);
  }
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    anadir('proyecto', (body as Record<string, unknown>).proyectoId);
  }
  anadir('proyecto', query?.proyecto_id);
  anadir('proyecto', query?.proyectoId);
  // `?programa=<código>` (monitoreo/proyectos, usuarios/monitoristas,
  // equipo-trabajo…): sus servicios filtran por ese código tal cual, así que
  // `?programa=SM` desde una sesión de Cerro Verde listaba los proyectos y los
  // monitoristas de San Martín.
  anadir('programa', query?.programa);
  return [...vistos.values()];
}

@Injectable()
export class ProyectoDelProgramaGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const esPublica = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (esPublica) return true;

    const request = context.switchToHttp().getRequest<Record<string, unknown>>();
    const recursos = recursosDeLaPeticion(
      this.reflector.get<string | string[]>(PATH_METADATA, context.getClass()),
      this.reflector.get<string | string[]>(PATH_METADATA, context.getHandler()),
      request.params as Record<string, unknown> | undefined,
      request.body,
      request.query as Record<string, unknown> | undefined,
    );
    if (!recursos.length) return true;

    const ctx = (request[REQUEST_PROGRAMA_KEY] as ProgramaContexto | null | undefined) ?? null;
    const actor = request.user as Pick<JwtPayload, 'rolNombre' | 'programaId'> | undefined;
    for (const recurso of recursos) {
      if (!(await this.pertenece(recurso, ctx, actor))) {
        throw new NotFoundException('Recurso no encontrado');
      }
    }
    return true;
  }

  private async existe(tabla: PgTable & { id: AnyPgColumn }, donde: SQL | undefined): Promise<boolean> {
    const [fila] = await this.db.select({ uno: tabla.id }).from(tabla).where(donde).limit(1);
    return !!fila;
  }

  private async pertenece(
    { tipo, valor }: RecursoPedido,
    ctx: ProgramaContexto | null,
    actor: Pick<JwtPayload, 'rolNombre' | 'programaId'> | undefined,
  ): Promise<boolean> {
    switch (tipo) {
      case 'proyecto':
        return this.existe(proyectos, and(eq(proyectos.id, valor), proyectoDelPrograma(proyectos.id, ctx)));
      case 'ficha':
        return this.existe(
          fichasMonitoreo,
          and(eq(fichasMonitoreo.id, valor), proyectoDelPrograma(fichasMonitoreo.proyectoId, ctx)),
        );
      case 'cadena':
        return this.existe(
          cadenasCustodia,
          and(eq(cadenasCustodia.id, valor), proyectoDelPrograma(cadenasCustodia.proyectoId, ctx)),
        );
      case 'version': {
        const [fila] = await this.db
          .select({ uno: informeVersiones.id })
          .from(informeVersiones)
          .innerJoin(informes, eq(informes.id, informeVersiones.informeId))
          .where(and(eq(informeVersiones.id, valor), proyectoDelPrograma(informes.proyectoId, ctx)))
          .limit(1);
        return !!fila;
      }
      case 'equipo':
        return this.existe(equipos, and(eq(equipos.id, valor), filtroPrograma(equipos.programaId, ctx)));
      case 'cliente':
        return this.existe(clientes, and(eq(clientes.id, valor), filtroPrograma(clientes.programaId, ctx)));
      case 'sede':
        return this.existe(sedesMineras, and(eq(sedesMineras.id, valor), filtroPrograma(sedesMineras.programaId, ctx)));
      case 'personal':
        return this.existe(personal, and(eq(personal.id, valor), await this.muro(ctx, actor)));
      case 'personalDni':
      case 'personalSap': {
        // Buscar por DNI/código SAP uno que no existe en ningún lado lo
        // resuelve el servicio (404, 400 por formato, o el alta del PUT).
        // Aquí solo se corta el que existe, pero en otro programa.
        const columna = tipo === 'personalDni' ? personal.dni : personal.codSap;
        if (await this.existe(personal, and(eq(columna, valor), await this.muro(ctx, actor)))) return true;
        return !(await this.existe(personal, eq(columna, valor)));
      }
      case 'programa': {
        // El owner es quien recorre los programas (selector, alta, borrado).
        if (actor?.rolNombre === 'owner' || !tenancyEstricta()) return true;
        if (!ctx) return false;
        return codigoProgramaEfectivo(valor, ctx) === ctx.codigo.toUpperCase();
      }
    }
  }

  private async muro(ctx: ProgramaContexto | null, actor: Pick<JwtPayload, 'programaId'> | undefined) {
    const [historico] = await this.db
      .select({ id: programas.id })
      .from(programas)
      .where(eq(programas.personalSinPrograma, true))
      .limit(1);
    return muroPersonal({
      columna: personal.programaOrigenId,
      actorProgramaId: actor?.programaId,
      ctx,
      idProgramaPersonalHistorico: historico?.id ?? null,
    });
  }
}
