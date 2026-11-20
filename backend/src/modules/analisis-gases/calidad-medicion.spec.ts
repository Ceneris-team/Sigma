import { BadRequestException, ConflictException } from '@nestjs/common';
import { config } from 'dotenv';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import * as ExcelJS from 'exceljs';
import { AnalisisDatosService, cteIntervalos, sqlExposicion } from './analisis-datos.service';
import { cadenciaHabitual, evaluarCalidad, politicaCalidad, revisarCadencia, stelConfiable, twaConfiable } from './calidad-medicion';
import { DetectoresImportacion } from './importacion/detectores-importacion';
import { ImportacionGasesService } from './importacion/importacion.service';

function archivoCsv(paso = 10) {
  const filas = Array.from({ length: 4 }, (_, i) => `23/10/2026 06:${String(i * paso).padStart(2, '0')}:00,1`);
  return { nombreArchivo: 'detector.csv', buffer: Buffer.from(['Time,SO2 (ppm)', ...filas].join('\n')) };
}

describe('HU-14 · política de cobertura y cadencia', () => {
  it('usa una hora y cinco minutos por defecto y admite configuración', () => {
    expect(politicaCalidad({})).toEqual({ intervaloMin: 60, cadenciaMaxMin: 5 });
    expect(politicaCalidad({ GAS_INTERVALO_INDICADOR_MIN: '30', GAS_CADENCIA_MAX_MIN: '10' }))
      .toEqual({ intervaloMin: 30, cadenciaMaxMin: 10 });
    expect(politicaCalidad({ GAS_INTERVALO_INDICADOR_MIN: '-1', GAS_CADENCIA_MAX_MIN: 'NaN' }))
      .toEqual({ intervaloMin: 60, cadenciaMaxMin: 5 });
  });

  it.each([0, 1, 15, 59.99])('no habilita indicadores con %s minutos medidos', (minutos) => {
    const c = evaluarCalidad(minutos, minutos, 5, politicaCalidad({}));
    expect(c.indicadoresDisponibles).toBe(false);
    expect(c.motivos[0]).toMatch(/Indicadores no disponibles/);
    expect(c.motivos[0]).toMatch(/60 min medidos/);
  });

  it('no confunde un rango largo interrumpido con tiempo realmente medido', () => {
    expect(evaluarCalidad(720, 30, 5).indicadoresDisponibles).toBe(false);
    expect(evaluarCalidad(60, 60, 5).indicadoresDisponibles).toBe(true);
  });

  it('declara insuficiente la cadencia de 10 min y explica el motivo', () => {
    const c = evaluarCalidad(120, 60, 10);
    expect(c.cadenciaAdecuada).toBe(false);
    expect(c.motivos.join(' ')).toMatch(/una lectura cada 10 min/);
    expect(c.motivos.join(' ')).toMatch(/eventos cortos/);
  });

  it('no considera suficiente una cadencia desconocida', () => {
    expect(evaluarCalidad(0, 0, null).cadenciaAdecuada).toBe(false);
    expect(cadenciaHabitual([])).toBeNull();
  });

  it('las ráfagas de segundos no ocultan la cadencia lenta habitual', () => {
    expect(cadenciaHabitual([1 / 6, 1 / 6, 1 / 6, 10, 10])).toBe(10);
    expect(cadenciaHabitual([1 / 6, 1 / 6])).toBeCloseTo(1 / 6);
  });

  it.each([[9.99, false], [10, true], [15, true]] as const)('STEL con %s min: confiable=%s', (min, esperado) => {
    expect(stelConfiable(min)).toBe(esperado);
  });
  it.each([[359.99, false], [360, true], [720, true]] as const)('TWA con %s min: confiable=%s', (min, esperado) => {
    expect(twaConfiable(min)).toBe(esperado);
  });

  it('no cuenta duplicados ni el silencio entre dos jornadas como cadencia', () => {
    const filas = ['2026-10-23 06:00:00', '2026-10-23 06:00:00', '2026-10-23 06:05:00',
      '2026-10-24 06:00:00', '2026-10-24 06:05:00'].map((fechaLocal) => ({ equipo: 'A', gas: 'SO2', fechaLocal, esPrueba: false }));
    expect(revisarCadencia([{ nombreArchivo: 'archivo', filas }]).requiereConfirmacion).toBe(false);
  });
});

