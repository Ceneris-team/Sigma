/**
 * HT-22 · SIG-270: inventario de los endpoints REGISTRADOS en la aplicación.
 *
 * No lee los archivos `.controller.ts` como `auth/endpoints-publicos.spec.ts`:
 * arranca el AppModule y pregunta a Nest qué controladores y métodos montó.
 * Así un controlador nuevo entra solo en la suite, y uno que se escribió pero
 * no se importó en ningún módulo no cuenta como superficie.
 *
 * Además compara el resultado con la tabla de rutas de Express: si alguna ruta
 * se registró por otro camino (un middleware con `app.get`, por ejemplo) y no
 * pasa por un controlador, el inventario lo dice en vez de omitirla.
 */
import type { INestApplication, Type } from '@nestjs/common';
import { RequestMethod } from '@nestjs/common';
import {
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { DiscoveryService, MetadataScanner } from '@nestjs/core';
import { getMetadataStorage } from 'class-validator';
import { IS_PUBLIC_KEY } from '../../src/modules/auth/decorators/public.decorator';
import { ROLES_KEY } from '../../src/modules/auth/decorators/roles.decorator';
import { PERMISOS_KEY } from '../../src/common/guards/permisos.guard';
import { REQUIERE_MODULO_KEY } from '../../src/common/guards/modulo-activo.guard';

export type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Una propiedad de un DTO, con lo que class-validator exige de ella. */
export interface CampoDto {
  nombre: string;
  /** Validadores aplicados (isUuid, isString, isInt, isEnum, isIn…). */
  reglas: string[];
  /** Valores admitidos por @IsEnum / @IsIn, si los hay. */
  valores?: unknown[];
  opcional: boolean;
  esArreglo: boolean;
  /** Clase del DTO anidado (@ValidateNested + @Type). */
  anidado?: Type<unknown>;
}

export interface Endpoint {
  metodo: Metodo;
  /** Ruta tal como la monta Express, con `:param`. */
  ruta: string;
  controlador: string;
  manejador: string;
  /** Parámetros de ruta, en orden de aparición. */
  parametros: string[];
  /** Nombres de query declarados con @Query('x') o los del DTO de @Query(). */
  query: CampoDto[];
  /** Campos del DTO de @Body(), o los nombres de @Body('x'). */
  cuerpo: CampoDto[];
  /** true si el manejador recibe @UploadedFile(s) (multipart). */
  archivo: boolean;
  publico: boolean;
  roles: string[] | null;
  permiso: string | null;
  modulos: string[] | null;
}

const METODOS: Partial<Record<RequestMethod, Metodo>> = {
  [RequestMethod.GET]: 'GET',
  [RequestMethod.POST]: 'POST',
  [RequestMethod.PUT]: 'PUT',
  [RequestMethod.PATCH]: 'PATCH',
  [RequestMethod.DELETE]: 'DELETE',
};

function unirRuta(...partes: string[]): string {
  const r = ('/' + partes.filter(Boolean).join('/'))
    .replace(/\/+/g, '/')
    .replace(/(.)\/$/, '$1');
  return r;
}

/** Lee los campos de un DTO desde el almacén de metadatos de class-validator. */
export function camposDto(clase: unknown): CampoDto[] {
  if (typeof clase !== 'function') return [];
  const primitivos: unknown[] = [String, Number, Boolean, Object, Array];
  if (primitivos.includes(clase)) return [];
  const meta = getMetadataStorage().getTargetValidationMetadatas(
    clase,
    '',
    true,
    false,
  );
  const porCampo = new Map<string, CampoDto>();
  for (const m of meta) {
    const c = porCampo.get(m.propertyName) ?? {
      nombre: m.propertyName,
      reglas: [],
      opcional: false,
      esArreglo: false,
    };
    const regla = m.name ?? m.type;
    if (regla === 'isOptional' || m.type === 'conditionalValidation')
      c.opcional = true;
    if (regla === 'isArray' || m.each) c.esArreglo = true;
    if (regla === 'isEnum' && m.constraints?.[0]) {
      const e = m.constraints[0] as Record<string, unknown>;
      // Los enums numéricos de TS traen también la clave inversa.
      c.valores = Object.entries(e)
        .filter(([k]) => Number.isNaN(Number(k)))
        .map(([, v]) => v);
    }
    if (regla === 'isIn' && Array.isArray(m.constraints?.[0]))
      c.valores = m.constraints[0] as unknown[];
    if (m.type === 'nestedValidation') {
      const tipo = Reflect.getMetadata(
        'design:type',
        (clase as { prototype: object }).prototype,
        m.propertyName,
      ) as Type<unknown> | undefined;
      // Con @Type(() => X) class-transformer guarda el tipo real aparte.
      const ct = transformadorTipo(clase, m.propertyName);
      c.anidado = ct ?? (tipo === Array ? undefined : tipo);
    }
    if (regla && !c.reglas.includes(regla)) c.reglas.push(regla);
    porCampo.set(m.propertyName, c);
  }
  return [...porCampo.values()];
}

function transformadorTipo(
  clase: unknown,
  propiedad: string,
): Type<unknown> | undefined {
  // class-transformer no exporta su almacén en la API pública.
  const { defaultMetadataStorage } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('class-transformer/cjs/storage') as {
      defaultMetadataStorage: {
        findTypeMetadata: (
          t: unknown,
          p: string,
        ) => { typeFunction: () => Type<unknown> } | undefined;
      };
    };
  const t = defaultMetadataStorage.findTypeMetadata(clase, propiedad);
  return t?.typeFunction();
}

interface ArgRuta {
  index: number;
  data?: unknown;
}

export function inventariarEndpoints(app: INestApplication): Endpoint[] {
  const descubrimiento = app.get(DiscoveryService);
  const escaner = new MetadataScanner();
  const salida: Endpoint[] = [];

  for (const envoltorio of descubrimiento.getControllers()) {
    const clase = envoltorio.metatype as Type<unknown> | null;
    if (!clase) continue;
    const prefijos = ([] as string[]).concat(
      (Reflect.getMetadata(PATH_METADATA, clase) as string | string[]) ?? '',
    );
    const proto = clase.prototype as Record<string, unknown>;

    for (const nombre of escaner.getAllMethodNames(proto)) {
      const fn = proto[nombre] as object;
      const rutaMetodo = Reflect.getMetadata(PATH_METADATA, fn) as
        | string
        | string[]
        | undefined;
      const tipo = Reflect.getMetadata(METHOD_METADATA, fn) as
        | RequestMethod
        | undefined;
      if (rutaMetodo === undefined || tipo === undefined) continue;
      const metodo = METODOS[tipo];
      if (!metodo) continue;

      const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, clase, nombre) ??
        {}) as Record<string, ArgRuta>;
      const tiposParam = (Reflect.getMetadata(
        'design:paramtypes',
        proto,
        nombre,
      ) ?? []) as unknown[];
      const query: CampoDto[] = [];
      const cuerpo: CampoDto[] = [];
      let archivo = false;
      for (const [clave, arg] of Object.entries(args)) {
        const [tipoArg] = clave.split(':');
        const nTipo = Number(tipoArg);
        if (nTipo === Number(RouteParamtypes.QUERY)) {
          if (typeof arg.data === 'string')
            query.push({
              nombre: arg.data,
              reglas: [],
              opcional: true,
              esArreglo: false,
            });
          else query.push(...camposDto(tiposParam[arg.index]));
        } else if (nTipo === Number(RouteParamtypes.BODY)) {
          if (typeof arg.data === 'string')
            cuerpo.push({
              nombre: arg.data,
              reglas: [],
              opcional: false,
              esArreglo: false,
            });
          else cuerpo.push(...camposDto(tiposParam[arg.index]));
        } else if (
          nTipo === Number(RouteParamtypes.FILE) ||
          nTipo === Number(RouteParamtypes.FILES)
        ) {
          archivo = true;
        }
      }

      const leer = <T>(k: string) =>
        (Reflect.getMetadata(k, fn) as T | undefined) ??
        (Reflect.getMetadata(k, clase) as T | undefined);
      const publicoMetodo = Reflect.getMetadata(IS_PUBLIC_KEY, fn) as
        | boolean
        | undefined;
      const publico =
        publicoMetodo ??
        (Reflect.getMetadata(IS_PUBLIC_KEY, clase) as boolean | undefined) ??
        false;
      const permiso = leer<{ modulo: string; accion: string }>(PERMISOS_KEY);

      for (const prefijo of prefijos) {
        for (const r of ([] as string[]).concat(rutaMetodo)) {
          const ruta = unirRuta(prefijo, r);
          salida.push({
            metodo,
            ruta,
            controlador: clase.name,
            manejador: nombre,
            parametros: [...ruta.matchAll(/:(\w+)/g)].map((m) => m[1]),
            query,
            cuerpo,
            archivo,
            publico,
            roles: leer<string[]>(ROLES_KEY) ?? null,
            permiso: permiso ? `${permiso.modulo}:${permiso.accion}` : null,
            modulos: leer<string[]>(REQUIERE_MODULO_KEY) ?? null,
          });
        }
      }
    }
  }
  return salida.sort(
    (a, b) => a.ruta.localeCompare(b.ruta) || a.metodo.localeCompare(b.metodo),
  );
}

interface CapaExpress {
  route?: { path: string | string[]; methods: Record<string, boolean> };
}

/**
 * Rutas de la tabla de Express que NO salen de un controlador de Nest. Debe
 * ser una lista vacía; si no, esas rutas existen y el inventario no las ve.
 */
export function rutasFueraDeControladores(
  app: INestApplication,
  endpoints: Endpoint[],
): string[] {
  const express = app.getHttpAdapter().getInstance() as {
    router?: { stack: CapaExpress[] };
    _router?: { stack: CapaExpress[] };
  };
  const pila = (express.router ?? express._router)?.stack ?? [];
  const conocidas = new Set(endpoints.map((e) => `${e.metodo} ${e.ruta}`));
  const fuera: string[] = [];
  for (const capa of pila) {
    if (!capa.route) continue;
    for (const ruta of ([] as string[]).concat(capa.route.path)) {
      for (const [m, activo] of Object.entries(capa.route.methods)) {
        if (!activo || m === '_all') continue;
        const firma = `${m.toUpperCase()} ${ruta}`;
        if (!conocidas.has(firma)) fuera.push(firma);
      }
    }
  }
  return [...new Set(fuera)].sort();
}
