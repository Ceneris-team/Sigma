import { NotFoundException } from '@nestjs/common';
import { realpathSync, statSync } from 'fs';
import { isAbsolute, relative, resolve, sep } from 'path';

/** Validación sintáctica antes de consultar entidades o acceder al disco. */
export function validarUploadUrl(url: string): void {
  if (
    typeof url !== 'string' ||
    !url.startsWith('/uploads/') ||
    /[\\\0?#%:]/.test(url)
  )
    throw new NotFoundException();
  const partes = url.slice('/uploads/'.length).split('/');
  if (partes.some((p) => !p || p === '.' || p === '..'))
    throw new NotFoundException();
}

/** Solo archivos existentes dentro de uploads, incluidos sus enlaces reales. */
export function uploadPath(url: string): string {
  validarUploadUrl(url);
  const partes = url.slice('/uploads/'.length).split('/');
  try {
    const root = realpathSync(resolve(process.cwd(), 'uploads'));
    const target = realpathSync(resolve(root, ...partes));
    const rel = relative(root, target);
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))
      throw new Error();
    if (!statSync(target).isFile()) throw new Error();
    return target;
  } catch {
    throw new NotFoundException();
  }
}

/** Recurso opcional de una exportación: se omite si no existe o no es seguro. */
export function optionalUploadPath(url: string): string {
  try {
    return uploadPath(url);
  } catch {
    return '';
  }
}
