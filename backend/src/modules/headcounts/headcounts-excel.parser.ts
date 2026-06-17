import * as ExcelJS from 'exceljs';
import {
  normalizarTexto,
  cellText,
  parseDniCelda,
  indiceColumna,
  extraerHeaders,
} from '../../common/excel/excel-parsing.util';

export interface FilaHeadcountExcel {
  dni: string;
  codSap: string;
  nombresCompletos: string;
  cargo: string;
  area: string;
  subArea: string;
  contrato: string;
  frente: string;
  guardiaSap: string;
  turno: string;
  grupo: string;
  grupo2: string;
  fechaIngreso: string;
  procedencia: string;
  distrito: string;
}

/** Código SAP desde celda Excel (número o texto, sin el padding a 8 dígitos de un DNI). */
function parseCodSapCelda(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && Number.isFinite(v)) {
    return String(Math.trunc(v));
  }
  return cellText(v).trim();
}

/** Detecta la fila de encabezados (puede no ser la primera fila del libro). */
function encontrarFilaEncabezado(rows: ExcelJS.Row[]): number {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const headers = extraerHeaders(rows[i]);
    const idxDni = indiceColumna(headers, ['dni']);
    const idxNombres = indiceColumna(headers, [
      'apellidos y nombres',
      'nombres completos',
      'nombre completo',
      'nombres',
    ]);
    if (idxDni >= 0 && idxNombres >= 0) return i;
  }
  return 0;
}

function esFilaEncabezadoRepetida(dni: string, nombresCompletos: string): boolean {
  const d = normalizarTexto(dni);
  const n = normalizarTexto(nombresCompletos);
  return d === 'dni' || n === 'apellidos y nombres' || n === 'nombres completos' || n === 'nombre completo';
}

/** Índice de la columna "SAP" (formatos 1/2) o "COD SAP"/"CÓDIGO SAP" (formato 3). */
function indiceColumnaSap(headers: string[]): number {
  const idxCodSap = indiceColumna(headers, ['cod sap', 'codigo sap']);
  if (idxCodSap >= 0) return idxCodSap;
  return headers.findIndex((h) => h === 'sap');
}

