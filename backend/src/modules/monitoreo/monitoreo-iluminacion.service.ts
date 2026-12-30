import { filtroEquipoOperativoCampo } from '../../common/equipos-campo';
import { textoAgente } from './texto-agente';
import { imagenDeFicha } from '../upload/propiedad-upload';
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

import {
  agentesMonitoreo,
  proyectos,
  sedesMineras,
} from '../../db/schema/proyectos';

import {
  certificadosCalibracion,
  equipos,
  tiposEquipo,
} from '../../db/schema/equipos';

import { usuarios } from '../../db/schema/auth';

import { DB } from '../../db/tokens';

import { GuardarFichaIluminacionDto } from './dto/guardar-ficha-iluminacion.dto';
import { guardarImagenGraficoCampoPng } from './firma-image.util';
import { CodigosFichaService } from './codigos-ficha.service';

import {
  catalogoIluminacion,
  puestosIluminacionVacios,
  resultadosIluminacionVacios,
  tiposLuminariaVacios,
} from './iluminacion.constants';

const AGENTE_ILUMINACION = 'Iluminación';

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

@Injectable()
export class MonitoreoIluminacionService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  obtenerCatalogo() {
    return catalogoIluminacion();
  }

  async generarCodigoEvaluacion(
    proyectoId: string,
    agenteId: string,
  ): Promise<{ codigoCadena: string }> {
    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      AGENTE_ILUMINACION,
    );
    return { codigoCadena };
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

      .innerJoin(
        proyectos,
        and(
          eq(proyectos.id, proyectoId),
          eq(proyectos.programaId, agentesMonitoreo.programaId),
          eq(proyectos.tenantId, agentesMonitoreo.tenantId),
        ),
      )
      .where(eq(agentesMonitoreo.nombre, AGENTE_ILUMINACION))

      .limit(1);

    if (!agente)
      throw new NotFoundException('Agente Iluminación no configurado');

    let monitorista: { nombre: string } | null = null;

    if (usuarioId) {
      const [u] = await this.db

        .select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })

        .from(usuarios)

        .where(eq(usuarios.id, usuarioId))

        .limit(1);

      if (u) monitorista = { nombre: `${u.nombres} ${u.apellidos}`.trim() };
    }

    // El código no se reserva aquí (gastaría un correlativo por precarga): lo asigna `guardar`.
    const hoy = new Date().toISOString().slice(0, 10);

    return {
      agente,

      empresa: EMPRESA_DEFAULT,

      catalogo: catalogoIluminacion(),

      proyecto: {
        id: row.proyectoId,

        codigo: row.proyectoCodigo,

        nombre: row.proyectoNombre,
      },

      sede: { id: row.sedeId, nombre: row.sedeNombre },

      fechaCampo: hoy,

      codigoCadena: '',

      monitorista,

      datosPorDefecto: {
        area: '',

        zonaEvaluacion: '',

        horaMonitoreoInicio: '07:00',

        horaMonitoreoFin: '19:00',

        resultados: resultadosIluminacionVacios(),

        puestosArea: puestosIluminacionVacios(),

        tiposLuminaria: tiposLuminariaVacios(),

        descripcionAmbiente: {
          pared: '',

          ventana: '',

          puerta: '',

          observaciones: '',
        },

        graficoReferencialUrl: null,
      },
    };
  }

  private esLuxometro(tipoNombre: string): boolean {
    const n = tipoNombre

      .toLowerCase()

      .normalize('NFD')

      .replace(/[\u0300-\u036f]/g, '');

    return n.includes('lux') || n.includes('ilumin');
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

    if (!this.esLuxometro(row.tipoNombre)) {
      throw new BadRequestException(
        `El equipo ${row.numeroSerie} no es un luxómetro.`,
      );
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

  private validarFirmas(dto: GuardarFichaIluminacionDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);

    if (!dto.equipoId) {
      throw new BadRequestException(
        'Debe registrar el luxómetro por número de serie.',
      );
    }

    const area = textoAgente(dto.datosAgente?.['area']).trim();

    const zona = (
      dto.puntoMonitoreo ?? textoAgente(dto.datosAgente?.['zonaEvaluacion'])
    ).trim();

    if (!area) throw new BadRequestException('El área es obligatoria.');

    if (!zona)
      throw new BadRequestException('La zona de evaluación es obligatoria.');
  }

  async guardar(dto: GuardarFichaIluminacionDto, usuarioId?: string | null) {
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

    const datosAgente: Record<string, unknown> = {
      ...dto.datosAgente,
      empresa: EMPRESA_DEFAULT,
    };

    const graficoImagenRaw = datosAgente['graficoReferencialImagen'];

    const graficoUrlEnviada = datosAgente['graficoReferencialUrl'];

    if (
      graficoUrlEnviada != null &&
      graficoUrlEnviada !== '' &&
      (!dto.fichaId ||
        !imagenDeFicha(graficoUrlEnviada, dto.fichaId, 'grafico'))
    ) {
      throw new BadRequestException('El gráfico no pertenece a esta ficha.');
    }
    delete datosAgente['graficoReferencialImagen'];

    delete datosAgente['graficoReferencialNotas'];

    const resultados = datosAgente['resultados'] as
      | Array<{ max?: string; min?: string; avg?: string }>
      | undefined;

    const valoresMax = resultados
      ?.map((r) => parseFloat(String(r.max ?? '')))
      .filter((n) => !Number.isNaN(n));

    const valoresMin = resultados
      ?.map((r) => parseFloat(String(r.min ?? '')))
      .filter((n) => !Number.isNaN(n));

    const valoresAvg = resultados
      ?.map((r) => parseFloat(String(r.avg ?? '')))
      .filter((n) => !Number.isNaN(n));

    const valorMin =
      dto.valorMin ??
      (valoresMin?.length ? Math.min(...valoresMin) : undefined);

    const valorMax =
      dto.valorMax ??
      (valoresMax?.length ? Math.max(...valoresMax) : undefined);

    const valorTwa =
      dto.valorTwa ??
      (valoresAvg?.length
        ? valoresAvg.reduce((a, b) => a + b, 0) / valoresAvg.length
        : undefined);

    const lmpFromDatos = datosAgente['lmp'];

    const limiteNum =
      dto.limitePermisible ??
      (typeof lmpFromDatos === 'number'
        ? lmpFromDatos
        : typeof lmpFromDatos === 'string'
          ? Number(lmpFromDatos)
          : undefined);

    let superaLimite = dto.superaLimite ?? false;

    const valorRef = valorTwa ?? valorMax;

    if (
      limiteNum != null &&
      !Number.isNaN(limiteNum) &&
      valorRef != null &&
      valorRef < limiteNum
    ) {
      superaLimite = true;
    }

    const zona =
      (
        dto.puntoMonitoreo ?? textoAgente(datosAgente['zonaEvaluacion'])
      ).trim() || null;

    const area = textoAgente(datosAgente['area']).trim() || null;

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

      areaEvaluado: area,

      puntoMonitoreo: zona,

      valorMin: valorMin != null ? String(valorMin) : null,

      valorMax: valorMax != null ? String(valorMax) : null,

      valorPico: dto.valorPico?.toString() ?? null,

      valorTwa:
        valorTwa != null ? String(Math.round(valorTwa * 10) / 10) : null,

      unidad: 'lux',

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
          'Debe registrar el luxómetro para crear la ficha.',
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

    let graficoReferencialUrl: string | null | undefined;

    if (
      typeof graficoImagenRaw === 'string' &&
      /^data:image\/png;base64,/i.test(graficoImagenRaw)
    ) {
      graficoReferencialUrl = guardarImagenGraficoCampoPng(
        graficoImagenRaw,
        fichaId,
      );
    } else if (
      typeof graficoUrlEnviada === 'string' &&
      graficoUrlEnviada.startsWith('/uploads/')
    ) {
      graficoReferencialUrl = graficoUrlEnviada;
    } else if (graficoImagenRaw === null && !graficoUrlEnviada) {
      graficoReferencialUrl = null;
    }

    if (graficoReferencialUrl !== undefined) {
      const datosActualizados = { ...datosAgente, graficoReferencialUrl };

      await this.db

        .update(fichasMonitoreo)

        .set({
          datosAgente: datosActualizados,
          updatedAt: new Date().toISOString(),
        })

        .where(eq(fichasMonitoreo.id, fichaId));
    }

    return {
      fichaId,

      codigoCadena,

      siguientePaso: estricto ? 'firmas' : 'borrador',

      ...(graficoReferencialUrl !== undefined ? { graficoReferencialUrl } : {}),
    };
  }
}
