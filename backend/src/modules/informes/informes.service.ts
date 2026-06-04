import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { eq, and, desc, sql } from 'drizzle-orm';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { PdfGeneratorService } from './services/pdf-generator.service';
import { MonitoreoService } from '../monitoreo/monitoreo.service';
import { GenerarInformeDto, PrevisualizarInformeDto } from './dto/generar-informe.dto';
import { AprobarInformeDto } from './dto/aprobar-informe.dto';

/* ── tablas de interés ─────────────────────────────────────────────────── */
const {
  informes,
  informeVersiones,
  fichasMonitoreo,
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

        return {
          agente: ag,
          fichasCount: Number(fichasCount[0]?.count || 0),
          informe: informeExistente || null,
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

    // 1. Validar proyecto y agente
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

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre, descripcion: agentesMonitoreo.descripcion })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, agenteId))
      .limit(1);

    if (!agente) throw new NotFoundException('Agente de monitoreo no encontrado');

    // 2. Traer cliente y sede
    const [clienteSede] = await this.db
      .select({
        cliente: clientes.razonSocial,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    // 3. Traer fichas
    const fichas = await this.db
      .select({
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
      })
      .from(fichasMonitoreo)
      .where(and(eq(fichasMonitoreo.proyectoId, proyectoId), eq(fichasMonitoreo.agenteId, agenteId)))
      .orderBy(fichasMonitoreo.fechaCampo);

    // 4. Generar PDF
    const payload = {
      proyecto: {
        nombre: proy.nombre,
        codigo: proy.codigo,
        cliente: clienteSede?.cliente || 'N/A',
        sede: clienteSede?.sede || 'N/A',
        fechaInicio: String(proy.fechaInicio),
        fechaFin: String(proy.fechaFin),
      },
      agente: {
        nombre: agente.nombre,
        descripcion: agente.descripcion,
      },
      fichas: fichas.map((f) => ({
        ...f,
        fechaCampo: String(f.fechaCampo),
        horaInicio: String(f.horaInicio),
        horaFin: String(f.horaFin),
        valorMin: f.valorMin ? String(f.valorMin) : null,
        valorMax: f.valorMax ? String(f.valorMax) : null,
        valorPico: f.valorPico ? String(f.valorPico) : null,
        valorTwa: f.valorTwa ? String(f.valorTwa) : null,
        limitePermisible: f.limitePermisible ? String(f.limitePermisible) : null,
      })),
      firmas: await this.firmasParaInforme(proyectoId, agenteId),
      generadoPor: usuarioNombre,
      generadoEn: new Date().toISOString(),
    };

    const pdfBuffer = await this.pdfGenerator.generarPdf(payload);

    // 5. Guardar archivo
    const fechaStr = new Date().toISOString().split('T')[0];
    const safeAgente = agente.nombre.replace(/[^a-zA-Z0-9]/g, '_');
    const safeProy = (proy.codigo || proy.nombre).replace(/[^a-zA-Z0-9]/g, '_').substring(0, 30);
    const fileName = `Informe_Tecnico_${safeProy}_${safeAgente}_${fechaStr}.pdf`;
    const filePath = path.join(UPLOAD_DIR, fileName);

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(filePath, pdfBuffer);

    // 6. Crear o actualizar informe
    const titulo = `Informe Técnico - ${agente.nombre}`;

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
          periodoInicio: proy.fechaInicio,
          periodoFin: proy.fechaFin,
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

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre, descripcion: agentesMonitoreo.descripcion })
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

    const fichas = await this.db
      .select({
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
      })
      .from(fichasMonitoreo)
      .where(and(eq(fichasMonitoreo.proyectoId, proyectoId), eq(fichasMonitoreo.agenteId, agenteId)))
      .orderBy(fichasMonitoreo.fechaCampo);

    const payload = {
      proyecto: {
        nombre: proy.nombre,
        codigo: proy.codigo,
        cliente: clienteSede?.cliente || 'N/A',
        sede: clienteSede?.sede || 'N/A',
        fechaInicio: String(proy.fechaInicio),
        fechaFin: String(proy.fechaFin),
      },
      agente: { nombre: agente.nombre, descripcion: agente.descripcion },
      fichas: fichas.map((f) => ({
        ...f,
        fechaCampo: String(f.fechaCampo),
        horaInicio: String(f.horaInicio),
        horaFin: String(f.horaFin),
        valorMin: f.valorMin ? String(f.valorMin) : null,
        valorMax: f.valorMax ? String(f.valorMax) : null,
        valorPico: f.valorPico ? String(f.valorPico) : null,
        valorTwa: f.valorTwa ? String(f.valorTwa) : null,
        limitePermisible: f.limitePermisible ? String(f.limitePermisible) : null,
      })),
      firmas: await this.firmasParaInforme(proyectoId, agenteId),
      generadoPor: usuarioNombre,
      generadoEn: new Date().toISOString(),
      esPrevisualizacion: true,
    };

    const pdfBuffer = await this.pdfGenerator.generarPdf(payload);
    return { pdfBuffer, totalFichas: fichas.length };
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

    const fileName = version.archivoNombre;
    const filePath = path.join(UPLOAD_DIR, fileName);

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
