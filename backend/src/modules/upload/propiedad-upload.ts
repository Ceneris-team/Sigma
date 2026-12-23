import { NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { validarUploadUrl } from '../../common/upload-path';

export function sustentoPropio(url: string, programaId: string) {
  return sql`EXISTS (SELECT 1 FROM almacenamiento_subidas
    WHERE tenant_id = ${programaId}::uuid AND url = ${url} AND estado = 'limpio')`;
}

export async function exigirSustentoPropio(url: string, programaId: string) {
  validarUploadUrl(url);
  if (!/^\/uploads\/sustentos\/[^/]+\.pdf$/i.test(url))
    throw new NotFoundException();
  const resultado = await db.execute(
    sql`SELECT 1 WHERE ${sustentoPropio(url, programaId)}`,
  );
  if (!resultado.rows.length) throw new NotFoundException();
}

// Los nombres de las firmas antiguas son conocidos. Solo una membresía
// activa del firmante puede habilitarlas, nunca el texto de una ficha.
export function programasFirmaPredefinida(url: string) {
  return sql`SELECT upr.programa_id FROM usuarios u JOIN usuario_programa_rol upr ON upr.usuario_id = u.id
        CROSS JOIN (VALUES ('Israel Curipuri.jpeg'), ('Jim Rodriguez.jpeg'), ('Vladimir Puma.jpeg')) AS firmas(archivo)
        WHERE upr.activo = true AND u.activo = true
          AND '/uploads/firmas_monitoristas/' || firmas.archivo = ${url}
          AND string_to_array(lower(replace(firmas.archivo, '.jpeg', '')), ' ')
              <@ regexp_split_to_array(lower(u.nombres || ' ' || u.apellidos), '[[:space:]]+')`;
}

export async function firmaPredefinidaPropia(url: string, programaId: string) {
  const resultado =
    await db.execute(sql`SELECT 1 FROM (${programasFirmaPredefinida(url)}) firmas
    WHERE programa_id = ${programaId}::uuid LIMIT 1`);
  return resultado.rows.length > 0;
}

// Estas imágenes se generan en servidor fuera del flujo multipart.
// El prefijo incluye el UUID de la ficha que generó el archivo.
export function imagenDeFicha(
  url: unknown,
  fichaId: string,
  tipo: 'firma' | 'grafico',
): string | null {
  if (typeof url !== 'string' || !fichaId) return null;
  const carpeta = tipo === 'firma' ? 'firmas' : 'campo-graficos';
  const prefijo = `/uploads/${carpeta}/${fichaId}_`;
  if (!url.startsWith(prefijo)) return null;
  const resto = url.slice(prefijo.length);
  const patron =
    tipo === 'firma'
      ? /^[a-z_]+_\d+_[a-f0-9]{12}\.(png|jpg)$/
      : /^grafico_iluminacion_\d+_[a-f0-9]{12}\.png$/;
  return patron.test(resto) ? url : null;
}
