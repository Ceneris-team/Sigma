'use client';

/**
 * Fotos de las cadenas de Cerro Verde: compresión antes de subir y subida
 * tolerante a fallos.
 *
 * ## Por qué existe la compresión
 *
 * Las fotos salían del formulario TAL CUAL las entrega la cámara. Un celular
 * moderno produce archivos de 6-12 MB, y eso rompía dos cosas distintas:
 *
 *  1. **En producción**: el proxy que hay delante del API (nginx y compañía)
 *     trae por defecto un tope de 1 MB por petición y, al pasarse, responde una
 *     **página HTML de error**, no JSON. `apiFetch` no puede parsearla y acaba
 *     mostrando los primeros 200 caracteres del HTML crudo como mensaje — el
 *     "error con varias líneas de html<>…" que se veía al pasar una cadena a
 *     revisión. El backend acepta hasta 15 MB, así que la foto nunca llegaba a
 *     tocarlo: la cortaba el proxy antes.
 *  2. **Sin conexión**: la cola offline guarda cada foto como data URL en
 *     `localStorage`, que da ~5 MB en total. Una sola foto de cámara no cabía,
 *     así que `guardarPendientePlantilla` tenía que sacrificarlas para salvar la ficha.
 *
 * Reduciendo la foto a 1600 px de lado mayor y JPEG de calidad 0.82, una foto
 * de 8 MB queda en 200-500 KB: entra en cualquier proxy y caben varias en la
 * cola offline. Para el uso real de estas fotos (se insertan en celdas del
 * Excel de ~100-300 pt) 1600 px sobra de largo.
 *
 * **Las imágenes pequeñas no se tocan.** Por debajo del umbral se devuelve el
 * archivo original, sin recomprimir: las gráficas que el monitorista pega con
 * Ctrl+V desde el software del equipo son PNG de pocos KB con texto fino, y
 * pasarlas por JPEG las emborronaría sin ninguna necesidad.
 */

import { apiFetch } from '@/lib/api';
import type { FotoDelFormularioPlantilla } from './plantilla-offline';

/** Por debajo de esto la imagen se sube tal cual: ya es chica y recomprimir
 *  solo degradaría (capturas de pantalla, gráficas de equipos). */
const UMBRAL_COMPRESION_BYTES = 1.5 * 1024 * 1024;

/** Lado mayor tras redimensionar. Muy por encima de lo que necesita el Excel
 *  exportado, y suficiente para ampliar la foto en pantalla al revisarla. */
const LADO_MAXIMO_PX = 1600;

const CALIDAD_JPEG = 0.82;

/** Decodifica respetando la orientación EXIF. Sin `imageOrientation` una foto
 *  tomada en vertical se dibujaría acostada en el lienzo. */
async function decodificar(file: File): Promise<ImageBitmap | HTMLImageElement | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* formato que este navegador no sabe decodificar por esta vía */
    }
  }
  // Respaldo para navegadores sin `createImageBitmap`: los modernos ya aplican
  // la orientación EXIF al renderizar un <img>.
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function dibujarEnLienzo(
  fuente: ImageBitmap | HTMLImageElement,
  ancho: number,
  alto: number,
): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(fuente, 0, 0, ancho, alto);
  return canvas;
}

function nombreJpeg(original: string): string {
  return original.replace(/\.[^.]+$/, '') + '.jpg';
}

export interface OpcionesCompresionPlantilla {
  /**
   * Reencoda en PNG cuando el origen es PNG, en vez de pasar a JPEG.
   *
   * Obligatorio para las **firmas**: suelen ser PNG con canal alfa (fondo
   * transparente) y el lienzo de canvas no tiene fondo, así que al exportar a
   * JPEG toda la zona transparente se rellena de negro — la firma saldría
   * dentro de un recuadro negro sólido en el PDF de la cadena. Para las fotos
   * de campo no aplica: son fotografías opacas y JPEG comprime mucho mejor.
   */
  conservarTransparencia?: boolean;
}

