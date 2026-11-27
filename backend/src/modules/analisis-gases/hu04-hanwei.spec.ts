/**
 * HU-04 · importar exportaciones de Hanwei (SIG-808, SIG-809 y SIG-810).
 *
 * Los .xls se arman aquí, con la forma del export real (`docs/hu04-hanwei.md`):
 * todo en texto, coma decimal, del más nuevo al más antiguo, un canal sin gas y
 * la serie con caracteres de control. El export real no está en el repositorio.
 */
import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { AnalisisDatosController } from './analisis-datos.controller';
import { prepararOriginal } from './importacion/archivo-original';
import {
  fueraDeSecuencia,
  parserHanwei,
} from './importacion/parsers/analisis-datos-parser-hanwei';
import type { ResultadoParseo } from './importacion/parsers/analisis-datos-parser';
import {
  aportesEsperados,
  faltantesPorOrigen,
  parserPara,
} from './importacion/parsers/analisis-datos-parsers';
import { hashLectura } from './importacion/parsers/analisis-datos-parseo-comun';

const ENCABEZADO = [
  'Serial Number',
  'Operator',
  'Location',
  'Channel',
  'Gas',
  'Unit',
  'Alarm',
  'Value',
  'Date',
];
type Celda = string | number;

function fila(
  gas: string,
  valor: Celda,
  fecha: Celda,
  { unidad = 'ppm', alarma = 'Normal', canal = '0' } = {},
): Celda[] {
  return [
    ',',
    '5\u0001\u0002210000',
    '00000',
    canal,
    gas,
    unidad,
    alarma,
    valor,
    fecha,
  ];
}

function xls(...hojas: Celda[][][]): Buffer {
  const libro = XLSX.utils.book_new();
  hojas.forEach((h, n) =>
    XLSX.utils.book_append_sheet(
      libro,
      XLSX.utils.aoa_to_sheet(h),
      `Sheet${n + 1}`,
    ),
  );
  return XLSX.write(libro, { type: 'buffer', bookType: 'biff8' }) as Buffer;
}

const parsear = (...filas: Celda[][]) =>
  parserHanwei.parsear(xls([ENCABEZADO, ...filas])) as ResultadoParseo;

function error(f: () => unknown): string {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException);
    return (e as BadRequestException).message;
  }
  throw new Error('Debía rechazar el archivo.');
}

describe('HU-04 · CA-1: reconoce formato, gases, unidades y fechas', () => {
  it('un .xls va al parser de Hanwei; los demás siguen donde estaban', () => {
    const b = Buffer.alloc(0);
    expect(parserPara('s4.xls', b).origen).toBe('hanwei');
    expect(parserPara('S4.XLS', b).origen).toBe('hanwei');
    expect(parserPara('STEL.xlsx', b).origen).toBe('blackline');
    expect(parserPara('turno.csv', b).origen).toBe('crowcon');
  });

  it('lee cada gas con su unidad, la coma decimal y la hora de uno o dos dígitos', () => {
    const r = parsear(
      fila('NO2', '15,4', '28/10/2025 9:47:49'),
      fila('LEL', '0', '28/10/2025 14:20:55', { unidad: '%LEL' }),
      fila('CO', 212, '08/08/2025 09:44:22'),
    );
    expect(r).toMatchObject({ tipo: 'hanwei', total: 3, omitidas: 0 });
    expect(
      r.filas.map((f) => [f.gas, f.valor, f.unidad, f.fechaLocal, f.origen]),
    ).toEqual([
      ['CO', 212, 'ppm', '2025-08-08T09:44:22', 'hanwei'],
      ['NO2', 15.4, 'ppm', '2025-10-28T09:47:49', 'hanwei'],
      ['LEL', 0, '%LEL', '2025-10-28T14:20:55', 'hanwei'],
    ]);
  });

  it('el canal sin sensor no es una lectura ni cuenta como omitida', () => {
    const r = parsear(
      fila('', '0', '28/10/2025 14:20:56', { unidad: '' }),
      fila('CO', '1', '28/10/2025 14:20:55'),
    );
    expect(r).toMatchObject({ total: 1, omitidas: 0 });
    expect(r.filas).toHaveLength(1);
  });

  it('la serie ilegible no identifica al equipo: se elige al importar', () => {
    expect(parserHanwei.serieEnArchivo).toBe(false);
    const r = parsear(fila('CO', '1', '28/10/2025 14:20:55'));
    expect(r.filas[0].equipo).toBe('Detector por identificar');
  });

  it('encuentra las columnas aunque cambien de orden o haya títulos encima', () => {
    const r = parserHanwei.parsear(
      xls([
        ['Data Log'],
        ['Date', 'Value', 'Alarm', 'Unit', 'Gas', 'Channel'],
        ['28/10/2025 14:20:55', '2,5', 'Normal', 'ppm', 'SO2', '1'],
      ]),
    ) as ResultadoParseo;
    expect(r.filas[0]).toMatchObject({ gas: 'SO2', valor: 2.5 });
  });

  it('un export que pasa de una hoja se lee completo, repita o no el encabezado', () => {
    const r = parserHanwei.parsear(
      xls(
        [ENCABEZADO, fila('CO', '1', '28/10/2025 14:20:55')],
        [fila('CO', '2', '28/10/2025 14:19:55')],
        [ENCABEZADO, fila('CO', '3', '28/10/2025 14:18:55')],
      ),
    ) as ResultadoParseo;
    expect(r.filas.map((f) => f.valor)).toEqual([3, 2, 1]);
  });

  it('si todo el archivo escribe el mes primero, se lee así', () => {
    const r = parsear(
      fila('CO', '1', '10/28/2025 14:20:55'),
      fila('CO', '2', '10/03/2025 14:20:55'),
    );
    expect(r.filas.map((f) => f.fechaLocal.slice(0, 10))).toEqual([
      '2025-10-03',
      '2025-10-28',
    ]);
  });

  it('pide una sola cosa por equipo: lecturas con sus eventos, sin obligatorios', () => {
    expect(aportesEsperados('hanwei')).toEqual(['lecturas', 'eventos']);
    expect(faltantesPorOrigen([{ tipo: 'hanwei', equipos: ['HW-1'] }])).toEqual(
      [],
    );
  });
});

