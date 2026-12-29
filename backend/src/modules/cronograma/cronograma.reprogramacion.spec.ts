import { CronogramaService } from './cronograma.service';
import { db } from '../../db/client';
import {
  proyectos,
  cronogramaBloques,
  cronogramaDias,
  proyectosHistorial,
} from '../../db/schema/proyectos';

jest.mock('../../db/client', () => ({
  db: { select: jest.fn(), transaction: jest.fn() },
}));

describe('HU-49: historial de reprogramacion', () => {
  const proyecto = {
    estado: 'activo',
    updatedAt: 'v1',
    fechaInicio: '2026-01-01',
    fechaFin: '2026-01-04',
  };
  const bloques = [{ id: 'original' }];
  const dias = [{ fecha: '2026-01-02', notas: 'manual' }];

  function preparar(version = 'v1') {
    const service = new CronogramaService();
    Object.assign(service, {
      detectarConflictosCronograma: () =>
        Promise.resolve({ tieneConflictos: false }),
    });
    const filas = new Map<unknown, unknown[]>([
      [proyectos, [proyecto]],
      [cronogramaBloques, bloques],
      [cronogramaDias, dias],
    ]);
    const select = () => ({
      from: (tabla: unknown) => ({
        where: () =>
          Object.assign([], {
            limit: () =>
              filas.get(tabla) ?? [{ diasTraslado: 0, diasInduccion: 0 }],
            for: () =>
              tabla === proyectos
                ? [{ ...proyecto, updatedAt: version }]
                : filas.get(tabla),
          }),
      }),
    });
    const tx = {
      select,
      update: jest.fn(() => ({ set: () => ({ where: jest.fn() }) })),
      delete: (tabla: unknown) => ({ where: () => filas.set(tabla, []) }),
      insert: (tabla: unknown) => ({
        values: (v: unknown[]) => filas.set(tabla, v),
      }),
    };
    (db.select as jest.Mock).mockImplementation(select);
    (db.transaction as jest.Mock).mockImplementation(
      (fn: (t: typeof tx) => unknown) => fn(tx),
    );
    const ejecutar = () =>
      service.actualizarCronograma(
        'p',
        {
          fecha_inicio: '2026-02-01',
          fecha_fin: '2026-02-06',
          motivo: 'Cambio de fechas',
        },
        null,
      );
    return { ejecutar, filas, tx };
  }

  it('guarda los bloques anteriores y los dias manuales antes del reemplazo', async () => {
    const { ejecutar, filas } = preparar();
    await ejecutar();
    expect(filas.get(proyectosHistorial)).toMatchObject({
      snapshotOriginal: { bloques, dias },
    });
    expect(filas.get(cronogramaBloques)).not.toEqual(bloques);
  });

  it('rechaza una version obsoleta antes de escribir', async () => {
    const { ejecutar, tx } = preparar('v2');
    await expect(ejecutar()).rejects.toThrow('Recarga');
    expect(tx.update).not.toHaveBeenCalled();
  });
});
