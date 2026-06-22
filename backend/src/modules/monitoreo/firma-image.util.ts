import { BadRequestException } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomBytes } from 'crypto';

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
    throw new BadRequestException(`Imagen de ${etiquetaError.toLowerCase()} inválida.`);
  }

  if (buffer.length < 32 || buffer.length > 4 * 1024 * 1024) {
    throw new BadRequestException(`Tamaño de imagen de ${etiquetaError.toLowerCase()} no válido.`);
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
    throw new BadRequestException(`Imagen de ${etiquetaError.toLowerCase()} inválida.`);
  }

  if (buffer.length < 32 || buffer.length > 4 * 1024 * 1024) {
    throw new BadRequestException(`Tamaño de imagen de ${etiquetaError.toLowerCase()} no válido.`);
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
  const filename = guardarImagenFirmaBase64(imagenBase64, FIRMAS_DIR, base, 'La firma');
  return `/uploads/firmas/${filename}`;
}

export function guardarImagenGraficoCampoPng(imagenBase64: string, fichaId: string): string {
  const unique = randomBytes(6).toString('hex');
  const filename = `${fichaId}_grafico_iluminacion_${Date.now()}_${unique}.png`;
  guardarPngBase64(imagenBase64, CAMPO_GRAFICOS_DIR, filename, 'El gráfico referencial');
  return `/uploads/campo-graficos/${filename}`;
}
