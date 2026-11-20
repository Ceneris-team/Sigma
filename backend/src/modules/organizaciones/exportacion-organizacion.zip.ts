import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import archiver from 'archiver';
import { sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { comoTenant } from '../../db/contexto-rls';

type Fila = Record<string, string | null>;
type Adjunto = {
  entrada?: string;
  estado: 'pendiente' | 'incluido' | 'ausente' | 'ruta_no_admitida';
};
export const CAMPOS_ARCHIVO: Record<string, Record<string, string[]>> = {
  certificados_calibracion: { archivo_pdf_url: ['certificados'] },
  personal_habilitaciones: { archivo_pdf_url: ['habilitaciones'] },
  ausencias: { documento_respaldo_url: ['ausencias'] },
  ficha_archivos_equipo: {
    archivo_url: ['monitoreo-data'],
    grafica_url: ['monitoreo-graficas'],
  },
  ficha_fotos: { foto_url: ['monitoreo-fotos'] },
  ficha_firmas: {
    firma_imagen_url: ['firmas', 'firmas_monitoristas', 'firmas-usuarios'],
  },
  informe_versiones: { archivo_url: ['informes'] },
  cadenas_custodia: { archivo_pdf_url: ['cadenas-custodia'] },
  proyecto_headcount_importaciones: { archivo_url: ['headcounts'] },
  programas: { imagen_url: ['portadas'] },
  proyectos: { sustento_doc_url: ['sustentos'] },
  proyecto_sustentos: { doc_url: ['sustentos'] },
};

class RutaNoAdmitida extends Error {}

async function archivoLocal(raiz: string, ruta: string) {
  const partes = ruta.split('/');
  if (
    /[\\:\0?#%]/.test(ruta) ||
    partes.some((p) => !p || p === '.' || p === '..')
  ) {
    throw new RutaNoAdmitida('Ruta de archivo inválida');
  }
  const base = await realpath(raiz);
  const destino = resolve(base, ...partes);
  const rel = relative(base, destino);
  if (!rel || isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)) {
    throw new RutaNoAdmitida('Ruta fuera del almacenamiento');
  }
  for (let i = 1; i <= partes.length; i++) {
    const stat = await lstat(resolve(base, ...partes.slice(0, i)));
    if (stat.isSymbolicLink() || (i === partes.length && !stat.isFile())) {
      throw new RutaNoAdmitida('Archivo inválido');
    }
  }
  return destino;
}

function celdaCsv(valor: string | null) {
  if (valor === null) return '';
  const texto =
    /^[\t\r\n]|^\s*[=+@-]/.test(valor) && !/^-\d+(\.\d+)?$/.test(valor)
      ? "'" + valor
      : valor;
  return '"' + texto.replaceAll('"', '""') + '"';
}

export async function generarZipOrganizacion<T extends Record<string, unknown>>(
  db: NodePgDatabase<T>,
  tenantId: string,
  destino: string,
) {
  const zip = archiver('zip', { zlib: { level: 4 } });
  zip.on('warning', (error) => zip.destroy(error));
  const salida = pipeline(
    zip,
    createWriteStream(destino, { flags: 'wx', mode: 0o600 }),
  );
  void salida.catch(() => undefined);

  async function agregar(nombre: string, contenido: Buffer | Readable) {
    // El evento entry se emite cuando Archiver termina de consumir esta entrada.
    let entrada!: () => void;
    const lista = new Promise<void>((ok) => {
      entrada = ok;
    });
    zip.once('entry', entrada);
    if (contenido instanceof Readable)
      contenido.once('error', (error) => zip.destroy(error));
    try {
      zip.append(contenido, { name: nombre });
      await Promise.race([lista, salida]);
    } finally {
      zip.off('entry', entrada);
      if (contenido instanceof Readable) contenido.destroy();
    }
  }

  const archivos = new Map<string, Adjunto>();
  const tablasExportadas: { tabla: string; filas: number }[] = [];
  try {
    await comoTenant(tenantId, () =>
      db.transaction(
        async (tx) => {
          const { rows: tablas } = await tx.execute<{
            tabla: string;
            columnas: string[];
          }>(sql`
        SELECT c.table_name AS tabla, array_agg(c.column_name::text ORDER BY c.ordinal_position) AS columnas
          FROM information_schema.columns c
          JOIN information_schema.tables t USING (table_schema, table_name)
         WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
         GROUP BY c.table_name
        HAVING c.table_name = 'organizaciones' OR bool_or(c.column_name = 'tenant_id')
         ORDER BY c.table_name`);
          const { rows: organizacion } = await tx.execute<{
            existe: boolean;
          }>(sql`
        SELECT EXISTS (SELECT 1 FROM organizaciones WHERE id = ${tenantId}::uuid) AS existe`);
          if (!organizacion[0]?.existe)
            throw new Error('Organización no encontrada');

          async function* leer<F extends Record<string, unknown>>(
            consulta: SQL,
            lote = 500,
          ) {
            await tx.execute(
              sql`DECLARE exportacion_org NO SCROLL CURSOR FOR ${consulta}`,
            );
            try {
              for (;;) {
                const { rows: filas } = await tx.execute<F>(
                  sql`FETCH FORWARD ${sql.raw(String(lote))} FROM exportacion_org`,
                );
                for (const fila of filas) yield fila;
                if (filas.length < lote) break;
              }
            } finally {
              await tx.execute(sql`CLOSE exportacion_org`);
            }
          }

          const fuentes = tablas.map(({ tabla, columnas }) => {
            const exportables = columnas.filter(
              (columna) =>
                !(
                  tabla === 'gas_archivos_originales' && columna === 'contenido'
                ) &&
                !(
                  tabla === 'invitaciones_organizacion' &&
                  columna === 'token_hash'
                ),
            );
            const seleccion = sql.join(
              exportables.map((columna) => sql.identifier(columna)),
              sql`, `,
            );
            const datos = sql`FROM (
          SELECT ${seleccion} FROM public.${sql.identifier(tabla)}
          WHERE ${sql.identifier(tabla === 'organizaciones' ? 'id' : 'tenant_id')} = ${tenantId}::uuid
        ) AS registro`;
            return { tabla, exportables, datos };
          });
          // Los perfiles aportan nombres y correos a las membresías del espacio.
          // Credenciales, sesiones y otros atributos de la cuenta global quedan fuera.
          fuentes.push({
            tabla: 'perfiles_integrantes',
            exportables: ['id', 'nombres', 'apellidos', 'email', 'activo'],
            datos: sql`FROM (
          SELECT u.id, u.nombres, u.apellidos, u.email, u.activo
            FROM public.usuarios u
           WHERE u.programa_id = ${tenantId}::uuid OR EXISTS (
             SELECT 1 FROM public.usuario_programa_rol m
              WHERE m.usuario_id = u.id AND m.tenant_id = ${tenantId}::uuid
           )
        ) AS registro`,
          });

          for (const { tabla, exportables, datos } of fuentes) {
            let cantidad = 0;
            const referencias = Object.entries(CAMPOS_ARCHIVO[tabla] ?? {});
            async function* json() {
              yield '[';
              for await (const fila of leer<{ json: string }>(
                sql`SELECT row_to_json(registro)::text AS json ${datos}`,
              )) {
                const valor = fila.json;
                if (
                  referencias.length ||
                  ['fichas_monitoreo', 'exportaciones_excel'].includes(tabla)
                ) {
                  const datosFila = JSON.parse(valor) as Fila;
                  for (const [campo, categorias] of referencias) {
                    const url = datosFila[campo];
                    if (!url?.startsWith('/uploads/')) continue;
                    if (categorias.includes(url.split('/')[2])) {
                      archivos.set(url, { estado: 'pendiente' });
                    } else if (!archivos.has(url)) {
                      archivos.set(url, { estado: 'ruta_no_admitida' });
                    }
                  }
                  if (tabla === 'fichas_monitoreo' && datosFila.id) {
                    const prefijo =
                      '/uploads/campo-graficos/' +
                      datosFila.id +
                      '_grafico_iluminacion_';
                    for (const url of buscarGraficos(datosFila, prefijo)) {
                      if (!archivos.has(url))
                        archivos.set(url, { estado: 'pendiente' });
                    }
                  }
                  if (tabla === 'exportaciones_excel' && datosFila.archivo) {
                    const clave = 'exportaciones_excel:' + datosFila.archivo;
                    const esperada = tenantId + '/' + datosFila.id + '.xlsx';
                    archivos.set(clave, {
                      estado:
                        datosFila.archivo === esperada
                          ? 'pendiente'
                          : 'ruta_no_admitida',
                    });
                  }
                }
                yield (cantidad++ ? ',\n' : '\n') + valor;
              }
              yield '\n]\n';
            }

            async function* csv() {
              yield exportables.map(celdaCsv).join(',') + '\r\n';
              for await (const fila of leer<{ celdas: Fila }>(sql`SELECT (
            SELECT json_object_agg(key, value) FROM json_each_text(row_to_json(registro))
          ) AS celdas ${datos}`)) {
                yield exportables
                  .map((columna) => celdaCsv(fila.celdas[columna]))
                  .join(',') + '\r\n';
              }
            }

            await agregar('datos/' + tabla + '.json', Readable.from(json()));
            await agregar('datos/' + tabla + '.csv', Readable.from(csv()));
            tablasExportadas.push({ tabla, filas: cantidad });
          }

          for await (const fila of leer<{
            id: string;
            nombre_archivo: string;
            contenido: Buffer;
          }>(
            sql`
        SELECT id, nombre_archivo, contenido FROM gas_archivos_originales
         WHERE tenant_id = ${tenantId}::uuid`,
            1,
          )) {
            const nombre =
              String(fila.nombre_archivo).split(/[\\/]/).pop() || 'original';
            const entrada =
              'archivos/gas/' +
              fila.id +
              '/' +
              nombre.replace(/[^\p{L}\p{N}_.-]/gu, '_');
            const segura = /\/\.{1,2}$/.test(entrada) ? entrada + '_' : entrada;
            await agregar(segura, fila.contenido);
            archivos.set('gas_archivos_originales:' + fila.id, {
              entrada: segura,
              estado: 'incluido',
            });
          }
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      ),
    );

    for (const [url, adjunto] of archivos) {
      if (adjunto.estado !== 'pendiente') continue;
      const excel = url.startsWith('exportaciones_excel:');
      const ruta = excel
        ? url.slice('exportaciones_excel:'.length)
        : url.slice('/uploads/'.length);
      const raiz = excel
        ? resolve(process.cwd(), 'storage', 'exportaciones')
        : resolve(process.cwd(), 'uploads');
      let archivo: string;
      try {
        archivo = await archivoLocal(raiz, ruta);
      } catch (error) {
        if (error instanceof RutaNoAdmitida)
          archivos.set(url, { estado: 'ruta_no_admitida' });
        else if ((error as NodeJS.ErrnoException).code === 'ENOENT')
          archivos.set(url, { estado: 'ausente' });
        else throw error;
        continue;
      }
      const entrada =
        (excel ? 'archivos/exportaciones_excel/' : 'archivos/uploads/') + ruta;
      await agregar(entrada, createReadStream(archivo));
      archivos.set(url, { entrada, estado: 'incluido' });
    }

    const ausentes = [...archivos.values()].filter(
      (archivo) => archivo.estado !== 'incluido',
    ).length;
    await agregar(
      'manifiesto.json',
      Buffer.from(
        JSON.stringify(
          {
            version: 1,
            organizacionId: tenantId,
            generadoEn: new Date().toISOString(),
            tablas: tablasExportadas,
            archivos: Object.fromEntries(archivos),
            archivosAusentes: ausentes,
          },
          null,
          2,
        ),
      ),
    );
    await zip.finalize();
    await salida;
    return { archivosAusentes: ausentes };
  } catch (error) {
    zip.destroy();
    await salida.catch(() => undefined);
    throw error;
  }
}

function* buscarGraficos(valor: unknown, prefijo: string): Generator<string> {
  if (typeof valor === 'string' && valor.startsWith(prefijo)) {
    yield valor;
  } else if (valor && typeof valor === 'object') {
    for (const hijo of Object.values(valor as Record<string, unknown>)) {
      yield* buscarGraficos(hijo, prefijo);
    }
  }
}