function parsearHoja(sheet: ExcelJS.Worksheet): FilaHeadcountExcel[] {
  const rows: ExcelJS.Row[] = [];
  sheet.eachRow((row) => rows.push(row));
  if (rows.length < 2) return [];

  const headerRowIdx = encontrarFilaEncabezado(rows);
  const headers = extraerHeaders(rows[headerRowIdx]);

  const idxDni = indiceColumna(headers, ['dni']);
  const idxNombres = indiceColumna(headers, [
    'apellidos y nombres',
    'nombres completos',
    'nombre completo',
    'nombres',
  ]);
  if (idxDni < 0 && idxNombres < 0) return [];

  const idxCodSap = indiceColumnaSap(headers);
  const idxCargo = indiceColumna(headers, ['cargo actualizado', 'cargo sap', 'cargo']);
  const idxFechaIngreso = indiceColumna(headers, [
    'fecha de ingreso',
    'fecha ingreso',
    'fec. ing',
    'fec ing',
  ]);
  const idxSubArea = indiceColumna(headers, ['sub area', 'subarea']);
  let idxArea = -1;
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (h === 'area' || (h.startsWith('area') && !h.includes('sub'))) {
      idxArea = i;
      break;
    }
  }
  const idxContrato = indiceColumna(headers, ['proyecto']);
  const idxGuardia = indiceColumna(headers, ['guardia sap', 'guardia']);
  const idxFrente = indiceColumna(headers, ['frente']);
  const idxTurno = indiceColumna(headers, ['turno']);
  const idxGrupo = indiceColumna(headers, ['grupo']);
  const idxGrupo2 = idxGrupo >= 0 ? indiceColumna(headers, ['grupo'], idxGrupo + 1) : -1;
  const idxProcedencia = indiceColumna(headers, ['procedencia']);
  const idxDistrito = indiceColumna(headers, ['distrito']);

  const filas: FilaHeadcountExcel[] = [];

  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const vals = rows[r].values as unknown[];
    const cells = vals.slice(1);

    const dni = idxDni >= 0 ? parseDniCelda(cells[idxDni]) : '';
    const dniValido = dni.length >= 7 && dni.length <= 8 ? dni : '';
    const codSap = idxCodSap >= 0 ? parseCodSapCelda(cells[idxCodSap]) : '';
    const nombresCompletos = idxNombres >= 0 ? cellText(cells[idxNombres]) : '';

    if (esFilaEncabezadoRepetida(dni, nombresCompletos)) continue;
    if (!nombresCompletos) continue;
    if (!dniValido && !codSap) continue;

    const grupo = idxGrupo >= 0 ? cellText(cells[idxGrupo]) : '';
    const grupo2 = idxGrupo2 >= 0 ? cellText(cells[idxGrupo2]) : '';

    filas.push({
      dni: dniValido,
      codSap,
      nombresCompletos,
      cargo: idxCargo >= 0 ? cellText(cells[idxCargo]) : '',
      area: idxArea >= 0 ? cellText(cells[idxArea]) : '',
      subArea: idxSubArea >= 0 ? cellText(cells[idxSubArea]) : '',
      contrato: idxContrato >= 0 ? cellText(cells[idxContrato]) : '',
      frente: idxFrente >= 0 ? cellText(cells[idxFrente]) : '',
      guardiaSap: idxGuardia >= 0 ? cellText(cells[idxGuardia]) : '',
      turno: idxTurno >= 0 ? cellText(cells[idxTurno]) : '',
      grupo,
      grupo2,
      fechaIngreso: idxFechaIngreso >= 0 ? cellText(cells[idxFechaIngreso]) : '',
      procedencia: idxProcedencia >= 0 ? cellText(cells[idxProcedencia]) : '',
      distrito: idxDistrito >= 0 ? cellText(cells[idxDistrito]) : '',
    });
  }

  return filas;
}

export interface VistaPreviaExcel {
  headers: string[];
  rows: string[][];
}

/** Localiza la hoja "Activos" (o equivalente) de un Excel ya cargado. */
function hojaActivosDe(workbook: ExcelJS.Workbook): ExcelJS.Worksheet {
  if (workbook.worksheets.length === 0) {
    throw new Error('El archivo Excel no contiene hojas.');
  }
  return (
    workbook.getWorksheet('Activos') ??
    workbook.worksheets.find((s) => normalizarTexto(s.name).includes('activo')) ??
    workbook.worksheets[0]
  );
}

/**
 * Lee la hoja "Activos" tal cual está en el archivo: encabezados y filas en el
 * orden original, sin normalizar ni mapear columnas, para previsualización.
 */
export async function leerVistaPreviaExcel(buffer: Buffer | Uint8Array): Promise<VistaPreviaExcel> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(buffer) as unknown as ExcelJS.Buffer);

  const hoja = hojaActivosDe(workbook);

  const rows: ExcelJS.Row[] = [];
  hoja.eachRow((row) => rows.push(row));
  if (rows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headerRowIdx = encontrarFilaEncabezado(rows);
  const headerVals = rows[headerRowIdx].values as unknown[];
  const headers = headerVals.slice(1).map((c) => cellText(c));

  const dataRows: string[][] = [];
  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const vals = rows[r].values as unknown[];
    const cells = vals.slice(1);
    const fila: string[] = [];
    for (let i = 0; i < headers.length; i++) {
      fila.push(cellText(cells[i]));
    }
    dataRows.push(fila);
  }

  return { headers, rows: dataRows };
}

export async function parsearExcelHeadcounts(buffer: Buffer | Uint8Array): Promise<FilaHeadcountExcel[]> {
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
      'No se encontraron filas válidas. La hoja debe tener columnas DNI/SAP y Apellidos y Nombres (p. ej. hoja «Activos»).',
    );
  }

  return filas;
}
