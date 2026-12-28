import { imagenDeFicha } from '../upload/propiedad-upload';
import { rutaPortable } from '../../pdf-worker/rutas-recursos';
import { generarPdfRemoto } from '../../pdf-worker/cliente';
import { enWorkerPdf } from '../../pdf-worker/contexto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import PDFDocument = require('pdfkit');
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { fichaFirmas, fichaFotos, fichasMonitoreo } from '../../db/schema/monitoreo';
import { proyectos } from '../../db/schema/proyectos';
import { equipos } from '../../db/schema/equipos';
import { usuarios } from '../../db/schema/auth';
import { programaActual } from '../../common/programa-contexto';
import { optionalUploadPath } from '../../common/upload-path';
import type { FormularioEsquema } from '../agentes/formulario-esquema';
import {
  ROL_FIRMA,
  filasCabecera,
  nombreArchivoFicha,
  seccionesExport,
  type CabeceraFichaExport,
  type FilaExport,
  type SeccionExport,
  type TipoReferenciaExport,
} from './ficha-dinamica-export.util';

export interface FirmaExport {
  rol: string;
  nombre: string;
  /** Ruta local de la imagen de la firma, si existe. */
  imagen: string | null;
}

export interface FotoExport {
  nombre: string;
  /** Ruta local de la imagen. */
  ruta: string;
}

export interface DatosFichaDinamicaExport {
  cabecera: CabeceraFichaExport;
  filasCabecera: FilaExport[];
  secciones: SeccionExport[];
  notas: string | null;
  fotos: FotoExport[];
  firmas: FirmaExport[];
  esBorrador: boolean;
}

const MOTOR_EDITOR = 'formularios-editor-v1';
const AZUL = '#1F3A5F';
const GRIS = '#5B6770';
const LINEA = '#D5DBE1';
const FONDO = '#F4F6F8';

/**
 * HT-43-T04 (SIG-345): FICHA DE CAMPO de los agentes con formulario diseñado.
 *
 * Los agentes de código tienen una plantilla propia por agente (PDF en San
 * Martín, Excel en Cerro Verde) y no pasan por aquí. Un agente diseñado no
 * tiene plantilla, así que su ficha se arma con su propia definición
 * (la congelada en la ficha, HU-26): cabecera común, cada sección con sus
 * campos, notas, fotos y firmas. El formato de salida lo decide el espacio.
 */
@Injectable()
export class MonitoreoFichaDinamicaExportService {
  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  /** `true` si la ficha nació con formulario diseñado. */
  async esFichaDinamica(fichaId: string): Promise<boolean> {
    const [f] = await this.db
      .select({ def: fichasMonitoreo.agenteDefinicion })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    return (f?.def as { motor?: string } | null)?.motor === MOTOR_EDITOR;
  }

