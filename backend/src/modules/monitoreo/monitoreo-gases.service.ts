import { prepararCalculosFicha } from './calculos-ficha.util';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, ilike, isNull, or } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { fichaArchivosEquipo, fichasMonitoreo } from '../../db/schema/monitoreo';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { generarGraficaExposicionSvg } from './grafica-exposicion.util';
import {
  agentesMonitoreo,
  proyectoPersonal,
  proyectos,
  sedesMineras,
} from '../../db/schema/proyectos';
import {
  certificadosCalibracion,
  equipos,
  tiposEquipo,
} from '../../db/schema/equipos';
import { personal, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaGasesDto } from './dto/guardar-ficha-gases.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  filtroPersonalCompartidoCampo,
  filtroProyectoCompartidoCampo,
} from './personal-compartido-campo.util';
import { CodigosFichaService } from './codigos-ficha.service';

const EMPRESA_GASES = 'San Martin Contratistas Generales';

function esAgenteCov(slug?: string): boolean {
  return (slug ?? '').toLowerCase().includes('cov');
}

@Injectable()
export class MonitoreoGasesService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
    agenteNombre: string,
  ): Promise<{ codigoCadena: string }> {
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      agenteNombre,
    );
    return { codigoCadena };
  }

  private async resolverAgenteGasesCov(agenteSlug?: string) {
    const cov = esAgenteCov(agenteSlug);
    const nombresExactos = cov ? ['COV', 'COVs'] : ['Gases', 'Gases y Vapores'];
    for (const nombre of nombresExactos) {
      const [agente] = await this.db
        .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
        .from(agentesMonitoreo)
        .where(eq(agentesMonitoreo.nombre, nombre))
        .limit(1);
      if (agente) return agente;
    }
    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(
        cov
          ? or(
              ilike(agentesMonitoreo.nombre, '%cov%'),
              ilike(agentesMonitoreo.nombre, '%voc%'),
            )
          : ilike(agentesMonitoreo.nombre, '%gas%'),
      )
      .limit(1);
    if (!agente) {
      throw new NotFoundException(
        cov ? 'Agente COV no configurado' : 'Agente Gases no configurado',
      );
    }
    return agente;
  }

  async obtenerPrefill(
    proyectoId: string,
    dni?: string,
    usuarioId?: string | null,
    agenteSlug?: string,
  ) {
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
      .where(and(eq(proyectos.id, proyectoId), filtroProyectoCompartidoCampo()))
      .limit(1);
    if (!row) throw new NotFoundException('Proyecto no encontrado');

    const agente = await this.resolverAgenteGasesCov(agenteSlug);

    let monitorista: { nombre: string } | null = null;
    if (usuarioId) {
      const [u] = await this.db
        .select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })
        .from(usuarios)
        .where(eq(usuarios.id, usuarioId))
        .limit(1);
      if (u) monitorista = { nombre: `${u.nombres} ${u.apellidos}`.trim() };
    }

    let trabajador: Record<string, string | null> | null = null;
    if (dni?.trim()) {
      const [p] = await this.db
        .select({
          id: personal.id,
          dni: personal.dni,
          nombres: personal.nombres,
          apellidos: personal.apellidos,
          cargo: personal.cargo,
          area: personal.areaNombre,
        })
        .from(personal)
        .where(
          and(eq(personal.dni, dni.trim()), filtroPersonalCompartidoCampo()),
        )
        .limit(1);
      if (p) {
        const [asig] = await this.db
          .select({ id: proyectoPersonal.id })
          .from(proyectoPersonal)
          .where(
            and(
              eq(proyectoPersonal.proyectoId, proyectoId),
              eq(proyectoPersonal.personalId, p.id),
              isNull(proyectoPersonal.fechaDesasignacion),
            ),
          )
          .limit(1);
        trabajador = {
          personalId: p.id,
          dni: p.dni,
          nombre: `${p.nombres} ${p.apellidos}`.trim(),
          puesto: p.cargo,
          area: resolverAreaPersonal(p.area),
          asignadoAlProyecto: asig ? 'si' : 'no',
        };
      }
    }

    const { codigoCadena } = await this.generarCodigoEvaluacion(
      proyectoId,
      agente.id,
      agente.nombre,
    );
    const hoy = new Date().toISOString().slice(0, 10);

    return {
      agente,
      empresa: EMPRESA_GASES,
      proyecto: {
        id: row.proyectoId,
        codigo: row.proyectoCodigo,
        nombre: row.proyectoNombre,
      },
      sede: { id: row.sedeId, nombre: row.sedeNombre },
      fechaCampo: hoy,
      codigoCadena,
      monitorista,
      trabajador,
    };
  }

  private clasificarEquipo(tipoNombre: string): 'detector' | 'otro' {
    const n = tipoNombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (
      n.includes('gas') ||
      n.includes('detector') ||
      n.includes('multigas') ||
      n.includes('cov') ||
      n.includes('lectura') ||
      n.includes('quim')
    ) {
      return 'detector';
    }
    return 'otro';
  }

  async validarEquipo(equipoId: string) {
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

    if (!row) {
      throw new BadRequestException('Equipo no encontrado o inactivo.');
    }

    const categoria = this.clasificarEquipo(row.tipoNombre);
    // No bloquear por tipo: en campo pueden usar detectores con tipos variados en catálogo.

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
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    }
  }

  private validarFirmas(dto: GuardarFichaGasesDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    const monIni = String(
      dto.datosAgente?.['horaMonitoreoInicio'] ?? '',
    ).trim();
    const monFin = String(dto.datosAgente?.['horaMonitoreoFin'] ?? '').trim();
    if (monIni && monFin && monFin <= monIni) {
      throw new BadRequestException(
        'La hora de fin de monitoreo debe ser posterior a la de inicio.',
      );
    }
    if (!dto.equipoId) {
      throw new BadRequestException('Debe registrar el detector de gases.');
    }
    if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
      throw new BadRequestException(
        'DNI y nombre del trabajador son obligatorios.',
      );
    }
  }

  async guardar(dto: GuardarFichaGasesDto, usuarioId?: string | null) {
    await validarTrabajadorEvaluadoSiPresente(this.db, {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId,
      dniEvaluado: dto.dniEvaluado,
      fechaCampo: dto.fechaCampo,
    });

    const estricto = dto.accion === 'firmas';
    if (estricto) this.validarFirmas(dto);
    else if (dto.horaInicio && dto.horaFin)
      this.validarHoras(dto.horaInicio, dto.horaFin);

    if (dto.equipoId) {
      await this.validarEquipo(dto.equipoId);
    }

    const [agenteRow] = await this.db
      .select({ nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, dto.agenteId))
      .limit(1);

    let codigoCadena =
      dto.codigoCadena?.trim() ||
      (
        await this.generarCodigoEvaluacion(
          dto.proyectoId,
          dto.agenteId,
          agenteRow?.nombre ?? '',
        )
      ).codigoCadena;
    if (codigoCadena.length > 30) {
      codigoCadena = (
        await this.generarCodigoEvaluacion(
          dto.proyectoId,
          dto.agenteId,
          agenteRow?.nombre ?? '',
        )
      ).codigoCadena;
    }

    const { graficaBase64: _graficaBase64, ...datosAgenteSinBlob } = (dto.datosAgente ?? {}) as Record<string, unknown>;
    const datosCapturados = datosAgenteSinBlob as typeof dto.datosAgente;
    const { datosAgente, agenteVersionId } = await prepararCalculosFicha(
      this.db,
      {
        fichaId: dto.fichaId,
        agenteId: dto.agenteId,
        proyectoId: dto.proyectoId,
        datosAgente: datosCapturados,
      },
    );

    const valores = {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId ?? null,
      vinculacionTipo: 'trabajador' as const,
      datosAgente,
      agenteVersionId,
      equipoId: dto.equipoId,
      agenteId: dto.agenteId,
      fechaCampo: dto.fechaCampo,
      horaInicio: dto.horaInicio,
      horaFin: dto.horaFin,
      dniEvaluado: dto.dniEvaluado ?? null,
      nombreEvaluado: (dto.nombreEvaluado ?? '').trim() || null,
      puestoEvaluado: dto.puestoEvaluado ?? null,
      areaEvaluado: dto.areaEvaluado ?? null,
      puntoMonitoreo: dto.puntoMonitoreo ?? null,
      valorMin: dto.valorMin?.toString() ?? null,
      valorMax: dto.valorMax?.toString() ?? null,
      valorPico: dto.valorPico?.toString() ?? null,
      valorTwa: dto.valorTwa?.toString() ?? null,
      unidad: 'ppm',
      limitePermisible: dto.limitePermisible?.toString() ?? null,
      superaLimite: dto.superaLimite ?? false,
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
      await this.db
        .update(fichasMonitoreo)
        .set(valores)
        .where(eq(fichasMonitoreo.id, fichaId));
    } else {
      if (!dto.equipoId) {
        throw new BadRequestException(
          'Debe registrar el detector de gases para crear la ficha.',
        );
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

    if (fichaId && dto.equipoId) {
      await this.sincronizarGraficaSerieTemporal(
        fichaId,
        dto.equipoId,
        dto.datosAgente as Record<string, unknown>,
        dto.valorMin ?? null,
        dto.valorMax ?? null,
        dto.valorPico ?? null,
        dto.valorTwa ?? null,
        dto.limitePermisible ?? null,
        usuarioId ?? null,
      );
    }

    return {
      fichaId,
      codigoCadena,
      siguientePaso: estricto ? 'firmas' : 'borrador',
    };
  }

  private async sincronizarGraficaSerieTemporal(
    fichaId: string,
    equipoId: string,
    datosAgente: Record<string, unknown>,
    valorMin: number | null,
    valorMax: number | null,
    valorPico: number | null,
    valorTwa: number | null,
    limitePermisible: number | null,
    usuarioId: string | null,
  ) {
    const serie = datosAgente['serieTemporal'];
    if (!Array.isArray(serie) || serie.length < 2) return;

    const incluir = datosAgente['incluirGraficaPdf'] === true;
    const unidad =
      typeof datosAgente['serieTemporalUnidad'] === 'string'
        ? (datosAgente['serieTemporalUnidad'] as string)
        : 'ppm';

    const puntos = serie
      .filter(
        (p: unknown): p is { minuto: number; nivel: number } =>
          typeof p === 'object' &&
          p !== null &&
          typeof (p as Record<string, unknown>).minuto === 'number' &&
          typeof (p as Record<string, unknown>).nivel === 'number',
      )
      .map((p) => ({ minuto: p.minuto, nivel: p.nivel }));

    if (puntos.length < 2) return;

    const [existente] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.archivoNombre, '_serie_xlsx_import'),
        ),
      )
      .limit(1);

    const archivoId = existente?.id ?? crypto.randomUUID();

    const base64 = typeof datosAgente['graficaBase64'] === 'string'
      ? (datosAgente['graficaBase64'] as string)
      : null;

    let graficaUrl: string | null;

    if (base64) {
      const dir = join(process.cwd(), 'uploads', 'monitoreo-graficas');
      mkdirSync(dir, { recursive: true });
      const filename = `${archivoId}.png`;
      writeFileSync(join(dir, filename), Buffer.from(base64, 'base64'));
      graficaUrl = `/uploads/monitoreo-graficas/${filename}`;
    } else {
      graficaUrl = generarGraficaExposicionSvg(
        puntos,
        limitePermisible,
        archivoId,
        unidad,
        { min: valorMin, max: valorMax, pico: valorPico, twa: valorTwa },
      );
    }

    if (existente) {
      await this.db
        .update(fichaArchivosEquipo)
        .set({
          extraccionOk: true,
          valorMinExtraido: valorMin?.toString() ?? null,
          valorMaxExtraido: valorMax?.toString() ?? null,
          valorTwaExtraido: valorTwa?.toString() ?? null,
          graficaUrl,
          incluirGraficaInforme: incluir,
          alertaLimite: false,
          errorExtraccion: null,
        })
        .where(eq(fichaArchivosEquipo.id, existente.id));
    } else {
      await this.db.insert(fichaArchivosEquipo).values({
        id: archivoId,
        fichaId,
        equipoId,
        archivoUrl: '_generado_desde_xlsx',
        archivoNombre: '_serie_xlsx_import',
        formato: 'csv',
        extraccionOk: true,
        valorMinExtraido: valorMin?.toString() ?? null,
        valorMaxExtraido: valorMax?.toString() ?? null,
        valorTwaExtraido: valorTwa?.toString() ?? null,
        graficaUrl,
        incluirGraficaInforme: incluir,
        alertaLimite: false,
        errorExtraccion: null,
        subidoPor: usuarioId,
      });
    }
  }
}
