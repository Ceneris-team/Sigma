import { BadRequestException } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomBytes } from 'crypto';

const FIRMAS_DIR = join(process.cwd(), 'uploads', 'firmas');

export function guardarImagenFirmaPng(
  imagenBase64: string,
  fichaId: string,
  rolFirmante: string,
): string {
  const match = /^data:image\/png;base64,(.+)$/i.exec(imagenBase64.trim());
  if (!match) {
    throw new BadRequestException(
      'La firma debe enviarse como imagen PNG en base64 (data:image/png;base64,...).',
    );
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(match[1], 'base64');
  } catch {
    throw new BadRequestException('Imagen de firma inválida.');
  }

  if (buffer.length < 32 || buffer.length > 2 * 1024 * 1024) {
    throw new BadRequestException('Tamaño de imagen de firma no válido.');
  }

  mkdirSync(FIRMAS_DIR, { recursive: true });
  const unique = randomBytes(6).toString('hex');
  const filename = `${fichaId}_${rolFirmante}_${Date.now()}_${unique}.png`;
  writeFileSync(join(FIRMAS_DIR, filename), buffer);
  return `/uploads/firmas/${filename}`;
}
