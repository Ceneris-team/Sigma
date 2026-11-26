'use client';

/**
 * Lectura de PDF EN EL NAVEGADOR para los agentes de Cerro Verde.
 *
 * El autocompletado desde el reporte del equipo (dosimetría, sonometría y
 * vibración) nació como una llamada a `POST /monitoreo/<agente>/extraer-pdf`.
 * En la mina eso no sirve: sin red —o con la tablet enganchada a un AP que no
 * llega a la oficina— el rewrite `/api/*` de Next no puede reenviar al backend
 * y responde 500 "Internal Server Error", así que el monitorista terminaba
 * transcribiendo a mano campos que el PDF ya trae.
 *
 * Aquí vive la parte común de la extracción local: abrir el PDF con pdf.js,
 * armar el texto y rasterizar páginas. Cada agente pone su propio parser en su
 * archivo (`dosimetria-pdf.ts`, `sonometria-pdf.ts`, `vibracion-plantilla-pdf.ts`).
 *
 * Paridad con el backend: las expresiones regulares de cada agente son LAS
 * MISMAS de su servicio Nest, copiadas tal cual. Para que apliquen, el texto se
 * arma igual que lo arma `pdf-parse` allá (ver `textoComoPdfParse`). Si se toca
 * el parser de un lado, hay que tocar el otro.
 */

import { ApiError, apiFetch } from '@/lib/api';

/** Error con mensaje ya redactado para el monitorista (PDF ilegible o ajeno). */
export class PdfInvalidoError extends Error {}

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
export type DocumentoPdf = Awaited<ReturnType<PdfJs['getDocument']>['promise']>;
export type PaginaPdf = Awaited<ReturnType<DocumentoPdf['getPage']>>;

// ── Punto de entrada compartido ─────────────────────────────────────────────

/**
 * Extrae los datos del PDF. Con conexión usa el backend (el camino ya probado
 * en producción); sin conexión —o si el API no responde— lo hace en el
 * navegador con `local`.
 *
 * Un 4xx del backend NO dispara el respaldo local: significa que el archivo es
 * el problema (no es PDF, está dañado), y reintentar local solo daría el mismo
 * error más lento y con otro texto.
 */
export async function extraerPdfConRespaldoLocal<T>(opciones: {
  archivo: File;
  hayInternet: boolean;
  /** Ruta del endpoint del agente, p. ej. `/monitoreo/sonometria/extraer-pdf`. */
  ruta: string;
  local: (doc: DocumentoPdf) => Promise<T>;
}): Promise<T> {
  const { archivo, hayInternet, ruta, local } = opciones;

  if (hayInternet) {
    try {
      const form = new FormData();
      form.append('pdf', archivo);
      return await apiFetch<T>(ruta, { method: 'POST', body: form, isFormData: true });
    } catch (e) {
      const esFalloDeRed = e instanceof ApiError && (e.status === 0 || e.status >= 500);
      if (!esFalloDeRed) throw e;
      // El badge decía "en línea" pero el API no está: seguimos en local.
    }
  }

  const doc = await abrirPdf(archivo);
  try {
    return await local(doc);
  } finally {
    // pdf.js 6 quitó `PDFDocumentProxy.destroy()`; el que libera es la tarea de carga.
    void doc.loadingTask.destroy();
  }
}

/**
 * Baja el bundle de pdf.js por adelantado. Las pantallas de agente lo llaman al
 * montar: así el chunk queda en el navegador mientras todavía hay red, y cuando
 * el monitorista sube el PDF ya sin conexión no hace falta ir a buscarlo.
 */
export function precargarExtractorPdf(): void {
  void cargarPdfJs().catch(() => {
    /* sin red y sin chunk en caché: `abrirPdf` avisa al usuario */
  });
}

// ── pdf.js ──────────────────────────────────────────────────────────────────

let pdfJsPromesa: Promise<PdfJs> | null = null;

