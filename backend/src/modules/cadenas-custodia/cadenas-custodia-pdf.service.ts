import { Injectable } from '@nestjs/common';
import PDFDocument = require('pdfkit');

interface CadenaCustodiaItemPdf {
  numeroMuestra: number;
  fechaMuestra: string;
  horaMuestra: string | null;
  dniTrabajador: string | null;
  nombreTrabajador: string | null;
  puestoTrabajador: string | null;
  areaTrabajador: string | null;
  puntoMonitoreo: string | null;
  valorMedido: string | null;
  valorTwa: string | null;
  unidad: string;
  limitePermisible: string | null;
  superaLimite: boolean;
  numeroSerieEquipo: string | null;
}

interface CadenaCustodiaPdfData {
  id: string;
  codigo: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  sedeNombre: string | null;
  agenteNombre: string;
  periodoInicio: string;
  periodoFin: string;
  totalFichas: number;
  totalMuestras: number;
  generadoEn: string;
  firmadoEn: string | null;
  hashDocumento: string | null;
  items: CadenaCustodiaItemPdf[];
}

interface DosimetriaPdfExtras {
  datosAgente?: Record<string, unknown>;
  ficha?: {
    valorMin: string | null;
    valorMax: string | null;
    valorPico: string | null;
    valorTwa: string | null;
    dniEvaluado: string | null;
    nombreEvaluado: string | null;
  };
}

@Injectable()
export class CadenasCustodiaPdfService {
  async generarDosimetria(cadena: CadenaCustodiaPdfData & DosimetriaPdfExtras): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        doc.fontSize(16).font('Helvetica-Bold').text('CADENA DE CUSTODIA — DOSIMETRÍA DE RUIDO', { align: 'center' });
        doc.fontSize(10).font('Helvetica').text('CENERIS — Servicios de Higiene Ocupacional', { align: 'center' });
        doc.fontSize(9).fillColor('gray').text(`Documento ${cadena.codigo}`, { align: 'center' });
        doc.fillColor('black').moveDown(0.5);

        this._infoGeneral(doc, cadena);
        this._dosimetriaTecnico(doc, cadena.datosAgente ?? {}, cadena.ficha);
        this._items(doc, cadena.items);
        this._firma(doc, cadena);

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  private _dosimetriaTecnico(
    doc: PDFKit.PDFDocument,
    datos: Record<string, unknown>,
    ficha?: DosimetriaPdfExtras['ficha'],
  ) {
    doc.moveDown(0.3);
    doc.fontSize(10).font('Helvetica-Bold').text('Parámetros técnicos — Dosimetría');
    doc.font('Helvetica').fontSize(8);
    const filas: [string, string][] = [
      ['Respuesta', String(datos['respuesta'] ?? '-')],
      ['Tasa de cambio', String(datos['tasaCambio'] ?? '-')],
      ['Ponderación', String(datos['ponderacion'] ?? '-')],
      ['Pre-calibración dB(A)', String(datos['precalibracionDb'] ?? datos['precalibracion'] ?? '-')],
      ['Post-calibración dB(A)', String(datos['postcalibracionDb'] ?? '-')],
      ['Período evaluación', String(datos['periodoEvaluacion'] ?? '-')],
      ['Estrategia muestreo', String(datos['estrategiaMuestreo'] ?? '-')],
      ['L máx', ficha?.valorMax ?? '-'],
      ['L mín', ficha?.valorMin ?? '-'],
      ['L pico', ficha?.valorPico ?? '-'],
      ['LpAeqT / TWA', ficha?.valorTwa ?? String(datos['lpAeqT'] ?? '-')],
      ['DOSIS (%)', String(datos['dosisPorcentaje'] ?? '-')],
      ['TWA(12) dB(A)', String(datos['twa12DbA'] ?? '-')],
      ['Actividades', String(datos['actividadesMedicion'] ?? '-')],
      ['Fuentes de ruido', String(datos['fuentesRuido'] ?? datos['fuenteRuido'] ?? '-')],
    ];
    for (const [k, v] of filas) {
      doc.text(`${k}: ${v}`);
    }
    doc.moveDown(0.5);
  }

  async generar(cadena: CadenaCustodiaPdfData): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        this._encabezado(doc, cadena);
        this._infoGeneral(doc, cadena);
        this._items(doc, cadena.items);
        this._firma(doc, cadena);

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  private _encabezado(doc: PDFKit.PDFDocument, c: CadenaCustodiaPdfData) {
    doc
      .fontSize(16)
      .font('Helvetica-Bold')
      .text('CADENA DE CUSTODIA', { align: 'center' });
    doc
      .fontSize(10)
      .font('Helvetica')
      .text('CENERIS — Servicios de Higiene Ocupacional', { align: 'center' });
    doc
      .fontSize(9)
      .fillColor('gray')
      .text(`Documento ${c.codigo} · Generado el ${c.generadoEn}`, { align: 'center' });
    doc.fillColor('black');
    doc.moveDown(0.5);
  }

