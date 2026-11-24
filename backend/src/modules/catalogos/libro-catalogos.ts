import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';

export const LIMITE_EXCEL_CATALOGO = 5 * 1024 * 1024;

export async function exportarFilas(
  hoja: string,
  encabezados: string[],
  filas: (string | number | boolean | null | undefined)[][],
): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  const sheet = libro.addWorksheet(hoja, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.addRow(encabezados).font = { bold: true };
  for (const fila of filas) sheet.addRow(fila);
  sheet.columns.forEach((columna, i) => { columna.width = Math.max(19, encabezados[i].length + 4); });
  return Buffer.from(await libro.xlsx.writeBuffer());
}

export async function leerFilas(
  buffer: Buffer, hoja: string, requeridos: string[], permitidos: string[], limite: number,
): Promise<{ numero: number; datos: Record<string, string> }[]> {
  if (!buffer.length || buffer.length > LIMITE_EXCEL_CATALOGO) {
    throw new BadRequestException('El archivo Excel debe pesar como máximo 5 MB.');
  }
  const libro = new ExcelJS.Workbook();
  try {
    await libro.xlsx.load(new Uint8Array(buffer).buffer);
  } catch {
    throw new BadRequestException('Selecciona un archivo Excel .xlsx válido.');
  }
  const sheet = libro.getWorksheet(hoja) ?? libro.worksheets[0];
  if (!sheet || sheet.rowCount > limite + 1) {
    throw new BadRequestException(`El Excel debe contener hasta ${limite} registros.`);
  }
  const columnas = new Map<string, number>();
  sheet.getRow(1).eachCell((celda, indice) => {
    const nombre = celda.text.trim().toLowerCase();
    if (!permitidos.includes(nombre)) throw new BadRequestException('El Excel contiene una columna desconocida.');
    if (columnas.has(nombre)) throw new BadRequestException(`La columna «${nombre}» está repetida.`);
    columnas.set(nombre, indice);
  });
  if (requeridos.some((c) => !columnas.has(c))) {
    throw new BadRequestException(`Incluye las columnas ${requeridos.join(', ')}.`);
  }
  const filas: { numero: number; datos: Record<string, string> }[] = [];
  for (let numero = 2; numero <= sheet.rowCount; numero++) {
    const fila = sheet.getRow(numero);
    const datos = Object.fromEntries([...columnas].map(([nombre, indice]) => {
      const celda = fila.getCell(indice);
      if (celda.type === ExcelJS.ValueType.Formula) throw new BadRequestException(`Usa valores sin fórmulas en la fila ${numero}.`);
      return [nombre, celda.text.trim()];
    }));
    if (Object.values(datos).some(Boolean)) filas.push({ numero, datos });
  }
  return filas;
}

export function leerEstadoExcel(valor?: string): boolean | undefined {
  if (!valor) return undefined;
  const estado = valor.toLowerCase();
  if (['sí', 'si', 'true', '1', 'activo'].includes(estado)) return true;
  if (['no', 'false', '0', 'inactivo'].includes(estado)) return false;
  throw new BadRequestException('En la columna activo usa Sí o No.');
}
