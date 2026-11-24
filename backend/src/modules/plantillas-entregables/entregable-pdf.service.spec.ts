import { PDFDocument, PDFName } from 'pdf-lib';
import { EntregablePdfService } from './entregable-pdf.service';
import { plantillaHtml } from '../../pdf-worker/plantilla-html';
import {
  basePlantilla,
  aplicarAjustes,
  type PlantillaResuelta,
} from './plantilla.model';

describe('HU-29: contrato HTML y evidencia de versión para el worker HT-44', () => {
  const plantilla = (omitirVacios: boolean): PlantillaResuelta => ({
    motor: 'sigma-entregables-1',
    tipo: 'informe',
    programaId: 'programa-demo',
    agenteId: 'agente-demo',
    baseId: 'base-1',
    agenteVersionId: 'agente-2',
    versionBase: 1,
    versionAgente: 2,
    revision: 'base-1:agente-2',
    configuracion: aplicarAjustes(basePlantilla('informe'), {
      omitirVacios,
      textoLegal: 'Texto legal de ejemplo',
      orden: [
        'legal',
        'proyecto',
        'resultados',
        'resumen',
        'sustento',
        'firmas',
      ],
    }),
  });
  it('conserva el orden, cero, No y omite solo vacíos', async () => {
    const html = await plantillaHtml(
      plantilla(true),
      {
        proyecto: [
          { campos: { 'Campo vacío': '', 'Valor cero': 0, Bandera: false } },
        ],
      },
      true,
    );
    expect(html).toContain('DATOS FICTICIOS');
    expect(html).toContain('<th>Valor cero</th><td>0</td>');
    expect(html).toContain('<th>Bandera</th><td>No</td>');
    expect(html).not.toContain('Campo vacío');
    expect(html.indexOf('Texto legal de ejemplo')).toBeLessThan(
      html.indexOf('Valor cero'),
    );
  });
  it('incluye vacíos solicitados y oculta secciones; escapa texto del tenant', async () => {
    const p = plantilla(false);
    p.configuracion.secciones.legal.visible = false;
    const html = await plantillaHtml(
      p,
      {
        proyecto: [
          { campos: { Opcional: null, Ataque: '<script>alert(1)</script>' } },
        ],
      },
      false,
    );
    expect(html).toContain('<th>Opcional</th><td>Sin registrar</td>');
    expect(html).not.toContain('Texto legal de ejemplo');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
  it('conserva textos largos y condiciones de paginación HTML', async () => {
    const p = plantilla(false);
    p.configuracion.textoLegal = 'Condición legal. '.repeat(200);
    const html = await plantillaHtml(p, {}, false);
    expect(html).toContain(p.configuracion.textoLegal);
    expect(html).toContain('break-inside:avoid');
    expect(html).toContain('base v1 | agente v2');
  });
  it('adjunta snapshot, metadatos y versión a todas las páginas tras el renderizado', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    pdf.addPage();
    const buffer = await new EntregablePdfService().registrarVersion(
      Buffer.from(await pdf.save()),
      plantilla(false),
    );
    const result = await PDFDocument.load(buffer);
    expect(result.getPageCount()).toBe(2);
    expect(result.getSubject()).toContain('base v1 | agente v2');
    expect(result.catalog.has(PDFName.of('Names'))).toBe(true);
  });
});