  private _infoGeneral(doc: PDFKit.PDFDocument, c: CadenaCustodiaPdfData) {
    const left = 40;
    const right = 320;
    const lineH = 16;
    let y = doc.y;

    doc.fontSize(10).font('Helvetica-Bold');
    doc.text('Proyecto:', left, y);
    doc.font('Helvetica').text(`${c.proyectoCodigo ?? ''} — ${c.proyectoNombre}`, right, y);
    y += lineH;
    doc.font('Helvetica-Bold').text('Agente:', left, y);
    doc.font('Helvetica').text(c.agenteNombre, right, y);
    y += lineH;
    doc.font('Helvetica-Bold').text('Sede:', left, y);
    doc.font('Helvetica').text(c.sedeNombre ?? '-', right, y);
    y += lineH;
    doc.font('Helvetica-Bold').text('Período:', left, y);
    doc.font('Helvetica').text(`${c.periodoInicio}  a  ${c.periodoFin}`, right, y);
    y += lineH;
    doc.font('Helvetica-Bold').text('Total fichas:', left, y);
    doc.font('Helvetica').text(String(c.totalFichas), right, y);
    y += lineH;
    doc.font('Helvetica-Bold').text('Total muestras:', left, y);
    doc.font('Helvetica').text(String(c.totalMuestras), right, y);
    y += lineH;

    doc.moveTo(left, y + 4).lineTo(555, y + 4).stroke();
    doc.y = y + 12;
  }

  private _items(doc: PDFKit.PDFDocument, items: CadenaCustodiaItemPdf[]) {
    doc.moveDown(0.5);
    doc.fontSize(10).font('Helvetica-Bold').text('Detalle de muestras');
    doc.moveDown(0.3);

    const headers = ['N°', 'Fecha', 'DNI', 'Trabajador', 'Puesto / Área', 'TWA', 'Unidad', 'LMP', 'Serie'];
    const widths = [25, 60, 50, 110, 110, 50, 40, 50, 60];
    const left = 40;
    const startY = doc.y;

    doc.fontSize(8).font('Helvetica-Bold');
    let x = left;
    headers.forEach((h, i) => {
      doc.text(h, x, startY, { width: widths[i], align: 'left' });
      x += widths[i];
    });

    doc.moveTo(left, startY + 12).lineTo(555, startY + 12).stroke();
    doc.y = startY + 16;

    doc.font('Helvetica').fontSize(7.5);
    for (const it of items) {
      if (doc.y > 740) {
        doc.addPage();
        doc.y = 40;
      }
      const rowY = doc.y;
      const cells = [
        String(it.numeroMuestra),
        it.fechaMuestra,
        it.dniTrabajador ?? '-',
        (it.nombreTrabajador ?? '-').slice(0, 30),
        (it.puestoTrabajador ?? it.areaTrabajador ?? '-').slice(0, 30),
        it.valorTwa ?? '-',
        it.unidad,
        it.limitePermisible ?? '-',
        it.numeroSerieEquipo ?? '-',
      ];
      let cx = left;
      cells.forEach((c, i) => {
        doc.text(c, cx, rowY, { width: widths[i], align: 'left' });
        cx += widths[i];
      });
      doc.y = rowY + 12;
    }
  }

  private _firma(doc: PDFKit.PDFDocument, c: CadenaCustodiaPdfData) {
    doc.moveDown(1.5);
    if (doc.y > 700) doc.addPage();

    const left = 40;
    const right = 320;
    const y = doc.y;

    doc.fontSize(10).font('Helvetica-Bold');
    doc.text('_____________________________', left, y);
    doc.text('_____________________________', right, y);
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(9);
    doc.text('Firma del Responsable de Campo', left);
    doc.text('Firma del Representante Legal — CENERIS', right);
    doc.moveDown(0.3);
    doc.fontSize(8).fillColor('gray');
    doc.text(`San Martín S.A.C. es subservicio de CENERIS S.A.C.`, left);
    doc.text(`Fecha: ${new Date().toISOString().slice(0, 10)}`, right);
    if (c.hashDocumento) {
      doc.moveDown(0.3);
      doc.text(`Hash SHA-256: ${c.hashDocumento}`, left, doc.y, { width: 515 });
    }
    if (c.firmadoEn) {
      doc.fillColor('green').text(`FIRMADO el ${c.firmadoEn}`, left, doc.y, { width: 515 });
    }
    doc.fillColor('black');
  }
}
