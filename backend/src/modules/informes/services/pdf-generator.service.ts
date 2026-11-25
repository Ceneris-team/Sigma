import { generarPdfRemoto } from '../../../pdf-worker/cliente';
import { enWorkerPdf } from '../../../pdf-worker/contexto';
import { optionalUploadPath } from '../../../common/upload-path';
import { Injectable } from '@nestjs/common';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import PDFDocument from 'pdfkit';

/* ═══════════════════════════════════════════════════════════════════════════
   Tipos de datos que recibe el generador
   ═══════════════════════════════════════════════════════════════════════════ */

export interface FichaData {
  id: string;
  numero?: number;
  fechaCampo: string;
  horaInicio: string;
  horaFin: string;
  nombreEvaluado: string | null;
  dniEvaluado: string | null;
  puestoEvaluado: string | null;
  areaEvaluado: string | null;
  fuenteExposicion?: string | null;
  puntoMonitoreo: string | null;
  valorMin: string | null;
  valorMax: string | null;
  valorPico: string | null;
  valorTwa: string | null;
  unidad: string;
  limitePermisible: string | null;
  superaLimite: boolean;
  notasCampo: string | null;
  equipoNumeroSerie: string | null;
  equipoMarca: string | null;
  equipoModelo: string | null;
  certificadoNumero: string | null;
  certificadoLaboratorio: string | null;
  certificadoVigenteHasta: string | null;
  archivoEquipoNombre: string | null;
  graficaUrl: string | null;
  fotos?: { url: string; nombre: string | null }[];
  tipoSoldadura?: string | null;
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
  tipoDisergonomico?: 'pantallas' | null;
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
/** Zona inferior reservada para el pie de página fijo en cada hoja. */
const FOOTER_ZONE_H = 46;
const GAP_TABLA_SUSTENTO = 36;
const SUSTENTO_LINE_GAP = 10;
const TABLA_ROW_MIN_H = 30;

@Injectable()
export class PdfGeneratorService {
  /**
   * Genera un PDF profesional de Informe Técnico y lo devuelve como Buffer.
   */
  async generarPdf(payload: InformePayload): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('informe', 'generarPdf', [payload]);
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
    } else {
      y = this._drawFichasSustento(doc, y, p);
    }

    if (p.firmas && p.firmas.length > 0) {
      y = this._drawFirmasSection(doc, y, p);
    }

