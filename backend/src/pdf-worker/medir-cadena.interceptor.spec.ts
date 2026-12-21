import { lastValueFrom, of, Subject, throwError } from 'rxjs';
import type { ExecutionContext } from '@nestjs/common';
import { MedirCadenaPdfInterceptor } from './medir-cadena.interceptor';

describe('SS-55: medición del caso de uso completo de cadena', () => {
  const ctx = {} as ExecutionContext;
  let log: jest.SpyInstance<void, unknown[]>;
  beforeEach(() => {
    log = jest.spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(() => log.mockRestore());
  const registro = () =>
    JSON.parse(String(log.mock.calls[0][0])) as {
      evento: string;
      ms: number;
      exito: boolean;
    };
  it('registra éxito una sola vez después de completar el caso de uso', async () => {
    await lastValueFrom(
      new MedirCadenaPdfInterceptor().intercept(ctx, {
        handle: () => of('resultado'),
      }),
    );
    expect(log).toHaveBeenCalledTimes(1);
    expect(registro().evento).toBe('cadena_pdf_generada');
    expect(registro().exito).toBe(true);
    expect(typeof registro().ms).toBe('number');
    expect(registro().ms).toBeGreaterThanOrEqual(0);
  });
  it('un error no se registra como una cadena exitosa', async () => {
    await expect(
      lastValueFrom(
        new MedirCadenaPdfInterceptor().intercept(ctx, {
          handle: () => throwError(() => new Error('Worker no disponible')),
        }),
      ),
    ).rejects.toThrow('Worker no disponible');
    expect(log).toHaveBeenCalledTimes(1);
    expect(registro().exito).toBe(false);
  });
  it('la cancelación tampoco acredita una generación correcta', () => {
    const tarea = new Subject();
    new MedirCadenaPdfInterceptor()
      .intercept(ctx, { handle: () => tarea })
      .subscribe()
      .unsubscribe();
    expect(log).toHaveBeenCalledTimes(1);
    expect(registro().exito).toBe(false);
  });
});
