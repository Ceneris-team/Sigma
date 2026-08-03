/**
 * Importa el catálogo de equipos fuente de vibración desde el Excel
 * "Ficha técnica de equipos - SEDE TARMA.xlsx" (hoja "Tablas Dinámicas").
 * Solo se importan las filas cuya OBRA = TARMA — esas quedan disponibles como
 * catálogo para autocompletar la ficha de campo de Vibración Cuerpo Completo
 * en proyectos de sede TARMA.
 *
 * Uso: npm run db:seed:equipos-vibracion-tarma [-- <ruta/al/archivo.xlsx>]
 */
import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';
import ExcelJS from 'exceljs';
import postgres from 'postgres';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const SEDE = 'TARMA';
const SHEET_NAME = 'Tablas Dinámicas';
const DEFAULT_XLSX = path.join(
  'C:',
  'Users',
  'COMERCIAL',
  'Desktop',
  'sigma',
  'SAN MARTIN',
  'Ficha técnica de equipos - SEDE TARMA.xlsx',
);

/** Cabeceras esperadas en la fila 1 de la hoja "Tablas Dinámicas". */
const H = {
  equipo: 'EQUIPO',
  obra: 'OBRA',
  codigo: 'CODIGO PROPORCIONADO EN MONITOREADO',
  marca: 'MARCA',
  modelo: 'MODELO',
  codigoCliente: 'CÓDIGO PROPORCIONADO POR CLIENTE',
  fechaFabricacion: 'FECHA DE FABRICACIÓN',
  fechaFuncionamiento: 'FECHA DE FUNCIONAMIENTO',
  frecuenciaMantenimiento: 'FRECUENCIA DE FUNCIONAMIENTO',
  fechaUltimoMantenimiento: 'FECHA DE ÚLTIMO MANTENIMIENTO',
  tipoEquipo: 'TIPO DE EQUIPO',
  empresaAlquiler: 'EN CASO SEA ALQUILADO DETALLAR EMPRESA',
} as const;

type Fila = {
  equipo: string;
  obra: string | null;
  codigo: string | null;
  marca: string | null;
  modelo: string | null;
  codigoCliente: string | null;
  fechaFabricacion: string | null;
  fechaFuncionamiento: string | null;
  frecuenciaMantenimiento: string | null;
  fechaUltimoMantenimiento: string | null;
  tipoEquipo: string | null;
  empresaAlquiler: string | null;
};

function txt(cellValue: ExcelJS.CellValue | undefined | null): string | null {
  if (cellValue === undefined || cellValue === null) return null;
  if (cellValue instanceof Date) {
    // Excel devuelve fechas como Date — el catálogo del cliente mezcla texto y
    // fechas (ej. "2017", "28-nov-24"); guardamos el ISO date corto.
    return cellValue.toISOString().slice(0, 10);
  }
  if (typeof cellValue === 'object') {
    const anyVal = cellValue as { result?: unknown; text?: unknown; richText?: Array<{ text?: string }> };
    if (Array.isArray(anyVal.richText)) {
      return anyVal.richText.map((r) => r.text ?? '').join('').trim() || null;
    }
    if (anyVal.result !== undefined && anyVal.result !== null) return String(anyVal.result).trim() || null;
    if (anyVal.text !== undefined && anyVal.text !== null) return String(anyVal.text).trim() || null;
  }
  const s = String(cellValue).trim();
  return s === '' ? null : s;
}

async function leerFilas(xlsxPath: string): Promise<Fila[]> {
  if (!fs.existsSync(xlsxPath)) {
    throw new Error(`No existe el archivo: ${xlsxPath}`);
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(xlsxPath);
  const ws = wb.getWorksheet(SHEET_NAME);
  if (!ws) throw new Error(`Hoja no encontrada: ${SHEET_NAME}`);

  const headerRow = ws.getRow(1);
  const idxPorNombre = new Map<string, number>();
  headerRow.eachCell({ includeEmpty: false }, (cell, col) => {
    const nombre = String(cell.value ?? '').trim();
    if (nombre) idxPorNombre.set(nombre, col);
  });
  const col = (nombre: string): number => {
    const c = idxPorNombre.get(nombre);
    if (!c) throw new Error(`Columna no encontrada: "${nombre}"`);
    return c;
  };

  const filas: Fila[] = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const equipo = txt(row.getCell(col(H.equipo)).value);
    if (!equipo) continue;
    const obra = txt(row.getCell(col(H.obra)).value);
    if ((obra ?? '').toUpperCase() !== SEDE) continue;
    filas.push({
      equipo,
      obra,
      codigo: txt(row.getCell(col(H.codigo)).value),
      marca: txt(row.getCell(col(H.marca)).value),
      modelo: txt(row.getCell(col(H.modelo)).value),
      codigoCliente: txt(row.getCell(col(H.codigoCliente)).value),
      fechaFabricacion: txt(row.getCell(col(H.fechaFabricacion)).value),
      fechaFuncionamiento: txt(row.getCell(col(H.fechaFuncionamiento)).value),
      frecuenciaMantenimiento: txt(row.getCell(col(H.frecuenciaMantenimiento)).value),
      fechaUltimoMantenimiento: txt(row.getCell(col(H.fechaUltimoMantenimiento)).value),
      tipoEquipo: txt(row.getCell(col(H.tipoEquipo)).value),
      empresaAlquiler: txt(row.getCell(col(H.empresaAlquiler)).value),
    });
  }
  return filas;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida en backend/.env');
    process.exit(1);
  }

  const xlsxPath = process.argv[2]?.trim() || DEFAULT_XLSX;
  console.log(`▶ Leyendo ${xlsxPath}`);
  const filas = await leerFilas(xlsxPath);
  console.log(`  ${filas.length} equipos con OBRA=${SEDE}`);

  const sql = postgres(url, { max: 1 });
  try {
    // Idempotente: reemplaza completamente el catálogo para esa sede.
    await sql`DELETE FROM equipos_fuente_vibracion WHERE sede = ${SEDE}`;
    for (const f of filas) {
      await sql`
        INSERT INTO equipos_fuente_vibracion (
          sede, obra, equipo, marca, modelo, codigo, codigo_cliente,
          fecha_fabricacion, fecha_funcionamiento,
          frecuencia_mantenimiento, fecha_ultimo_mantenimiento,
          tipo_equipo, empresa_alquiler, activo
        ) VALUES (
          ${SEDE}, ${f.obra}, ${f.equipo}, ${f.marca}, ${f.modelo}, ${f.codigo}, ${f.codigoCliente},
          ${f.fechaFabricacion}, ${f.fechaFuncionamiento},
          ${f.frecuenciaMantenimiento}, ${f.fechaUltimoMantenimiento},
          ${f.tipoEquipo}, ${f.empresaAlquiler}, TRUE
        )
      `;
    }
    console.log(`  ✓ Insertados ${filas.length} equipos para sede ${SEDE}.`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
