import { programaContextoStorage } from '../common/programa-contexto';
import {
  ROL_PLATAFORMA,
  comoPlataforma,
  comoTenant,
  contextoRlsActual,
} from './contexto-rls';

const SM = '11111111-1111-4111-8111-111111111111';
const CV = '22222222-2222-4222-8222-222222222222';
const ctx = (id: string) => ({
  id,
  codigo: 'X',
  esDemo: false,
  plantillaCodigo: null,
});

/** Imita una consulta de drizzle: no hace nada hasta que alguien la espera. */
function consultaPerezosa() {
  return {
    then: (ok: (v: unknown) => unknown) =>
      Promise.resolve(contextoRlsActual()).then(ok),
  };
}

describe('HT-21 contexto de RLS por conexión', () => {
  it('sin petición ni alcance: tenant vacío y sin rol de plataforma', () => {
    expect(contextoRlsActual()).toEqual({ tenantId: '', rol: 'none' });
  });

  it('petición sin espacio resuelto: tenant vacío (0 filas)', () => {
    programaContextoStorage.run(null, () => {
      expect(contextoRlsActual()).toEqual({ tenantId: '', rol: 'none' });
    });
  });

  it('petición con espacio: el id del programa es el tenant', () => {
    programaContextoStorage.run(ctx(SM), () => {
      expect(contextoRlsActual()).toEqual({ tenantId: SM, rol: 'none' });
    });
  });

  it('comoPlataforma ejecuta la consulta perezosa DENTRO del alcance', async () => {
    await expect(
      programaContextoStorage.run(ctx(SM), () =>
        comoPlataforma('prueba', () => consultaPerezosa()),
      ),
    ).resolves.toEqual({ tenantId: '', rol: ROL_PLATAFORMA });
  });

  it('el alcance de plataforma no se filtra fuera de su llamada', async () => {
    await programaContextoStorage.run(ctx(SM), async () => {
      await comoPlataforma('prueba', () => undefined);
      expect(contextoRlsActual()).toEqual({ tenantId: SM, rol: 'none' });
    });
  });

  it('comoTenant fija el tenant aunque haya otra petición o plataforma', async () => {
    await programaContextoStorage.run(ctx(SM), () =>
      comoPlataforma('prueba', async () => {
        await expect(comoTenant(CV, () => consultaPerezosa())).resolves.toEqual(
          {
            tenantId: CV,
            rol: 'none',
          },
        );
      }),
    );
  });

  it('comoTenant sin tenant falla en vez de dejar todo abierto', () => {
    expect(() => comoTenant('', () => 1)).toThrow('HT-21');
  });
});
