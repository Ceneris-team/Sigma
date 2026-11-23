/**
 * HT-92 · contrato de la detección de exports entre backend y frontend.
 *
 * La ventana de subida (`detectar-export.ts`) reconoce cada archivo por sus
 * columnas antes de enviarlo, para ponerlo en su casilla; el backend lo vuelve
 * a reconocer al parsearlo (`parsearExcel`). Las dos detecciones viven en
 * proyectos que se despliegan por separado, así que no pueden compartir el
 * módulo en tiempo de ejecución. Este test las ata: el mismo archivo pasa por
 * las dos y tienen que dar el mismo tipo. Si se cambia una regla en un lado y
 * no en el otro, falla aquí y no en la pantalla del usuario.
 */
import * as ExcelJS from 'exceljs';
import { detectarExport } from '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/detectar-export';
import type { TipoExport } from './importacion/parsers/analisis-datos-parser';
import { parsearExcel } from './importacion/parsers/analisis-datos-parser-blackline';
import { parserCrowcon } from './importacion/parsers/analisis-datos-parser-crowcon';

type Caso = {
  tipo: TipoExport;
  nombre: string;
  filas: (string | number)[][];
};

const CASOS: Caso[] = [
  {
    tipo: 'largo',
    nombre: 'STEL.xlsx',
    filas: [
      ['Device ID', 'Date/Time', 'Sensor Type', 'Sensor Reading', 'Unit'],
      ['G7-0001', '2026-08-24 06:39:14', 'O2', 19.4, '%vol'],
    ],
  },
  {
    tipo: 'pivot-promedio',
    nombre: 'PROMEDIO.xlsx',
    filas: [
      // El backend solo lo acepta si declara límites: es lo único que aporta.
      [
        'Device ID',
        'Date/Time',
        'Sensor Type',
        'Promedio de Sensor Reading',
        'Promedio de Low Limit',
        'Unit',
      ],
      ['G7-0001', '2026-08-24 06:39:00', 'O2', 20.9, 19.5, '%vol'],
    ],
  },
  {
    tipo: 'pivot-twa',
    nombre: 'TWA.xlsx',
    filas: [
      [
        'Device ID',
        'Date/Time',
        'Sensor Type',
        'TWA Reading',
        'TWA Limit',
        'Unit',
      ],
      ['G7-0001', '2026-08-24 06:39:00', 'H2S', 0.2, 1, 'ppm'],
    ],
  },
  {
    tipo: 'device-log',
    nombre: 'LOG.xlsx',
    filas: [
      [
        'Date/Time',
        'Device ID',
        'Sensor 1 Type',
        'Sensor 1 Reading',
        'Sensor 1 Unit',
      ],
      ['2026-08-24 06:39:14', 'G7-0001', 'O2', 19.4, '%vol'],
    ],
  },
  {
    tipo: 'device-report',
    nombre: 'DATA 3571044063.xlsx',
    filas: [
      [
        'User_DateTime',
        'Unit_ID',
        'Sensor_1_Gas',
        'Sensor_1_Reading',
        'Sensor_1_Unit',
      ],
      ['2026-08-24 06:39:14', 'G7-0001', 'O2', 19.4, '%vol'],
    ],
  },
  {
    tipo: 'desconocido',
    nombre: 'otra-cosa.xlsx',
    filas: [
      ['Nombre', 'Cargo'],
      ['Ana', 'Supervisora'],
    ],
  },
];

async function libro(filas: Caso['filas']): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Hoja1');
  for (const f of filas) ws.addRow(f);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('HT-92 · la detección de exports del frontend y la del backend coinciden', () => {
  it.each(CASOS)(
    '$nombre se reconoce como $tipo en los dos lados',
    async (caso) => {
      const buffer = await libro(caso.filas);
      const backend = (await parsearExcel(buffer)).tipo;
      const frontend = await detectarExport(
        new File([new Uint8Array(buffer)], caso.nombre),
      );
      expect({ backend, frontend }).toEqual({
        backend: caso.tipo,
        frontend: caso.tipo,
      });
    },
  );

  it('un CSV es Crowcon en los dos lados', async () => {
    const csv = Buffer.from('Time,O2 (%vol)\n');
    const frontend = await detectarExport(
      new File([new Uint8Array(csv)], 'registro.csv'),
    );
    expect(parserCrowcon.acepta('registro.csv')).toBe(true);
    expect(parserCrowcon.parsear(csv)).toMatchObject({ tipo: 'crowcon' });
    expect(frontend).toBe('crowcon');
  });
});
