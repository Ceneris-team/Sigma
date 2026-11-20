/**
 * HT-88 · SIG-794 · regresión de la lectura de archivos por origen.
 *
 * Un archivo de cada export que se sube al módulo —los cinco de Blackline,
 * el CSV de Crowcon y uno que no es de nadie— pasa por la misma puerta que
 * usa la importación (`AnalisisDatosImportacion.leerArchivo`) y lo que sale
 * se compara con la instantánea guardada en `__snapshots__/`.
 *
 * La instantánea se generó con el código de antes del refactor (commit
 * c3622519, con los parsers todavía elegidos a mano en la importación). Si
 * cambia una sola lectura —su hora, su valor, su hash, si es prueba o no, qué
 * límites declara el archivo o el mensaje con que se rechaza— el refactor
 * cambió el comportamiento y esta prueba falla.
 *
 * Los archivos se arman aquí y no se leen del disco: los exports reales de
 * los clientes no van al repositorio. Cada uno reúne los casos que alguna vez
 * rompieron algo: la lectura en el límite exacto, el AM/PM, la fecha corta
 * del Device Report, el mes abreviado de Crowcon, el Gas bump, una fila
 * ilegible y una repetida.
 */
import * as ExcelJS from 'exceljs';
import { AnalisisDatosImportacion } from './importacion/analisis-datos-importacion';
import { AnalisisDatosService } from './analisis-datos.service';

type Celda = string | number | Date | null;

