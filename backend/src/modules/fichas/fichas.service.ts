import { Injectable, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { eq, desc, and } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { fichasMonitoreo, fichaFirmas, fichaFotos, fichaArchivosEquipo } from '../../db/schema/monitoreo';
import { agentesMonitoreo, proyectos } from '../../db/schema/proyectos';
import { equipos, personal } from '../../db/schema';
import { DB } from '../../db/tokens';
import { CrearFichaDto } from './dto/crear-ficha.dto';
import { EditarFichaDto } from './dto/editar-ficha.dto';
import { CsvParseResult } from './types/ficha.types';

@Injectable()
export class FichasService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async crear(dto: CrearFichaDto, usuarioId?: string) {
    if (!dto.nombreEvaluado?.trim()) {
      throw new BadRequestException('El nombre del trabajador evaluado es obligatorio');
    }

    const [ficha] = await this.db
      .insert(fichasMonitoreo)
      .values({
        proyectoId: dto.proyectoId,
        personalId: dto.personalId ?? '00000000-0000-0000-0000-000000000000',
        equipoId: dto.equipoId,
        agenteId: dto.agenteId,
        fechaCampo: dto.fechaCampo,
        horaInicio: dto.horaInicio,
        horaFin: dto.horaFin,
        dniEvaluado: dto.dniEvaluado,
        nombreEvaluado: dto.nombreEvaluado,
        puestoEvaluado: dto.puestoEvaluado ?? null,
        areaEvaluado: dto.areaEvaluado ?? null,
        valorMin: dto.valorMin?.toString() ?? null,
        valorMax: dto.valorMax?.toString() ?? null,
        valorPico: dto.valorPico?.toString() ?? null,
        valorTwa: dto.valorTwa?.toString() ?? null,
        unidad: dto.unidad,
        limitePermisible: dto.limitePermisible?.toString() ?? null,
        superaLimite: dto.superaLimite ?? false,
        puntoMonitoreo: dto.puntoMonitoreo ?? null,
        notasCampo: dto.notasCampo ?? null,
        creadoPor: usuarioId ?? null,
        estado: 'borrador',
      })
      .returning();

    return ficha;
  }

  async listarPorProyecto(proyectoId: string) {
    return this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        personalId: fichasMonitoreo.personalId,
        equipoId: fichasMonitoreo.equipoId,
        agenteId: fichasMonitoreo.agenteId,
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
        creadoPor: fichasMonitoreo.creadoPor,
        createdAt: fichasMonitoreo.createdAt,
        updatedAt: fichasMonitoreo.updatedAt,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: agentesMonitoreo.nombre,
        numeroSerie: equipos.numeroSerie,
      })
      .from(fichasMonitoreo)
      .leftJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
      .leftJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id))
      .where(eq(fichasMonitoreo.proyectoId, proyectoId))
      .orderBy(desc(fichasMonitoreo.fechaCampo));
  }

  async listarPorProyectoYAgente(proyectoId: string, agenteId: string) {
    return this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        personalId: fichasMonitoreo.personalId,
        equipoId: fichasMonitoreo.equipoId,
        agenteId: fichasMonitoreo.agenteId,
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
        creadoPor: fichasMonitoreo.creadoPor,
        createdAt: fichasMonitoreo.createdAt,
        updatedAt: fichasMonitoreo.updatedAt,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: agentesMonitoreo.nombre,
        numeroSerie: equipos.numeroSerie,
      })
      .from(fichasMonitoreo)
      .leftJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
      .leftJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id))
      .where(and(
        eq(fichasMonitoreo.proyectoId, proyectoId),
        eq(fichasMonitoreo.agenteId, agenteId)
      ))
      .orderBy(desc(fichasMonitoreo.fechaCampo));
  }

  async obtener(id: string) {
    const rows = await this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        personalId: fichasMonitoreo.personalId,
        equipoId: fichasMonitoreo.equipoId,
        agenteId: fichasMonitoreo.agenteId,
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
        creadoPor: fichasMonitoreo.creadoPor,
        createdAt: fichasMonitoreo.createdAt,
        updatedAt: fichasMonitoreo.updatedAt,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: agentesMonitoreo.nombre,
        numeroSerie: equipos.numeroSerie,
      })
      .from(fichasMonitoreo)
      .leftJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
      .leftJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id))
      .where(eq(fichasMonitoreo.id, id))
      .limit(1);

    if (!rows.length) throw new NotFoundException('Ficha no encontrada');

    const firmas = await this.db
      .select()
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, id));

    return { ...rows[0], firmas };
  }

  async editar(id: string, dto: EditarFichaDto) {
    const [existing] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, id))
      .limit(1);

    if (!existing) throw new NotFoundException('Ficha no encontrada');

    const updates: Record<string, any> = {};

    if (dto.fechaCampo !== undefined) updates.fechaCampo = dto.fechaCampo;
    if (dto.horaInicio !== undefined) updates.horaInicio = dto.horaInicio;
    if (dto.horaFin !== undefined) updates.horaFin = dto.horaFin;
    if (dto.puestoEvaluado !== undefined) updates.puestoEvaluado = dto.puestoEvaluado;
    if (dto.areaEvaluado !== undefined) updates.areaEvaluado = dto.areaEvaluado;
    if (dto.valorMin !== undefined) updates.valorMin = dto.valorMin?.toString() ?? null;
    if (dto.valorMax !== undefined) updates.valorMax = dto.valorMax?.toString() ?? null;
    if (dto.valorPico !== undefined) updates.valorPico = dto.valorPico?.toString() ?? null;
    if (dto.valorTwa !== undefined) updates.valorTwa = dto.valorTwa?.toString() ?? null;
    if (dto.unidad !== undefined) updates.unidad = dto.unidad;
    if (dto.limitePermisible !== undefined) updates.limitePermisible = dto.limitePermisible?.toString() ?? null;
    if (dto.superaLimite !== undefined) updates.superaLimite = dto.superaLimite;
    if (dto.puntoMonitoreo !== undefined) updates.puntoMonitoreo = dto.puntoMonitoreo;
    if (dto.notasCampo !== undefined) updates.notasCampo = dto.notasCampo;
    if (dto.estado !== undefined) updates.estado = dto.estado;

    if (Object.keys(updates).length === 0) return existing;

    const [updated] = await this.db
      .update(fichasMonitoreo)
      .set(updates)
      .where(eq(fichasMonitoreo.id, id))
      .returning();

    return updated;
  }

  parsearCsv(texto: string): CsvParseResult {
    const lineas = texto.split(/\r?\n/).filter(l => l.trim());
    if (lineas.length < 2) {
      return {
        valorMin: null, valorMax: null, valorPico: null, valorTwa: null,
        unidad: null, limitePermisible: null, fecha: null,
        horaInicio: null, horaFin: null, columnasNoReconocidas: []
      };
    }

    const headers = lineas[0].split(',').map(h => h.trim().toLowerCase());
    const valores = lineas.length > 1 ? lineas[1].split(',').map(v => v.trim()) : [];

    const result: CsvParseResult = {
      valorMin: null, valorMax: null, valorPico: null, valorTwa: null,
      unidad: null, limitePermisible: null, fecha: null,
      horaInicio: null, horaFin: null, columnasNoReconocidas: []
    };

    const keywordMap: Record<string, (idx: number) => void> = {
      min: (idx) => { const v = parseFloat(valores[idx]); if (!isNaN(v)) result.valorMin = v; },
      max: (idx) => { const v = parseFloat(valores[idx]); if (!isNaN(v)) result.valorMax = v; },
      pico: (idx) => { const v = parseFloat(valores[idx]); if (!isNaN(v)) result.valorPico = v; },
      twa: (idx) => { const v = parseFloat(valores[idx]); if (!isNaN(v)) result.valorTwa = v; },
      leq: (idx) => { const v = parseFloat(valores[idx]); if (!isNaN(v) && result.valorMax === null) result.valorMax = v; },
      dose: (idx) => { const v = parseFloat(valores[idx]); if (!isNaN(v) && result.valorTwa === null) result.valorTwa = v; },
      'dose_pct': (idx) => { const v = parseFloat(valores[idx]); if (!isNaN(v) && result.valorTwa === null) result.valorTwa = v; },
      fecha: (idx) => { result.fecha = valores[idx] || null; },
      hora: (idx) => { result.horaInicio = valores[idx] || null; },
      time: (idx) => { result.horaInicio = valores[idx] || null; },
      'limite perm': (idx) => { const v = parseFloat(valores[idx]); if (!isNaN(v)) result.limitePermisible = v; },
      'limite': (idx) => { const v = parseFloat(valores[idx]); if (!isNaN(v)) result.limitePermisible = v; },
      unidad: (idx) => { result.unidad = valores[idx] || null; },
    };

    headers.forEach((header, idx) => {
      let matched = false;
      for (const [keyword, handler] of Object.entries(keywordMap)) {
        if (header.includes(keyword)) {
          handler(idx);
          matched = true;
          break;
        }
      }
      if (!matched && valores[idx]) {
        const num = parseFloat(valores[idx]);
        if (!isNaN(num)) {
          if (result.valorMin === null) result.valorMin = num;
          else if (result.valorMax === null) result.valorMax = num;
          else if (result.valorTwa === null) result.valorTwa = num;
          else result.columnasNoReconocidas.push(header);
        } else {
          result.columnasNoReconocidas.push(header);
        }
      }
    });

    return result;
  }

  async importarCsv(fichaId: string, archivo: Express.Multer.File) {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const texto = archivo.buffer?.toString('utf-8') ?? '';
    const datos = this.parsearCsv(texto);

    const updates: Record<string, any> = {};
    if (datos.valorMin !== null) updates.valorMin = datos.valorMin.toString();
    if (datos.valorMax !== null) updates.valorMax = datos.valorMax.toString();
    if (datos.valorPico !== null) updates.valorPico = datos.valorPico.toString();
    if (datos.valorTwa !== null) updates.valorTwa = datos.valorTwa.toString();
    if (datos.unidad !== null) updates.unidad = datos.unidad;
    if (datos.limitePermisible !== null) updates.limitePermisible = datos.limitePermisible.toString();
    if (datos.fecha !== null) updates.fechaCampo = datos.fecha;
    if (datos.horaInicio !== null) updates.horaInicio = datos.horaInicio;

    if (datos.valorMax !== null && datos.limitePermisible !== null) {
      updates.superaLimite = datos.valorMax > datos.limitePermisible;
    }

    if (Object.keys(updates).length === 0) {
      return { message: 'No se encontraron valores para importar', datos };
    }

    const [updated] = await this.db
      .update(fichasMonitoreo)
      .set(updates)
      .where(eq(fichasMonitoreo.id, fichaId))
      .returning();

    return { message: 'Importación completada', datos, ficha: updated };
  }

  async registrarFirma(fichaId: string, dto: any) {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const ahora = new Date().toISOString();

    const nombreFirmante = dto.nombreFirmante?.trim()
      || (dto.rolFirmante === 'trabajador_evaluado' ? ficha.nombreEvaluado : null);
    const dniFirmante = dto.dniFirmante?.trim()
      || (dto.rolFirmante === 'trabajador_evaluado' ? ficha.dniEvaluado : null);

    await this.db
      .insert(fichaFirmas)
      .values({
        fichaId,
        rolFirmante: dto.rolFirmante,
        nombreFirmante,
        dniFirmante,
        firmaImagenUrl: dto.imagenBase64 ? `/uploads/firmas/${fichaId}-${dto.rolFirmante}.png` : null,
        estadoFirma: dto.imagenBase64 ? 'capturada' : 'pendiente',
        firmadoEn: dto.imagenBase64 ? ahora : null,
      })
      .onConflictDoUpdate({
        target: [fichaFirmas.fichaId, fichaFirmas.rolFirmante],
        set: {
          nombreFirmante,
          dniFirmante,
          firmaImagenUrl: dto.imagenBase64 ? `/uploads/firmas/${fichaId}-${dto.rolFirmante}.png` : null,
          estadoFirma: dto.imagenBase64 ? 'capturada' : 'pendiente',
          firmadoEn: dto.imagenBase64 ? ahora : null,
        },
      });

    return this.db
      .select()
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));
  }

  async listarAgentes() {
    return this.db
      .select({
        id: agentesMonitoreo.id,
        nombre: agentesMonitoreo.nombre,
        descripcion: agentesMonitoreo.descripcion,
        metaPuntosPorDia: agentesMonitoreo.metaPuntosPorDia,
      })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.activo, true))
      .orderBy(agentesMonitoreo.nombre);
  }
}