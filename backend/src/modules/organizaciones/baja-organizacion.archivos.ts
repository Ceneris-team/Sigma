import { readdir, rmdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sql, type SQL } from 'drizzle-orm';
import { eliminarArchivoRetenido } from '../retencion/retencion-archivo';
import { CAMPOS_ARCHIVO } from './exportacion-organizacion.zip';
import { RAIZ_ZIP_ORGANIZACION } from './exportacion-organizacion.service';

function referencias(tenant?: string) {
  const claves = Object.entries(CAMPOS_ARCHIVO).flatMap(([tabla, campos]) =>
    Object.entries(campos).map(([campo, categorias]) => {
      const col = sql.identifier(campo);
      const filtro = tenant ? sql`AND tenant_id=${tenant}::uuid` : sql``;
      return sql`SELECT ${col} AS ruta FROM public.${sql.identifier(tabla)}
        WHERE split_part(${col}, '/', 3) IN (${sql.join(
          categorias.map((c) => sql`${c}`),
          sql`, `,
        )})
        AND ${col} LIKE '/uploads/%' ${filtro}`;
    }),
  );
  claves.push(sql`
    SELECT grafico #>> '{}' AS ruta FROM fichas_monitoreo f,
      LATERAL jsonb_path_query(to_jsonb(f), '$.** ? (@.type() == "string")') grafico
    WHERE starts_with(grafico #>> '{}', '/uploads/campo-graficos/' || f.id || '_grafico_iluminacion_')
      ${tenant ? sql`AND f.tenant_id=${tenant}::uuid` : sql``}`);
  return sql.join(claves, sql` UNION ALL `);
}

export const archivosDeBaja = (tenant: string, cuentas: string[]) => sql`
  SELECT DISTINCT ruta FROM (
    ${referencias(tenant)}
    UNION ALL SELECT url FROM retencion_archivos_pendientes
      WHERE tenant_id=${tenant}::uuid AND estado IN ('pendiente','error') AND starts_with(url,'/uploads/')
    UNION ALL SELECT firma_imagen_url FROM usuarios
      WHERE id::text IN (${
        cuentas.length
          ? sql.join(
              cuentas.map((id) => sql`${id}`),
              sql`, `,
            )
          : sql`NULL`
      })
        AND (starts_with(firma_imagen_url,'/uploads/firmas-usuarios/') OR starts_with(firma_imagen_url,'/uploads/firmas_monitoristas/'))
    UNION ALL SELECT 'excel:' || archivo FROM exportaciones_excel
      WHERE tenant_id=${tenant}::uuid AND archivo=tenant_id || '/' || id || '.xlsx'
  ) archivos`;

export const archivosCompartidos = (rutas: string[]) => sql`
  SELECT DISTINCT ruta FROM (
    ${referencias()}
    UNION ALL SELECT firma_imagen_url FROM usuarios WHERE firma_imagen_url IS NOT NULL
  ) archivos WHERE ruta IN (${sql.join(
    rutas.map((ruta) => sql`${ruta}`),
    sql`, `,
  )})`;

export function eliminarAdjunto(ruta: string) {
  return ruta.startsWith('excel:')
    ? eliminarArchivoRetenido(
        '/uploads/' + ruta.slice('excel:'.length),
        resolve(process.cwd(), 'storage', 'exportaciones'),
      )
    : eliminarArchivoRetenido(ruta);
}

async function nombres(ruta: string) {
  return readdir(ruta).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
}

export async function eliminarExportaciones(
  tenant: string,
  exportacion: string,
) {
  const carpeta = resolve(RAIZ_ZIP_ORGANIZACION, tenant);
  let eliminados = 0;
  async function eliminar(ruta: string) {
    if (
      (await eliminarArchivoRetenido(
        '/uploads/' + ruta,
        RAIZ_ZIP_ORGANIZACION,
      )) === 'eliminado'
    )
      eliminados++;
  }
  for (const archivo of await nombres(carpeta)) {
    if (!/^[a-f0-9-]{36}(\.zip|-[a-f0-9-]{36}\.tmp)$/.test(archivo)) {
      throw new Error(
        'El directorio de exportacion contiene una entrada no reconocida.',
      );
    }
    await eliminar(tenant + '/' + archivo);
  }
  await rmdir(carpeta).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
  await eliminar(exportacion + '.zip'); // Compatible con el almacenamiento anterior de T01.
  return eliminados;
}

export const esperaRetencion: SQL = sql`
  EXISTS(SELECT 1 FROM retencion_bloqueos h WHERE h.tenant_id=b.organizacion_id AND h.liberado_en IS NULL)
  OR EXISTS(
    SELECT 1 FROM retencion_recursos r JOIN retencion_politicas p
      ON p.tenant_id=r.tenant_id AND p.tipo=r.tipo
    WHERE r.tenant_id=b.organizacion_id AND r.eliminado_en IS NULL AND p.activa
      AND r.fecha_base + make_interval(days=>p.dias) > clock_timestamp()
  )`;