/**
 * Carga pdf.js y lo deja corriendo EN EL HILO PRINCIPAL, no en un web worker.
 *
 * Importar `pdf.worker.mjs` define `globalThis.pdfjsWorker`, y con eso pdf.js
 * usa su "fake worker" sin pedir nada por red. Un worker de verdad exigiría
 * descargar el archivo del worker desde `/_next/static/...` en el momento de
 * usarlo — justo lo que no se puede hacer sin conexión. Estos reportes son de
 * pocas páginas, así que bloquear el hilo un instante no se nota.
 *
 * Se usa el build `legacy`: desde pdf.js 6 el build moderno exige APIs muy
 * nuevas (p. ej. `Uint8Array.prototype.toHex`, Chrome 140 / Safari 18.2) y en
 * una tablet de campo sin actualizar el lector fallaría sin aviso.
 */
async function cargarPdfJs(): Promise<PdfJs> {
  pdfJsPromesa ??= (async () => {
    const [pdfjs] = await Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.mjs'),
    ]);
    return pdfjs;
  })();
  return pdfJsPromesa;
}

export async function abrirPdf(archivo: File): Promise<DocumentoPdf> {
  let pdfjs: PdfJs;
  try {
    pdfjs = await cargarPdfJs();
  } catch {
    throw new PdfInvalidoError(
      'No se pudo cargar el lector de PDF sin conexión. Abre esta pantalla una vez con internet y vuelve a intentarlo.',
    );
  }

  const datos = new Uint8Array(await archivo.arrayBuffer());
  try {
    return await pdfjs.getDocument({ data: datos }).promise;
  } catch {
    throw new PdfInvalidoError('No se pudo leer el PDF. Verifica que el archivo no esté dañado.');
  }
}

// ── Texto ───────────────────────────────────────────────────────────────────

/**
 * Reconstruye el texto EXACTAMENTE como lo entrega `pdf-parse` en el backend:
 * concatena los fragmentos de cada página y abre renglón cada vez que cambia la
 * coordenada Y (`transform[5]`), con las páginas separadas por dos saltos.
 *
 * No es un detalle cosmético: las regex de los parsers anclan con `^...$` y
 * llevan `\s*` entre etiqueta y valor. Con los fragmentos unidos de otra forma
 * (por ejemplo uno por línea) `^LAeq\s*([\d.]+)\s*dB` deja de coincidir y la
 * extracción devuelve todo en null.
 */
export async function textoComoPdfParse(doc: DocumentoPdf): Promise<string> {
  let texto = '';
  for (let pagina = 1; pagina <= doc.numPages; pagina++) {
    const page = await doc.getPage(pagina);
    const contenido = await page.getTextContent();
    let textoPagina = '';
    let yAnterior: number | null = null;
    for (const item of contenido.items) {
      if (!('str' in item)) continue; // marcas de contenido estructurado, sin texto
      const y = item.transform[5] as number;
      textoPagina += yAnterior === null || yAnterior === y ? item.str : `\n${item.str}`;
      yAnterior = y;
    }
    texto += `\n\n${textoPagina}`;
    page.cleanup();
  }
  return texto;
}

/** Última aparición del patrón (criterio de dosimetría y vibración). */
export function ultimoMatch(texto: string, regex: RegExp): RegExpMatchArray | null {
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  const global = new RegExp(regex.source, flags);
  const matches = [...texto.matchAll(global)];
  return matches.length ? matches[matches.length - 1] : null;
}

export function ultimaCaptura(texto: string, regex: RegExp): string | null {
  return ultimoMatch(texto, regex)?.[1]?.trim() ?? null;
}

/** Primera aparición del patrón (criterio de sonometría). */
export function primeraCaptura(texto: string, regex: RegExp): string | null {
  const valor = texto.match(regex)?.[1]?.trim();
  return valor ? valor : null;
}

// ── Imágenes ────────────────────────────────────────────────────────────────

/** El backend rasteriza a 150 DPI con pdftoppm; aquí la escala equivalente. */
export const DPI_RASTERIZADO = 150;
export const ESCALA = DPI_RASTERIZADO / 72;

/** Tolerancia del recorte de márgenes, igual que el umbral por defecto de `sharp().trim()`. */
const UMBRAL_BLANCO = 10;

export function nuevoCanvas(ancho: number, alto: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  return canvas;
}

export function contexto(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('El navegador no expone canvas 2D.');
  return ctx;
}

