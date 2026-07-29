import { createWriteStream } from 'fs';
import PDFDocument = require('pdfkit');
import { CadenasCustodiaPdfService } from './src/modules/cadenas-custodia/cadenas-custodia-pdf.service';

const svc: any = new (CadenasCustodiaPdfService as any)();
const doc = new PDFDocument({ size: 'A4', margin: 32 });
doc.pipe(createWriteStream(process.argv[2]));
let y = 60;
y = svc._drawRow3Inline(doc, y, 'EMPRESA', 'Cliente de Prueba', 'SEDE', 'TARMA', 'FECHA', '29/07/2026');
y += 14;
y = svc._drawRow2MergedLeftStackedRightInline(
  doc,
  y,
  'HORAS DE EXPOSICIÓN',
  '12h',
  'TIEMPO DE EVALUACIÓN',
  '12h',
  'HORA DE INICIO',
  '08:00',
  'HORA DE FINALIZACIÓN',
  '17:00',
);
y = svc._drawRow2Inline(
  doc,
  y,
  'L.M.P.',
  '83.0000 dB(A)',
  Math.round((595.28 - 64) * 0.28),
  36,
  'TASA DE CAMBIO / PONDERACIÓN / RESPUESTA',
  '3 dB / A / SLOW',
  140,
);
y = svc._drawEquipoRowInline(
  doc,
  y,
  'DOSÍMETRO (MARCA / MODELO)',
  'Dosimetro de ruido SPARK 706RC de Larson Davis s/n: 21767',
  '21767',
);
y = svc._drawEquipoRowInline(
  doc,
  y,
  'CALIBRADOR (MARCA / MODELO)',
  'Calibrador de Flujo medio (Chek-Mate) 0.50-5 L/Min,certificado NIST s/n 22554008',
  '22554008',
);
doc.end();
