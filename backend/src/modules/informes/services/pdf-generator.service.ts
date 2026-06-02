import { Injectable } from '@nestjs/common';
import { existsSync } from 'fs';
import { join } from 'path';
import PDFDocument from 'pdfkit';

/* ═══════════════════════════════════════════════════════════════════════════
   Tipos de datos que recibe el generador
   ═══════════════════════════════════════════════════════════════════════════ */

export interface FichaData {
  fechaCampo: string;
  horaInicio: string;
  horaFin: string;
  nombreEvaluado: string | null;
  dniEvaluado: string | null;
  puestoEvaluado: string | null;
  areaEvaluado: string | null;
  puntoMonitoreo: string | null;
  valorMin: string | null;
  valorMax: string | null;
  valorPico: string | null;
  valorTwa: string | null;
  unidad: string;
  limitePermisible: string | null;
  superaLimite: boolean;
  notasCampo: string | null;
}

export interface ProyectoData {
  nombre: string;
  codigo: string | null;
  cliente: string;
  sede: string;
  fechaInicio: string;
  fechaFin: string;
}

export interface AgenteData {
  nombre: string;
  descripcion: string | null;
}

export interface FirmaInformeData {
  fichaId: string;
  rolFirmante: string;
  nombreFirmante: string | null;
  dniFirmante: string | null;
  firmaImagenUrl: string;
  firmadoEn: string | null;
  fechaCampo: string;
  nombreEvaluado: string | null;
  dniEvaluado: string | null;
}

export interface InformePayload {
  proyecto: ProyectoData;
  agente: AgenteData;
  fichas: FichaData[];
  firmas?: FirmaInformeData[];
  generadoPor: string;
  generadoEn: string;
  esPrevisualizacion?: boolean;
}

/* ═══════════════════════════════════════════════════════════════════════════
   Paleta de colores SIGMA
   ═══════════════════════════════════════════════════════════════════════════ */

const COLORS = {
  navy: '#0B2341',
  navyLight: '#1a3a5c',
  gold: '#C9A227',
  goldLight: '#E5C158',
  white: '#FFFFFF',
  grayDark: '#334155',
  grayMedium: '#64748B',
  grayLight: '#E2E8F0',
  danger: '#DC2626',
  success: '#059669',
  bgLight: '#F8FAFC',
};

/* ═══════════════════════════════════════════════════════════════════════════
   Constantes de layout (A4 = 595.28 x 841.89 pts)
   ═══════════════════════════════════════════════════════════════════════════ */

const PAGE = { w: 595.28, h: 841.89, margin: 50 };
const USABLE_W = PAGE.w - PAGE.margin * 2;

