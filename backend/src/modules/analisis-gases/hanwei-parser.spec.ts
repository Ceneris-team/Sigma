import { BadRequestException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import ejemplo from './fixtures/hanwei-ejemplo-sanitizado.json';
import {
  fechaHanwei,
  parsearHanwei,
  parserHanwei,
} from './importacion/parsers/analisis-datos-parser-hanwei';
import {
  parserPara,
  aportesEsperados,
  origenGuardado,
} from './importacion/parsers/analisis-datos-parsers';
import { detectarExport } from '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/detectar-export';
import {
  prepararOriginal,
  verificarOriginal,
} from './importacion/archivo-original';
import { AnalisisDatosImportacion } from './importacion/analisis-datos-importacion';

const H = ejemplo.encabezados;
const valida = [
  'HW-001',
  'MONITOR_PRUEBA',
  'Punto 01',
  '0',
  'CO',
  'ppm',
  'Normal',
  '0',
  '28/10/2025 14:20:55',
];
export function libroHanwei(
  filas: unknown[][] = [valida],
  tipo: XLSX.BookType = 'biff8',
  encabezados = H,
): Buffer {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    libro,
    XLSX.utils.aoa_to_sheet([encabezados, ...filas]),
    'Datos',
  );
  return XLSX.write(libro, { type: 'buffer', bookType: tipo }) as Buffer;
}
const fila = (cambios: Record<number, unknown>) =>
  valida.map((v, i) => (i in cambios ? cambios[i] : v));