describe('HU-04 · alarmas del equipo', () => {
  it('cada estado distinto de Normal queda como evento de su lectura', () => {
    const estados = ['Low', 'High', 'STEL', 'TWA', 'OL', 'Normal', ''];
    const r = parsear(
      ...estados.map((alarma, n) =>
        fila('CO', '37', `19/06/2025 12:2${n}:37`, { alarma }),
      ),
    );
    expect(r.filas.map((f) => f.evento)).toEqual([
      'Alarma Low',
      'Alarma High',
      'Alarma STEL',
      'Alarma TWA',
      'Alarma OL',
      null,
      null,
    ]);
    expect(r.filas[0].eventos).toEqual(['Alarma Low']);
    expect(r.filas[5].eventos).toEqual([]);
  });

  it('OL con valor 0 no cambia el dato, pero avisa', () => {
    const r = parsear(
      fila('CO', '0', '25/10/2025 11:33:13', { alarma: 'OL' }),
      fila('CO', '0', '25/10/2025 11:34:13'),
    );
    expect(r.filas[0]).toMatchObject({ valor: 0, evento: 'Alarma OL' });
    expect(r.nota).toContain('1 lectura marcada OL');
  });

  it('CA-2: sin límites en el export no se inventan límites del equipo', () => {
    expect(
      parsear(fila('CO', '1', '28/10/2025 14:20:55')).limites,
    ).toBeUndefined();
  });
});

describe('HU-04 · lecturas que no valen', () => {
  it('omite y cuenta las filas incompletas, y conserva las demás', () => {
    const r = parsear(
      fila('CO', '1', '28/10/2025 14:20:55'),
      fila('CO', '---', '28/10/2025 14:19:55'),
      fila('CO', '', '28/10/2025 14:18:55'),
      fila('CO', '1', 'ayer'),
      fila('CO', '1', '31/06/2025 10:00:00'),
      fila('CO', '1', '28/10/2025 25:00:00'),
      fila('CO', '1', '28/10/2025 10:75:00'),
      fila('CO', '1', ''),
      fila('CO', '1', '28/10/2025 14:17:55', { unidad: '' }),
      fila('', '7', '28/10/2025 14:16:55'),
    );
    expect(r.filas).toHaveLength(1);
    expect(r).toMatchObject({ total: 10, omitidas: 9 });
  });

  it('una fila repetida es una sola lectura y conserva la alarma', () => {
    const r = parsear(
      fila('SO2', '2,5', '14/10/2025 15:26:11'),
      fila('SO2', '2,5', '14/10/2025 15:26:11', { alarma: 'Low' }),
      fila('SO2', '0,6', '14/10/2025 15:26:11', { alarma: 'Low' }),
    );
    expect(r.filas).toHaveLength(2);
    expect(new Set(r.filas.map((f) => f.hash)).size).toBe(2);
    expect(r.filas.every((f) => f.evento === 'Alarma Low')).toBe(true);
    expect(r.filas.map((f) => f.hash)).toContain(
      hashLectura(
        'SO2',
        'Detector por identificar',
        '2025-10-14T15:26:11',
        2.5,
        'ppm',
      ),
    );
  });

  it('omite las lecturas del salto de reloj y lo dice', () => {
    const minuto = (m: number) =>
      `10/07/2025 08:${String(m).padStart(2, '0')}:00`;
    const r = parsear(
      ...Array.from({ length: 30 }, (_, n) => fila('CO', '0', minuto(59 - n))),
      fila('CO', '0', '10/07/2027 08:29:30'),
      fila('CO', '0', '10/07/2026 08:29:10'),
      ...Array.from({ length: 29 }, (_, n) => fila('CO', '0', minuto(28 - n))),
    );
    expect(r).toMatchObject({ total: 61, omitidas: 2 });
    expect(r.filas.at(-1)?.fechaLocal).toBe('2025-07-10T08:59:00');
    expect(r.nota).toContain('2 lecturas con fecha fuera de secuencia');
    expect(r.nota).toContain('10/07/2026, 10/07/2027');
  });
});

