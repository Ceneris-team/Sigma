import { imagenDeFicha } from '../upload/propiedad-upload';
import { uploadPath } from '../../common/upload-path';
import { IdentidadService } from '../identidad/identidad.service';
import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PlantillasEntregablesService } from '../plantillas-entregables/plantillas-entregables.service';
import { EntregablePdfService, datosInforme } from '../plantillas-entregables/entregable-pdf.service';
import type { PlantillaResuelta } from '../plantillas-entregables/plantilla.model';
import { Inject } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { eq, and, desc, sql, inArray, notInArray } from 'drizzle-orm';
import * as ExcelJS from 'exceljs';
import * as fs from 'fs/promises';
import * as path from 'path';
import { ChartJSNodeCanvas } from 'chartjs-node-canvas';
import { Chart as ChartJsInstance, registerables as chartJsRegisterables } from 'chart.js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { agenteDelPrograma } from '../../common/agentes-catalogo';
import { filtroPrograma, proyectoDelPrograma } from '../../common/programa-contexto';
import { PdfGeneratorService, type InformePayload } from './services/pdf-generator.service';
import { MonitoreoService } from '../monitoreo/monitoreo.service';
import { GenerarInformeDto, PrevisualizarInformeDto } from './dto/generar-informe.dto';
import { AprobarInformeDto } from './dto/aprobar-informe.dto';
import {
  agenteSoportaFichaCampo,
  plantillaFichaCampoPorAgente,
} from '../cadenas-custodia/ficha-campo-agentes.constants';
import { CadenasCustodiaService } from '../cadenas-custodia/cadenas-custodia.service';
import { ReportesCampoService } from '../reportes-campo/reportes-campo.service';
import {
  distribuirEvaluaciones,
  porcentajeCompletado,
  sumarDistribuciones,
} from './avance-evaluaciones.util';

ChartJsInstance.register(...chartJsRegisterables);
const chartCanvas = new ChartJSNodeCanvas({ width: 640, height: 360, backgroundColour: 'white' });

function colorPorPorcentajeExcel(pct: number): string {
  if (pct >= 80) return '#10b981';
  if (pct >= 50) return '#f59e0b';
  return '#ef4444';
}

/* ── tablas de interés ─────────────────────────────────────────────────── */
const {
  informes,
  informeVersiones,
  fichasMonitoreo,
  fichaArchivosEquipo,
  fichaFotos,
  historialFicha,
  certificadosCalibracion,
  proyectos,
  agentesMonitoreo,
  evaluacionesProgramadas,
  clientes,
  sedesMineras,
  usuarios,
  personal,
  equipos,
} = schema;

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'informes');

/**
 * Único estado de ficha que NO debe aparecer nunca en Informes: `borrador` (ficha
 * en edición, con campos o firmas pendientes; vive solo en el módulo de
 * Borradores). Los demás estados — Pendiente (completa / sincronizada /
 * con_incidencia), Aprobada, Observada y Anulada — sí se listan en Informes y se
 * incluyen al exportar el PDF del agente.
 */
const ESTADOS_FICHA_FUERA_DE_INFORME = ['borrador'] as const;

/** Condición reutilizable: la ficha ya no es un borrador. */
const fichaVisibleEnInforme = () =>
  notInArray(fichasMonitoreo.estado, [...ESTADOS_FICHA_FUERA_DE_INFORME]);

/** Desglose de fichas por estado de revisión para los contadores de Informes. */
export interface ConteoEstadosFicha {
  /** Enviadas y a la espera del líder (completa / sincronizada / con_incidencia). */
  pendiente: number;
  aprobada: number;
  observada: number;
  anulada: number;
}

const CONTEO_ESTADOS_VACIO = (): ConteoEstadosFicha => ({
  pendiente: 0,
  aprobada: 0,
  observada: 0,
  anulada: 0,
});

/** Agrupa un `estado` de ficha en el bucket que se muestra en los contadores. */
function bucketEstadoFicha(estado: string): keyof ConteoEstadosFicha | null {
  if (estado === 'borrador') return null;
  if (estado === 'aprobada') return 'aprobada';
  if (estado === 'observado') return 'observada';
  if (estado === 'anulado') return 'anulada';
  return 'pendiente'; // completa / sincronizada / con_incidencia
}

@Injectable()
export class InformesService {
  constructor(
    private readonly identidad: IdentidadService,
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly pdfGenerator: PdfGeneratorService,
    private readonly monitoreoService: MonitoreoService,
    private readonly cadenasCustodiaService: CadenasCustodiaService,
    private readonly reportesCampoService: ReportesCampoService,
    private readonly plantillas: PlantillasEntregablesService,
    private readonly entregablePdf: EntregablePdfService,
  ) {}

  private async pdfConPlantilla(payload: InformePayload, plantilla: PlantillaResuelta) {
    if (plantilla.versionBase || plantilla.versionAgente) {
      return this.identidad.aplicar(await this.entregablePdf.generar(plantilla, datosInforme(payload), payload.esPrevisualizacion), 'informe.pdf');
    }
    return this.identidad.aplicar(await this.entregablePdf.registrarVersion(await this.pdfGenerator.generarPdf(payload), plantilla), 'informe.pdf');
  }

  private _resolverFuenteExposicion(
    datosAgente: Record<string, unknown> | null | undefined,
    puntoMonitoreo: string | null,
  ): string {
    const datos = (datosAgente ?? {}) as Record<string, unknown>;
    const partes = [datos['fuenteRuido'], datos['fuenteMaquina'], datos['descripcionTarea'], datos['ubicacion']]
      .filter(Boolean)
      .map(String);
    if (partes.length > 0) return partes.join(' · ');
    return puntoMonitoreo?.trim() || '—';
  }

  private _compararPorAreaYFecha(
    a: { areaEvaluado: string | null; fechaCampo: string | Date },
    b: { areaEvaluado: string | null; fechaCampo: string | Date },
  ): number {
    const areaA = (a.areaEvaluado ?? '').toLowerCase();
    const areaB = (b.areaEvaluado ?? '').toLowerCase();
    if (areaA !== areaB) return areaA.localeCompare(areaB, 'es');
    return String(a.fechaCampo).localeCompare(String(b.fechaCampo));
  }

  private async firmasParaInforme(proyectoId: string, agenteId: string) {
    const rows = await this.monitoreoService.listarFirmasInforme(proyectoId, agenteId);
    return rows
      .filter((r) => imagenDeFicha(r.firmaImagenUrl, r.fichaId, 'firma'))
      .map((r) => {
        const datos = (r.datosAgente ?? {}) as Record<string, unknown>;
        return {
          fichaId: r.fichaId,
          rolFirmante: r.rolFirmante,
          nombreFirmante: r.nombreFirmante,
          dniFirmante: r.dniFirmante,
          firmaImagenUrl: r.firmaImagenUrl!,
          firmadoEn: r.firmadoEn ? String(r.firmadoEn) : null,
          fechaCampo: String(r.fechaCampo),
          nombreEvaluado: r.nombreEvaluado,
          dniEvaluado: r.dniEvaluado,
          tipoDisergonomico: datos['tipoDisergonomico'] === 'pantallas' ? 'pantallas' as const : null,
        };
      });
  }

