import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { consolidar, extraerIdentidad, fecha, preparar } from './preparar-equipos-san-martin.mjs';
const require = createRequire(import.meta.url);
const ExcelJS = require('exceljs');

test('La corrección de fecha autorizada es explícita y otras fechas inválidas no se inventan', () => {
  assert.equal(fecha('27-07-207', '99972').valor, '2027-07-27');
  assert.equal(fecha('27-07-207', 'otra').valor, '');
  assert.equal(fecha('402/2027', '6652').valor, '');
  assert.equal(fecha('31/02/2027', 'otra').valor, '');
  assert.equal(fecha(new Date('2027-03-19T00:00:00Z'), 'otra').valor, '2027-03-19');
});

test('Separar modelo solo en dosímetros, preservando una barra que es parte de la serie Crowcon', () => {
  assert.deepEqual(extraerIdentidad('Dosimetros', '21758/703+', 'B12118', '').serie, '21758');
  assert.equal(extraerIdentidad('Dosimetros', '21758/703+', 'B12118', '').modelo, '703+');
  assert.equal(extraerIdentidad('Equipo de medicion de COVs', 'W403877/01-001', 'GAS-PRO-PID', '').serie, 'W403877/01-001');
});

test('Los sensores son equipos distintos por su propia serie, no por la palabra Sensores', () => {
  const a = extraerIdentidad('Vibrómetro', 'Sensores', 'HVM 200', 'Acelerometro mano brazo SEN041F P385557');
  const b = extraerIdentidad('Vibrómetro', 'Sensores', 'HVM 200', 'Acelerometro cuerpo completo SEN027 S/N P388612');
  assert.equal(a.serie, 'P385557'); assert.equal(b.serie, 'P388612');
  assert.equal(a.modelo, 'SEN041F'); assert.equal(b.modelo, 'SEN027');
  assert.notEqual(a.tipo, b.tipo);
});

test('Consolidar repeticiones con prioridad 2026, dejando diferencias documentadas', () => {
  const r = (serie, prioridad, modelo, marca = 'Larson Davis') => ({ serie, prioridad, modelo, marca, tipo: 'Dosímetro de ruido', hoja: `hoja${prioridad}`, fila: 5 });
  const { equipos, conflictos } = consolidar([r('21609', 2, '706RC'), r('21609', 0, '703+'), r('A.066795', 0, '407026'), r('A.056738', 0, '407026')]);
  assert.equal(equipos.length, 3);
  assert.equal(equipos[0].modelo, '703+');
  assert.equal(equipos[0].fuentes.length, 2);
  assert.equal(conflictos.length, 1);
});

test('El libro preserva los pendientes, la deduplicación y todas las filas de las tres hojas', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sigma-conversion-test-'));
  try {
    const libro = new ExcelJS.Workbook();
    for (const name of ['SMCG-2026', 'EQUIPOS POR CAMBIO TECNOLOGICO', 'codigos']) libro.addWorksheet(name);
    const s = libro.getWorksheet('SMCG-2026');
    Object.entries({ 7: 'Dosimetros', 8: 'Larson Davis', 9: 'B12118', 10: '21758/703+', 13: '2027-03-19' }).forEach(([n, v]) => { s.getCell(4, +n).value = v; });
    const h = libro.getWorksheet('EQUIPOS POR CAMBIO TECNOLOGICO');
    Object.entries({ 4: 'DOSIMETRO DE RUIDO', 5: 'LARSON DAVIS', 6: '703+', 7: '21758' }).forEach(([n, v]) => { h.getCell(3, +n).value = v; });
    const c = libro.getWorksheet('codigos'); c.getCell(4, 3).value = 'Maleta sin serie';
    const entrada = path.join(dir, 'fuente.xlsx'); await libro.xlsx.writeFile(entrada);
    const resultado = await preparar(entrada, dir);
    assert.equal(resultado.resumen.registrosOrigen, 3);
    assert.equal(resultado.resumen.equiposUnicos, 1);
    assert.equal(resultado.resumen.filasDuplicadasConsolidadas, 1);
    assert.equal(resultado.resumen.filasPendientes, 1);
    const salida = new ExcelJS.Workbook(); await salida.xlsx.readFile(resultado.archivo);
    assert.equal(salida.worksheets[0].name, 'Equipos');
    assert.equal(salida.worksheets[0].getCell('A2').value, '21758');
    assert.equal(salida.worksheets[0].getCell('E2').value, 'sin_certificado');
    assert.equal(salida.getWorksheet('Trazabilidad').rowCount, 4);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('La carga completa incluye históricos y accesorios sin serie, separando muestras que no son equipos', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sigma-completo-test-'));
  try {
    const libro = new ExcelJS.Workbook();
    const actual = libro.addWorksheet('SMCG-2026');
    actual.getCell(4, 7).value = 'Dosimetros'; actual.getCell(4, 10).value = '001/703+';
    const historico = libro.addWorksheet('EQUIPOS POR CAMBIO TECNOLOGICO');
    historico.getCell(30, 4).value = 'EQUIPO';
    historico.getCell(31, 4).value = 'DOSIMETRO DE RUIDO'; historico.getCell(31, 7).value = '12638';
    historico.getCell(31, 16).value = 'Derivado a CV monitoreo';
    const c = libro.addWorksheet('codigos');
    c.getCell(42, 3).value = 'Morral SKC para bombas'; c.getCell(44, 3).value = 'Maletas';
    c.getCell(52, 3).value = 'Echerichia coli'; c.getCell(52, 12).value = 'ESCH-COLI';
    const entrada = path.join(dir, 'fuente.xlsx'); await libro.xlsx.writeFile(entrada);
    const { archivo, resumen } = await preparar(entrada, dir, { incluirHistoricos: true, incluirSinSerie: true });
    assert.equal(resumen.registrosOrigen, 5); assert.equal(resumen.equiposUnicos, 4);
    assert.equal(resumen.equiposPendientes, 0); assert.equal(resumen.muestrasSeparadas, 1);
    assert.deepEqual(resumen.series, ['001', '12638', 'SM-CODIGOS-0042', 'SM-CODIGOS-0044']);
    const salida = new ExcelJS.Workbook(); await salida.xlsx.readFile(archivo);
    assert.equal(salida.worksheets[0].getCell('A2').value, '001');
    assert(salida.worksheets[0].getRows(2, 4).every(r => r.getCell(10).value === 'SM'));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
