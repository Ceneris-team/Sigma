import { registrarFirma } from '../upload/registro-firmas';
import { BadRequestException } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'fs';
import { randomUUID } from 'crypto';
import { eliminarArchivoRetenido } from '../retencion/retencion-archivo';
import { join } from 'path';

const FIRMAS_USUARIO_DIR = join(process.cwd(), 'uploads', 'firmas-usuarios');
const FIRMA_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
};

/** Una nueva firma no sobrescribe los bytes usados por documentos anteriores. */
export function guardarFirmaUsuario(
  imagenBase64: string,
  usuarioId: string,
): string {
  const match = /^data:(image\/png|image\/jpeg|image\/jpg);base64,(.+)$/i.exec(
    imagenBase64.trim(),
  );
  if (!match) {
    throw new BadRequestException(
      'La firma debe enviarse como imagen PNG, JPG o JPEG en base64.',
    );
  }

  const ext = FIRMA_MIME_EXT[match[1].toLowerCase()] ?? 'png';
  let buffer: Buffer;
  try {
    buffer = Buffer.from(match[2], 'base64');
  } catch {
    throw new BadRequestException('Imagen de firma inválida.');
  }

  if (buffer.length < 32 || buffer.length > 4 * 1024 * 1024) {
    throw new BadRequestException(
      'Tamaño de imagen de firma no válido (máx. 4 MB).',
    );
  }

  mkdirSync(FIRMAS_USUARIO_DIR, { recursive: true });
  const filename = `${usuarioId}_${randomUUID()}.${ext}`;
  writeFileSync(join(FIRMAS_USUARIO_DIR, filename), buffer);
  return registrarFirma(`/uploads/firmas-usuarios/${filename}`);
}

/** Best-effort: si el archivo ya no existe (o el usuario nunca subió una firma
 *  con esa extensión) no revienta el borrado de la referencia en BD. */
export async function eliminarFirmaUsuarioArchivo(
  firmaImagenUrl: string | null,
): Promise<void> {
  if (!firmaImagenUrl) return;
  try {
    await eliminarArchivoRetenido(firmaImagenUrl);
  } catch {
    /* archivo ya no existe o ruta inesperada: no bloquea el borrado lógico */
  }
}
