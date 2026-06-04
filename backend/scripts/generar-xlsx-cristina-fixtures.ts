/**
 * Genera archivos Excel de prueba fuera de public/ (no aparecen en la UI).
 * Carpeta: backend/fixtures/equipos-descarga/45678912-cristina-legon-sanchez/
 *
 * Uso: npx ts-node scripts/generar-xlsx-cristina-fixtures.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import ExcelJS from 'exceljs';

const OUT_DIR = path.join(
  __dirname,
  '..',
  'fixtures',
  'equipos-descarga',
  '45678912-cristina-legon-sanchez',
);

const LEVELS_OK = [
  63.1, 64.2, 65.8, 68.4, 71.2, 74.5, 78.1, 80.2, 81, 81.5, 82, 81.8, 81.2, 80.5, 79.8, 78.5, 77, 75.5,
  74, 72.5, 71, 69.5, 68, 66.5, 65, 64, 63.5, 63, 62.8, 62.5,
];

const LEVELS_ALERTA = [
  70, 72.5, 75, 78, 82, 86, 90, 93, 96, 98, 97, 95, 92, 90, 88, 87, 86.5, 86, 85.5, 85, 84.5, 84, 83.5, 83,
  82.5, 82, 81.5, 81, 80.5, 80,
];

type Escenario = 'ok' | 'alerta';

function filasMedicion(escenario: Escenario): (string | number)[][] {
  const esOk = escenario === 'ok';
  return [
    ['Device_Serial', 'ESN05-01'],
    ['Device_Model', 'Casella CR-162C'],
    ['Agent', 'Ruido ocupacional'],
    ['Measurement_Date', '2026-06-04'],
    ['Measurement_Start', esOk ? '08:00:00' : '07:00:00'],
    ['Measurement_End', esOk ? '16:30:00' : '15:00:00'],
    ['Unit', 'dB(A)'],
    ['Limit_Permisible', 85.0],
    [],
    ['Parameter', 'Value', 'Unit'],
    ['Lmin', esOk ? 62.4 : 68.2, 'dB(A)'],
    ['Lmax', esOk ? 82.0 : 98.4, 'dB(A)'],
    ['Lpeak', esOk ? 88.0 : 105.6, 'dB(A)'],
    ['Leq_TWA_8h', esOk ? 81.5 : 89.3, 'dB(A)'],
    ['Lex_8h', esOk ? 81.5 : 89.3, 'dB(A)'],
    [],
    ['Time_Minutes', 'Level_dBA'],
    ...(esOk ? LEVELS_OK : LEVELS_ALERTA).map((nivel, minuto) => [minuto, nivel]),
  ];
}

async function escribirXlsx(nombreArchivo: string, escenario: Escenario) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SIGMA';
  const ws = wb.addWorksheet('Medicion');
  let rowIndex = 1;
  for (const fila of filasMedicion(escenario)) {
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
  const out = path.join(OUT_DIR, nombreArchivo);
  await wb.xlsx.writeFile(out);
  console.log('✓', out);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await escribirXlsx('ESN05-01_medicion-ok.xlsx', 'ok');
  await escribirXlsx('ESN05-01_medicion-alerta-limite.xlsx', 'alerta');
  console.log('\nSubir manualmente desde:', OUT_DIR);
  console.log('Ficha en app: Cristina · ESN05-01 · Zona de carga- nivel 5');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