describe('HU-14 · revisión de importación sin escrituras', () => {
  it('previsualiza la cadencia lenta sin acceder a la base', async () => {
    const servicio = new AnalisisDatosService(null as never);
    const revision = await servicio.previsualizarLote([archivoCsv()]);
    expect(revision.requiereConfirmacion).toBe(true);
    expect(revision.advertencias[0]).toMatchObject({ gas: 'SO2', cadenciaMin: 10, cadenciaMaxMin: 5 });
  });

  it('sin confirmación rechaza la importación individual y el lote antes de guardar', async () => {
    const servicio = new AnalisisDatosService(null as never);
    const archivo = archivoCsv();
    await expect(servicio.importarLote([archivo], null)).rejects.toBeInstanceOf(ConflictException);
    await expect(servicio.importar(archivo.buffer, archivo.nombreArchivo, null)).rejects.toBeInstanceOf(ConflictException);
  });

  it('tras confirmar continúa hacia el guardado del mismo archivo', async () => {
    const catalogo = jest.spyOn(DetectoresImportacion.prototype, 'catalogo').mockResolvedValueOnce([
      { id: '11111111-1111-4111-8111-111111111111', numeroSerie: 'CW-CADENCIA', marca: 'Crowcon', activo: true, nombreModelo: null },
    ]);
    const servicio = new AnalisisDatosService(null as never);
    // HT-09: guardar, las series y la cobertura viven en el servicio de importación.
    const guardar = jest.spyOn(ImportacionGasesService.prototype, 'guardarArchivo')
      .mockResolvedValue({ importacion: { tipoExport: 'crowcon' }, nota: null, alertas: [], limitesEquipo: [] } as never);
    jest.spyOn(servicio, 'programaId').mockResolvedValue('programa');
    const series = jest.spyOn(ImportacionGasesService.prototype, 'seriesDisponibles').mockResolvedValue([]);
    const cobertura = jest.spyOn(ImportacionGasesService.prototype, 'cobertura').mockResolvedValue({ origen: 'crowcon', cubierto: [], falta: [], jornadasIncompletas: [] } as never);
    await servicio.importarLote([archivoCsv()], null, true, [
      { clave: 'archivo:0', equipoId: '11111111-1111-4111-8111-111111111111' },
    ]);
    expect(guardar).toHaveBeenCalledTimes(1);
    for (const espia of [catalogo, guardar, series, cobertura]) espia.mockRestore();
  });

  it('un archivo con cadencia de 5 min no requiere confirmación adicional', async () => {
    expect((await new AnalisisDatosService(null as never).previsualizarLote([archivoCsv(5)])).requiereConfirmacion).toBe(false);
  });

  it('conserva el rechazo de juegos incompletos de Blackline', async () => {
    const wb = new ExcelJS.Workbook();
    const hoja = wb.addWorksheet('STEL');
    hoja.addRow(['Sensor Type', 'Date/Time', 'Device ID', 'Sensor Reading', 'Units']);
    hoja.addRow(['SO2', '2026-10-23 06:00:00', 'A', 1, 'ppm']);
    const archivo = { nombreArchivo: 'STEL.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
    await expect(new AnalisisDatosService(null as never).previsualizarLote([archivo])).rejects.toBeInstanceOf(BadRequestException);
  });
});

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local = url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;

describeSql('HU-14 · tiempos y cortes calculados por PostgreSQL', () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;
  beforeAll(() => { pool = new Pool({ connectionString: url, connectionTimeoutMillis: 5000 }); db = drizzle(pool); });
  afterAll(async () => { await pool.end(); });

  async function medir(minutos: number, paso: number, corte = false) {
    const filas = sql`SELECT ('2026-10-23 06:00:00'::timestamp + n * interval '1 minute') AS t, 1.0 AS valor
      FROM generate_series(0, ${minutos}::int, ${paso}::int) AS n
      WHERE NOT ${corte} OR n < 15 OR n > 100`;
    const resultado = await db.execute(sqlExposicion(cteIntervalos(filas)));
    return resultado.rows[0] as Record<string, number>;
  }

  it('el turno completo alcanza 6 h medidas; no se agrega tiempo después de la última lectura', async () => {
    const r = await medir(360, 5);
    expect(r.cobertura_medida_min).toBe(360);
    expect(r.cadencia_min).toBe(5);
    expect(twaConfiable(r.twa_cobertura)).toBe(true);
    expect(evaluarCalidad(r.periodo_min, r.cobertura_medida_min, r.cadencia_min).indicadoresDisponibles).toBe(true);
  });

  it('un registro menor de una hora no habilita los indicadores', async () => {
    const r = await medir(55, 5);
    expect(r.cobertura_medida_min).toBe(55);
    expect(evaluarCalidad(r.periodo_min, r.cobertura_medida_min, r.cadencia_min).indicadoresDisponibles).toBe(false);
  });

  it('no rellena una interrupción larga como si fuera exposición medida', async () => {
    const r = await medir(120, 5, true);
    expect(r.periodo_min).toBe(120);
    expect(r.cobertura_medida_min).toBeLessThan(60);
    expect(evaluarCalidad(r.periodo_min, r.cobertura_medida_min, r.cadencia_min).indicadoresDisponibles).toBe(false);
  });

  it('detecta el intervalo de 10 min sin confundirlo con la malla de 5 min', async () => {
    const r = await medir(120, 10);
    expect(r.cadencia_min).toBe(10);
    expect(r.cobertura_medida_min).toBe(60);
    expect(evaluarCalidad(r.periodo_min, r.cobertura_medida_min, r.cadencia_min).cadenciaAdecuada).toBe(false);
  });
});
