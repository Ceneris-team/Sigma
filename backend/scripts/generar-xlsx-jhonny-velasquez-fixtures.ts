/**
 * Excel para carga de data — ficha existente (sin INSERT en BD).
 * JHONNY FERNANDO VELASQUEZ RAMOS · DNI 72000854 · CA-2025-01 · Zona de Carga- Nivel 4
 *
 * Uso: npx ts-node scripts/generar-xlsx-jhonny-velasquez-fixtures.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import ExcelJS from 'exceljs';

const OUT_DIR = path.join(
  __dirname,
  '..',
  'fixtures',
  'equipos-descarga',
  '72000854-jhonny-velasquez-ramos',
);

/** Serie temporal para gráfica (TWA/min/max/pico vienen del bloque Parameter). */
const LEVELS_DBA = [
  22, 24, 28, 32, 38, 45, 52, 58, 60, 55, 48, 40, 35, 30, 28, 26, 24, 22, 20, 22, 25, 30, 34, 38, 42, 45, 40,
  35, 32, 28,
];

const FILAS: (string | number)[][] = [
  ['Device_Serial', 'CA-2025-01'],
  ['Device_Model', '3M Casella Quest 2400'],
  ['Agent', 'Ruido ocupacional'],
  ['Measurement_Date', '2026-06-04'],
  ['Measurement_Start', '08:00:00'],
  ['Measurement_End', '16:30:00'],
  ['Unit', 'dB(A)'],
  ['Limit_Permisible', 13.0],
  [],
  ['Parameter', 'Value', 'Unit'],
  ['Lmin', 20.0, 'dB(A)'],
  ['Lmax', 60.0, 'dB(A)'],
  ['Lpeak', 12.0, 'dB(A)'],
  ['Leq_TWA_8h', 32.0, 'dB(A)'],
  ['Lex_8h', 32.0, 'dB(A)'],
  [],
  ['Time_Minutes', 'Level_dBA'],
  ...LEVELS_DBA.map((nivel, minuto) => [minuto, nivel]),
];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIGMA';
  const ws = wb.addWorksheet('Medicion');

  let rowIndex = 1;
  for (const fila of FILAS) {
    if (fila.length === 0) {
      rowIndex += 1;
      continue;
    }
    const row = ws.getRow(rowIndex);
    fila.forEach((cell, i) => {
      row.getCell(i + 1).value = cell;
    });
    rowIndex += 1;
  }

  ws.columns = [{ width: 18 }, { width: 14 }, { width: 10 }];

  const out = path.join(OUT_DIR, 'CA-2025-01_zona-carga-nivel-4.xlsx');
  await wb.xlsx.writeFile(out);

  console.log('✓', out);
  console.log('\nFicha en SIGMA:');
  console.log('  JHONNY FERNANDO VELASQUEZ RAMOS (72000854)');
  console.log('  Device_Serial=CA-2025-01 · Zona de Carga- Nivel 4');
  console.log('\nValores en archivo (supera límite 13):');
  console.log('  TWA 32.0 · Min 20 · Max 60 · Pico 12');
  console.log('\nSubir en /campo/carga-data → Procesar.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