@Injectable()
export class PdfGeneratorService {
  /**
   * Genera un PDF profesional de Informe Técnico y lo devuelve como Buffer.
   */
  async generarPdf(payload: InformePayload): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      const doc = new PDFDocument({ margin: PAGE.margin, size: 'A4' });

      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      this._renderDocument(doc, payload);
      doc.end();
    });
  }

  /* ─────────────────────────────────────────────────────────────────────── */

  private _renderDocument(doc: PDFKit.PDFDocument, p: InformePayload) {
    let y = this._drawHeader(doc, p);

    if (p.esPrevisualizacion) {
      y = this._drawWatermark(doc, y);
    }

    y = this._drawProjectInfo(doc, y, p);
    y = this._drawSummaryBox(doc, y, p);
    y = this._drawFichasTable(doc, y, p);

    if (p.fichas.length === 0) {
      y = this._drawNoDataMessage(doc, y);
    }

    if (p.firmas && p.firmas.length > 0) {
      y = this._drawFirmasSection(doc, y, p);
    }

    this._drawFooter(doc, p);
  }

  /* ── HEADER ──────────────────────────────────────────────────────────── */

  private _drawHeader(doc: PDFKit.PDFDocument, p: InformePayload): number {
    const headerH = 110;

    // Fondo degradado simulado con rectángulos
    doc.rect(0, 0, PAGE.w, headerH).fill(COLORS.navy);
    doc.rect(0, headerH - 3, PAGE.w, 3).fill(COLORS.gold);

    // Título del informe
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(20);
    doc.text('INFORME TÉCNICO', PAGE.margin, 22, { width: USABLE_W });

    // Subtítulo (agente)
    doc.fillColor(COLORS.goldLight).font('Helvetica').fontSize(13);
    doc.text(p.agente.nombre.toUpperCase(), PAGE.margin, 48, { width: USABLE_W });

    // Info derecha
    const rightX = PAGE.w - PAGE.margin - 160;
    doc.fillColor(COLORS.grayLight).fontSize(9).font('Helvetica');
    doc.text(`Código: ${p.proyecto.codigo || 'N/A'}`, rightX, 22, { width: 160, align: 'right' });
    doc.text(`Generado: ${this._fmtDate(p.generadoEn)}`, rightX, 38, { width: 160, align: 'right' });
    if (p.esPrevisualizacion) {
      doc.fillColor(COLORS.goldLight).font('Helvetica-Bold');
      doc.text('BORRADOR / PREVISUALIZACIÓN', rightX, 56, { width: 160, align: 'right' });
    }

    return headerH + 20;
  }

  /* ── WATERMARK ───────────────────────────────────────────────────────── */

  private _drawWatermark(doc: PDFKit.PDFDocument, y: number): number {
    doc.save();
    doc.rotate(-35, { origin: [PAGE.w / 2, PAGE.h / 2] });
    doc.fillColor('#DC2626').fontSize(60).font('Helvetica-Bold').opacity(0.12);
    doc.text('BORRADOR', 0, PAGE.h / 2 - 30, { align: 'center', width: PAGE.w });
    doc.restore();
    return y;
  }

  /* ── PROJECT INFO ────────────────────────────────────────────────────── */

  private _drawProjectInfo(doc: PDFKit.PDFDocument, y: number, p: InformePayload): number {
    const boxH = 72;
    doc.roundedRect(PAGE.margin, y, USABLE_W, boxH, 4).fillAndStroke(COLORS.bgLight, COLORS.grayLight);

    const cols = [
      { label: 'PROYECTO', value: p.proyecto.nombre },
      { label: 'CLIENTE', value: p.proyecto.cliente },
      { label: 'SEDE', value: p.proyecto.sede },
      { label: 'PERÍODO', value: `${this._fmtDate(p.proyecto.fechaInicio)} - ${this._fmtDate(p.proyecto.fechaFin)}` },
    ];

    const colW = USABLE_W / cols.length;
    cols.forEach((c, i) => {
      const x = PAGE.margin + i * colW + 10;
      doc.fillColor(COLORS.grayMedium).fontSize(8).font('Helvetica-Bold');
      doc.text(c.label, x, y + 12);
      doc.fillColor(COLORS.navy).fontSize(10).font('Helvetica');
      doc.text(c.value, x, y + 26, { width: colW - 20 });
    });

    return y + boxH + 16;
  }

  /* ── SUMMARY BOX ─────────────────────────────────────────────────────── */

  private _drawSummaryBox(doc: PDFKit.PDFDocument, y: number, p: InformePayload): number {
    const fichas = p.fichas;
    const total = fichas.length;
    const superan = fichas.filter((f) => f.superaLimite).length;
    const avgTwa = this._calcAvg(fichas.map((f) => f.valorTwa));
    const avgPico = this._calcAvg(fichas.map((f) => f.valorPico));

    const stats = [
      { label: 'Total fichas', value: String(total) },
      { label: 'Superan límite', value: String(superan), color: superan > 0 ? COLORS.danger : COLORS.success },
      { label: 'Prom. TWA', value: avgTwa ? `${avgTwa} ${fichas[0]?.unidad || ''}` : 'N/A' },
      { label: 'Prom. Pico', value: avgPico ? `${avgPico} ${fichas[0]?.unidad || ''}` : 'N/A' },
    ];

    const boxH = 58;
    const statW = USABLE_W / stats.length;

    stats.forEach((s, i) => {
      const x = PAGE.margin + i * statW;
      // Card background
      doc.roundedRect(x, y, statW - 6, boxH, 3)
        .fillAndStroke(COLORS.white, COLORS.grayLight);

      doc.fillColor(COLORS.grayMedium).fontSize(8).font('Helvetica');
      doc.text(s.label, x + 10, y + 10);

      const valColor = s.color || COLORS.navy;
      doc.fillColor(valColor).fontSize(16).font('Helvetica-Bold');
      doc.text(s.value, x + 10, y + 26);
    });

    return y + boxH + 16;
  }

  /* ── FICHAS TABLE ────────────────────────────────────────────────────── */

  private _drawFichasTable(doc: PDFKit.PDFDocument, y: number, p: InformePayload): number {
    const fichas = p.fichas;
    if (fichas.length === 0) return y;

    const headers = ['Fecha', 'Evaluado', 'Puesto/Área', 'Punto', 'Min', 'Máx', 'Pico', 'TWA', 'Unid.', 'Lím.', '¿Sup.?'];
    const colWidths = [55, 90, 80, 70, 38, 38, 38, 38, 30, 35, 32];

    // Table title
    doc.fillColor(COLORS.navy).fontSize(11).font('Helvetica-Bold');
    doc.text('REGISTRO DE MEDICIONES EN CAMPO', PAGE.margin, y);
    y += 18;

    // Header row
    const rowH = 22;
    doc.rect(PAGE.margin, y, USABLE_W, rowH).fill(COLORS.navy);

    let x = PAGE.margin;
    headers.forEach((h, i) => {
      doc.fillColor(COLORS.white).fontSize(8).font('Helvetica-Bold');
      doc.text(h, x + 3, y + 7, { width: colWidths[i] - 6, align: 'center' });
      x += colWidths[i];
    });
    y += rowH;

    // Data rows
    fichas.forEach((f, idx) => {
      const isAlt = idx % 2 === 1;
      const fillColor = f.superaLimite ? '#FEF2F2' : isAlt ? COLORS.bgLight : COLORS.white;

      doc.rect(PAGE.margin, y, USABLE_W, rowH).fill(fillColor).stroke(COLORS.grayLight);

      const cells = [
        this._fmtDateShort(f.fechaCampo),
        this._etiquetaEvaluado(f),
        `${f.puestoEvaluado || '-'} / ${f.areaEvaluado || '-'}`,
        f.puntoMonitoreo || '-',
        f.valorMin || '-',
        f.valorMax || '-',
        f.valorPico || '-',
        f.valorTwa || '-',
        f.unidad,
        f.limitePermisible || '-',
        f.superaLimite ? 'SÍ' : 'NO',
      ];

      x = PAGE.margin;
      cells.forEach((cell, i) => {
        const textColor = f.superaLimite && i === 10 ? COLORS.danger : COLORS.grayDark;
        doc.fillColor(textColor).fontSize(7.5).font('Helvetica');
        doc.text(String(cell), x + 2, y + 6, { width: colWidths[i] - 4, align: i === 0 || i >= 4 ? 'center' : 'left' });
        x += colWidths[i];
      });

      y += rowH;

      // Page break if needed
      if (y > PAGE.h - PAGE.margin - 40) {
        doc.addPage();
        y = PAGE.margin;
        // Re-draw mini header on new page
        doc.fillColor(COLORS.navy).fontSize(9).font('Helvetica-Bold');
        doc.text(`Informe Técnico - ${p.agente.nombre}  |  ${p.proyecto.nombre}`, PAGE.margin, y - 20);
      }
    });

    return y + 12;
  }

  /* ── FIRMAS DIGITALES ────────────────────────────────────────────────── */

  private _drawFirmasSection(doc: PDFKit.PDFDocument, y: number, p: InformePayload): number {
    const firmas = p.firmas ?? [];
    if (firmas.length === 0) return y;

    if (y > PAGE.h - 280) {
      doc.addPage();
      y = PAGE.margin;
    }

    doc.fillColor(COLORS.navy).fontSize(11).font('Helvetica-Bold');
    doc.text('VALIDACIÓN DE CAMPO — FIRMAS DIGITALES', PAGE.margin, y);
    y += 20;

    const porFicha = new Map<string, FirmaInformeData[]>();
    for (const f of firmas) {
      const list = porFicha.get(f.fichaId) ?? [];
      list.push(f);
      porFicha.set(f.fichaId, list);
    }

    for (const [, grupo] of porFicha) {
      const ref = grupo[0];
      const trabajador = grupo.find((g) => g.rolFirmante === 'trabajador_evaluado');
      const soma = grupo.find((g) => g.rolFirmante === 'soma');
      const blockH = 130;

      if (y + blockH > PAGE.h - PAGE.margin - 40) {
        doc.addPage();
        y = PAGE.margin;
      }

      doc.fillColor(COLORS.grayMedium).fontSize(8).font('Helvetica-Bold');
      doc.text(
        `Ficha ${this._fmtDateShort(ref.fechaCampo)} — ${this._etiquetaEvaluado(ref)} (DNI ${this._etiquetaDni(ref.dniEvaluado)})`,
        PAGE.margin,
        y,
      );
      y += 14;

      const colW = (USABLE_W - 12) / 2;
      const roles = [
        { label: 'Trabajador evaluado', data: trabajador },
        { label: 'Responsable SOMA', data: soma },
      ];

      roles.forEach((rol, i) => {
        const x = PAGE.margin + i * (colW + 12);
        doc.roundedRect(x, y, colW, blockH - 18, 3).stroke(COLORS.grayLight);
        doc.fillColor(COLORS.navy).fontSize(8).font('Helvetica-Bold');
        doc.text(rol.label, x + 8, y + 8, { width: colW - 16 });

        if (rol.data?.firmaImagenUrl) {
          const filePath = this._resolveUploadPath(rol.data.firmaImagenUrl);
          if (existsSync(filePath)) {
            try {
              doc.image(filePath, x + 8, y + 22, {
                width: colW - 16,
                height: 58,
                fit: [colW - 16, 58],
              });
            } catch {
              doc.fillColor(COLORS.grayMedium).fontSize(7).font('Helvetica');
              doc.text('Imagen no disponible', x + 8, y + 40, { width: colW - 16 });
            }
          }
          doc.fillColor(COLORS.grayDark).fontSize(7).font('Helvetica');
          doc.text(rol.data.nombreFirmante || this._etiquetaEvaluado(ref), x + 8, y + 86, {
            width: colW - 16,
          });
          if (rol.data.firmadoEn) {
            doc.fillColor(COLORS.grayMedium).fontSize(6.5);
            doc.text(this._fmtDateTime(rol.data.firmadoEn), x + 8, y + 98, {
              width: colW - 16,
            });
          }
        }
      });

      y += blockH + 10;
    }

    return y + 8;
  }

  private _resolveUploadPath(url: string): string {
    return join(process.cwd(), url.replace(/^\//, ''));
  }

  /* ── NO DATA ─────────────────────────────────────────────────────────── */

  private _drawNoDataMessage(doc: PDFKit.PDFDocument, y: number): number {
    doc.fillColor(COLORS.grayMedium).fontSize(12).font('Helvetica');
    doc.text('No se encontraron fichas de monitoreo registradas para este agente en el proyecto.', PAGE.margin, y, {
      width: USABLE_W,
      align: 'center',
    });
    return y + 30;
  }

  /* ── FOOTER ──────────────────────────────────────────────────────────── */

  private _drawFooter(doc: PDFKit.PDFDocument, p: InformePayload) {
    const totalPages = (doc as any)._pageBuffer?.length || 1;

    doc.on('pageAdded', () => {
      // This runs for each page
    });

    // Simple footer on each page using a loop after all content
    const pages = (doc as any)._pageBuffer || [doc];
    // Note: PDFKit doesn't easily support per-page footers after the fact.
    // We use a simpler approach: add footer text on the current page before adding new pages.

    // Actually, the simplest reliable way in PDFKit is to draw the footer
    // at the bottom of each page as we go. We'll handle this by tracking page additions.

    // For simplicity, we'll just draw a footer line on the last page.
    // A more robust approach would require page-by-page post-processing.

    const footerY = PAGE.h - PAGE.margin + 10;
    doc.moveTo(PAGE.margin, footerY - 8).lineTo(PAGE.w - PAGE.margin, footerY - 8).stroke(COLORS.grayLight);
    doc.fillColor(COLORS.grayMedium).fontSize(8).font('Helvetica');
    doc.text(`SIGMA - Plataforma de Gestión Operativa  |  Generado por: ${p.generadoPor}  |  ${this._fmtDateTime(p.generadoEn)}`, PAGE.margin, footerY, { width: USABLE_W });
  }

  /* ── UTILS ───────────────────────────────────────────────────────────── */

  private _etiquetaEvaluado(f: {
    nombreEvaluado: string | null;
    puntoMonitoreo?: string | null;
  }): string {
    return f.nombreEvaluado?.trim() || f.puntoMonitoreo?.trim() || 'Punto físico';
  }

  private _etiquetaDni(dni: string | null): string {
    return dni?.trim() || 'N/A';
  }

  private _fmtDate(d: string): string {
    if (!d) return 'N/A';
    const dt = new Date(d);
    return dt.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  private _fmtDateShort(d: string): string {
    if (!d) return '-';
    const dt = new Date(d);
    return dt.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
  }

  private _fmtDateTime(d: string): string {
    if (!d) return 'N/A';
    const dt = new Date(d);
    return dt.toLocaleString('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  private _calcAvg(values: (string | null)[]): string | null {
    const nums = values.filter((v): v is string => !!v).map((v) => parseFloat(v));
    if (nums.length === 0) return null;
    const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
    return avg.toFixed(2);
  }
}
