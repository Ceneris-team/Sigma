import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import { agentesMonitoreo, proyectos, sedesMineras } from '../../db/schema/proyectos';
import { certificadosCalibracion, equipos, tiposEquipo } from '../../db/schema/equipos';
import { usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaSonometriaDto } from './dto/guardar-ficha-sonometria.dto';

const AGENTE_SONOMETRIA = 'Sonometría';
const EMPRESA_SONOMETRIA = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoSonometriaService {
  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  async generarCodigoEvaluacion(proyectoId: string): Promise<{ codigoCadena: string }> {
    const [proy] = await this.db
      .select({ codigo: proyectos.codigo })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const codigoProy = (proy.codigo ?? 'SM').slice(0, 22);
    const prefijo = `SO-${codigoProy}-`;
    const existentes = await this.db
      .select({ codigo: fichasMonitoreo.codigoCadena })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.proyectoId, proyectoId));

    const nums = existentes
      .map((r) => r.codigo)
      .filter((c): c is string => !!c && c.startsWith(prefijo))
      .map((c) => parseInt(c.replace(prefijo, ''), 10))
      .filter((n) => !Number.isNaN(n));

    const siguiente = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return { codigoCadena: `${prefijo}${String(siguiente).padStart(4, '0')}` };
  }

  async obtenerPrefill(proyectoId: string, usuarioId?: string | null) {
    const [row] = await this.db
      .select({
        proyectoId: proyectos.id,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        sedeId: sedesMineras.id,
        sedeNombre: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!row) throw new NotFoundException('Proyecto no encontrado');

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.nombre, AGENTE_SONOMETRIA))
      .limit(1);
    if (!agente) throw new NotFoundException('Agente Sonometría no configurado');

    let monitorista: { nombre: string } | null = null;
    if (usuarioId) {
      const [u] = await this.db
        .select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })
        .from(usuarios)
        .where(eq(usuarios.id, usuarioId))
        .limit(1);
      if (u) monitorista = { nombre: `${u.nombres} ${u.apellidos}`.trim() };
    }

    const { codigoCadena } = await this.generarCodigoEvaluacion(proyectoId);
    const hoy = new Date().toISOString().slice(0, 10);

    return {
      agente,
      empresa: EMPRESA_SONOMETRIA,
      proyecto: {
        id: row.proyectoId,
        codigo: row.proyectoCodigo,
        nombre: row.proyectoNombre,
      },
      sede: { id: row.sedeId, nombre: row.sedeNombre },
      fechaCampo: hoy,
      codigoCadena,
      monitorista,
    };
  }

  private clasificarEquipo(tipoNombre: string): 'sonometro' | 'calibrador' | 'otro' {
    const n = tipoNombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (n.includes('sonomet') || n.includes('decibel') || n.includes('ruido')) return 'sonometro';
    if (n.includes('calibr')) return 'calibrador';
    return 'otro';
  }

  async validarEquipo(
    equipoId: string,
    categoriaEsperada: 'sonometro' | 'calibrador' | 'otro',
  ) {
    const [row] = await this.db
      .select({
        id: equipos.id,
        numeroSerie: equipos.numeroSerie,
        marca: equipos.marca,
        modelo: equipos.nombreModelo,
        estadoCalibracion: equipos.estadoCalibracion,
        tipoNombre: tiposEquipo.nombre,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(and(eq(equipos.id, equipoId), eq(equipos.activo, true)))
      .limit(1);

    if (!row) throw new BadRequestException('Equipo no encontrado o inactivo.');

    const categoria = this.clasificarEquipo(row.tipoNombre);
    if (categoriaEsperada === 'sonometro' && categoria === 'calibrador') {
      throw new BadRequestException(`El equipo ${row.numeroSerie} no es un sonómetro.`);
    }
    if (categoriaEsperada === 'calibrador' && categoria === 'sonometro') {
      throw new BadRequestException(`El equipo ${row.numeroSerie} no es un calibrador.`);
    }

    const [cert] = await this.db
      .select({
        numeroCertificado: certificadosCalibracion.numeroCertificado,
        fechaVencimiento: certificadosCalibracion.fechaVencimiento,
      })
      .from(certificadosCalibracion)
      .where(
        and(
          eq(certificadosCalibracion.equipoId, equipoId),
          eq(certificadosCalibracion.vigente, true),
        ),
      )
      .limit(1);

    return {
      id: row.id,
      numeroSerie: row.numeroSerie,
      marca: row.marca,
      modelo: row.modelo,
      tipo: row.tipoNombre,
      categoria,
      estadoCalibracion: row.estadoCalibracion,
      certificadoVigente: cert ?? null,
    };
  }

  private validarHoras(horaInicio: string, horaFin: string) {
    if (horaFin <= horaInicio) {
      throw new BadRequestException('La hora de fin debe ser posterior a la de inicio.');
    }
  }

  private validarFirmas(dto: GuardarFichaSonometriaDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    if (!dto.equipoId) {
      throw new BadRequestException('Debe registrar el sonómetro por número de serie.');
    }
    const area = dto.puntoMonitoreo?.trim() || String(dto.datosAgente?.['areaEvaluada'] ?? '').trim();
    if (!area) {
      throw new BadRequestException('El área evaluada es obligatoria.');
    }
  }

  async guardar(dto: GuardarFichaSonometriaDto, usuarioId?: string | null) {
    const estricto = dto.accion === 'firmas';
    if (estricto) this.validarFirmas(dto);
    else if (dto.horaInicio && dto.horaFin) this.validarHoras(dto.horaInicio, dto.horaFin);

    if (dto.equipoId) await this.validarEquipo(dto.equipoId, 'sonometro');
    if (dto.calibradorEquipoId) await this.validarEquipo(dto.calibradorEquipoId, 'calibrador');

    let codigoCadena =
      dto.codigoCadena?.trim() ||
      (await this.generarCodigoEvaluacion(dto.proyectoId)).codigoCadena;
    if (codigoCadena.length > 30) {
      codigoCadena = (await this.generarCodigoEvaluacion(dto.proyectoId)).codigoCadena;
    }

    const datosAgente = {
      ...dto.datosAgente,
      calibradorEquipoId: dto.calibradorEquipoId ?? null,
    };

    const lmpFromDatos = datosAgente['lmp'];
    const limiteNum =
      dto.limitePermisible ??
      (typeof lmpFromDatos === 'number'
        ? lmpFromDatos
        : typeof lmpFromDatos === 'string'
          ? Number(lmpFromDatos)
          : undefined);

    let superaLimite = dto.superaLimite ?? false;
    const valorRef = dto.valorTwa ?? dto.valorMax;
    if (limiteNum != null && !Number.isNaN(limiteNum) && valorRef != null && valorRef > limiteNum) {
      superaLimite = true;
    }

    const valores = {
      proyectoId: dto.proyectoId,
      personalId: null,
      vinculacionTipo: 'punto_fisico' as const,
      datosAgente,
      equipoId: dto.equipoId,
      agenteId: dto.agenteId,
      fechaCampo: dto.fechaCampo,
      horaInicio: dto.horaInicio,
      horaFin: dto.horaFin,
      dniEvaluado: null,
      nombreEvaluado: null,
      puestoEvaluado: null,
      areaEvaluado: null,
      puntoMonitoreo:
        (dto.puntoMonitoreo ?? String(datosAgente['areaEvaluada'] ?? '')).trim() || null,
      valorMin: dto.valorMin?.toString() ?? null,
      valorMax: dto.valorMax?.toString() ?? null,
      valorPico: dto.valorPico?.toString() ?? null,
      valorTwa: dto.valorTwa?.toString() ?? null,
      unidad: 'dB(A)',
      limitePermisible: limiteNum != null && !Number.isNaN(limiteNum) ? String(limiteNum) : null,
      superaLimite,
      notasCampo: dto.notasCampo ?? null,
      codigoCadena,
      estado: 'borrador' as const,
      updatedAt: new Date().toISOString(),
    };

    let fichaId = dto.fichaId;
    if (fichaId) {
      const [existente] = await this.db
        .select({ id: fichasMonitoreo.id })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, fichaId))
        .limit(1);
      if (!existente) throw new NotFoundException('Ficha no encontrada');
      await this.db.update(fichasMonitoreo).set(valores).where(eq(fichasMonitoreo.id, fichaId));
    } else {
      if (!dto.equipoId) {
        throw new BadRequestException('Debe registrar el sonómetro para crear la ficha.');
      }
      const [nueva] = await this.db
        .insert(fichasMonitoreo)
        .values({
          ...valores,
          equipoId: dto.equipoId,
          creadoPor: usuarioId ?? null,
          pendienteOffline: false,
        })
        .returning({ id: fichasMonitoreo.id });
      fichaId = nueva.id;
    }

    return {
      fichaId,
      codigoCadena,
      siguientePaso: estricto ? 'firmas' : 'borrador',
    };
  }
}
