import { generarPdfRemoto } from '../../pdf-worker/cliente';
import { enWorkerPdf } from '../../pdf-worker/contexto';
import { Injectable, Logger } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import PDFDocument = require('pdfkit');

/**
 * Renderiza una hoja de ExcelJS a PDF con PDFKit, en una sola página.
 *
 * Es el motor común de los exports a PDF de Cerro Verde (Dosimetría CEN.DS-01.1,
 * Vibración CEN.VB-01): cada agente construye su workbook desde su plantilla real
 * y este servicio lo *dibuja*. Así el PDF no duplica el mapeo de datos ni el
 * layout — si cambia la plantilla .xlsx, el PDF la sigue solo.
 *
 * HT-44 conserva esta grilla como adaptador de compatibilidad ejecutado solo
 * por el worker independiente. Las plantillas HTML usan Playwright en ese mismo servicio.
 */

/** Tamaños de página en puntos (1/72"). */
export const A3_VERTICAL = { ancho: 841.89, alto: 1190.55 };
export const A3_HORIZONTAL = { ancho: 1190.55, alto: 841.89 };
/** Carta apaisado: el tamaño en el que el cliente emite sus cadenas de Polvo
 *  (verificado sobre `29.06_PRYSI-01_..._70802.pdf`: 792×612 pt, una página). */
export const CARTA_HORIZONTAL = { ancho: 792, alto: 612 };
/** A4 apaisado: el tamaño que declara el propio `pageSetup` del Excel de
 *  Metales Pesados (`paperSize: 9` = A4, `orientation: 'landscape'`,
 *  `fitToPage` con `printArea A1:S45`). */
export const A4_HORIZONTAL = { ancho: 841.89, alto: 595.28 };

export interface TamanoPagina {
  ancho: number;
  alto: number;
}

const MARGEN = 28;

/** Unidad de los offsets de ancla de imagen en OOXML: 12700 EMU = 1 punto. */
const EMU_POR_PUNTO = 12700;

/** Extremo de un ancla tal como lo guarda ExcelJS al leer el XML. */
interface PuntoNativoLeido {
  nativeCol?: number;
  nativeColOff?: number;
  nativeRow?: number;
  nativeRowOff?: number;
}

/** Excel mide el ancho de columna en "caracteres": px = floor(w*7)+5, y 1px = 0.75pt. */
const ANCHO_COLUMNA_DEFECTO = 8.43;
const ALTO_FILA_DEFECTO = 15;

interface Rango {
  c1: number;
  r1: number;
  c2: number;
  r2: number;
}

@Injectable()
export class HojaExcelPdfService {
  private readonly logger = new Logger(HojaExcelPdfService.name);

  /**
   * Tamaño de página que hace que el contenido llene la hoja entera (más el
   * margen fijo), sin franjas de espacio en blanco a ningún lado.
   *
   * Los agentes de "monitoreo por punto" (Iluminación, Sonometría: de 1 a 40
   * filas de resultado según cuántos puntos tenga la cadena) no tienen un
   * tamaño de papel fijo que les quede bien siempre — un A3 calibrado contra
   * una cadena de referencia deja franjas laterales grandes en cualquier
   * cadena con más o menos puntos que esa referencia, porque el alto de la
   * hoja cambia mucho pero el ancho (número de columnas) no. Usar este método
   * en vez de una constante de `TamanoPagina` fija elimina el problema de
   * raíz: la página siempre tiene exactamente la proporción del contenido.
   */
  medirTamanoAjustado(wb: ExcelJS.Workbook): TamanoPagina {
    const ws = wb.worksheets[0];
    const { maxCol, maxFila } = this.dimensionesHoja(ws);
    const { xs, ys } = this.construirEjes(ws, maxCol, maxFila);
    return { ancho: xs[maxCol] + 2 * MARGEN, alto: ys[maxFila] + 2 * MARGEN };
  }

