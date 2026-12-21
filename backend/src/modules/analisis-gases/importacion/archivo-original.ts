import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHash } from 'node:crypto';

/** Multer/Busboy interpreta filename como Latin-1; los navegadores envían UTF-8. */
export function nombreOriginalMultipart(nombre: string): string {
  if ([...nombre].some((c) => c.charCodeAt(0) > 255)) return nombre;
  const bytes = Buffer.from(nombre, 'latin1');
  const utf8 = bytes.toString('utf8');
  return !utf8.includes('\ufffd') && Buffer.from(utf8, 'utf8').equals(bytes)
    ? utf8
    : nombre;
}

export function prepararOriginal(buffer: Buffer, nombreArchivo: string) {
  if (!buffer.length || buffer.length > 25 * 1024 * 1024)
    throw new BadRequestException(
      'El archivo original debe tener contenido y no superar 25 MB.',
    );
  return {
    nombreArchivo,
    tipoMime: /\.csv$/i.test(nombreArchivo)
      ? 'text/csv'
      : /\.xls$/i.test(nombreArchivo)
        ? 'application/vnd.ms-excel'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    contenido: buffer,
    sha256: createHash('sha256').update(buffer).digest('hex'),
    tamanoBytes: buffer.length,
  };
}

export function verificarOriginal(original: {
  contenido: Buffer;
  sha256: string;
  tamanoBytes: number;
}): Buffer {
  const contenido = Buffer.from(original.contenido);
  if (
    contenido.length !== original.tamanoBytes ||
    createHash('sha256').update(contenido).digest('hex') !== original.sha256
  )
    throw new ConflictException(
      'No se pudo verificar la integridad del archivo original. Contacta al administrador.',
    );
  return contenido;
}

/** RFC 5987: evita perder tildes o comillas al transportar el nombre en HTTP. */
export function disposicionOriginal(nombreArchivo: string): string {
  const nombre = [...(nombreArchivo.split(/[\\/]/).pop() || 'archivo')]
    .map((c) => (c.charCodeAt(0) <= 31 || c.charCodeAt(0) === 127 ? '_' : c))
    .join('');
  const alternativo = nombre
    .replace(/[^\x20-\x7e]/g, '_')
    .replace(/(["\\])/g, '\\$1');
  const utf8 = encodeURIComponent(nombre).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${alternativo}"; filename*=UTF-8''${utf8}`;
}
