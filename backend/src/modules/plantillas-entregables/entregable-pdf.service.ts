import { generarPdfRemoto } from '../../pdf-worker/cliente';
import { Injectable } from '@nestjs/common';
import { PDFDocument as PdfLib, StandardFonts, rgb } from 'pdf-lib';
import type { InformePayload } from '../informes/services/pdf-generator.service';
import {
  SECCIONES,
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
    const buffer = await generarPdfRemoto(
      'plantilla',
      'generar',
      [plantilla, datos, preview],
      plantilla.programaId,
    );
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
