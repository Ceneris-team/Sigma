import {
  CallHandler,
  ConflictException,
  ExecutionContext,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { lastValueFrom, of, throwError } from 'rxjs';
import {
  IdempotenciaInterceptor,
  leerClaveIdempotencia,
} from './idempotencia.interceptor';

type Fila = {
  usuario_id: string | null;
  ruta: string;
  estado: 'en_proceso' | 'completada';
  codigo_http: number | null;
  respuesta: unknown;
};

/** Base en memoria que entiende las cuatro consultas del interceptor (las
 *  reconoce por su SQL real, renderizado con el dialecto de Postgres). */
function baseEnMemoria() {
  const tabla = new Map<string, Fila>();
  const dialecto = new PgDialect();
  const execute = jest.fn((consulta: SQL) =>
    Promise.resolve(responder(consulta)),
  );
  function responder(consulta: SQL): unknown[] {
    const { sql, params } = dialecto.sqlToQuery(consulta);
    const texto = sql.replace(/\s+/g, ' ').trim();
    if (texto.startsWith('INSERT INTO idempotencia_solicitudes')) {
      const [clave, usuarioId, ruta] = params as [
        string,
        string | null,
        string,
      ];
      if (tabla.has(clave)) return [];
      tabla.set(clave, {
        usuario_id: usuarioId,
        ruta,
        estado: 'en_proceso',
        codigo_http: null,
        respuesta: null,
      });
      return [{ clave }];
    }
    if (texto.startsWith('SELECT')) {
      const fila = tabla.get(params[0] as string);
      return fila ? [fila] : [];
    }
    if (texto.startsWith('UPDATE')) {
      const [codigo, json, clave] = params as [number, string | null, string];
      const fila = tabla.get(clave)!;
      tabla.set(clave, {
        ...fila,
        estado: 'completada',
        codigo_http: codigo,
        respuesta: json === null ? null : JSON.parse(json),
      });
      return [];
    }
    if (texto.startsWith('DELETE')) {
      const clave = params[0] as string;
      if (tabla.get(clave)?.estado === 'en_proceso') tabla.delete(clave);
      return [];
    }
    throw new Error(`consulta inesperada: ${texto}`);
  }
  return { tabla, db: { execute } };
}

function contexto(opciones: {
  clave?: string;
  usuario?: string;
  url?: string;
}) {
  const res = {
    statusCode: 201,
    status: jest.fn(function (this: { statusCode: number }, c: number) {
      this.statusCode = c;
      return this;
    }),
  };
  const req = {
    method: 'POST',
    url: opciones.url ?? '/monitoreo/fichas/sonometria',
    originalUrl: opciones.url ?? '/monitoreo/fichas/sonometria',
    headers: opciones.clave ? { 'idempotency-key': opciones.clave } : {},
    user: opciones.usuario ? { sub: opciones.usuario } : undefined,
  };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
  return { ctx, res };
}

function handler(respuesta: unknown) {
  const handle = jest.fn(() => of(respuesta));
  return Object.assign({ handle } as CallHandler, { llamadas: handle });
}

const CLAVE = 'f3b8c1d2-0000-4000-8000-000000000001:ficha';
const USUARIO = '11111111-1111-4111-8111-111111111111';

describe('IdempotenciaInterceptor (HU-27)', () => {
  it('sin cabecera no toca la base y ejecuta el endpoint como siempre', async () => {
    const { db } = baseEnMemoria();
    const interceptor = new IdempotenciaInterceptor(db);
    const next = handler({ fichaId: 'a' });
    const { ctx } = contexto({});
    await expect(
      lastValueFrom(await interceptor.intercept(ctx, next)),
    ).resolves.toEqual({ fichaId: 'a' });
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('un reintento con la misma clave devuelve la respuesta guardada sin volver a crear la ficha', async () => {
    const { db } = baseEnMemoria();
    const interceptor = new IdempotenciaInterceptor(db);

    const primero = handler({ fichaId: 'creada-1' });
    const c1 = contexto({ clave: CLAVE, usuario: USUARIO });
    await expect(
      lastValueFrom(await interceptor.intercept(c1.ctx, primero)),
    ).resolves.toEqual({ fichaId: 'creada-1' });

    const reintento = handler({ fichaId: 'creada-2' });
    const c2 = contexto({ clave: CLAVE, usuario: USUARIO });
    await expect(
      lastValueFrom(await interceptor.intercept(c2.ctx, reintento)),
    ).resolves.toEqual({ fichaId: 'creada-1' });
    expect(reintento.llamadas).not.toHaveBeenCalled();
    expect(c2.res.status).toHaveBeenCalledWith(201);
  });

  it('si la primera petición sigue en curso, el duplicado recibe 409', async () => {
    const { db, tabla } = baseEnMemoria();
    tabla.set(CLAVE, {
      usuario_id: USUARIO,
      ruta: 'POST /monitoreo/fichas/sonometria',
      estado: 'en_proceso',
      codigo_http: null,
      respuesta: null,
    });
    const interceptor = new IdempotenciaInterceptor(db);
    const next = handler({});
    await expect(
      interceptor.intercept(
        contexto({ clave: CLAVE, usuario: USUARIO }).ctx,
        next,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(next.llamadas).not.toHaveBeenCalled();
  });

  it('si el endpoint falla, libera la clave para que el reintento sí se ejecute', async () => {
    const { db, tabla } = baseEnMemoria();
    const interceptor = new IdempotenciaInterceptor(db);
    const falla = {
      handle: jest.fn(() => throwError(() => new Error('BD caída'))),
    } as CallHandler;
    await expect(
      lastValueFrom(
        await interceptor.intercept(
          contexto({ clave: CLAVE, usuario: USUARIO }).ctx,
          falla,
        ),
      ),
    ).rejects.toThrow('BD caída');
    expect(tabla.has(CLAVE)).toBe(false);

    const reintento = handler({ fichaId: 'ok' });
    await expect(
      lastValueFrom(
        await interceptor.intercept(
          contexto({ clave: CLAVE, usuario: USUARIO }).ctx,
          reintento,
        ),
      ),
    ).resolves.toEqual({ fichaId: 'ok' });
    expect(reintento.llamadas).toHaveBeenCalledTimes(1);
  });

  it('la misma clave contra otra ruta u otro usuario es un error del cliente (422)', async () => {
    const { db } = baseEnMemoria();
    const interceptor = new IdempotenciaInterceptor(db);
    await lastValueFrom(
      await interceptor.intercept(
        contexto({ clave: CLAVE, usuario: USUARIO }).ctx,
        handler({}),
      ),
    );

    await expect(
      interceptor.intercept(
        contexto({
          clave: CLAVE,
          usuario: USUARIO,
          url: '/monitoreo/fichas/gases',
        }).ctx,
        handler({}),
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    await expect(
      interceptor.intercept(
        contexto({
          clave: CLAVE,
          usuario: '22222222-2222-4222-8222-222222222222',
        }).ctx,
        handler({}),
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('si la tabla aún no existe (migración pendiente), el endpoint funciona como antes', async () => {
    const db = {
      execute: jest.fn(() =>
        Promise.reject(
          new Error('relation "idempotencia_solicitudes" does not exist'),
        ),
      ),
    };
    const interceptor = new IdempotenciaInterceptor(db);
    const next = handler({ fichaId: 'sin-tabla' });
    await expect(
      lastValueFrom(
        await interceptor.intercept(
          contexto({ clave: CLAVE, usuario: USUARIO }).ctx,
          next,
        ),
      ),
    ).resolves.toEqual({ fichaId: 'sin-tabla' });
    expect(next.llamadas).toHaveBeenCalledTimes(1);
  });

  it('valida el formato de la clave', () => {
    expect(leerClaveIdempotencia(undefined)).toBeNull();
    expect(leerClaveIdempotencia('')).toBeNull();
    expect(leerClaveIdempotencia(CLAVE)).toBe(CLAVE);
    expect(() => leerClaveIdempotencia('corta')).toThrow(
      UnprocessableEntityException,
    );
    expect(() => leerClaveIdempotencia("x'; DROP TABLE fichas; --")).toThrow(
      UnprocessableEntityException,
    );
  });
});