describe('SS-25 / HU-25: parser Hanwei y contrato con el navegador', () => {
  it.each(['biff8', 'xlsx'] as const)(
    'lee Excel %s con fecha local y cero verdadero',
    (tipo) => {
      const r = parsearHanwei(libroHanwei([valida], tipo));
      expect(r).toMatchObject({
        tipo: 'hanwei',
        total: 1,
        omitidas: 0,
        serieEnArchivo: true,
      });
      expect(r.filas[0]).toMatchObject({
        gas: 'CO',
        equipo: 'HW-001',
        origen: 'hanwei',
        valor: 0,
        unidad: 'ppm',
        fechaLocal: '2025-10-28T14:20:55',
        usuario: 'MONITOR_PRUEBA',
        zona: 'Punto 01',
        evento: null,
        stelEquipo: null,
        twaEquipo: null,
      });
    },
  );

  it.each(['biff8', 'xlsx'] as const)(
    'frontend y backend reconocen el mismo libro %s aunque cambie su nombre',
    async (tipo) => {
      const buffer = libroHanwei([valida], tipo),
        nombre =
          tipo === 'biff8' ? 'archivo-renombrado.xls' : 'cualquier-nombre.xlsx';
      expect(parserPara(nombre, buffer)).toBe(parserHanwei);
      expect(
        await detectarExport({
          name: nombre,
          arrayBuffer: () => Promise.resolve(Uint8Array.from(buffer).buffer),
        } as File),
      ).toBe('hanwei');
      expect(parserPara(nombre, buffer).parsear(buffer)).toMatchObject({
        tipo: 'hanwei',
      });
    },
  );

  it('procesa el extracto real sanitizado sin confundir canales vacíos ni OL con mediciones cero', () => {
    const filas = ejemplo.filas.map((f) => f.celdas);
    const r = parsearHanwei(libroHanwei(filas));
    const excluidas = filas.filter((f) => !f[4] || f[6] === 'OL').length;
    expect(r.total).toBe(filas.length);
    expect(r.omitidas).toBe(excluidas);
    expect(r.filas).toHaveLength(filas.length - excluidas);
    expect(r.serieEnArchivo).toBe(false);
    expect(r.nota).toMatch(/canal sin gas configurado/);
    expect(r.nota).toMatch(/Alarm OL/);
    expect(r.filas.some((f) => f.valor === 15.4)).toBe(true);
    expect(r.filas.every((f) => f.equipo === 'Detector por identificar')).toBe(
      true,
    );
    expect(
      r.filas.every((f) => f.stelEquipo === null && f.twaEquipo === null),
    ).toBe(true);
  });

  it('preserva decimales con coma, negativos y unidades sin conversiones inventadas', () => {
    const r = parsearHanwei(
      libroHanwei([
        fila({ 4: 'NO2', 7: '15,4', 6: 'High' }),
        fila({ 4: 'SO2', 7: '-0,2' }),
        fila({ 4: 'LEL', 5: '%LEL', 7: '3' }),
        fila({ 4: 'O2', 5: '%vol', 7: '20.9' }),
        fila({ 4: 'NO', 5: 'ppb', 7: '10' }),
      ]),
    );
    expect(r.filas.map((f) => f.valor)).toEqual([15.4, -0.2, 3, 20.9, 0.01]);
    expect(r.filas.map((f) => f.unidad)).toEqual([
      'ppm',
      'ppm',
      '%LEL',
      '%vol',
      'ppm',
    ]);
    expect(r.nota).toMatch(/convertidas de ppb a ppm/);
    expect(r.filas[0].eventos).toEqual(['Hanwei: High']);
  });

  it.each(['High', 'Low', 'STEL', 'TWA'])(
    'Alarm %s es un estado, no un promedio calculado por el equipo',
    (alarma) => {
      const f = parsearHanwei(libroHanwei([fila({ 6: alarma })])).filas[0];
      expect(f.evento).toBe(`Hanwei: ${alarma}`);
      expect(f.stelEquipo).toBeNull();
      expect(f.twaEquipo).toBeNull();
    },
  );

  it.each(['08:69:00', '25:00:00', '12:00:60'])(
    'informa horas imposibles %s antes de llegar a PostgreSQL',
    (hora) => {
      const r = parsearHanwei(
        libroHanwei([valida, fila({ 8: `28/10/2025 ${hora}` })]),
      );
      expect(r.omitidas).toBe(1);
      expect(r.nota).toMatch(/Datos, fila 3: Date inválida/);
    },
  );

  it.each([
    '31/02/2025 08:00:00',
    '29/02/2025 08:00:00',
    '31/04/2025 08:00:00',
    '10/28/2025 08:00:00',
  ])('rechaza fecha inválida o formato no admitido: %s', (f) =>
    expect(fechaHanwei(f)).toBeNull(),
  );
  it('admite año bisiesto, ISO, serial de Excel y el calendario de 1904 sin zona horaria', () => {
    expect(fechaHanwei('29/02/2024 00:00:00')).toBe('2024-02-29T00:00:00');
    expect(fechaHanwei('2025-10-28T14:20:55')).toBe('2025-10-28T14:20:55');
    expect(fechaHanwei(25569)).toBe('1970-01-01T00:00:00');
    expect(fechaHanwei(1, true)).toBe('1904-01-02T00:00:00');
  });

  it.each([
    { 7: '' },
    { 7: 'NaN' },
    { 7: '1,2,3' },
    { 5: 'mg/m3' },
    { 5: '' },
    { 4: 'O2', 5: 'ppm' },
    { 4: 'LEL', 5: '%vol' },
  ])('omite contenido inválido y explica el motivo: %j', (cambios) => {
    const r = parsearHanwei(libroHanwei([valida, fila(cambios)]));
    expect(r.filas).toHaveLength(1);
    expect(r.omitidas).toBe(1);
    expect(r.nota).toMatch(/fila 3/);
  });

  it('no usa caracteres de control de Operator como identidad del trabajador', () => {
    const r = parsearHanwei(libroHanwei([fila({ 1: '5\u0001\u0002210000' })]));
    expect(r.filas[0].usuario).toBeNull();
    expect(r.nota).toMatch(/Operator contiene caracteres de control/);
  });
  it('rechaza columnas repetidas, ausentes, libros vacíos y contenido no Excel', () => {
    expect(() =>
      parsearHanwei(libroHanwei([valida], 'biff8', [...H, 'Gas'])),
    ).toThrow(/repetidas/);
    expect(() =>
      parsearHanwei(libroHanwei([valida.slice(0, 8)], 'biff8', H.slice(0, 8))),
    ).toThrow(/columnas/);
    expect(() => parsearHanwei(libroHanwei([]))).toThrow(
      /no contiene lecturas válidas/,
    );
    expect(() =>
      parsearHanwei(Buffer.from('Gas,Value,Date\nCO,1,2025-10-28')),
    ).toThrow(/auténtico/);
    expect(() => parsearHanwei(Buffer.from('d0cf11e0a1b11ae1', 'hex'))).toThrow(
      BadRequestException,
    );
  });
  it('no permite mezclar series válidas y ausentes porque podría asociar lecturas al equipo equivocado', () => {
    expect(() =>
      parsearHanwei(libroHanwei([valida, fila({ 0: ',' })])),
    ).toThrow(/mezcla lecturas/);
  });
  it('el hash no depende del nombre ni del formato del archivo, pero sí del detector', () => {
    const a = parsearHanwei(libroHanwei()).filas[0];
    const b = parsearHanwei(libroHanwei([valida], 'xlsx')).filas[0];
    const c = parsearHanwei(libroHanwei([fila({ 0: 'HW-002' })])).filas[0];
    expect(a.hash).toBe(b.hash);
    expect(c.hash).not.toBe(a.hash);
  });
  it('guarda y verifica el original XLS sin modificarlo, con su MIME correcto', () => {
    const buffer = libroHanwei();
    const original = prepararOriginal(buffer, 'datos.xls');
    expect(original.tipoMime).toBe('application/vnd.ms-excel');
    expect(verificarOriginal(original).equals(Buffer.from(buffer))).toBe(true);
    expect(aportesEsperados('hanwei')).toEqual(['lecturas', 'eventos']);
    expect(origenGuardado('hanwei')).toBe('hanwei');
  });
  it('la lectura integrada reconoce Hanwei sin consultar ni escribir la base', async () => {
    const db = { execute: jest.fn() };
    const importacion = new AnalisisDatosImportacion(
      db as never,
      jest.fn(),
      jest.fn(),
    );
    const r = await importacion.leerArchivo(
      libroHanwei([fila({ 0: ',' })]),
      'archivo.xls',
    );
    expect(r).toMatchObject({
      origen: 'hanwei',
      tipo: 'hanwei',
      serieEnArchivo: false,
      comprobarCadencia: true,
    });
    expect(db.execute).not.toHaveBeenCalled();
    await expect(
      importacion.leerArchivo(Buffer.from('incompleto'), 'datos.xls'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
