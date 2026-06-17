import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import {
  agentesMonitoreo,
  proyectoPersonal,
  proyectos,
  sedesMineras,
} from '../../db/schema/proyectos';
import { certificadosCalibracion, equipos, tiposEquipo } from '../../db/schema/equipos';
import { personal } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaEstresTermicoFrioDto } from './dto/guardar-ficha-estres-termico-frio.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';

const AGENTE_ET_FRIO = 'Estrés Térmico por Frío (<+10 °C)';
const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

export const CATALOGO_ICL_ROPA = [
  { id: 'icl_01', descripcion: 'Shorts', valor: 0.1 },
  { id: 'icl_02', descripcion: 'Ropa interior + camiseta manga corta + shorts', valor: 0.3 },
  { id: 'icl_03', descripcion: 'Ropa interior + camiseta manga corta + pantalón ligero', valor: 0.5 },
  { id: 'icl_04', descripcion: 'Conjunto de verano ligero (camisa manga corta + pantalón ligero + calcetines + zapatos)', valor: 0.6 },
  { id: 'icl_05', descripcion: 'Ropa de trabajo ligera (camisa manga larga + pantalón de trabajo + calcetines + zapatos)', valor: 0.8 },
  { id: 'icl_06', descripcion: 'Ropa de oficina estándar (traje ligero + camisa + corbata + calcetines + zapatos)', valor: 1.0 },
  { id: 'icl_07', descripcion: 'Ropa de trabajo pesada (overol + camiseta + calcetines + botas)', valor: 1.2 },
  { id: 'icl_08', descripcion: 'Ropa de invierno ligera (suéter + camisa + pantalón + ropa interior + calcetines + zapatos)', valor: 1.5 },
  { id: 'icl_09', descripcion: 'Ropa de invierno estándar (abrigo ligero + suéter + camisa + pantalón grueso + ropa interior + calcetines gruesos + zapatos)', valor: 2.0 },
  { id: 'icl_10', descripcion: 'Ropa de invierno pesada (abrigo grueso + forro polar + pantalón térmico + ropa interior + calcetines gruesos + botas)', valor: 2.5 },
  { id: 'icl_11', descripcion: 'Ropa para frío extremo (parka + pantalón acolchado + forro polar + guantes + gorro + botas térmicas)', valor: 3.5 },
  { id: 'icl_12', descripcion: 'Traje polar completo (mono térmico + capas intermedias + parka + guantes gruesos + gorro + botas)', valor: 4.5 },
  { id: 'icl_13', descripcion: 'Traje para ambiente ártico (capas múltiples + parka expedición + pantalón térmico + guantes de piel + botas especiales)', valor: 6.0 },
];

export const CATALOGO_TASA_METABOLICA = [
  { id: 'tm_01', descripcion: 'Descanso (sentado)', valor: 65 },
  { id: 'tm_02', descripcion: 'Descanso (de pie)', valor: 70 },
  { id: 'tm_03', descripcion: 'Trabajo ligero (manos / brazos)', valor: 80 },
  { id: 'tm_04', descripcion: 'Trabajo manual ligero (caminar lento)', valor: 100 },
  { id: 'tm_05', descripcion: 'Trabajo moderado (brazos / piernas)', valor: 130 },
  { id: 'tm_06', descripcion: 'Trabajo moderado (caminar rápido)', valor: 160 },
  { id: 'tm_07', descripcion: 'Trabajo pesado (brazos / tronco)', valor: 200 },
  { id: 'tm_08', descripcion: 'Trabajo muy pesado (cargar peso)', valor: 250 },
  { id: 'tm_09', descripcion: 'Trabajo extremo (cargas pesadas / rampas)', valor: 300 },
  { id: 'tm_10', descripcion: 'Trabajo máximo (cargas muy pesadas)', valor: 400 },
];

@Injectable()
export class MonitoreoEstresTermicoFrioService {
  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  obtenerCatalogos() {
    return {
      iclRopa: CATALOGO_ICL_ROPA,
      tasaMetabolica: CATALOGO_TASA_METABOLICA,
    };
  }

