import * as path from 'path';
import ExcelJS from 'exceljs';

const LEVELS = [
  70, 72.5, 75, 78, 82, 86, 90, 93, 96, 98, 97, 95, 92, 90, 88, 87, 86.5, 86, 85.5, 85, 84.5,
  84, 83.5, 83, 82.5, 82, 81.5, 81, 80.5, 80,
];

async function main() {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIGMA';
  const ws = wb.addWorksheet('Medicion');

  const filas: (string | number)[][] = [
    ['Device_Serial', 'ESN05-01'],
    ['Device_Model', 'Casella CR-162C'],
    ['Agent', 'Ruido ocupacional'],
    ['Measurement_Date', '2026-06-01'],
    ['Measurement_Start', '07:00:00'],
    ['Measurement_End', '15:00:00'],
    ['Unit', 'dB(A)'],
    ['Limit_Permisible', 85.0],
    [],
    ['Parameter', 'Value', 'Unit'],
    ['Lmin', 68.2, 'dB(A)'],
    ['Lmax', 98.4, 'dB(A)'],
    ['Lpeak', 105.6, 'dB(A)'],
    ['Leq_TWA_8h', 89.3, 'dB(A)'],
    ['Lex_8h', 89.3, 'dB(A)'],
    [],
    ['Time_Minutes', 'Level_dBA'],
    ...LEVELS.map((nivel, minuto) => [minuto, nivel]),
  ];

  ws.getCell('A1').value =
    'Cristina Julia Legon Sanchez — supera límite (TWA 89.3 > 85 dB(A)) · ESN05-01';
  ws.mergeCells('A1:C1');
  ws.getRow(1).font = { bold: true };

  let rowIndex = 3;
  for (const fila of filas) {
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

  const out = path.join(
    __dirname,
    '..',
    '..',
    'frontend',
    'public',
    'samples',
    'datos-equipo-cristina-legon-alerta-limite.xlsx',
  );

  await wb.xlsx.writeFile(out);
  console.log('✓', out);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
