import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { eq, and, desc, sql, inArray, isNotNull } from 'drizzle-orm';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { PdfGeneratorService, type InformePayload } from './services/pdf-generator.service';
import { MonitoreoService } from '../monitoreo/monitoreo.service';
import { GenerarInformeDto, PrevisualizarInformeDto } from './dto/generar-informe.dto';
import { AprobarInformeDto } from './dto/aprobar-informe.dto';

/* ── tablas de interés ─────────────────────────────────────────────────── */
const {
  informes,
  informeVersiones,
  fichasMonitoreo,
  fichaArchivosEquipo,
  certificadosCalibracion,
  cadenasCustodia,
  proyectos,
  agentesMonitoreo,
  clientes,
  sedesMineras,
  usuarios,
  personal,
  equipos,
} = schema;

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'informes');

@Injectable()
export class InformesService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly pdfGenerator: PdfGeneratorService,
    private readonly monitoreoService: MonitoreoService,
  ) {}

  private async firmasParaInforme(proyectoId: string, agenteId: string) {
    const rows = await this.monitoreoService.listarFirmasInforme(proyectoId, agenteId);
    return rows
      .filter((r) => r.firmaImagenUrl)
      .map((r) => ({
        fichaId: r.fichaId,
        rolFirmante: r.rolFirmante,
        nombreFirmante: r.nombreFirmante,
        dniFirmante: r.dniFirmante,
        firmaImagenUrl: r.firmaImagenUrl!,
        firmadoEn: r.firmadoEn ? String(r.firmadoEn) : null,
        fechaCampo: String(r.fechaCampo),
        nombreEvaluado: r.nombreEvaluado,
        dniEvaluado: r.dniEvaluado,
      }));
  }

  /** Fichas del informe con equipo, certificado vigente y archivo del dosímetro (HU-21). */
  private async obtenerFichasEnriquecidasParaInforme(proyectoId: string, agenteId: string) {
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
      .where(and(eq(fichasMonitoreo.proyectoId, proyectoId), eq(fichasMonitoreo.agenteId, agenteId)))
      .orderBy(fichasMonitoreo.fechaCampo);

    if (rows.length === 0) return [];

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

    return rows.map((f) => {
      const archivo = archivoPorFicha.get(f.id);
      const cert = f.equipoId ? certPorEquipo.get(f.equipoId) : undefined;
      return {
        id: f.id,
        fechaCampo: String(f.fechaCampo),
        horaInicio: String(f.horaInicio),
        horaFin: String(f.horaFin),
        nombreEvaluado: f.nombreEvaluado,
        dniEvaluado: f.dniEvaluado,
        puestoEvaluado: f.puestoEvaluado,
        areaEvaluado: f.areaEvaluado,
        puntoMonitoreo: f.puntoMonitoreo,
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

    const fichas = await this.obtenerFichasEnriquecidasParaInforme(proyectoId, agenteId);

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

  async listarAgentesConFichas(proyectoId: string) {
    // Verificar que el proyecto existe
    const [proy] = await this.db
      .select({ id: proyectos.id, nombre: proyectos.nombre })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    // Traer todos los agentes activos
    const agentes = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre, descripcion: agentesMonitoreo.descripcion })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.activo, true))
      .orderBy(agentesMonitoreo.nombre);

    // Para cada agente, contar fichas y buscar si ya existe informe
    const resultado = await Promise.all(
      agentes.map(async (ag) => {
        const fichasCount = await this.db
          .select({ count: sql<number>`count(*)` })
          .from(fichasMonitoreo)
          .where(and(eq(fichasMonitoreo.proyectoId, proyectoId), eq(fichasMonitoreo.agenteId, ag.id)));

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

        const esDosimetria = ag.nombre.toLowerCase().includes('dosimet');
        let fichasCampo: {
          id: string;
          nombreEvaluado: string | null;
          dniEvaluado: string | null;
          fechaCampo: string;
          codigoCadena: string | null;
        }[] = [];

        if (esDosimetria) {
          fichasCampo = await this.db
            .select({
              id: fichasMonitoreo.id,
              nombreEvaluado: fichasMonitoreo.nombreEvaluado,
              dniEvaluado: fichasMonitoreo.dniEvaluado,
              fechaCampo: fichasMonitoreo.fechaCampo,
              codigoCadena: fichasMonitoreo.codigoCadena,
            })
            .from(fichasMonitoreo)
            .innerJoin(cadenasCustodia, eq(fichasMonitoreo.cadenaCustodiaId, cadenasCustodia.id))
            .where(
              and(
                eq(fichasMonitoreo.proyectoId, proyectoId),
                eq(fichasMonitoreo.agenteId, ag.id),
                isNotNull(fichasMonitoreo.cadenaCustodiaId),
                isNotNull(cadenasCustodia.archivoPdfUrl),
              ),
            )
            .orderBy(desc(fichasMonitoreo.fechaCampo));
        }

        return {
          agente: ag,
          fichasCount: Number(fichasCount[0]?.count || 0),
          informe: informeExistente || null,
          soportaFichaCampo: esDosimetria,
          fichasCampo,
        };
      }),
    );

    return { proyecto: proy, agentes: resultado };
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

    const pdfBuffer = await this.pdfGenerator.generarPdf(payload);

    // 5. Guardar archivo
    const fechaStr = new Date().toISOString().split('T')[0];
    const safeAgente = (agente?.nombre ?? 'agente').replace(/[^a-zA-Z0-9]/g, '_');
    const safeProy = (proy?.codigo || proy?.nombre || 'proyecto').replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
    const fileName = `Informe_Tecnico_${safeProy}_${safeAgente}_${fechaStr}.pdf`;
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
        archivoUrl: `/uploads/informes/${fileName}`,
        archivoNombre: fileName,
        formato: 'pdf',
        estado: 'borrador',
        notasRevision: dto.notasRevision || null,
        generadoPor: usuarioId,
      })
      .returning();

    return {
      mensaje: 'Informe técnico generado correctamente',
      informeId,
      versionId: version.id,
      version: versionNum,
      archivoNombre: fileName,
      totalFichas: fichas.length,
    };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     PREVISUALIZAR informe (PDF borrador sin guardar)
     ═══════════════════════════════════════════════════════════════════════ */

  async previsualizarInforme(dto: PrevisualizarInformeDto, usuarioNombre: string) {
    const { proyectoId, agenteId } = dto;
    const payload = await this.armarPayloadInforme(proyectoId, agenteId, usuarioNombre, true);
    const pdfBuffer = await this.pdfGenerator.generarPdf(payload);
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
      })
      .from(informeVersiones)
      .where(eq(informeVersiones.informeId, informe.id))
      .orderBy(desc(informeVersiones.numeroVersion))
      .limit(1);

    if (!version?.archivoNombre) {
      return { actualizado: false, motivo: 'sin_version_pdf' };
    }

    const payload = await this.armarPayloadInforme(ficha.proyectoId, ficha.agenteId, generadoPor);
    const pdfBuffer = await this.pdfGenerator.generarPdf(payload);
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(UPLOAD_DIR, version.archivoNombre), pdfBuffer);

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
      .where(eq(informes.id, version.informeId))
      .limit(1);

    if (!informe) throw new NotFoundException('Informe no encontrado');

    const fileName = version.archivoNombre;
    const filePath = path.join(UPLOAD_DIR, fileName);

    if (informe.estado !== 'aprobado') {
      const agenteId = await this.resolverAgenteIdDesdeInforme(informe);
      if (agenteId) {
        const payload = await this.armarPayloadInforme(
          informe.proyectoId,
          agenteId,
          'SIGMA — descarga con datos actualizados',
        );
        const buffer = await this.pdfGenerator.generarPdf(payload);
        await fs.mkdir(UPLOAD_DIR, { recursive: true });
        await fs.writeFile(filePath, buffer);
        return { buffer, fileName, contentType: 'application/pdf' };
      }
    }

    try {
      const buffer = await fs.readFile(filePath);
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
      .where(eq(informes.id, version.informeId))
      .limit(1);

    return { ...version, informe };
  }

  /* ═══════════════════════════════════════════════════════════════════════
     RESULTADOS consolidados por proyecto + agente (HU-05)
     ═══════════════════════════════════════════════════════════════════════ */

  async obtenerResultadosAgente(proyectoId: string, agenteId: string) {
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
        estado: fichasMonitoreo.estado,
        notasCampo: fichasMonitoreo.notasCampo,
        numeroSerie: equipos.numeroSerie,
        nombreModelo: equipos.nombreModelo,
        marca: equipos.marca,
      })
      .from(fichasMonitoreo)
      .leftJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id))
      .where(and(
        eq(fichasMonitoreo.proyectoId, proyectoId),
        eq(fichasMonitoreo.agenteId, agenteId),
      ))
      .orderBy(fichasMonitoreo.fechaCampo);

    const total = fichas.length;
    const superaLimiteCount = fichas.filter((f) => f.superaLimite).length;

    const resumenValores = {
      valorMin: null as string | null,
      valorMax: null as string | null,
      valorPico: null as string | null,
      valorTwa: null as string | null,
    };

    for (const f of fichas) {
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

    const agentesConFichas = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(fichasMonitoreo)
      .innerJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
      .where(eq(fichasMonitoreo.proyectoId, proyectoId))
      .groupBy(agentesMonitoreo.id, agentesMonitoreo.nombre);

    return {
      proyecto: proy,
      agente,
      totalFichas: total,
      fichasSuperaLimite: superaLimiteCount,
      resumenValores,
      agentesConFichas,
      fichas,
    };
  }
}