/**
 * Devuelve una versión de la imagen apta para subir. Si algo sale mal en
 * cualquier punto devuelve el archivo ORIGINAL: perder la foto del monitorista
 * por un fallo de compresión sería mucho peor que subirla grande.
 */
export async function comprimirFotoPlantilla(
  file: File,
  opciones: OpcionesCompresionPlantilla = {},
): Promise<File> {
  if (typeof document === 'undefined') return file;
  if (!file.type.startsWith('image/')) return file;
  if (file.size <= UMBRAL_COMPRESION_BYTES) return file;

  const comoPng = !!opciones.conservarTransparencia && file.type === 'image/png';

  try {
    const fuente = await decodificar(file);
    if (!fuente) return file;

    const anchoOriginal = 'width' in fuente ? fuente.width : 0;
    const altoOriginal = 'height' in fuente ? fuente.height : 0;
    if (!anchoOriginal || !altoOriginal) return file;

    const factor = Math.min(1, LADO_MAXIMO_PX / Math.max(anchoOriginal, altoOriginal));
    const ancho = Math.max(1, Math.round(anchoOriginal * factor));
    const alto = Math.max(1, Math.round(altoOriginal * factor));

    const canvas = dibujarEnLienzo(fuente, ancho, alto);
    if ('close' in fuente) fuente.close();
    if (!canvas) return file;

    const blob = comoPng
      ? await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      : await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', CALIDAD_JPEG),
        );
    if (!blob || blob.size === 0) return file;
    // Si el "comprimido" pesa más que el original (pasa con imágenes ya
    // optimizadas), nos quedamos con el original.
    if (blob.size >= file.size) return file;

    return comoPng
      ? new File([blob], file.name, { type: 'image/png', lastModified: file.lastModified })
      : new File([blob], nombreJpeg(file.name), {
          type: 'image/jpeg',
          lastModified: file.lastModified,
        });
  } catch {
    return file;
  }
}

/** Error de subida de fotos que deja claro que la CADENA sí se guardó. */
export class FotosNoSubidasError extends Error {
  constructor(public readonly nombres: string[]) {
    super(
      `La cadena se guardó correctamente, pero no se pudieron subir ${nombres.length} ` +
        `foto${nombres.length === 1 ? '' : 's'} (${nombres.join(', ')}). ` +
        'Vuelve a abrir la cadena desde Borradores y adjúntalas de nuevo.',
    );
    this.name = 'FotosNoSubidasError';
  }
}

/**
 * Sube las fotos del formulario a una ficha ya guardada.
 *
 * Cada foto se comprime antes de salir y se limpia su campo en cuanto el
 * servidor la acepta, para que un segundo "Guardar" no la vuelva a subir
 * duplicada.
 *
 * Una foto que falla **no cancela las demás**: se intentan todas y, al final,
 * si alguna quedó fuera se lanza `FotosNoSubidasError`. Ese mensaje es
 * deliberadamente explícito en que la cadena SÍ se guardó — antes, cualquier
 * fallo aquí caía en el `catch` genérico de cada pantalla y se reportaba como
 * "No se pudo guardar la ficha", que era falso: la ficha ya estaba en la base
 * y había avanzado de estado.
 */
export async function subirFotosPlantilla(
  fichaId: string,
  fotos: FotoDelFormularioPlantilla[],
): Promise<void> {
  const fallidas: string[] = [];

  for (const { file, nombre, limpiar } of fotos) {
    if (!file) continue;
    try {
      const comprimida = await comprimirFotoPlantilla(file);
      const form = new FormData();
      form.append('foto', comprimida);
      form.append('fotoNombre', nombre);
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos`, {
        method: 'POST',
        body: form,
        isFormData: true,
      });
      limpiar();
    } catch {
      fallidas.push(nombre);
    }
  }

  if (fallidas.length > 0) throw new FotosNoSubidasError(fallidas);
}
