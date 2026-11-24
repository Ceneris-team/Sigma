import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import ExcelJS from 'exceljs';
import type { Identidad } from './identidad.dto';

export const MAX_LOGO = 2 * 1024 * 1024;

/** Decodifica contenido real, limita píxeles y elimina metadatos; nunca descarga URLs. */
export async function validarIdentidad(dato: Identidad): Promise<Identidad> {
  if (![dato.primario, dato.secundario].every((c) => /^#[0-9a-f]{6}$/i.test(c)))
    throw new BadRequestException('Los colores deben tener formato #RRGGBB.');
  if (
    [dato.encabezado, dato.pie].some(
      (t) =>
        typeof t !== 'string' ||
        t.length > 160 ||
        Array.from(t).some(
          (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
        ),
    )
  )
    throw new BadRequestException(
      'Encabezado y pie: hasta 160 caracteres, sin saltos de línea.',
    );
  if (!dato.logo) return { ...dato, logo: null };
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
    dato.logo,
  );
  if (!match || match[2].length > Math.ceil(MAX_LOGO / 3) * 4)
    throw new BadRequestException('Logo: PNG o JPEG de hasta 2 MiB.');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > MAX_LOGO || bytes.toString('base64') !== match[2])
    throw new BadRequestException('Imagen o codificación inválida.');
  try {
    const imagen = sharp(bytes, {
      limitInputPixels: 4096 * 4096,
      animated: false,
    });
    const meta = await imagen.metadata();
    if (
      meta.format !== match[1] ||
      !meta.width ||
      !meta.height ||
      meta.width > 4096 ||
      meta.height > 4096 ||
      (meta.pages ?? 1) > 1
    )
      throw new Error('Formato o dimensiones');
    const limpio = await imagen
      .rotate()
      .resize({
        width: 1024,
        height: 1024,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();
    if (limpio.length > MAX_LOGO) throw new Error('Tamaño procesado');
    return {
      ...dato,
      logo: 'data:image/png;base64,' + limpio.toString('base64'),
    };
  } catch {
    throw new BadRequestException(
      'Logo inválido: PNG/JPEG estático de hasta 4096 × 4096 píxeles.',
    );
  }
}

const color = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
// Helvetica admite español; otros alfabetos se representan con ? en el PDF.
const textoPdf = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff]/g, '?');

export async function identidadPdf(
  buffer: Buffer,
  marca: Identidad,
): Promise<Buffer> {
  const doc = await PDFDocument.load(buffer);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const logo = marca.logo
    ? await doc.embedPng(Buffer.from(marca.logo.split(',')[1], 'base64'))
    : null;
  for (const page of doc.getPages()) {
    const box = page.getMediaBox();
    const top = box.y + box.height;
    // Amplía el lienzo sin tapar contenido, mover coordenadas ni romper enlaces.
    page.setMediaBox(box.x, box.y - 32, box.width, box.height + 94);
    page.setCropBox(box.x, box.y - 32, box.width, box.height + 94);
    page.drawRectangle({
      x: box.x,
      y: top,
      width: box.width,
      height: 62,
      color: color(marca.primario),
    });
    const available = box.width - (logo ? 150 : 40);
    let title = textoPdf(marca.encabezado);
    while (title && font.widthOfTextAtSize(title, 11) > available)
      title = title.slice(0, -1);
    page.drawText(title, {
      x: box.x + 20,
      y: top + 28,
      size: 11,
      font,
      color: rgb(1, 1, 1),
    });
    if (logo) {
      const scaled = logo.scale(Math.min(100 / logo.width, 44 / logo.height));
      page.drawImage(logo, {
        x: box.x + box.width - scaled.width - 20,
        y: top + 9,
        ...scaled,
      });
    }
    page.drawRectangle({
      x: box.x,
      y: box.y - 32,
      width: box.width,
      height: 32,
      color: color(marca.secundario),
    });
    let foot = textoPdf(marca.pie);
    while (foot && font.widthOfTextAtSize(foot, 9) > box.width - 40)
      foot = foot.slice(0, -1);
    page.drawText(foot, {
      x: box.x + 20,
      y: box.y - 20,
      size: 9,
      font,
      color: rgb(1, 1, 1),
    });
  }
  return Buffer.from(await doc.save());
}

export async function identidadExcel(
  buffer: Buffer,
  marca: Identidad,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as never);
  // Una hoja nueva evita desplazar fórmulas, tablas o plantillas oficiales.
  let name = 'Identidad organizacional';
  let suffix = 1;
  while (wb.getWorksheet(name)) name = 'Identidad organizacional ' + suffix++;
  const cover = wb.addWorksheet(name);
  cover.getColumn(1).width = 95;
  cover.getRow(1).height = 65;
  cover.getCell('A1').value = marca.encabezado;
  cover.getCell('A1').alignment = { vertical: 'middle', wrapText: true };
  cover.getCell('A1').font = { size: 18, color: { argb: 'FFFFFFFF' } };
  cover.getCell('A1').fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF' + marca.primario.slice(1) },
  };
  cover.getCell('A7').value = marca.pie;
  cover.getCell('A7').font = {
    color: { argb: 'FF' + marca.secundario.slice(1) },
  };
  cover.getCell('A7').alignment = { wrapText: true };
  if (marca.logo) {
    const meta = await sharp(
      Buffer.from(marca.logo.split(',')[1], 'base64'),
    ).metadata();
    const scale = Math.min(180 / meta.width, 70 / meta.height);
    const imageId = wb.addImage({ base64: marca.logo, extension: 'png' });
    cover.addImage(imageId, {
      tl: { col: 0, row: 2 },
      ext: { width: meta.width * scale, height: meta.height * scale },
    });
  }
  for (const ws of wb.worksheets) {
    ws.properties.tabColor = { argb: 'FF' + marca.primario.slice(1) };
    // & es sintaxis de Excel: se escapa para conservar el texto literal.
    ws.headerFooter ??= {};
    ws.headerFooter.oddHeader = '&C' + marca.encabezado.replaceAll('&', '&&');
    ws.headerFooter.oddFooter = '&C' + marca.pie.replaceAll('&', '&&');
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
