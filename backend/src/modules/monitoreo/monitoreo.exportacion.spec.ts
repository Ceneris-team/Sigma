import { Workbook } from 'exceljs';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { programaContextoStorage } from '../../common/programa-contexto';
import { MonitoreoService } from './monitoreo.service';

function exportar(total: number) {
  const query = {
    select: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn((n: number) =>
      Array.from({ length: Math.min(total, n) }, () => ({
        agenteNombre: 'Ruido',
      })),
    ),
  };
  const service = new MonitoreoService(
    query as never,
    {} as never,
    {} as never,
  );
  const resultado = programaContextoStorage.run(
    { id: 'tenant-a', codigo: 'a', esDemo: false, plantillaCodigo: null },
    () => service.exportarFichasExcel('proyecto-a'),
  );
  return { query, resultado };
}

describe('Exportacion completa de fichas', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([0, 1])('produce un XLSX valido con %i fichas', async (total) => {
    const { resultado, query } = exportar(total);
    const libro = new Workbook();
    await libro.xlsx.load((await resultado).buffer);
    expect(libro.worksheets[0].rowCount).toBe(total + 1);
    const filtro = new PgDialect().sqlToQuery(
      (query.where.mock.calls as [SQL][])[0][0],
    );
    expect(filtro.params).toEqual(['tenant-a', 'proyecto-a']);
  });

  it.each([4999, 5000])(
    'escribe todas las %i filas permitidas',
    async (total) => {
      let filas = 0;
      const sheet = {
        addRow: () => {
          filas++;
        },
        getRow: () => ({}),
      };
      jest
        .spyOn(Workbook.prototype, 'addWorksheet')
        .mockReturnValue(sheet as never);
      await exportar(total).resultado;
      expect(filas).toBe(total);
    },
  );

  it.each([5001, 15000])(
    'rechaza %i fichas antes de crear la hoja',
    async (total) => {
      const hoja = jest.spyOn(Workbook.prototype, 'addWorksheet');
      const { resultado, query } = exportar(total);
      await expect(resultado).rejects.toThrow('5000 fichas');
      expect(query.limit).toHaveBeenCalledWith(5001);
      expect(hoja).not.toHaveBeenCalled();
    },
  );
});
