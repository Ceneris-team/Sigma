import ExcelJS from 'exceljs';
import {
  PDFDocument,
  PDFArray,
  PDFDict,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
} from 'pdf-lib';
import { conservarDefinicionEnArchivo } from './version-agente-export.service';

describe('HU-26 · definición de agente en el archivo exportado', () => {
  const original = {
    nombre: 'Dosimetría de prueba',
    version: 1,
    versionId: 'revision-1',
    descripcion: 'Definición original',
    autor: 'Revisor ficticio',
  };
  it('adjunta la definición original al PDF sin cambiar sus páginas', async () => {
    const entrada = await PDFDocument.create();
    entrada.addPage([200, 300]);
    const salida = await conservarDefinicionEnArchivo(
      Buffer.from(await entrada.save()),
      'ficha.pdf',
      original,
    );
    const doc = await PDFDocument.load(salida);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getSize()).toEqual({ width: 200, height: 300 });
    const nombres = doc.catalog
      .lookup(PDFName.of('Names'), PDFDict)
      .lookup(PDFName.of('EmbeddedFiles'), PDFDict)
      .lookup(PDFName.of('Names'), PDFArray);
    const archivo = nombres
      .lookup(1, PDFDict)
      .lookup(PDFName.of('EF'), PDFDict)
      .lookup(PDFName.of('F'), PDFRawStream);
    expect(
      JSON.parse(
        Buffer.from(decodePDFRawStream(archivo).decode()).toString('utf8'),
      ),
    ).toEqual(original);
  });
  it('conserva celdas, fórmulas y estilos del Excel y añade evidencia fuera de la impresión', async () => {
    const entrada = new ExcelJS.Workbook();
    const hoja = entrada.addWorksheet('Cadena');
    hoja.getCell('A1').value = 'Datos de campo';
    hoja.getCell('A2').value = { formula: '1+2', result: 3 };
    hoja.getCell('A1').font = { bold: true };
    hoja.pageSetup.printArea = 'A1:B10';
    const salida = await conservarDefinicionEnArchivo(
      Buffer.from(await entrada.xlsx.writeBuffer()),
      'ficha.xlsx',
      original,
    );
    const doc = new ExcelJS.Workbook();
    await doc.xlsx.load(salida as never);
    expect(doc.getWorksheet('Cadena')?.getCell('A1').value).toBe(
      'Datos de campo',
    );
    expect(doc.getWorksheet('Cadena')?.getCell('A1').font.bold).toBe(true);
    expect(doc.getWorksheet('Cadena')?.getCell('A2').value).toEqual({
      formula: '1+2',
      result: 3,
    });
    expect(doc.getWorksheet('Cadena')?.pageSetup.printArea).toBe('A1:B10');
    const auditoria = doc.getWorksheet('Definición del agente');
    expect(auditoria?.state).toBe('veryHidden');
    expect(auditoria?.getColumn(2).values).toContain('Definición original');
  });
});
