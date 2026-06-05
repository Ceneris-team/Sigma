import { Injectable } from '@nestjs/common';
import { existsSync } from 'fs';
import { join } from 'path';
import PDFDocument = require('pdfkit');

const PAGE = { w: 595.28, h: 841.89, margin: 32 };
const USABLE_W = PAGE.w - PAGE.margin * 2;
/** Altura reservada al pie de la página 2 (nota + línea SIGMA). */
const PIE_PAGINA2_H = 42;
/** Límite vertical de contenido en página 2 (antes del pie fijo). */
const PAGE2_CONTENT_BOTTOM = PAGE.h - PAGE.margin - PIE_PAGINA2_H;
/** Límite vertical de contenido en página 1. */
const PAGE1_CONTENT_BOTTOM = PAGE.h - PAGE.margin - 8;
const TAREAS_FILAS = 6;
const TAREA_ROW_H = 18;

const COLORS = {
  navy: '#0B2341',
  headerBg: '#D9D9D9',
  border: '#000000',
  text: '#111111',
  muted: '#555555',
};

interface FirmaPdfData {
  rol: string;
  etiqueta: string;
  nombre: string | null;
  firmaImagenUrl: string | null;
}

export interface TareaMonitoreoPdf {
  numero: number;
  hora: string;
  descripcion: string;
  ubicacion: string;
  fuente: string;
}

export interface ProteccionAuditivaPdf {
  descripcionUso: string;
  orejeras: boolean;
  tapones: boolean;
  marca: string;
  modelo: string;
  nrr: string;
  usoConstante: boolean;
}

export interface DosimetriaFichaPdfData {
  codigoDocumento: string;
  versionDocumento: string;
  /** Fecha de revisión del formato (encabezado), no la fecha de campo */
  fechaDocumento: string;
  codigoEvaluacion: string;
  empresa: string;
  sede: string;
  fechaCampo: string;
  puestoTrabajo: string | null;
  dni: string | null;
  nombreColaborador: string | null;
  area: string | null;
  horarioTrabajo: string;
  zonaLabora: string | null;
  horasExposicion: string | null;
  tiempoEvaluacion: string | null;
  horaInicio: string;
  horaFin: string;
  lmp: string | null;
  tasaPonderacionRespuesta: string;
  dosimetroMarcaModelo: string;
  dosimetroSerie: string;
  calibradorMarcaModelo: string;
  calibradorSerie: string;
  tareas: TareaMonitoreoPdf[];
  precalibracion: string;
  postcalibracion: string;
  valorMax: string;
  valorMin: string;
  valorPico: string;
  dosis: string;
  leq: string;
  valorTwa: string;
  twa12: string;
  proteccionAuditiva: ProteccionAuditivaPdf;
  descripcionAmbiente: string;
  puestosLaboresConjuntas: string;
  informacionAdicional: string;
  monitorista: string | null;
  firmas: FirmaPdfData[];
  valoresDesdeArchivo: boolean;
  generadoEn: string;
  generadoPor?: string;
}

