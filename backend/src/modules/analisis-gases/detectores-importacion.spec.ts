import { BadRequestException, ConflictException } from '@nestjs/common';
import { DetectoresImportacion, leerEleccionesDetectores, type ArchivoDetector, type DetectorCatalogo } from './importacion/detectores-importacion';
import { AnalisisDatosService } from './analisis-datos.service';
import { ImportacionGasesService } from './importacion/importacion.service';

const crowcon: DetectorCatalogo = { id: '11111111-1111-4111-8111-111111111111', numeroSerie: 'CW-001',
  marca: 'Crowcon', nombreModelo: 'Gas-Pro', activo: true };
const blackline: DetectorCatalogo = { ...crowcon, id: '22222222-2222-4222-8222-222222222222', numeroSerie: '3571044063', marca: 'Blackline' };
const csv = (nombreArchivo = 'turno.csv'): ArchivoDetector => ({ nombreArchivo, leido: { origen: 'crowcon', filas: [{ equipo: 'Detector por identificar' }] } });
const excel = (numeroSerie = blackline.numeroSerie, nombreArchivo = 'STEL.xlsx'): ArchivoDetector =>
  ({ nombreArchivo, leido: { origen: 'blackline', filas: [{ equipo: numeroSerie }] } });

describe('HU-03 · identificación antes de importar', () => {
  let detectores: DetectoresImportacion;
  beforeEach(() => {
    detectores = new DetectoresImportacion(null as never);
    jest.spyOn(detectores, 'catalogo').mockResolvedValue([crowcon, blackline]);
  });
  afterEach(() => jest.restoreAllMocks());

  it('Crowcon pide un detector por archivo; no usa el nombre como identidad', async () => {
    const revision = await detectores.revisar([csv('a.csv'), csv('b.csv')]);
    expect(revision.pendientes.map((p) => p.clave)).toEqual(['archivo:0', 'archivo:1']);
    await expect(detectores.planificar([csv()], [])).rejects.toBeInstanceOf(ConflictException);
  });
  it('permite asociar varios archivos Crowcon al mismo detector del catálogo', async () => {
    const plan = await detectores.planificar([csv('a.csv'), csv('b.csv')], [
      { clave: 'archivo:0', equipoId: crowcon.id }, { clave: 'archivo:1', equipoId: crowcon.id }]);
    expect(plan.map((p) => p.numeroSerie)).toEqual(['CW-001', 'CW-001']);
    expect(plan.every((p) => p.nuevo === null)).toBe(true);
  });
  it('Blackline conocido se identifica sin selección adicional', async () => {
    expect((await detectores.revisar([excel()])).pendientes).toEqual([]);
    expect((await detectores.planificar([excel()], []))[0]).toMatchObject({ numeroSerie: blackline.numeroSerie, nuevo: null });
  });
  it('un Blackline desconocido se ofrece una sola vez aunque llegue en tres exports', async () => {
    const archivos = [excel('NUE-VO', 'a.xlsx'), excel('NUE VO', 'b.xlsx'), excel('NUEVO', 'c.xlsx')];
    expect((await detectores.revisar(archivos)).pendientes).toEqual([
      { clave: 'blackline:NUE-VO', origen: 'blackline', numeroSerie: 'NUE-VO', archivos: ['a.xlsx', 'b.xlsx', 'c.xlsx'] }]);
    await expect(detectores.planificar(archivos, [])).rejects.toBeInstanceOf(ConflictException);
    const plan = await detectores.planificar(archivos, [{ clave: 'blackline:NUE-VO', registrar: true }]);
    expect(plan).toHaveLength(3);
    expect(plan.every((p) => p.nuevo?.numeroSerie === 'NUE-VO')).toBe(true);
  });
  it('conserva separados varios detectores dentro de un export Blackline', async () => {
    const archivo = excel();
    archivo.leido!.filas.push({ equipo: 'NUEVO' });
    const plan = await detectores.planificar([archivo], [{ clave: 'blackline:NUEVO', registrar: true }]);
    expect(plan.map((p) => p.numeroSerie)).toEqual([blackline.numeroSerie, 'NUEVO']);
  });
  it('reutiliza la serie canónica aunque se escriba con otra capitalización', async () => {
    const plan = await detectores.planificar([csv()], [{ clave: 'archivo:0', numeroSerie: ' cw-001 ', registrar: true }]);
    expect(plan[0]).toMatchObject({ numeroSerie: 'CW-001', nuevo: null });
  });
  it('unifica una serie nueva repetida entre archivos sin duplicar equipos', async () => {
    const plan = await detectores.planificar([csv('a.csv'), csv('b.csv')], [
      { clave: 'archivo:0', numeroSerie: 'Nuevo', registrar: true },
      { clave: 'archivo:1', numeroSerie: 'nuevo', registrar: true }]);
    expect(plan.map((p) => p.numeroSerie)).toEqual(['Nuevo', 'Nuevo']);
  });
  it.each([
    [{ clave: 'archivo:0', equipoId: blackline.id }],
    [{ clave: 'archivo:0', equipoId: 'equipo-de-otro-espacio' }],
    [{ clave: 'archivo:9', equipoId: crowcon.id }],
    [{ clave: 'archivo:0', equipoId: crowcon.id }, { clave: 'archivo:0', equipoId: crowcon.id }],
    [{ clave: 'archivo:0', numeroSerie: ' ', registrar: true }],
    [{ clave: 'archivo:0', numeroSerie: 'A'.repeat(61), registrar: true }],
    [{ clave: 'archivo:0', numeroSerie: 'A\nB', registrar: true }],
  ])('rechaza selecciones incompatibles, ajenas o inválidas (%j)', async (...elecciones) => {
    await expect(detectores.planificar([csv()], elecciones)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('rechaza un equipo inactivo aunque el cliente envíe directamente su UUID', async () => {
    jest.mocked(detectores.catalogo).mockResolvedValue([{ ...crowcon, activo: false }]);
    await expect(detectores.planificar([csv()], [{ clave: 'archivo:0', equipoId: crowcon.id }])).rejects.toBeInstanceOf(BadRequestException);
  });
  it('impide reemplazar el Device ID de Blackline', async () => {
    await expect(detectores.planificar([excel()], [{ clave: `blackline:${blackline.numeroSerie}`, numeroSerie: 'OTRO' }]))
      .rejects.toBeInstanceOf(BadRequestException);
  });
  it('exige completar todo el lote antes de permitir guardar', async () => {
    await expect(detectores.planificar([csv('a.csv'), csv('b.csv')], [{ clave: 'archivo:0', equipoId: crowcon.id }]))
      .rejects.toBeInstanceOf(ConflictException);
  });
});

describe('HU-03 · contrato multipart', () => {
  it('acepta elecciones explícitas y permite Blackline automático sin elecciones', () => {
    expect(leerEleccionesDetectores(undefined)).toEqual([]);
    expect(leerEleccionesDetectores('[{"clave":"archivo:0","numeroSerie":"CW-2","registrar":true}]'))
      .toEqual([{ clave: 'archivo:0', numeroSerie: 'CW-2', registrar: true }]);
  });
  it.each(['{', '{}', 'null', '[null]', '[{"clave":"archivo:0","registrar":"true"}]',
    '[{"clave":"archivo:0","equipoId":"no-es-uuid"}]', '[{"clave":"archivo:0","programaId":"ajeno"}]'])
    ('rechaza payload inválido: %s', (valor) => expect(() => leerEleccionesDetectores(valor)).toThrow(BadRequestException));
});

describe('HU-03 · identidad y hash de las lecturas Crowcon', () => {
  afterEach(() => jest.restoreAllMocks());
  it('cambiar el nombre del CSV conserva equipo y hash, cambiar el detector los distingue', async () => {
    jest.spyOn(DetectoresImportacion.prototype, 'catalogo').mockResolvedValue([crowcon, { ...crowcon, id: blackline.id, numeroSerie: 'CW-002' }]);
    const servicio = new AnalisisDatosService(null as never);
    const guardadas: Array<Array<{ equipo: string; hash: string }>> = [];
    // HT-09: guardar vive en el servicio de importación.
    jest.spyOn(ImportacionGasesService.prototype, 'guardarArchivo')
      .mockImplementation(async (_programa, leido) => { guardadas.push(leido.filas); return {} as never; });
    const buffer = Buffer.from('Time,SO2 (ppm)\n23/10/2026 06:00:00,1\n23/10/2026 06:01:00,2');
    await servicio.importar(buffer, 'lunes.csv', null, false, [{ clave: 'archivo:0', equipoId: crowcon.id }]);
    await servicio.importar(buffer, 'renombrado.csv', null, false, [{ clave: 'archivo:0', equipoId: crowcon.id }]);
    await servicio.importar(buffer, 'lunes.csv', null, false, [{ clave: 'archivo:0', equipoId: blackline.id }]);
    expect(guardadas[0]).toEqual(guardadas[1]);
    expect(guardadas[0][0].equipo).toBe('CW-001');
    expect(guardadas[2][0].equipo).toBe('CW-002');
    expect(guardadas[0][0].hash).not.toBe(guardadas[2][0].hash);
  });
});