  /** Fichas del informe con equipo, certificado vigente y archivo del dosímetro (HU-21). */
  private async obtenerFichasEnriquecidasParaInforme(
    proyectoId: string,
    agenteId: string,
    agenteNombre?: string,
  ) {
    const rows = await this.db
      .select({
        id: fichasMonitoreo.id,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        puestoEvaluado: fichasMonitoreo.puestoEvaluado,
        areaEvaluado: fichasMonitoreo.areaEvaluado,
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        datosAgente: fichasMonitoreo.datosAgente,
        valorMin: fichasMonitoreo.valorMin,
        valorMax: fichasMonitoreo.valorMax,
        valorPico: fichasMonitoreo.valorPico,
        valorTwa: fichasMonitoreo.valorTwa,
        unidad: fichasMonitoreo.unidad,
        limitePermisible: fichasMonitoreo.limitePermisible,
        superaLimite: fichasMonitoreo.superaLimite,
        notasCampo: fichasMonitoreo.notasCampo,
        equipoId: fichasMonitoreo.equipoId,
        numeroSerie: equipos.numeroSerie,
        marca: equipos.marca,
        nombreModelo: equipos.nombreModelo,
      })
      .from(fichasMonitoreo)
      .leftJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id))
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          eq(fichasMonitoreo.agenteId, agenteId),
          fichaVisibleEnInforme(),
        ),
      );

    if (rows.length === 0) return [];

    rows.sort((a, b) => this._compararPorAreaYFecha(a, b));

    const fichaIds = rows.map((r) => r.id);
    const equipoIds = [
      ...new Set(rows.map((r) => r.equipoId).filter((id): id is string => Boolean(id))),
    ];

    const archivosRows = await this.db
      .select({
        fichaId: fichaArchivosEquipo.fichaId,
        archivoNombre: fichaArchivosEquipo.archivoNombre,
        extraccionOk: fichaArchivosEquipo.extraccionOk,
        graficaUrl: fichaArchivosEquipo.graficaUrl,
        createdAt: fichaArchivosEquipo.createdAt,
      })
      .from(fichaArchivosEquipo)
      .where(inArray(fichaArchivosEquipo.fichaId, fichaIds))
      .orderBy(desc(fichaArchivosEquipo.createdAt));

    const archivoPorFicha = new Map<string, (typeof archivosRows)[number]>();
    for (const a of archivosRows) {
      const prev = archivoPorFicha.get(a.fichaId);
      if (!prev) {
        archivoPorFicha.set(a.fichaId, a);
        continue;
      }
      const score = (x: (typeof archivosRows)[number]) =>
        (x.extraccionOk ? 2 : 0) + (x.graficaUrl ? 1 : 0);
      if (score(a) > score(prev)) archivoPorFicha.set(a.fichaId, a);
    }

    const certsRows =
      equipoIds.length > 0
        ? await this.db
            .select({
              equipoId: certificadosCalibracion.equipoId,
              numeroCertificado: certificadosCalibracion.numeroCertificado,
              laboratorio: certificadosCalibracion.laboratorio,
              fechaVencimiento: certificadosCalibracion.fechaVencimiento,
            })
            .from(certificadosCalibracion)
            .where(
              and(
                inArray(certificadosCalibracion.equipoId, equipoIds),
                eq(certificadosCalibracion.vigente, true),
              ),
            )
        : [];

    const certPorEquipo = new Map<string, (typeof certsRows)[number]>();
    for (const c of certsRows) {
      if (!certPorEquipo.has(c.equipoId)) certPorEquipo.set(c.equipoId, c);
    }

    // Evidencia visual (fotos adjuntas, p. ej. captura del software de Blaze):
    // solo se consulta para los agentes cuya ficha de campo permite adjuntar
    // imágenes de evidencia, sin afectar a los demás agentes.
    const PLANTILLAS_CON_EVIDENCIA_VISUAL: ReadonlyArray<ReturnType<typeof plantillaFichaCampoPorAgente>> = [
      'dosimetria',
      'sonometria',
      'gases',
      'vibracion_cuerpo_completo',
      'vibracion_mano_brazo',
    ];
    const fotosPorFicha = new Map<string, { url: string; nombre: string | null }[]>();
    if (
      agenteNombre &&
      PLANTILLAS_CON_EVIDENCIA_VISUAL.includes(plantillaFichaCampoPorAgente(agenteNombre))
    ) {
      const fotosRows = await this.db
        .select({
          fichaId: fichaFotos.fichaId,
          fotoUrl: fichaFotos.fotoUrl,
          fotoNombre: fichaFotos.fotoNombre,
          orden: fichaFotos.orden,
          createdAt: fichaFotos.createdAt,
        })
        .from(fichaFotos)
        .where(and(inArray(fichaFotos.fichaId, fichaIds), eq(fichaFotos.incluirInforme, true)))
        .orderBy(fichaFotos.orden, fichaFotos.createdAt);

      for (const foto of fotosRows) {
        const lista = fotosPorFicha.get(foto.fichaId) ?? [];
        lista.push({ url: foto.fotoUrl, nombre: foto.fotoNombre });
        fotosPorFicha.set(foto.fichaId, lista);
      }
    }

    return rows.map((f, idx) => {
      const archivo = archivoPorFicha.get(f.id);
      const cert = f.equipoId ? certPorEquipo.get(f.equipoId) : undefined;
      const datos = (f.datosAgente ?? {}) as Record<string, unknown>;
      return {
        id: f.id,
        numero: idx + 1,
        fechaCampo: String(f.fechaCampo),
        horaInicio: String(f.horaInicio),
        horaFin: String(f.horaFin),
        nombreEvaluado: f.nombreEvaluado,
        dniEvaluado: f.dniEvaluado,
        puestoEvaluado: f.puestoEvaluado,
        areaEvaluado: f.areaEvaluado,
        puntoMonitoreo: f.puntoMonitoreo,
        fuenteExposicion: this._resolverFuenteExposicion(datos, f.puntoMonitoreo),
        valorMin: f.valorMin ? String(f.valorMin) : null,
        valorMax: f.valorMax ? String(f.valorMax) : null,
        valorPico: f.valorPico ? String(f.valorPico) : null,
        valorTwa: f.valorTwa ? String(f.valorTwa) : null,
        unidad: f.unidad,
        limitePermisible: f.limitePermisible ? String(f.limitePermisible) : null,
        superaLimite: f.superaLimite,
        notasCampo: f.notasCampo,
        equipoNumeroSerie: f.numeroSerie ?? null,
        equipoMarca: f.marca ?? null,
        equipoModelo: f.nombreModelo ?? null,
        certificadoNumero: cert?.numeroCertificado ?? null,
        certificadoLaboratorio: cert?.laboratorio ?? null,
        certificadoVigenteHasta: cert?.fechaVencimiento ? String(cert.fechaVencimiento) : null,
        archivoEquipoNombre: archivo?.archivoNombre ?? null,
        graficaUrl: archivo?.graficaUrl ?? null,
        fotos: fotosPorFicha.get(f.id) ?? undefined,
        tipoSoldadura: datos['tipoSoldadura'] ? String(datos['tipoSoldadura']) : null,
      };
    });
  }

  private async armarPayloadInforme(
    proyectoId: string,
    agenteId: string,
    usuarioNombre: string,
    esPrevisualizacion?: boolean,
  ): Promise<InformePayload> {
    const [proy] = await this.db
      .select({
        nombre: proyectos.nombre,
        codigo: proyectos.codigo,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const [agente] = await this.db
      .select({ nombre: agentesMonitoreo.nombre, descripcion: agentesMonitoreo.descripcion })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, agenteId))
      .limit(1);

    if (!agente) throw new NotFoundException('Agente de monitoreo no encontrado');

    const [clienteSede] = await this.db
      .select({ cliente: clientes.razonSocial, sede: sedesMineras.nombre })
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    const fichas = await this.obtenerFichasEnriquecidasParaInforme(proyectoId, agenteId, agente.nombre);

    return {
      proyecto: {
        nombre: proy.nombre,
        codigo: proy.codigo,
        cliente: clienteSede?.cliente || 'N/A',
        sede: clienteSede?.sede || 'N/A',
        fechaInicio: String(proy.fechaInicio),
        fechaFin: String(proy.fechaFin),
      },
      agente: { nombre: agente.nombre, descripcion: agente.descripcion },
      fichas,
      firmas: await this.firmasParaInforme(proyectoId, agenteId),
      generadoPor: usuarioNombre,
      generadoEn: new Date().toISOString(),
      esPrevisualizacion,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     LISTAR informes por proyecto
     ═══════════════════════════════════════════════════════════════════════ */

  async listarPorProyecto(proyectoId: string) {
    const rows = await this.db
      .select({
        id: informes.id,
        titulo: informes.titulo,
        tipoInforme: informes.tipoInforme,
        estado: informes.estado,
        versionActual: informes.versionActual,
        aprobadoPor: informes.aprobadoPor,
        aprobadoEn: informes.aprobadoEn,
        generadoPor: informes.generadoPor,
        createdAt: informes.createdAt,
        updatedAt: informes.updatedAt,
      })
      .from(informes)
      .where(eq(informes.proyectoId, proyectoId))
      .orderBy(desc(informes.createdAt));

    // Traer versiones de cada informe
    const result = await Promise.all(
      rows.map(async (inf) => {
        const versiones = await this.db
          .select()
          .from(informeVersiones)
          .where(eq(informeVersiones.informeId, inf.id))
          .orderBy(desc(informeVersiones.createdAt));

        return { ...inf, versiones };
      }),
    );

    return result;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     LISTAR agentes disponibles para un proyecto (con conteo de fichas)
     ═══════════════════════════════════════════════════════════════════════ */

  /**
   * Catálogo de agentes de higiene del espacio activo con la misma forma que
   * `listarAgentesConFichas`, pero sin proyecto: cero fichas, sin informe.
   * Sirve para que Informes muestre la lista de agentes en un espacio que
   * todavía no tiene proyectos (p. ej. un demo recién creado).
   */
  async listarAgentesCatalogo() {
    const agentes = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre, descripcion: agentesMonitoreo.descripcion })
      .from(agentesMonitoreo)
      .where(agenteDelPrograma())
      .orderBy(agentesMonitoreo.nombre);

    return {
      proyecto: null,
      agentes: agentes.map((ag) => ({
        agente: ag,
        fichasCount: 0,
        conteoEstados: CONTEO_ESTADOS_VACIO(),
        informe: null,
        soportaFichaCampo: agenteSoportaFichaCampo(ag.nombre),
        plantillaFichaCampo: plantillaFichaCampoPorAgente(ag.nombre),
        fichasCampo: [],
      })),
      totalesEstados: CONTEO_ESTADOS_VACIO(),
    };
  }

  async listarAgentesConFichas(proyectoId: string) {
    // Verificar que el proyecto existe
    const [proy] = await this.db
      .select({ id: proyectos.id, nombre: proyectos.nombre })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    // Traer los agentes activos del catálogo de San Martín (los de Cerro Verde
    // viven en la misma tabla; ver `agenteDelPrograma`).
    const agentes = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre, descripcion: agentesMonitoreo.descripcion })
      .from(agentesMonitoreo)
      .where(agenteDelPrograma())
      .orderBy(agentesMonitoreo.nombre);

    // Conteo de fichas por (agente, estado) en una sola consulta agrupada. Sirve
    // para el contador de cada tarjeta de agente y para la barra de resumen del
    // proyecto, sin recorrer fichas en el cliente.
    const filasConteo = await this.db
      .select({
        agenteId: fichasMonitoreo.agenteId,
        estado: fichasMonitoreo.estado,
        count: sql<number>`count(*)`,
      })
      .from(fichasMonitoreo)
      .where(and(eq(fichasMonitoreo.proyectoId, proyectoId), fichaVisibleEnInforme()))
      .groupBy(fichasMonitoreo.agenteId, fichasMonitoreo.estado);

    const conteoPorAgente = new Map<string, ConteoEstadosFicha>();
    const totalesEstados = CONTEO_ESTADOS_VACIO();
    for (const fila of filasConteo) {
      const bucket = bucketEstadoFicha(fila.estado);
      if (!bucket) continue;
      const n = Number(fila.count) || 0;
      const acc = conteoPorAgente.get(fila.agenteId) ?? CONTEO_ESTADOS_VACIO();
      acc[bucket] += n;
      conteoPorAgente.set(fila.agenteId, acc);
      totalesEstados[bucket] += n;
    }

    // Para cada agente, contar fichas y buscar si ya existe informe
    const resultado = await Promise.all(
      agentes.map(async (ag) => {
        const fichasCount = await this.db
          .select({ count: sql<number>`count(*)` })
          .from(fichasMonitoreo)
          .where(
            and(
              eq(fichasMonitoreo.proyectoId, proyectoId),
              eq(fichasMonitoreo.agenteId, ag.id),
              fichaVisibleEnInforme(),
            ),
          );

        const [informeExistente] = await this.db
          .select({ id: informes.id, estado: informes.estado, versionActual: informes.versionActual })
          .from(informes)
          .where(
            and(
              eq(informes.proyectoId, proyectoId),
              sql`${informes.titulo} ILIKE ${`%${ag.nombre}%`}`,
            ),
          )
          .limit(1);

        const plantillaFicha = plantillaFichaCampoPorAgente(ag.nombre);
        let fichasCampo: {
          id: string;
          nombreEvaluado: string | null;
          dniEvaluado: string | null;
          puntoMonitoreo: string | null;
          fechaCampo: string;
          codigoCadena: string | null;
          createdAt: string;
          estadoFicha: string;
          aprobadaInforme: boolean;
          nombreMonitorista: string | null;
        }[] = [];

        if (plantillaFicha === 'dosimetria') {
          fichasCampo = await this.db
            .select({
              id: fichasMonitoreo.id,
              nombreEvaluado: fichasMonitoreo.nombreEvaluado,
              dniEvaluado: fichasMonitoreo.dniEvaluado,
              puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
              fechaCampo: fichasMonitoreo.fechaCampo,
              codigoCadena: fichasMonitoreo.codigoCadena,
              createdAt: fichasMonitoreo.createdAt,
              estadoFicha: fichasMonitoreo.estado,
              aprobadaInforme: fichasMonitoreo.aprobadaInforme,
              creadoPor: fichasMonitoreo.creadoPor,
              nombreMonitorista: sql<string | null>`trim(${usuarios.nombres} || ' ' || ${usuarios.apellidos})`,
            })
            .from(fichasMonitoreo)
            .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
            .where(
              and(
                eq(fichasMonitoreo.proyectoId, proyectoId),
                eq(fichasMonitoreo.agenteId, ag.id),
                fichaVisibleEnInforme(),
              ),
            )
            .orderBy(desc(fichasMonitoreo.createdAt));
        } else if (
          plantillaFicha === 'agentes_quimicos' ||
          plantillaFicha === 'humos_metalicos' ||
          plantillaFicha === 'gases' ||
          plantillaFicha === 'biologicos' ||
          plantillaFicha === 'estres_termico_calor' ||
          plantillaFicha === 'estres_termico_frio' ||
          plantillaFicha === 'factores_disergonomicos' ||
          plantillaFicha === 'factores_psicosociales' ||
          plantillaFicha === 'iluminacion' ||
          plantillaFicha === 'radiacion_uv' ||
          plantillaFicha === 'sonometria' ||
          plantillaFicha === 'vibracion_mano_brazo' ||
          plantillaFicha === 'vibracion_cuerpo_completo'
        ) {
          fichasCampo = await this.db
            .select({
              id: fichasMonitoreo.id,
              nombreEvaluado: fichasMonitoreo.nombreEvaluado,
              dniEvaluado: fichasMonitoreo.dniEvaluado,
              puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
              fechaCampo: fichasMonitoreo.fechaCampo,
              codigoCadena: fichasMonitoreo.codigoCadena,
              createdAt: fichasMonitoreo.createdAt,
              estadoFicha: fichasMonitoreo.estado,
              aprobadaInforme: fichasMonitoreo.aprobadaInforme,
              creadoPor: fichasMonitoreo.creadoPor,
              nombreMonitorista: sql<string | null>`trim(${usuarios.nombres} || ' ' || ${usuarios.apellidos})`,
            })
            .from(fichasMonitoreo)
            .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
            .where(
              and(
                eq(fichasMonitoreo.proyectoId, proyectoId),
                eq(fichasMonitoreo.agenteId, ag.id),
                fichaVisibleEnInforme(),
              ),
            )
            .orderBy(desc(fichasMonitoreo.createdAt));
        }

        return {
          agente: ag,
          fichasCount: Number(fichasCount[0]?.count || 0),
          conteoEstados: conteoPorAgente.get(ag.id) ?? CONTEO_ESTADOS_VACIO(),
          informe: informeExistente || null,
          soportaFichaCampo: agenteSoportaFichaCampo(ag.nombre),
          plantillaFichaCampo: plantillaFicha,
          fichasCampo,
        };
      }),
    );

    return { proyecto: proy, agentes: resultado, totalesEstados };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     GENERAR informe (PDF)
     ═══════════════════════════════════════════════════════════════════════ */

  async generarInforme(dto: GenerarInformeDto, usuarioId: string, usuarioNombre: string) {
    const { proyectoId, agenteId } = dto;

    const payload = await this.armarPayloadInforme(proyectoId, agenteId, usuarioNombre);
    const fichas = payload.fichas;

    const [agente] = await this.db
      .select({ nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, agenteId))
      .limit(1);

    const [proy] = await this.db
      .select({
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    const plantillaSnapshot = await this.plantillas.actual('informe', agenteId);
    const pdfBuffer = await this.pdfConPlantilla(payload, plantillaSnapshot);

    // 5. Guardar archivo
    const fechaStr = new Date().toISOString().split('T')[0];
    const safeAgente = (agente?.nombre ?? 'agente').replace(/[^a-zA-Z0-9]/g, '_');
    const safeProy = (proy?.codigo || proy?.nombre || 'proyecto').replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
    const fileName = `Informe_Tecnico_${safeProy}_${safeAgente}_${fechaStr}_${randomUUID()}.pdf`;
    const filePath = path.join(UPLOAD_DIR, fileName);

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(filePath, pdfBuffer);

    // 6. Crear o actualizar informe
    const titulo = `Informe Técnico - ${agente?.nombre ?? payload.agente.nombre}`;

    let informeId: string;
    let versionNum: number;

    const [existente] = await this.db
      .select({ id: informes.id, versionActual: informes.versionActual })
      .from(informes)
      .where(
        and(eq(informes.proyectoId, proyectoId), sql`${informes.titulo} = ${titulo}`),
      )
      .limit(1);

    if (existente) {
      // Nueva versión
      versionNum = (existente.versionActual || 0) + 1;
      await this.db
        .update(informes)
        .set({
          versionActual: versionNum,
          estado: 'en_revision',
          generadoPor: usuarioId,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(informes.id, existente.id));
      informeId = existente.id;
    } else {
      // Nuevo informe
      const [nuevo] = await this.db
        .insert(informes)
        .values({
          proyectoId,
          tipoInforme: 'tecnico_campo',
          titulo,
          periodoInicio: proy?.fechaInicio ?? payload.proyecto.fechaInicio,
          periodoFin: proy?.fechaFin ?? payload.proyecto.fechaFin,
          estado: 'en_revision',
          versionActual: 1,
          generadoPor: usuarioId,
        })
        .returning();
      informeId = nuevo.id;
      versionNum = 1;
    }

    // 7. Guardar versión
    const [version] = await this.db
      .insert(informeVersiones)
      .values({
        informeId,
        numeroVersion: versionNum,
        plantillaSnapshot,
        archivoUrl: `/uploads/informes/${fileName}`,
        archivoNombre: fileName,
        formato: 'pdf',
        estado: 'borrador',
        notasRevision: dto.notasRevision || null,
        generadoPor: usuarioId,
      })
      .returning();

    const fichasCampoResult = await this.cadenasCustodiaService
      .regenerarFichasCampoPorAgente(proyectoId, agenteId, usuarioNombre)
      .catch(() => ({ regeneradas: 0, errores: 0 }));

    return {
      mensaje: 'Informe técnico generado correctamente',
      informeId,
      versionId: version.id,
      version: versionNum,
      archivoNombre: fileName,
      totalFichas: fichas.length,
      fichasCampoRegeneradas: fichasCampoResult.regeneradas,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     PREVISUALIZAR informe (PDF borrador sin guardar)
     ═══════════════════════════════════════════════════════════════════════ */

  async previsualizarInforme(dto: PrevisualizarInformeDto, usuarioNombre: string) {
    const { proyectoId, agenteId } = dto;
    const payload = await this.armarPayloadInforme(proyectoId, agenteId, usuarioNombre, true);
    const plantilla = await this.plantillas.actual('informe', agenteId);
    const pdfBuffer = await this.pdfConPlantilla(payload, plantilla);
    return { pdfBuffer, totalFichas: payload.fichas.length };
  }

  /**
   * Regenera el PDF de la última versión del informe (si existe y no está aprobado).
   * Se invoca tras procesar archivo de equipo para incluir gráficas y valores actualizados.
   */
  async sincronizarInformePendientePorFicha(
    fichaId: string,
    generadoPor = 'SIGMA — actualización automática (carga de data)',
  ): Promise<{ actualizado: boolean; motivo?: string; informeId?: string; versionId?: string }> {
    const [ficha] = await this.db
      .select({
        proyectoId: fichasMonitoreo.proyectoId,
        agenteId: fichasMonitoreo.agenteId,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha?.agenteId || !ficha.proyectoId) {
      return { actualizado: false, motivo: 'ficha_sin_agente_o_proyecto' };
    }

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, ficha.agenteId))
      .limit(1);

    if (!agente) return { actualizado: false, motivo: 'agente_no_encontrado' };

    const [informe] = await this.db
      .select({
        id: informes.id,
        estado: informes.estado,
      })
      .from(informes)
      .where(
        and(
          eq(informes.proyectoId, ficha.proyectoId),
          sql`${informes.titulo} ILIKE ${'%' + agente.nombre + '%'}`,
        ),
      )
      .orderBy(desc(informes.updatedAt))
      .limit(1);

    if (!informe) return { actualizado: false, motivo: 'sin_informe_generado' };
    if (informe.estado === 'aprobado') {
      return { actualizado: false, motivo: 'informe_aprobado' };
    }

    const [version] = await this.db
      .select({
        id: informeVersiones.id,
        archivoNombre: informeVersiones.archivoNombre,
        plantillaSnapshot: informeVersiones.plantillaSnapshot,
      })
      .from(informeVersiones)
      .where(eq(informeVersiones.informeId, informe.id))
      .orderBy(desc(informeVersiones.numeroVersion))
      .limit(1);

    if (!version?.archivoNombre) {
      return { actualizado: false, motivo: 'sin_version_pdf' };
    }

    if (version.plantillaSnapshot) {
      return { actualizado: false, motivo: 'documento_versionado_genere_nueva_version' };
    }

    const payload = await this.armarPayloadInforme(ficha.proyectoId, ficha.agenteId, generadoPor);
    const plantillaSnapshot = await this.plantillas.inicial('informe', ficha.agenteId);
    const pdfBuffer = await this.pdfConPlantilla(payload, plantillaSnapshot);
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(UPLOAD_DIR, version.archivoNombre), pdfBuffer);
    await this.db.update(informeVersiones).set({ plantillaSnapshot }).where(eq(informeVersiones.id, version.id));

    const ahora = new Date().toISOString();
    await this.db
      .update(informes)
      .set({ estado: 'en_revision', updatedAt: ahora })
      .where(eq(informes.id, informe.id));

    return {
      actualizado: true,
      informeId: informe.id,
      versionId: version.id,
    };
  }

  /**
   * Revierte la aprobación del informe (proyecto + agente de la ficha) cuando se
   * quita el "aprobado" de una de sus fichas de campo. Sin esto, el informe queda
   * en estado `aprobado`; al re-aprobar la ficha el tablero volvía a pintarse verde
   * sin pasar de nuevo por la aprobación del líder. Deja el informe y su última
   * versión listos para una nueva revisión/aprobación manual.
   */
  async revertirAprobacionInformePorFicha(
    fichaId: string,
  ): Promise<{ revertido: boolean; motivo?: string; informeId?: string }> {
    const [ficha] = await this.db
      .select({
        proyectoId: fichasMonitoreo.proyectoId,
        agenteId: fichasMonitoreo.agenteId,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha?.agenteId || !ficha.proyectoId) {
      return { revertido: false, motivo: 'ficha_sin_agente_o_proyecto' };
    }

    const [agente] = await this.db
      .select({ nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, ficha.agenteId))
      .limit(1);

    if (!agente) return { revertido: false, motivo: 'agente_no_encontrado' };

    const [informe] = await this.db
      .select({ id: informes.id, estado: informes.estado })
      .from(informes)
      .where(
        and(
          eq(informes.proyectoId, ficha.proyectoId),
          sql`${informes.titulo} ILIKE ${'%' + agente.nombre + '%'}`,
        ),
      )
      .orderBy(desc(informes.updatedAt))
      .limit(1);

    if (!informe) return { revertido: false, motivo: 'sin_informe_generado' };
    if (informe.estado !== 'aprobado') {
      return { revertido: false, motivo: 'informe_no_aprobado' };
    }

    const ahora = new Date().toISOString();

    // El informe vuelve a revisión: exige que el líder lo apruebe de nuevo.
    await this.db
      .update(informes)
      .set({ estado: 'en_revision', aprobadoPor: null, aprobadoEn: null, updatedAt: ahora })
      .where(eq(informes.id, informe.id));

    // La última versión aprobada vuelve a borrador para poder re-aprobarse.
    const [ultimaVersion] = await this.db
      .select({ id: informeVersiones.id })
      .from(informeVersiones)
      .where(eq(informeVersiones.informeId, informe.id))
      .orderBy(desc(informeVersiones.numeroVersion))
      .limit(1);

    if (ultimaVersion) {
      await this.db
        .update(informeVersiones)
        .set({ estado: 'borrador', aprobadoPor: null, aprobadoEn: null })
        .where(eq(informeVersiones.id, ultimaVersion.id));
    }

    return { revertido: true, informeId: informe.id };
  }

  private async resolverAgenteIdDesdeInforme(
    informe: { titulo: string; proyectoId: string },
  ): Promise<string | null> {
    const prefijo = 'Informe Técnico - ';
    const nombre =
      informe.titulo.startsWith(prefijo) ? informe.titulo.slice(prefijo.length).trim() : informe.titulo;

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.nombre, nombre))
      .limit(1);

    if (agente) return agente.id;

    const [porFicha] = await this.db
      .select({ agenteId: fichasMonitoreo.agenteId })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.proyectoId, informe.proyectoId))
      .limit(1);

    return porFicha?.agenteId ?? null;
  }

  /* ═══════════════════════════════════════════════════════════════════════
     APROBAR informe
     ═══════════════════════════════════════════════════════════════════════ */

  async aprobarInforme(dto: AprobarInformeDto, usuarioId: string) {
    const [version] = await this.db
      .select()
      .from(informeVersiones)
      .where(eq(informeVersiones.id, dto.versionId))
      .limit(1);

    if (!version) throw new NotFoundException('Versión de informe no encontrada');

    const [informe] = await this.db
      .select()
      .from(informes)
      .where(eq(informes.id, version.informeId))
      .limit(1);

    if (!informe) throw new NotFoundException('Informe no encontrado');

    if (informe.estado === 'aprobado') {
      throw new BadRequestException('Este informe ya fue aprobado');
    }

    const ahora = new Date().toISOString();

    // Actualizar versión a aprobada
    await this.db
      .update(informeVersiones)
      .set({
        estado: 'aprobado',
        aprobadoPor: usuarioId,
        aprobadoEn: ahora,
        notasRevision: dto.notasRevision || version.notasRevision,
      })
      .where(eq(informeVersiones.id, dto.versionId));

    // Actualizar informe principal
    await this.db
      .update(informes)
      .set({
        estado: 'aprobado',
        aprobadoPor: usuarioId,
        aprobadoEn: ahora,
        updatedAt: ahora,
      })
      .where(eq(informes.id, informe.id));

    return {
      mensaje: 'Informe aprobado correctamente',
      informeId: informe.id,
      versionId: version.id,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     DESCARGAR versión PDF
     ═══════════════════════════════════════════════════════════════════════ */

  async descargarVersion(versionId: string) {
    const [version] = await this.db
      .select()
      .from(informeVersiones)
      .where(eq(informeVersiones.id, versionId))
      .limit(1);

    if (!version) throw new NotFoundException('Versión no encontrada');

    const [informe] = await this.db
      .select({
        id: informes.id,
        proyectoId: informes.proyectoId,
        titulo: informes.titulo,
        estado: informes.estado,
      })
      .from(informes)
      .where(and(eq(informes.id, version.informeId), proyectoDelPrograma(informes.proyectoId)))
      .limit(1);

    if (!informe) throw new NotFoundException('Informe no encontrado');

    const fileName = version.archivoNombre;
    const filePath = path.join(UPLOAD_DIR, fileName);

    if (informe.estado !== 'aprobado' && !version.plantillaSnapshot) {
      const agenteId = await this.resolverAgenteIdDesdeInforme(informe);
      if (agenteId) {
        const payload = await this.armarPayloadInforme(
          informe.proyectoId,
          agenteId,
          'SIGMA — descarga con datos actualizados',
        );
        const plantillaSnapshot = await this.plantillas.inicial('informe', agenteId);
        const buffer = await this.pdfConPlantilla(payload, plantillaSnapshot);
        await fs.mkdir(UPLOAD_DIR, { recursive: true });
        await fs.writeFile(filePath, buffer);
        await this.db.update(informeVersiones).set({ plantillaSnapshot }).where(eq(informeVersiones.id, version.id));
        return { buffer, fileName, contentType: 'application/pdf' };
      }
    }

    try {
      const buffer = await fs.readFile(uploadPath(`/uploads/informes/${fileName}`));
      return { buffer, fileName, contentType: 'application/pdf' };
    } catch {
      throw new NotFoundException('Archivo PDF no encontrado en el servidor');
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
     OBTENER una versión específica
     ═══════════════════════════════════════════════════════════════════════ */

  async obtenerVersion(versionId: string) {
    const [version] = await this.db
      .select()
      .from(informeVersiones)
      .where(eq(informeVersiones.id, versionId))
      .limit(1);

    if (!version) throw new NotFoundException('Versión no encontrada');

    const [informe] = await this.db
      .select()
      .from(informes)
      .where(and(eq(informes.id, version.informeId), proyectoDelPrograma(informes.proyectoId)))
      .limit(1);

    if (!informe) throw new NotFoundException('Versión no encontrada');
    return { ...version, informe };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     RESULTADOS consolidados por proyecto + agente (HU-13)
     ═══════════════════════════════════════════════════════════════════════ */

  private async _cargarFilasResultados(proyectoId: string, agenteId: string) {
    const [proy] = await this.db
      .select({ id: proyectos.id, nombre: proyectos.nombre, codigo: proyectos.codigo })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre, descripcion: agentesMonitoreo.descripcion })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, agenteId))
      .limit(1);

    if (!agente) throw new NotFoundException('Agente no encontrado');

    const fichas = await this.db
      .select({
        id: fichasMonitoreo.id,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        puestoEvaluado: fichasMonitoreo.puestoEvaluado,
        areaEvaluado: fichasMonitoreo.areaEvaluado,
        valorMin: fichasMonitoreo.valorMin,
        valorMax: fichasMonitoreo.valorMax,
        valorPico: fichasMonitoreo.valorPico,
        valorTwa: fichasMonitoreo.valorTwa,
        unidad: fichasMonitoreo.unidad,
        limitePermisible: fichasMonitoreo.limitePermisible,
        superaLimite: fichasMonitoreo.superaLimite,
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        datosAgente: fichasMonitoreo.datosAgente,
        estado: fichasMonitoreo.estado,
        notasCampo: fichasMonitoreo.notasCampo,
        numeroSerie: equipos.numeroSerie,
        nombreModelo: equipos.nombreModelo,
        marca: equipos.marca,
      })
      .from(fichasMonitoreo)
      .leftJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id))
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          eq(fichasMonitoreo.agenteId, agenteId),
          fichaVisibleEnInforme(),
        ),
      );

    fichas.sort((a, b) => this._compararPorAreaYFecha(a, b));

    const filas = fichas.map((f, idx) => {
      const datos = (f.datosAgente ?? {}) as Record<string, unknown>;
      return {
        numero: idx + 1,
        id: f.id,
        fechaCampo: String(f.fechaCampo),
        horaInicio: String(f.horaInicio),
        horaFin: String(f.horaFin),
        areaEvaluado: f.areaEvaluado,
        puestoEvaluado: f.puestoEvaluado,
        fuenteExposicion: this._resolverFuenteExposicion(datos, f.puntoMonitoreo),
        nombreEvaluado: f.nombreEvaluado,
        dniEvaluado: f.dniEvaluado,
        puntoMonitoreo: f.puntoMonitoreo,
        valorMin: f.valorMin != null ? String(f.valorMin) : null,
        valorMax: f.valorMax != null ? String(f.valorMax) : null,
        valorPico: f.valorPico != null ? String(f.valorPico) : null,
        valorTwa: f.valorTwa != null ? String(f.valorTwa) : null,
        unidad: f.unidad,
        limitePermisible: f.limitePermisible != null ? String(f.limitePermisible) : null,
        superaLimite: f.superaLimite,
        estado: f.estado,
        notasCampo: f.notasCampo,
        equipoNumeroSerie: f.numeroSerie ?? null,
        equipoModelo: [f.marca, f.nombreModelo].filter(Boolean).join(' ') || null,
      };
    });

    return { proyecto: proy, agente, filas };
  }

  async obtenerResultadosAgente(proyectoId: string, agenteId: string) {
    const { proyecto, agente, filas } = await this._cargarFilasResultados(proyectoId, agenteId);

    const superaLimiteCount = filas.filter((f) => f.superaLimite).length;
    const resumenValores = {
      valorMin: null as string | null,
      valorMax: null as string | null,
      valorPico: null as string | null,
      valorTwa: null as string | null,
    };

    for (const f of filas) {
      if (f.valorMin !== null && (resumenValores.valorMin === null || f.valorMin < resumenValores.valorMin)) {
        resumenValores.valorMin = f.valorMin;
      }
      if (f.valorMax !== null && (resumenValores.valorMax === null || f.valorMax > resumenValores.valorMax)) {
        resumenValores.valorMax = f.valorMax;
      }
      if (f.valorPico !== null && (resumenValores.valorPico === null || f.valorPico > resumenValores.valorPico)) {
        resumenValores.valorPico = f.valorPico;
      }
      if (f.valorTwa !== null && (resumenValores.valorTwa === null || f.valorTwa > resumenValores.valorTwa)) {
        resumenValores.valorTwa = f.valorTwa;
      }
    }

    return {
      proyecto,
      agente,
      totalFichas: filas.length,
      fichasSuperaLimite: superaLimiteCount,
      resumenValores,
      filas,
    };
  }

  private _slugArchivo(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase()
      .slice(0, 60);
  }

  async exportarResultadosWord(proyectoId: string, agenteId: string) {
    const { proyecto, agente, filas } = await this._cargarFilasResultados(proyectoId, agenteId);

    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const titulo = `RESULTADOS — ${proyecto.codigo ? `${proyecto.codigo} · ` : ''}${proyecto.nombre} — ${agente.nombre}`;
    const headers = [
      'N°',
      'Fecha',
      'Área',
      'Puesto',
      'Fuente de exposición',
      'Evaluado',
      'Mín',
      'Máx',
      'Pico',
      'TWA',
      'Unidad',
      'Límite',
      'Supera',
    ];

    const colWidths = ['3%', '7%', '9%', '9%', '13%', '11%', '6%', '6%', '6%', '6%', '5%', '6%', '5%'];
    const colgroup = colWidths.map((w) => `<col style="width:${w};" />`).join('');

    const headerRow = headers
      .map((h) => `<th>${esc(h)}</th>`)
      .join('');

    const bodyRows = filas
      .map((f, idx) => {
        const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
        const cells = [
          String(f.numero),
          f.fechaCampo,
          f.areaEvaluado ?? '—',
          f.puestoEvaluado ?? '—',
          f.fuenteExposicion,
          f.nombreEvaluado ?? '—',
          f.valorMin ?? '—',
          f.valorMax ?? '—',
          f.valorPico ?? '—',
          f.valorTwa ?? '—',
          f.unidad,
          f.limitePermisible ?? '—',
          f.superaLimite ? 'Sí' : 'No',
        ];
        const tds = cells
          .map((c, i) => {
            const align = i === 0 || i >= 6 ? 'center' : 'left';
            return `<td style="background:${bg};text-align:${align};">${esc(String(c))}</td>`;
          })
          .join('');
        return `<tr>${tds}</tr>`;
      })
      .join('');

    const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<meta name="ProgId" content="Word.Document">
<meta name="Generator" content="SIGMA">
<title>${esc(titulo)}</title>
<!--[if gte mso 9]>
<xml>
<w:WordDocument>
  <w:View>Print</w:View>
  <w:Zoom>100</w:Zoom>
</w:WordDocument>
</xml>
<![endif]-->
<style>
@page Section1 {
  size: 29.7cm 21cm;
  margin: 1.5cm 1.2cm 1.5cm 1.2cm;
  mso-page-orientation: landscape;
}
div.Section1 { page: Section1; }
body {
  font-family: Arial, Helvetica, sans-serif;
  margin: 0;
  padding: 0;
}
h2 {
  color: #0B2341;
  font-size: 12pt;
  margin: 0 0 6pt 0;
  text-align: left;
}
p.desc {
  font-size: 9pt;
  color: #475569;
  margin: 0 0 10pt 0;
  text-align: left;
}
table.resultados {
  width: 100%;
  max-width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 7.5pt;
  margin: 0;
}
table.resultados th,
table.resultados td {
  border: 1px solid #94a3b8;
  padding: 3pt 4pt;
  vertical-align: top;
  word-wrap: break-word;
  overflow-wrap: break-word;
}
table.resultados th {
  background: #0B2341;
  color: #ffffff;
  font-weight: bold;
  text-align: center;
}
</style>
</head>
<body>
<div class="Section1">
<h2>${esc(titulo)}</h2>
<p class="desc">Tabla consolidada de mediciones ordenada por área y fecha. Copiar al informe técnico Word.</p>
<table class="resultados" cellspacing="0" cellpadding="0" align="left">
<colgroup>${colgroup}</colgroup>
<thead><tr>${headerRow}</tr></thead>
<tbody>${bodyRows}</tbody>
</table>
</div>
</body>
</html>`;

    const codigo = proyecto.codigo ?? 'proyecto';
    const slugAgente = this._slugArchivo(agente.nombre);
    const filename = `resultados-${codigo}-${slugAgente}.doc`;

    return { buffer: Buffer.from(html, 'utf-8'), filename };
  }

  /* ── PROGRAMACIÓN DE EVALUACIONES (Programado del dashboard de avance) ── */

  async listarProgramados(proyectoId: string) {
    const [proy] = await this.db
      .select({ id: proyectos.id, nombre: proyectos.nombre })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const agentes = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(agenteDelPrograma())
      .orderBy(agentesMonitoreo.nombre);

    const programados = await this.db
      .select({
        agenteId: evaluacionesProgramadas.agenteId,
        cantidadProgramada: evaluacionesProgramadas.cantidadProgramada,
      })
      .from(evaluacionesProgramadas)
      .where(eq(evaluacionesProgramadas.proyectoId, proyectoId));
    const mapa = new Map(programados.map((p) => [p.agenteId, p.cantidadProgramada]));

    return {
      proyecto: proy,
      agentes: agentes.map((ag) => ({
        agenteId: ag.id,
        agenteNombre: ag.nombre,
        cantidadProgramada: mapa.get(ag.id) ?? 0,
      })),
    };
  }

  async guardarProgramados(
    proyectoId: string,
    items: { agenteId: string; cantidadProgramada: number }[],
  ) {
    const [proy] = await this.db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    for (const item of items) {
      if (!Number.isInteger(item.cantidadProgramada) || item.cantidadProgramada < 0) {
        throw new BadRequestException('La cantidad programada debe ser un entero igual o mayor a 0.');
      }
      await this.db
        .insert(evaluacionesProgramadas)
        .values({
          proyectoId,
          agenteId: item.agenteId,
          cantidadProgramada: item.cantidadProgramada,
        })
        .onConflictDoUpdate({
          target: [evaluacionesProgramadas.proyectoId, evaluacionesProgramadas.agenteId],
          set: {
            cantidadProgramada: item.cantidadProgramada,
            updatedAt: new Date().toISOString(),
          },
        });
    }

    return this.listarProgramados(proyectoId);
  }

  /* ── USO DEL SISTEMA POR PROYECTO ────────────────────────────────────── */
  // Cuántos agentes de higiene (de los activos) tienen al menos una ficha
  // registrada en cada proyecto, para detectar adopción real del sistema.

  async obtenerUsoPorProyecto() {
    const [{ total: totalAgentes }] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(agentesMonitoreo)
      .where(agenteDelPrograma());

    // Isla por programa: un demo solo ve sus proyectos y sus fichas.
    const proyectosList = await this.db
      .select({ id: proyectos.id, nombre: proyectos.nombre, codigo: proyectos.codigo })
      .from(proyectos)
      .where(filtroPrograma(proyectos.programaId))
      .orderBy(proyectos.nombre);

    const usoPorProyecto = await this.db
      .select({
        proyectoId: fichasMonitoreo.proyectoId,
        agentesUsados: sql<number>`count(distinct ${fichasMonitoreo.agenteId})::int`,
        fichasTotales: sql<number>`count(*)::int`,
      })
      .from(fichasMonitoreo)
      .where(proyectoDelPrograma(fichasMonitoreo.proyectoId))
      .groupBy(fichasMonitoreo.proyectoId);

    const usoPorProyectoMap = new Map(usoPorProyecto.map((u) => [u.proyectoId, u]));

    return proyectosList
      .map((p) => {
        const uso = usoPorProyectoMap.get(p.id);
        const agentesUsados = uso?.agentesUsados ?? 0;
        const fichasTotales = uso?.fichasTotales ?? 0;
        return {
          proyectoId: p.id,
          proyectoNombre: p.nombre,
          proyectoCodigo: p.codigo,
          totalAgentes,
          agentesUsados,
          fichasTotales,
          porcentajeUso: totalAgentes > 0 ? Math.round((agentesUsados / totalAgentes) * 100) : 0,
        };
      })
      .sort((a, b) => b.fichasTotales - a.fichasTotales);
  }

  /* ── DASHBOARD DE AVANCE DE EVALUACIONES OCUPACIONALES ──────────────── */
  // Alimentado por evaluaciones_programadas (Programado) y fichas_monitoreo
  // con aprobada_informe = true (Evaluado): aprobación explícita por ficha
  // desde Informes (independiente del flujo de revisión QA/firmas y de `estado`).

  async obtenerAvance(proyectoId: string) {
    const [proy] = await this.db
      .select({
        id: proyectos.id,
        nombre: proyectos.nombre,
        codigo: proyectos.codigo,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const agentes = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(agenteDelPrograma())
      .orderBy(agentesMonitoreo.nombre);

    const programados = await this.db
      .select({
        agenteId: evaluacionesProgramadas.agenteId,
        cantidadProgramada: evaluacionesProgramadas.cantidadProgramada,
      })
      .from(evaluacionesProgramadas)
      .where(eq(evaluacionesProgramadas.proyectoId, proyectoId));
    const programadoPorAgente = new Map(programados.map((m) => [m.agenteId, m.cantidadProgramada]));

    const evaluadas = await this.db
      .select({
        agenteId: fichasMonitoreo.agenteId,
        cantidad: sql<number>`count(*)::int`,
      })
      .from(fichasMonitoreo)
      .where(and(eq(fichasMonitoreo.proyectoId, proyectoId), eq(fichasMonitoreo.aprobadaInforme, true)))
      .groupBy(fichasMonitoreo.agenteId);
    const evaluadoPorAgente = new Map(evaluadas.map((e) => [e.agenteId, e.cantidad]));

    const fichasConAvance = await this.db
      .select({
        agenteId: fichasMonitoreo.agenteId,
        estado: fichasMonitoreo.estado,
        cantidad: sql<number>`count(*)::int`,
      })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          inArray(fichasMonitoreo.estado, ['borrador', 'completa', 'sincronizada', 'aprobada', 'observado']),
        ),
      )
      .groupBy(fichasMonitoreo.agenteId, fichasMonitoreo.estado);

    const desgloseAgente = new Map<string, { borradores: number; observadas: number; completadas: number; aprobadas: number }>();
    for (const row of fichasConAvance) {
      if (!row.agenteId) continue;
      const d = desgloseAgente.get(row.agenteId) ?? { borradores: 0, observadas: 0, completadas: 0, aprobadas: 0 };
      const est = row.estado as string;
      if (est === 'borrador') d.borradores += row.cantidad;
      else if (est === 'observado') d.observadas += row.cantidad;
      else {
        d.completadas += row.cantidad;
        if (est === 'aprobada') d.aprobadas += row.cantidad;
      }
      desgloseAgente.set(row.agenteId, d);
    }

    const filas = agentes
      .map((ag) => {
        const programado = programadoPorAgente.get(ag.id) ?? 0;
        const evaluado = evaluadoPorAgente.get(ag.id) ?? 0;
        const desglose = desgloseAgente.get(ag.id) ?? { borradores: 0, observadas: 0, completadas: 0, aprobadas: 0 };
        const evaluaciones = distribuirEvaluaciones(programado, {
          aprobadas: desglose.aprobadas,
          porRevisar: desglose.completadas - desglose.aprobadas,
          observadas: desglose.observadas,
          borradores: desglose.borradores,
        });
        const totalConAvance = desglose.borradores + desglose.observadas + desglose.completadas;
        const restante = Math.max(0, programado - totalConAvance);
        const superaProgramado = totalConAvance > programado && programado > 0;
        const porcentaje = programado > 0 ? Math.min(100, Math.round((totalConAvance / programado) * 100)) : totalConAvance > 0 ? 100 : 0;
        return {
          agenteId: ag.id,
          agenteNombre: ag.nombre,
          programado,
          evaluado,
          enBorrador: desglose.borradores,
          observadas: desglose.observadas,
          completadas: desglose.completadas,
          restante,
          superaProgramado,
          porcentajeCumplimiento: porcentaje,
          evaluaciones,
        };
      })
      .filter((f) => f.programado > 0);

    const totalProgramado = filas.reduce((acc, f) => acc + f.programado, 0);
    const totalEvaluado = filas.reduce((acc, f) => acc + f.evaluado, 0);
    const totalBorradores = filas.reduce((acc, f) => acc + f.enBorrador, 0);
    const totalObservadas = filas.reduce((acc, f) => acc + f.observadas, 0);
    const totalCompletadas = filas.reduce((acc, f) => acc + f.completadas, 0);
    const totalRestante = filas.reduce((acc, f) => acc + f.restante, 0);
    const totalConAvance = totalBorradores + totalObservadas + totalCompletadas;
    const porcentajeAvanceGeneral =
      totalProgramado > 0
        ? Math.round(((totalProgramado - totalRestante) / totalProgramado) * 100)
        : 0;

    const tendenciaRows = await this.db
      .select({
        fecha: fichasMonitoreo.fechaCampo,
        cantidad: sql<number>`count(*)::int`,
      })
      .from(fichasMonitoreo)
      .where(and(eq(fichasMonitoreo.proyectoId, proyectoId), eq(fichasMonitoreo.aprobadaInforme, true)))
      .groupBy(fichasMonitoreo.fechaCampo)
      .orderBy(fichasMonitoreo.fechaCampo);

    let acumulado = 0;
    const tendencia = tendenciaRows.map((t) => {
      acumulado += t.cantidad;
      return { fecha: String(t.fecha), cantidad: t.cantidad, acumulado };
    });

    // A diferencia de `tendencia` (aprobación en Informes), sigue el mismo criterio que `completadas`.
    const completadasPorFecha = await this.db
      .select({
        fecha: fichasMonitoreo.fechaCampo,
        cantidad: sql<number>`count(*)::int`,
      })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          inArray(fichasMonitoreo.estado, ['completa', 'sincronizada', 'aprobada']),
        ),
      )
      .groupBy(fichasMonitoreo.fechaCampo)
      .orderBy(fichasMonitoreo.fechaCampo);

    let completadasAcumuladas = 0;
    const tendenciaCompletadas = completadasPorFecha.map((t) => {
      completadasAcumuladas = Math.min(totalProgramado, completadasAcumuladas + t.cantidad);
      return { fecha: String(t.fecha), cantidad: t.cantidad, acumulado: completadasAcumuladas };
    });

    const fichasPendientes = await this.db
      .select({
        id: fichasMonitoreo.id,
        agenteId: fichasMonitoreo.agenteId,
        estado: fichasMonitoreo.estado,
        updatedAt: fichasMonitoreo.updatedAt,
      })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          inArray(fichasMonitoreo.estado, ['observado', 'completa', 'sincronizada']),
        ),
      );

    const fichasObservadas = fichasPendientes.filter((f) => f.estado === 'observado');
    const observadasHistorial = fichasObservadas.length
      ? await this.db
          .select({ fichaId: historialFicha.fichaId, fecha: sql<string>`max(${historialFicha.fecha})` })
          .from(historialFicha)
          .where(
            and(
              inArray(historialFicha.fichaId, fichasObservadas.map((f) => f.id)),
              eq(historialFicha.accion, 'observada'),
            ),
          )
          .groupBy(historialFicha.fichaId)
      : [];
    const observadaDesde = new Map(observadasHistorial.map((h) => [h.fichaId, h.fecha]));
    const nombreAgente = new Map(agentes.map((a) => [a.id, a.nombre]));

    // El driver entrega el timestamp tal como lo escribe Postgres, que no todos los navegadores leen.
    const aIso = (fecha: string) => new Date(fecha).toISOString();
    const porRevisar = fichasPendientes.filter((f) => f.estado !== 'observado').map((f) => aIso(f.updatedAt)).sort();
    const pendientes = {
      observadas: fichasObservadas
        .map((f) => ({
          fichaId: f.id,
          agenteNombre: nombreAgente.get(f.agenteId) ?? 'Agente',
          desde: aIso(observadaDesde.get(f.id) ?? f.updatedAt),
        }))
        .sort((a, b) => a.desde.localeCompare(b.desde)),
      porRevisar: { cantidad: porRevisar.length, desde: porRevisar[0] ?? null },
    };

    const alertas: { tipo: 'bajo_avance' | 'sin_evaluaciones' | 'completo' | 'superado'; agenteNombre: string; mensaje: string }[] = [];
    for (const f of filas) {
      if (f.programado > 0 && f.evaluado === 0) {
        alertas.push({
          tipo: 'sin_evaluaciones',
          agenteNombre: f.agenteNombre,
          mensaje: `${f.agenteNombre} no tiene evaluaciones aprobadas registradas.`,
        });
      } else if (f.superaProgramado) {
        alertas.push({
          tipo: 'superado',
          agenteNombre: f.agenteNombre,
          mensaje: `${f.agenteNombre} superó lo programado (${f.evaluado}/${f.programado}).`,
        });
      } else if (f.programado > 0 && f.porcentajeCumplimiento >= 100) {
        alertas.push({
          tipo: 'completo',
          agenteNombre: f.agenteNombre,
          mensaje: `${f.agenteNombre} completó su programación.`,
        });
      } else if (f.programado > 0 && f.porcentajeCumplimiento < 50) {
        alertas.push({
          tipo: 'bajo_avance',
          agenteNombre: f.agenteNombre,
          mensaje: `${f.agenteNombre} tiene un avance menor al 50% (${f.porcentajeCumplimiento}%).`,
        });
      }
    }

    const evaluaciones = sumarDistribuciones(filas.map((f) => f.evaluaciones));

    return {
      proyecto: proy,
      agentes: filas,
      totales: {
        programado: totalProgramado,
        evaluado: totalEvaluado,
        enBorrador: totalBorradores,
        observadas: totalObservadas,
        completadas: totalCompletadas,
        restante: totalRestante,
        porcentajeAvanceGeneral,
        evaluaciones,
        porcentajeCompletado: porcentajeCompletado(totalProgramado, evaluaciones),
      },
      tendencia,
      tendenciaCompletadas,
      pendientes,
      alertas,
    };
  }

  /** Renderiza los 4 gráficos del dashboard de avance como PNG, replicando colores/series del frontend. */
  private async generarGraficosAvancePng(avance: Awaited<ReturnType<InformesService['obtenerAvance']>>) {
    const agentesProgramados = avance.agentes.filter((a) => a.programado > 0);
    const cumplimientoOrdenado = [...agentesProgramados].sort(
      (a, b) => a.porcentajeCumplimiento - b.porcentajeCumplimiento,
    );

    const avancePorAgente = await chartCanvas.renderToBuffer({
      type: 'bar',
      data: {
        labels: agentesProgramados.map((a) => a.agenteNombre),
        datasets: [
          { label: 'Programado', data: agentesProgramados.map((a) => a.programado), backgroundColor: '#94a3b8' },
          { label: 'Evaluado', data: agentesProgramados.map((a) => a.evaluado), backgroundColor: '#10b981' },
          { label: 'Restante', data: agentesProgramados.map((a) => a.restante), backgroundColor: '#a855f7' },
        ],
      },
      options: {
        indexAxis: 'y',
        plugins: { title: { display: true, text: 'Avance por agente' } },
      },
    });

    const cumplimiento = await chartCanvas.renderToBuffer({
      type: 'bar',
      data: {
        labels: cumplimientoOrdenado.map((a) => a.agenteNombre),
        datasets: [
          {
            label: 'Cumplimiento %',
            data: cumplimientoOrdenado.map((a) => a.porcentajeCumplimiento),
            backgroundColor: cumplimientoOrdenado.map((a) => colorPorPorcentajeExcel(a.porcentajeCumplimiento)),
          },
        ],
      },
      options: {
        indexAxis: 'y',
        plugins: { title: { display: true, text: 'Cumplimiento %' }, legend: { display: false } },
        scales: { x: { max: 100 } },
      },
    });

    const distribucion = await chartCanvas.renderToBuffer({
      type: 'doughnut',
      data: {
        labels: ['Evaluado', 'Pendiente'],
        datasets: [
          {
            data: [avance.totales.evaluado, avance.totales.restante],
            backgroundColor: ['#10b981', '#a855f7'],
          },
        ],
      },
      options: { plugins: { title: { display: true, text: 'Distribución general' } } },
    });

    const tendencia = await chartCanvas.renderToBuffer({
      type: 'line',
      data: {
        labels: avance.tendencia.map((t) => t.fecha),
        datasets: [
          {
            label: 'Aprobadas (acum.)',
            data: avance.tendencia.map((t) => t.acumulado),
            borderColor: '#185FA5',
            backgroundColor: '#185FA5',
            tension: 0.3,
            pointRadius: 0,
          },
        ],
      },
      options: { plugins: { title: { display: true, text: 'Tendencia de avance (acumulado)' } } },
    });

    return { avancePorAgente, cumplimiento, distribucion, tendencia };
  }

  /** Renderiza el gráfico de barras apiladas de fichas por monitorista, igual que el frontend. */
  private async generarGraficoMonitoristasPng(
    monitoristas: Awaited<ReturnType<ReportesCampoService['obtenerAvanceMonitoristas']>>['monitoristas'],
  ) {
    if (monitoristas.length === 0) return null;
    return chartCanvas.renderToBuffer({
      type: 'bar',
      data: {
        labels: monitoristas.map((m) => `${m.apellidos.split(' ')[0]}, ${m.nombres.split(' ')[0]}`),
        datasets: [
          { label: 'Borradores', data: monitoristas.map((m) => m.fichasBorrador), backgroundColor: '#f59e0b' },
          { label: 'Observadas', data: monitoristas.map((m) => m.fichasObservadas), backgroundColor: '#f97316' },
          { label: 'Completadas', data: monitoristas.map((m) => m.fichasCompletas), backgroundColor: '#10b981' },
        ],
      },
      options: {
        plugins: { title: { display: true, text: 'Desglose de fichas por monitorista' } },
        scales: { x: { stacked: true }, y: { stacked: true, ticks: { precision: 0 } } },
      },
    });
  }

  async exportarAvanceExcel(proyectoId: string) {
    const avance = await this.obtenerAvance(proyectoId);
    const graficos = await this.generarGraficosAvancePng(avance);
    const avanceMonitoristas = await this.reportesCampoService.obtenerAvanceMonitoristas(proyectoId);
    const graficoMonitoristas = await this.generarGraficoMonitoristasPng(avanceMonitoristas.monitoristas);

    const workbook = new ExcelJS.Workbook();

    const resumenSheet = workbook.addWorksheet('Resumen General');
    resumenSheet.columns = [
      { header: 'Agente ocupacional', key: 'agente', width: 28 },
      { header: 'Programado', key: 'programado', width: 14 },
      { header: 'En Borrador', key: 'enBorrador', width: 14 },
      { header: 'Observado', key: 'observadas', width: 14 },
      { header: 'Completado', key: 'completadas', width: 14 },
      { header: 'Restante', key: 'restante', width: 14 },
    ];
    resumenSheet.getRow(1).font = { bold: true };
    for (const f of avance.agentes) {
      resumenSheet.addRow({
        agente: f.agenteNombre,
        programado: f.programado,
        enBorrador: f.enBorrador,
        observadas: f.observadas,
        completadas: f.completadas,
        restante: f.restante,
      });
    }
    const totalRow = resumenSheet.addRow({
      agente: 'TOTAL',
      programado: avance.totales.programado,
      enBorrador: avance.totales.enBorrador,
      observadas: avance.totales.observadas,
      completadas: avance.totales.completadas,
      restante: avance.totales.restante,
    });
    totalRow.font = { bold: true };

    const detalleSheet = workbook.addWorksheet('Detalle por Agente');
    detalleSheet.columns = [
      { header: 'Agente ocupacional', key: 'agente', width: 28 },
      { header: 'Programado', key: 'programado', width: 14 },
      { header: 'En Borrador', key: 'enBorrador', width: 14 },
      { header: 'Observado', key: 'observadas', width: 14 },
      { header: 'Completado', key: 'completadas', width: 14 },
      { header: 'Restante', key: 'restante', width: 14 },
      { header: '% Cumplimiento', key: 'porcentaje', width: 16 },
    ];
    detalleSheet.getRow(1).font = { bold: true };
    for (const f of avance.agentes) {
      detalleSheet.addRow({
        agente: f.agenteNombre,
        programado: f.programado,
        enBorrador: f.enBorrador,
        observadas: f.observadas,
        completadas: f.completadas,
        restante: f.restante,
        porcentaje: `${f.porcentajeCumplimiento}%`,
      });
    }

    const kpiSheet = workbook.addWorksheet('Indicadores');
    kpiSheet.columns = [
      { header: 'Indicador', key: 'indicador', width: 32 },
      { header: 'Valor', key: 'valor', width: 20 },
    ];
    kpiSheet.getRow(1).font = { bold: true };
    kpiSheet.addRow({ indicador: 'Total Programado', valor: avance.totales.programado });
    kpiSheet.addRow({ indicador: 'Total Evaluado', valor: avance.totales.evaluado });
    kpiSheet.addRow({ indicador: 'Total Pendiente', valor: avance.totales.restante });
    kpiSheet.addRow({ indicador: '% Avance General', valor: `${avance.totales.porcentajeAvanceGeneral}%` });
    kpiSheet.addRow({ indicador: 'Fecha de generación', valor: new Date().toLocaleString('es-PE') });

    const graficosSheet = workbook.addWorksheet('Gráficos');
    const insertarGrafico = (buffer: Buffer, fila: number) => {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- exceljs declara su propio tipo local `Buffer extends ArrayBuffer`, incompatible con el Buffer real de Node.
      const imageId = workbook.addImage({ buffer, extension: 'png' } as any);
      graficosSheet.addImage(imageId, {
        tl: { col: 0, row: fila },
        ext: { width: 640, height: 360 },
      });
    };
    insertarGrafico(graficos.avancePorAgente, 0);
    insertarGrafico(graficos.cumplimiento, 19);
    insertarGrafico(graficos.distribucion, 38);
    insertarGrafico(graficos.tendencia, 57);
    if (graficoMonitoristas) {
      insertarGrafico(graficoMonitoristas, 76);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const codigo = avance.proyecto.codigo ?? 'proyecto';
    const filename = `resumen-ejecutivo-${codigo}.xlsx`;

    return { buffer: Buffer.from(buffer), filename };
  }
}
