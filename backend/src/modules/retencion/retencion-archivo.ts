import { lstat, realpath, unlink } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';

/** Únicamente archivos regulares dentro de uploads; ni rutas externas ni enlaces. */
export async function eliminarArchivoRetenido(url: string, raiz = resolve(process.cwd(), 'uploads')): Promise<'eliminado' | 'ausente'> {
  if (!url.startsWith('/uploads/') || /[\\\0?#%]/.test(url)) throw new Error('Ruta de archivo no permitida.');
  const partes = url.slice('/uploads/'.length).split('/');
  if (partes.some((p) => !p || p === '.' || p === '..')) throw new Error('Ruta de archivo no permitida.');
  try {
    const root = await realpath(raiz);
    const destino = resolve(root, ...partes);
    const rel = relative(root, destino);
    if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error('Archivo fuera del almacenamiento.');
    for (let i = 1; i <= partes.length; i++) {
      const stat = await lstat(resolve(root, ...partes.slice(0, i)));
      if (stat.isSymbolicLink() || (i === partes.length && !stat.isFile())) throw new Error('No se purgan enlaces ni directorios.');
    }
    await unlink(destino);
    return 'eliminado';
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 'ausente';
    throw e;
  }
}
