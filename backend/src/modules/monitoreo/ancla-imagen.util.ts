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

/** Posición horizontal, en puntos desde la columna 0, de una coordenada de columna fraccionaria. */
function xPt(ws: ExcelJS.Worksheet, col: number): number {
  const entera = Math.max(0, Math.floor(col));
  let x = 0;
  for (let i = 0; i < entera; i++) x += anchoColumnaPt(ws, i);
  return x + (col - entera) * anchoColumnaPt(ws, entera);
}

/** Posición vertical, en puntos desde la fila 0, de una coordenada de fila fraccionaria. */
function yPt(ws: ExcelJS.Worksheet, row: number): number {
  const entera = Math.max(0, Math.floor(row));
  let y = 0;
  for (let i = 0; i < entera; i++) y += altoFilaPt(ws, i);
  return y + (row - entera) * altoFilaPt(ws, entera);
}

/** Inversa de `xPt`: de puntos a coordenada de columna fraccionaria. */
function colDesdeX(ws: ExcelJS.Worksheet, x: number): number {
  let acumulado = 0;
  // Tope defensivo: las columnas ocultas miden 0 y, sin este límite, un `x`
  // mayor que el ancho total de la hoja dejaría el bucle girando para siempre.
  for (let i = 0; i < 16384; i++) {
    const ancho = anchoColumnaPt(ws, i);
    if (ancho > 0 && acumulado + ancho > x) return i + (x - acumulado) / ancho;
    acumulado += ancho;
  }
  return 16384;
}

/** Inversa de `yPt`: de puntos a coordenada de fila fraccionaria. */
function filaDesdeY(ws: ExcelJS.Worksheet, y: number): number {
  let acumulado = 0;
  for (let i = 0; i < 1048576; i++) {
    const alto = altoFilaPt(ws, i);
    if (alto > 0 && acumulado + alto > y) return i + (y - acumulado) / alto;
    acumulado += alto;
  }
  return 1048576;
}

/**
 * Aire que se deja entre la firma y los bordes de su celda, como fracción del
 * hueco. Sin él la firma toca las líneas del recuadro y se lee apretada.
 */
const MARGEN_FIRMA = 0.08;

/**
 * Hueco real disponible para una firma: la CELDA COMBINADA que contiene la
 * esquina superior izquierda del ancla, menos un margen.
 *
 * Los anclas de cada agente se calibraron cuando la imagen se estiraba para
 * llenarlas, así que su alto se eligió a ojo como "lo que debía medir la firma"
 * (entre el 45% y el 60% de la fila). Al pasar a respetar la proporción
 * (`anclaProporcional`) ese alto recortado es justo lo que hacía que la firma
 * saliera diminuta: el alto manda, y estaba artificialmente bajo. Tomando la
 * celda combinada entera la firma crece entre 1.67x y 3x según el agente, sin
 * salirse de su recuadro.
 *
 * Si la celda NO está combinada (Sonometría, cuya firma va en `K66`, una celda
 * suelta a la derecha de la etiqueta) se usa esa celda individual. La regla es
 * la misma en los dos casos —"la firma ocupa su celda"— y de paso corrige el
 * desborde del ancla de Sonometría, que se comía 9 pt de la fila de abajo,
 * fuera de la banda de responsables.
 */
export function cajaDeFirma(ws: ExcelJS.Worksheet, ancla: AnclaFraccionaria): AnclaFraccionaria {
  const merges: unknown = (ws.model as { merges?: string[] }).merges;
  const rangos = Array.isArray(merges) ? (merges as string[]) : [];

  for (const rango of rangos) {
    const [desde, hasta] = rango.split(':');
    if (!desde || !hasta) continue;
    const a = ws.getCell(desde);
    const b = ws.getCell(hasta);
    const col0 = Number(a.col) - 1;
    const fila0 = Number(a.row) - 1;
    const col1 = Number(b.col);
    const fila1 = Number(b.row);
    if (!Number.isFinite(col0) || !Number.isFinite(fila0)) continue;

    const contieneEsquina =
      col0 <= ancla.tl.col && col1 - 1 >= ancla.tl.col &&
      fila0 <= ancla.tl.row && fila1 - 1 >= ancla.tl.row;
    if (!contieneEsquina) continue;

    return conMargen(col0, fila0, col1, fila1);
  }

  // Sin celda combinada: la celda suelta donde cae la esquina del ancla.
  const col = Math.floor(ancla.tl.col);
  const fila = Math.floor(ancla.tl.row);
  return conMargen(col, fila, col + 1, fila + 1);
}

/** Encoge un rectángulo de celdas enteras dejando `MARGEN_FIRMA` de aire. */
function conMargen(col0: number, fila0: number, col1: number, fila1: number): AnclaFraccionaria {
  const margenCol = (col1 - col0) * MARGEN_FIRMA;
  const margenFila = (fila1 - fila0) * MARGEN_FIRMA;
  return {
    tl: { col: col0 + margenCol, row: fila0 + margenFila },
    br: { col: col1 - margenCol, row: fila1 - margenFila },
  };
}

/**
 * Encoge un ancla para que respete la proporción de la imagen, centrándola
 * dentro del rectángulo original.
 *
 * Un ancla de dos celdas (`tl`+`br`) **estira** la imagen hasta llenar el
 * rectángulo: ni Excel ni el motor de PDF conservan la relación de aspecto. Con
 * una firma cuyo alto/ancho no coincide con el de la celda, el resultado es una
 * firma deformada — el caso que lo destapó fue una firma de 901x503 (≈1.79:1)
 * dentro de un recuadro mucho más apaisado: salía ensanchada y con las líneas
 * de texto aplastadas unas sobre otras.
 *
 * La corrección se hace en el ANCLA y no en el renderizador a propósito: así
 * vale igual para el PDF y para Excel, sin tocar `HojaExcelPdfService`.
 *
 * Si algo no cuadra (rectángulo degenerado, dimensiones desconocidas) devuelve
 * el ancla tal cual: es preferible una firma estirada a ninguna.
 */
export function anclaProporcional(
  ws: ExcelJS.Worksheet,
  ancla: AnclaFraccionaria,
  imagenAncho: number,
  imagenAlto: number,
): AnclaFraccionaria {
  if (!(imagenAncho > 0) || !(imagenAlto > 0)) return ancla;

  const x0 = xPt(ws, ancla.tl.col);
  const y0 = yPt(ws, ancla.tl.row);
  const anchoRect = xPt(ws, ancla.br.col) - x0;
  const altoRect = yPt(ws, ancla.br.row) - y0;
  if (!(anchoRect > 0) || !(altoRect > 0)) return ancla;

  // "Contener": la dimensión más ajustada manda, la otra sobra y se reparte.
  const escala = Math.min(anchoRect / imagenAncho, altoRect / imagenAlto);
  const ancho = imagenAncho * escala;
  const alto = imagenAlto * escala;
  const margenX = (anchoRect - ancho) / 2;
  const margenY = (altoRect - alto) / 2;

  return {
    tl: { col: colDesdeX(ws, x0 + margenX), row: filaDesdeY(ws, y0 + margenY) },
    br: { col: colDesdeX(ws, x0 + margenX + ancho), row: filaDesdeY(ws, y0 + margenY + alto) },
  };
}
