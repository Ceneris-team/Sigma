import { registrarFirma } from '../upload/registro-firmas';
import { uploadPath } from '../../common/upload-path';
import { BadRequestException } from '@nestjs/common';
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createHash, randomBytes } from 'crypto';

const FIRMAS_DIR = join(process.cwd(), 'uploads', 'firmas');
const CAMPO_GRAFICOS_DIR = join(process.cwd(), 'uploads', 'campo-graficos');

function guardarPngBase64(
  imagenBase64: string,
  dir: string,
  filename: string,
  etiquetaError: string,
): string {
  const match = /^data:image\/png;base64,(.+)$/i.exec(imagenBase64.trim());
  if (!match) {
    throw new BadRequestException(
      `${etiquetaError} debe enviarse como imagen PNG en base64 (data:image/png;base64,...).`,
    );
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(match[1], 'base64');
  } catch {
    throw new BadRequestException(
      `Imagen de ${etiquetaError.toLowerCase()} inválida.`,
    );
  }

  if (buffer.length < 32 || buffer.length > 4 * 1024 * 1024) {
    throw new BadRequestException(
      `Tamaño de imagen de ${etiquetaError.toLowerCase()} no válido.`,
    );
  }

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, filename), buffer);
  return filename;
}

const FIRMA_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
};

function guardarImagenFirmaBase64(
  imagenBase64: string,
  dir: string,
  filenameBase: string,
  etiquetaError: string,
): string {
  const match = /^data:(image\/png|image\/jpeg|image\/jpg);base64,(.+)$/i.exec(
    imagenBase64.trim(),
  );
  if (!match) {
    throw new BadRequestException(
      `${etiquetaError} debe enviarse como imagen PNG, JPG o JPEG en base64.`,
    );
  }

  const ext = FIRMA_MIME_EXT[match[1].toLowerCase()] ?? 'png';
  let buffer: Buffer;
  try {
    buffer = Buffer.from(match[2], 'base64');
  } catch {
    throw new BadRequestException(
      `Imagen de ${etiquetaError.toLowerCase()} inválida.`,
    );
  }

  if (buffer.length < 32 || buffer.length > 4 * 1024 * 1024) {
    throw new BadRequestException(
      `Tamaño de imagen de ${etiquetaError.toLowerCase()} no válido.`,
    );
  }

  const filename = `${filenameBase}.${ext}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, filename), buffer);
  return filename;
}

export function guardarImagenFirmaPng(
  imagenBase64: string,
  fichaId: string,
  rolFirmante: string,
): string {
  const unique = randomBytes(6).toString('hex');
  const base = `${fichaId}_${rolFirmante}_${Date.now()}_${unique}`;
  const filename = guardarImagenFirmaBase64(
    imagenBase64,
    FIRMAS_DIR,
    base,
    'La firma',
  );
  return registrarFirma(`/uploads/firmas/${filename}`);
}

export function guardarImagenGraficoCampoPng(
  imagenBase64: string,
  fichaId: string,
): string {
  const unique = randomBytes(6).toString('hex');
  const filename = `${fichaId}_grafico_iluminacion_${Date.now()}_${unique}.png`;
  guardarPngBase64(
    imagenBase64,
    CAMPO_GRAFICOS_DIR,
    filename,
    'El gráfico referencial',
  );
  return `/uploads/campo-graficos/${filename}`;
}

/**
 * Huella del contenido de una imagen de firma ya guardada, a partir de su URL
 * pública (`/uploads/...`). Sirve para comparar la copia estampada en una ficha
 * con la firma propia vigente del usuario: los archivos son distintos (la de la
 * ficha es una copia con nombre único), así que solo el contenido dice si el
 * monitorista cambió su firma. Devuelve null si el archivo ya no existe.
 */
export function huellaArchivoFirma(
  url: string | null | undefined,
): string | null {
  if (!url || url.startsWith('http')) return null;
  try {
    const buffer = readFileSync(uploadPath(url));
    return createHash('sha256').update(buffer).digest('hex');
  } catch {
    return null;
  }
}

/** Lee una imagen de firma guardada y la devuelve como data URL, para poder
 *  re-estamparla en una ficha sin que el navegador tenga que volver a subirla. */
export function leerFirmaComoDataUrl(
  url: string | null | undefined,
): string | null {
  if (!url || url.startsWith('http')) return null;
  const ext = (url.split('.').pop() ?? '').toLowerCase();
  const mime =
    ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'png'
        ? 'image/png'
        : null;
  if (!mime) return null;
  try {
    const buffer = readFileSync(uploadPath(url));
    return `data:${mime};base64,${buffer.toString('base64')}`;
  } catch {
    return null;
  }
}