  private dimensionesHoja(ws: ExcelJS.Worksheet): { maxCol: number; maxFila: number } {
    const dim = ws.dimensions as unknown as { model: { right: number; bottom: number } };
    return {
      maxCol: dim?.model?.right ?? ws.columnCount,
      maxFila: dim?.model?.bottom ?? ws.rowCount,
    };
  }

  /** Dibuja la primera hoja del workbook en un PDF de una página del tamaño dado. */
  async renderizar(wb: ExcelJS.Workbook, pagina: TamanoPagina): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('hoja', 'renderizar', [Buffer.from(await wb.xlsx.writeBuffer()).toString('base64'), pagina]);
    const ws = wb.worksheets[0];
    const { maxCol, maxFila } = this.dimensionesHoja(ws);

    const { xs, ys } = this.construirEjes(ws, maxCol, maxFila);
    const anchoHoja = xs[maxCol];
    const altoHoja = ys[maxFila];

    const utilAncho = pagina.ancho - 2 * MARGEN;
    const utilAlto = pagina.alto - 2 * MARGEN;
    // Se ajusta por el lado más restrictivo para que la cadena entre siempre en una página.
    const escala = Math.min(utilAncho / anchoHoja, utilAlto / altoHoja);
    const offsetX = MARGEN + (utilAncho - anchoHoja * escala) / 2;
    const offsetY = MARGEN + (utilAlto - altoHoja * escala) / 2;

    // Las coordenadas se escalan aquí, NO con doc.scale(): PDFKit ignora la matriz de
    // transformación al decidir si un texto desborda la página, así que con la hoja en
    // coordenadas propias (hasta 2045 pt) insertaba saltos de página por su cuenta.
    // Pasándole todo ya en espacio de página, el documento queda en una sola hoja.
    const xsP = xs.map((v) => offsetX + v * escala);
    const ysP = ys.map((v) => offsetY + v * escala);

