import * as ExcelJS from 'exceljs';
import {
  normalizarTexto,
  cellText,
  parseDniCelda,
  indiceColumna,
  extraerHeaders,
  parseNombresCompletos,
  parseFechaIngresoDb,
} from '../../common/excel/excel-parsing.util';

export { parseDniCelda, parseNombresCompletos, parseFechaIngresoDb };

export interface FilaPersonalExcel {
  dni: string;
  nombresCompletos: string;
  cargo: string;
  area: string;
  subArea: string;
  codSap: string;
  fechaIngreso: string;
  proyecto: string;
  turno: string;
  grupo: string;
  grupo2: string;
  guardiaSap: string;
  frente: string;
}

/** Detecta la fila de encabezados (puede no ser la primera fila del libro). */
function encontrarFilaEncabezado(rows: ExcelJS.Row[]): number {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const headers = extraerHeaders(rows[i]);
    const idxDni = indiceColumna(headers, ['dni']);
    const idxNombres = indiceColumna(headers, ['nombres completos', 'nombre completo', 'nombres']);
    if (idxDni >= 0 && idxNombres >= 0) return i;
  }
  return 0;
}

function esFilaEncabezadoRepetida(dni: string, nombresCompletos: string): boolean {
  const d = normalizarTexto(dni);
  const n = normalizarTexto(nombresCompletos);
  return d === 'dni' || n === 'nombres completos' || n === 'nombre completo';
}

function parsearHoja(sheet: ExcelJS.Worksheet): FilaPersonalExcel[] {
  const rows: ExcelJS.Row[] = [];
  sheet.eachRow((row) => rows.push(row));
  if (rows.length < 2) return [];

  const headerRowIdx = encontrarFilaEncabezado(rows);
  const headers = extraerHeaders(rows[headerRowIdx]);

  const idxDni = indiceColumna(headers, ['dni']);
  if (idxDni < 0) return [];

  const idxNombres = indiceColumna(headers, ['nombres completos', 'nombre completo', 'nombres']);
  const idxCargo = indiceColumna(headers, ['cargo actualizado', 'cargo']);
  const idxFechaIngreso = indiceColumna(headers, ['fecha ingreso', 'fecha de ingreso']);
  const idxSubArea = indiceColumna(headers, ['sub area', 'subarea']);
  let idxArea = -1;
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (h === 'area' || (h.startsWith('area') && !h.includes('sub'))) {
      idxArea = i;
      break;
    }
  }
  const idxCodSap = indiceColumna(headers, ['cod sap', 'codigo sap']);
  const idxGuardia = indiceColumna(headers, ['guardia sap', 'guardia']);
  const idxFrente = indiceColumna(headers, ['frente']);
  const idxProyecto = indiceColumna(headers, ['proyecto']);
  const idxTurno = indiceColumna(headers, ['turno']);
  const idxGrupo = indiceColumna(headers, ['grupo']);
  const idxGrupo2 = idxGrupo >= 0 ? indiceColumna(headers, ['grupo'], idxGrupo + 1) : -1;

  const filas: FilaPersonalExcel[] = [];

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const vals = rows[r].values as unknown[];
    const cells = vals.slice(1);
    const dni = parseDniCelda(cells[idxDni]);
    if (!dni || dni.length < 7) continue;

    const nombresCompletos = idxNombres >= 0 ? cellText(cells[idxNombres]) : '';
    if (esFilaEncabezadoRepetida(dni, nombresCompletos)) continue;
    if (!nombresCompletos) continue;

    const grupo = idxGrupo >= 0 ? cellText(cells[idxGrupo]) : '';
    const grupo2 = idxGrupo2 >= 0 ? cellText(cells[idxGrupo2]) : '';

    filas.push({
      dni,
      nombresCompletos,
      cargo: idxCargo >= 0 ? cellText(cells[idxCargo]) : '',
      area: idxArea >= 0 ? cellText(cells[idxArea]) : '',
      subArea: idxSubArea >= 0 ? cellText(cells[idxSubArea]) : '',
      codSap: idxCodSap >= 0 ? cellText(cells[idxCodSap]) : '',
      fechaIngreso: idxFechaIngreso >= 0 ? cellText(cells[idxFechaIngreso]) : '',
      proyecto: idxProyecto >= 0 ? cellText(cells[idxProyecto]) : '',
      turno: idxTurno >= 0 ? cellText(cells[idxTurno]) : '',
      grupo,
      grupo2,
      guardiaSap: idxGuardia >= 0 ? cellText(cells[idxGuardia]) : '',
      frente: idxFrente >= 0 ? cellText(cells[idxFrente]) : '',
    });
  }

  return filas;
}

export async function parsearExcelPersonal(buffer: Buffer | Uint8Array): Promise<FilaPersonalExcel[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(buffer) as unknown as ExcelJS.Buffer);

  if (workbook.worksheets.length === 0) {
    throw new Error('El archivo Excel no contiene hojas.');
  }

  const hojaActivos =
    workbook.getWorksheet('Activos') ??
    workbook.worksheets.find((s) => normalizarTexto(s.name).includes('activo')) ??
    workbook.worksheets[0];

  const filas = parsearHoja(hojaActivos);
  if (filas.length === 0) {
    throw new Error(
      'No se encontraron filas válidas. La hoja debe tener columnas DNI y Nombres Completos (p. ej. hoja «Activos»).',
    );
  }

  return filas;
}
