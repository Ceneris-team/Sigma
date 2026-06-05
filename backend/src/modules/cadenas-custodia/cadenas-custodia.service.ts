import { Injectable, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { eq, and, desc, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { createHash } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as schema from '../../db/schema';
import {
  cadenasCustodia,
  cadenaCustodiaItems,
  fichasMonitoreo,
} from '../../db/schema/monitoreo';
import { proyectos, agentesMonitoreo, sedesMineras } from '../../db/schema/proyectos';
import { equipos } from '../../db/schema/equipos';
import { DB } from '../../db/tokens';
import { CadenasCustodiaPdfService } from './cadenas-custodia-pdf.service';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'cadenas-custodia');

export interface GenerarCadenaCustodiaParams {
  proyectoId: string;
  agenteId: string;
  periodoInicio: string;
  periodoFin: string;
  usuarioId: string;
}

@Injectable()
export class CadenasCustodiaService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly pdfService: CadenasCustodiaPdfService,
  ) {}

  private async _generarCodigo(proyectoCodigo: string | null, agenteId: string): Promise<string> {
    const prefijo = `CC-${proyectoCodigo ?? 'SM'}-`;
    const existentes = await this.db
      .select({ codigo: cadenasCustodia.codigo })
      .from(cadenasCustodia);
    const nums = existentes
      .map((c) => c.codigo)
      .filter((c) => c.startsWith(prefijo))
      .map((c) => parseInt(c.replace(prefijo, ''), 10))
      .filter((n) => !isNaN(n));
    const siguiente = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return `${prefijo}${String(siguiente).padStart(4, '0')}`;
  }

  async listarPorProyecto(proyectoId: string) {
    return this.db
      .select({
        id: cadenasCustodia.id,
        codigo: cadenasCustodia.codigo,
        proyectoId: cadenasCustodia.proyectoId,
        agenteId: cadenasCustodia.agenteId,
        sedeId: cadenasCustodia.sedeId,
        periodoInicio: cadenasCustodia.periodoInicio,
        periodoFin: cadenasCustodia.periodoFin,
        totalFichas: cadenasCustodia.totalFichas,
        totalMuestras: cadenasCustodia.totalMuestras,
        estado: cadenasCustodia.estado,
        archivoPdfUrl: cadenasCustodia.archivoPdfUrl,
        archivoPdfNombre: cadenasCustodia.archivoPdfNombre,
        generadoEn: cadenasCustodia.generadoEn,
        firmadoEn: cadenasCustodia.firmadoEn,
        agenteNombre: agentesMonitoreo.nombre,
      })
      .from(cadenasCustodia)
      .leftJoin(agentesMonitoreo, eq(cadenasCustodia.agenteId, agentesMonitoreo.id))
      .where(eq(cadenasCustodia.proyectoId, proyectoId))
      .orderBy(desc(cadenasCustodia.generadoEn));
  }

  async obtener(id: string) {
    const [cadena] = await this.db
      .select({
        id: cadenasCustodia.id,
        codigo: cadenasCustodia.codigo,
        proyectoId: cadenasCustodia.proyectoId,
        agenteId: cadenasCustodia.agenteId,
        sedeId: cadenasCustodia.sedeId,
        periodoInicio: cadenasCustodia.periodoInicio,
        periodoFin: cadenasCustodia.periodoFin,
        totalFichas: cadenasCustodia.totalFichas,
        totalMuestras: cadenasCustodia.totalMuestras,
        estado: cadenasCustodia.estado,
        archivoPdfUrl: cadenasCustodia.archivoPdfUrl,
        archivoPdfNombre: cadenasCustodia.archivoPdfNombre,
        generadoEn: cadenasCustodia.generadoEn,
        firmadoEn: cadenasCustodia.firmadoEn,
        hashDocumento: cadenasCustodia.hashDocumento,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        sedeNombre: sedesMineras.nombre,
        agenteNombre: agentesMonitoreo.nombre,
      })
      .from(cadenasCustodia)
      .leftJoin(proyectos, eq(cadenasCustodia.proyectoId, proyectos.id))
      .leftJoin(sedesMineras, eq(cadenasCustodia.sedeId, sedesMineras.id))
      .leftJoin(agentesMonitoreo, eq(cadenasCustodia.agenteId, agentesMonitoreo.id))
      .where(eq(cadenasCustodia.id, id))
      .limit(1);
    if (!cadena) throw new NotFoundException('Cadena de custodia no encontrada');

    const items = await this.db
      .select()
      .from(cadenaCustodiaItems)
      .where(eq(cadenaCustodiaItems.cadenaCustodiaId, id))
      .orderBy(cadenaCustodiaItems.numeroMuestra);

    return { ...cadena, items };
  }

  async generar(params: GenerarCadenaCustodiaParams) {
    const { proyectoId, agenteId, periodoInicio, periodoFin, usuarioId } = params;

    if (new Date(periodoFin) < new Date(periodoInicio)) {
      throw new BadRequestException('La fecha fin no puede ser anterior a la fecha inicio.');
    }

    const [proy] = await this.db
      .select({ id: proyectos.id, codigo: proyectos.codigo, nombre: proyectos.nombre, sedeMineraId: proyectos.sedeMineraId })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre, tipoReferencia: agentesMonitoreo.tipoReferencia })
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
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        valorTwa: fichasMonitoreo.valorTwa,
        valorMax: fichasMonitoreo.valorMax,
        unidad: fichasMonitoreo.unidad,
        limitePermisible: fichasMonitoreo.limitePermisible,
        superaLimite: fichasMonitoreo.superaLimite,
        equipoId: fichasMonitoreo.equipoId,
      })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          eq(fichasMonitoreo.agenteId, agenteId),
          sql`${fichasMonitoreo.fechaCampo} >= ${periodoInicio}`,
          sql`${fichasMonitoreo.fechaCampo} <= ${periodoFin}`,
        ),
      )
      .orderBy(fichasMonitoreo.fechaCampo);

    if (fichas.length === 0) {
      throw new BadRequestException(
        `No hay fichas para el agente ${agente.nombre} en el período seleccionado.`,
      );
    }

    const equipoIds = Array.from(new Set(fichas.map((f) => f.equipoId).filter(Boolean)));
    let equiposMap = new Map<string, string>();
    if (equipoIds.length > 0) {
      const eqsRows = await this.db
        .select({ id: equipos.id, numeroSerie: equipos.numeroSerie })
        .from(equipos);
      equiposMap = new Map(eqsRows.map((e) => [e.id, e.numeroSerie]));
    }

    const codigo = await this._generarCodigo(proy.codigo, agenteId);

    const [cadena] = await this.db
      .insert(cadenasCustodia)
      .values({
        proyectoId,
        agenteId,
        sedeId: proy.sedeMineraId,
        periodoInicio,
        periodoFin,
        codigo,
        totalFichas: fichas.length,
        totalMuestras: fichas.length,
        estado: 'emitida',
        generadoPor: usuarioId,
      })
      .returning();

    const itemsValues = fichas.map((f, idx) => ({
      cadenaCustodiaId: cadena.id,
      fichaId: f.id,
      numeroMuestra: idx + 1,
      fechaMuestra: f.fechaCampo,
      horaMuestra: f.horaInicio,
      dniTrabajador: f.dniEvaluado,
      nombreTrabajador: f.nombreEvaluado,
      puestoTrabajador: f.puestoEvaluado,
      areaTrabajador: f.areaEvaluado,
      puntoMonitoreo: f.puntoMonitoreo,
      valorMedido: f.valorMax,
      valorTwa: f.valorTwa,
      unidad: f.unidad,
      limitePermisible: f.limitePermisible,
      superaLimite: f.superaLimite,
      numeroSerieEquipo: f.equipoId ? equiposMap.get(f.equipoId) ?? null : null,
    }));
    if (itemsValues.length > 0) {
      await this.db.insert(cadenaCustodiaItems).values(itemsValues);
    }

    const cadenaCompleta = await this.obtener(cadena.id);
    const pdfData = {
      ...cadenaCompleta,
      proyectoNombre: cadenaCompleta.proyectoNombre ?? '(sin nombre)',
      sedeNombre: cadenaCompleta.sedeNombre ?? null,
      agenteNombre: cadenaCompleta.agenteNombre ?? '(sin agente)',
    };
    const pdfBuffer = await this.pdfService.generar(pdfData as any);

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const fileName = `${codigo}.pdf`;
    const filePath = path.join(UPLOAD_DIR, fileName);
    await fs.writeFile(filePath, pdfBuffer);

    const hash = createHash('sha256').update(pdfBuffer).digest('hex');

    await this.db
      .update(cadenasCustodia)
      .set({
        archivoPdfUrl: `/uploads/cadenas-custodia/${fileName}`,
        archivoPdfNombre: fileName,
        hashDocumento: hash,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(cadenasCustodia.id, cadena.id));

    return { ...cadenaCompleta, hashDocumento: hash, archivoPdfUrl: `/uploads/cadenas-custodia/${fileName}` };
  }

  async firmar(id: string, usuarioId: string) {
    const [cadena] = await this.db
      .select({ id: cadenasCustodia.id, estado: cadenasCustodia.estado })
      .from(cadenasCustodia)
      .where(eq(cadenasCustodia.id, id))
      .limit(1);
    if (!cadena) throw new NotFoundException('Cadena de custodia no encontrada');
    if (cadena.estado === 'firmada') {
      throw new BadRequestException('La cadena de custodia ya está firmada');
    }
    if (cadena.estado === 'anulada') {
      throw new BadRequestException('La cadena de custodia está anulada');
    }
    await this.db
      .update(cadenasCustodia)
      .set({
        estado: 'firmada',
        firmadoEn: new Date().toISOString(),
        firmadoPor: usuarioId,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(cadenasCustodia.id, id));
    return { id, estado: 'firmada' };
  }

  /** Cadena de custodia individual desde una ficha Dosimetría (HU específica). */
  async generarDesdeFicha(fichaId: string, usuarioId: string) {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [proy] = await this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        sedeMineraId: proyectos.sedeMineraId,
      })
      .from(proyectos)
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, ficha.agenteId))
      .limit(1);

    const codigo =
      ficha.codigoCadena ??
      (await this._generarCodigo(proy.codigo, ficha.agenteId));

    const [cadena] = await this.db
      .insert(cadenasCustodia)
      .values({
        proyectoId: ficha.proyectoId,
        agenteId: ficha.agenteId,
        sedeId: proy.sedeMineraId,
        periodoInicio: ficha.fechaCampo,
        periodoFin: ficha.fechaCampo,
        codigo,
        totalFichas: 1,
        totalMuestras: 1,
        estado: 'emitida',
        generadoPor: usuarioId || null,
      })
      .returning();

    const [eqRow] = await this.db
      .select({ numeroSerie: equipos.numeroSerie })
      .from(equipos)
      .where(eq(equipos.id, ficha.equipoId))
      .limit(1);

    await this.db.insert(cadenaCustodiaItems).values({
      cadenaCustodiaId: cadena.id,
      fichaId: ficha.id,
      numeroMuestra: 1,
      fechaMuestra: ficha.fechaCampo,
      horaMuestra: ficha.horaInicio,
      dniTrabajador: ficha.dniEvaluado,
      nombreTrabajador: ficha.nombreEvaluado,
      puestoTrabajador: ficha.puestoEvaluado,
      areaTrabajador: ficha.areaEvaluado,
      puntoMonitoreo: ficha.puntoMonitoreo,
      valorMedido: ficha.valorMax,
      valorTwa: ficha.valorTwa,
      unidad: ficha.unidad,
      limitePermisible: ficha.limitePermisible,
      superaLimite: ficha.superaLimite,
      numeroSerieEquipo: eqRow?.numeroSerie ?? null,
    });

    const cadenaCompleta = await this.obtener(cadena.id);
    const pdfData = {
      ...cadenaCompleta,
      proyectoNombre: cadenaCompleta.proyectoNombre ?? '(sin nombre)',
      sedeNombre: cadenaCompleta.sedeNombre ?? null,
      agenteNombre: cadenaCompleta.agenteNombre ?? agente?.nombre ?? 'Dosimetría',
      datosAgente: ficha.datosAgente as Record<string, unknown>,
      ficha: {
        valorMin: ficha.valorMin,
        valorMax: ficha.valorMax,
        valorPico: ficha.valorPico,
        valorTwa: ficha.valorTwa,
        dniEvaluado: ficha.dniEvaluado,
        nombreEvaluado: ficha.nombreEvaluado,
      },
    };

    const esDosimetria = (agente?.nombre ?? '').toLowerCase().includes('dosimet');
    const pdfBuffer = esDosimetria
      ? await this.pdfService.generarDosimetria(pdfData as any)
      : await this.pdfService.generar(pdfData as any);

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const fileName = `${codigo}.pdf`;
    const filePath = path.join(UPLOAD_DIR, fileName);
    await fs.writeFile(filePath, pdfBuffer);
    const hash = createHash('sha256').update(pdfBuffer).digest('hex');

    await this.db
      .update(cadenasCustodia)
      .set({
        archivoPdfUrl: `/uploads/cadenas-custodia/${fileName}`,
        archivoPdfNombre: fileName,
        hashDocumento: hash,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(cadenasCustodia.id, cadena.id));

    return {
      ...(await this.obtener(cadena.id)),
      hashDocumento: hash,
      archivoPdfUrl: `/uploads/cadenas-custodia/${fileName}`,
    };
  }

  async descargarPdf(id: string) {
    const [cadena] = await this.db
      .select({
        id: cadenasCustodia.id,
        codigo: cadenasCustodia.codigo,
        archivoPdfUrl: cadenasCustodia.archivoPdfUrl,
        archivoPdfNombre: cadenasCustodia.archivoPdfNombre,
      })
      .from(cadenasCustodia)
      .where(eq(cadenasCustodia.id, id))
      .limit(1);
    if (!cadena || !cadena.archivoPdfUrl) {
      throw new NotFoundException('PDF no encontrado. Genere primero la cadena de custodia.');
    }
    const filePath = path.join(process.cwd(), cadena.archivoPdfUrl.replace(/^\//, ''));
    try {
      const buffer = await fs.readFile(filePath);
      return { buffer, fileName: cadena.archivoPdfNombre ?? `${cadena.codigo}.pdf` };
    } catch {
      throw new NotFoundException('Archivo PDF no encontrado en el servidor');
    }
  }
}
