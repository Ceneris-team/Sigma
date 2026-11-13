import { PDFDocument, PDFName } from 'pdf-lib';
import parseModule from 'pdf-parse/lib/pdf-parse.js';
import { EntregablePdfService } from './entregable-pdf.service';
import {
  basePlantilla,
  aplicarAjustes,
  type PlantillaResuelta,
} from './plantilla.model';
// pdf-parse sin ruta de fichero utiliza únicamente su función de análisis.
const parse = parseModule as (
  buffer: Uint8Array,
) => Promise<{ text: string; numpages: number }>;
const parsePdf = (buffer: Buffer) => parse(new Uint8Array(buffer));

describe('HU-29 · PDF real', () => {
  const service = new EntregablePdfService();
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
  it('usa el orden configurado, conserva cero y No, y omite solo campos vacíos', async () => {
    const buffer = await service.generar(
      plantilla(true),
      {
        proyecto: [
          { campos: { 'Campo vacío': '', 'Valor cero': 0, Bandera: false } },
        ],
      },
      true,
    );
    const { text } = await parsePdf(buffer);
    expect(text).toContain('DATOS FICTICIOS');
    expect(text).toContain('Valor cero: 0');
    expect(text).toContain('Bandera: No');
    expect(text).not.toContain('Campo vacío');
    expect(text.indexOf('Texto legal de ejemplo')).toBeLessThan(
      text.indexOf('Valor cero'),
    );
    const pdf = await PDFDocument.load(buffer);
    expect(pdf.getSubject()).toContain('base v1 | agente v2');
    expect(pdf.catalog.has(PDFName.of('Names'))).toBe(true);
  });
  it('muestra vacíos cuando se solicita y oculta secciones desactivadas', async () => {
    const p = plantilla(false);
    p.configuracion.secciones.legal.visible = false;
    const { text } = await parsePdf(
      await service.generar(p, { proyecto: [{ campos: { Opcional: null } }] }),
    );
    expect(text).toContain('Opcional: Sin registrar');
    expect(text).not.toContain('Texto legal de ejemplo');
  });
  it('pagina textos legales largos y registra versión visible en todas las páginas', async () => {
    const p = plantilla(false);
    p.configuracion.textoLegal = 'Condición de prueba para el cliente. '.repeat(
      200,
    );
    const { text, numpages } = await parsePdf(await service.generar(p, {}));
    expect(numpages).toBeGreaterThan(1);
    expect(text.match(/base v1 \| agente v2/g)?.length).toBe(numpages);
  });
});
