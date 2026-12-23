import { programasFirmaPredefinida, sustentoPropio } from './propiedad-upload';
import { Injectable, NotFoundException } from '@nestjs/common';
import { readFile } from 'fs/promises';
import { extname } from 'path';
import { sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { uploadPath, validarUploadUrl } from '../../common/upload-path';
import { JwtPayload } from '../auth/jwt-payload.interface';
import {
  permisoVigentePorHibrido,
  ROLES_HIBRIDABLES,
} from '../../common/roles-hibridos';

@Injectable()
export class UploadDownloadService {
  async leer(ruta: string, actor: JwtPayload) {
    const url = `/uploads/${ruta}`;
    await this.autorizar(url, actor);
    const path = uploadPath(url);
    try {
      return { buffer: await readFile(path), extension: extname(path) };
    } catch {
      throw new NotFoundException();
    }
  }

  /** La URL debe pertenecer a una entidad del programa activo, incluso para owner. */
  async autorizar(url: string, actor: JwtPayload): Promise<void> {
    validarUploadUrl(url);
    if (!actor.programaId) throw new NotFoundException();
    const categoria = url.split('/')[2];
    const permiso =
      categoria === 'sustentos'
        ? 'cronograma:registrar_dias'
        : categoria === 'certificados'
          ? 'equipos:ver'
          : categoria === 'headcounts'
            ? 'proyectos:ver'
            : // HT-14 F-10: respaldos de ausencias (certificados médicos) y
              // habilitaciones (Anexo 4 · Certificado de Aptitud) son datos de salud:
              // solo quien puede editar al personal, no quien solo lo consulta.
              categoria === 'ausencias' || categoria === 'habilitaciones'
              ? 'personal:editar'
              : categoria === 'portadas'
                ? null
                : 'campo:fichas_ver';
    if (permiso && actor.rolNombre !== 'owner') {
      const opciones =
        permiso === 'campo:fichas_ver'
          ? [permiso, 'campo:fichas_revisar']
          : [permiso];
      let permitido = false;
      for (const opcion of opciones) {
        const [modulo, accion] = opcion.split(':');
        permitido =
          !actor.permisosTenant && ROLES_HIBRIDABLES.includes(actor.rolNombre)
            ? await permisoVigentePorHibrido(
                actor.sub,
                actor.rolNombre,
                actor.permisos ?? [],
                modulo,
                accion,
              )
            : (actor.permisos ?? []).includes(opcion);
        if (permitido) break;
      }
      if (!permitido) throw new NotFoundException();
    }
    const resultado = await db.execute(sql`
      SELECT 1 FROM (
        SELECT p.programa_id FROM proyectos p WHERE p.sustento_doc_url = ${url} AND ${categoria} = 'sustentos' AND ${sustentoPropio(url, actor.programaId)}
        UNION ALL
        SELECT p.programa_id FROM proyecto_sustentos s JOIN proyectos p ON p.id = s.proyecto_id WHERE s.doc_url = ${url} AND ${categoria} = 'sustentos' AND ${sustentoPropio(url, actor.programaId)}
        UNION ALL
        SELECT p.programa_id FROM cadenas_custodia c JOIN proyectos p ON p.id = c.proyecto_id WHERE c.archivo_pdf_url = ${url} AND ${categoria} = 'cadenas-custodia'
        UNION ALL
        SELECT p.programa_id FROM informe_versiones v JOIN informes i ON i.id = v.informe_id JOIN proyectos p ON p.id = i.proyecto_id WHERE v.archivo_url = ${url} AND ${categoria} = 'informes'
        UNION ALL
        SELECT p.programa_id FROM ficha_archivos_equipo a JOIN fichas_monitoreo f ON f.id = a.ficha_id JOIN proyectos p ON p.id = f.proyecto_id WHERE a.archivo_url = ${url} AND ${categoria} = 'monitoreo-data'
        UNION ALL
        SELECT p.programa_id FROM ficha_fotos a JOIN proyectos p ON p.id = a.proyecto_id WHERE a.foto_url = ${url} AND ${categoria} = 'monitoreo-fotos'
        UNION ALL
        SELECT p.programa_id FROM ficha_firmas a JOIN fichas_monitoreo f ON f.id = a.ficha_id JOIN proyectos p ON p.id = f.proyecto_id WHERE a.firma_imagen_url = ${url} AND ${categoria} = 'firmas'
          AND starts_with(${url}, '/uploads/firmas/' || f.id::text || '_')
        UNION ALL
        SELECT f.tenant_id FROM fichas_monitoreo f
        WHERE f.datos_agente->>'graficoReferencialUrl' = ${url}
          AND starts_with(${url}, '/uploads/campo-graficos/' || f.id::text || '_grafico_iluminacion_') AND ${categoria} = 'campo-graficos'
        UNION ALL
        SELECT upr.programa_id FROM usuarios u JOIN usuario_programa_rol upr ON upr.usuario_id = u.id WHERE upr.activo = true AND u.activo = true AND u.firma_imagen_url = ${url} AND ${categoria} = 'firmas-usuarios'
        UNION ALL
        ${programasFirmaPredefinida(url)}
        UNION ALL
        SELECT p.id FROM programas p WHERE p.imagen_url = ${url} AND ${categoria} = 'portadas'
        UNION ALL
        SELECT e.programa_id FROM certificados_calibracion c JOIN equipos e ON e.id = c.equipo_id WHERE c.archivo_pdf_url = ${url} AND ${categoria} = 'certificados'
        UNION ALL
        SELECT p.programa_id FROM proyecto_headcount_importaciones h JOIN proyectos p ON p.id = h.proyecto_id WHERE h.archivo_url = ${url} AND ${categoria} = 'headcounts'
        UNION ALL
        -- tenant_id = id del programa (programas_tenant_identidad_check, HT-20).
        SELECT a.tenant_id FROM ausencias a WHERE a.documento_respaldo_url = ${url} AND ${categoria} = 'ausencias'
        UNION ALL
        SELECT h.tenant_id FROM personal_habilitaciones h WHERE h.archivo_pdf_url = ${url} AND ${categoria} = 'habilitaciones'
        UNION ALL
        SELECT p.programa_id FROM ficha_archivos_equipo a JOIN fichas_monitoreo f ON f.id = a.ficha_id JOIN proyectos p ON p.id = f.proyecto_id WHERE a.grafica_url = ${url} AND ${categoria} = 'monitoreo-graficas'
      ) entidades WHERE programa_id = ${actor.programaId}::uuid LIMIT 1
    `);
    if (!resultado.rows.length) throw new NotFoundException();
  }
}
