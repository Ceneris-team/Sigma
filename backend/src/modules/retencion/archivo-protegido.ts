import { sql } from 'drizzle-orm';

/** Referencias globales: un archivo puede usarse en varias organizaciones. */
export const archivoProtegidoSql = (url: string) => sql`SELECT
  EXISTS(SELECT 1 FROM retencion_recursos_vivos WHERE ${url}=ANY(urls)) OR
  EXISTS(SELECT 1 FROM usuarios WHERE firma_imagen_url=${url}) OR
  EXISTS(SELECT 1 FROM programas WHERE imagen_url=${url}) OR
  EXISTS(SELECT 1 FROM certificados_calibracion WHERE archivo_pdf_url=${url}) OR
  EXISTS(SELECT 1 FROM retencion_archivos_pendientes q JOIN retencion_recursos r ON r.id=q.recurso_registro_id
    WHERE q.url=${url} AND retencion_bloqueado(r.programa_id,r.tipo,r.fuente,r.recurso_id,r.ancestros)) AS protegido`;
