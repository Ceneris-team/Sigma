import { filtroEquipoOperativoCampo } from '../../common/equipos-campo';
import { prepararCalculosFicha } from './calculos-ficha.util';
import { filtroPrograma } from '../../common/programa-contexto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import {
  equiposFuenteVibracion,
  fichaArchivosEquipo,
  fichasMonitoreo,
} from '../../db/schema/monitoreo';
import {
  agentesMonitoreo,
  proyectoPersonal,
  proyectos,
  sedesMineras,
} from '../../db/schema/proyectos';
import { equipos, tiposEquipo } from '../../db/schema/equipos';
import { personal, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaVibracionCuerpoCompletoDto } from './dto/guardar-ficha-vibracion-cuerpo-completo.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  filtroPersonalCompartidoCampo,
  filtroProyectoCompartidoCampo,
} from './personal-compartido-campo.util';
import { CodigosFichaService } from './codigos-ficha.service';
import {
  generarGraficaExposicionSvg,
  generarGraficaPerfilMagnitudesSvg,
} from './grafica-exposicion.util';

const AGENTE_VIBRACION = 'Vibración Cuerpo Completo';
const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoVibracionCuerpoCompletoService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  /**
   * Catálogo de equipos fuente de vibración para autocompletar la ficha.
   * Solo devuelve resultados si el proyecto pertenece a la sede TARMA; para
   * cualquier otra sede regresa lista vacía (no se muestra el selector).
   */
  async listarEquiposFuentePorProyecto(proyectoId: string) {
    const [row] = await this.db
      .select({ sedeNombre: sedesMineras.nombre })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(and(eq(proyectos.id, proyectoId), filtroProyectoCompartidoCampo()))
      .limit(1);
    if (!row) throw new NotFoundException('Proyecto no encontrado');

    const sede = (row.sedeNombre ?? '').trim().toUpperCase();
    if (sede !== 'TARMA') {
      return {
        sede: row.sedeNombre,
        equipos: [] as Array<Record<string, unknown>>,
      };
    }

    const equiposTarma = await this.db
      .select({
        id: equiposFuenteVibracion.id,
        equipo: equiposFuenteVibracion.equipo,
        marca: equiposFuenteVibracion.marca,
        modelo: equiposFuenteVibracion.modelo,
        codigo: equiposFuenteVibracion.codigo,
        codigoCliente: equiposFuenteVibracion.codigoCliente,
        fechaFabricacion: equiposFuenteVibracion.fechaFabricacion,
        fechaFuncionamiento: equiposFuenteVibracion.fechaFuncionamiento,
        frecuenciaMantenimiento: equiposFuenteVibracion.frecuenciaMantenimiento,
        fechaUltimoMantenimiento:
          equiposFuenteVibracion.fechaUltimoMantenimiento,
        tipoEquipo: equiposFuenteVibracion.tipoEquipo,
        empresaAlquiler: equiposFuenteVibracion.empresaAlquiler,
      })
      .from(equiposFuenteVibracion)
      .where(
        and(
          eq(equiposFuenteVibracion.sede, 'TARMA'),
          filtroPrograma(equiposFuenteVibracion.tenantId),
          eq(equiposFuenteVibracion.activo, true),
        ),
      );

    return { sede: row.sedeNombre, equipos: equiposTarma };
  }

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
  ): Promise<{ codigoCadena: string }> {
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      AGENTE_VIBRACION,
    );
    return { codigoCadena };
  }

  async obtenerPrefill(
    proyectoId: string,
    dni?: string,
    usuarioId?: string | null,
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

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .innerJoin(
        proyectos,
        and(
          eq(proyectos.id, proyectoId),
          eq(proyectos.programaId, agentesMonitoreo.programaId),
          eq(proyectos.tenantId, agentesMonitoreo.tenantId),
        ),
      )
      .where(eq(agentesMonitoreo.nombre, AGENTE_VIBRACION))
      .limit(1);
    if (!agente)
      throw new NotFoundException(
        'Agente Vibración Cuerpo Completo no configurado',
      );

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

    // El código no se reserva aquí (gastaría un correlativo por precarga): lo asigna `guardar`.
    const hoy = new Date().toISOString().slice(0, 10);

    return {
      agente,
      empresa: EMPRESA_DEFAULT,
      proyecto: {
        id: row.proyectoId,
        codigo: row.proyectoCodigo,
        nombre: row.proyectoNombre,
      },
      sede: { id: row.sedeId, nombre: row.sedeNombre },
      fechaCampo: hoy,
      codigoCadena: '',
      monitorista,
      trabajador,
    };
  }

  private esVibrometro(tipoNombre: string): boolean {
    const n = tipoNombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return n.includes('vibrom') || n.includes('vibrac');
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
      .where(and(eq(equipos.id, equipoId), filtroEquipoOperativoCampo()))
      .limit(1);

    if (!row)
      throw new BadRequestException(
        'Equipo no encontrado o inactivo. Seleccione un equipo operativo.',
      );
    if (!this.esVibrometro(row.tipoNombre)) {
      throw new BadRequestException(
        `El equipo ${row.numeroSerie} no es un vibrómetro.`,
      );
    }

    return {
      id: row.id,
      numeroSerie: row.numeroSerie,
      marca: row.marca,
      modelo: row.modelo,
      tipo: row.tipoNombre,
      estadoCalibracion: row.estadoCalibracion,
    };
  }

  private validarHoras(horaInicio: string, horaFin: string) {
    if (horaFin <= horaInicio) {
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    }
  }

  private validarFirmas(dto: GuardarFichaVibracionCuerpoCompletoDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    if (!dto.equipoId) {
      throw new BadRequestException(
        'Debe registrar el vibrómetro por número de serie.',
      );
    }
    if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
      throw new BadRequestException(
        'DNI y nombre del colaborador son obligatorios.',
      );
    }
  }

  async guardar(
    dto: GuardarFichaVibracionCuerpoCompletoDto,
    usuarioId?: string | null,
  ) {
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

    if (dto.equipoId) await this.validarEquipo(dto.equipoId);

    const codigoCadena =
      (await this.codigosFichaService.codigoDeFicha(
        dto.fichaId,
        dto.proyectoId,
      )) ||
      (await this.generarCodigoEvaluacion(dto.proyectoId, dto.agenteId))
        .codigoCadena;
    const datosCapturados = { ...dto.datosAgente };
    const { datosAgente, agenteVersionId } = await prepararCalculosFicha(
      this.db,
      {
        fichaId: dto.fichaId,
        agenteId: dto.agenteId,
        proyectoId: dto.proyectoId,
        datosAgente: datosCapturados,
      },
    );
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
    if (
      limiteNum != null &&
      !Number.isNaN(limiteNum) &&
      valorRef != null &&
      valorRef > limiteNum
    ) {
      superaLimite = true;
    }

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
      puntoMonitoreo: null,
      valorMin: dto.valorMin?.toString() ?? null,
      valorMax: dto.valorMax?.toString() ?? null,
      valorPico: dto.valorPico?.toString() ?? null,
      valorTwa: dto.valorTwa?.toString() ?? null,
      unidad: 'm/s²',
      limitePermisible:
        limiteNum != null && !Number.isNaN(limiteNum)
          ? String(limiteNum)
          : null,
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
      await this.db
        .update(fichasMonitoreo)
        .set(valores)
        .where(eq(fichasMonitoreo.id, fichaId));
    } else {
      if (!dto.equipoId) {
        throw new BadRequestException(
          'Debe registrar el vibrómetro para crear la ficha.',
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
        datosAgente,
        dto.valorMin ?? null,
        dto.valorMax ?? null,
        dto.valorPico ?? null,
        dto.valorTwa ?? null,
        limiteNum ?? null,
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

    const numOrNull = (v: unknown): number | null =>
      typeof v === 'number' ? v : null;

    const puntosConEtiqueta = serie
      .filter(
        (p: unknown): p is { minuto: number; sum: number; etiqueta: string } =>
          typeof p === 'object' &&
          p !== null &&
          typeof (p as Record<string, unknown>).minuto === 'number' &&
          typeof (p as Record<string, unknown>).sum === 'number' &&
          typeof (p as Record<string, unknown>).etiqueta === 'string',
      )
      .map((p) => ({
        etiqueta: p.etiqueta,
        x: numOrNull((p as unknown as Record<string, unknown>).x),
        y: numOrNull((p as unknown as Record<string, unknown>).y),
        z: numOrNull((p as unknown as Record<string, unknown>).z),
        sum: p.sum,
      }));

    const puntos = serie
      .filter(
        (p: unknown): p is { minuto: number; sum: number } =>
          typeof p === 'object' &&
          p !== null &&
          typeof (p as Record<string, unknown>).minuto === 'number' &&
          typeof (p as Record<string, unknown>).sum === 'number',
      )
      .map((p) => ({ minuto: p.minuto, nivel: p.sum }));

    if (puntosConEtiqueta.length < 2 && puntos.length < 2) return;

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

    // Cuando el archivo no trae serie minuto a minuto, el formulario envía
    // como respaldo el "perfil de magnitudes" (aRMS, MTVV, aPEAK...) con un
    // eje categórico en vez de tiempo: se grafica con un trazado dedicado
    // (líneas x/y/z/Sum + leyenda) en vez del gráfico de tiempo genérico.
    const graficaUrl =
      puntosConEtiqueta.length >= 2
        ? generarGraficaPerfilMagnitudesSvg(
            puntosConEtiqueta,
            archivoId,
            'm/s²',
          )
        : generarGraficaExposicionSvg(
            puntos,
            limitePermisible,
            archivoId,
            'm/s²',
            { min: valorMin, max: valorMax, pico: valorPico, twa: valorTwa },
          );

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
        formato: 'xlsx',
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
