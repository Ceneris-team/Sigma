import * as ExcelJS from 'exceljs';
import {
  normalizarTexto,
  cellText,
  indiceColumna,
  extraerHeaders,
  parseNombresCompletos,
} from '../../common/excel/excel-parsing.util';

export interface FilaPersonalSapExcel {
  codSap: string;
  nombreCompletoSap: string;
  nombreColaborador: string;
  puesto: string;
  gerenciaGeneral: string;
  gerencia: string;
  superintendencia: string;
}

/**
 * Encabezados de la plantilla que se ofrece en "Descargar formato", escritos
 * como los entrega RRHH. Viven aquí, junto al parser, porque son las columnas
 * que ESTE archivo busca: si mañana cambian los patrones de `indiceColumna`,
 * la plantilla tiene que cambiar en el mismo sitio o dejaría de importarse.
 *
 * El ORDEN importa y no es decorativo: `idxGerencia` se busca a partir de la
 * posición de "GERENCIA GENERAL" (si no, "gerencia general" también contiene
 * "gerencia" y las dos columnas caerían en la misma). "GERENCIA GENERAL"
 * SIEMPRE va antes que "GERENCIA".
 *
 * Los acentos y las mayúsculas son indiferentes al importar (`normalizarTexto`
 * los quita), pero se escriben como en el archivo real para que el usuario
 * reconozca el formato.
 */
export const ENCABEZADOS_PLANTILLA_SAP = [
  'REGISTRO',
  'APELLIDOS Y NOMBRES',
  'POSICIÓN',
  'GERENCIA GENERAL',
  'GERENCIA',
  'SUPERINTENDENCIA',
] as const;

/**
 * Código SAP ("REGISTRO"): siempre un número entero en el Excel del cliente
 * (23981, 74652...). OJO: no reusar `cellText` para esta columna — su heurística
 * de fecha-serial trata cualquier número entre 30000 y 60000 como fecha de Excel,
 * y varios códigos de este listado caen justo en ese rango (34541, 41025...): se
 * habrían convertido en fechas absurdas en vez de quedarse como el código SAP.
 */
function parseCodSapCelda(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number' && Number.isFinite(v)) return String(Math.trunc(v));
  const digits = String(v).replace(/\D/g, '');
  return digits;
}

/** "RODRIGUEZ" → "Rodriguez". Una sola palabra: primera letra mayúscula, resto minúscula. */
function tituloPalabra(palabra: string): string {
  if (!palabra) return '';
  return palabra.charAt(0).toUpperCase() + palabra.slice(1).toLowerCase();
}

/**
 * "RODRIGUEZ ACOSTA, MARIA LOURDES TERESA" → "Maria Rodriguez".
 *
 * Confirmado por el cliente: del registro SAP se toma solo el primer nombre y el
 * primer apellido (no el nombre completo), y van con mayúscula inicial. Es un dato
 * de referencia (se guarda en `personal_sap.nombre_colaborador`) — no se usa para
 * autocompletar el "Nombre del colaborador" de la cadena, que ya viene bien
 * derivado del registro `personal` (DNI) existente.
 */
export function derivarNombreColaboradorSap(apellidosYNombres: string): string {
  const { nombres, apellidos } = parseNombresCompletos(apellidosYNombres);
  const primerNombre = nombres.split(/\s+/).filter(Boolean)[0] ?? '';
  const primerApellido = apellidos.split(/\s+/).filter(Boolean)[0] ?? '';
  return [tituloPalabra(primerNombre), tituloPalabra(primerApellido)].filter(Boolean).join(' ');
}

function encontrarFilaEncabezado(rows: ExcelJS.Row[]): number {
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const headers = extraerHeaders(rows[i]);
    const idxRegistro = indiceColumna(headers, ['registro']);
    const idxNombres = indiceColumna(headers, ['apellidos y nombres']);
    if (idxRegistro >= 0 && idxNombres >= 0) return i;
  }
  return 0;
}

export async function parsearExcelPersonalSap(buffer: Buffer | Uint8Array): Promise<FilaPersonalSapExcel[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(buffer) as unknown as ExcelJS.Buffer);

  if (workbook.worksheets.length === 0) {
    throw new Error('El archivo Excel no contiene hojas.');
  }
  const hoja = workbook.worksheets[0];

  const rows: ExcelJS.Row[] = [];
  hoja.eachRow((row) => rows.push(row));
  if (rows.length < 2) {
    throw new Error('El archivo no tiene filas de datos.');
  }

  const headerRowIdx = encontrarFilaEncabezado(rows);
  const headers = extraerHeaders(rows[headerRowIdx]);

  const idxRegistro = indiceColumna(headers, ['registro']);
  const idxNombres = indiceColumna(headers, ['apellidos y nombres']);
  if (idxRegistro < 0 || idxNombres < 0) {
    throw new Error(
      'No se encontraron las columnas "REGISTRO" y "APELLIDOS Y NOMBRES". Revisa que sea el listado SAP tal como lo entrega RRHH.',
    );
  }
  const idxPosicion = indiceColumna(headers, ['posicion']);
  const idxGerenciaGeneral = indiceColumna(headers, ['gerencia general']);
  const idxGerencia = indiceColumna(headers, ['gerencia'], idxGerenciaGeneral >= 0 ? idxGerenciaGeneral + 1 : 0);
  const idxSuperintendencia = indiceColumna(headers, ['superintendencia']);

  const filas: FilaPersonalSapExcel[] = [];
  for (let r = headerRowIdx + 1; r < rows.length; r++) {
    const vals = rows[r].values as unknown[];
    const cells = vals.slice(1);

    const codSap = parseCodSapCelda(cells[idxRegistro]);
    if (!codSap) continue;

    const nombreCompletoSap = cellText(cells[idxNombres]);
    if (!nombreCompletoSap || normalizarTexto(nombreCompletoSap) === 'apellidos y nombres') continue;

    filas.push({
      codSap,
      nombreCompletoSap,
      nombreColaborador: derivarNombreColaboradorSap(nombreCompletoSap),
      puesto: idxPosicion >= 0 ? cellText(cells[idxPosicion]) : '',
      gerenciaGeneral: idxGerenciaGeneral >= 0 ? cellText(cells[idxGerenciaGeneral]) : '',
      gerencia: idxGerencia >= 0 ? cellText(cells[idxGerencia]) : '',
      superintendencia: idxSuperintendencia >= 0 ? cellText(cells[idxSuperintendencia]) : '',
    });
  }

  if (filas.length === 0) {
    throw new Error('No se encontraron filas válidas con código SAP y apellidos y nombres.');
  }
  return filas;
}