describe('HU-04 · fueraDeSecuencia', () => {
  const dia = (d: string) => `${d}T10:00:00`;
  const muchos = (d: string, n = 40) => Array.from({ length: n }, () => dia(d));

  it('no descarta nada en un archivo ordenado, en cualquier sentido', () => {
    const f = [...muchos('2025-06-01'), ...muchos('2025-08-01')];
    expect(fueraDeSecuencia(f).size).toBe(0);
    expect(fueraDeSecuencia([...f].reverse()).size).toBe(0);
    expect(fueraDeSecuencia([]).size).toBe(0);
  });

  it('descarta el salto hacia atrás igual que el salto hacia adelante', () => {
    const f = [
      ...muchos('2025-10-28'),
      dia('2000-01-01'),
      ...muchos('2025-10-27'),
    ];
    expect([...fueraDeSecuencia(f)]).toEqual([40]);
  });

  it('un ajuste de minutos alrededor de la medianoche no es un salto', () => {
    const f = [
      ...muchos('2025-10-28'),
      dia('2025-10-27'),
      ...muchos('2025-10-28'),
      ...muchos('2025-10-27'),
    ];
    expect(fueraDeSecuencia(f).size).toBe(0);
  });

  it('si el archivo entero está desordenado, no descarta lecturas', () => {
    const f = Array.from({ length: 50 }, (_, n) =>
      dia(`2025-${String(1 + ((n * 7) % 12)).padStart(2, '0')}-15`),
    );
    expect(fueraDeSecuencia(f).size).toBe(0);
  });
});

describe('HU-04 · CA-3: si no reconoce el formato dice qué columnas esperaba', () => {
  const TODAS = 'Channel, Gas, Unit, Alarm, Value, Date';

  it('otro Excel 97-2003: nombra las columnas esperadas', () => {
    const m = error(() =>
      parserHanwei.parsear(
        xls([
          ['Nombre', 'Cargo'],
          ['Ana', 'Supervisora'],
        ]),
      ),
    );
    expect(m).toContain(TODAS);
    expect(m).not.toContain('Faltan');
  });

  it('un export incompleto: nombra además las que faltan', () => {
    const m = error(() =>
      parserHanwei.parsear(
        xls([
          ['Channel', 'Gas', 'Unit', 'Value'],
          ['0', 'CO', 'ppm', '1'],
        ]),
      ),
    );
    expect(m).toContain(TODAS);
    expect(m).toContain('Faltan: Alarm, Date.');
  });

  it.each([
    ['un CSV renombrado', Buffer.from(ENCABEZADO.join(','))],
    ['un .xlsx renombrado', Buffer.from('504b0304', 'hex')],
    ['un archivo cualquiera', Buffer.from('hola')],
  ])('%s se rechaza con las columnas esperadas', (_, b) => {
    expect(error(() => parserHanwei.parsear(b))).toContain(TODAS);
  });

  it('un .xls dañado se rechaza sin tumbar la importación', () => {
    const b = xls([ENCABEZADO, fila('CO', '1', '28/10/2025 14:20:55')]);
    expect(error(() => parserHanwei.parsear(b.subarray(0, 600)))).toMatch(
      /dañado|columnas/,
    );
  });

  it('solo el encabezado: el mensaje sin datos también las nombra', () => {
    expect(parsear().filas).toEqual([]);
    expect(parserHanwei.mensajeSinDatos).toContain(TODAS);
  });
});

describe('HU-04 · el API acepta .xls', () => {
  const archivo = (originalname: string) =>
    ({ originalname, buffer: Buffer.from('x') }) as Express.Multer.File;
  const servicio = {
    importar: jest.fn(() => 'ok'),
    revisarDetectores: jest.fn(() => 'ok'),
  };
  const controlador = new (AnalisisDatosController as unknown as new (
    ...args: unknown[]
  ) => AnalisisDatosController)(servicio);

  it.each(['s4.xls', 'S4.XLS', 'a.xlsx', 'a.csv'])('%s pasa', (nombre) => {
    expect(controlador.importar(archivo(nombre), undefined)).toBe('ok');
    expect(controlador.revisarDetectores([archivo(nombre)])).toBe('ok');
  });

  it.each(['a.txt', 'a.xlsm', 'a.xls.exe', 'xls'])(
    '%s se rechaza',
    (nombre) => {
      expect(
        error(() => controlador.importar(archivo(nombre), undefined)),
      ).toContain('.xls (export de Hanwei)');
      expect(
        error(() => controlador.revisarDetectores([archivo(nombre)])),
      ).toContain('.xls (export de Hanwei)');
    },
  );

  it('el original se guarda con el tipo de un Excel 97-2003', () => {
    expect(prepararOriginal(Buffer.from('x'), 's4.xls').tipoMime).toBe(
      'application/vnd.ms-excel',
    );
    expect(prepararOriginal(Buffer.from('x'), 'a.csv').tipoMime).toBe(
      'text/csv',
    );
    expect(prepararOriginal(Buffer.from('x'), 'a.xlsx').tipoMime).toContain(
      'openxmlformats',
    );
  });
});
