import * as ExcelJS from 'exceljs';

/**
 * Conversión de anclas de imagen a la forma **nativa de OOXML** (columna/fila
 * entera + desplazamiento en EMU), que es la única que interpretan igual Excel
 * y nuestro motor de render a PDF.
 *
 * ## Por qué existe este archivo
 *
 * ExcelJS deja poner un ancla fraccionaria (`{ col: 30.383 }`) y su clase
 * `Anchor` la traduce a `nativeColOff` **usando como unidad `floor(width*10000)`
 * por columna**… pero al escribir el `.xlsx` vuelca ese número tal cual en el
 * XML, donde el estándar dice que el campo está en **EMU** (12700 EMU = 1 pt).
 * Son dos unidades distintas para el mismo número, así que la misma ancla caía
 * en dos sitios diferentes:
 *
 * - en el **PDF** (que leía el getter `.col`, el cual revierte la conversión de
 *   ExcelJS) quedaba donde se pidió;
 * - en el **Excel** quedaba desplazada — el caso visible era el recuadro de
 *   "Registro fotográfico" con dos fotos, que salía partido ~32/68 en vez de
 *   mitad y mitad.
 *
 * Y al revés: las imágenes que vienen **de la propia plantilla del cliente**
 * (el logo) traen EMU de verdad, que el getter `.col` interpretaba con la
 * unidad de ExcelJS y saturaba a "casi la columna siguiente" — por eso el logo
 * salía corrido y con otro tamaño en todos los PDF.
 *
 * La solución es hablar EMU en los dos lados: aquí se convierte al escribir, y
 * `hoja-excel-pdf.service.ts` lee `nativeCol`/`nativeColOff` al dibujar.
 *
 * ⚠ El ancho de columna usa la misma fórmula que el motor de render
 * (`(floor(width*7)+5)*0.75`, la real de Excel) y cuenta las columnas/filas
 * ocultas como **cero**. Si se cambia una, hay que cambiar la otra.
 */

const EMU_POR_PUNTO = 12700;
const ANCHO_COLUMNA_DEFECTO = 8.43;
const ALTO_FILA_DEFECTO = 15;

/** Ancla en índices 0-indexados, admitiendo parte fraccionaria. */
export interface AnclaFraccionaria {
  tl: { col: number; row: number };
  br: { col: number; row: number };
}

/** Ancla tal como la guarda el XML de OOXML: celda entera + offset en EMU. */
export interface PuntoNativo {
  nativeCol: number;
  nativeColOff: number;
  nativeRow: number;
  nativeRowOff: number;
}

export interface AnclaNativa {
  tl: PuntoNativo;
  br: PuntoNativo;
}

function anchoColumnaPt(ws: ExcelJS.Worksheet, indice0: number): number {
  const col = ws.getColumn(indice0 + 1);
  if (!col || col.hidden) return 0;
  const ancho = col.width ?? ANCHO_COLUMNA_DEFECTO;
  if (ancho <= 0) return 0;
  return (Math.floor(ancho * 7) + 5) * 0.75;
}

function altoFilaPt(ws: ExcelJS.Worksheet, indice0: number): number {
  const fila = ws.getRow(indice0 + 1);
  if (!fila || fila.hidden) return 0;
  return fila.height ?? ALTO_FILA_DEFECTO;
}

function puntoNativo(ws: ExcelJS.Worksheet, col: number, row: number): PuntoNativo {
  const nativeCol = Math.max(0, Math.floor(col));
  const nativeRow = Math.max(0, Math.floor(row));
  return {
    nativeCol,
    nativeColOff: Math.round((col - nativeCol) * anchoColumnaPt(ws, nativeCol) * EMU_POR_PUNTO),
    nativeRow,
    nativeRowOff: Math.round((row - nativeRow) * altoFilaPt(ws, nativeRow) * EMU_POR_PUNTO),
  };
}

/**
 * Traduce un ancla fraccionaria a la forma nativa. Pásale el resultado a
 * `ws.addImage(imageId, ancla)`: el constructor de `Anchor` de ExcelJS detecta
 * `nativeCol` y lo usa tal cual, sin pasar por su conversión propia.
 */
export function anclaNativa(ws: ExcelJS.Worksheet, ancla: AnclaFraccionaria): AnclaNativa {
  return {
    tl: puntoNativo(ws, ancla.tl.col, ancla.tl.row),
    br: puntoNativo(ws, ancla.br.col, ancla.br.row),
  };
}