    const doc = new PDFDocument({ size: [pagina.ancho, pagina.alto], margin: 0, autoFirstPage: true });
    const trozos: Buffer[] = [];
    doc.on('data', (c: Buffer) => trozos.push(c));
    const listo = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(trozos))));

    const { maestros, cubiertas } = this.mapearMerges(ws);
    const rect = (c1: number, r1: number, c2: number, r2: number) => ({
      x: xsP[c1 - 1],
      y: ysP[r1 - 1],
      w: xsP[Math.min(c2, maxCol)] - xsP[c1 - 1],
      h: ysP[Math.min(r2, maxFila)] - ysP[r1 - 1],
    });

    const temaColores = this.extraerColoresTema(wb);

    // Se dibuja en cuatro pasadas para que los rellenos no tapen bordes ni texto.
    this.dibujarRellenos(doc, ws, maxCol, maxFila, maestros, cubiertas, rect, temaColores);
    this.dibujarBordes(doc, ws, maxCol, maxFila, maestros, cubiertas, rect, temaColores);
    this.dibujarImagenes(doc, wb, ws, xsP, ysP, escala);
    this.dibujarTextos(doc, ws, maxCol, maxFila, maestros, cubiertas, rect, escala, temaColores);

    doc.end();
    return listo;
  }

  // ── Geometría ────────────────────────────────────────────────────────────────

  private anchoColumnaPt(w: number | undefined): number {
    const ancho = w ?? ANCHO_COLUMNA_DEFECTO;
    if (ancho <= 0) return 0;
    return (Math.floor(ancho * 7) + 5) * 0.75;
  }

  /**
   * Ancho/alto efectivos de una columna/fila. Una columna oculta ocupa **cero**
   * aunque conserve su `width`: Excel respeta el flag `hidden` y no la dibuja.
   *
   * ⚠ Esto no es teórico. Las plantillas de Cerro Verde usan columnas
   * separadoras ocultas (7 en Polvo "equipo", 6 en "sin equipo", 5 en
   * Dosimetría, 8 en Vibración) que en el Excel real del cliente tienen
   * `width=0` + `hidden`, pero que al reconstruir la plantilla conservaron
   * `width=9`. Contándolas, la hoja salía ~19% más ancha de lo que es y el PDF
   * quedaba aplastado: al ajustarse a la página por el lado ancho, el contenido
   * se encogía y dejaba franjas en blanco arriba y abajo.
   */
  private anchoColumnaEfectivo(col: ExcelJS.Column): number {
    if (col.hidden) return 0;
    return this.anchoColumnaPt(col.width);
  }

  private altoFilaEfectivo(row: ExcelJS.Row): number {
    if (row.hidden) return 0;
    return row.height ?? ALTO_FILA_DEFECTO;
  }

  /** Offsets acumulados: `xs[i]` es la coordenada del borde izquierdo de la columna i+1. */
  private construirEjes(ws: ExcelJS.Worksheet, maxCol: number, maxFila: number) {
    const xs: number[] = [0];
    for (let c = 1; c <= maxCol; c++) {
      xs.push(xs[c - 1] + this.anchoColumnaEfectivo(ws.getColumn(c)));
    }
    const ys: number[] = [0];
    for (let r = 1; r <= maxFila; r++) {
      ys.push(ys[r - 1] + this.altoFilaEfectivo(ws.getRow(r)));
    }
    return { xs, ys };
  }

  /**
   * Coordenada de un extremo de ancla de imagen.
   *
   * `ejes[i]` es el borde inicial de la columna/fila 1-indexada `i+1`, es decir justo el
   * borde de la 0-indexada `i`: la base es `ejes[entero]`, no `ejes[entero + 1]`. Con el
   * +1 las imágenes salían corridas una celda y, peor, medían el alto de la fila
   * siguiente: en las filas de 0.6 pt la foto quedaba reducida a una rayita.
   *
   * ⚠ El desplazamiento dentro de la celda se lee en **EMU** (`nativeColOff` /
   * `nativeRowOff`, 12700 EMU = 1 pt), que es lo que dice el estándar OOXML y lo
   * que traen las plantillas reales del cliente. **No usar el getter `.col`/`.row`
   * de ExcelJS**: convierte ese campo con una unidad propia
   * (`floor(width*10000)` por columna) y satura en `celda + 0.99999`, así que el
   * logo de las plantillas salía corrido casi una columna entera y con otro
   * tamaño. Al escribir anclas nuestras hay que pasar por `anclaNativa()`
   * (`ancla-imagen.util.ts`), que produce EMU de verdad.
   */
  private desplazamiento(ejes: number[], indice0: number, offsetEmu: number, escala: number): number {
    const entero = Math.max(0, Math.floor(indice0));
    const base = ejes[Math.min(entero, ejes.length - 1)];
    return base + (offsetEmu / EMU_POR_PUNTO) * escala;
  }

  private posicionX(xs: number[], p: PuntoNativoLeido, escala: number): number {
    return this.desplazamiento(xs, p.nativeCol ?? 0, p.nativeColOff ?? 0, escala);
  }

  private posicionY(ys: number[], p: PuntoNativoLeido, escala: number): number {
    return this.desplazamiento(ys, p.nativeRow ?? 0, p.nativeRowOff ?? 0, escala);
  }

  // ── Estilos ──────────────────────────────────────────────────────────────────

  /** `FF203764` → `#203764`. Devuelve null si no hay color utilizable. */
  private argbAHex(argb: string | undefined): string | null {
    if (!argb || argb.length < 6) return null;
    const hex = argb.length === 8 ? argb.slice(2) : argb;
    return /^[0-9a-fA-F]{6}$/.test(hex) ? `#${hex}` : null;
  }

  /**
   * Colores de tema del workbook (`xl/theme/theme1.xml`), en el orden en que
   * los estilos de celda los referencian por índice (`color.theme`, 0-11):
   * `lt1, dk1, lt2, dk2, accent1..accent6, hlink, folHlink` — un orden
   * distinto al de `<a:clrScheme>` en el propio XML (que trae `dk1` antes
   * que `lt1`), es una trampa conocida de OOXML si se copia sin verificar.
   *
   * ⚠ Sin esto, cualquier celda coloreada con "Tema" en vez de un color RGB
   * fijo (el caso normal en Excel: la paleta de colores del editor ofrece
   * temas primero) salía sin color en el PDF — `argbAHex` solo entiende
   * `color.argb`, y `{theme, tint}` no tiene esa propiedad. Encontrado en el
   * título de Iluminación (`REGISTRO DE MONITOREO - ILUMINACIÓN`, banda gris
   * `theme:0` con `tint:-0.35`): salía sin sombreado en el PDF aunque el
   * Excel exportado sí lo mostrara.
   */
  private extraerColoresTema(wb: ExcelJS.Workbook): string[] {
    const porDefecto = [
      '#FFFFFF', '#000000', '#EEECE1', '#1F497D', '#4F81BD', '#C0504D',
      '#9BBB59', '#8064A2', '#4BACC6', '#F79646', '#0000FF', '#800080',
    ];
    const temas = (wb.model as unknown as { themes?: Record<string, string> }).themes;
    const xml = temas ? Object.values(temas)[0] : undefined;
    if (!xml) return porDefecto;

    const colorDe = (tag: string): string | null => {
      const bloque = new RegExp(`<a:${tag}>([\\s\\S]*?)</a:${tag}>`).exec(xml);
      if (!bloque) return null;
      const srgb = /<a:srgbClr val="([0-9A-Fa-f]{6})"/.exec(bloque[1]);
      if (srgb) return `#${srgb[1]}`;
      const sys = /<a:sysClr[^>]*lastClr="([0-9A-Fa-f]{6})"/.exec(bloque[1]);
      return sys ? `#${sys[1]}` : null;
    };

    const orden = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
    return orden.map((tag, i) => colorDe(tag) ?? porDefecto[i]);
  }

  /**
   * Algoritmo de "tint" de Excel: oscurece (`tint<0`) o aclara (`tint>0`) un
   * color modificando la luminosidad en espacio HSL — el mismo que usa Excel
   * para las variantes "más claro/más oscuro" de un color de tema.
   */
  private aplicarTint(hex: string, tint: number): string {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l0 = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l0 > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    const l = tint < 0 ? l0 * (1 + tint) : l0 * (1 - tint) + tint;

    const hue2rgb = (p: number, q: number, t: number): number => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };
    let r2: number;
    let g2: number;
    let b2: number;
    if (s === 0) {
      r2 = g2 = b2 = l;
    } else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r2 = hue2rgb(p, q, h + 1 / 3);
      g2 = hue2rgb(p, q, h);
      b2 = hue2rgb(p, q, h - 1 / 3);
    }
    const aHex = (x: number) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0');
    return `#${aHex(r2)}${aHex(g2)}${aHex(b2)}`;
  }

  /** Resuelve un color de celda (relleno, fuente o borde): RGB directo si lo
   *  trae, o color de tema + tint si no. `null` si no hay nada utilizable. */
  private resolverColor(
    color: { argb?: string; theme?: number; tint?: number } | undefined,
    temaColores: string[],
  ): string | null {
    if (!color) return null;
    const porArgb = this.argbAHex(color.argb);
    if (porArgb) return porArgb;
    if (typeof color.theme === 'number') {
      const base = temaColores[color.theme];
      if (!base) return null;
      return color.tint ? this.aplicarTint(base, color.tint) : base;
    }
    return null;
  }

  private colorRelleno(cell: ExcelJS.Cell, temaColores: string[]): string | null {
    const fill = cell.fill as ExcelJS.FillPattern | undefined;
    if (!fill || fill.type !== 'pattern' || fill.pattern !== 'solid') return null;
    return this.resolverColor(fill.fgColor, temaColores);
  }

  /** PDFKit no tiene Calibri; Helvetica es la sustituta métrica más cercana disponible. */
  private fuente(cell: ExcelJS.Cell, temaColores: string[]): { nombre: string; tamano: number; color: string } {
    const f = cell.font ?? {};
    return {
      nombre: f.bold ? 'Helvetica-Bold' : 'Helvetica',
      tamano: f.size ?? 11,
      color: this.resolverColor(f.color, temaColores) ?? '#000000',
    };
  }

  private texto(valor: ExcelJS.CellValue, numFmt?: string): string {
    if (valor === null || valor === undefined) return '';
    if (valor instanceof Date) {
      const dd = String(valor.getUTCDate()).padStart(2, '0');
      const mm = String(valor.getUTCMonth() + 1).padStart(2, '0');
      const hh = String(valor.getUTCHours()).padStart(2, '0');
      const mi = String(valor.getUTCMinutes()).padStart(2, '0');
      // Las celdas de hora del formato usan numFmt con 'h'; el resto son fechas.
      return numFmt && /h/i.test(numFmt) ? `${hh}:${mi}` : `${dd}/${mm}/${valor.getUTCFullYear()}`;
    }
    // Porcentajes: la celda guarda la fracción (0.67) y Excel muestra "67%".
    // Sin esto el PDF imprimía el número crudo mientras el Excel mostraba el
    // porcentaje — visible en la HUMEDAD de la cadena de Plomo (`AQ12`, `0%`),
    // la única celda numérica con formato de porcentaje de las plantillas CV
    // (la de Polvo guarda un texto "67 %", que no pasa por aquí).
    if (typeof valor === 'number' && numFmt && numFmt.includes('%')) {
      const decimales = (numFmt.split('.')[1] ?? '').replace(/[^0#]/g, '').length;
      return `${(valor * 100).toFixed(decimales)}%`;
    }
    if (typeof valor === 'object') {
      const v = valor as unknown as Record<string, unknown>;
      if (Array.isArray(v.richText)) {
        return (v.richText as { text: string }[]).map((t) => t.text).join('');
      }
      if ('result' in v) return this.texto(v.result as ExcelJS.CellValue, numFmt);
      if ('text' in v) return String(v.text ?? '');
      return '';
    }
    return String(valor);
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  private mapearMerges(ws: ExcelJS.Worksheet) {
    const maestros = new Map<string, Rango>();
    const cubiertas = new Set<string>();
    const merges: string[] = (ws.model as unknown as { merges?: string[] }).merges ?? [];

    for (const rango of merges) {
      const [ini, fin] = rango.split(':');
      const a = this.descomponer(ini);
      const b = this.descomponer(fin);
      if (!a || !b) continue;
      const r: Rango = {
        c1: Math.min(a.col, b.col),
        r1: Math.min(a.fila, b.fila),
        c2: Math.max(a.col, b.col),
        r2: Math.max(a.fila, b.fila),
      };
      maestros.set(`${r.c1}:${r.r1}`, r);
      for (let c = r.c1; c <= r.c2; c++) {
        for (let f = r.r1; f <= r.r2; f++) {
          if (c !== r.c1 || f !== r.r1) cubiertas.add(`${c}:${f}`);
        }
      }
    }
    return { maestros, cubiertas };
  }

  /** "AX3" → { col: 50, fila: 3 } */
  private descomponer(addr: string): { col: number; fila: number } | null {
    const m = /^([A-Z]+)(\d+)$/.exec(addr.replace('$', ''));
    if (!m) return null;
    let col = 0;
    for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
    return { col, fila: Number(m[2]) };
  }

  private dibujarRellenos(
    doc: PDFKit.PDFDocument,
    ws: ExcelJS.Worksheet,
    maxCol: number,
    maxFila: number,
    maestros: Map<string, Rango>,
    cubiertas: Set<string>,
    rect: (c1: number, r1: number, c2: number, r2: number) => { x: number; y: number; w: number; h: number },
    temaColores: string[],
  ) {
    for (let f = 1; f <= maxFila; f++) {
      for (let c = 1; c <= maxCol; c++) {
        if (cubiertas.has(`${c}:${f}`)) continue;
        const cell = ws.getRow(f).getCell(c);
        const color = this.colorRelleno(cell, temaColores);
        if (!color) continue;
        const m = maestros.get(`${c}:${f}`);
        const { x, y, w, h } = m ? rect(m.c1, m.r1, m.c2, m.r2) : rect(c, f, c, f);
        if (w <= 0 || h <= 0) continue;
        doc.rect(x, y, w, h).fill(color);
      }
    }
  }

  /**
   * Bordes. Las celdas interiores de un rango combinado se saltan y se dibuja el
   * **perímetro** del rango: Excel muestra la combinación como una sola caja, sin
   * rejilla interna. Dibujar celda a celda partía cada campo en cuadritos.
   */
  private dibujarBordes(
    doc: PDFKit.PDFDocument,
    ws: ExcelJS.Worksheet,
    maxCol: number,
    maxFila: number,
    maestros: Map<string, Rango>,
    cubiertas: Set<string>,
    rect: (c1: number, r1: number, c2: number, r2: number) => { x: number; y: number; w: number; h: number },
    temaColores: string[],
  ) {
    // Ancho absoluto (no escalado): a escala ~0.4 una línea proporcional sería casi
    // invisible, y en las plantillas todos los bordes son `thin`.
    doc.lineWidth(0.35).strokeColor('#000000');

    const linea = (x1: number, y1: number, x2: number, y2: number, lado?: Partial<ExcelJS.Border>) => {
      if (!lado?.style) return;
      doc
        .strokeColor(this.resolverColor(lado.color, temaColores) ?? '#000000')
        .moveTo(x1, y1)
        .lineTo(x2, y2)
        .stroke();
    };
    /** Primer borde definido de ese lado entre las celdas del tramo. */
    const bordeDe = (
      lado: 'top' | 'bottom' | 'left' | 'right',
      celdas: { c: number; f: number }[],
    ): Partial<ExcelJS.Border> | undefined => {
      for (const { c, f } of celdas) {
        const b = ws.getRow(f).getCell(c).border?.[lado];
        if (b?.style) return b;
      }
      return undefined;
    };

    for (let f = 1; f <= maxFila; f++) {
      for (let c = 1; c <= maxCol; c++) {
        if (cubiertas.has(`${c}:${f}`)) continue;

        const m = maestros.get(`${c}:${f}`);
        const { x, y, w, h } = m ? rect(m.c1, m.r1, m.c2, m.r2) : rect(c, f, c, f);
        if (w <= 0 || h <= 0) continue;

        if (!m) {
          const b = ws.getRow(f).getCell(c).border;
          if (!b) continue;
          linea(x, y, x + w, y, b.top);
          linea(x, y + h, x + w, y + h, b.bottom);
          linea(x, y, x, y + h, b.left);
          linea(x + w, y, x + w, y + h, b.right);
          continue;
        }

        // Perímetro del rango: cada lado toma el estilo de las celdas de ese borde,
        // no el de la celda maestra (que puede no tenerlo definido).
        const cols: number[] = [];
        for (let i = m.c1; i <= m.c2; i++) cols.push(i);
        const filas: number[] = [];
        for (let i = m.r1; i <= m.r2; i++) filas.push(i);

        linea(x, y, x + w, y, bordeDe('top', cols.map((cc) => ({ c: cc, f: m.r1 }))));
        linea(x, y + h, x + w, y + h, bordeDe('bottom', cols.map((cc) => ({ c: cc, f: m.r2 }))));
        linea(x, y, x, y + h, bordeDe('left', filas.map((ff) => ({ c: m.c1, f: ff }))));
        linea(x + w, y, x + w, y + h, bordeDe('right', filas.map((ff) => ({ c: m.c2, f: ff }))));
      }
    }
  }

  private dibujarTextos(
    doc: PDFKit.PDFDocument,
    ws: ExcelJS.Worksheet,
    maxCol: number,
    maxFila: number,
    maestros: Map<string, Rango>,
    cubiertas: Set<string>,
    rect: (c1: number, r1: number, c2: number, r2: number) => { x: number; y: number; w: number; h: number },
    escala: number,
    temaColores: string[],
  ) {
    const PAD = 1.5;
    for (let f = 1; f <= maxFila; f++) {
      for (let c = 1; c <= maxCol; c++) {
        if (cubiertas.has(`${c}:${f}`)) continue;
        const cell = ws.getRow(f).getCell(c);
        const txt = this.texto(cell.value, cell.numFmt);
        if (!txt.trim()) continue;

        const m = maestros.get(`${c}:${f}`);
        const { x, y, w, h } = m ? rect(m.c1, m.r1, m.c2, m.r2) : rect(c, f, c, f);
        if (w <= 2 * PAD || h <= 0) continue;

        const font = this.fuente(cell, temaColores);
        const al = cell.alignment ?? {};
        const align = (al.horizontal === 'center' || al.horizontal === 'right' ? al.horizontal : 'left') as
          | 'left'
          | 'center'
          | 'right';

        doc.font(font.nombre).fontSize(font.tamano * escala).fillColor(font.color);

        const anchoTexto = w - 2 * PAD;
        const alto = doc.heightOfString(txt, { width: anchoTexto, align });
        let ty = y + PAD;
        if (al.vertical === 'middle') ty = y + (h - alto) / 2;
        else if (al.vertical === 'bottom') ty = y + h - alto - PAD;
        if (ty < y) ty = y;

        // Se recorta al recuadro para que un texto largo no invada las celdas vecinas.
        // `height` es imprescindible además del clip: sin él PDFKit pagina por su cuenta
        // cuando el bloque de texto no le cabe en lo que queda de página.
        doc.save();
        doc.rect(x, y, w, h).clip();
        doc.text(txt, x + PAD, ty, {
          width: anchoTexto,
          height: Math.max(h - (ty - y), 1),
          align,
          lineBreak: true,
          ellipsis: true,
        });
        doc.restore();
      }
    }
  }

  private dibujarImagenes(
    doc: PDFKit.PDFDocument,
    wb: ExcelJS.Workbook,
    ws: ExcelJS.Worksheet,
    xs: number[],
    ys: number[],
    escala: number,
  ) {
    const media = (wb.model as unknown as { media?: { buffer?: Buffer }[] }).media ?? [];
    // xs/ys ya vienen en espacio de página; el offset en EMU se escala igual.

    for (const img of ws.getImages()) {
      const buffer = media[Number(img.imageId)]?.buffer;
      if (!buffer) continue;
      const { tl, br, ext } = img.range as unknown as {
        tl?: PuntoNativoLeido;
        br?: PuntoNativoLeido;
        ext?: { width: number; height: number };
      };
      if (!tl) continue;

      const x = this.posicionX(xs, tl, escala);
      const y = this.posicionY(ys, tl, escala);
      let w: number;
      let h: number;
      if (br) {
        // twoCellAnchor: el ancla trae ambas esquinas (celda:celda) — el caso
        // de siempre, las fotos de campo de todos los agentes CV.
        w = this.posicionX(xs, br, escala) - x;
        h = this.posicionY(ys, br, escala) - y;
      } else if (ext) {
        // oneCellAnchor: solo la esquina superior izquierda + un tamaño fijo
        // en píxeles a 96 DPI (`xdr:ext`, ver `ExtXform` de ExcelJS — nunca
        // en puntos, hay que convertir: 1px = 0.75pt a 96 DPI). El logo de
        // Iluminación usa este tipo de ancla; sin este caso, `dibujarImagenes`
        // la saltaba en silencio (`if (!tl || !br) continue`) y el PDF salía
        // sin logo aunque el Excel exportado sí lo mostrara — porque Excel
        // interpreta oneCellAnchor nativamente, este renderizador no lo hacía.
        w = ext.width * 0.75 * escala;
        h = ext.height * 0.75 * escala;
      } else {
        continue;
      }
      if (w <= 0 || h <= 0) continue;

      try {
        // Se estira al rectángulo del ancla, que es lo que hace Excel con un twoCellAnchor
        // (y por tanto el export a Excel): la foto ocupa toda su casilla. Con `fit` quedaba
        // centrada y pequeña en las casillas cuya proporción no coincide con la foto.
        doc.image(buffer, x, y, { width: w, height: h });
      } catch (e) {
        this.logger.warn(`No se pudo dibujar una imagen en el PDF: ${(e as Error).message}`);
      }
    }
  }
}
