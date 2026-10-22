import { NotFoundException } from '@nestjs/common';
import { realpathSync } from 'fs';
import { isAbsolute, relative, resolve, sep } from 'path';

/** Solo archivos existentes dentro de uploads, incluidos sus enlaces reales. */
export function uploadPath(url: string): string {
  if (!url.startsWith('/uploads/') || /[\\\0?#%]/.test(url)) throw new NotFoundException();
  const partes = url.slice('/uploads/'.length).split('/');
  if (partes.some((p) => !p || p === '.' || p === '..')) throw new NotFoundException();
  try {
    const root = realpathSync(resolve(process.cwd(), 'uploads'));
    const target = realpathSync(resolve(root, ...partes));
    const rel = relative(root, target);
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error();
    return target;
  } catch {
    throw new NotFoundException();
  }
}
