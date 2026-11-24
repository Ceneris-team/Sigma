import { relative, resolve, sep, isAbsolute } from 'node:path';
export function rutaPortable(ruta: string): string {
  if (ruta.startsWith('/uploads/')) return ruta;
  const rel = relative(resolve(process.cwd(), 'uploads'), ruta);
  if (!rel || isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep))
    return '';
  return '/uploads/' + rel.split(sep).join('/');
}
