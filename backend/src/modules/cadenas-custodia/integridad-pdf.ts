import { createHash, randomBytes } from 'node:crypto';
import { ServiceUnavailableException } from '@nestjs/common';
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';

export const PATRON_TOKEN_VERIFICACION = /^[A-Za-z0-9_-]{43}$/;

export function sha256(datos: Buffer | string): string {
  return createHash('sha256').update(datos).digest('hex');
}

export function crearEnlaceVerificacion() {
  const token = randomBytes(32).toString('base64url');
  const origen = process.env.APP_URL?.trim() ||
    (process.env.NODE_ENV === 'production' ? undefined : 'http://localhost:3000');
  try {
    const url = new URL(origen ?? '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error();
    return { token, enlace: new URL(`/verificar-documento/${token}`, url).href };
  } catch {
    throw new ServiceUnavailableException('Falta configurar la dirección pública de SIGMA (APP_URL).');
  }
}

/** El enlace se incrusta antes del hash. El PDF conserva sus páginas y formularios. */
export async function incluirVerificacion(pdf: Buffer, enlace: string, firmadoEn: string): Promise<Buffer> {
  const documento = await PDFDocument.load(pdf, { updateMetadata: false });
  const pagina = documento.addPage([595.28, 260]);
  const normal = await documento.embedFont(StandardFonts.Helvetica);
  const negrita = await documento.embedFont(StandardFonts.HelveticaBold);
  const fondo = rgb(0.05, 0.16, 0.25);
  const azul = rgb(0.05, 0.30, 0.60);
  pagina.drawText('Verificación del documento', { x: 38, y: 206, size: 22, font: negrita, color: fondo });
  pagina.drawText(`Firma registrada en SIGMA · ${firmadoEn}`, {
    x: 38, y: 174, size: 11, font: normal, color: fondo,
  });
  const texto = 'Verificar la integridad de este PDF';
  pagina.drawText(texto, { x: 38, y: 132, size: 13, font: negrita, color: azul });
  const link = documento.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [36, 128, 40 + negrita.widthOfTextAtSize(texto, 13), 147],
    Border: [0, 0, 0],
    A: { Type: 'Action', S: 'URI', URI: PDFString.of(enlace) },
  });
  pagina.node.set(PDFName.of('Annots'), documento.context.obj([documento.context.register(link)]));
  // El texto permite verificar también desde una copia impresa.
  const ancho = 519;
  let linea = '';
  let y = 101;
  for (const caracter of enlace) {
    if (normal.widthOfTextAtSize(linea + caracter, 10) > ancho) {
      pagina.drawText(linea, { x: 38, y, size: 10, font: normal, color: fondo });
      linea = '';
      y -= 15;
    }
    linea += caracter;
  }
  if (linea) pagina.drawText(linea, { x: 38, y, size: 10, font: normal, color: fondo });
  return Buffer.from(await documento.save({ updateFieldAppearances: false }));
}
