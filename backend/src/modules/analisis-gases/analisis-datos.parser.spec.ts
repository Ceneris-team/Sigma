import * as ExcelJS from 'exceljs';
import { parsearExcel } from './importacion/parsers/analisis-datos-parser-blackline';

/**
 * Parseo de los exports de Blackline. Los libros se arman en memoria porque lo
 * que se quiere fijar son las reglas sutiles del formato ancho, no un archivo
 * concreto: el mismo instante llega repetido con varios eventos, el Device Log
 * declara sensores sin gas conectado y las dos consolas escriben la unidad de
 * O₂ distinto.
 */
describe('AnalisisDatosService · parseo de exports Blackline', () => {
  const parsear = (wb: ExcelJS.Workbook) =>
    wb.xlsx.writeBuffer().then((b) => parsearExcel(Buffer.from(b)));

  function libro(encabezado: string[], filas: unknown[][]): ExcelJS.Workbook {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Export');
    ws.addRow(encabezado);
    filas.forEach((f) => ws.addRow(f));
    return wb;
  }

  const ANCHO = [
    'Date/Time',
    'Event Type',
    'Device ID',
    'Sensor 1 Type',
    'Sensor 1 Reading',
    'Sensor 1 Unit',
    'Sensor 2 Type',
    'Sensor 2 Reading',
    'Sensor 2 Unit',
  ];

  it('lee el formato ancho: una fila con dos sensores da dos lecturas', async () => {
    const r = await parsear(
      libro(ANCHO, [
        [
          '2026-08-24 06:38:24',
          'Location',
          '3571044063',
          'H2S',
          0,
          'ppm',
          'O2',
          19.8,
          '%vol',
        ],
      ]),
    );
    expect(r.filas).toHaveLength(2);
    expect(r.omitidas).toBe(0);
    expect(r.filas.map((f) => f.gas).sort()).toEqual(['H2S', 'O2']);
    expect(r.filas.every((f) => f.evento === 'Location')).toBe(true);
  });

  it('descarta el sensor que trae lectura pero no gas, sin contar la fila como omitida', async () => {
    // Sensor 2 del Device Log: llega 0.0000 ppm con "Sensor 2 Type" vacío.
    const r = await parsear(
      libro(ANCHO, [
        [
          '2026-08-24 06:38:24',
          'Location',
          '3571044063',
          'O2',
          19.8,
          '%vol',
          '',
          0,
          'ppm',
        ],
      ]),
    );
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0].gas).toBe('O2');
    expect(r.omitidas).toBe(0);
  });

  it('cuenta como omitida la fila de servicio que no trae ninguna lectura', async () => {
    const r = await parsear(
      libro(ANCHO, [
        [
          '2026-08-24 05:35:23',
          'Logged on',
          '3571044063',
          '',
          '',
          '',
          '',
          '',
          '',
        ],
      ]),
    );
    expect(r.filas).toHaveLength(0);
    expect(r.omitidas).toBe(1);
  });

  it('deduplica el mismo instante repetido con varios eventos sin perder ninguno', async () => {
    // Las 06:39:28 llegan tres veces con la misma lectura de O₂. El "High
    // threshold ended" es lo único del detector que dice cuándo terminó la
    // alarma: quedarse solo con "Peak reading" la acortaba de 14 s a 10 s.
    const r = await parsear(
      libro(ANCHO, [
        [
          '2026-08-24 06:39:28',
          'All sensor threshold events ended',
          '3571044063',
          'O2',
          19.6,
          '%vol',
          '',
          '',
          '',
        ],
        [
          '2026-08-24 06:39:28',
          'Peak reading',
          '3571044063',
          'O2',
          19.6,
          '%vol',
          '',
          '',
          '',
        ],
        [
          '2026-08-24 06:39:28',
          'High threshold ended',
          '3571044063',
          'O2',
          19.6,
          '%vol',
          '',
          '',
          '',
        ],
      ]),
    );
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0].evento).toBe('Peak reading');
    expect(r.filas[0].eventos).toEqual([
      'All sensor threshold events ended',
      'High threshold ended',
      'Peak reading',
    ]);
  });

  it('da el mismo resultado lean las filas repetidas en el orden que sea', async () => {
    const filas: Array<Array<string | number>> = [
      [
        '2026-08-24 06:39:24',
        'Location',
        '3571044063',
        'O2',
        19.5,
        '%vol',
        '',
        '',
        '',
      ],
      [
        '2026-08-24 06:39:24',
        'Peak reading',
        '3571044063',
        'O2',
        19.5,
        '%vol',
        '',
        '',
        '',
      ],
    ];
    const a = await parsear(libro(ANCHO, filas));
    const b = await parsear(libro(ANCHO, [...filas].reverse()));
    expect(a.filas[0].evento).toBe('Peak reading');
    expect(b.filas[0].evento).toBe('Peak reading');
    expect(a.filas[0].eventos).toEqual(b.filas[0].eventos);
  });

  it('no deduplica dos lecturas distintas del mismo instante: el mínimo real se conserva', async () => {
    // 06:39:14 trae 19.5 en la fila de alarma y 19.6 en la de Location.
    const r = await parsear(
      libro(ANCHO, [
        [
          '2026-08-24 06:39:14',
          'High threshold detected',
          '3571044063',
          'O2',
          19.5,
          '%vol',
          '',
          '',
          '',
        ],
        [
          '2026-08-24 06:39:14',
          'Location',
          '3571044063',
          'O2',
          19.6,
          '%vol',
          '',
          '',
          '',
        ],
      ]),
    );
    expect(r.filas).toHaveLength(2);
    expect(Math.min(...r.filas.map((f) => f.valor))).toBe(19.5);
  });

  it('marca el Gas bump como prueba: es calibración, no exposición', async () => {
    const r = await parsear(
      libro(ANCHO, [
        [
          '2026-08-24 05:59:06',
          'Gas bump',
          '3571044063',
          'H2S',
          5.2,
          'ppm',
          'SO2',
          6.6,
          'ppm',
        ],
      ]),
    );
    expect(r.filas).toHaveLength(2);
    expect(r.filas.every((f) => f.esPrueba)).toBe(true);
  });

  it('distingue los dos exports anchos por cómo nombran el sensor', async () => {
    // Solo el Device Report trae la fila de "Gas bump", así que saber cuál es
    // cada uno decide qué se le puede pedir al conjunto.
    const log = await parsear(
      libro(ANCHO, [
        [
          '2026-08-24 06:38:24',
          'Location',
          '3571044063',
          'O2',
          19.8,
          '%vol',
          '',
          '',
          '',
        ],
      ]),
    );
    expect(log.tipo).toBe('device-log');

    const report = await parsear(
      libro(
        [
          'User_DateTime',
          'Event_Type',
          'Unit_ID',
          'Sensor_1_Gas',
          'Sensor_1_Reading',
          'Sensor_1_Unit',
        ],
        [['2026-08-24 06:38:24', 'Location', '3571044063', 'O2', 20.8, 'vol']],
      ),
    );
    expect(report.tipo).toBe('device-report');
  });

  it('unifica la unidad de O₂: el Device Report escribe "vol" y el Device Log "%vol"', async () => {
    const r = await parsear(
      libro(
        [
          'User_DateTime',
          'Event_Type',
          'Unit_ID',
          'Sensor_1_Gas',
          'Sensor_1_Reading',
          'Sensor_1_Unit',
        ],
        [['2026-08-24 06:38:24', 'Location', '3571044063', 'O2', 20.8, 'vol']],
      ),
    );
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0].unidad).toBe('%vol');
  });

  it('lee el formato largo con "Sensor Units" y guarda el STEL/TWA del propio equipo', async () => {
    const r = await parsear(
      libro(
        [
          'Date/Time',
          'Device ID',
          'Sensor Type',
          'Sensor Reading',
          'Peak Reading',
          'STEL Reading',
          'TWA Reading',
          'Sensor Units',
        ],
        [
          [
            '2026-08-24 06:39:24',
            '3571044063',
            'H2S',
            1.4,
            'Peak',
            0.8,
            0.3,
            'ppm',
          ],
        ],
      ),
    );
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0].stelEquipo).toBe(0.8);
    expect(r.filas[0].twaEquipo).toBe(0.3);
    // "Peak Reading" no es un número: marca el instante que el equipo guardó.
    expect(r.filas[0].evento).toBe('Peak reading');
  });

  it('rechaza con un mensaje accionable el export que solo trae el TWA acumulado', async () => {
    await expect(
      parsear(
        libro(
          [
            'User',
            'Incident Date',
            'Sensor Type',
            'Promedio de TWA Reading',
            'Units',
          ],
          [['3571044063', '2026-08-24 05:39 AM', 'H2S', 0, 'ppm']],
        ),
      ),
    ).rejects.toThrow(/solo trae el TWA acumulado/);
  });

  it('importa el export de TWA por sus límites cuando trae la columna "TWA Limit"', async () => {
    // No puede ser una serie (no hay lectura instantánea), pero es el único
    // archivo que declara el TWA Limit del equipo, así que se acepta por eso.
    const r = await parsear(
      libro(
        [
          'User',
          'Incident Date',
          'Sensor Type',
          'Promedio de TWA Reading',
          'Units',
          'Promedio de TWA Limit',
          'Over Limit',
        ],
        [
          ['3571044063', '2026-08-24 05:39 AM', 'H2S', 0, 'ppm', 10, 12],
          ['3571044063', '2026-08-24 05:39 AM', 'O2', null, '%vol', null, null],
        ],
      ),
    );
    expect(r.filas).toHaveLength(0);
    expect(r.limites).toEqual([
      {
        gas: 'H2S',
        unidad: 'ppm',
        limiteInferior: null,
        limiteSuperior: null,
        stel: null,
        twa: 10,
        sobreLimite: 12,
      },
    ]);
  });

  it('guarda los Low/High Limit del pivot de promedios sin importar su serie', async () => {
    const r = await parsear(
      libro(
        [
          'User',
          'Incident Date',
          'Sensor Type',
          'Promedio de Sensor Reading (Err Adj)',
          'Units',
          'Promedio de Low Limit',
          'Promedio de High Limit',
          'Over Limit',
        ],
        [
          [
            '3571044063',
            '2026-08-24 05:39 AM',
            'O2',
            20.8,
            '%vol',
            25,
            22.5,
            27,
          ],
        ],
      ),
    );
    // La lectura del pivot está promediada por minuto: no es la que transmitió
    // el detector y compite con la buena, así que el archivo entra solo por sus
    // columnas de límite.
    expect(r.filas).toHaveLength(0);
    expect(r.tipo).toBe('pivot-promedio');
    // Tal cual vienen, aunque el "low" (25 %vol) sea imposible como setpoint.
    expect(r.limites).toEqual([
      {
        gas: 'O2',
        unidad: '%vol',
        limiteInferior: 25,
        limiteSuperior: 22.5,
        stel: null,
        twa: null,
        sobreLimite: 27,
      },
    ]);
  });

  it('rechaza con un mensaje accionable el pivot de promedios que no trae ni límites', async () => {
    // Sin columnas de límite no aporta nada: su única serie es la promediada.
    await expect(
      parsear(
        libro(
          [
            'User',
            'Incident Date',
            'Sensor Type',
            'Promedio de Sensor Reading (Err Adj)',
            'Units',
          ],
          [['3571044063', '2026-08-24 05:39 AM', 'O2', 20.8, '%vol']],
        ),
      ),
    ).rejects.toThrow(/promediada por minuto/);
  });

  it('acepta el export largo que no trae Device ID: el equipo va en "User"', async () => {
    const r = await parsear(
      libro(
        ['User', 'Incident Date', 'Sensor Type', 'Sensor Reading', 'Units'],
        [['3571044063', '2026-08-24 05:39 AM', 'O2', 20.8, '%vol']],
      ),
    );
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0].gas).toBe('O2');
    expect(r.filas[0].equipo).toBe('3571044063');
  });
});
