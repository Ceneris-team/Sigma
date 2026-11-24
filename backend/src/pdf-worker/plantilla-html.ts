import { readFile, stat } from 'node:fs/promises';
import sharp from 'sharp';
import { optionalUploadPath } from '../common/upload-path';
import type { DatosEntregable } from '../modules/plantillas-entregables/entregable-pdf.service';
import {
  esVacio,
  etiquetaVersion,
  type PlantillaResuelta,
} from '../modules/plantillas-entregables/plantilla.model';
import { documentoHtml, escaparHtml as e } from './html';

async function imagen(url: string): Promise<string> {
  const archivo = optionalUploadPath(url);
  if (!archivo) return '';
  try {
    if ((await stat(archivo)).size > 10 * 1024 * 1024)
      return '<p>Evidencia visual demasiado grande; consulte el original.</p>';
    const entrada = await readFile(archivo);
    if (entrada.length > 10 * 1024 * 1024)
      return '<p>Evidencia visual demasiado grande; consulte el original.</p>';
    const bytes = await sharp(entrada, { limitInputPixels: 20000000 })
      .resize({
        width: 1200,
        height: 1200,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();
    return (
      '<img alt="Evidencia o firma" src="data:image/png;base64,' +
      bytes.toString('base64') +
      '">'
    );
  } catch {
    return '<p>Evidencia visual no compatible; consulte el original.</p>';
  }
}
export async function plantillaHtml(
  plantilla: PlantillaResuelta,
  datos: DatosEntregable,
  preview: boolean,
): Promise<string> {
  const c = plantilla.configuracion;
  let body =
    '<h1>' +
    e(c.titulo) +
    '</h1><p>' +
    (preview
      ? 'VISTA PREVIA · DATOS FICTICIOS · SIN VALIDEZ'
      : 'SIGMA · Entregable de monitoreo') +
    '</p>';
  for (const key of c.orden) {
    const seccion = c.secciones[key];
    if (!seccion.visible) continue;
    const bloques =
      key === 'legal'
        ? [{ campos: { Texto: c.textoLegal }, imagenes: [] }]
        : (datos[key] ?? []);
    let content = '';
    for (const b of bloques) {
      const campos = Object.entries(b.campos).filter(
        ([, v]) => !c.omitirVacios || !esVacio(v),
      );
      if (c.omitirVacios && !campos.length && !b.imagenes?.length) continue;
      if (b.titulo) content += '<h3>' + e(b.titulo) + '</h3>';
      content +=
        '<table>' +
        campos
          .map(
            ([k, v]) =>
              '<tr><th>' +
              e(k) +
              '</th><td>' +
              e(
                esVacio(v)
                  ? 'Sin registrar'
                  : typeof v === 'boolean'
                    ? v
                      ? 'Sí'
                      : 'No'
                    : v,
              ) +
              '</td></tr>',
          )
          .join('') +
        '</table>';
      for (const url of b.imagenes ?? [])
        content += '<figure>' + (await imagen(url)) + '</figure>';
    }
    if (!content && c.omitirVacios) continue;
    body +=
      '<section><h2>' +
      e(seccion.titulo) +
      '</h2>' +
      (content || '<p>Sin datos registrados.</p>') +
      '</section>';
  }
  return documentoHtml(
    c.titulo,
    body + '<p>' + e(etiquetaVersion(plantilla)) + '</p>',
  );
}