  async armarDatos(fichaId: string): Promise<DatosFichaDinamicaExport> {
    const ctx = programaActual();
    const [f] = await this.db
      .select({
        ficha: fichasMonitoreo,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        equipoMarca: equipos.marca,
        equipoModelo: equipos.nombreModelo,
        equipoSerie: equipos.numeroSerie,
        creadorNombres: usuarios.nombres,
        creadorApellidos: usuarios.apellidos,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(proyectos.id, fichasMonitoreo.proyectoId))
      .leftJoin(equipos, eq(equipos.id, fichasMonitoreo.equipoId))
      .leftJoin(usuarios, eq(usuarios.id, fichasMonitoreo.creadoPor))
      .where(
        and(
          eq(fichasMonitoreo.id, fichaId),
          ctx ? eq(proyectos.programaId, ctx.id) : undefined,
        ),
      )
      .limit(1);
    if (!f) throw new NotFoundException('Ficha no encontrada');

    const def = (f.ficha.agenteDefinicion ?? {}) as {
      motor?: string;
      nombre?: string;
      version?: number;
      tipoReferencia?: TipoReferenciaExport;
      formulario?: FormularioEsquema;
    };
    if (def.motor !== MOTOR_EDITOR || !def.formulario)
      throw new NotFoundException('La ficha no tiene un formulario diseñado.');

    const firmasRows = await this.db
      .select({
        rol: fichaFirmas.rolFirmante,
        nombre: fichaFirmas.nombreFirmante,
        imagen: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId))
      .orderBy(asc(fichaFirmas.createdAt));
    const fotosRows = await this.db
      .select({ url: fichaFotos.fotoUrl, nombre: fichaFotos.fotoNombre })
      .from(fichaFotos)
      .where(and(eq(fichaFotos.fichaId, fichaId), eq(fichaFotos.incluirInforme, true)))
      .orderBy(asc(fichaFotos.orden), asc(fichaFotos.createdAt));

    const creador = [f.creadorNombres, f.creadorApellidos].filter(Boolean).join(' ').trim();
    // Mismo orden que las plantillas de código: firma capturada → monitorista
    // elegido en la pantalla de firmas → usuario que llenó la ficha.
    const datos = (f.ficha.datosAgente ?? {}) as Record<string, unknown>;
    const elegido = typeof datos['monitorista'] === 'string' ? datos['monitorista'].trim() : '';
    const monitorista =
      firmasRows.find((r) => r.rol === 'monitorista')?.nombre?.trim() || elegido || creador || null;
    const proyecto = [f.proyectoCodigo, f.proyectoNombre].filter(Boolean).join(' — ');
    const equipo = f.equipoSerie
      ? [[f.equipoMarca, f.equipoModelo].filter(Boolean).join(' '), `N.° ${f.equipoSerie}`]
          .filter(Boolean)
          .join(' · ')
      : null;

    const cabecera: CabeceraFichaExport = {
      agente: def.nombre ?? 'Agente',
      version: typeof def.version === 'number' ? def.version : null,
      codigoCadena: f.ficha.codigoCadena,
      proyecto,
      fechaCampo: f.ficha.fechaCampo,
      horaInicio: f.ficha.horaInicio,
      horaFin: f.ficha.horaFin,
      equipo,
      tipoReferencia: def.tipoReferencia ?? 'puesto',
      dniEvaluado: f.ficha.dniEvaluado,
      nombreEvaluado: f.ficha.nombreEvaluado,
      puestoEvaluado: f.ficha.puestoEvaluado,
      areaEvaluado: f.ficha.areaEvaluado,
      puntoMonitoreo: f.ficha.puntoMonitoreo,
      monitorista,
      estado: f.ficha.estado,
    };

    return {
      cabecera,
      filasCabecera: filasCabecera(cabecera),
      secciones: seccionesExport(
        def.formulario,
        (f.ficha.datosAgente ?? {}) as Record<string, unknown>,
      ),
      notas: f.ficha.notasCampo?.trim() || null,
      fotos: fotosRows
        .map((r, i) => ({ nombre: r.nombre ?? `Fotografía ${i + 1}`, ruta: optionalUploadPath(r.url) }))
        .filter((r) => r.ruta),
      firmas: firmasRows.map((r) => ({
        rol: ROL_FIRMA[r.rol] ?? r.rol,
        nombre: r.nombre?.trim() || '—',
        imagen: optionalUploadPath(imagenDeFicha(r.imagen, fichaId, 'firma') ?? '') || null,
      })),
      esBorrador: f.ficha.estado === 'borrador',
    };
  }

  // ── PDF (espacios con motor PDF: San Martín) ──────────────────────────────

  async generarPdf(fichaId: string) {
    const d = await this.armarDatos(fichaId);
    const buffer = await this.renderizarDatos(d);
    return { buffer, esBorrador: d.esBorrador, fileName: nombreArchivoFicha(d.cabecera, 'pdf') };
  }

  async renderizarDatos(d: DatosFichaDinamicaExport): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('ficha-dinamica', 'renderizarDatos', [{ ...d, fotos: d.fotos.map(f => ({...f, ruta: rutaPortable(f.ruta)})), firmas: d.firmas.map(f => ({...f, imagen: f.imagen ? rutaPortable(f.imagen) : null})) }]);
    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 36, bufferPages: true });
      const partes: Buffer[] = [];
      doc.on('data', (c: Buffer) => partes.push(c));
      doc.on('end', () => resolve(Buffer.concat(partes)));
      doc.on('error', reject);
      try {
        this.dibujarPdf(doc, d);
        doc.end();
      } catch (e) {
        reject(e);
      }
    });
    return buffer;
  }

  private dibujarPdf(doc: PDFKit.PDFDocument, d: DatosFichaDinamicaExport) {
    const x0 = doc.page.margins.left;
    const ancho = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const fondo = () => doc.page.height - doc.page.margins.bottom;
    const asegurar = (alto: number) => {
      if (doc.y + alto > fondo()) doc.addPage();
    };

    doc.fillColor(AZUL).font('Helvetica-Bold').fontSize(15).text('FICHA DE CAMPO', x0, doc.y);
    doc
      .fillColor(GRIS)
      .font('Helvetica')
      .fontSize(9)
      .text(`${d.cabecera.agente} · formulario diseñado en SIGMA`);
    doc.moveDown(0.6);

    const tabla = (titulo: string, filas: FilaExport[]) => {
      asegurar(40);
      doc.fillColor(AZUL).font('Helvetica-Bold').fontSize(10.5).text(titulo, x0, doc.y);
      doc.moveDown(0.25);
      const wEtiq = ancho * 0.36;
      const wValor = ancho - wEtiq;
      filas.forEach((fila, i) => {
        doc.font('Helvetica').fontSize(9);
        const alto =
          Math.max(
            doc.heightOfString(fila.etiqueta, { width: wEtiq - 10 }),
            doc.heightOfString(fila.valor, { width: wValor - 10 }),
          ) + 8;
        asegurar(alto);
        const y = doc.y;
        if (i % 2 === 1) doc.rect(x0, y, ancho, alto).fill(FONDO);
        doc.moveTo(x0, y + alto).lineTo(x0 + ancho, y + alto).lineWidth(0.4).stroke(LINEA);
        doc.fillColor(GRIS).font('Helvetica-Bold').text(fila.etiqueta, x0 + 5, y + 4, { width: wEtiq - 10 });
        doc.fillColor('black').font('Helvetica').text(fila.valor, x0 + wEtiq + 5, y + 4, { width: wValor - 10 });
        doc.y = y + alto;
      });
      doc.moveDown(0.7);
    };

    tabla('Datos de la ficha', d.filasCabecera);
    for (const s of d.secciones) tabla(s.titulo, s.filas);
    if (d.notas) tabla('Notas de campo', [{ etiqueta: 'Notas', valor: d.notas }]);

    if (d.fotos.length) {
      asegurar(30);
      doc.fillColor(AZUL).font('Helvetica-Bold').fontSize(10.5).text('Fotografías', x0, doc.y);
      doc.moveDown(0.3);
      const w = (ancho - 12) / 2;
      const h = 150;
      for (let i = 0; i < d.fotos.length; i += 2) {
        asegurar(h + 18);
        const y = doc.y;
        d.fotos.slice(i, i + 2).forEach((foto, j) => {
          const x = x0 + j * (w + 12);
          try {
            doc.image(foto.ruta, x, y, { fit: [w, h], align: 'center', valign: 'center' });
          } catch {
            doc.rect(x, y, w, h).stroke(LINEA);
          }
          doc.fillColor(GRIS).font('Helvetica').fontSize(8).text(foto.nombre, x, y + h + 3, { width: w, align: 'center' });
        });
        doc.y = y + h + 18;
      }
      doc.moveDown(0.5);
    }

    // Firmas: las capturadas, o los espacios en blanco del monitorista y el jefe.
    const firmas: FirmaExport[] = d.firmas.length
      ? d.firmas
      : [
          { rol: 'Monitorista', nombre: d.cabecera.monitorista ?? '—', imagen: null },
          { rol: ROL_FIRMA.soma, nombre: '—', imagen: null },
        ];
    asegurar(110);
    doc.fillColor(AZUL).font('Helvetica-Bold').fontSize(10.5).text('Firmas', x0, doc.y);
    doc.moveDown(0.3);
    const col = 3;
    const wF = (ancho - (col - 1) * 12) / col;
    for (let i = 0; i < firmas.length; i += col) {
      asegurar(95);
      const y = doc.y;
      firmas.slice(i, i + col).forEach((fi, j) => {
        const x = x0 + j * (wF + 12);
        if (fi.imagen) {
          try {
            doc.image(fi.imagen, x + 10, y, { fit: [wF - 20, 50], align: 'center', valign: 'bottom' });
          } catch {
            /* firma ilegible: queda la línea */
          }
        }
        doc.moveTo(x, y + 56).lineTo(x + wF, y + 56).lineWidth(0.6).stroke('#9AA5B1');
        doc.fillColor('black').font('Helvetica').fontSize(8.5).text(fi.nombre, x, y + 60, { width: wF, align: 'center' });
        doc.fillColor(GRIS).fontSize(8).text(fi.rol, x, doc.y, { width: wF, align: 'center' });
      });
      doc.y = y + 92;
    }

    const paginas = doc.bufferedPageRange();
    for (let i = 0; i < paginas.count; i++) {
      doc.switchToPage(paginas.start + i);
      // El pie va dentro del margen inferior: sin bajar el margen, PDFKit
      // abriría una hoja nueva por cada pie escrito.
      const margenInferior = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const yPie = doc.page.height - margenInferior + 12;
      doc
        .fillColor(GRIS)
        .font('Helvetica')
        .fontSize(7.5)
        .text(
          `${d.cabecera.codigoCadena ?? 'Sin código'} · Página ${i + 1} de ${paginas.count}`,
          x0,
          yPie,
          { width: ancho, align: 'right', lineBreak: false },
        );
      doc.page.margins.bottom = margenInferior;
    }
  }

  // ── Excel (espacios con plantilla Excel: Cerro Verde) ─────────────────────

  async generarExcel(fichaId: string) {
    const d = await this.armarDatos(fichaId);
    const libro = new ExcelJS.Workbook();
    libro.creator = 'SIGMA';
    const hoja = libro.addWorksheet('Ficha de campo', {
      pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });
    hoja.columns = [{ width: 34 }, { width: 62 }];

    const titulo = hoja.addRow(['FICHA DE CAMPO']);
    titulo.font = { bold: true, size: 14, color: { argb: 'FF1F3A5F' } };
    hoja.mergeCells(titulo.number, 1, titulo.number, 2);
    const sub = hoja.addRow([`${d.cabecera.agente} · formulario diseñado en SIGMA`]);
    sub.font = { italic: true, color: { argb: 'FF5B6770' } };
    hoja.mergeCells(sub.number, 1, sub.number, 2);
    if (d.esBorrador) {
      const b = hoja.addRow(['BORRADOR — no es la versión final']);
      b.font = { bold: true, color: { argb: 'FF9A5B00' } };
      hoja.mergeCells(b.number, 1, b.number, 2);
    }

    const borde: Partial<ExcelJS.Borders> = {
      bottom: { style: 'thin', color: { argb: 'FFD5DBE1' } },
    };
    const bloque = (nombre: string, filas: FilaExport[]) => {
      hoja.addRow([]);
      const t = hoja.addRow([nombre]);
      t.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } };
      hoja.mergeCells(t.number, 1, t.number, 2);
      for (const f of filas) {
        const r = hoja.addRow([f.etiqueta, f.valor]);
        r.getCell(1).font = { bold: true, color: { argb: 'FF5B6770' } };
        r.alignment = { vertical: 'top', wrapText: true };
        r.eachCell((c) => (c.border = borde));
      }
    };

    bloque('Datos de la ficha', d.filasCabecera);
    for (const s of d.secciones) bloque(s.titulo, s.filas);
    if (d.notas) bloque('Notas de campo', [{ etiqueta: 'Notas', valor: d.notas }]);
    bloque(
      'Firmas',
      d.firmas.length
        ? d.firmas.map((f) => ({ etiqueta: f.rol, valor: f.nombre }))
        : [{ etiqueta: 'Monitorista', valor: d.cabecera.monitorista ?? '—' }],
    );
    if (d.fotos.length)
      bloque(
        'Fotografías',
        d.fotos.map((f, i) => ({ etiqueta: `Foto ${i + 1}`, valor: f.nombre })),
      );

    const buffer = Buffer.from(await libro.xlsx.writeBuffer());
    return { buffer, nombreArchivo: nombreArchivoFicha(d.cabecera, 'xlsx') };
  }
}