async function libro(filas: Celda[][]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Hoja1');
  for (const f of filas) ws.addRow(f);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** exceljs guarda la fecha en UTC; el parser la lee como hora local del detector. */
const utc = (iso: string) => new Date(`${iso}Z`);

const ARCHIVOS: Array<{
  nombre: string;
  contenido: () => Promise<Buffer>;
}> = [
  {
    nombre: 'STEL.xlsx',
    contenido: () =>
      libro([
        [
          'Device ID',
          'User',
          'Date/Time',
          'Time Zone',
          'Sensor Type',
          'Sensor Reading',
          'Units',
          'STEL Reading',
          'TWA Reading',
          'Latitude',
          'Longitude',
        ],
        // Fecha de Excel, texto ISO, texto con AM/PM y serial numérico.
        [
          '3571044063',
          'Unassigned',
          utc('2026-08-24T06:35:00'),
          'America/Lima',
          'O2',
          20.8,
          '%vol',
          null,
          null,
          -17.12345,
          -71.54321,
        ],
        [
          '3571044063',
          'Unassigned',
          '2026-08-24 06:39:14',
          'America/Lima',
          'O2',
          19.5,
          '%vol',
          null,
          null,
          -17.12345,
          -71.54321,
        ],
        [
          '3571044063',
          'Unassigned',
          '2026-08-24 06:39 AM',
          'America/Lima',
          'H2S',
          1.4,
          'ppm',
          0.9,
          0.3,
          null,
          null,
        ],
        [
          '3571044063',
          'Unassigned',
          '2026-08-24 12:05 PM',
          'America/Lima',
          'SO2',
          0.7,
          'ppm',
          0.4,
          0.1,
          null,
          null,
        ],
        [
          '3571044063',
          'Unassigned',
          46258.75,
          'America/Lima',
          'CO',
          3,
          'ppm',
          null,
          null,
          null,
          null,
        ],
        // Repetida: el mismo hash no puede salir dos veces.
        [
          '3571044063',
          'Unassigned',
          '2026-08-24 06:39:14',
          'America/Lima',
          'O2',
          19.5,
          '%vol',
          null,
          null,
          -17.12345,
          -71.54321,
        ],
        // Ilegibles: sin valor y sin fecha.
        [
          '3571044063',
          'Unassigned',
          '2026-08-24 06:40:00',
          'America/Lima',
          'O2',
          '',
          '%vol',
          null,
          null,
          null,
          null,
        ],
        [
          '3571044063',
          'Unassigned',
          'ayer',
          'America/Lima',
          'O2',
          20.1,
          '%vol',
          null,
          null,
          null,
          null,
        ],
      ]),
  },
  {
    nombre: 'DeviceLog.xlsx',
    contenido: () =>
      libro([
        [
          'Date/Time',
          'Device ID',
          'Event Type',
          'Sensor 1 Type',
          'Sensor 1 Reading',
          'Sensor 1 Unit',
          'Sensor 2 Type',
          'Sensor 2 Reading',
          'Sensor 2 Unit',
        ],
        [
          '2026-08-24 05:59:06',
          '3571044063',
          'Gas bump',
          'O2',
          19.6,
          '%vol',
          'H2S',
          5.2,
          'ppm',
        ],
        [
          '2026-08-24 05:59:20',
          '3571044063',
          'Location',
          'O2',
          19.6,
          '%vol',
          'H2S',
          1.4,
          'ppm',
        ],
        [
          '8/24/26 6:39 AM',
          '3571044063',
          'High threshold detected',
          'O2',
          19.5,
          '%vol',
          'H2S',
          0,
          'ppm',
        ],
        [
          '8/24/26 6:39:28 AM',
          '3571044063',
          'High threshold ended',
          'O2',
          19.7,
          '%vol',
          'H2S',
          0,
          'ppm',
        ],
        [
          '8/24/26 12:10 PM',
          '3571044063',
          'Peak reading',
          'O2',
          20.9,
          '%vol',
          'H2S',
          0.2,
          'ppm',
        ],
        [
          '8/24/26 12:11 AM',
          '3571044063',
          'Location',
          'O2',
          20.9,
          '%vol',
          'H2S',
          '',
          'ppm',
        ],
        [
          '13/45/26 6:39',
          '3571044063',
          'Location',
          'O2',
          20.9,
          '%vol',
          'H2S',
          0,
          'ppm',
        ],
      ]),
  },
  {
    nombre: 'DATA 3571044063.xlsx',
    contenido: () =>
      libro([
        [
          'User_DateTime',
          'Unit_ID',
          'Device_User_Name',
          'Event_Type',
          'Sensor_1_Gas',
          'Sensor_1_Reading',
          'Sensor_1_Unit',
        ],
        [
          '8/24/2026 5:35',
          '3571044063',
          'Operador 1',
          'Logged on',
          'O2',
          20.9,
          '%vol',
        ],
        [
          '8/24/2026 12:05 AM',
          '3571044063',
          'Operador 1',
          'Location',
          'O2',
          20.8,
          '%vol',
        ],
        [
          '8/24/2026 6:39:14 AM',
          '3571044063',
          'Operador 1',
          'High threshold detected',
          'O2',
          19.5,
          '%vol',
        ],
        [
          '8/24/2026 25:00',
          '3571044063',
          'Operador 1',
          'Location',
          'O2',
          20.8,
          '%vol',
        ],
        [
          '8/24/2026 18:23:26',
          '3571044063',
          'Operador 1',
          'Logged off',
          'O2',
          20.9,
          '%vol',
        ],
      ]),
  },
  {
    nombre: 'PROMEDIO.xlsx',
    contenido: () =>
      libro([
        [
          'Device ID',
          'Date/Time',
          'Sensor Type',
          'Promedio de Sensor Reading',
          'Promedio de Low Limit',
          'Promedio de High Limit',
          'Promedio de STEL Limit',
          'Promedio de TWA Limit',
          'Promedio de Over Limit',
          'Unit',
        ],
        [
          '3571044063',
          '2026-08-24 06:39:00',
          'O2',
          19.74,
          19.5,
          25,
          null,
          25,
          null,
          '%vol',
        ],
        ['3571044063', '2026-08-24 06:40:00', 'H2S', 0.2, 1, 5, 5, 1, 2, 'ppm'],
      ]),
  },
  {
    nombre: 'TWA.xlsx',
    contenido: () =>
      libro([
        [
          'Device ID',
          'Date/Time',
          'Sensor Type',
          'TWA Reading',
          'TWA Limit',
          'Unit',
        ],
        ['3571044063', '2026-08-24 06:39:00', 'H2S', 0.2, 1, 'ppm'],
        ['3571044063', '2026-08-24 06:39:00', 'SO2', 0.1, 2, 'ppm'],
      ]),
  },
  {
    nombre: 'turno-crowcon.csv',
    contenido: () =>
      Promise.resolve(
        Buffer.from(
          [
            'Time,O2 (%vol),H2S (ppm),CO (ppm),PID (ppm)',
            '20/feb./2026 14:45:06,20.9,0.0,1,0.3',
            '20/02/2026 2:46:06 PM,19.5,0.4,2,0.4',
            '2026-02-20 14:47:06,20.8,"0,6",3,',
            '20/feb./2026 12:48:06 AM,20.7,0.1,,0.2',
            '31/abr./2026 14:49:06,20.7,0.1,1,0.2',
            '20/xyz/2026 14:50:06,20.7,0.1,1,0.2',
            'basura,,,,',
          ].join('\r\n'),
        ),
      ),
  },
  {
    nombre: 'TURNO.CSV',
    contenido: () =>
      Promise.resolve(
        Buffer.from('Time;O2 (%vol)\n20/02/2026 14:45:06;20.9\n'),
      ),
  },
  {
    nombre: 'otra-cosa.xlsx',
    contenido: () =>
      libro([
        ['Nombre', 'Cargo'],
        ['Ana', 'Supervisora'],
      ]),
  },
];

/** Lo que entrega la lectura, sin lo que depende del día en que se corre. */
function resumen(leido: Record<string, unknown>) {
  return {
    origen: leido.origen,
    tipo: leido.tipo,
    total: leido.total,
    omitidas: leido.omitidas,
    nota: leido.nota ?? null,
    comprobarCadencia: leido.comprobarCadencia,
    limites: leido.limites ?? [],
    eventosDetectores: leido.eventosDetectores ?? [],
    filas: leido.filas,
  };
}

describe('CP-107 · HT-88 · SIG-794 · cada origen se lee igual que antes del refactor', () => {
  const importacion = new AnalisisDatosImportacion(
    null as never,
    () => Promise.resolve('programa-de-prueba'),
    () => Promise.resolve([]),
  );

  it.each(ARCHIVOS.map((a) => [a.nombre, a]))('%s', async (_nombre, a) => {
    const leido = await importacion
      .leerArchivo(await a.contenido(), a.nombre)
      .then(
        (r) => resumen(r as unknown as Record<string, unknown>),
        (e: Error) => ({ error: e.message }),
      );
    expect(leido).toMatchSnapshot();
  });
});

describe('CP-114 · HT-88 · SIG-794 · el lote incompleto de Blackline se rechaza con el mismo mensaje', () => {
  // `importar` lee y valida el juego de obligatorios antes de tocar la base.
  const svc = new AnalisisDatosService(null as never);
  const porNombre = new Map(ARCHIVOS.map((a) => [a.nombre, a]));

  it.each([
    ['STEL.xlsx'],
    ['DeviceLog.xlsx'],
    ['DATA 3571044063.xlsx'],
    ['TWA.xlsx'],
  ])('%s solo', async (nombre) => {
    const buffer = await porNombre.get(nombre)!.contenido();
    const r = await svc.importar(buffer, nombre, null).then(
      () => 'importado',
      (e: Error) => e.message,
    );
    expect(r).toMatchSnapshot();
  });
});