  async generarCodigoEvaluacion(proyectoId: string): Promise<{ codigoCadena: string }> {
    const [proy] = await this.db
      .select({ codigo: proyectos.codigo })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const codigoProy = (proy.codigo ?? 'SM').replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase();
    const anio = new Date().getFullYear();
    const prefijo = `SM-ETF-${codigoProy}-`;
    const existentes = await this.db
      .select({ codigo: fichasMonitoreo.codigoCadena })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.proyectoId, proyectoId));

    const nums = existentes
      .map((r) => r.codigo)
      .filter((c): c is string => !!c && c.startsWith(prefijo) && c.endsWith(`-${anio}`))
      .map((c) => {
        const partes = c.replace(prefijo, '').split('-');
        return parseInt(partes[0], 10);
      })
      .filter((n) => !Number.isNaN(n));

    const siguiente = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return { codigoCadena: `${prefijo}${String(siguiente).padStart(3, '0')}-${anio}` };
  }

  async obtenerPrefill(proyectoId: string, dni?: string) {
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
      .where(eq(agentesMonitoreo.nombre, AGENTE_ET_FRIO))
      .limit(1);
    if (!agente) throw new NotFoundException('Agente Estrés Térmico por Frío no configurado');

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
        .where(eq(personal.dni, dni.trim()))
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

    const { codigoCadena } = await this.generarCodigoEvaluacion(proyectoId);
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
      codigoCadena,
      trabajador,
      catalogos: this.obtenerCatalogos(),
      datosPorDefecto: {
        condicionesAtmosfericas: '',
        lugarActividad: '',
        condicionTecho: null,
        calefaccionTipo: '',
        calefaccionFrecuencia: '',
        descripcionPrenda: '',
        iclId: null,
        partesNoCubiertas: '',
        prendaExteriorExterior: null,
        actividadesRealizadas: '',
        mediciones: [],
        observaciones: '',
        tasaMetabolicaId: null,
      },
    };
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

    if (!row) throw new BadRequestException('Equipo no encontrado o inactivo.');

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
      throw new BadRequestException('La hora de fin debe ser posterior a la de inicio.');
    }
  }

  private validarFirmas(dto: GuardarFichaEstresTermicoFrioDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
      throw new BadRequestException('DNI y nombre del trabajador son obligatorios.');
    }
  }

  async guardar(dto: GuardarFichaEstresTermicoFrioDto, usuarioId?: string | null) {
    await validarTrabajadorEvaluadoSiPresente(this.db, {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId,
      dniEvaluado: dto.dniEvaluado,
      fechaCampo: dto.fechaCampo,
    });

    const estricto = dto.accion === 'firmas';
    if (estricto) this.validarFirmas(dto);
    else if (dto.horaInicio && dto.horaFin) this.validarHoras(dto.horaInicio, dto.horaFin);

    if (dto.equipoId) await this.validarEquipo(dto.equipoId);
    if (dto.equipoId2) await this.validarEquipo(dto.equipoId2);

    let codigoCadena =
      dto.codigoCadena?.trim() ||
      (await this.generarCodigoEvaluacion(dto.proyectoId)).codigoCadena;
    if (codigoCadena.length > 30) {
      codigoCadena = (await this.generarCodigoEvaluacion(dto.proyectoId)).codigoCadena;
    }

    const datosAgente = { ...dto.datosAgente, empresa: EMPRESA_DEFAULT };

    const valoresBase = {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId ?? null,
      vinculacionTipo: 'trabajador' as const,
      datosAgente,
      agenteId: dto.agenteId,
      fechaCampo: dto.fechaCampo,
      horaInicio: dto.horaInicio,
      horaFin: dto.horaFin,
      dniEvaluado: dto.dniEvaluado ?? null,
      nombreEvaluado: (dto.nombreEvaluado ?? '').trim() || null,
      puestoEvaluado: dto.puestoEvaluado ?? null,
      areaEvaluado: dto.areaEvaluado ?? null,
      puntoMonitoreo: dto.puntoMonitoreo ?? null,
      valorMin: null,
      valorMax: null,
      valorPico: null,
      valorTwa: null,
      unidad: '°C',
      limitePermisible: null,
      superaLimite: false,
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
      await this.db.update(fichasMonitoreo).set({ ...valoresBase, equipoId: dto.equipoId! }).where(eq(fichasMonitoreo.id, fichaId));
    } else {
      if (!dto.equipoId) {
        throw new BadRequestException('Debe registrar al menos el equipo 1 para crear la ficha.');
      }
      const [nueva] = await this.db
        .insert(fichasMonitoreo)
        .values({
          ...valoresBase,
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