/** Pinta la página completa en un canvas, a la misma resolución que el backend. */
export async function rasterizar(page: PaginaPdf): Promise<HTMLCanvasElement> {
  const viewport = page.getViewport({ scale: ESCALA });
  const canvas = nuevoCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const ctx = contexto(canvas);
  // Las páginas de estos reportes no traen fondo propio: sin esto quedan
  // transparentes y el recorte de márgenes no encontraría "blanco" que sacar.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // `intent: 'print'` no es por imprimir: con el intent de pantalla pdf.js
  // agenda cada tramo del dibujo con `requestAnimationFrame`, que el navegador
  // congela cuando la pestaña queda oculta —tablet bloqueada, el monitorista se
  // pasa a otra app— y el "Leyendo el PDF..." se quedaría girando para siempre.
  // Con este intent el dibujo avanza con microtareas y termina igual en segundo
  // plano. Estos reportes no traen anotaciones, así que la imagen es la misma.
  await page.render({ canvas, viewport, intent: 'print' }).promise;
  return canvas;
}

/** Recorta una franja horizontal del canvas (todo el ancho). */
export function recortarFranja(
  origen: HTMLCanvasElement,
  top: number,
  alto: number,
): HTMLCanvasElement {
  const destino = nuevoCanvas(origen.width, alto);
  contexto(destino).drawImage(origen, 0, top, origen.width, alto, 0, 0, origen.width, alto);
  return destino;
}

/**
 * Saca los márgenes uniformes de alrededor, como `sharp().trim()`: toma el
 * píxel de la esquina como color de fondo y busca la caja de todo lo que se
 * aparte de él más que `UMBRAL_BLANCO`.
 */
export function recortarBlancos(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const { width, height } = canvas;
  const { data } = contexto(canvas).getImageData(0, 0, width, height);
  const fondoR = data[0];
  const fondoG = data[1];
  const fondoB = data[2];

  let top = height;
  let bottom = -1;
  let left = width;
  let right = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const distinto =
        Math.abs(data[i] - fondoR) > UMBRAL_BLANCO ||
        Math.abs(data[i + 1] - fondoG) > UMBRAL_BLANCO ||
        Math.abs(data[i + 2] - fondoB) > UMBRAL_BLANCO;
      if (!distinto) continue;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  }
  // Página en blanco (o de un solo color): no hay nada que recortar.
  if (bottom < 0) return canvas;

  const destino = nuevoCanvas(right - left + 1, bottom - top + 1);
  contexto(destino).drawImage(
    canvas,
    left,
    top,
    destino.width,
    destino.height,
    0,
    0,
    destino.width,
    destino.height,
  );
  return destino;
}

/**
 * Apila los bloques uno debajo del otro y devuelve el PNG como data URL. Si un
 * bloque quedó más angosto que el otro tras el recorte, se agranda al ancho del
 * más ancho para que el apilado no quede descentrado.
 */
export function apilarComoPng(bloques: HTMLCanvasElement[]): string | null {
  if (bloques.length === 0) return null;
  if (bloques.length === 1) return bloques[0].toDataURL('image/png');

  const anchoFinal = Math.max(...bloques.map((b) => b.width));
  const alturas = bloques.map((b) => Math.round((b.height * anchoFinal) / b.width));
  const compuesto = nuevoCanvas(
    anchoFinal,
    alturas.reduce((suma, h) => suma + h, 0),
  );
  const ctx = contexto(compuesto);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, compuesto.width, compuesto.height);
  let top = 0;
  bloques.forEach((bloque, i) => {
    ctx.drawImage(bloque, 0, top, anchoFinal, alturas[i]);
    top += alturas[i];
  });
  return compuesto.toDataURL('image/png');
}

/**
 * Borde superior (en píxeles del raster, desde arriba) del primer fragmento de
 * texto que empieza con `palabra`. Equivale al `yMin` que el backend saca con
 * `pdftotext -bbox`: pdf.js reporta la línea base, así que se le resta el alto
 * del glifo para llegar al tope de la caja.
 */
export async function yDeLaPalabra(page: PaginaPdf, palabra: string): Promise<number | null> {
  const viewport = page.getViewport({ scale: ESCALA });
  const contenido = await page.getTextContent();
  for (const item of contenido.items) {
    if (!('str' in item)) continue;
    if (!item.str.trimStart().startsWith(palabra)) continue;
    const [, yBase] = viewport.convertToViewportPoint(
      item.transform[4] as number,
      item.transform[5] as number,
    );
    return yBase - item.height * ESCALA;
  }
  return null;
}