    this._drawDocumentFooter(doc, y, p);
  }

  private _pageBottomLimit(): number {
    return PAGE.h - PAGE.margin - FOOTER_ZONE_H;
  }

  private _ensureSpace(doc: PDFKit.PDFDocument, y: number, needed: number, p: InformePayload): number {
    if (y + needed <= this._pageBottomLimit()) return y;
    doc.addPage();
    doc.fillColor(COLORS.navy).fontSize(9).font('Helvetica-Bold');
    doc.text(`Informe Técnico - ${p.agente.nombre}  |  ${p.proyecto.nombre}`, PAGE.margin, PAGE.margin - 2);
    return PAGE.margin + 14;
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

    const esHumos = /humos\s*met/i.test(p.agente.nombre);

    const headersBase = [
      'N°',
      'Fecha',
      'Área',
      'Puesto',
      'Fuente exp.',
      'Evaluado',
      'Min',
      'Máx',
      'Pico',
      'TWA',
      'Un.',
      'Lím.',
      'Supera',
    ];
    const headers = esHumos
      ? [...headersBase.slice(0, 6), 'Tipo Sold.', ...headersBase.slice(6)]
      : headersBase;
    const colWidths = esHumos ? this._anchosTablaMedicionesHumos() : this._anchosTablaMediciones();

    doc.fillColor(COLORS.navy).fontSize(13).font('Helvetica-Bold');
    doc.text('RESULTADOS', PAGE.margin, y);
    y += 24;

    const headerH = 28;
    doc.rect(PAGE.margin, y, USABLE_W, headerH).fill(COLORS.navy);

    let x = PAGE.margin;
    headers.forEach((h, i) => {
      doc.fillColor(COLORS.white).fontSize(8).font('Helvetica-Bold');
      doc.text(h, x + 3, y + 8, { width: colWidths[i] - 6, align: 'center', lineGap: 0 });
      x += colWidths[i];
    });
    y += headerH;

    const superaColIdx = headers.indexOf('Supera');

    fichas.forEach((f, idx) => {
      const isAlt = idx % 2 === 1;
      const fillColor = f.superaLimite ? '#FEF2F2' : isAlt ? COLORS.bgLight : COLORS.white;

      const cellsBase = [
        String(f.numero ?? idx + 1),
        this._fmtDateShort(f.fechaCampo),
        f.areaEvaluado || '-',
        f.puestoEvaluado || '-',
        f.fuenteExposicion || f.puntoMonitoreo || '-',
        this._etiquetaEvaluado(f),
        f.valorMin || '-',
        f.valorMax || '-',
        f.valorPico || '-',
        f.valorTwa || '-',
        f.unidad,
        f.limitePermisible || '-',
        f.superaLimite ? 'SÍ' : 'NO',
      ];
      const cells = esHumos
        ? [...cellsBase.slice(0, 6), f.tipoSoldadura || '-', ...cellsBase.slice(6)]
        : cellsBase;

      const centerCols = new Set(
        headers.map((_, i) => i).filter((i) => {
          const h = headers[i];
          return h !== 'Área' && h !== 'Puesto' && h !== 'Fuente exp.' && h !== 'Evaluado' && h !== 'Tipo Sold.';
        }),
      );
      doc.fontSize(8).font('Helvetica');
      let rowH = TABLA_ROW_MIN_H;
      cells.forEach((cell, i) => {
        const h = doc.heightOfString(String(cell), { width: colWidths[i] - 6, lineGap: 1 });
        rowH = Math.max(rowH, h + 14);
      });

      y = this._ensureSpace(doc, y, rowH, p);

      doc.rect(PAGE.margin, y, USABLE_W, rowH).fill(fillColor).stroke(COLORS.grayLight);

      x = PAGE.margin;
      cells.forEach((cell, i) => {
        const textColor = f.superaLimite && i === superaColIdx ? COLORS.danger : COLORS.grayDark;
        doc.fillColor(textColor).fontSize(8).font('Helvetica');
        const cellH = doc.heightOfString(String(cell), { width: colWidths[i] - 6, lineGap: 1 });
        const textY = y + (rowH - cellH) / 2;
        doc.text(String(cell), x + 3, textY, {
          width: colWidths[i] - 6,
          align: centerCols.has(i) ? 'center' : 'left',
          lineGap: 1,
        });
        x += colWidths[i];
      });

      y += rowH;
    });

    return y + GAP_TABLA_SUSTENTO;
  }

  /* ── SUSTENTO POR FICHA (equipo, certificado, archivo, gráfica) ─────── */

  private _drawFichasSustento(doc: PDFKit.PDFDocument, y: number, p: InformePayload): number {
    y = this._ensureSpace(doc, y, 24, p);
    doc.fillColor(COLORS.navy).fontSize(11).font('Helvetica-Bold');
    doc.text('SUSTENTO TÉCNICO Y TRAZABILIDAD POR MEDICIÓN', PAGE.margin, y);
    y += 22;

    for (const f of p.fichas) {
      const blockMinH = 220;
      y = this._ensureSpace(doc, y, blockMinH, p);

      doc.fillColor(COLORS.navy).fontSize(9).font('Helvetica-Bold');
      const tituloFicha = `${this._fmtDateShort(f.fechaCampo)} — ${this._etiquetaEvaluado(f)} (DNI ${this._etiquetaDni(f.dniEvaluado)}) · ${f.puntoMonitoreo || '—'}`;
      const tituloH = doc.heightOfString(tituloFicha, { width: USABLE_W });
      doc.text(tituloFicha, PAGE.margin, y, { width: USABLE_W });
      y += tituloH + 12;

      const lines: string[] = [];
      if (f.equipoNumeroSerie) {
        const modelo = [f.equipoMarca, f.equipoModelo].filter(Boolean).join(' ');
        lines.push(`Equipo: ${f.equipoNumeroSerie}${modelo ? ` · ${modelo}` : ''}`);
      } else {
        lines.push('Equipo: no vinculado en ficha');
      }

      if (f.certificadoNumero) {
        lines.push(
          `Calibración vigente: cert. ${f.certificadoNumero} — ${f.certificadoLaboratorio || 'Laboratorio N/D'} — vigente hasta ${this._fmtDate(f.certificadoVigenteHasta || '')}`,
        );
      } else if (f.equipoNumeroSerie) {
        lines.push('Calibración vigente: sin certificado registrado en SIGMA');
      }

      if (f.archivoEquipoNombre) {
        lines.push(
          `Archivo original del equipo: ${f.archivoEquipoNombre} (disponible en SIGMA / ficha ${f.id})`,
        );
      } else {
        lines.push(`Archivo original del equipo: pendiente de carga (ficha ${f.id})`);
      }

      doc.fillColor(COLORS.grayDark).fontSize(8.5).font('Helvetica');
      for (const line of lines) {
        const lineH = doc.heightOfString(line, { width: USABLE_W - 12, lineGap: 2 });
        y = this._ensureSpace(doc, y, lineH + SUSTENTO_LINE_GAP, p);
        doc.text(line, PAGE.margin + 6, y, { width: USABLE_W - 12, lineGap: 2 });
        y += lineH + SUSTENTO_LINE_GAP;
      }

      if (f.graficaUrl) {
        y += 6;
        y = this._ensureSpace(doc, y, 150, p);
        doc.fillColor(COLORS.grayMedium).fontSize(8).font('Helvetica-Bold');
        const capGraf = 'Gráfica de exposición (extraída del archivo del equipo)';
        const capH = doc.heightOfString(capGraf, { width: USABLE_W - 12 });
        doc.text(capGraf, PAGE.margin + 6, y, { width: USABLE_W - 12 });
        y += capH + 10;
        y = this._drawGraficaExposicion(doc, f.graficaUrl, PAGE.margin, y, USABLE_W, 130);
      }

      if (f.fotos && f.fotos.length > 0) {
        y += 6;
        y = this._drawEvidenciaVisual(doc, y, f.fotos, p);
      }

      y += 20;
    }

    return y;
  }

  /**
   * Sección opcional "EVIDENCIA VISUAL" (fotos adjuntas en la ficha de campo,
   * p. ej. captura del software del dosímetro). Si no hay fotos no dibuja nada.
   */
  private _drawEvidenciaVisual(
    doc: PDFKit.PDFDocument,
    y: number,
    fotos: { url: string; nombre: string | null }[],
    p: InformePayload,
  ): number {
    const cols = 3;
    const gap = 6;
    const cellW = (USABLE_W - gap * (cols - 1)) / cols;
    const imgH = 80;
    const captionH = 12;
    const cellH = imgH + captionH + 6;
    const titleH = 16;

    y = this._ensureSpace(doc, y, titleH + cellH + 4, p);
    doc.fillColor(COLORS.grayMedium).fontSize(8).font('Helvetica-Bold');
    doc.text('Evidencia visual', PAGE.margin + 6, y, { width: USABLE_W - 12 });
    y += titleH;

    fotos.forEach((foto, i) => {
      const col = i % cols;
      if (col === 0) {
        y = this._ensureSpace(doc, y, cellH, p);
      }
      const x = PAGE.margin + col * (cellW + gap);
      const cellY = y;
      doc.strokeColor(COLORS.grayLight).rect(x, cellY, cellW, imgH).stroke();
      const imgPath = this._resolveUploadPath(foto.url);
      if (existsSync(imgPath)) {
        try {
          doc.image(imgPath, x + 2, cellY + 2, { width: cellW - 4, height: imgH - 4, fit: [cellW - 4, imgH - 4] });
        } catch {
          // imagen corrupta o formato no soportado: se deja el recuadro vacío
        }
      }
      doc.fillColor(COLORS.grayMedium).font('Helvetica').fontSize(6);
      doc.text(foto.nombre ?? '—', x, cellY + imgH + 2, { width: cellW, align: 'center', lineBreak: false });
      if (col === cols - 1 || i === fotos.length - 1) {
        y = cellY + cellH;
      }
    });

    return y;
  }

  private _drawGraficaExposicion(
    doc: PDFKit.PDFDocument,
    graficaUrl: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ): number {
    const filePath = this._resolveUploadPath(graficaUrl);
    if (!existsSync(filePath)) {
      doc.fillColor(COLORS.grayMedium).fontSize(7).font('Helvetica');
      doc.text('Gráfica no disponible en el servidor.', x + 6, y);
      return y + 14;
    }

    try {
      const svg = readFileSync(filePath, 'utf-8');
      const pointsMatch = svg.match(/<polyline[^>]*points="([^"]+)"/);
      if (!pointsMatch) {
        doc.text('Gráfica: formato no reconocido.', x + 6, y);
        return y + 14;
      }

      const pts = pointsMatch[1]
        .trim()
        .split(/\s+/)
        .map((pair) => pair.split(',').map(Number) as [number, number])
        .filter((p) => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));

      if (pts.length < 2) return y + 14;

      const pad = 8;
      const plotX = x + pad;
      const plotY = y + pad;
      const plotW = width - pad * 2;
      const plotH = height - pad * 2;

      doc.roundedRect(x, y, width, height, 3).fillAndStroke('#0e1c2f', COLORS.grayLight);

      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const xMin = Math.min(...xs);
      const xMax = Math.max(...xs);
      let yMin = Math.min(...ys);
      let yMax = Math.max(...ys);

      const limiteMatch = svg.match(/Límite\s+([\d.]+)/);
      if (limiteMatch) {
        const lim = parseFloat(limiteMatch[1]);
        if (Number.isFinite(lim)) {
          yMin = Math.min(yMin, lim - 2);
          yMax = Math.max(yMax, lim + 2);
        }
      }
      if (yMax <= yMin) yMax = yMin + 10;

      const toX = (v: number) => plotX + ((v - xMin) / (xMax - xMin || 1)) * plotW;
      const toY = (v: number) => plotY + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

      if (limiteMatch) {
        const lim = parseFloat(limiteMatch[1]);
        if (Number.isFinite(lim)) {
          const yL = toY(lim);
          doc.moveTo(plotX, yL).lineTo(plotX + plotW, yL).dash(4, { space: 3 }).stroke('#ef4444');
          doc.undash();
        }
      }

      doc.moveTo(toX(pts[0][0]), toY(pts[0][1]));
      for (let i = 1; i < pts.length; i++) {
        doc.lineTo(toX(pts[i][0]), toY(pts[i][1]));
      }
      doc.lineWidth(1.5).stroke('#22d3ee');

      return y + height + 6;
    } catch {
      doc.fillColor(COLORS.grayMedium).fontSize(7).font('Helvetica');
      doc.text('No se pudo renderizar la gráfica.', x + 6, y);
      return y + 14;
    }
  }

  /* ── FIRMAS DIGITALES ────────────────────────────────────────────────── */

  private _drawFirmasSection(doc: PDFKit.PDFDocument, y: number, p: InformePayload): number {
    const firmas = p.firmas ?? [];
    if (firmas.length === 0) return y;

    y = this._ensureSpace(doc, y, 160, p);

    doc.fillColor(COLORS.navy).fontSize(11).font('Helvetica-Bold');
    doc.text('VALIDACIÓN DE CAMPO — FIRMAS DIGITALES', PAGE.margin, y);
    y += 22;

    const porFicha = new Map<string, FirmaInformeData[]>();
    for (const f of firmas) {
      const list = porFicha.get(f.fichaId) ?? [];
      list.push(f);
      porFicha.set(f.fichaId, list);
    }

    for (const [, grupo] of porFicha) {
      const ref = grupo[0];
      const trabajador = grupo.find((g) => g.rolFirmante === 'trabajador_evaluado');
      const monitorista = grupo.find((g) => g.rolFirmante === 'monitorista');
      const cliente = grupo.find((g) => g.rolFirmante === 'cliente');
      const soma = grupo.find((g) => g.rolFirmante === 'soma');
      const blockH = 130;

      y = this._ensureSpace(doc, y, blockH, p);

      doc.fillColor(COLORS.grayMedium).fontSize(8).font('Helvetica-Bold');
      doc.text(
        `Ficha ${this._fmtDateShort(ref.fechaCampo)} — ${this._etiquetaEvaluado(ref)} (DNI ${this._etiquetaDni(ref.dniEvaluado)})`,
        PAGE.margin,
        y,
      );
      y += 14;

      const esPantallas = grupo.some((g) => g.tipoDisergonomico === 'pantallas');
      const roles: Array<{ label: string; data: FirmaInformeData | undefined }> = [];
      if (trabajador) roles.push({ label: 'Colaborador', data: trabajador });
      if (monitorista) roles.push({ label: esPantallas ? 'Proyectista' : 'Monitorista', data: monitorista });
      if (cliente) roles.push({ label: esPantallas ? 'Cliente' : 'Jefe SSOMAC / Supervisor', data: cliente });
      if (soma) roles.push({ label: 'Responsable SOMA', data: soma });
      if (roles.length === 0) {
        roles.push({ label: 'Trabajador evaluado', data: trabajador });
        roles.push({ label: 'Responsable SOMA', data: soma });
      }

      const colCount = Math.min(roles.length, 3);
      const gapW = 6;
      const colW = (USABLE_W - gapW * (colCount - 1)) / colCount;

      roles.forEach((rol, i) => {
        const x = PAGE.margin + i * (colW + gapW);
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
    return optionalUploadPath(url);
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

  /* ── PIE DE PÁGINA fijo al fondo de la última hoja (sin hoja extra) ─── */

  private _drawDocumentFooter(doc: PDFKit.PDFDocument, _contentEndY: number, p: InformePayload) {
    const nota = 'Valores extraídos automáticamente del archivo del equipo.';
    const sigma = `SIGMA - Plataforma de Gestión Operativa  |  Generado por: ${p.generadoPor}  |  ${this._fmtDateTime(p.generadoEn)}`;

    doc.font('Helvetica-Oblique').fontSize(7.5);
    const notaH = doc.heightOfString(nota, { width: USABLE_W, lineGap: 2 });
    doc.font('Helvetica').fontSize(7.5);
    const sigmaH = doc.heightOfString(sigma, { width: USABLE_W, lineGap: 2 });

    const sigmaY = PAGE.h - PAGE.margin - sigmaH - 4;
    const notaY = sigmaY - notaH - 6;
    const lineY = notaY - 10;

    doc.moveTo(PAGE.margin, lineY).lineTo(PAGE.w - PAGE.margin, lineY).stroke(COLORS.grayLight);

    doc.fillColor(COLORS.grayMedium).font('Helvetica-Oblique').fontSize(7.5);
    doc.text(nota, PAGE.margin, notaY, { width: USABLE_W, align: 'center', lineGap: 2 });

    doc.font('Helvetica').fontSize(7.5);
    doc.text(sigma, PAGE.margin, sigmaY, { width: USABLE_W, align: 'center', lineGap: 2 });
  }

  /** Anchos de columna que suman exactamente el ancho útil (sin hueco a la derecha). */
  private _anchosTablaMediciones(): number[] {
    const pesos = [4, 7, 9, 9, 14, 12, 6, 6, 6, 6, 5, 6, 6];
    return this._pesosAAnchos(pesos);
  }

  private _anchosTablaMedicionesHumos(): number[] {
    const pesos = [3, 6, 8, 8, 12, 10, 9, 5, 5, 5, 5, 5, 5, 5];
    return this._pesosAAnchos(pesos);
  }

  private _pesosAAnchos(pesos: number[]): number[] {
    const sumaPesos = pesos.reduce((a, b) => a + b, 0);
    const anchos = pesos.map((p) => Math.floor((p / sumaPesos) * USABLE_W));
    let faltante = USABLE_W - anchos.reduce((a, b) => a + b, 0);
    let i = 0;
    while (faltante > 0) {
      anchos[i % anchos.length] += 1;
      faltante -= 1;
      i += 1;
    }
    return anchos;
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

  private _fmtHorario(inicio: string, fin: string): string {
    const a = inicio?.slice(0, 5) || '—';
    const b = fin?.slice(0, 5) || '—';
    return `${a}–${b}`;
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
