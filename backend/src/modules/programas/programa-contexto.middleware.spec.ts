/**
 * El header `X-Programa` elige de qué cliente se leen los datos. Antes se le
 * creía también sin sesión, y mientras hubo 150 endpoints públicos eso era un
 * selector de tenant sin llave: bastaba `curl -H 'X-Programa: CV'`.
 *
 * Estos tests fijan la regla nueva: sin JWT válido el header no se mira.
 */
import type { Request } from 'express';

import { ProgramaContextoMiddleware } from './programa-contexto.middleware';
import { HEADER_PROGRAMA, type ProgramaContexto } from '../../common/programa-contexto';
import { TOKEN_COOKIE } from '../auth/auth.controller';

const CV: ProgramaContexto = {
  id: 'id-cv',
  codigo: 'CV',
  esDemo: false,
  plantillaCodigo: null,
};
const SM: ProgramaContexto = {
  id: 'id-sm',
  codigo: 'SM',
  esDemo: false,
  plantillaCodigo: null,
};

/** Devuelve el middleware y los espías de resolución para poder afirmar sobre ellos. */
function montar(verify: (token: string) => unknown) {
  const porCodigoPrograma = jest.fn(async (codigo: string | null) =>
    codigo?.toUpperCase() === 'CV' ? CV : codigo?.toUpperCase() === 'SM' ? SM : null,
  );
  const porProgramaId = jest.fn(async (id: string) => (id === SM.id ? SM : id === CV.id ? CV : null));

  const middleware = new ProgramaContextoMiddleware(
    { verify: jest.fn(verify) } as never,
    { get: jest.fn(() => 'secreto-de-prueba') } as never,
    { porCodigoPrograma, porProgramaId } as never,
  );
  return { middleware, porCodigoPrograma, porProgramaId };
}

function peticion(opciones: { cookie?: string; bearer?: string; programa?: string }): Request {
  const headers: Record<string, string> = {};
  if (opciones.programa) headers[HEADER_PROGRAMA] = opciones.programa;
  if (opciones.bearer) headers.authorization = `Bearer ${opciones.bearer}`;
  return {
    headers,
    cookies: opciones.cookie ? { [TOKEN_COOKIE]: opciones.cookie } : {},
  } as unknown as Request;
}

/** Ejecuta el middleware y devuelve el contexto que dejó en `req.programa`. */
async function contextoDe(
  middleware: ProgramaContextoMiddleware,
  req: Request,
): Promise<ProgramaContexto | null> {
  let llamadoNext = false;
  await middleware.use(req, {} as never, () => {
    llamadoNext = true;
  });
  expect(llamadoNext).toBe(true); // el middleware nunca bloquea
  return (req as Request & { programa: ProgramaContexto | null }).programa;
}

describe('ProgramaContextoMiddleware — X-Programa sin sesión', () => {
  it('sin token, X-Programa se ignora por completo', async () => {
    const { middleware, porCodigoPrograma } = montar(() => {
      throw new Error('no debería verificarse nada');
    });

    const ctx = await contextoDe(middleware, peticion({ programa: 'CV' }));

    expect(ctx).toBeNull();
    // No es solo que el contexto salga null: el código del header no llega
    // siquiera a resolverse contra la base.
    expect(porCodigoPrograma).not.toHaveBeenCalled();
  });

  it('con token inválido o caducado, X-Programa tampoco se mira', async () => {
    const { middleware, porCodigoPrograma } = montar(() => {
      throw new Error('jwt expired');
    });

    const ctx = await contextoDe(middleware, peticion({ cookie: 'caducado', programa: 'CV' }));

    expect(ctx).toBeNull();
    expect(porCodigoPrograma).not.toHaveBeenCalled();
  });

  it('un usuario de SM no se sale de su programa poniendo X-Programa: CV', async () => {
    const { middleware } = montar(() => ({
      sub: 'u1',
      rolNombre: 'monitorista',
      programaId: SM.id,
    }));

    const ctx = await contextoDe(middleware, peticion({ cookie: 'valido', programa: 'CV' }));

    expect(ctx).toEqual(SM);
  });

  it('el owner sí cambia de espacio con el header: su token lo acredita', async () => {
    const { middleware } = montar(() => ({
      sub: 'u-owner',
      rolNombre: 'owner',
      programaId: SM.id,
    }));

    const ctx = await contextoDe(middleware, peticion({ cookie: 'valido', programa: 'CV' }));

    expect(ctx).toEqual(CV);
  });

  it('el owner sin header cae a su propio programa', async () => {
    const { middleware } = montar(() => ({
      sub: 'u-owner',
      rolNombre: 'owner',
      programaId: SM.id,
    }));

    const ctx = await contextoDe(middleware, peticion({ cookie: 'valido' }));

    expect(ctx).toEqual(SM);
  });

  it('un usuario con sesión pero sin programa propio no elige espacio con X-Programa', async () => {
    const { middleware, porCodigoPrograma } = montar(() => ({
      sub: 'u2',
      rolNombre: 'monitorista',
      programaId: null,
    }));

    const ctx = await contextoDe(middleware, peticion({ cookie: 'valido', programa: 'CV' }));

    expect(ctx).toBeNull();
    expect(porCodigoPrograma).not.toHaveBeenCalled();
  });

  it('si su programa ya no existe, tampoco cae al header', async () => {
    const { middleware } = montar(() => ({
      sub: 'u3',
      rolNombre: 'administrador',
      programaId: 'id-borrado',
    }));

    const ctx = await contextoDe(middleware, peticion({ cookie: 'valido', programa: 'CV' }));

    expect(ctx).toBeNull();
  });

  it('un Bearer válido vale igual que la cookie', async () => {
    const { middleware } = montar(() => ({
      sub: 'u1',
      rolNombre: 'monitorista',
      programaId: CV.id,
    }));

    const ctx = await contextoDe(middleware, peticion({ bearer: 'valido' }));

    expect(ctx).toEqual(CV);
  });

  it('si la resolución falla, degrada a null en vez de romper la petición', async () => {
    const { middleware, porProgramaId } = montar(() => ({
      sub: 'u1',
      rolNombre: 'monitorista',
      programaId: SM.id,
    }));
    porProgramaId.mockRejectedValue(new Error('base caída'));

    const ctx = await contextoDe(middleware, peticion({ cookie: 'valido' }));

    expect(ctx).toBeNull();
  });
});
