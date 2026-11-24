import sharp from 'sharp';
import ExcelJS from 'exceljs';
import { PDFDocument, PDFName, PDFDict, PDFArray } from 'pdf-lib';
import { IdentidadDto } from './identidad.dto';
import {
  identidadExcel,
  identidadPdf,
  validarIdentidad,
  MAX_LOGO,
} from './identidad.archivos';
const base = () =>
  Object.assign(new IdentidadDto(), {
    encabezado: 'Organización QA',
    pie: 'Pie & literal',
    primario: '#123456',
    secundario: '#654321',
  });
const png = async () =>
  'data:image/png;base64,' +
  (
    await sharp({
      create: { width: 12, height: 8, channels: 4, background: '#ff0000' },
    })
      .png()
      .toBuffer()
  ).toString('base64');
describe('HU-30 / SIG-490..492', () => {
  it('normaliza un PNG real sin metadatos', async () => {
    const result = await validarIdentidad({ ...base(), logo: await png() });
    const meta = await sharp(
      Buffer.from(result.logo!.split(',')[1], 'base64'),
    ).metadata();
    expect(meta).toMatchObject({ format: 'png', width: 12, height: 8 });
    expect(meta.exif).toBeUndefined();
  });
  it('acepta JPEG y lo convierte a PNG', async () => {
    const jpg = await sharp({
      create: { width: 10, height: 10, channels: 3, background: '#fff' },
    })
      .jpeg()
      .toBuffer();
    expect(
      (
        await validarIdentidad({
          ...base(),
          logo: 'data:image/jpeg;base64,' + jpg.toString('base64'),
        })
      ).logo,
    ).toMatch(/^data:image\/png/);
  });
  it.each([
    'https://otro/logo.png',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'data:image/png;base64,YmFzdXJh',
    'data:image/jpeg;base64,a===',
  ])('rechaza imagen inválida %s', async (logo) => {
    await expect(validarIdentidad({ ...base(), logo })).rejects.toThrow();
  });
  it('rechaza MIME falso', async () => {
    await expect(
      validarIdentidad({
        ...base(),
        logo: (await png()).replace('image/png', 'image/jpeg'),
      }),
    ).rejects.toThrow();
  });
  it('rechaza dimensiones excesivas', async () => {
    const bytes = await sharp({
      create: { width: 4097, height: 1, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    await expect(
      validarIdentidad({
        ...base(),
        logo: 'data:image/png;base64,' + bytes.toString('base64'),
      }),
    ).rejects.toThrow();
  });
  it('rechaza más de 2 MiB', async () => {
    await expect(
      validarIdentidad({
        ...base(),
        logo:
          'data:image/png;base64,' +
          Buffer.alloc(MAX_LOGO + 1).toString('base64'),
      }),
    ).rejects.toThrow();
  });
  it.each([
    { primario: 'red' },
    { secundario: '#123' },
    { encabezado: 'a\nb' },
    { pie: 'x'.repeat(161) },
  ])('valida campos %j', async (cambio) => {
    await expect(validarIdentidad({ ...base(), ...cambio })).rejects.toThrow();
  });
  it('permite quitar logo', async () => {
    expect((await validarIdentidad(base())).logo).toBeNull();
  });
  it('PDF conserva páginas, enlaces y contenido; añade imagen y espacio sin solapar', async () => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < 2; i++) {
      const page = doc.addPage([600, 800]);
      page.drawText('Contenido original', { x: 20, y: 100 });
      page.node.set(
        PDFName.of('Annots'),
        doc.context.obj([
          doc.context.register(
            doc.context.obj({
              Type: 'Annot',
              Subtype: 'Link',
              Rect: [20, 90, 200, 115],
            }),
          ),
        ]),
      );
    }
    const result = await identidadPdf(
      Buffer.from(await doc.save()),
      await validarIdentidad({ ...base(), logo: await png() }),
    );
    const branded = await PDFDocument.load(result);
    expect(branded.getPageCount()).toBe(2);
    for (const page of branded.getPages()) {
      expect(page.getMediaBox()).toEqual({
        x: 0,
        y: -32,
        width: 600,
        height: 894,
      });
      const ann = page.node
        .lookup(PDFName.of('Annots'), PDFArray)
        .lookup(0, PDFDict);
      expect(
        ann
          .lookup(PDFName.of('Rect'), PDFArray)
          .asArray()
          .map((x) => x.toString()),
      ).toEqual(['20', '90', '200', '115']);
      expect(
        page.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).keys()
          .length,
      ).toBeGreaterThan(0);
      expect(page.node.Contents()).toBeDefined();
    }
  });
  it('Excel conserva fórmulas, valores y primera hoja; incluye colores y logo visibles', async () => {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('Datos');
    sheet.getCell('A1').value = 'Datos';
    sheet.getCell('A2').value = 42;
    sheet.getCell('B2').value = { formula: 'A2*2', result: 84 };
    const result = await identidadExcel(
      Buffer.from(await wb.xlsx.writeBuffer()),
      await validarIdentidad({ ...base(), logo: await png() }),
    );
    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(result as never);
    expect(loaded.getWorksheet('Datos')!.getCell('A2').value).toBe(42);
    expect(loaded.getWorksheet('Datos')!.getCell('B2').formula).toBe('A2*2');
    expect(loaded.getWorksheet('Datos')!.headerFooter.oddFooter).toBe(
      '&CPie && literal',
    );
    const cover = loaded.getWorksheet('Identidad organizacional')!;
    expect(cover.getCell('A1').text).toBe('Organización QA');
    expect(cover.getCell('A1').fill).toMatchObject({
      fgColor: { argb: 'FF123456' },
    });
    expect(cover.getImages()).toHaveLength(1);
    expect(loaded.worksheets[0].name).toBe('Datos');
  });
});