@Injectable()
export class CadenasCustodiaPdfService {
  async generarDosimetria(data: DosimetriaFichaPdfData): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: PAGE.margin, bufferPages: true });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        this._renderPagina1(doc, data);
        if (doc.bufferedPageRange().count > 1) {
          doc.switchToPage(0);
        }
        doc.addPage();
        this._renderPagina2(doc, data);

        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  async generar(cadena: {
    codigo: string;
    proyectoCodigo: string | null;
    proyectoNombre: string;
    sedeNombre: string | null;
    agenteNombre: string;
    periodoInicio: string;
    periodoFin: string;
    items: Array<{
      numeroMuestra: number;
      fechaMuestra: string;
      nombreTrabajador: string | null;
      valorTwa: string | null;
      unidad: string;
    }>;
  }): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        const chunks: Buffer[] = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        doc.fontSize(14).font('Helvetica-Bold').text('CADENA DE CUSTODIA', { align: 'center' });
        doc.fontSize(9).font('Helvetica').text(`SIGMA — ${cadena.codigo}`, { align: 'center' });
        doc.text(`${cadena.proyectoCodigo ?? ''} — ${cadena.proyectoNombre}`);
        for (const it of cadena.items) {
          doc.text(`${it.numeroMuestra}. ${it.fechaMuestra} — ${it.nombreTrabajador ?? '-'} · TWA ${it.valorTwa ?? '-'}`);
        }
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
  }

  /* ── PÁGINA 1: datos generales, equipos, tareas, resultados ─────────── */

  private _renderPagina1(doc: PDFKit.PDFDocument, d: DosimetriaFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento);

    y = this._drawBanner2(doc, y, 'DOSIMETRÍA DE RUIDO', `CÓDIGO DE EVALUACIÓN: ${d.codigoEvaluacion}`);
    y = this._drawRow3(doc, y, 'EMPRESA', d.empresa, 'SEDE', d.sede, 'FECHA', this._fmtDate(d.fechaCampo));
    y = this._drawRow2(doc, y, 'PUESTO DE TRABAJO', d.puestoTrabajo ?? '—', 'REGISTRO / D.N.I.', d.dni ?? '—');
    y = this._drawRow1(doc, y, 'APELLIDOS Y NOMBRES DEL COLABORADOR', d.nombreColaborador ?? '—');
    y = this._drawRow2(doc, y, 'ÁREA A LA QUE PERTENECE', d.area ?? '—', 'HORARIO DE TRABAJO', d.horarioTrabajo);
    y = this._drawRow1(doc, y, 'ZONA DONDE LABORA', d.zonaLabora ?? '—');
    y = this._drawRow2(doc, y, 'HORAS DE EXPOSICIÓN', d.horasExposicion ?? '—', 'TIEMPO DE EVALUACIÓN', d.tiempoEvaluacion ?? '—');
    y = this._drawRow2(doc, y, 'HORA DE INICIO', d.horaInicio, 'HORA DE FINALIZACIÓN', d.horaFin);
    y = this._drawRow1(doc, y, 'L.M.P.', d.lmp ? `${d.lmp} dB(A)` : '—');
    y = this._drawRow1(doc, y, 'TASA DE CAMBIO / PONDERACIÓN / RESPUESTA', d.tasaPonderacionRespuesta);
    y = this._drawEquipoRow(doc, y, 'DOSÍMETRO (MARCA / MODELO)', d.dosimetroMarcaModelo, d.dosimetroSerie);
    y = this._drawEquipoRow(doc, y, 'CALIBRADOR (MARCA / MODELO)', d.calibradorMarcaModelo, d.calibradorSerie);

    y = this._drawTareasTable(doc, y, d.tareas);
    if (y + 46 <= PAGE1_CONTENT_BOTTOM) {
      this._drawResultadosEvaluacion(doc, y, d);
    }
  }

  /* ── PÁGINA 2: observaciones, firmas ────────────────────────────────── */

  private _renderPagina2(doc: PDFKit.PDFDocument, d: DosimetriaFichaPdfData) {
    let y = PAGE.margin;
    y = this._drawHeader(doc, y, d.codigoDocumento, d.versionDocumento, d.fechaDocumento);
    y += 4;
    y = this._drawProteccionAuditiva(doc, y, d.proteccionAuditiva);
    y += 6;
    y = this._drawRow2(
      doc,
      y,
      'DESCRIPCIÓN DEL AMBIENTE / OBSERVACIONES',
      d.descripcionAmbiente,
      'PUESTOS DE LABORES CONJUNTAS',
      d.puestosLaboresConjuntas || '—',
      40,
      52,
    );
    y = this._drawRow1(doc, y, 'INFORMACIÓN ADICIONAL', d.informacionAdicional, 36, 48);

    y = this._drawFirmasDos(doc, y, d, PAGE2_CONTENT_BOTTOM);
    this._drawPiePagina2(doc, d);
  }

  private _drawHeader(doc: PDFKit.PDFDocument, y: number, codigo: string, version: string, fecha: string): number {
    const logoSize = 52;
    const logoPath = this._sigmaLogoPath();
    if (logoPath) {
      try {
        doc.image(logoPath, PAGE.margin, y, { width: logoSize, height: logoSize, fit: [logoSize, logoSize] });
      } catch {
        /* sin logo */
      }
    }

    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(16);
    doc.text('FICHA DE CAMPO', PAGE.margin + logoSize + 8, y + 14, {
      width: USABLE_W - logoSize - 150,
      align: 'center',
    });

    const metaX = PAGE.w - PAGE.margin - 128;
    const metaW = 128;
    const metaH = 54;
    doc.rect(metaX, y, metaW, metaH).stroke(COLORS.border);
    this._metaRow(doc, metaX, y, metaW, 'CÓDIGO', codigo);
    this._metaRow(doc, metaX, y + 18, metaW, 'VERSIÓN', version);
    this._metaRow(doc, metaX, y + 36, metaW, 'FECHA', this._fmtDate(fecha));

    return y + logoSize + 6;
  }

  private _metaRow(doc: PDFKit.PDFDocument, x: number, y: number, w: number, label: string, value: string) {
    doc.moveTo(x, y).lineTo(x + w, y).stroke(COLORS.border);
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(label, x + 4, y + 4, { width: 40 });
    doc.font('Helvetica').fontSize(7);
    doc.text(value, x + 46, y + 4, { width: w - 50 });
  }

  private _drawBanner2(doc: PDFKit.PDFDocument, y: number, left: string, right: string): number {
    const h = 18;
    const colW = USABLE_W / 2;
    doc.rect(PAGE.margin, y, USABLE_W, h).stroke(COLORS.border);
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, h).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    doc.moveTo(PAGE.margin + colW, y).lineTo(PAGE.margin + colW, y + h).stroke(COLORS.border);
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    doc.text(left, PAGE.margin + 4, y + 5, { width: colW - 8, align: 'center' });
    doc.text(right, PAGE.margin + colW + 4, y + 5, { width: colW - 8, align: 'center' });
    return y + h;
  }

  private _drawRow3(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    l3: string,
    v3: string,
    maxH = 34,
  ): number {
    const colW = USABLE_W / 3;
    const h = Math.min(
      Math.max(
        this._cellHeight(doc, v1, colW - 8),
        this._cellHeight(doc, v2, colW - 8),
        this._cellHeight(doc, v3, colW - 8),
      ) + 16,
      maxH,
    );
    for (let i = 0; i < 3; i++) {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, h).stroke(COLORS.border);
      const labels = [l1, l2, l3];
      const vals = [v1, v2, v3];
      this._labelValue(doc, x, y, colW, labels[i], vals[i], h);
    }
    return y + h;
  }

  private _drawRow1(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    value: string,
    minH = 28,
    maxH = 34,
  ): number {
    const h = Math.min(Math.max(this._cellHeight(doc, value, USABLE_W - 8) + 16, minH), maxH);
    doc.rect(PAGE.margin, y, USABLE_W, h).stroke(COLORS.border);
    this._labelValue(doc, PAGE.margin, y, USABLE_W, label, value, h);
    return y + h;
  }

  private _drawRow2(
    doc: PDFKit.PDFDocument,
    y: number,
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    minH = 28,
    maxH = 34,
  ): number {
    const colW = USABLE_W / 2;
    const h = Math.min(
      Math.max(
        this._cellHeight(doc, v1, colW - 8) + 16,
        this._cellHeight(doc, v2, colW - 8) + 16,
        minH,
      ),
      maxH,
    );
    doc.rect(PAGE.margin, y, colW, h).stroke(COLORS.border);
    doc.rect(PAGE.margin + colW, y, colW, h).stroke(COLORS.border);
    this._labelValue(doc, PAGE.margin, y, colW, l1, v1, h);
    this._labelValue(doc, PAGE.margin + colW, y, colW, l2, v2, h);
    return y + h;
  }

  private _labelValue(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    label: string,
    value: string,
    cellH = 28,
  ) {
    const labelH = 14;
    const valueH = Math.max(10, cellH - labelH - 2);
    doc.fillColor(COLORS.headerBg).rect(x, y, w, labelH).fill();
    doc.strokeColor(COLORS.border).rect(x, y, w, cellH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(label, x + 3, y + 3, { width: w - 6, height: labelH - 4, ellipsis: true });
    doc.font('Helvetica').fontSize(7.5);
    doc.text(value || '—', x + 3, y + labelH + 1, { width: w - 6, height: valueH, ellipsis: true });
  }

  private _drawEquipoRow(
    doc: PDFKit.PDFDocument,
    y: number,
    label: string,
    marcaModelo: string,
    serie: string,
  ): number {
    const h = 28;
    doc.rect(PAGE.margin, y, USABLE_W, h).stroke(COLORS.border);
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W * 0.38, h).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, h).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6.5);
    doc.text(label, PAGE.margin + 3, y + 4, { width: USABLE_W * 0.36 });
    doc.font('Helvetica').fontSize(7.5);
    doc.text(marcaModelo || '—', PAGE.margin + USABLE_W * 0.38 + 4, y + 4, { width: USABLE_W * 0.38 });
    doc.font('Helvetica-Bold').fontSize(6.5);
    doc.text('N° DE SERIE', PAGE.margin + USABLE_W * 0.76 + 2, y + 4);
    doc.font('Helvetica').fontSize(7.5);
    doc.text(serie || '—', PAGE.margin + USABLE_W * 0.76 + 2, y + 14);
    return y + h;
  }

  private _drawTareasTable(doc: PDFKit.PDFDocument, y: number, tareas: TareaMonitoreoPdf[]): number {
    const headers = ['N°', 'HORA', 'DESCRIPCIÓN DE TAREAS DEL PUESTO MONITOREADO', 'UBICACIÓN', 'FUENTES DE RUIDO'];
    const widths = [22, 58, USABLE_W - 22 - 58 - 95 - 95, 95, 95];
    const headerH = 22;

    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    let x = PAGE.margin;
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + headerH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 4, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    const rows = tareas.length >= TAREAS_FILAS ? tareas.slice(0, TAREAS_FILAS) : [
      ...tareas,
      ...Array.from({ length: TAREAS_FILAS - tareas.length }, (_, i) => ({
        numero: tareas.length + i + 1,
        hora: '',
        descripcion: '',
        ubicacion: '',
        fuente: '',
      })),
    ];

    const maxChars = [4, 8, 48, 22, 22];
    for (const row of rows) {
      if (y + TAREA_ROW_H > PAGE1_CONTENT_BOTTOM) break;
      const cells = [
        String(row.numero),
        this._truncate(row.hora || '', maxChars[1]),
        this._truncate(row.descripcion || '', maxChars[2]),
        this._truncate(row.ubicacion || '', maxChars[3]),
        this._truncate(row.fuente || '', maxChars[4]),
      ];
      const rowH = TAREA_ROW_H;
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
      cells.forEach((c, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(c || '', x + 2, y + 4, { width: widths[i] - 4, align: i === 0 ? 'center' : 'left', lineBreak: false });
        x += widths[i];
      });
      y += rowH;
    }
    return y;
  }

  private _drawResultadosEvaluacion(doc: PDFKit.PDFDocument, y: number, d: DosimetriaFichaPdfData): number {
    const titleH = 16;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, titleH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, titleH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(8);
    doc.text('RESULTADOS DE EVALUACIÓN', PAGE.margin, y + 4, { width: USABLE_W, align: 'center' });
    y += titleH;

    const cols: [string, string][] = [
      ['PRE-CALIBRACIÓN', d.precalibracion],
      ['POST-CALIBRACIÓN', d.postcalibracion],
      ['L máx.', d.valorMax],
      ['L mín.', d.valorMin],
      ['L pico', d.valorPico],
      ['DOSIS', d.dosis],
      ['Leq.', d.leq],
      ['TWA (12)', d.twa12 || d.valorTwa],
    ];
    const colW = USABLE_W / cols.length;
    const rowH = 30;

    cols.forEach(([label, val], i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 12).fill();
      doc.strokeColor(COLORS.border).rect(x, y, colW, rowH).stroke();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(5.5);
      doc.text(label, x + 2, y + 2, { width: colW - 4, align: 'center' });
      doc.font('Helvetica').fontSize(7);
      doc.text(val || '—', x + 2, y + 14, { width: colW - 4, align: 'center' });
    });
    return y + rowH;
  }

  private _drawProteccionAuditiva(doc: PDFKit.PDFDocument, y: number, p: ProteccionAuditivaPdf): number {
    const descH = 22;
    doc.rect(PAGE.margin, y, USABLE_W, descH).stroke(COLORS.border);
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, 12).fill();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    doc.text('DESCRIPCIÓN DE USO DEL PROTECTOR AUDITIVO (frecuencia de cambio)', PAGE.margin + 3, y + 2);
    doc.font('Helvetica').fontSize(7);
    doc.text(p.descripcionUso || '—', PAGE.margin + 3, y + 13, {
      width: USABLE_W - 6,
      height: 8,
      ellipsis: true,
    });
    y += descH;

    const headers = ['PROTECTOR AUDITIVO', 'MARCA', 'MODELO', 'NRR', 'USO CONSTANTE'];
    const widths = [USABLE_W * 0.28, USABLE_W * 0.18, USABLE_W * 0.22, USABLE_W * 0.14, USABLE_W * 0.18];
    const headerH = 14;
    let x = PAGE.margin;
    doc.fillColor(COLORS.headerBg).rect(PAGE.margin, y, USABLE_W, headerH).fill();
    doc.strokeColor(COLORS.border).rect(PAGE.margin, y, USABLE_W, headerH).stroke();
    doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(6);
    headers.forEach((h, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + headerH).stroke(COLORS.border);
      doc.text(h, x + 2, y + 3, { width: widths[i] - 4, align: 'center' });
      x += widths[i];
    });
    y += headerH;

    const filas: [string, string, string, string, string][] = [
      ['OREJERAS', p.marca || '—', p.modelo || '—', p.nrr || '—', p.usoConstante && p.orejeras ? '☑' : '☐'],
      ['TAPONES', p.marca || '—', p.modelo || '—', p.nrr || '—', p.usoConstante && p.tapones ? '☑' : '☐'],
    ];

    for (const fila of filas) {
      const rowH = 16;
      x = PAGE.margin;
      doc.rect(PAGE.margin, y, USABLE_W, rowH).stroke(COLORS.border);
      doc.fillColor(COLORS.text).font('Helvetica').fontSize(7);
      fila.forEach((v, i) => {
        if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowH).stroke(COLORS.border);
        doc.text(v, x + 2, y + 4, { width: widths[i] - 4, align: 'center' });
        x += widths[i];
      });
      y += rowH;
    }
    return y;
  }

  private _drawFirmasDos(
    doc: PDFKit.PDFDocument,
    y: number,
    d: DosimetriaFichaPdfData,
    maxBottom: number,
  ): number {
    y += 8;
    const colW = USABLE_W / 2;
    const blockH = Math.min(95, Math.max(72, maxBottom - y - 4));

    const trabajador = d.firmas.find((f) => f.rol === 'trabajador_evaluado');
    const soma = d.firmas.find((f) => f.rol === 'soma');

    const bloques = [
      { titulo: 'COLABORADOR', nombre: trabajador?.nombre ?? d.nombreColaborador, url: trabajador?.firmaImagenUrl },
      { titulo: 'JEFE SSOMAC / SUPERVISOR', nombre: soma?.nombre, url: soma?.firmaImagenUrl },
    ];

    bloques.forEach((b, i) => {
      const x = PAGE.margin + i * colW;
      doc.rect(x, y, colW, blockH).stroke(COLORS.border);
      doc.fillColor(COLORS.headerBg).rect(x, y, colW, 14).fill();
      doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(7);
      doc.text(b.titulo, x + 3, y + 3, { width: colW - 6, align: 'center' });

      const imgY = y + 18;
      if (b.url) {
        const path = this._resolveUploadPath(b.url);
        if (existsSync(path)) {
          try {
            doc.image(path, x + 6, imgY, { width: colW - 12, height: 44, fit: [colW - 12, 44] });
          } catch {
            doc.moveTo(x + 6, imgY + 44).lineTo(x + colW - 6, imgY + 44).stroke(COLORS.border);
          }
        } else {
          doc.moveTo(x + 6, imgY + 44).lineTo(x + colW - 6, imgY + 44).stroke(COLORS.border);
        }
      } else {
        doc.moveTo(x + 6, imgY + 44).lineTo(x + colW - 6, imgY + 44).stroke(COLORS.border);
      }

      doc.font('Helvetica').fontSize(6.5);
      doc.text('Apellidos y nombres:', x + 4, y + blockH - 22, { width: colW - 8 });
      doc.text(b.nombre ?? '—', x + 4, y + blockH - 12, { width: colW - 8 });
    });

    return y + blockH;
  }

  private _drawPiePagina2(doc: PDFKit.PDFDocument, d: DosimetriaFichaPdfData) {
    const lineY = PAGE.h - PAGE.margin - PIE_PAGINA2_H + 4;
    const notaY = lineY + 10;
    const metaY = notaY + 14;

    doc.strokeColor('#CCCCCC').lineWidth(0.5);
    doc.moveTo(PAGE.margin + 24, lineY).lineTo(PAGE.margin + USABLE_W - 24, lineY).stroke();

    const nota = d.valoresDesdeArchivo
      ? 'Valores extraídos automáticamente del archivo del equipo.'
      : 'Valores registrados en campo (carga de data del equipo pendiente o manual).';

    doc.fillColor(COLORS.muted).font('Helvetica-Oblique').fontSize(7.5);
    doc.text(nota, PAGE.margin, notaY, { width: USABLE_W, align: 'center', lineBreak: false });

    const generadoPor = d.generadoPor?.trim() || 'SIGMA';
    const fechaHora = this._fmtDateTime(d.generadoEn);
    doc.font('Helvetica').fontSize(6);
    doc.text(
      `SIGMA - Plataforma de Gestión Operativa  |  Generado por: ${generadoPor}  |  ${fechaHora}`,
      PAGE.margin,
      metaY,
      { width: USABLE_W, align: 'center', lineBreak: false },
    );
  }

  private _truncate(text: string, maxLen: number): string {
    const t = (text || '').trim();
    if (t.length <= maxLen) return t;
    return `${t.slice(0, Math.max(0, maxLen - 1))}…`;
  }

  private _cellHeight(doc: PDFKit.PDFDocument, text: string, width: number): number {
    doc.fontSize(7.5);
    return doc.heightOfString(text || '—', { width });
  }

  private _sigmaLogoPath(): string | null {
    const candidates = [
      join(process.cwd(), 'assets', 'sigma-logo.png'),
      join(process.cwd(), '..', 'frontend', 'public', 'images', 'sigma-logo.png'),
    ];
    for (const p of candidates) {
      if (existsSync(p)) return p;
    }
    return null;
  }

  private _resolveUploadPath(url: string): string {
    return join(process.cwd(), url.replace(/^\//, ''));
  }

  private _fmtDate(iso: string): string {
    if (!iso) return '—';
    const d = new Date(iso.includes('T') ? iso : `${iso}T12:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  private _fmtDateTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d
      .toLocaleString('es-PE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
      .replace(/\s*a\.?\s*m\.?/i, ' a. m.')
      .replace(/\s*p\.?\s*m\.?/i, ' p. m.');
  }
}
