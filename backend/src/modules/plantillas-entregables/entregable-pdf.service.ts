import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { PDFDocument as PdfLib, StandardFonts, rgb } from 'pdf-lib';
import { existsSync } from 'node:fs';
import { optionalUploadPath } from '../../common/upload-path';
import type { InformePayload } from '../informes/services/pdf-generator.service';
import {
  SECCIONES,
  esVacio,
  etiquetaVersion,
  type PlantillaResuelta,
  type Seccion,
} from './plantilla.model';

type Valor = string | number | boolean | null | undefined;
export interface Bloque {
  titulo?: string;
  campos: Record<string, Valor>;
  imagenes?: string[];
}
export type DatosEntregable = Partial<Record<Seccion, Bloque[]>>;

export function datosInforme(p: InformePayload): DatosEntregable {
  return {
    proyecto: [
      {
        campos: {
          Proyecto: p.proyecto.nombre,
          Código: p.proyecto.codigo,
          Cliente: p.proyecto.cliente,
          Sede: p.proyecto.sede,
          Inicio: p.proyecto.fechaInicio,
          Fin: p.proyecto.fechaFin,
          Agente: p.agente.nombre,
        },
      },
    ],
    resumen: [
      {
        campos: {
          'Total de fichas': p.fichas.length,
          'Superan límite': p.fichas.filter((f) => f.superaLimite).length,
          'Generado por': p.generadoPor,
          Fecha: p.generadoEn,
        },
      },
    ],
    resultados: p.fichas.map((f, i) => ({
      titulo: `Medición ${f.numero ?? i + 1}`,
      campos: {
        Fecha: f.fechaCampo,
        Inicio: f.horaInicio,
        Fin: f.horaFin,
        Evaluado: f.nombreEvaluado,
        DNI: f.dniEvaluado,
        Puesto: f.puestoEvaluado,
        Área: f.areaEvaluado,
        Punto: f.puntoMonitoreo,
        // El payload tradicional representa la ausencia con un guion largo.
        'Fuente de exposición':
          f.fuenteExposicion === '—' ? null : f.fuenteExposicion,
        Mínimo: f.valorMin,
        Máximo: f.valorMax,
        Pico: f.valorPico,
        TWA: f.valorTwa,
        Unidad: f.unidad,
        Límite: f.limitePermisible,
        'Supera límite': f.superaLimite,
        'Tipo de soldadura': f.tipoSoldadura,
        Observaciones: f.notasCampo,
      },
    })),
    sustento: p.fichas.map((f, i) => ({
      titulo: `Sustento ${f.numero ?? i + 1}`,
      campos: {
        'ID ficha': f.id,
        'Serie del equipo': f.equipoNumeroSerie,
        Marca: f.equipoMarca,
        Modelo: f.equipoModelo,
        Certificado: f.certificadoNumero,
        Laboratorio: f.certificadoLaboratorio,
        'Vigente hasta': f.certificadoVigenteHasta,
        'Archivo del equipo': f.archivoEquipoNombre,
      },
      imagenes: [f.graficaUrl, ...(f.fotos ?? []).map((x) => x.url)].filter(
        (x): x is string => !!x,
      ),
    })),
    firmas: (p.firmas ?? []).map((f) => ({
      campos: {
        Rol: f.rolFirmante,
        Nombre: f.nombreFirmante,
        DNI: f.dniFirmante,
        Fecha: f.firmadoEn,
        Evaluado: f.nombreEvaluado,
      },
      imagenes: [f.firmaImagenUrl],
    })),
  };
}
export interface CadenaDatos {
  codigo: string;
  proyectoNombre: string | null;
  proyectoCodigo: string | null;
  sedeNombre: string | null;
  agenteNombre: string | null;
  periodoInicio: string;
  periodoFin: string;
  estado?: string;
  firmadoEn?: string | null;
  items: Array<{
    numeroMuestra: number;
    fechaMuestra: string;
    horaMuestra?: string | null;
    nombreTrabajador: string | null;
    dniTrabajador?: string | null;
    puestoTrabajador?: string | null;
    areaTrabajador?: string | null;
    puntoMonitoreo?: string | null;
    valorMedido?: string | null;
    valorTwa: string | null;
    unidad: string;
    limitePermisible?: string | null;
    superaLimite?: boolean;
    numeroSerieEquipo?: string | null;
  }>;
}
export function datosCadena(c: CadenaDatos): DatosEntregable {
  return {
    proyecto: [
      {
        campos: {
          Código: c.codigo,
          Proyecto: c.proyectoNombre,
          'Código proyecto': c.proyectoCodigo,
          Sede: c.sedeNombre,
          Agente: c.agenteNombre,
          Inicio: c.periodoInicio,
          Fin: c.periodoFin,
        },
      },
    ],
    resumen: [
      { campos: { 'Total de muestras': c.items.length, Estado: c.estado } },
    ],
    resultados: c.items.map((i) => ({
      titulo: `Muestra ${i.numeroMuestra}`,
      campos: {
        Fecha: i.fechaMuestra,
        Hora: i.horaMuestra,
        Trabajador: i.nombreTrabajador,
        DNI: i.dniTrabajador,
        Puesto: i.puestoTrabajador,
        Área: i.areaTrabajador,
        Punto: i.puntoMonitoreo,
        Medición: i.valorMedido,
        TWA: i.valorTwa,
        Unidad: i.unidad,
        Límite: i.limitePermisible,
        'Supera límite': i.superaLimite,
        'Serie equipo': i.numeroSerieEquipo,
      },
    })),
    firmas: [{ campos: { Estado: c.estado, 'Firmado en': c.firmadoEn } }],
  };
}

@Injectable()
export class EntregablePdfService {
  async registrarVersion(
    buffer: Buffer,
    plantilla: PlantillaResuelta,
  ): Promise<Buffer> {
    const pdf = await PdfLib.load(buffer);
    const version = etiquetaVersion(plantilla);
    pdf.setSubject(version);
    pdf.setKeywords([
      version,
      plantilla.revision,
      plantilla.programaId,
      plantilla.agenteId ?? 'base',
    ]);
    // La configuración efectiva viaja también dentro del PDF, además de la BD.
    await pdf.attach(
      Buffer.from(JSON.stringify(plantilla)),
      'plantilla-sigma.json',
      {
        mimeType: 'application/json',
        description: 'Versión y configuración efectiva al emitir',
      },
    );
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    for (const [i, page] of pdf.getPages().entries()) {
      page.drawText(`${version} | ${i + 1}/${pdf.getPageCount()}`, {
        x: 32,
        y: 13,
        size: 6,
        font,
        color: rgb(0.3, 0.36, 0.43),
      });
    }
    return Buffer.from(await pdf.save({ useObjectStreams: false }));
  }

  async generar(
    plantilla: PlantillaResuelta,
    datos: DatosEntregable,
    preview = false,
  ): Promise<Buffer> {
    const c = plantilla.configuracion;
    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 45, bottom: 48, left: 45, right: 45 },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (b: Buffer) => chunks.push(b));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      const espacio = (alto = 45) => {
        if (doc.y + alto > 785) doc.addPage();
      };
      doc
        .font('Helvetica-Bold')
        .fontSize(21)
        .fillColor('#133653')
        .text(c.titulo);
      doc
        .moveDown(0.5)
        .font('Helvetica')
        .fontSize(9)
        .fillColor('#617286')
        .text(
          preview
            ? 'VISTA PREVIA · DATOS FICTICIOS · SIN VALIDEZ'
            : 'SIGMA · Entregable de monitoreo',
        );
      doc.moveDown();
      for (const key of c.orden) {
        const section = c.secciones[key];
        if (!section.visible) continue;
        const blocks =
          key === 'legal'
            ? [{ campos: { Texto: c.textoLegal } }]
            : (datos[key] ?? []);
        const filtrados = blocks
          .map((b) => ({
            ...b,
            campos: Object.fromEntries(
              Object.entries(b.campos).filter(
                ([, v]) => !c.omitirVacios || !esVacio(v),
              ),
            ),
          }))
          .filter(
            (b) =>
              !c.omitirVacios ||
              Object.keys(b.campos).length ||
              b.imagenes?.length,
          );
        if (c.omitirVacios && !filtrados.length) continue;
        espacio(65);
        doc
          .font('Helvetica-Bold')
          .fontSize(13)
          .fillColor('#133653')
          .text(section.titulo);
        doc.moveDown(0.4);
        if (!filtrados.length)
          doc
            .font('Helvetica')
            .fontSize(9)
            .fillColor('#617286')
            .text('Sin datos registrados.');
        for (const bloque of filtrados) {
          if (bloque.titulo) {
            espacio();
            doc.font('Helvetica-Bold').fontSize(10).text(bloque.titulo);
          }
          for (const [label, value] of Object.entries(bloque.campos)) {
            espacio(24);
            const text = esVacio(value)
              ? 'Sin registrar'
              : typeof value === 'boolean'
                ? value
                  ? 'Sí'
                  : 'No'
                : String(value);
            doc
              .font('Helvetica')
              .fontSize(9)
              .fillColor('#334155')
              .text(`${label}: ${text}`, { width: 505, lineGap: 3 });
          }
          for (const url of bloque.imagenes ?? []) {
            // Solo archivos de uploads del servidor; nunca se descargan URLs de una plantilla.
            const file = optionalUploadPath(url);
            if (file && existsSync(file)) {
              espacio(180);
              try {
                doc.image(file, 45, doc.y, { fit: [480, 160] });
                doc.y += 170;
              } catch {
                doc
                  .fontSize(9)
                  .text(
                    'Evidencia visual no compatible; consulte el archivo original en la ficha.',
                  );
              }
            }
          }
          doc.moveDown(0.7);
        }
        doc.moveDown(0.5);
      }
      doc.end();
    });
    return this.registrarVersion(buffer, plantilla);
  }

  ejemplo(tipo: 'informe' | 'cadena'): DatosEntregable {
    const datos: DatosEntregable = {
      proyecto: [
        {
          campos: {
            Proyecto: 'Campaña de ejemplo',
            Cliente: 'Cliente minero ficticio',
            Sede: 'Unidad demostrativa',
            Agente: 'Agente seleccionado',
            'Contacto opcional': '',
          },
        },
      ],
      resumen: [
        { campos: { Muestras: 2, Alertas: 0, 'Revisión pendiente': false } },
      ],
      resultados: [
        {
          titulo: tipo === 'cadena' ? 'Muestra 1' : 'Medición 1',
          campos: {
            Código: 'DEMO-001',
            Fecha: '2026-11-10',
            Evaluado: 'Persona ficticia',
            Valor: 0,
            Unidad: 'mg/m3',
            Observaciones: '',
          },
        },
      ],
      sustento: [
        {
          campos: {
            Equipo: 'SERIE-DEMO',
            Certificado: 'CAL-DEMO',
            'Archivo adicional': null,
          },
        },
      ],
      firmas: [
        { campos: { Responsable: 'Responsable de ejemplo', Firma: '' } },
      ],
    };
    return Object.fromEntries(
      SECCIONES.filter((k) => datos[k]).map((k) => [k, datos[k]]),
    );
  }
}
