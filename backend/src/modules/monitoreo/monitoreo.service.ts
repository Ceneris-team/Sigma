import { evaluarAprobacionLmp } from '../lmp/lmp.evaluacion';
import {
  fichaConFormularioDisenado,
  nombreAgenteDeFicha,
} from '../agentes/definicion-ficha.sql';
import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  UnprocessableEntityException,
  forwardRef,
} from '@nestjs/common';
import {
  eq,
  desc,
  asc,
  and,
  ilike,
  getTableColumns,
  inArray,
  isNull,
  isNotNull,
  or,
  notLike,
  ne,
  sql,
} from 'drizzle-orm';
import * as ExcelJS from 'exceljs';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { join } from 'path';
import { existsSync, unlinkSync } from 'fs';

import * as schema from '../../db/schema';
import {
  cadenasCustodia,
  fichaArchivosEquipo,
  fichaFirmas,
  fichaFotos,
  fichasMonitoreo,
  historialFicha,
  informes,
  informeVersiones,
} from '../../db/schema/monitoreo';
import {
  agentesMonitoreo,
  presetsFicha,
  programas,
  proyectos,
  proyectoPersonal,
  sedesMineras,
} from '../../db/schema/proyectos';
import {
  MOTOR_EXCEL_PLANTILLA,
  presetDeProyecto,
} from '../../common/preset-programa';
import {
  codigoProgramaEfectivo,
  esProgramaDeLaPeticion,
  filtroPrograma,
  programaActual,
  proyectoDelPrograma,
} from '../../common/programa-contexto';
import {
  certificadosCalibracion,
  equipos,
  tiposEquipo,
  proyectoEquipos,
} from '../../db/schema/equipos';
import { personal, roles, usuarios } from '../../db/schema/auth';
import { personalSap } from '../../db/schema/personal';
import { DB } from '../../db/tokens';
import { CrearFichaDto } from './dto/crear-ficha.dto';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import { FirmasPendienteDto, GuardarFirmasDto } from './dto/guardar-firmas.dto';
import { ActualizarCamposGenericosFichaDto } from './dto/actualizar-campos-genericos-ficha.dto';
import {
  guardarImagenFirmaPng,
  huellaArchivoFirma,
  leerFirmaComoDataUrl,
} from './firma-image.util';
import { parsearArchivoEquipo } from './equipo-data.parser';
import { generarGraficaExposicionSvg } from './grafica-exposicion.util';
import { InformesService } from '../informes/informes.service';
import { CadenasCustodiaService } from '../cadenas-custodia/cadenas-custodia.service';
import {
  plantillaFichaCampoPorAgente,
  requiereFirmaMonitoristaEnFicha,
  ROLES_FIRMA_FICHA_CAMPO,
  type PlantillaFichaCampo,
} from '../cadenas-custodia/ficha-campo-agentes.constants';
import {
  APARTADO_1,
  APARTADO_2,
  APARTADO_3,
  APARTADO_4,
  APARTADO_5_DOMESTICO,
  APARTADO_6,
  OPCIONES_TRABAJO_DOMESTICO,
} from './psicosocial-cuestionario.constants';
import { TIPOS_LUMINARIA } from './iluminacion.constants';
import {
  camposFaltantes,
  camposObligatoriosCompletos,
  esEstadoPendiente,
  ESTADO_FICHA_BORRADOR,
  ESTADO_FICHA_PENDIENTE,
  esEstadoRecalculable,
  evaluarCamposFicha,
  esquemaDeDefinicionFicha,
  type FirmaFichaResumen,
} from './ficha-completitud.util';
import {
  normalizarDniTrabajador,
  obtenerAusenciaBloqueoEnFecha,
  validarTrabajadorEvaluadoParaFichaCampo,
} from './monitoreo-validacion-trabajador.util';
import type { TipoReferenciaAgente } from '../agentes/agentes-catalogo.constants';
import { validarFichaSegunTipoReferencia } from '../agentes/agentes-referencia.util';
import { usarInventarioDelEspacioEnCampo } from '../../common/equipos-campo';
import {
  filtroPersonalCompartidoCampo,
  proyectoDePersonalCompartido,
  usarPersonalDelEspacioEnCampo,
} from './personal-compartido-campo.util';
import { obtenerEquipoIdNoAplicaMonitoreo } from './monitoreo-equipo-no-aplica.util';
import {
  puedeAprobar,
  puedeAnular,
  puedeObservar,
} from './permisos-ficha.helper';
import { registrarEventoNotificacion } from '../notificaciones-organizacion/notificaciones.service';
import { aTexto } from './texto-agente';

/**
 * Muro por programa tomado de la RUTA (`?programa=<código del espacio>`), no del
 * usuario que consulta. Es a propósito: quien abre las pantallas de seguimiento
 * es líder, administrador u owner, y esos roles no tienen programa propio (o lo
 * omiten), así que un muro basado solo en el programa del actor los deja ver el
 * otro programa. Mismo criterio que `listarFichasPendientesRevision`.
 */
function condicionProgramaDeRuta(programaCodigo?: string) {
  const codigo = programaCodigo?.trim().toUpperCase();
  // Dentro de un demo, el código de su plantilla apunta al demo (0073).
  return codigo ? eq(programas.codigo, codigoProgramaEfectivo(codigo)) : null;
}

/**
 * Id sintético de la tarjeta que agrupa las fichas sin monitorista atribuible
 * en el grid de Borradores. No es un usuario: nunca debe usarse para consultar
 * la tabla `usuarios`. El frontend lo reconoce para pintar la tarjeta distinto
 * (ver `BorradoresPanel.tsx`).
 */
export const SIN_MONITORISTA_ID = 'sin-monitorista';

@Injectable()
export class MonitoreoService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    @Inject(forwardRef(() => InformesService))
    private readonly informesService: InformesService,
    @Inject(forwardRef(() => CadenasCustodiaService))
    private readonly cadenasCustodiaService: CadenasCustodiaService,
  ) {}

  private async sincronizarInformePdfTrasExtraccion(fichaId: string) {
    try {
      return await this.informesService.sincronizarInformePendientePorFicha(
        fichaId,
      );
    } catch {
      return { actualizado: false, motivo: 'error_sincronizacion' };
    }
  }

  /** Rechaza la carga si Device_Serial no coincide con el equipo de la ficha (trazabilidad estricta). */
  private assertSerieEquipoCoincide(
    deviceSerial: string | null,
    numeroSerieEquipo: string | null | undefined,
  ): void {
    if (!numeroSerieEquipo?.trim()) return;

    const esperado = numeroSerieEquipo.trim();
    // Equipos de prueba (convención "VB-Prueba-*"): aún no hay data real del
    // equipo que coincida exactamente, así que se omite esta validación
    // estricta solo para ellos. Cualquier otro equipo sigue exigiendo el
    // Device_Serial correcto.
    if (/^vb-prueba/i.test(esperado)) return;
    if (!deviceSerial?.trim()) {
      throw new BadRequestException(
        `El archivo no incluye Device_Serial. Debe ser "${esperado}" (equipo asignado en la ficha).`,
      );
    }
    if (deviceSerial.trim().toLowerCase() !== esperado.toLowerCase()) {
      throw new BadRequestException(
        `La serie del archivo (${deviceSerial.trim()}) no coincide con el equipo de la ficha (${esperado}). ` +
          'Corrija Device_Serial en el CSV o seleccione la ficha correcta.',
      );
    }
  }

  private esFormatoParseable(extension: string | null): boolean {
    return (
      extension === 'csv' ||
      extension === 'txt' ||
      extension === 'xlsx' ||
      extension === 'xls'
    );
  }

  /**
   * Catálogo de agentes del programa de la petición.
   *
   * Es el endpoint del que cuelgan los 14 formularios de Cerro Verde, y cada
   * uno busca el suyo COMPARANDO EL NOMBRE EXACTO contra esta lista
   * (`agentes.find((a) => a.nombre === 'Dosimetría')`). Por eso el filtro por
   * programa se aplica aquí SIEMPRE que haya contexto, también con
   * `TENANCY_ESTRICTA` apagada: desde la migración 0089 hay dos filas llamadas
   * "Dosimetría" (la de San Martín y la copia de Cerro Verde) y, si las dos
   * entraran en la lista, ese `find` se quedaría con la que Postgres devolviera
   * primero. Una ficha nueva podía acabar archivada contra el agente del otro
   * cliente.
   *
   * Sin contexto de programa (owner que todavía no ha elegido espacio) se
   * conserva el comportamiento anterior: con la bandera apagada no es momento
   * de dejar pantallas vacías, y con la bandera puesta `filtroPrograma` ya
   * falla cerrado por su cuenta.
   *
   * El orden lleva un desempate estable (`programaId`, `id`) para que, en los
   * casos en que la lista pueda traer nombres repetidos, al menos no cambie de
   * una petición a otra.
   *
   * Se devuelve también `clave`, el identificador estable de 0088: es con lo
   * que el frontend debería resolver su agente en vez de con el nombre, que es
   * una etiqueta editable.
   */
  async listarAgentes() {
    const ctx = programaActual();

    return this.db
      .select({
        id: agentesMonitoreo.id,
        nombre: agentesMonitoreo.nombre,
        clave: agentesMonitoreo.clave,
        descripcion: agentesMonitoreo.descripcion,
        metaPuntosPorDia: agentesMonitoreo.metaPuntosPorDia,
        tipoReferencia: agentesMonitoreo.tipoReferencia,
        /** HT-43: `true` = se llena en la ficha única desde su definición. */
        formularioDisenado: sql<boolean>`(${agentesMonitoreo.formularioEsquema} IS NOT NULL)`,
      })
      .from(agentesMonitoreo)
      .where(
        and(
          eq(agentesMonitoreo.activo, true),
          ctx
            ? eq(agentesMonitoreo.programaId, ctx.id)
            : filtroPrograma(agentesMonitoreo.programaId),
        ),
      )
      .orderBy(
        agentesMonitoreo.nombre,
        agentesMonitoreo.programaId,
        agentesMonitoreo.id,
      );
  }

  private async obtenerTipoReferenciaAgente(
    agenteId: string,
  ): Promise<TipoReferenciaAgente> {
    const [agente] = await this.db
      .select({ tipoReferencia: agentesMonitoreo.tipoReferencia })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, agenteId))
      .limit(1);
    if (!agente)
      throw new NotFoundException('Agente de monitoreo no encontrado');
    return agente.tipoReferencia;
  }

  async buscarEquipos(
    query?: string,
    tipoEquipoId?: string,
    proyectoId?: string,
  ) {
    const inventarioDelEspacio = usarInventarioDelEspacioEnCampo();
    const conditions = [
      eq(equipos.activo, true),

      filtroPrograma(equipos.programaId),
    ];
    if (!inventarioDelEspacio) {
      conditions.push(eq(equipos.estadoOperatividad, 'operativo'));
    }
    if (tipoEquipoId) {
      conditions.push(eq(equipos.tipoEquipoId, tipoEquipoId));
    }
    if (query?.trim()) {
      const termino = `%${query.trim()}%`;
      conditions.push(
        or(
          ilike(equipos.numeroSerie, termino),
          ilike(equipos.nombreModelo, termino),
          ilike(equipos.marca, termino),
          ilike(tiposEquipo.nombre, termino),
        )!,
      );
    }

    if (proyectoId?.trim() && !inventarioDelEspacio) {
      return (
        this.db
          .select({
            id: equipos.id,
            numeroSerie: equipos.numeroSerie,
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            tipoEquipoId: equipos.tipoEquipoId,
            tipoNombre: tiposEquipo.nombre,
            estadoCalibracion: equipos.estadoCalibracion,
            estadoOperatividad: equipos.estadoOperatividad,
            fechaProximaCalibracion: equipos.fechaProximaCalibracion,
          })
          .from(equipos)
          .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
          .innerJoin(
            proyectoEquipos,
            and(
              eq(proyectoEquipos.equipoId, equipos.id),
              eq(proyectoEquipos.proyectoId, proyectoId),
              isNull(proyectoEquipos.fechaDevolucion),
            ),
          )
          .where(and(...conditions))
          // El catálogo del proyecto se usa completo en fichas y en su caché offline.
          .orderBy(equipos.numeroSerie)
      );
    }

    const catalogo = this.db
      .select({
        id: equipos.id,
        numeroSerie: equipos.numeroSerie,
        marca: equipos.marca,
        modelo: equipos.nombreModelo,
        tipoEquipoId: equipos.tipoEquipoId,
        tipoNombre: tiposEquipo.nombre,
        estadoCalibracion: equipos.estadoCalibracion,
        estadoOperatividad: equipos.estadoOperatividad,
        fechaProximaCalibracion: equipos.fechaProximaCalibracion,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(and(...conditions))
      .orderBy(equipos.numeroSerie);
    // Todo el inventario activo de SM, sin asignación previa ni un tope de 100.
    return inventarioDelEspacio ? catalogo : catalogo.limit(100);
  }

  private validarDniTrabajador(dni: string): string {
    return normalizarDniTrabajador(dni);
  }

  /** Misma regla que fichas_monitoreo_check: hora_fin > hora_inicio (mismo día). */
  private validarHorasCampo(horaInicio: string, horaFin: string): void {
    const aMinutos = (hhmm: string): number | null => {
      const m = /^(\d{2}):(\d{2})$/.exec(hhmm?.trim() ?? '');
      if (!m) return null;
      return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    };
    const ini = aMinutos(horaInicio);
    const fin = aMinutos(horaFin);
    if (ini == null || fin == null) {
      throw new BadRequestException(
        'La hora de inicio y la hora de fin deben tener formato HH:MM',
      );
    }
    if (fin <= ini) {
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la hora de inicio. ' +
          'Revise que no estén invertidas (ej. inicio 18:50 y fin 23:50).',
      );
    }
  }

  async buscarPersonalPorPrefijo(
    q: string,
    proyectoId?: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- parámetro público de la búsqueda
    fechaCampo?: string,
  ) {
    const prefix = q.trim().replace(/\D/g, '');
    if (!prefix) {
      throw new BadRequestException('Ingrese al menos un dígito del DNI');
    }
    if (prefix.length > 8) {
      throw new BadRequestException('El DNI debe tener como máximo 8 dígitos');
    }
    if (!proyectoId?.trim()) {
      throw new BadRequestException(
        'Seleccione un proyecto para buscar trabajadores.',
      );
    }

    if (usarPersonalDelEspacioEnCampo()) {
      await proyectoDePersonalCompartido(this.db, proyectoId);
      const rows = await this.db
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
          and(
            filtroPersonalCompartidoCampo(),
            ilike(personal.dni, `${prefix}%`),
          ),
        )
        .orderBy(personal.dni)
        .limit(25);
      return rows.map((r) => ({
        ...r,
        area: resolverAreaPersonal(r.area),
        nombreCompleto: `${r.nombres} ${r.apellidos}`.trim(),
      }));
    }

    const baseWhere = and(
      eq(personal.activo, true),
      ilike(personal.dni, `${prefix}%`),
    );

    const rows = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .innerJoin(
        proyectoPersonal,
        and(
          eq(proyectoPersonal.personalId, personal.id),
          eq(proyectoPersonal.proyectoId, proyectoId),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .where(baseWhere)
      .orderBy(personal.dni)
      .limit(25);

    return rows.map((r) => ({
      ...r,
      nombreCompleto: `${r.nombres} ${r.apellidos}`.trim(),
    }));
  }

  async buscarPersonalPorDni(
    dni: string,
    proyectoId?: string,
    fechaCampo?: string,
  ) {
    const dniNorm = this.validarDniTrabajador(dni);

    if (usarPersonalDelEspacioEnCampo()) {
      const proyecto = proyectoId
        ? await proyectoDePersonalCompartido(this.db, proyectoId)
        : null;
      const [persona] = await this.db
        .select({
          id: personal.id,
          dni: personal.dni,
          nombres: personal.nombres,
          apellidos: personal.apellidos,
          cargo: personal.cargo,
          area: personal.areaNombre,
        })
        .from(personal)
        .where(and(filtroPersonalCompartidoCampo(), eq(personal.dni, dniNorm)))
        .limit(1);
      if (!persona)
        throw new NotFoundException(
          'Trabajador no encontrado o inactivo en San Martín.',
        );
      const ausencia = await obtenerAusenciaBloqueoEnFecha(
        this.db,
        persona.id,
        fechaCampo?.trim() || new Date().toISOString().slice(0, 10),
      );
      if (ausencia)
        throw new BadRequestException(
          `No se puede registrar al trabajador: tiene ${ausencia} en la fecha de campo.`,
        );
      return {
        ...persona,
        nombreCompleto: `${persona.nombres} ${persona.apellidos}`.trim(),
        puestoReal: persona.cargo,
        area: resolverAreaPersonal(persona.area),
        subArea: proyecto?.nombre ?? null,
        proyecto: proyecto
          ? `${proyecto.codigo ?? ''} - ${proyecto.nombre}`
              .replace(/^\s*-\s*/, '')
              .trim()
          : null,
        proyectoId: proyecto?.id ?? null,
        codigoEquipo: proyecto?.codigo ?? null,
      };
    }

    if (proyectoId) {
      const [row] = await this.db
        .select({
          id: personal.id,
          dni: personal.dni,
          nombres: personal.nombres,
          apellidos: personal.apellidos,
          cargo: personal.cargo,
          areaNombre: personal.areaNombre,
          proyectoId: proyectos.id,
          proyectoCodigo: proyectos.codigo,
          proyectoNombre: proyectos.nombre,
          rolEnProyecto: proyectoPersonal.rolEnProyecto,
        })
        .from(personal)
        .innerJoin(
          proyectoPersonal,
          and(
            eq(proyectoPersonal.personalId, personal.id),
            eq(proyectoPersonal.proyectoId, proyectoId),
            isNull(proyectoPersonal.fechaDesasignacion),
          ),
        )
        .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
        .where(and(eq(personal.activo, true), eq(personal.dni, dniNorm)))
        .limit(1);

      if (!row) {
        throw new NotFoundException(
          'Trabajador no encontrado o no asignado al proyecto.',
        );
      }

      const fechaRef =
        fechaCampo?.trim() || new Date().toISOString().slice(0, 10);
      const ausencia = await obtenerAusenciaBloqueoEnFecha(
        this.db,
        row.id,
        fechaRef,
      );
      if (ausencia) {
        throw new BadRequestException(
          `No se puede registrar al trabajador: tiene ${ausencia} en la fecha de campo.`,
        );
      }

      const nombreCompleto = `${row.nombres} ${row.apellidos}`.trim();
      const proyectoLabel = row.proyectoCodigo
        ? `${row.proyectoCodigo} — ${row.proyectoNombre ?? ''}`.trim()
        : (row.proyectoNombre ?? null);

      return {
        id: row.id,
        dni: row.dni,
        nombres: row.nombres,
        apellidos: row.apellidos,
        cargo: row.cargo,
        nombreCompleto,
        puestoReal: row.cargo ?? row.rolEnProyecto ?? null,
        area: resolverAreaPersonal(row.areaNombre),
        subArea: row.proyectoNombre ?? null,
        proyecto: proyectoLabel,
        proyectoId: row.proyectoId,
        codigoEquipo: row.proyectoCodigo ?? null,
      };
    }

    const rows = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        areaNombre: personal.areaNombre,
        sedeNombre: sedesMineras.nombre,
        proyectoId: proyectos.id,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
      })
      .from(personal)
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .leftJoin(
        proyectoPersonal,
        and(
          eq(proyectoPersonal.personalId, personal.id),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .leftJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(and(eq(personal.activo, true), eq(personal.dni, dniNorm)))
      .orderBy(desc(proyectoPersonal.fechaAsignacion))
      .limit(1);

    if (!rows.length)
      throw new NotFoundException('Personal no encontrado con ese DNI');
    const r = rows[0];
    const nombreCompleto = `${r.nombres} ${r.apellidos}`.trim();
    const proyectoLabel = r.proyectoCodigo
      ? `${r.proyectoCodigo} — ${r.proyectoNombre ?? ''}`.trim()
      : (r.proyectoNombre ?? null);

    return {
      id: r.id,
      dni: r.dni,
      nombres: r.nombres,
      apellidos: r.apellidos,
      cargo: r.cargo,
      nombreCompleto,
      puestoReal: r.cargo ?? r.rolEnProyecto ?? null,
      area: resolverAreaPersonal(r.areaNombre),
      subArea: r.proyectoNombre ?? null,
      proyecto: proyectoLabel,
      proyectoId: r.proyectoId ?? null,
      codigoEquipo: r.proyectoCodigo ?? null,
    };
  }

  /**
   * Lista proyectos. Con `programaCodigo` (el código del espacio) restringe a los
   * proyectos de ese programa; sin él, devuelve todos (comportamiento previo).
   * Permite que cada espacio/programa vea solo sus propios proyectos.
   */
  async listarProyectos(programaCodigo?: string) {
    const base = this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
      })
      .from(proyectos);

    if (programaCodigo?.trim()) {
      return base
        .innerJoin(programas, eq(proyectos.programaId, programas.id))
        .where(
          and(
            eq(programas.codigo, codigoProgramaEfectivo(programaCodigo)),
            eq(proyectos.activo, true),
          ),
        )
        .orderBy(proyectos.nombre);
    }

    return base
      .where(
        and(eq(proyectos.activo, true), filtroPrograma(proyectos.programaId)),
      )
      .orderBy(proyectos.nombre);
  }

  /**
   * Roster de personal para el buscador de colaborador de las fichas de campo.
   *
   * San Martín comparte el padrón activo del espacio entre todos sus proyectos,
   * sin exigir asignaciones individuales. Cerro Verde sigue la regla del motor
   * de plantilla Excel: decisión del cliente,
   * confirmada por la ingeniera Jenny tras ver el avance de esta funcionalidad —
   * "que se vaya directo a las cadenas", sin paso previo de asignación. Para CV
   * el roster es todo el personal activo de ese programa (`programaOrigenId`),
   * identificado por su código SAP; así, cualquiera importado desde el listado
   * SAP (ver PersonalSapService) queda disponible de inmediato en cualquier
   * cadena de cualquier proyecto CV.
   */
  /**
   * Personal seleccionable como trabajador evaluado en una ficha de campo.
   *
   * Fuera del padrón compartido de SM, un monitorista no se evalúa a sí mismo ni a sus compañeros de cuadrilla, así
   * que cuando quien consulta es monitorista se ocultan los monitoristas del
   * roster. Los demás roles (líder de proyecto, owner, gabinete…) sí los ven,
   * porque desde gabinete se registran fichas del propio personal de SIGMA.
   *
   * Se considera monitorista al personal cuya cuenta tiene ese rol y, como
   * respaldo mientras `usuarios.personal_id` no esté enlazado, al que trae el
   * cargo exactamente "monitorista". La comparación es exacta a propósito: hay
   * colaboradores evaluables con cargo "CONDUCTOR-MONITORISTA" u "OPERADOR
   * MONITOR" que no deben desaparecer del buscador.
   */
  async listarPersonalProyecto(
    proyectoId: string,
    rolSolicitante?: string | null,
  ) {
    if (usarPersonalDelEspacioEnCampo()) {
      await proyectoDePersonalCompartido(this.db, proyectoId);
      // El padrón activo de SM es común a sus proyectos, también para monitoristas.
      const rows = await this.db
        .select({
          id: personal.id,
          dni: personal.dni,
          nombres: personal.nombres,
          apellidos: personal.apellidos,
          cargo: personal.cargo,
          area: personal.areaNombre,
          codSap: personal.codSap,
          superintendencia: sql<string | null>`NULL`,
        })
        .from(personal)
        .where(filtroPersonalCompartidoCampo())
        .orderBy(personal.dni);
      return rows.map((r) => ({ ...r, area: resolverAreaPersonal(r.area) }));
    }
    const columnas = {
      id: personal.id,
      dni: personal.dni,
      nombres: personal.nombres,
      apellidos: personal.apellidos,
      cargo: personal.cargo,
      area: personal.areaNombre,
      codSap: personal.codSap,
      // Viaja con el roster —y no en una consulta aparte por código SAP— para
      // que la ficha de campo pueda autocompletarla sin red: el roster es de
      // los pocos GET que el modo offline cachea. Ojo que `area` no sirve para
      // esto: se llena con la gerencia, no con la superintendencia.
      superintendencia: personalSap.superintendencia,
    };

    const [proyecto] = await this.db
      .select({
        programaId: proyectos.programaId,
        motorExport: presetsFicha.motorExport,
      })
      .from(proyectos)
      .leftJoin(programas, eq(proyectos.programaId, programas.id))
      .leftJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    const ocultarMonitoristas = rolSolicitante === 'monitorista';
    const noEsMonitorista = ocultarMonitoristas
      ? sql`
          lower(btrim(coalesce(${personal.cargo}, ''))) <> 'monitorista'
          AND NOT EXISTS (
            SELECT 1 FROM ${usuarios}
            JOIN ${roles} ON ${roles.id} = ${usuarios.rolId}
            WHERE ${usuarios.personalId} = ${personal.id} AND ${roles.nombre} = 'monitorista'
          )
        `
      : undefined;

    const rows =
      proyecto?.motorExport === MOTOR_EXCEL_PLANTILLA && proyecto.programaId
        ? await this.db
            .select(columnas)
            .from(personal)
            .leftJoin(personalSap, eq(personalSap.codSap, personal.codSap))
            .where(
              and(
                eq(personal.activo, true),
                eq(personal.programaOrigenId, proyecto.programaId),
                noEsMonitorista,
              ),
            )
            .orderBy(personal.dni)
        : await this.db
            .select(columnas)
            .from(personal)
            .leftJoin(personalSap, eq(personalSap.codSap, personal.codSap))
            .innerJoin(
              proyectoPersonal,
              and(
                eq(proyectoPersonal.personalId, personal.id),
                eq(proyectoPersonal.proyectoId, proyectoId),
                isNull(proyectoPersonal.fechaDesasignacion),
              ),
            )
            .where(and(eq(personal.activo, true), noEsMonitorista))
            .orderBy(personal.dni);

    return rows.map((r) => ({ ...r, area: resolverAreaPersonal(r.area) }));
  }

  async crearFicha(dto: CrearFichaDto, usuarioId?: string | null) {
    const datosAgente = dto.datosAgente ?? {};
    const tipoReferencia = await this.obtenerTipoReferenciaAgente(dto.agenteId);

    this.validarHorasCampo(dto.horaInicio, dto.horaFin);

    const vinculacion = validarFichaSegunTipoReferencia(dto, tipoReferencia);
    let personalIdEvaluado = dto.personalId ?? null;
    if (vinculacion === 'trabajador') {
      const validado = await validarTrabajadorEvaluadoParaFichaCampo(this.db, {
        proyectoId: dto.proyectoId,
        personalId: dto.personalId,
        dniEvaluado: dto.dniEvaluado,
        fechaCampo: dto.fechaCampo,
      });
      personalIdEvaluado = validado.personalId;
    }

    const lmpFromDatos = datosAgente['lmp'] ?? datosAgente['limitePermisible'];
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

    const equipoId =
      dto.equipoId ?? (await obtenerEquipoIdNoAplicaMonitoreo(this.db));

    const [ficha] = await this.db
      .insert(fichasMonitoreo)
      .values({
        proyectoId: dto.proyectoId,
        personalId: personalIdEvaluado,
        vinculacionTipo: vinculacion,
        datosAgente,
        equipoId,
        agenteId: dto.agenteId,
        fechaCampo: dto.fechaCampo,
        horaInicio: dto.horaInicio,
        horaFin: dto.horaFin,
        dniEvaluado: dto.dniEvaluado ?? null,
        nombreEvaluado:
          dto.nombreEvaluado?.trim() || dto.puntoMonitoreo?.trim() || null,
        puestoEvaluado: dto.puestoEvaluado ?? null,
        areaEvaluado: dto.areaEvaluado ?? null,
        valorMin: dto.valorMin?.toString() ?? null,
        valorMax: dto.valorMax?.toString() ?? null,
        valorPico: dto.valorPico?.toString() ?? null,
        valorTwa: dto.valorTwa?.toString() ?? null,
        unidad:
          dto.unidad?.trim() ||
          aTexto(datosAgente['unidad'] ?? '').trim() ||
          '—',
        limitePermisible:
          limiteNum != null && !Number.isNaN(limiteNum)
            ? String(limiteNum)
            : null,
        superaLimite,
        puntoMonitoreo: dto.puntoMonitoreo ?? null,
        pendienteOffline: dto.pendienteOffline ?? false,
        notasCampo: dto.notasCampo ?? null,
        creadoPor: usuarioId ?? null,
        estado: 'borrador',
      })
      .returning();

    return ficha;
  }

  async exportarFichasExcel(proyectoId?: string) {
    // ExcelJS y la identidad del documento procesan el libro entero en memoria.
    const maxFichas = 5000;
    const conditions = [proyectoDelPrograma(fichasMonitoreo.proyectoId)];
    if (proyectoId) conditions.push(eq(fichasMonitoreo.proyectoId, proyectoId));

    const rows = await this.db
      .select({
        id: fichasMonitoreo.id,
        codigoCadena: fichasMonitoreo.codigoCadena,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        puestoEvaluado: fichasMonitoreo.puestoEvaluado,
        areaEvaluado: fichasMonitoreo.areaEvaluado,
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        vinculacionTipo: fichasMonitoreo.vinculacionTipo,
        datosAgente: fichasMonitoreo.datosAgente,
        valorMin: fichasMonitoreo.valorMin,
        valorMax: fichasMonitoreo.valorMax,
        valorPico: fichasMonitoreo.valorPico,
        valorTwa: fichasMonitoreo.valorTwa,
        unidad: fichasMonitoreo.unidad,
        limitePermisible: fichasMonitoreo.limitePermisible,
        superaLimite: fichasMonitoreo.superaLimite,
        estado: fichasMonitoreo.estado,
        agenteNombre: nombreAgenteDeFicha,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        numeroSerie: equipos.numeroSerie,
        equipoMarca: equipos.marca,
        equipoModelo: equipos.nombreModelo,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(
        asc(proyectos.nombre),
        asc(sql`COALESCE(${fichasMonitoreo.areaEvaluado}, '')`),
        desc(fichasMonitoreo.fechaCampo),
        asc(agentesMonitoreo.nombre),
        asc(fichasMonitoreo.createdAt),
        asc(fichasMonitoreo.id),
      )
      .limit(maxFichas + 1);

    if (rows.length > maxFichas) {
      throw new BadRequestException(
        `La selección supera el máximo de ${maxFichas} fichas por Excel. No se generó un archivo parcial.`,
      );
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Fichas de campo');

    sheet.columns = [
      { header: 'N°', key: 'seq', width: 6 },
      { header: 'Fecha', key: 'fechaCampo', width: 12 },
      { header: 'Agente', key: 'agente', width: 22 },
      { header: 'Proyecto', key: 'proyecto', width: 28 },
      { header: 'Serie equipo', key: 'serie', width: 16 },
      { header: 'DNI', key: 'dni', width: 10 },
      { header: 'Evaluado / Punto', key: 'evaluado', width: 28 },
      { header: 'Puesto', key: 'puesto', width: 18 },
      { header: 'Área', key: 'area', width: 18 },
      { header: 'Punto monitoreo', key: 'punto', width: 22 },
      { header: 'Hora inicio', key: 'horaInicio', width: 10 },
      { header: 'Hora fin', key: 'horaFin', width: 10 },
      { header: 'Horario trabajo', key: 'horarioTrabajo', width: 16 },
      { header: 'Cód. evaluación', key: 'codigoEvaluacion', width: 16 },
      { header: 'Agente evaluado', key: 'agenteEvaluado', width: 14 },
      { header: 'Flujo evaluación', key: 'flujoEvaluacion', width: 14 },
      { header: 'Tiempo exposición', key: 'tiempoExposicion', width: 14 },
      { header: 'Cassettes', key: 'cassettes', width: 36 },
      { header: 'Tareas monitoreo', key: 'tareasMonitoreo', width: 48 },
      { header: 'Mayor generación (N°)', key: 'mayorGeneracion', width: 18 },
      { header: 'Serie calibrador', key: 'serieCalibrador', width: 16 },
      { header: 'Fuente exposición', key: 'fuenteExposicion', width: 36 },
      { header: 'Medidas control', key: 'medidasControl', width: 36 },
      { header: 'LMP', key: 'lmp', width: 10 },
      { header: 'Mín', key: 'min', width: 10 },
      { header: 'Máx', key: 'max', width: 10 },
      { header: 'Pico', key: 'pico', width: 10 },
      { header: 'TWA', key: 'twa', width: 10 },
      { header: 'Unidad', key: 'unidad', width: 10 },
      { header: 'Supera LMP', key: 'supera', width: 12 },
      { header: 'Tarea / Ubicación', key: 'extra', width: 40 },
      { header: 'Zona evaluada', key: 'zonaEvaluada', width: 28 },
      { header: 'Muestras biológicos', key: 'muestrasBiologicos', width: 48 },
      {
        header: 'Muestras biológicos aire',
        key: 'muestrasBiologicosAire',
        width: 48,
      },
      { header: 'Ventilación', key: 'ventilacion', width: 36 },
      { header: 'Descripción ambiente', key: 'descripcionAmbiente', width: 36 },
      { header: 'Desinfección', key: 'detallesDesinfeccion', width: 36 },
      { header: 'Hora inicio mon.', key: 'horaMonitoreoInicio', width: 12 },
      { header: 'Hora fin mon.', key: 'horaMonitoreoFin', width: 12 },
      { header: 'Agentes medidos', key: 'filasAgentesGases', width: 40 },
      { header: 'Material evaluado', key: 'materialCompuesto', width: 28 },
      { header: 'Frecuencia uso', key: 'frecuenciaTiempoUso', width: 18 },
      { header: 'Ubicación monitoreo', key: 'ubicacionMonitoreo', width: 24 },
      {
        header: 'Tareas en monitoreo',
        key: 'descripcionTareasMonitoreo',
        width: 36,
      },
      {
        header: 'Duración/frec. tarea',
        key: 'duracionFrecuenciaTarea',
        width: 20,
      },
      {
        header: 'Actividades puesto',
        key: 'descripcionActividadesPuesto',
        width: 36,
      },
      { header: 'Área/zona trabajo', key: 'descripcionAreaZona', width: 36 },
      { header: 'Aclimatado', key: 'aclimatado', width: 12 },
      { header: 'Actividades ET', key: 'actividadesEt', width: 40 },
      { header: 'Med. zona labor', key: 'medicionesLaborEt', width: 48 },
      { header: 'Med. zona descanso', key: 'medicionesDescansoEt', width: 48 },
      {
        header: 'Factores disergonómicos',
        key: 'factoresDisergonomicos',
        width: 56,
      },
      { header: 'Tareas puesto (FD)', key: 'tareasPuestoFd', width: 40 },
      {
        header: 'Posturas forzadas (FD)',
        key: 'posturasForzadasFd',
        width: 36,
      },
      {
        header: 'Tareas repetitivas (FD)',
        key: 'tareasRepetitivasFd',
        width: 40,
      },
      {
        header: 'Manipulación carga (FD)',
        key: 'manipulacionCargaFd',
        width: 40,
      },
      {
        header: 'Mobiliario/herramientas (FD)',
        key: 'mobiliarioFd',
        width: 36,
      },
      { header: 'Tareas puesto (PS)', key: 'tareasPuestoPs', width: 40 },
      { header: 'Apartado 1 (PS)', key: 'apartado1Ps', width: 40 },
      { header: 'Apartado 2 (PS)', key: 'apartado2Ps', width: 40 },
      { header: 'Apartado 3 (PS)', key: 'apartado3Ps', width: 40 },
      { header: 'Apartado 4 (PS)', key: 'apartado4Ps', width: 40 },
      {
        header: 'Trabajo doméstico (PS)',
        key: 'trabajoDomesticoPs',
        width: 28,
      },
      { header: 'Apartado 5 (PS)', key: 'apartado5Ps', width: 40 },
      { header: 'Apartado 6 (PS)', key: 'apartado6Ps', width: 40 },
      { header: 'Cambios puesto (PS)', key: 'cambiosPuestoPs', width: 32 },
      {
        header: 'Observaciones cuest. (PS)',
        key: 'observacionesPs',
        width: 32,
      },
      { header: 'Resultados iluminación (IL)', key: 'resultadosIl', width: 48 },
      { header: 'Puestos área (IL)', key: 'puestosAreaIl', width: 40 },
      { header: 'Tipos luminaria (IL)', key: 'tiposLuminariaIl', width: 40 },
      { header: 'Ambiente/zona (IL)', key: 'ambienteIl', width: 40 },
      { header: 'Gráfico ref. (IL)', key: 'graficoIl', width: 32 },
      { header: 'Mediciones UVA (UV)', key: 'medicionesUv', width: 40 },
      { header: 'Ambiente (UV)', key: 'ambienteUv', width: 36 },
      { header: 'Exposición (UV)', key: 'exposicionUv', width: 40 },
      { header: 'Protección (UV)', key: 'proteccionUv', width: 36 },
      { header: 'Estado', key: 'estado', width: 12 },
    ];

    let seq = 0;
    for (const r of rows) {
      seq += 1;
      const datos = (r.datosAgente ?? {}) as Record<string, unknown>;
      const extraParts = [
        datos['descripcionTarea'],
        datos['ubicacion'],
        datos['fuenteRuido'],
        datos['fuenteMaquina'],
      ]
        .filter(Boolean)
        .map(String);

      const cassettesRaw = datos['cassettes'];
      const cassettesTexto = Array.isArray(cassettesRaw)
        ? cassettesRaw
            .map((c) => {
              const row = c as Record<string, unknown>;
              const cod = aTexto(row['codigo'] ?? '').trim();
              const hi = aTexto(row['horaInicio'] ?? '').slice(0, 5);
              const hf = aTexto(row['horaFin'] ?? '').slice(0, 5);
              if (!cod && !hi && !hf) return '';
              return [cod, hi && hf ? `${hi}-${hf}` : hi || hf]
                .filter(Boolean)
                .join(' ');
            })
            .filter(Boolean)
            .join(' | ')
        : aTexto(datos['codigoCassette'] ?? '');

      const tareasRaw = datos['tareasMonitoreo'];
      const tareasTexto = Array.isArray(tareasRaw)
        ? tareasRaw
            .map((t) => {
              const row = t as Record<string, unknown>;
              const n = row['numero'] ?? '';
              const hora = row['hora'] ?? '';
              const desc = row['descripcion'] ?? '';
              const ub = row['ubicacion'] ?? '';
              return `${aTexto(n)}. ${aTexto(hora)} ${aTexto(desc)}${ub ? ` (${aTexto(ub)})` : ''}`.trim();
            })
            .join(' | ')
        : '';

      const mayorGen = Array.isArray(tareasRaw)
        ? ((
            tareasRaw.find(
              (t) => (t as Record<string, unknown>)['esMayorGeneracion'],
            ) as Record<string, unknown> | undefined
          )?.['numero'] ?? '')
        : '';

      const horarioTrabajo =
        aTexto(datos['horarioTrabajo'] ?? '').trim() ||
        (r.horaInicio && r.horaFin ? `${r.horaInicio} - ${r.horaFin}` : '—');

      const plantilla = plantillaFichaCampoPorAgente(r.agenteNombre ?? '');
      const sinMedicionesCampo =
        plantilla === 'agentes_quimicos' ||
        plantilla === 'humos_metalicos' ||
        plantilla === 'biologicos' ||
        plantilla === 'factores_disergonomicos' ||
        plantilla === 'factores_psicosociales' ||
        plantilla === 'iluminacion' ||
        plantilla === 'radiacion_uv';

      const formatMedicionesEt = (zonaRaw: unknown): string => {
        const z = (zonaRaw ?? {}) as Record<string, unknown>;
        const partes: string[] = [];
        for (const pos of ['dePie', 'sentado'] as const) {
          const block = (z[pos] ?? {}) as Record<string, unknown>;
          for (const alt of ['cabeza', 'abdomen', 'tobillos'] as const) {
            const m = (block[alt] ?? {}) as Record<string, unknown>;
            const tg = aTexto(m['tg'] ?? '').trim();
            if (!tg) continue;
            partes.push(
              `${pos}/${alt}: TG ${tg} TBH ${aTexto(m['tbh'] ?? '—')} TA ${aTexto(m['ta'] ?? '—')} HR ${aTexto(m['humedad'] ?? '—')} V ${aTexto(m['viento'] ?? '—')}`,
            );
          }
        }
        return partes.join(' | ');
      };

      const factoresFdRaw = datos['factoresRiesgo'] as
        | Record<string, string>
        | undefined;
      const factoresDisergonomicosTexto = factoresFdRaw
        ? Object.entries(factoresFdRaw)
            .filter(([, v]) => v === 'si' || v === 'no')
            .map(([k, v]) => `${k}: ${v === 'si' ? 'Sí' : 'No'}`)
            .join(' | ')
        : '';

      const tareasFdRaw = datos['tareasPuesto'];
      const tareasPuestoFdTexto = Array.isArray(tareasFdRaw)
        ? tareasFdRaw
            .map((t) => {
              const row = t as Record<string, unknown>;
              const desc = aTexto(row['descripcion'] ?? '').trim();
              if (!desc) return '';
              return `${aTexto(row['item'] ?? '')}: ${desc} (${aTexto(row['duracion'] ?? '')})`.trim();
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const posturasFdRaw = datos['posturasForzadas'];
      const posturasForzadasFdTexto = Array.isArray(posturasFdRaw)
        ? posturasFdRaw
            .map((p) => {
              const row = p as Record<string, unknown>;
              const obs = aTexto(row['observacion'] ?? '').trim();
              if (!obs) return '';
              return `${obs} (${aTexto(row['tiempo'] ?? '')})`.trim();
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const repFd = (datos['tareasRepetitivas'] ?? {}) as Record<
        string,
        Record<string, string>
      >;
      const tareasRepetitivasFdTexto = Object.entries(repFd)
        .flatMap(([grupo, vals]) =>
          Object.entries(vals ?? {})
            .filter(([, v]) => String(v).trim())
            .map(([k, v]) => `${grupo}/${k}: ${v}`),
        )
        .join(' | ');

      const manipFd = (datos['manipulacionCarga'] ?? {}) as Record<
        string,
        string
      >;
      const manipulacionCargaFdTexto = Object.entries(manipFd)
        .filter(([, v]) => String(v).trim())
        .map(([k, v]) => `${k}: ${v}`)
        .join(' | ');

      const mobFdRaw = datos['mobiliarioHerramientas'];
      const mobiliarioFdTexto = Array.isArray(mobFdRaw)
        ? mobFdRaw
            .map((m) => {
              const row = m as Record<string, unknown>;
              const desc = aTexto(row['descripcion'] ?? '').trim();
              if (!desc) return '';
              return `${aTexto(row['numero'] ?? '')}: ${desc}`;
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const formatRespuestasPs = (
        bloque: unknown,
        preguntas: Array<{ id: string; texto: string }>,
      ): string => {
        const obj = (bloque ?? {}) as Record<string, string>;
        return preguntas
          .map((p) => {
            const v = obj[p.id];
            if (!v) return '';
            return `${p.id}: ${v}`;
          })
          .filter(Boolean)
          .join(' | ');
      };

      const tareasPsRaw = datos['tareasPuesto'];
      const tareasPuestoPsTexto = Array.isArray(tareasPsRaw)
        ? tareasPsRaw
            .map((t) => {
              const row = t as Record<string, unknown>;
              const desc = aTexto(row['descripcion'] ?? '').trim();
              if (!desc) return '';
              const pct = row['duracionPct'] ?? row['duracion'] ?? '';
              return `${aTexto(row['item'] ?? '')}: ${desc} (${aTexto(pct)}%)`.trim();
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const trabajoDomKey = datos['apartado5TrabajoDomestico'] as
        | string
        | undefined;
      const trabajoDomesticoPsTexto =
        OPCIONES_TRABAJO_DOMESTICO.find((o) => o.key === trabajoDomKey)
          ?.label ??
        trabajoDomKey ??
        '';

      const resultadosIlRaw = datos['resultados'];
      const resultadosIlTexto = Array.isArray(resultadosIlRaw)
        ? resultadosIlRaw
            .map((r) => {
              const row = r as Record<string, unknown>;
              const pt = aTexto(row['puntoReferencial'] ?? '').trim();
              if (!pt && !row['max'] && !row['min']) return '';
              return `${aTexto(row['numero'])}: max ${aTexto(row['max'] ?? '—')} min ${aTexto(row['min'] ?? '—')} avg ${aTexto(row['avg'] ?? '—')} @ ${pt}`;
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const puestosIlRaw = datos['puestosArea'];
      const puestosAreaIlTexto = Array.isArray(puestosIlRaw)
        ? puestosIlRaw
            .map((p) => {
              const row = p as Record<string, unknown>;
              const puesto = aTexto(row['puesto'] ?? '').trim();
              if (!puesto) return '';
              return `${puesto}: ${aTexto(row['actividades'] ?? '')}`;
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const tiposIlRaw = datos['tiposLuminaria'];
      const tiposLuminariaIlTexto = Array.isArray(tiposIlRaw)
        ? tiposIlRaw
            .map((t) => {
              const row = t as Record<string, unknown>;
              if (!row['seleccionado']) return '';
              const label =
                TIPOS_LUMINARIA.find((x) => x.key === row['key'])?.label ??
                row['key'];
              return `${aTexto(label)} (cant ${aTexto(row['cantidad'] ?? '—')})`;
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const ambIl = (datos['descripcionAmbiente'] ?? {}) as Record<
        string,
        string
      >;
      const ambienteIlTexto = [
        ambIl['pared'] ? `pared: ${ambIl['pared']}` : '',
        ambIl['ventana'] ? `ventana: ${ambIl['ventana']}` : '',
        ambIl['puerta'] ? `puerta: ${ambIl['puerta']}` : '',
        ambIl['observaciones'] ? `obs: ${ambIl['observaciones']}` : '',
      ]
        .filter(Boolean)
        .join(' | ');

      const actividadesEtRaw = datos['actividades'];
      const actividadesEtTexto = Array.isArray(actividadesEtRaw)
        ? actividadesEtRaw
            .map((a) => {
              const row = a as Record<string, unknown>;
              return `${aTexto(row['numero'])}. ${aTexto(row['descripcion'] ?? '')} (${aTexto(row['ubicacion'] ?? '')}) ${aTexto(row['tiempo'] ?? '')}`.trim();
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const filasGasesRaw = datos['filasAgentes'];
      const filasAgentesGasesTexto = Array.isArray(filasGasesRaw)
        ? filasGasesRaw
            .map((f) => {
              const row = f as Record<string, unknown>;
              const ag = aTexto(row['agenteEvaluado'] ?? '').trim();
              const res = aTexto(row['resultado'] ?? '').trim();
              if (!ag && !res) return '';
              return `${ag}: ${res}`.trim();
            })
            .filter(Boolean)
            .join(' | ')
        : '';

      const muestrasBioRaw = datos['muestras'];
      const muestrasBiologicosTexto = Array.isArray(muestrasBioRaw)
        ? muestrasBioRaw
            .map((m) => {
              const row = m as Record<string, unknown>;
              const n = aTexto(row['numero'] ?? '').padStart(2, '0');
              const cant = row['cantidad'] ?? '';
              const hora = row['hora'] ?? '';
              const tipo = row['tipoMuestreo'] ?? '';
              const cod = row['codigoMuestra'] ?? '';
              const agentes: string[] = [];
              if (row['eColi']) agentes.push('E.Coli');
              if (row['salmonella']) agentes.push('Salmonella');
              const ag = agentes.length ? ` [${agentes.join(', ')}]` : '';
              return `${n}: cant ${aTexto(cant)} ${aTexto(hora)} ${aTexto(tipo)} ${aTexto(cod)}${ag}`.trim();
            })
            .filter((s) => s.replace(/^0\d: cant\s*---/, '').length > 4)
            .join(' | ')
        : '';

      const muestrasBioAireRaw = datos['muestrasAire'];
      const muestrasBiologicosAireTexto = Array.isArray(muestrasBioAireRaw)
        ? muestrasBioAireRaw
            .map((m) => {
              const row = m as Record<string, unknown>;
              const n = aTexto(row['numero'] ?? '').padStart(2, '0');
              const cant = row['cantidad'] ?? '';
              const hora = row['hora'] ?? '';
              const tipo = row['tipoMuestreo'] ?? '';
              const cod = row['codigoMuestra'] ?? '';
              const agentes: string[] = [];
              if (row['mohos']) agentes.push('Mohos');
              if (row['levaduras']) agentes.push('Levaduras');
              if (row['aerobiosMesofilos']) agentes.push('Aerobios Mesófilos');
              const ag = agentes.length ? ` [${agentes.join(', ')}]` : '';
              return `${n}: cant ${aTexto(cant)} ${aTexto(hora)} ${aTexto(tipo)} ${aTexto(cod)}${ag}`.trim();
            })
            .filter((s) => s.replace(/^0\d: cant\s*---/, '').length > 4)
            .join(' | ')
        : '';

      sheet.addRow({
        seq,
        fechaCampo: r.fechaCampo,
        agente: r.agenteNombre,
        proyecto: r.proyectoCodigo
          ? `${r.proyectoCodigo} — ${r.proyectoNombre}`
          : r.proyectoNombre,
        serie: r.numeroSerie,
        dni: r.dniEvaluado ?? '—',
        evaluado: r.nombreEvaluado ?? '—',
        puesto: r.puestoEvaluado ?? '—',
        area: r.areaEvaluado ?? '—',
        punto: r.puntoMonitoreo ?? '—',
        horaInicio: r.horaInicio,
        horaFin: r.horaFin,
        horarioTrabajo,
        codigoEvaluacion: r.codigoCadena ?? '—',
        agenteEvaluado: aTexto(
          datos['agenteEvaluadoCorto'] ?? r.agenteNombre ?? '—',
        ),
        flujoEvaluacion: aTexto(
          datos['flujoEvaluacion'] ?? datos['flujoMuestreo'] ?? '—',
        ),
        tiempoExposicion: aTexto(datos['tiempoExposicion'] ?? '—'),
        cassettes: cassettesTexto || '—',
        tareasMonitoreo: tareasTexto || '—',
        mayorGeneracion: mayorGen ? aTexto(mayorGen).padStart(2, '0') : '—',
        serieCalibrador: aTexto(datos['serieCalibrador'] ?? '—'),
        fuenteExposicion: aTexto(datos['fuenteExposicion'] ?? '—'),
        medidasControl: aTexto(
          datos['medidasControl'] ?? datos['observaciones'] ?? '—',
        ),
        lmp: r.limitePermisible ?? datos['lmp'] ?? '—',
        min: sinMedicionesCampo ? '' : (r.valorMin ?? '—'),
        max: sinMedicionesCampo ? '' : (r.valorMax ?? '—'),
        pico: sinMedicionesCampo ? '' : (r.valorPico ?? '—'),
        twa: sinMedicionesCampo ? '' : (r.valorTwa ?? '—'),
        unidad: r.unidad,
        supera: r.superaLimite ? 'Sí' : 'No',
        extra: extraParts.length ? extraParts.join(' | ') : '—',
        zonaEvaluada: aTexto(datos['zonaEvaluada'] ?? r.puntoMonitoreo ?? '—'),
        muestrasBiologicos: muestrasBiologicosTexto || '—',
        muestrasBiologicosAire: muestrasBiologicosAireTexto || '—',
        ventilacion: aTexto(datos['ventilacion'] ?? '—'),
        descripcionAmbiente: aTexto(datos['descripcionAmbiente'] ?? '—'),
        detallesDesinfeccion: aTexto(datos['detallesDesinfeccion'] ?? '—'),
        horaMonitoreoInicio: aTexto(datos['horaMonitoreoInicio'] ?? '—').slice(
          0,
          5,
        ),
        horaMonitoreoFin: aTexto(datos['horaMonitoreoFin'] ?? '—').slice(0, 5),
        filasAgentesGases: filasAgentesGasesTexto || '—',
        materialCompuesto: aTexto(datos['materialCompuesto'] ?? '—'),
        frecuenciaTiempoUso: aTexto(datos['frecuenciaTiempoUso'] ?? '—'),
        ubicacionMonitoreo: aTexto(
          datos['ubicacionMonitoreo'] ?? datos['ubicacion'] ?? '—',
        ),
        descripcionTareasMonitoreo: aTexto(
          datos['descripcionTareasMonitoreo'] ?? '—',
        ),
        duracionFrecuenciaTarea: aTexto(
          datos['duracionFrecuenciaTarea'] ?? '—',
        ),
        descripcionActividadesPuesto: aTexto(
          datos['descripcionActividadesPuesto'] ?? '—',
        ),
        descripcionAreaZona: aTexto(datos['descripcionAreaZona'] ?? '—'),
        aclimatado:
          datos['aclimatado'] === false
            ? 'No'
            : datos['aclimatado'] === true
              ? 'Sí'
              : '—',
        actividadesEt: actividadesEtTexto || '—',
        medicionesLaborEt: formatMedicionesEt(datos['medicionesLabor']) || '—',
        medicionesDescansoEt:
          formatMedicionesEt(datos['medicionesDescanso']) || '—',
        factoresDisergonomicos: factoresDisergonomicosTexto || '—',
        tareasPuestoFd: tareasPuestoFdTexto || '—',
        posturasForzadasFd: posturasForzadasFdTexto || '—',
        tareasRepetitivasFd: tareasRepetitivasFdTexto || '—',
        manipulacionCargaFd: manipulacionCargaFdTexto || '—',
        mobiliarioFd: mobiliarioFdTexto || '—',
        tareasPuestoPs: tareasPuestoPsTexto || '—',
        apartado1Ps: formatRespuestasPs(datos['apartado1'], APARTADO_1) || '—',
        apartado2Ps: formatRespuestasPs(datos['apartado2'], APARTADO_2) || '—',
        apartado3Ps: formatRespuestasPs(datos['apartado3'], APARTADO_3) || '—',
        apartado4Ps: formatRespuestasPs(datos['apartado4'], APARTADO_4) || '—',
        trabajoDomesticoPs: trabajoDomesticoPsTexto || '—',
        apartado5Ps:
          formatRespuestasPs(datos['apartado5'], APARTADO_5_DOMESTICO) || '—',
        apartado6Ps: formatRespuestasPs(datos['apartado6'], APARTADO_6) || '—',
        cambiosPuestoPs: aTexto(datos['cambiosPuesto'] ?? '').trim() || '—',
        observacionesPs:
          aTexto(datos['observacionesCuestionario'] ?? '').trim() || '—',
        resultadosIl: resultadosIlTexto || '—',
        puestosAreaIl: puestosAreaIlTexto || '—',
        tiposLuminariaIl: tiposLuminariaIlTexto || '—',
        ambienteIl: ambienteIlTexto || '—',
        graficoIl:
          typeof datos['graficoReferencialUrl'] === 'string' &&
          datos['graficoReferencialUrl']
            ? 'Dibujo registrado'
            : '—',
        medicionesUv: (() => {
          const m = (datos['medicionesUva'] ?? {}) as Record<string, string>;
          const parts = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'promedio']
            .map((k) => (m[k] ? `${k}:${m[k]}` : ''))
            .filter(Boolean);
          return parts.length ? parts.join(' | ') : '—';
        })(),
        ambienteUv: (() => {
          const a = (datos['descripcionAmbiente'] ?? {}) as Record<
            string,
            string
          >;
          return (
            [
              a['ubicacion'] ? `ubic: ${a['ubicacion']}` : '',
              a['superficie'] ? `sup: ${a['superficie']}` : '',
              a['nubosidad'] ? `nub: ${a['nubosidad']}` : '',
            ]
              .filter(Boolean)
              .join(' | ') || '—'
          );
        })(),
        exposicionUv: (() => {
          const e = (datos['exposicion'] ?? {}) as Record<string, string>;
          return (
            [
              e['tareas'] ? `tareas: ${e['tareas']}` : '',
              e['partesExpuestas'] ? `partes: ${e['partesExpuestas']}` : '',
              e['zonaDescanso'] ? `descanso: ${e['zonaDescanso']}` : '',
              e['zonaIngesta'] ? `ingesta: ${e['zonaIngesta']}` : '',
            ]
              .filter(Boolean)
              .join(' | ') || '—'
          );
        })(),
        proteccionUv: (() => {
          const p = (datos['medidasProteccion'] ?? {}) as Record<
            string,
            string
          >;
          return (
            [
              p['filtroSolar'] ? `filtro: ${p['filtroSolar']}` : '',
              p['prendas'] ? `prendas: ${p['prendas']}` : '',
            ]
              .filter(Boolean)
              .join(' | ') || '—'
          );
        })(),
        estado: r.estado,
      });
    }

    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF185FA5' },
    };

    const buffer = await workbook.xlsx.writeBuffer();
    const fecha = new Date().toISOString().slice(0, 10);
    const filename = proyectoId
      ? `fichas-campo-proyecto-${fecha}.xlsx`
      : `fichas-campo-todos-proyectos-${fecha}.xlsx`;
    return {
      buffer,
      filename,
      count: rows.length,
    };
  }

  async listarFichas(proyectoId?: string) {
    const base = this.db
      .select({
        ...getTableColumns(fichasMonitoreo),
        numeroSerie: equipos.numeroSerie,
      })
      .from(fichasMonitoreo)
      .leftJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id));

    const isla = proyectoDelPrograma(fichasMonitoreo.proyectoId);
    if (proyectoId) {
      return base
        .where(and(eq(fichasMonitoreo.proyectoId, proyectoId), isla))
        .orderBy(desc(fichasMonitoreo.createdAt))
        .limit(100);
    }

    return base.where(isla).orderBy(desc(fichasMonitoreo.createdAt)).limit(100);
  }

  async resumenFichas() {
    const vigentes = and(
      ne(fichasMonitoreo.estado, 'anulado'),
      proyectoDelPrograma(fichasMonitoreo.proyectoId),
    );
    const cantidad = sql<number>`count(*)::int`;

    const [porEstado, porAgente, porFecha] = await Promise.all([
      this.db
        .select({ estado: fichasMonitoreo.estado, cantidad })
        .from(fichasMonitoreo)
        .where(vigentes)
        .groupBy(fichasMonitoreo.estado),
      this.db
        .select({ agente: agentesMonitoreo.nombre, cantidad })
        .from(fichasMonitoreo)
        .innerJoin(
          agentesMonitoreo,
          eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
        )
        .where(vigentes)
        .groupBy(agentesMonitoreo.nombre)
        .orderBy(desc(cantidad), asc(agentesMonitoreo.nombre)),
      this.db
        .select({ fecha: fichasMonitoreo.fechaCampo, cantidad })
        .from(fichasMonitoreo)
        .where(vigentes)
        .groupBy(fichasMonitoreo.fechaCampo)
        .orderBy(asc(fichasMonitoreo.fechaCampo)),
    ]);

    return { porEstado, porAgente, porFecha };
  }

  /** Incluye 'observado' además de 'borrador': una ficha devuelta por el revisor
   *  vuelve a esta misma bandeja para que el monitorista la corrija y reenvíe. */
  /** Cada monitorista ve solo sus propios borradores; administrador y
   *  lider_proyecto ven los de todos (supervisión del avance del equipo). */
  async listarBorradores(
    proyectoId?: string,
    agenteId?: string,
    usuarioId?: string | null,
    rolNombre?: string,
    programaCodigo?: string,
  ) {
    const condiciones = [
      inArray(fichasMonitoreo.estado, ['borrador', 'observado']),
    ];
    const muroPrograma = condicionProgramaDeRuta(programaCodigo);
    if (muroPrograma) condiciones.push(muroPrograma);
    condiciones.push(proyectoDelPrograma(fichasMonitoreo.proyectoId));
    if (proyectoId)
      condiciones.push(eq(fichasMonitoreo.proyectoId, proyectoId));
    if (agenteId) condiciones.push(eq(fichasMonitoreo.agenteId, agenteId));
    if (
      usuarioId &&
      !['administrador', 'lider_proyecto'].includes(rolNombre ?? '')
    ) {
      // Un borrador es privado: solo lo ve quien lo está llenando (campo u
      // oficina, en San Martín o Cerro Verde). Antes (2026-08-05) se compartía
      // entre todos los monitoristas de CV; el cliente pidió revertirlo
      // (2026-08-10) — ahora cada quien guarda su propio avance y solo lo
      // entrega a la cola de oficina explícitamente con "Pasar a revisión"
      // (ver `listarPendientesOficina`, estado `pendiente_oficina`).
      condiciones.push(eq(fichasMonitoreo.creadoPor, usuarioId));
    }

    const fichas = await this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        agenteId: fichasMonitoreo.agenteId,
        estado: fichasMonitoreo.estado,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        puestoEvaluado: fichasMonitoreo.puestoEvaluado,
        areaEvaluado: fichasMonitoreo.areaEvaluado,
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        codigoCadena: fichasMonitoreo.codigoCadena,
        updatedAt: fichasMonitoreo.updatedAt,
        agenteNombre: nombreAgenteDeFicha,
        formularioDisenado: fichaConFormularioDisenado,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        creadoPor: fichasMonitoreo.creadoPor,
        nombreMonitorista: sql<
          string | null
        >`trim(${usuarios.nombres} || ' ' || ${usuarios.apellidos})`,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(programas, eq(proyectos.programaId, programas.id))
      .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
      .where(and(...condiciones))
      .orderBy(desc(fichasMonitoreo.updatedAt))
      .limit(200);

    const idsObservados = fichas
      .filter((f) => f.estado === 'observado')
      .map((f) => f.id);
    const motivoPorFicha = new Map<string, string>();
    if (idsObservados.length > 0) {
      const historialObservado = await this.db
        .select({
          fichaId: historialFicha.fichaId,
          comentario: historialFicha.comentario,
          fecha: historialFicha.fecha,
        })
        .from(historialFicha)
        .where(
          and(
            inArray(historialFicha.fichaId, idsObservados),
            eq(historialFicha.accion, 'observada'),
          ),
        )
        .orderBy(desc(historialFicha.fecha));
      for (const h of historialObservado) {
        if (!motivoPorFicha.has(h.fichaId) && h.comentario) {
          motivoPorFicha.set(h.fichaId, h.comentario);
        }
      }
    }

    return fichas.map((f) => ({
      ...f,
      ultimaObservacion: motivoPorFicha.get(f.id) ?? null,
    }));
  }

  /**
   * Cola compartida de "Por completar": cadenas que un monitorista de campo
   * ya entregó con "Pasar a revisión" (estado `pendiente_oficina`). Cualquier
   * monitorista del programa puede verlas y tomarlas — no hay un rol fijo "de
   * oficina" en el sistema, es organizativo (ver HANDOFF 2026-08-10). Solo el
   * motor excel_plantilla usa este flujo campo→oficina; en los demás programas
   * la lista sale vacía.
   */
  async listarPendientesOficina(proyectoId?: string, agenteId?: string) {
    const condiciones = [
      eq(fichasMonitoreo.estado, 'pendiente_oficina'),
      esProgramaDeLaPeticion(programas.id),
    ];
    if (proyectoId)
      condiciones.push(eq(fichasMonitoreo.proyectoId, proyectoId));
    if (agenteId) condiciones.push(eq(fichasMonitoreo.agenteId, agenteId));

    return this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        agenteId: fichasMonitoreo.agenteId,
        estado: fichasMonitoreo.estado,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        puestoEvaluado: fichasMonitoreo.puestoEvaluado,
        areaEvaluado: fichasMonitoreo.areaEvaluado,
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        codigoCadena: fichasMonitoreo.codigoCadena,
        updatedAt: fichasMonitoreo.updatedAt,
        agenteNombre: nombreAgenteDeFicha,
        formularioDisenado: fichaConFormularioDisenado,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        creadoPor: fichasMonitoreo.creadoPor,
        // Quien la creó = el monitorista de campo que la inició.
        nombreMonitorista: sql<
          string | null
        >`trim(${usuarios.nombres} || ' ' || ${usuarios.apellidos})`,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(programas, eq(proyectos.programaId, programas.id))
      .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
      .where(and(...condiciones))
      .orderBy(desc(fichasMonitoreo.updatedAt))
      .limit(200);
  }

  /** Fichas que ya salieron de Borradores (todo estado distinto de `borrador`),
   *  usadas para el conteo de "enviadas a informes" por monitorista. */
  async listarFichasEnviadasAInformes(
    proyectoId?: string,
    agenteId?: string,
    usuarioId?: string | null,
    rolNombre?: string,
    programaCodigo?: string,
  ) {
    const condiciones = [ne(fichasMonitoreo.estado, ESTADO_FICHA_BORRADOR)];
    const muroPrograma = condicionProgramaDeRuta(programaCodigo);
    if (muroPrograma) condiciones.push(muroPrograma);
    condiciones.push(proyectoDelPrograma(fichasMonitoreo.proyectoId));
    if (proyectoId)
      condiciones.push(eq(fichasMonitoreo.proyectoId, proyectoId));
    if (agenteId) condiciones.push(eq(fichasMonitoreo.agenteId, agenteId));
    if (
      usuarioId &&
      !['administrador', 'lider_proyecto', 'owner'].includes(rolNombre ?? '')
    ) {
      condiciones.push(eq(fichasMonitoreo.creadoPor, usuarioId));
    }

    const fichas = await this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        agenteId: fichasMonitoreo.agenteId,
        estado: fichasMonitoreo.estado,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        puestoEvaluado: fichasMonitoreo.puestoEvaluado,
        areaEvaluado: fichasMonitoreo.areaEvaluado,
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        codigoCadena: fichasMonitoreo.codigoCadena,
        updatedAt: fichasMonitoreo.updatedAt,
        agenteNombre: nombreAgenteDeFicha,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        creadoPor: fichasMonitoreo.creadoPor,
        nombreMonitorista: sql<
          string | null
        >`trim(${usuarios.nombres} || ' ' || ${usuarios.apellidos})`,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(programas, eq(proyectos.programaId, programas.id))
      .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
      .where(and(...condiciones))
      .orderBy(desc(fichasMonitoreo.updatedAt))
      .limit(200);

    return fichas;
  }

  /** Bandeja de "Observadas": para el monitorista devuelve solo sus fichas;
   *  para administrador y lider_proyecto devuelve las fichas de TODOS los
   *  monitoristas de su ámbito (el frontend las agrupa en tarjetas por
   *  monitorista con badge de conteo). Ver también
   *  {@link listarMonitoristasConObservadas}. */
  async listarFichasObservadas(
    usuarioId?: string | null,
    rolNombre?: string,
    proyectoId?: string,
    programaCodigo?: string,
  ) {
    const condiciones = [eq(fichasMonitoreo.estado, 'observado')];
    const muroPrograma = condicionProgramaDeRuta(programaCodigo);
    if (muroPrograma) condiciones.push(muroPrograma);
    condiciones.push(proyectoDelPrograma(fichasMonitoreo.proyectoId));
    if (proyectoId)
      condiciones.push(eq(fichasMonitoreo.proyectoId, proyectoId));
    if (
      usuarioId &&
      !['administrador', 'lider_proyecto', 'owner'].includes(rolNombre ?? '')
    ) {
      condiciones.push(eq(fichasMonitoreo.creadoPor, usuarioId));
    }

    const fichas = await this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        agenteId: fichasMonitoreo.agenteId,
        estado: fichasMonitoreo.estado,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        puestoEvaluado: fichasMonitoreo.puestoEvaluado,
        areaEvaluado: fichasMonitoreo.areaEvaluado,
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        codigoCadena: fichasMonitoreo.codigoCadena,
        updatedAt: fichasMonitoreo.updatedAt,
        agenteNombre: nombreAgenteDeFicha,
        formularioDisenado: fichaConFormularioDisenado,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        creadoPor: fichasMonitoreo.creadoPor,
        nombreMonitorista: sql<
          string | null
        >`trim(${usuarios.nombres} || ' ' || ${usuarios.apellidos})`,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(programas, eq(proyectos.programaId, programas.id))
      .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
      .where(and(...condiciones))
      .orderBy(desc(fichasMonitoreo.updatedAt))
      .limit(200);

    if (fichas.length === 0) return [];

    // Última observación (comentario + fecha + revisor) por ficha.
    const ids = fichas.map((f) => f.id);
    const historial = await this.db
      .select({
        fichaId: historialFicha.fichaId,
        comentario: historialFicha.comentario,
        fecha: historialFicha.fecha,
        revisorNombre: sql<
          string | null
        >`trim(${usuarios.nombres} || ' ' || ${usuarios.apellidos})`,
      })
      .from(historialFicha)
      .leftJoin(usuarios, eq(historialFicha.usuarioId, usuarios.id))
      .where(
        and(
          inArray(historialFicha.fichaId, ids),
          eq(historialFicha.accion, 'observada'),
        ),
      )
      .orderBy(desc(historialFicha.fecha));

    const obsPorFicha = new Map<
      string,
      { comentario: string | null; fecha: string; revisorNombre: string | null }
    >();
    for (const h of historial) {
      if (!obsPorFicha.has(h.fichaId)) {
        obsPorFicha.set(h.fichaId, {
          comentario: h.comentario,
          fecha: h.fecha,
          revisorNombre: h.revisorNombre,
        });
      }
    }

    return fichas.map((f) => {
      const obs = obsPorFicha.get(f.id);
      // "Editada tras observación": el monitorista ya tocó la ficha, pero aún no
      // la reenvió (sigue en estado `observado`). El líder ve una etiqueta para
      // priorizar su revisión sobre las que ni siquiera se han abierto.
      const editadaTrasObservacion = !!(
        obs?.fecha &&
        f.updatedAt &&
        new Date(f.updatedAt).getTime() > new Date(obs.fecha).getTime()
      );
      return {
        ...f,
        ultimaObservacion: obs?.comentario ?? null,
        observadaEn: obs?.fecha ?? null,
        revisorNombre: obs?.revisorNombre ?? null,
        editadaTrasObservacion,
      };
    });
  }

  /** Id del programa por código. `null` si no llega código o no existe,
   *  y en ese caso el muro por programa simplemente no se aplica. */
  private async _idProgramaPorCodigo(codigo?: string): Promise<string | null> {
    const buscado = codigo?.trim() ? codigoProgramaEfectivo(codigo) : null;
    if (!buscado) return null;
    const [fila] = await this.db
      .select({ id: programas.id })
      .from(programas)
      .where(eq(programas.codigo, buscado))
      .limit(1);
    return fila?.id ?? null;
  }

  /** Grid de "Borradores" del líder: por cada monitorista de su ámbito devuelve
   *  el conteo de borradores/observados sin reenviar y las fichas mismas. Se
   *  listan todos los monitoristas con asignación activa aunque no tengan
   *  borradores. Estructura idéntica a {@link listarMonitoristasConObservadas}
   *  para que el frontend reutilice el mismo grid. */
  async listarMonitoristasConBorradores(
    usuarioId?: string | null,
    rolNombre?: string,
    proyectoId?: string,
    programaCodigo?: string,
  ) {
    if (
      !['administrador', 'lider_proyecto', 'owner'].includes(rolNombre ?? '')
    ) {
      throw new ForbiddenException(
        'Solo la líder de proyecto, administrador u owner pueden ver este grid.',
      );
    }

    const scopeProyectoIds = proyectoId ? [proyectoId] : null;
    // Muro por programa: el grid de San Martín no lista monitoristas de Cerro
    // Verde ni al revés. Se resuelve el id una sola vez y se aplica a las tres
    // fuentes de monitoristas (asignados, por rol y huérfanos).
    const programaIdMuro = await this._idProgramaPorCodigo(programaCodigo);
    const monitoristasRows = await this.db
      .selectDistinct({
        personalId: personal.id,
        usuarioId: usuarios.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
      })
      .from(proyectoPersonal)
      .innerJoin(personal, eq(proyectoPersonal.personalId, personal.id))
      .leftJoin(usuarios, eq(usuarios.personalId, personal.id))
      .where(
        and(
          isNull(proyectoPersonal.fechaDesasignacion),
          ilike(proyectoPersonal.rolEnProyecto, '%monitorista%'),
          scopeProyectoIds
            ? eq(proyectoPersonal.proyectoId, scopeProyectoIds[0])
            : sql`true`,
          programaIdMuro ? eq(usuarios.programaId, programaIdMuro) : sql`true`,
        ),
      )
      .orderBy(personal.apellidos, personal.nombres);

    const monitoristasPorRol = await this.db
      .selectDistinct({
        usuarioId: usuarios.id,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(
        and(
          eq(roles.nombre, 'monitorista'),
          programaIdMuro ? eq(usuarios.programaId, programaIdMuro) : sql`true`,
        ),
      );

    // Traer todos los borradores (sin filtro de usuario) invocando el listado
    // como líder para que no se acote a `creadoPor`.
    const fichas = await this.listarBorradores(
      proyectoId,
      undefined,
      usuarioId,
      'lider_proyecto',
      programaCodigo,
    );
    const fichasEnviadas = await this.listarFichasEnviadasAInformes(
      proyectoId,
      undefined,
      usuarioId,
      'lider_proyecto',
      programaCodigo,
    );

    const fichasPorUsuario = new Map<string, typeof fichas>();
    for (const f of fichas) {
      if (!f.creadoPor) continue;
      const arr = fichasPorUsuario.get(f.creadoPor) ?? [];
      arr.push(f);
      fichasPorUsuario.set(f.creadoPor, arr);
    }

    const enviadasPorUsuario = new Map<string, typeof fichasEnviadas>();
    for (const f of fichasEnviadas) {
      if (!f.creadoPor) continue;
      const arr = enviadasPorUsuario.get(f.creadoPor) ?? [];
      arr.push(f);
      enviadasPorUsuario.set(f.creadoPor, arr);
    }

    const enGrid = new Set<string>();
    const monitoristas: Array<{
      usuarioId: string;
      personalId: string | null;
      nombreCompleto: string;
      nombres: string | null;
      apellidos: string | null;
      dni: string | null;
      totalBorradores: number;
      totalObservados: number;
      totalEnviadas: number;
      fichas: typeof fichas;
      fichasEnviadas: typeof fichasEnviadas;
    }> = [];

    const armarFila = (
      usuarioIdMon: string,
      personalId: string | null,
      nombres: string | null,
      apellidos: string | null,
      dni: string | null,
      fallbackNombre?: string | null,
    ) => {
      const fichasMon = fichasPorUsuario.get(usuarioIdMon) ?? [];
      const enviadasMon = enviadasPorUsuario.get(usuarioIdMon) ?? [];
      const nombreCompleto =
        `${apellidos ?? ''}, ${nombres ?? ''}`.replace(/^,\s*/, '').trim() ||
        (fallbackNombre ?? 'Monitorista');
      monitoristas.push({
        usuarioId: usuarioIdMon,
        personalId,
        nombreCompleto,
        nombres,
        apellidos,
        dni,
        totalBorradores: fichasMon.filter((f) => f.estado === 'borrador')
          .length,
        totalObservados: fichasMon.filter((f) => f.estado === 'observado')
          .length,
        totalEnviadas: enviadasMon.length,
        fichas: fichasMon,
        fichasEnviadas: enviadasMon,
      });
    };

    for (const m of monitoristasRows) {
      if (!m.usuarioId || enGrid.has(m.usuarioId)) continue;
      enGrid.add(m.usuarioId);
      armarFila(m.usuarioId, m.personalId, m.nombres, m.apellidos, m.dni);
    }

    for (const m of monitoristasPorRol) {
      if (enGrid.has(m.usuarioId)) continue;
      enGrid.add(m.usuarioId);
      armarFila(m.usuarioId, null, m.nombres, m.apellidos, null);
    }

    // Huérfanos: creadores con borradores o fichas enviadas que no calzaron con
    // ninguna fuente, filtrando estrictamente a los que tengan rol "monitorista".
    const huerfanos = new Map<string, typeof fichas>();
    for (const f of fichas) {
      if (
        f.creadoPor &&
        !enGrid.has(f.creadoPor) &&
        !huerfanos.has(f.creadoPor)
      ) {
        huerfanos.set(f.creadoPor, fichasPorUsuario.get(f.creadoPor) ?? []);
      }
    }
    for (const f of fichasEnviadas) {
      if (
        f.creadoPor &&
        !enGrid.has(f.creadoPor) &&
        !huerfanos.has(f.creadoPor)
      ) {
        huerfanos.set(f.creadoPor, []);
      }
    }
    if (huerfanos.size > 0) {
      const rolesHuerfanos = await this.db
        .select({ usuarioId: usuarios.id })
        .from(usuarios)
        .innerJoin(roles, eq(usuarios.rolId, roles.id))
        .where(
          and(
            eq(roles.nombre, 'monitorista'),
            inArray(usuarios.id, [...huerfanos.keys()]),
            programaIdMuro
              ? eq(usuarios.programaId, programaIdMuro)
              : sql`true`,
          ),
        );
      const idsMonitoristas = new Set(rolesHuerfanos.map((r) => r.usuarioId));
      for (const uid of [...huerfanos.keys()]) {
        if (!idsMonitoristas.has(uid)) huerfanos.delete(uid);
      }
    }
    for (const [uid, fichasMon] of huerfanos) {
      enGrid.add(uid);
      const fallback =
        fichasMon[0]?.nombreMonitorista ??
        enviadasPorUsuario.get(uid)?.[0]?.nombreMonitorista ??
        null;
      armarFila(uid, null, null, null, null, fallback);
    }

    // Bolsa "Sin monitorista asignado": toda ficha del programa que no quedó en
    // ninguna tarjeta — `creadoPor` null (fichas guardadas por endpoints que no
    // exigían auth) o creador descartado por rol/programa. Sin esto la ficha
    // sumaba al KPI sin aparecer en el grid: el líder veía "3 borradores" con
    // todos los monitoristas en "Sin borradores" y no podía abrirlas ni
    // borrarlas. Agrupándolas aquí el KPI cuadra por construcción.
    const sinDuenio = (f: { creadoPor: string | null }) =>
      !f.creadoPor || !enGrid.has(f.creadoPor);
    const fichasSinDuenio = fichas.filter(sinDuenio);
    const enviadasSinDuenio = fichasEnviadas.filter(sinDuenio);
    if (fichasSinDuenio.length > 0 || enviadasSinDuenio.length > 0) {
      monitoristas.push({
        usuarioId: SIN_MONITORISTA_ID,
        personalId: null,
        nombreCompleto: 'Sin monitorista asignado',
        nombres: null,
        apellidos: null,
        dni: null,
        totalBorradores: fichasSinDuenio.filter((f) => f.estado === 'borrador')
          .length,
        totalObservados: fichasSinDuenio.filter((f) => f.estado === 'observado')
          .length,
        totalEnviadas: enviadasSinDuenio.length,
        fichas: fichasSinDuenio,
        fichasEnviadas: enviadasSinDuenio,
      });
    }

    monitoristas.sort((a, b) => {
      const totalA = a.totalBorradores + a.totalObservados;
      const totalB = b.totalBorradores + b.totalObservados;
      if ((totalB > 0 ? 1 : 0) !== (totalA > 0 ? 1 : 0)) {
        return (totalB > 0 ? 1 : 0) - (totalA > 0 ? 1 : 0);
      }
      if (totalB !== totalA) return totalB - totalA;
      return a.nombreCompleto.localeCompare(b.nombreCompleto);
    });

    return {
      // La bolsa de huérfanas es una tarjeta más en el grid, pero no es una
      // persona: no debe inflar el conteo de monitoristas del equipo.
      totalMonitoristas: monitoristas.filter(
        (m) => m.usuarioId !== SIN_MONITORISTA_ID,
      ).length,
      totalBorradores: fichas.filter((f) => f.estado === 'borrador').length,
      totalObservados: fichas.filter((f) => f.estado === 'observado').length,
      totalEnviadas: fichasEnviadas.length,
      monitoristas,
    };
  }

  /** Grid de "Observadas" del líder: por cada monitorista de su ámbito devuelve
   *  el conteo de fichas observadas pendientes (0 = "Al día") y las fichas ya
   *  editadas tras la observación (para priorizar la revisión). Se listan
   *  todos los monitoristas con al menos una asignación activa a un proyecto
   *  del ámbito, aunque no tengan observadas hoy. */
  async listarMonitoristasConObservadas(
    usuarioId?: string | null,
    rolNombre?: string,
    proyectoId?: string,
    programaCodigo?: string,
  ) {
    if (
      !['administrador', 'lider_proyecto', 'owner'].includes(rolNombre ?? '')
    ) {
      throw new ForbiddenException(
        'Solo la líder de proyecto, administrador u owner pueden ver este grid.',
      );
    }

    // 1a. Monitoristas asignados (activos) a proyectos del ámbito via proyecto_personal.
    const scopeProyectoIds = proyectoId ? [proyectoId] : null;
    // Muro por programa: el grid de San Martín no lista monitoristas de Cerro
    // Verde ni al revés. Se resuelve el id una sola vez y se aplica a las tres
    // fuentes de monitoristas (asignados, por rol y huérfanos).
    const programaIdMuro = await this._idProgramaPorCodigo(programaCodigo);
    const monitoristasRows = await this.db
      .selectDistinct({
        personalId: personal.id,
        usuarioId: usuarios.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
      })
      .from(proyectoPersonal)
      .innerJoin(personal, eq(proyectoPersonal.personalId, personal.id))
      .leftJoin(usuarios, eq(usuarios.personalId, personal.id))
      .where(
        and(
          isNull(proyectoPersonal.fechaDesasignacion),
          ilike(proyectoPersonal.rolEnProyecto, '%monitorista%'),
          scopeProyectoIds
            ? eq(proyectoPersonal.proyectoId, scopeProyectoIds[0])
            : sql`true`,
          programaIdMuro ? eq(usuarios.programaId, programaIdMuro) : sql`true`,
        ),
      )
      .orderBy(personal.apellidos, personal.nombres);

    // 1b. Usuarios con rol "monitorista" (cubre monitoristas sin registro en
    //     personal/proyecto_personal, p. ej. usuarios creados solo en la tabla usuarios).
    const monitoristasPorRol = await this.db
      .selectDistinct({
        usuarioId: usuarios.id,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(
        and(
          eq(roles.nombre, 'monitorista'),
          programaIdMuro ? eq(usuarios.programaId, programaIdMuro) : sql`true`,
        ),
      );

    // 2. Fichas observadas de esos monitoristas (ámbito filtrado).
    const fichas = await this.listarFichasObservadas(
      usuarioId,
      rolNombre,
      proyectoId,
      programaCodigo,
    );

    const fichasPorUsuario = new Map<string, typeof fichas>();
    for (const f of fichas) {
      if (!f.creadoPor) continue;
      const arr = fichasPorUsuario.get(f.creadoPor) ?? [];
      arr.push(f);
      fichasPorUsuario.set(f.creadoPor, arr);
    }

    // 3. Ensamblar filas del grid combinando ambas fuentes.
    const enGrid = new Set<string>();
    const monitoristas: Array<{
      usuarioId: string;
      personalId: string | null;
      nombreCompleto: string;
      nombres: string | null;
      apellidos: string | null;
      dni: string | null;
      totalObservadas: number;
      editadas: number;
      fichas: typeof fichas;
    }> = [];

    for (const m of monitoristasRows) {
      if (!m.usuarioId || enGrid.has(m.usuarioId)) continue;
      enGrid.add(m.usuarioId);
      const fichasMon = fichasPorUsuario.get(m.usuarioId) ?? [];
      monitoristas.push({
        usuarioId: m.usuarioId,
        personalId: m.personalId,
        nombreCompleto: `${m.apellidos ?? ''}, ${m.nombres ?? ''}`
          .replace(/^,\s*/, '')
          .trim(),
        nombres: m.nombres,
        apellidos: m.apellidos,
        dni: m.dni,
        totalObservadas: fichasMon.length,
        editadas: fichasMon.filter((f) => f.editadaTrasObservacion).length,
        fichas: fichasMon,
      });
    }

    for (const m of monitoristasPorRol) {
      if (enGrid.has(m.usuarioId)) continue;
      enGrid.add(m.usuarioId);
      const fichasMon = fichasPorUsuario.get(m.usuarioId) ?? [];
      monitoristas.push({
        usuarioId: m.usuarioId,
        personalId: null,
        nombreCompleto: `${m.apellidos ?? ''}, ${m.nombres ?? ''}`
          .replace(/^,\s*/, '')
          .trim(),
        nombres: m.nombres,
        apellidos: m.apellidos,
        dni: null,
        totalObservadas: fichasMon.length,
        editadas: fichasMon.filter((f) => f.editadaTrasObservacion).length,
        fichas: fichasMon,
      });
    }

    // Incluir también monitoristas con observadas que NO están en ninguna fuente.
    const huerfanos = new Map<string, typeof fichas>();
    for (const f of fichas) {
      if (f.creadoPor && !enGrid.has(f.creadoPor)) {
        const arr = huerfanos.get(f.creadoPor) ?? [];
        arr.push(f);
        huerfanos.set(f.creadoPor, arr);
      }
    }

    // Filtro estricto: un huérfano solo entra al grid si su rol es "monitorista"
    // (evita mostrar administradores/líderes que crearon una ficha de prueba).
    if (huerfanos.size > 0) {
      const rolesHuerfanos = await this.db
        .select({ usuarioId: usuarios.id })
        .from(usuarios)
        .innerJoin(roles, eq(usuarios.rolId, roles.id))
        .where(
          and(
            eq(roles.nombre, 'monitorista'),
            inArray(usuarios.id, [...huerfanos.keys()]),
            programaIdMuro
              ? eq(usuarios.programaId, programaIdMuro)
              : sql`true`,
          ),
        );
      const idsMonitoristas = new Set(rolesHuerfanos.map((r) => r.usuarioId));
      for (const uid of [...huerfanos.keys()]) {
        if (!idsMonitoristas.has(uid)) huerfanos.delete(uid);
      }
    }

    for (const [uid, fichasMon] of huerfanos) {
      monitoristas.push({
        usuarioId: uid,
        personalId: null,
        nombreCompleto: fichasMon[0]?.nombreMonitorista ?? 'Monitorista',
        nombres: null,
        apellidos: null,
        dni: null,
        totalObservadas: fichasMon.length,
        editadas: fichasMon.filter((f) => f.editadaTrasObservacion).length,
        fichas: fichasMon,
      });
    }

    // Orden: primero los que tienen observadas, luego los "Al día".
    monitoristas.sort((a, b) => {
      if ((b.totalObservadas > 0 ? 1 : 0) !== (a.totalObservadas > 0 ? 1 : 0)) {
        return (
          (b.totalObservadas > 0 ? 1 : 0) - (a.totalObservadas > 0 ? 1 : 0)
        );
      }
      if (b.totalObservadas !== a.totalObservadas)
        return b.totalObservadas - a.totalObservadas;
      return a.nombreCompleto.localeCompare(b.nombreCompleto);
    });

    return {
      totalMonitoristas: monitoristas.length,
      totalObservadas: fichas.length,
      totalEditadas: fichas.filter((f) => f.editadaTrasObservacion).length,
      monitoristas,
    };
  }

  /** Clave para unificar fichas repetidas en el selector de carga de data. */
  private claveFichaCargaData(f: {
    fechaCampo: string;
    dniEvaluado: string | null;
    equipoId: string | null;
    puntoMonitoreo: string | null;
    notasCampo: string | null;
  }): string {
    const fecha = String(f.fechaCampo).slice(0, 10);
    const escenario = f.notasCampo?.includes('valores esperados')
      ? 'ok'
      : f.notasCampo?.includes('alerta límite')
        ? 'alerta'
        : (f.puntoMonitoreo ?? '').trim().slice(0, 60);
    return `${fecha}|${f.dniEvaluado ?? ''}|${f.equipoId ?? ''}|${escenario}`;
  }

  /** Lista fichas con equipo vinculado, sin duplicados visuales (conserva la más reciente). */
  async listarFichasCargaData(proyectoId?: string) {
    const condiciones = [
      isNotNull(fichasMonitoreo.equipoId),
      or(
        isNull(fichasMonitoreo.notasCampo),
        notLike(fichasMonitoreo.notasCampo, 'Ficha demo HU%'),
      ),
      proyectoDelPrograma(fichasMonitoreo.proyectoId),
    ];
    if (proyectoId) {
      condiciones.push(eq(fichasMonitoreo.proyectoId, proyectoId));
    }

    const rows = await this.db
      .select({
        ...getTableColumns(fichasMonitoreo),
        numeroSerie: equipos.numeroSerie,
      })
      .from(fichasMonitoreo)
      .leftJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id))
      .where(and(...condiciones))
      .orderBy(desc(fichasMonitoreo.createdAt))
      .limit(200);

    const unicas = new Map<string, (typeof rows)[number]>();
    for (const f of rows) {
      const key = this.claveFichaCargaData(f);
      const prev = unicas.get(key);
      if (!prev || String(f.createdAt) > String(prev.createdAt)) {
        unicas.set(key, f);
      }
    }

    return Array.from(unicas.values()).sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  async obtenerFicha(id: string) {
    // `creadoPorNombre` es el monitorista de campo que inició la cadena — se
    // usa para fijar "Responsable de la Evaluación" en los formularios de CV
    // sin depender de lo que haya quedado guardado en `datosAgente` (que
    // podía ser editado a mano); ver `guardar()` de cada agente CV.
    const [row] = await this.db
      .select({
        ...getTableColumns(fichasMonitoreo),
        creadoPorNombre: sql<
          string | null
        >`trim(${usuarios.nombres} || ' ' || ${usuarios.apellidos})`,
      })
      .from(fichasMonitoreo)
      .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
      .where(eq(fichasMonitoreo.id, id))
      .limit(1);

    if (!row) throw new NotFoundException('Ficha no encontrada');
    return row;
  }

  /** Tablas del dominio monitoreo + equipos usadas en sustento e informe (referencia de esquema). */
  obtenerMapaTablasMonitoreo() {
    return {
      monitoreoCampo: [
        {
          tabla: 'fichas_monitoreo',
          uso: 'Ficha digital: valores Min/Max/TWA que alimentan gabinete e informe',
        },
        {
          tabla: 'ficha_archivos_equipo',
          uso: 'Archivo original del equipo + valores extraídos y gráfica',
        },
        {
          tabla: 'ficha_fotos',
          uso: 'Evidencia fotográfica de campo (incluir_informe)',
        },
        { tabla: 'ficha_firmas', uso: 'Firmas de trabajador / supervisor' },
      ],
      equipos: [
        {
          tabla: 'equipos',
          uso: 'Equipo asignado a la ficha (número de serie, estado calibración)',
        },
        {
          tabla: 'certificados_calibracion',
          uso: 'Certificado vigente del equipo (sustento ante cliente)',
        },
      ],
      informeFinal: [
        {
          tabla: 'informes',
          uso: 'Cabecera del informe técnico por proyecto (generación pendiente en app)',
        },
        { tabla: 'informe_versiones', uso: 'PDF/DOCX versionado del informe' },
      ],
      contexto: [
        { tabla: 'proyectos', uso: 'Proyecto al que pertenece la ficha' },
        {
          tabla: 'agentes_monitoreo',
          uso: 'Agente de higiene (ruido, polvo, etc.)',
        },
      ],
    };
  }

  /**
   * Sustento ante el cliente (Liliana): resultado de medición + archivo del equipo + certificado vigente.
   * Eficiencia gabinete: los valores en fichas_monitoreo son los que el informe final debe tomar (sin retranscribir).
   */
  async obtenerSustentoFicha(fichaId: string) {
    const [ficha] = await this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        equipoId: fichasMonitoreo.equipoId,
        agenteId: fichasMonitoreo.agenteId,
        fechaCampo: fichasMonitoreo.fechaCampo,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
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
        updatedAt: fichasMonitoreo.updatedAt,
        agenteNombre: nombreAgenteDeFicha,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
      })
      .from(fichasMonitoreo)
      .leftJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .leftJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [equipo] = ficha.equipoId
      ? await this.db
          .select({
            id: equipos.id,
            numeroSerie: equipos.numeroSerie,
            marca: equipos.marca,
            nombreModelo: equipos.nombreModelo,
            estadoCalibracion: equipos.estadoCalibracion,
            fechaProximaCalibracion: equipos.fechaProximaCalibracion,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const [certificadoVigente] = ficha.equipoId
      ? await this.db
          .select({
            id: certificadosCalibracion.id,
            numeroCertificado: certificadosCalibracion.numeroCertificado,
            laboratorio: certificadosCalibracion.laboratorio,
            fechaEmision: certificadosCalibracion.fechaEmision,
            fechaVencimiento: certificadosCalibracion.fechaVencimiento,
            archivoPdfUrl: certificadosCalibracion.archivoPdfUrl,
            archivoPdfNombre: certificadosCalibracion.archivoPdfNombre,
          })
          .from(certificadosCalibracion)
          .where(
            and(
              eq(certificadosCalibracion.equipoId, ficha.equipoId),
              eq(certificadosCalibracion.vigente, true),
            ),
          )
          .limit(1)
      : [];

    const archivosEquipo = await this.listarArchivosEquipo(fichaId);

    const informesProyecto = await this.db
      .select({
        id: informes.id,
        titulo: informes.titulo,
        tipoInforme: informes.tipoInforme,
        estado: informes.estado,
        versionActual: informes.versionActual,
        createdAt: informes.createdAt,
      })
      .from(informes)
      .where(eq(informes.proyectoId, ficha.proyectoId))
      .orderBy(desc(informes.createdAt))
      .limit(5);

    const [ultimaVersionInforme] = informesProyecto.length
      ? await this.db
          .select({
            informeId: informeVersiones.informeId,
            numeroVersion: informeVersiones.numeroVersion,
            archivoUrl: informeVersiones.archivoUrl,
            archivoNombre: informeVersiones.archivoNombre,
            estado: informeVersiones.estado,
          })
          .from(informeVersiones)
          .where(eq(informeVersiones.informeId, informesProyecto[0].id))
          .orderBy(desc(informeVersiones.numeroVersion))
          .limit(1)
      : [];

    const fotos = await this.listarFotosFicha(fichaId);

    const firmasCount = await this.db
      .select({ id: fichaFirmas.id })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const tieneValoresExtraidos =
      ficha.valorTwa !== null ||
      ficha.valorMax !== null ||
      archivosEquipo.some((a) => a.extraccionOk);

    return {
      mapaTablas: this.obtenerMapaTablasMonitoreo(),
      ficha,
      equipo: equipo ?? null,
      certificadoVigente: certificadoVigente ?? null,
      certificadoMensaje: certificadoVigente
        ? null
        : 'Sin certificado de calibración vigente registrado para este equipo.',
      archivosEquipo,
      resumenCliente: {
        resultadoPrincipal: ficha.valorTwa ?? ficha.valorMax,
        unidad: ficha.unidad,
        superaLimite: ficha.superaLimite,
        numeroSerieEquipo: equipo?.numeroSerie ?? null,
        certificadoNumero: certificadoVigente?.numeroCertificado ?? null,
        certificadoVigenteHasta: certificadoVigente?.fechaVencimiento ?? null,
      },
      eficienciaGabinete: {
        explicacion:
          'Al subir y procesar el archivo del equipo, el sistema copia Min/Max/TWA/pico a la ficha y regenera ' +
          'el PDF del informe técnico pendiente (con gráfica de exposición) para revisión antes de aprobar.',
        valoresAutomatizadosEnFicha: {
          valorMin: ficha.valorMin,
          valorMax: ficha.valorMax,
          valorPico: ficha.valorPico,
          valorTwa: ficha.valorTwa,
          limitePermisible: ficha.limitePermisible,
          superaLimite: ficha.superaLimite,
          unidad: ficha.unidad,
        },
        tieneValoresExtraidos,
        informesProyecto,
        ultimaVersionInforme: ultimaVersionInforme ?? null,
        informeAutomaticoDisponible: informesProyecto.length > 0,
      },
      fotos,
      conteos: {
        archivosEquipo: archivosEquipo.length,
        fotos: fotos.length,
        firmas: firmasCount.length,
      },
    };
  }

  async listarArchivosEquipo(fichaId: string) {
    return this.db
      .select({
        id: fichaArchivosEquipo.id,
        fichaId: fichaArchivosEquipo.fichaId,
        equipoId: fichaArchivosEquipo.equipoId,
        archivoUrl: fichaArchivosEquipo.archivoUrl,
        archivoNombre: fichaArchivosEquipo.archivoNombre,
        formato: fichaArchivosEquipo.formato,
        extraccionOk: fichaArchivosEquipo.extraccionOk,
        valorMinExtraido: fichaArchivosEquipo.valorMinExtraido,
        valorMaxExtraido: fichaArchivosEquipo.valorMaxExtraido,
        valorTwaExtraido: fichaArchivosEquipo.valorTwaExtraido,
        graficaUrl: fichaArchivosEquipo.graficaUrl,
        incluirGraficaInforme: fichaArchivosEquipo.incluirGraficaInforme,
        alertaLimite: fichaArchivosEquipo.alertaLimite,
        errorExtraccion: fichaArchivosEquipo.errorExtraccion,
        createdAt: fichaArchivosEquipo.createdAt,
      })
      .from(fichaArchivosEquipo)
      .where(eq(fichaArchivosEquipo.fichaId, fichaId))
      .orderBy(desc(fichaArchivosEquipo.createdAt));
  }

  async actualizarArchivoEquipo(
    fichaId: string,
    archivoId: string,
    data: { incluirGraficaInforme?: boolean },
  ) {
    const [archivo] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.id, archivoId),
          eq(fichaArchivosEquipo.fichaId, fichaId),
        ),
      )
      .limit(1);

    if (!archivo)
      throw new NotFoundException('Archivo de equipo no encontrado');

    const patch: Partial<typeof fichaArchivosEquipo.$inferInsert> = {};
    if (data.incluirGraficaInforme !== undefined) {
      patch.incluirGraficaInforme = data.incluirGraficaInforme;
    }

    // Solo un archivo por ficha puede estar marcado para el PDF a la vez:
    // evita que un gráfico antiguo (marcado en una prueba anterior) quede
    // incluido en el informe mientras el formulario ya muestra uno nuevo.
    if (patch.incluirGraficaInforme === true) {
      await this.db
        .update(fichaArchivosEquipo)
        .set({ incluirGraficaInforme: false })
        .where(
          and(
            eq(fichaArchivosEquipo.fichaId, fichaId),
            ne(fichaArchivosEquipo.id, archivoId),
          ),
        );
    }

    const [actualizado] = await this.db
      .update(fichaArchivosEquipo)
      .set(patch)
      .where(eq(fichaArchivosEquipo.id, archivoId))
      .returning({
        id: fichaArchivosEquipo.id,
        incluirGraficaInforme: fichaArchivosEquipo.incluirGraficaInforme,
      });

    return actualizado;
  }

  async vincularArchivoEquipo(
    fichaId: string,
    archivo: Express.Multer.File,
    usuarioId?: string | null,
  ) {
    const [ficha] = await this.db
      .select({
        id: fichasMonitoreo.id,
        equipoId: fichasMonitoreo.equipoId,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha) {
      throw new NotFoundException('La ficha indicada no existe');
    }

    if (!ficha.equipoId) {
      throw new BadRequestException(
        'La ficha no tiene un equipo de inventario asociado',
      );
    }

    const [equipo] = await this.db
      .select({ numeroSerie: equipos.numeroSerie })
      .from(equipos)
      .where(eq(equipos.id, ficha.equipoId))
      .limit(1);

    const extension = archivo.originalname.includes('.')
      ? (archivo.originalname.split('.').pop()?.toLowerCase() ?? null)
      : null;

    const rutaSubida =
      archivo.path ??
      join(process.cwd(), 'uploads', 'monitoreo-data', archivo.filename);

    if (this.esFormatoParseable(extension) && equipo?.numeroSerie) {
      try {
        const datos = await parsearArchivoEquipo(rutaSubida, extension);
        if (!datos.omitirValidacionSerie) {
          this.assertSerieEquipoCoincide(
            datos.deviceSerial,
            equipo.numeroSerie,
          );
        }
      } catch (err) {
        if (existsSync(rutaSubida)) {
          try {
            unlinkSync(rutaSubida);
          } catch {
            /* ignorar fallo al borrar temporal */
          }
        }
        if (
          err instanceof BadRequestException ||
          err instanceof NotFoundException
        )
          throw err;
        const msg =
          err instanceof Error ? err.message : 'No se pudo leer el archivo';
        throw new BadRequestException(msg);
      }
    }

    const [row] = await this.db
      .insert(fichaArchivosEquipo)
      .values({
        fichaId,
        equipoId: ficha.equipoId,
        archivoUrl: `/uploads/monitoreo-data/${archivo.filename}`,
        archivoNombre: archivo.originalname,
        formato: extension,
        extraccionOk: false,
        alertaLimite: false,
        subidoPor: usuarioId ?? null,
      })
      .returning({
        id: fichaArchivosEquipo.id,
        fichaId: fichaArchivosEquipo.fichaId,
        equipoId: fichaArchivosEquipo.equipoId,
        archivoUrl: fichaArchivosEquipo.archivoUrl,
        archivoNombre: fichaArchivosEquipo.archivoNombre,
        formato: fichaArchivosEquipo.formato,
        createdAt: fichaArchivosEquipo.createdAt,
      });

    if (this.esFormatoParseable(extension)) {
      try {
        return await this.procesarArchivoEquipo(fichaId, row.id);
      } catch (err) {
        if (
          err instanceof BadRequestException ||
          err instanceof NotFoundException
        )
          throw err;
        return {
          ...row,
          extraccionOk: false,
          mensaje:
            'Archivo vinculado. Use Procesar para reintentar extracción.',
        };
      }
    }

    return row;
  }

  async procesarArchivoEquipo(fichaId: string, archivoId: string) {
    const [archivoRow] = await this.db
      .select()
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.id, archivoId),
          eq(fichaArchivosEquipo.fichaId, fichaId),
        ),
      )
      .limit(1);

    if (!archivoRow) {
      throw new NotFoundException('Archivo no encontrado para esta ficha');
    }

    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    if (!ficha.equipoId) {
      throw new BadRequestException(
        'La ficha no tiene un equipo de inventario asociado',
      );
    }

    const [equipo] = await this.db
      .select({ numeroSerie: equipos.numeroSerie })
      .from(equipos)
      .where(eq(equipos.id, ficha.equipoId))
      .limit(1);

    const rutaRel = archivoRow.archivoUrl.replace(/^\//, '');
    const rutaAbs = join(process.cwd(), rutaRel);
    if (!existsSync(rutaAbs)) {
      throw new NotFoundException(
        'Archivo físico no encontrado en el servidor',
      );
    }

    try {
      const datos = await parsearArchivoEquipo(rutaAbs, archivoRow.formato);

      if (!datos.omitirValidacionSerie) {
        this.assertSerieEquipoCoincide(datos.deviceSerial, equipo?.numeroSerie);
      }

      const limite =
        datos.limitePermisible ??
        (ficha.limitePermisible ? Number(ficha.limitePermisible) : null);

      const valorComparar = datos.valorTwa ?? datos.valorMax;
      const superaLimiteTecnico =
        limite !== null && valorComparar !== null && valorComparar > limite;
      const alertaLimite = superaLimiteTecnico;

      const graficaUrl = generarGraficaExposicionSvg(
        datos.serieTemporal,
        limite,
        archivoId,
        datos.unidad,
        {
          min: datos.valorMin,
          max: datos.valorMax,
          pico: datos.valorPico,
          twa: datos.valorTwa,
        },
      );

      await this.db
        .update(fichaArchivosEquipo)
        .set({
          extraccionOk: true,
          valorMinExtraido: datos.valorMin?.toString() ?? null,
          valorMaxExtraido: datos.valorMax?.toString() ?? null,
          valorTwaExtraido: datos.valorTwa?.toString() ?? null,
          graficaUrl,
          alertaLimite,
          errorExtraccion: null,
        })
        .where(eq(fichaArchivosEquipo.id, archivoId));

      await this.db
        .update(fichasMonitoreo)
        .set({
          valorMin: datos.valorMin?.toString() ?? ficha.valorMin,
          valorMax: datos.valorMax?.toString() ?? ficha.valorMax,
          valorPico: datos.valorPico?.toString() ?? ficha.valorPico,
          valorTwa: datos.valorTwa?.toString() ?? ficha.valorTwa,
          unidad: datos.unidad || ficha.unidad,
          limitePermisible: limite?.toString() ?? ficha.limitePermisible,
          superaLimite: superaLimiteTecnico,
        })
        .where(eq(fichasMonitoreo.id, fichaId));

      const [actualizado] = await this.db
        .select({
          id: fichaArchivosEquipo.id,
          fichaId: fichaArchivosEquipo.fichaId,
          equipoId: fichaArchivosEquipo.equipoId,
          archivoUrl: fichaArchivosEquipo.archivoUrl,
          archivoNombre: fichaArchivosEquipo.archivoNombre,
          formato: fichaArchivosEquipo.formato,
          extraccionOk: fichaArchivosEquipo.extraccionOk,
          valorMinExtraido: fichaArchivosEquipo.valorMinExtraido,
          valorMaxExtraido: fichaArchivosEquipo.valorMaxExtraido,
          valorTwaExtraido: fichaArchivosEquipo.valorTwaExtraido,
          graficaUrl: fichaArchivosEquipo.graficaUrl,
          alertaLimite: fichaArchivosEquipo.alertaLimite,
          errorExtraccion: fichaArchivosEquipo.errorExtraccion,
          createdAt: fichaArchivosEquipo.createdAt,
        })
        .from(fichaArchivosEquipo)
        .where(eq(fichaArchivosEquipo.id, archivoId))
        .limit(1);

      const syncInforme =
        await this.sincronizarInformePdfTrasExtraccion(fichaId);
      try {
        await this.cadenasCustodiaService.regenerarPdfDesdeFicha(fichaId);
      } catch {
        /* sin cadena de dosimetría */
      }

      let mensaje = superaLimiteTecnico
        ? 'Extracción completada. El registro supera el límite permisible — requiere revisión.'
        : 'Extracción completada correctamente.';

      if (syncInforme.actualizado) {
        mensaje +=
          ' El informe técnico PDF se actualizó con la gráfica y sustento (revise en Informes).';
      } else if (syncInforme.motivo === 'sin_informe_generado') {
        mensaje +=
          ' Genere el informe en Informes para incluir estos datos en el PDF.';
      } else if (syncInforme.motivo === 'informe_aprobado') {
        mensaje +=
          ' El informe ya está aprobado; no se modificó el PDF archivado.';
      }

      return {
        ...actualizado,
        valoresExtraidos: {
          min: datos.valorMin,
          max: datos.valorMax,
          pico: datos.valorPico,
          twa: datos.valorTwa,
          unidad: datos.unidad,
          limitePermisible: limite,
          superaLimite: alertaLimite,
        },
        informePdfActualizado: syncInforme.actualizado,
        mensaje,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error desconocido al procesar';
      await this.db
        .update(fichaArchivosEquipo)
        .set({
          extraccionOk: false,
          errorExtraccion: msg,
          alertaLimite: false,
        })
        .where(eq(fichaArchivosEquipo.id, archivoId));

      if (
        err instanceof BadRequestException ||
        err instanceof NotFoundException
      )
        throw err;
      throw new BadRequestException(msg);
    }
  }

  /**
   * Re-parsea (solo lectura, sin escribir en BD) el archivo de equipo ya
   * subido y procesado, para alimentar el bloque opcional "Análisis
   * gráfico (CSV)" del frontend. No altera `fichaArchivosEquipo` ni
   * `fichasMonitoreo` — usa el mismo parser que `procesarArchivoEquipo`.
   */
  async obtenerSerieArchivoEquipo(fichaId: string, archivoId: string) {
    const [archivoRow] = await this.db
      .select()
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.id, archivoId),
          eq(fichaArchivosEquipo.fichaId, fichaId),
        ),
      )
      .limit(1);

    if (!archivoRow) {
      throw new NotFoundException('Archivo no encontrado para esta ficha');
    }

    const [ficha] = await this.db
      .select({ limitePermisible: fichasMonitoreo.limitePermisible })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const rutaRel = archivoRow.archivoUrl.replace(/^\//, '');
    const rutaAbs = join(process.cwd(), rutaRel);
    if (!existsSync(rutaAbs)) {
      throw new NotFoundException(
        'Archivo físico no encontrado en el servidor',
      );
    }

    const datos = await parsearArchivoEquipo(rutaAbs, archivoRow.formato);
    const limite =
      datos.limitePermisible ??
      (ficha.limitePermisible ? Number(ficha.limitePermisible) : null);

    return {
      serieTemporal: datos.serieTemporal,
      unidad: datos.unidad,
      limitePermisible: limite,
      valorMin: datos.valorMin,
      valorMax: datos.valorMax,
      valorPico: datos.valorPico,
      valorTwa: datos.valorTwa,
    };
  }

  private colaboradorNoAplicaEnFicha(
    plantilla: PlantillaFichaCampo | null,
    datosAgente?: Record<string, unknown>,
  ): boolean {
    if (plantilla === 'sonometria') return true;
    if (plantilla === 'iluminacion') return true;
    if (plantilla === 'factores_psicosociales') return true;
    if (plantilla === 'biologicos')
      return Boolean(datosAgente?.['colaboradorNoAplica']);
    // HT-43-T03: la ficha única marca así los agentes de área o fuente.
    return datosAgente?.['colaboradorNoAplica'] === true;
  }

  private calcularEstadoCaptura(
    firmas: Record<
      string,
      { estadoFirma: string; firmaImagenUrl: string | null }
    >,
    agenteNombre?: string,
    datosAgente?: Record<string, unknown>,
  ) {
    const plantilla = plantillaFichaCampoPorAgente(agenteNombre ?? '');

    if (plantilla === 'factores_disergonomicos') {
      const capT =
        firmas.trabajador_evaluado?.estadoFirma === 'capturada' &&
        !!firmas.trabajador_evaluado.firmaImagenUrl;
      const capM =
        firmas.monitorista?.estadoFirma === 'capturada' &&
        !!firmas.monitorista.firmaImagenUrl;
      const capC =
        firmas.cliente?.estadoFirma === 'capturada' &&
        !!firmas.cliente.firmaImagenUrl;
      if (capT && capM && capC) return 'capturada' as const;
      if (capT || capM || capC) return 'parcial' as const;
      return 'pendiente' as const;
    }

    const sinColaborador = this.colaboradorNoAplicaEnFicha(
      plantilla,
      datosAgente,
    );
    const requiereMonitorista = requiereFirmaMonitoristaEnFicha(
      plantilla,
      sinColaborador,
    );
    const trabajador = firmas.trabajador_evaluado;
    const soma = firmas.soma;
    const monitorista = firmas.monitorista;
    const clienteFirma = firmas.cliente;
    const capT =
      trabajador?.estadoFirma === 'capturada' && !!trabajador.firmaImagenUrl;
    // acepta soma (flujo antiguo) o cliente (flujo nuevo del panel unificado)
    const capS =
      (soma?.estadoFirma === 'capturada' && !!soma.firmaImagenUrl) ||
      (clienteFirma?.estadoFirma === 'capturada' &&
        !!clienteFirma.firmaImagenUrl);
    const capM =
      monitorista?.estadoFirma === 'capturada' && !!monitorista.firmaImagenUrl;

    if (requiereMonitorista) {
      // Basta la firma del monitorista para que la ficha quede "capturada".
      if (capM) return 'capturada' as const;
      if (capT || capS) return 'parcial' as const;
      return 'pendiente' as const;
    }

    const completo = sinColaborador ? capS : capT && capS;
    if (completo) return 'capturada' as const;
    if (sinColaborador) {
      if (capS) return 'parcial' as const;
    } else if (capT || capS) {
      return 'parcial' as const;
    }
    return 'pendiente' as const;
  }

  /** Firmas que muestra el resumen del borrador con su estado de captura.
   *  Ninguna es `obligatoria`: no todo el equipo tiene una imagen de firma
   *  cargada (las predefinidas cubren solo a parte de los monitoristas) y
   *  exigirla dejaba al resto sin poder enviar la ficha a Informes. Lo que sí
   *  sigue siendo obligatorio es identificar al monitorista, y eso se valida
   *  como el campo `monitorista` de la ficha (ver `evaluarCamposFicha`). */
  private resumenFirmasFicha(
    firmasPorRol: Record<
      string,
      { estadoFirma: string; firmaImagenUrl: string | null }
    >,
    sinColaborador: boolean,
  ): FirmaFichaResumen[] {
    const capturada = (rol: string) =>
      firmasPorRol[rol]?.estadoFirma === 'capturada' &&
      !!firmasPorRol[rol]?.firmaImagenUrl;
    // acepta soma (flujo antiguo) o cliente (flujo nuevo del panel unificado)
    const jefeCapturada = capturada('soma') || capturada('cliente');

    const firmaTrabajador = (obligatoria: boolean): FirmaFichaResumen => ({
      rol: 'trabajador_evaluado',
      etiqueta: 'Firma del colaborador',
      completa: capturada('trabajador_evaluado'),
      obligatoria,
    });
    const firmaMonitorista = (obligatoria: boolean): FirmaFichaResumen => ({
      rol: 'monitorista',
      etiqueta: 'Firma del monitorista',
      completa: capturada('monitorista'),
      obligatoria,
    });
    const firmaJefe = (obligatoria: boolean): FirmaFichaResumen => ({
      rol: 'cliente',
      etiqueta: 'Firma jefe SSOMAC / representante',
      completa: jefeCapturada,
      obligatoria,
    });

    // Las tres se listan solo como referencia: la ficha se cierra con el nombre
    // del monitorista que la llenó, tenga o no una imagen de firma cargada.
    const firmas = [firmaMonitorista(false), firmaJefe(false)];
    if (!sinColaborador) firmas.push(firmaTrabajador(false));
    return firmas;
  }

  /**
   * Resumen de completitud de una ficha: qué campos y firmas están completos
   * (✅) y cuáles faltan (❌). Alimenta la ventana emergente de Borradores y la
   * transición automática Borrador → Pendiente.
   */
  async evaluarCompletitudFicha(fichaId: string) {
    const [ficha] = await this.db
      .select({
        ...getTableColumns(fichasMonitoreo),
        agenteNombre: nombreAgenteDeFicha,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        programaCodigo: programas.codigo,
        motorExport: presetsFicha.motorExport,
        numeroSerie: equipos.numeroSerie,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(programas, eq(proyectos.programaId, programas.id))
      .leftJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
      .leftJoin(equipos, eq(fichasMonitoreo.equipoId, equipos.id))
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const datosAgente = (ficha.datosAgente ?? {}) as Record<string, unknown>;
    const plantilla = plantillaFichaCampoPorAgente(ficha.agenteNombre ?? '');
    // HT-43-T02: una ficha con formulario diseñado se evalúa con su esquema.
    const esquema = esquemaDeDefinicionFicha(ficha.agenteDefinicion);
    const sinColaborador = esquema
      ? esquema.tipoReferencia !== 'puesto'
      : this.colaboradorNoAplicaEnFicha(plantilla, datosAgente);

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        estadoFirma: fichaFirmas.estadoFirma,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
        nombreFirmante: fichaFirmas.nombreFirmante,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    // El nombre del monitorista puede venir de `datos_agente` (prefill del
    // formulario) o del firmante registrado al capturar su firma.
    const monitorista =
      (datosAgente['monitorista'] as string | undefined) ??
      firmasRows.find((f) => f.rolFirmante === 'monitorista')?.nombreFirmante ??
      null;

    const campos = evaluarCamposFicha(
      {
        fechaCampo: ficha.fechaCampo,
        horaInicio: ficha.horaInicio,
        horaFin: ficha.horaFin,
        dniEvaluado: ficha.dniEvaluado,
        nombreEvaluado: ficha.nombreEvaluado,
        puestoEvaluado: ficha.puestoEvaluado,
        areaEvaluado: ficha.areaEvaluado,
        puntoMonitoreo: ficha.puntoMonitoreo,
        codigoCadena: ficha.codigoCadena,
        // Se muestra el N° de serie (dato legible) en vez del uuid del equipo.
        equipoId: ficha.numeroSerie,
        datosAgente: { ...datosAgente, monitorista },
      },
      plantilla,
      sinColaborador,
      esquema,
    );

    const firmasPorRol: Record<
      string,
      { estadoFirma: string; firmaImagenUrl: string | null }
    > = {};
    for (const f of firmasRows) {
      firmasPorRol[f.rolFirmante] = {
        estadoFirma: f.estadoFirma,
        firmaImagenUrl: f.firmaImagenUrl,
      };
    }

    const firmas = this.resumenFirmasFicha(firmasPorRol, sinColaborador);
    const camposCompletos = camposObligatoriosCompletos(campos);
    const firmasCompletas = firmas.every((f) => !f.obligatoria || f.completa);
    const faltantes = camposFaltantes(campos);
    const firmasFaltantes = firmas
      .filter((f) => f.obligatoria && !f.completa)
      .map((f) => f.etiqueta);

    return {
      fichaId,
      estado: ficha.estado,
      agenteNombre: ficha.agenteNombre,
      proyectoNombre: ficha.proyectoNombre,
      proyectoCodigo: ficha.proyectoCodigo,
      programaCodigo: ficha.programaCodigo,
      motorExport: ficha.motorExport,
      plantillaFichaCampo: plantilla,
      campos,
      firmas,
      camposCompletos,
      firmasCompletas,
      /** Etiquetas de lo que falta, para mostrarlo al usuario sin recalcular. */
      camposFaltantes: faltantes,
      firmasFaltantes,
      /** Todo listo (datos + firmas) para pasar de Borrador a Pendiente. */
      listaParaPendiente: camposCompletos && firmasCompletas,
    };
  }

  /**
   * Recalcula el estado tras guardar una ficha o sus firmas.
   *
   * Reglas:
   *  - Aprobadas / observadas / anuladas: nunca se tocan.
   *  - Borrador con TODOS los campos listos: sube automáticamente a
   *    `pendiente` (Informes).
   *  - Ficha en `pendiente/completa/sincronizada/con_incidencia` que quedó
   *    incompleta al editarla: regresa a Borrador.
   */
  /**
   * @param permitirAutoPromocion Si es `false`, no sube automáticamente de
   *   Borrador a Pendiente aunque la ficha esté completa: se usa desde el
   *   panel de firmas, donde el monitorista decide explícitamente (mediante
   *   el modal de confirmación) si la ficha queda en Borradores para revisar
   *   o se envía a Informes. El regreso Pendiente → Borrador por campos
   *   incompletos nunca se ve afectado por este parámetro.
   */
  async recalcularEstadoFicha(
    fichaId: string,
    permitirAutoPromocion = true,
    versionEdicion?: number,
  ): Promise<string | null> {
    let resumen: Awaited<ReturnType<typeof this.evaluarCompletitudFicha>>;
    try {
      resumen = await this.evaluarCompletitudFicha(fichaId);
    } catch {
      return null;
    }

    // El motor excel_plantilla queda fuera de este recálculo: tiene su propia
    // máquina de estados (borrador privado → pendiente_oficina → completa →
    // aprobada/observado/anulado; ver MonitoreoDosimetriaService.guardar). Su
    // firma NO vive en `ficha_firmas`, sino en el flujo del menú ("Mi firma" /
    // "Cadenas por firmar" / aprobador firmante), así que
    // `evaluarCompletitudFicha` — pensada para pdf_descriptor — daba siempre
    // `listaParaPendiente: false` para esas fichas y, al pulsar "Generar reporte"
    // (estado `completa`, que sí es recalculable), caía por la rama de "quedó
    // incompleta" y degradaba la cadena a `borrador` un instante después de
    // guardarse: volvía a Borradores de quien la creó y desaparecía para el
    // resto del equipo. Bug real, encontrado 2026-08-10 con una cadena de
    // Dosimetría que un monitorista de oficina generó y nunca le llegó a
    // gabinete.
    if (resumen.motorExport === MOTOR_EXCEL_PLANTILLA) return resumen.estado;

    if (!esEstadoRecalculable(resumen.estado)) return resumen.estado;
    if (resumen.estado === 'observado') return resumen.estado;

    const filtro = and(
      eq(fichasMonitoreo.id, fichaId),
      versionEdicion === undefined
        ? undefined
        : and(
            eq(fichasMonitoreo.versionEdicion, versionEdicion),
            eq(fichasMonitoreo.estado, resumen.estado),
          ),
    );
    // Borrador → Pendiente (solo cuando la ficha tiene todos sus campos).
    if (resumen.estado === ESTADO_FICHA_BORRADOR) {
      if (!resumen.listaParaPendiente || !permitirAutoPromocion)
        return resumen.estado;
      const actualizada = await this.db
        .update(fichasMonitoreo)
        .set({
          estado: ESTADO_FICHA_PENDIENTE,
          updatedAt: new Date().toISOString(),
        })
        .where(filtro);
      return versionEdicion === undefined || actualizada.count > 0
        ? ESTADO_FICHA_PENDIENTE
        : null;
    }

    // Ficha ya en Informes que sigue completa → nada que hacer.
    if (resumen.listaParaPendiente) return resumen.estado;

    // Ficha en Informes que quedó incompleta → vuelve a Borrador.
    const actualizada = await this.db
      .update(fichasMonitoreo)
      .set({
        estado: ESTADO_FICHA_BORRADOR,
        updatedAt: new Date().toISOString(),
      })
      .where(filtro);

    return versionEdicion === undefined || actualizada.count > 0
      ? ESTADO_FICHA_BORRADOR
      : null;
  }

  /**
   * Envío manual del borrador a Informes: el monitorista revisa la ficha, la
   * corrige si hace falta y recién entonces la sincroniza. Solo se permite
   * cuando no falta ningún campo obligatorio; la imagen de firma es opcional.
   */
  async enviarFichaAInformes(fichaId: string) {
    const resumen = await this.evaluarCompletitudFicha(fichaId);

    if (['aprobada', 'anulado'].includes(resumen.estado)) {
      throw new BadRequestException(
        'La ficha ya fue aprobada o anulada; no se puede volver a enviar.',
      );
    }

    if (!resumen.listaParaPendiente) {
      const faltan = [...resumen.camposFaltantes, ...resumen.firmasFaltantes];
      throw new BadRequestException(
        `La ficha no está completa. Falta: ${faltan.join(', ')}.`,
      );
    }

    if (esEstadoPendiente(resumen.estado)) {
      return {
        fichaId,
        estado: resumen.estado,
        proyectoNombre: resumen.proyectoNombre,
        proyectoCodigo: resumen.proyectoCodigo,
        yaEstabaEnInformes: true,
      };
    }

    await this.db
      .update(fichasMonitoreo)
      .set({
        estado: ESTADO_FICHA_PENDIENTE,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(fichasMonitoreo.id, fichaId));

    return {
      fichaId,
      estado: ESTADO_FICHA_PENDIENTE,
      proyectoNombre: resumen.proyectoNombre,
      proyectoCodigo: resumen.proyectoCodigo,
      yaEstabaEnInformes: false,
    };
  }

  async listarFirmasFicha(fichaId: string) {
    await this.assertFichaExiste(fichaId);
    return this.db
      .select({
        id: fichaFirmas.id,
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        dniFirmante: fichaFirmas.dniFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
        estadoFirma: fichaFirmas.estadoFirma,
        firmadoEn: fichaFirmas.firmadoEn,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));
  }

  async listarFichasFirmasPendientes() {
    const fichas = await this.db
      .select({
        fichaId: fichasMonitoreo.id,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        datosAgente: fichasMonitoreo.datosAgente,
        estadoFicha: fichasMonitoreo.estado,
        fichaCreada: fichasMonitoreo.createdAt,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: nombreAgenteDeFicha,
        creadaOffline: fichasMonitoreo.pendienteOffline,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .where(filtroPrograma(proyectos.programaId))
      .orderBy(desc(fichasMonitoreo.createdAt))
      .limit(200);

    const ids = fichas.map((f) => f.fichaId);
    const firmasRows = ids.length
      ? await this.db
          .select({
            fichaId: fichaFirmas.fichaId,
            rolFirmante: fichaFirmas.rolFirmante,
            estadoFirma: fichaFirmas.estadoFirma,
            nombreFirmante: fichaFirmas.nombreFirmante,
            firmadoEn: fichaFirmas.firmadoEn,
            firmaImagenUrl: fichaFirmas.firmaImagenUrl,
          })
          .from(fichaFirmas)
          .where(inArray(fichaFirmas.fichaId, ids))
      : [];

    const firmasPorFicha = new Map<
      string,
      Record<
        string,
        {
          estadoFirma: string;
          nombreFirmante: string | null;
          firmadoEn: string | null;
          firmaImagenUrl: string | null;
        }
      >
    >();

    for (const ff of firmasRows) {
      const map = firmasPorFicha.get(ff.fichaId) ?? {};
      map[ff.rolFirmante] = {
        estadoFirma: ff.estadoFirma,
        nombreFirmante: ff.nombreFirmante,
        firmadoEn: ff.firmadoEn,
        firmaImagenUrl: ff.firmaImagenUrl,
      };
      firmasPorFicha.set(ff.fichaId, map);
    }

    const items = fichas.map((f) => {
      const firmas = firmasPorFicha.get(f.fichaId) ?? {};
      const datosAgente = (f.datosAgente ?? {}) as Record<string, unknown>;
      return {
        fichaId: f.fichaId,
        fechaCampo: String(f.fechaCampo),
        horaInicio: String(f.horaInicio),
        horaFin: String(f.horaFin),
        dniEvaluado: f.dniEvaluado,
        nombreEvaluado: f.nombreEvaluado,
        estadoFicha: f.estadoFicha,
        fichaCreada: f.fichaCreada,
        proyectoCodigo: f.proyectoCodigo,
        proyectoNombre: f.proyectoNombre,
        agenteNombre: f.agenteNombre,
        creadaOffline: f.creadaOffline,
        firmas,
        estadoCaptura: this.calcularEstadoCaptura(
          firmas,
          f.agenteNombre,
          datosAgente,
        ),
      };
    });

    return {
      pendientes: items.filter((i) => i.estadoCaptura !== 'capturada'),
      capturadas: items.filter((i) => i.estadoCaptura === 'capturada'),
    };
  }

  /** Palabras normalizadas de un nombre (sin tildes, comas ni mayúsculas).
   *  Espejo de `tokenizarNombrePersona` en el frontend: comparar por palabras
   *  completas reconoce a la misma persona aunque el roster del proyecto tenga
   *  un apellido de más ("Puma" vs "Puma Sandoval") o los campos vengan en
   *  distinto orden. */
  private _tokensNombre(s: string): string[] {
    return s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/,/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  }

  private _mismaPersona(a: string, b: string): boolean {
    const ta = this._tokensNombre(a);
    const tb = new Set(this._tokensNombre(b));
    return ta.length > 0 && ta.every((t) => tb.has(t));
  }

  /**
   * Identidad del monitorista que está capturando la ficha: siempre es el
   * usuario logueado, nunca una elección libre. Se intenta enlazar con su
   * registro de `personal` (por `usuarios.personal_id` y, si está vacío, por
   * nombre contra el roster del proyecto) para conservar el `personalId` en la
   * ficha; si no calza con nadie, `personalId` queda en null y la firma se
   * guarda igual con el nombre del usuario. Un monitorista que no aparece en
   * `proyecto_personal` no puede quedarse sin poder firmar lo que él mismo
   * llenó en campo.
   */
  private async _resolverMonitoristaLogueado(
    usuarioActual: { sub: string; rolNombre: string } | null | undefined,
    rosterProyecto: Array<{
      personalId: string;
      dni: string | null;
      nombreCompleto: string;
    }>,
  ) {
    if (!usuarioActual || usuarioActual.rolNombre !== 'monitorista')
      return null;

    const [row] = await this.db
      .select({
        id: usuarios.id,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
        personalId: usuarios.personalId,
        firmaImagenUrl: usuarios.firmaImagenUrl,
        planillaNombres: personal.nombres,
        planillaApellidos: personal.apellidos,
        planillaDni: personal.dni,
      })
      .from(usuarios)
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(eq(usuarios.id, usuarioActual.sub))
      .limit(1);
    if (!row) return null;

    const limpiar = (s: string | null) =>
      (s ?? '').replace(/^[,\s]+|[,\s]+$/g, '').trim();
    const nombreUsuario = [limpiar(row.apellidos), limpiar(row.nombres)]
      .filter(Boolean)
      .join(', ');
    const nombrePlanilla = row.personalId
      ? [limpiar(row.planillaApellidos), limpiar(row.planillaNombres)]
          .filter(Boolean)
          .join(', ')
      : '';

    // El enlace `usuarios.personal_id` es la vía fiable; el emparejamiento por
    // nombre queda solo para cuentas antiguas que aún no lo tienen.
    const enRoster =
      (row.personalId
        ? rosterProyecto.find((m) => m.personalId === row.personalId)
        : undefined) ??
      (row.personalId
        ? undefined
        : rosterProyecto.find((m) =>
            this._mismaPersona(nombreUsuario, m.nombreCompleto),
          ));

    return {
      usuarioId: row.id,
      // Los apellidos completos de planilla son los que deben imprimirse en la
      // cadena de custodia; el nombre de la cuenta es el último recurso.
      nombreCompleto:
        enRoster?.nombreCompleto || nombrePlanilla || nombreUsuario,
      personalId: enRoster?.personalId ?? null,
      dni: enRoster?.dni ?? row.planillaDni ?? null,
      enRosterDelProyecto: !!enRoster,
      /** Firma propia ya registrada (`/auth/me/firma`); null = debe subir una. */
      firmaImagenUrl: row.firmaImagenUrl ?? null,
    };
  }

  async obtenerContextoFirmas(
    fichaId: string,
    usuarioActual?: { sub: string; rolNombre: string } | null,
  ) {
    const rows = await this.db
      .select({
        id: fichasMonitoreo.id,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        areaEvaluado: fichasMonitoreo.areaEvaluado,
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        codigoCadena: fichasMonitoreo.codigoCadena,
        datosAgente: fichasMonitoreo.datosAgente,
        agenteNombre: nombreAgenteDeFicha,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        cadenaPdfUrl: cadenasCustodia.archivoPdfUrl,
        cadenaPdfUpdatedAt: cadenasCustodia.updatedAt,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(
        cadenasCustodia,
        eq(fichasMonitoreo.cadenaCustodiaId, cadenasCustodia.id),
      )
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!rows.length) throw new NotFoundException('Ficha no encontrada');
    const firmas = await this.listarFirmasFicha(fichaId);
    const ficha = rows[0];
    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;
    const plantilla = plantillaFichaCampoPorAgente(ficha.agenteNombre ?? '');

    const monitoristasProyecto = await this.db
      .select({
        personalId: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
      })
      .from(proyectoPersonal)
      .innerJoin(personal, eq(proyectoPersonal.personalId, personal.id))
      .innerJoin(
        fichasMonitoreo,
        eq(fichasMonitoreo.proyectoId, proyectoPersonal.proyectoId),
      )
      .where(
        and(
          eq(fichasMonitoreo.id, fichaId),
          isNull(proyectoPersonal.fechaDesasignacion),
          ilike(proyectoPersonal.rolEnProyecto, '%monitorista%'),
        ),
      )
      .orderBy(personal.apellidos, personal.nombres);

    const monitoristaPersonalId =
      typeof datos['monitoristaPersonalId'] === 'string'
        ? datos['monitoristaPersonalId']
        : null;

    const listaMonitoristas = monitoristasProyecto.map((m) => ({
      personalId: m.personalId,
      nombres: m.nombres,
      apellidos: m.apellidos,
      dni: m.dni,
      nombreCompleto: `${m.apellidos}, ${m.nombres}`.trim(),
    }));

    const monitoristaLogueado = await this._resolverMonitoristaLogueado(
      usuarioActual,
      listaMonitoristas,
    );

    // ¿La firma estampada en la ficha quedó vieja? El monitorista puede cambiar
    // su firma registrada ("Mi firma") DESPUÉS de haber cerrado esta ficha; la
    // copia que quedó aquí no se entera. Se comparan los contenidos (los
    // archivos siempre tienen nombres distintos) para ofrecerle actualizarla.
    const firmaMonitoristaDesactualizada = this._firmaMonitoristaDesactualizada(
      firmas,
      monitoristaLogueado,
      monitoristaPersonalId,
    );

    return {
      ficha: {
        id: ficha.id,
        fechaCampo: ficha.fechaCampo,
        horaInicio: ficha.horaInicio,
        horaFin: ficha.horaFin,
        dniEvaluado: ficha.dniEvaluado,
        nombreEvaluado: ficha.nombreEvaluado,
        /** HT-43-T03: quién o qué se evaluó (trabajador, área o punto). */
        evaluadoEtiqueta:
          ficha.nombreEvaluado?.trim() ||
          ficha.areaEvaluado?.trim() ||
          ficha.puntoMonitoreo?.trim() ||
          null,
        codigoCadena: ficha.codigoCadena,
        agenteNombre: ficha.agenteNombre,
        proyectoCodigo: ficha.proyectoCodigo,
        proyectoNombre: ficha.proyectoNombre,
        cadenaPdfUrl: ficha.cadenaPdfUrl,
        cadenaPdfUpdatedAt: ficha.cadenaPdfUpdatedAt,
        plantillaFichaCampo: plantilla,
        requiereFirmaMonitorista: requiereFirmaMonitoristaEnFicha(
          plantilla,
          this.colaboradorNoAplicaEnFicha(plantilla, datos),
        ),
        colaboradorNoAplica: this.colaboradorNoAplicaEnFicha(plantilla, datos),
        monitoristaNombre: (datos['monitorista'] as string | undefined) ?? null,
        monitoristaPersonalId,
        tipoDisergonomico:
          plantilla === 'factores_disergonomicos'
            ? datos['tipoDisergonomico'] === 'pantallas'
              ? 'pantallas'
              : 'general'
            : null,
      },
      monitoristasProyecto: listaMonitoristas,
      monitoristaLogueado,
      firmaMonitoristaDesactualizada,
      firmas,
    };
  }

  /** true cuando la ficha ya tiene capturada la firma DEL monitorista logueado
   *  y su firma propia vigente es una imagen distinta de la estampada. */
  private _firmaMonitoristaDesactualizada(
    firmas: Array<{
      rolFirmante: string;
      estadoFirma: string;
      firmaImagenUrl: string | null;
      nombreFirmante: string | null;
    }>,
    monitoristaLogueado: {
      personalId: string | null;
      nombreCompleto: string;
      firmaImagenUrl: string | null;
    } | null,
    monitoristaPersonalIdFicha: string | null,
  ): boolean {
    if (!monitoristaLogueado?.firmaImagenUrl) return false;
    const firma = firmas.find((f) => f.rolFirmante === 'monitorista');
    if (!firma || firma.estadoFirma !== 'capturada' || !firma.firmaImagenUrl)
      return false;

    // Solo se le ofrece actualizar SU propia firma: si la ficha la firmó otro
    // monitorista, la imagen estampada no le corresponde tocarla.
    const esSuya = monitoristaLogueado.personalId
      ? monitoristaPersonalIdFicha === monitoristaLogueado.personalId
      : !!firma.nombreFirmante &&
        this._mismaPersona(
          monitoristaLogueado.nombreCompleto,
          firma.nombreFirmante,
        );
    if (!esSuya) return false;

    const huellaFicha = huellaArchivoFirma(firma.firmaImagenUrl);
    const huellaPropia = huellaArchivoFirma(monitoristaLogueado.firmaImagenUrl);
    // Si alguno de los archivos ya no está en disco no se puede afirmar nada:
    // mejor no molestar con un aviso que quizá sea falso.
    if (!huellaFicha || !huellaPropia) return false;
    return huellaFicha !== huellaPropia;
  }

  /**
   * Vuelve a estampar en la ficha la firma propia vigente del monitorista
   * logueado. Se usa desde el aviso "su firma cambió" del panel de firmas: la
   * imagen sale del servidor (usuarios.firma_imagen_url), así que no depende de
   * la copia cacheada en el navegador. Reusa guardarFirmas para que se regenere
   * el PDF de la cadena y se sincronice el informe igual que en una captura
   * normal.
   */
  async actualizarFirmaMonitoristaDesdeFirmaPropia(
    fichaId: string,
    usuarioActual?: { sub: string; rolNombre: string } | null,
  ) {
    const contexto = await this.obtenerContextoFirmas(fichaId, usuarioActual);
    const yo = contexto.monitoristaLogueado;
    if (!yo?.firmaImagenUrl) {
      throw new BadRequestException(
        'No tiene una firma registrada en "Mi firma" con la cual actualizar la ficha.',
      );
    }
    const firmaActual = contexto.firmas.find(
      (f) => f.rolFirmante === 'monitorista',
    );
    const esSuya = yo.personalId
      ? contexto.ficha.monitoristaPersonalId === yo.personalId
      : !!firmaActual?.nombreFirmante &&
        this._mismaPersona(yo.nombreCompleto, firmaActual.nombreFirmante);
    if (!esSuya) {
      throw new BadRequestException(
        'La firma del monitorista de esta ficha no le corresponde.',
      );
    }

    const imagenBase64 = leerFirmaComoDataUrl(yo.firmaImagenUrl);
    if (!imagenBase64) {
      throw new BadRequestException(
        'No se pudo leer su firma registrada. Vuelva a subirla en "Mi firma".',
      );
    }

    return this.guardarFirmas(
      fichaId,
      {
        firmas: [
          {
            rolFirmante: 'monitorista',
            imagenBase64,
            nombreFirmante: firmaActual?.nombreFirmante ?? yo.nombreCompleto,
          },
        ],
      },
      usuarioActual?.sub ?? null,
    );
  }

  /** Detalle completo de una ficha (todos los campos genéricos + datos_agente
   *  + firmas), para la ventana emergente de revisión del monitorista en
   *  "Firmas pendientes → Capturadas". */
  async obtenerDetalleFichaParaRevision(fichaId: string) {
    const [ficha] = await this.db
      .select({
        ...getTableColumns(fichasMonitoreo),
        agenteNombre: nombreAgenteDeFicha,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha) throw new NotFoundException('Ficha no encontrada');
    const firmas = await this.firmasFichaParaRevision(fichaId);
    const historial = await this.obtenerHistorialFicha(fichaId);

    // Quién inició la cadena (campo) y quién la completó (oficina), para el
    // modal "Visualizar" de Cerro Verde (ver CvRevisionFichaModal.tsx): cada
    // etapa muestra su fecha + nombre y un botón "Ver versión" con el
    // snapshot congelado correspondiente (`datosAgenteCampo`/`datosAgenteOficina`).
    const idsUsuarios = [ficha.creadoPor, ficha.completadoPor].filter(
      (id): id is string => !!id,
    );
    const nombresPorId = new Map<string, string>();
    if (idsUsuarios.length > 0) {
      const filas = await this.db
        .select({
          id: usuarios.id,
          nombres: usuarios.nombres,
          apellidos: usuarios.apellidos,
        })
        .from(usuarios)
        .where(inArray(usuarios.id, idsUsuarios));
      for (const u of filas)
        nombresPorId.set(u.id, `${u.nombres} ${u.apellidos}`.trim());
    }
    const creadoPorNombre = ficha.creadoPor
      ? (nombresPorId.get(ficha.creadoPor) ?? null)
      : null;
    const completadoPorNombre = ficha.completadoPor
      ? (nombresPorId.get(ficha.completadoPor) ?? null)
      : null;

    return {
      ficha: { ...ficha, creadoPorNombre, completadoPorNombre },
      firmas,
      historial,
    };
  }

  /** Firmas que realmente corresponden a la ficha de campo, en el orden del PDF
   *  (Colaborador → Monitorista → Jefe SSOMAC). Descarta filas de roles ajenos a
   *  la plantilla —en particular el legacy `soma`, que el panel de captura nunca
   *  firma y deja filas vacías— y emite un espacio "pendiente" para las que
   *  faltan, de modo que la firma de monitorista siempre quede visible. */
  private async firmasFichaParaRevision(fichaId: string) {
    const filas = await this.listarFirmasFicha(fichaId);
    const porRol = new Map(filas.map((f) => [f.rolFirmante, f]));

    // Compatibilidad: fichas antiguas capturaron al Jefe SSOMAC bajo `soma`.
    const somaLegacy = porRol.get('soma');
    if (somaLegacy?.firmaImagenUrl && !porRol.get('cliente')?.firmaImagenUrl) {
      porRol.set('cliente', somaLegacy);
    }

    return ROLES_FIRMA_FICHA_CAMPO.map((rol) => {
      const firma = porRol.get(rol);
      if (firma) {
        // Mismo fallback que aplica el PDF: si es la fila de monitorista y no
        // tiene URL, buscamos su firma predefinida por nombre para que el panel
        // no diga "pendiente" cuando el PDF sí la muestra.
        if (rol === 'monitorista' && !firma.firmaImagenUrl) {
          const url =
            this.cadenasCustodiaService.resolverFirmaPredefinidaMonitorista(
              firma.nombreFirmante,
            );
          if (url) {
            return {
              ...firma,
              rolFirmante: rol,
              firmaImagenUrl: url,
              estadoFirma: 'capturada',
            };
          }
        }
        return { ...firma, rolFirmante: rol };
      }
      return {
        id: `pendiente-${rol}`,
        rolFirmante: rol,
        nombreFirmante: null,
        dniFirmante: null,
        firmaImagenUrl: null,
        estadoFirma: 'pendiente',
        firmadoEn: null,
      };
    });
  }

  /** Historial de acciones de revisión (aprobar/observar/anular) de una ficha. */
  async obtenerHistorialFicha(fichaId: string) {
    return this.db
      .select({
        id: historialFicha.id,
        accion: historialFicha.accion,
        usuarioId: historialFicha.usuarioId,
        comentario: historialFicha.comentario,
        fecha: historialFicha.fecha,
        usuarioNombre: sql<
          string | null
        >`trim(coalesce(${schema.usuarios.nombres}, '') || ' ' || coalesce(${schema.usuarios.apellidos}, ''))`,
      })
      .from(historialFicha)
      .leftJoin(
        schema.usuarios,
        eq(historialFicha.usuarioId, schema.usuarios.id),
      )
      .where(eq(historialFicha.fichaId, fichaId))
      .orderBy(desc(historialFicha.fecha));
  }

  /** Marca una ficha como creada vía sincronización de modo offline (origen),
   *  para distinguirla en "Firmas pendientes → Capturadas". Los endpoints
   *  especializados por agente no reciben este dato en su DTO, así que el
   *  frontend llama esto justo después de crear la ficha al sincronizar. */
  async marcarFichaOrigenOffline(fichaId: string) {
    await this.assertFichaExiste(fichaId);
    await this.db
      .update(fichasMonitoreo)
      .set({ pendienteOffline: true })
      .where(eq(fichasMonitoreo.id, fichaId));
    return { ok: true };
  }

  /** Aprobación de una ficha dentro de un Informe (independiente por ficha, no es un
   *  aprobado global del informe). No usa `estado` ni el historial de revisión QA/firmas:
   *  es un flag propio para que el Tablero de Avance cuente solo lo explícitamente aprobado aquí. */
  async aprobarFichaEnInforme(
    fichaId: string,
    usuarioId: string | null = null,
  ) {
    await this.assertFichaExiste(fichaId);
    const [actualizada] = await this.db
      .update(fichasMonitoreo)
      .set({
        aprobadaInforme: true,
        aprobadaInformePor: usuarioId,
        aprobadaInformeEn: new Date().toISOString(),
      })
      .where(eq(fichasMonitoreo.id, fichaId))
      .returning();
    return actualizada;
  }

  /** Revierte la aprobación en informe de una ficha (vuelve a "sin aprobar"). */
  async quitarAprobacionFichaEnInforme(fichaId: string) {
    await this.assertFichaExiste(fichaId);
    const [actualizada] = await this.db
      .update(fichasMonitoreo)
      .set({
        aprobadaInforme: false,
        aprobadaInformePor: null,
        aprobadaInformeEn: null,
      })
      .where(eq(fichasMonitoreo.id, fichaId))
      .returning();

    // Si el informe del agente ya estaba aprobado, quitar el aprobado de una
    // ficha reabre el flujo: el líder debe volver a aprobar el informe. Sin
    // esto, re-aprobar la ficha volvía a pintar el agente en verde saltándose
    // la aprobación del líder.
    await this.informesService.revertirAprobacionInformePorFicha(fichaId);

    return actualizada;
  }

  /** El monitorista envía su ficha a revisión (borrador/observado → completa). */
  async enviarRevisionFicha(
    fichaId: string,
    usuarioId: string | null,
    rolNombre: string,
  ) {
    const ficha = await this.obtenerFichaParaTransicionEstado(fichaId);
    if (!['borrador', 'observado'].includes(ficha.estado)) {
      throw new BadRequestException(
        'Solo se puede enviar a revisión una ficha en borrador o previamente observada.',
      );
    }
    const puedeEnviar =
      ficha.creadoPor === usuarioId ||
      ['administrador', 'lider_proyecto'].includes(rolNombre);
    if (!puedeEnviar) {
      throw new ForbiddenException(
        'Solo quien creó la ficha (o un líder de proyecto/administrador) puede enviarla a revisión.',
      );
    }

    return this.db.transaction(async (tx) => {
      const [actualizada] = await tx
        .update(fichasMonitoreo)
        .set({ estado: 'completa', updatedAt: new Date().toISOString() })
        .where(eq(fichasMonitoreo.id, fichaId))
        .returning();

      await tx
        .insert(historialFicha)
        .values({ fichaId, accion: 'enviada', usuarioId });

      return actualizada;
    });
  }

  /** Aprobación de una ficha ya completa/sincronizada por parte del revisor (gabinete/líder/admin). */
  async aprobarFicha(
    fichaId: string,
    usuarioId: string | null,
    rolNombre: string,
    usuarioProgramaId: string | null,
  ) {
    const ficha = await this.obtenerFichaParaTransicionEstado(fichaId);
    if (
      !puedeAprobar({
        rolNombre,
        usuarioProgramaId,
        fichaProgramaId: ficha.programaId,
      })
    ) {
      throw new ForbiddenException('No puede aprobar fichas de otro programa.');
    }
    if (!['completa', 'sincronizada', 'observado'].includes(ficha.estado)) {
      throw new BadRequestException(
        'Solo se pueden aprobar fichas completas, sincronizadas u observadas (con firmas capturadas).',
      );
    }

    return this.db.transaction(async (tx) => {
      const [actualizada] = await tx
        .update(fichasMonitoreo)
        .set({ estado: 'aprobada', updatedAt: new Date().toISOString() })
        .where(
          and(
            eq(fichasMonitoreo.id, fichaId),
            inArray(fichasMonitoreo.estado, [
              'completa',
              'sincronizada',
              'observado',
            ]),
          ),
        )
        .returning();
      if (!actualizada)
        throw new BadRequestException(
          'El estado de la ficha cambió. Vuelve a cargarla.',
        );
      const [historial] = await tx
        .insert(historialFicha)
        .values({ fichaId, accion: 'aprobada', usuarioId })
        .returning({ id: historialFicha.id });
      await evaluarAprobacionLmp(tx, actualizada, historial.id);
      await registrarEventoNotificacion(
        tx,
        actualizada.tenantId,
        'ficha_aprobada',
        historial.id,
        {
          referencia: actualizada.codigoCadena ?? fichaId,
          autorId: ficha.creadoPor,
          fichaId,
        },
      );

      return actualizada;
    });
  }

  /** Devuelve la ficha a edición con una observación obligatoria del revisor. */
  async observarFicha(
    fichaId: string,
    comentario: string,
    usuarioId: string | null,
    rolNombre: string,
    usuarioProgramaId: string | null,
  ) {
    if (!comentario?.trim()) {
      throw new BadRequestException(
        'El comentario de la observación es obligatorio.',
      );
    }
    const ficha = await this.obtenerFichaParaTransicionEstado(fichaId);
    if (
      !puedeObservar({
        rolNombre,
        usuarioProgramaId,
        fichaProgramaId: ficha.programaId,
      })
    ) {
      throw new ForbiddenException(
        'No puede observar fichas de otro programa.',
      );
    }
    if (['aprobada', 'anulado'].includes(ficha.estado)) {
      throw new BadRequestException(
        'No se puede observar una ficha aprobada o anulada.',
      );
    }

    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(fichasMonitoreo)
        .set({ estado: 'observado', updatedAt: new Date().toISOString() })
        .where(
          and(
            eq(fichasMonitoreo.id, fichaId),
            eq(fichasMonitoreo.estado, ficha.estado),
          ),
        )
        .returning();
      if (!row)
        throw new BadRequestException(
          'El estado de la ficha cambió. Vuelve a cargarla.',
        );
      const [historial] = await tx
        .insert(historialFicha)
        .values({ fichaId, accion: 'observada', usuarioId, comentario })
        .returning({ id: historialFicha.id });
      await registrarEventoNotificacion(
        tx,
        row.tenantId,
        'ficha_observada',
        historial.id,
        {
          referencia: row.codigoCadena ?? fichaId,
          autorId: ficha.creadoPor,
          fichaId,
        },
      );

      return row;
    });
  }

  /** Anula una ficha de forma permanente (no se edita ni se vuelve a aprobar). */
  async anularFicha(
    fichaId: string,
    motivo: string,
    usuarioId: string | null,
    rolNombre: string,
    usuarioProgramaId: string | null,
  ) {
    if (!motivo?.trim()) {
      throw new BadRequestException('El motivo de anulación es obligatorio.');
    }
    const ficha = await this.obtenerFichaParaTransicionEstado(fichaId);
    if (
      !puedeAnular({
        rolNombre,
        usuarioProgramaId,
        fichaProgramaId: ficha.programaId,
      })
    ) {
      throw new ForbiddenException('No puede anular fichas de otro programa.');
    }
    if (ficha.estado === 'anulado') {
      throw new BadRequestException('La ficha ya está anulada.');
    }

    return this.db.transaction(async (tx) => {
      const [actualizada] = await tx
        .update(fichasMonitoreo)
        .set({ estado: 'anulado', updatedAt: new Date().toISOString() })
        .where(eq(fichasMonitoreo.id, fichaId))
        .returning();

      await tx
        .insert(historialFicha)
        .values({ fichaId, accion: 'anulada', usuarioId, comentario: motivo });

      return actualizada;
    });
  }

  private async obtenerFichaParaTransicionEstado(fichaId: string) {
    const [ficha] = await this.db
      .select({
        id: fichasMonitoreo.id,
        estado: fichasMonitoreo.estado,
        creadoPor: fichasMonitoreo.creadoPor,
        programaId: proyectos.programaId,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');
    return ficha;
  }

  /** Bandeja de revisión: fichas listas para aprobar/observar, acotadas al programa del
   *  usuario salvo administrador (ve todos los programas). */
  /**
   * Nombres de usuario por id, para resolver `creadoPor`/`completadoPor` en un
   * solo viaje. Se hace aparte (y no con dos `leftJoin` sobre `usuarios`)
   * porque harían falta dos alias de la misma tabla; con una lista de ids el
   * SQL queda más simple y es el mismo patrón que ya usa el historial.
   */
  private async mapaNombresUsuarios(
    ids: (string | null)[],
  ): Promise<Map<string, string>> {
    const unicos = [...new Set(ids.filter((id): id is string => !!id))];
    if (unicos.length === 0) return new Map();
    const filas = await this.db
      .select({
        id: usuarios.id,
        nombre: sql<string>`trim(${usuarios.nombres} || ' ' || ${usuarios.apellidos})`,
      })
      .from(usuarios)
      .where(inArray(usuarios.id, unicos));
    return new Map(filas.map((f) => [f.id, f.nombre]));
  }

  /**
   * Adjunta a cada fila quién llenó la cadena en campo (`creadoPor`) y quién
   * pulsó "Generar reporte" (`completadoPor`). `completadoPorNombre` queda en
   * `null` cuando es la misma persona, para que la UI muestre un solo nombre
   * sin etiquetas en vez de repetirlo dos veces.
   */
  private async conMonitoristas<
    T extends { creadoPor: string | null; completadoPor: string | null },
  >(
    filas: T[],
  ): Promise<
    (T & {
      creadoPorNombre: string | null;
      completadoPorNombre: string | null;
    })[]
  > {
    const nombres = await this.mapaNombresUsuarios(
      filas.flatMap((f) => [f.creadoPor, f.completadoPor]),
    );
    return filas.map((f) => ({
      ...f,
      creadoPorNombre: f.creadoPor ? (nombres.get(f.creadoPor) ?? null) : null,
      completadoPorNombre:
        f.completadoPor && f.completadoPor !== f.creadoPor
          ? (nombres.get(f.completadoPor) ?? null)
          : null,
    }));
  }

  async listarFichasPendientesRevision(
    rolNombre: string,
    usuarioProgramaId: string | null,
    programaCodigo?: string,
  ) {
    const condiciones = [
      inArray(fichasMonitoreo.estado, [
        'completa',
        'sincronizada',
        'observado',
      ]),
    ];
    // Barrera por programa de la RUTA (`?programa=<código>`): la bandeja de gabinete de
    // Cerro Verde nunca debe mostrar cadenas de San Martín. El scope por programa
    // del usuario no basta —un `administrador` (o cuenta sin programa) lo omite y
    // termina viendo el otro programa en esta pantalla.
    if (programaCodigo?.trim()) {
      condiciones.push(
        eq(programas.codigo, codigoProgramaEfectivo(programaCodigo)),
      );
    }
    if (rolNombre !== 'administrador' && usuarioProgramaId) {
      condiciones.push(eq(proyectos.programaId, usuarioProgramaId));
    }
    condiciones.push(filtroPrograma(proyectos.programaId));

    const fichas = await this.db
      .select({
        fichaId: fichasMonitoreo.id,
        estado: fichasMonitoreo.estado,
        fechaCampo: fichasMonitoreo.fechaCampo,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        proyectoId: fichasMonitoreo.proyectoId,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: nombreAgenteDeFicha,
        formularioDisenado: fichaConFormularioDisenado,
        programaCodigo: programas.codigo,
        fichaCreada: fichasMonitoreo.createdAt,
        creadoPor: fichasMonitoreo.creadoPor,
        completadoPor: fichasMonitoreo.completadoPor,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .leftJoin(programas, eq(proyectos.programaId, programas.id))
      .where(and(...condiciones))
      .orderBy(desc(fichasMonitoreo.createdAt))
      .limit(200);

    return this.conMonitoristas(fichas);
  }

  /** Fichas aprobadas cuya última acción de aprobación (historial_ficha) fue del usuario dado,
   *  acotadas al programa del usuario salvo administrador (ve todos los programas). */
  async listarFichasAprobadasPorUsuario(
    usuarioId: string,
    rolNombre: string,
    usuarioProgramaId: string | null,
  ) {
    const condiciones = [
      eq(fichasMonitoreo.estado, 'aprobada'),
      filtroPrograma(proyectos.programaId),
    ];
    if (rolNombre !== 'administrador' && usuarioProgramaId) {
      condiciones.push(eq(proyectos.programaId, usuarioProgramaId));
    }

    const fichas = await this.db
      .select({
        fichaId: fichasMonitoreo.id,
        estado: fichasMonitoreo.estado,
        fechaCampo: fichasMonitoreo.fechaCampo,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        codigoCadena: fichasMonitoreo.codigoCadena,
        proyectoId: fichasMonitoreo.proyectoId,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: nombreAgenteDeFicha,
        programaCodigo: programas.codigo,
        updatedAt: fichasMonitoreo.updatedAt,
        creadoPor: fichasMonitoreo.creadoPor,
        completadoPor: fichasMonitoreo.completadoPor,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .leftJoin(programas, eq(proyectos.programaId, programas.id))
      .where(and(...condiciones))
      .orderBy(desc(fichasMonitoreo.updatedAt))
      .limit(200);

    if (fichas.length === 0) return [];

    const ids = fichas.map((f) => f.fichaId);
    const historialAprobadas = await this.db
      .select({
        fichaId: historialFicha.fichaId,
        usuarioId: historialFicha.usuarioId,
        fecha: historialFicha.fecha,
      })
      .from(historialFicha)
      .where(
        and(
          inArray(historialFicha.fichaId, ids),
          eq(historialFicha.accion, 'aprobada'),
        ),
      )
      .orderBy(desc(historialFicha.fecha));

    const aprobadorPorFicha = new Map<string, string | null>();
    for (const h of historialAprobadas) {
      if (!aprobadorPorFicha.has(h.fichaId)) {
        aprobadorPorFicha.set(h.fichaId, h.usuarioId);
      }
    }

    return this.conMonitoristas(
      fichas.filter((f) => aprobadorPorFicha.get(f.fichaId) === usuarioId),
    );
  }

  /**
   * Bandeja del aprobador firmante: todas las cadenas del programa de la
   * petición ya aprobadas por gabinete (de cualquier gabinetista, no solo "por mí"
   * como la bandeja de gabinete), con quién la aprobó y si él mismo ya la
   * firmó (última acción `firmada` en `historial_ficha`). Firmar no cambia el
   * estado de la ficha — solo decide si el PDF exportado lleva también su
   * firma bajo "Responsable de la revisión".
   */
  async listarFichasAprobadasDelPrograma(soloConFirmaFinal = false) {
    const fichas = await this.db
      .select({
        fichaId: fichasMonitoreo.id,
        fechaCampo: fichasMonitoreo.fechaCampo,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        codigoCadena: fichasMonitoreo.codigoCadena,
        proyectoId: fichasMonitoreo.proyectoId,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: nombreAgenteDeFicha,
        formularioDisenado: fichaConFormularioDisenado,
        updatedAt: fichasMonitoreo.updatedAt,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .innerJoin(programas, eq(proyectos.programaId, programas.id))
      .leftJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
      .where(
        and(
          eq(fichasMonitoreo.estado, 'aprobada'),
          esProgramaDeLaPeticion(programas.id),
          // La firma final es capacidad del preset, no del nombre del rol (0098).
          soloConFirmaFinal ? eq(presetsFicha.firmaFinal, true) : undefined,
        ),
      )
      .orderBy(desc(fichasMonitoreo.updatedAt))
      .limit(200);

    if (fichas.length === 0) return [];
    const ids = fichas.map((f) => f.fichaId);

    const historial = await this.db
      .select({
        fichaId: historialFicha.fichaId,
        accion: historialFicha.accion,
        usuarioId: historialFicha.usuarioId,
        fecha: historialFicha.fecha,
      })
      .from(historialFicha)
      .where(
        and(
          inArray(historialFicha.fichaId, ids),
          inArray(historialFicha.accion, ['aprobada', 'firmada']),
        ),
      )
      .orderBy(desc(historialFicha.fecha));

    const aprobadaPorFicha = new Map<string, string | null>();
    const firmadaPorFicha = new Map<string, string | null>();
    for (const h of historial) {
      const mapa = h.accion === 'aprobada' ? aprobadaPorFicha : firmadaPorFicha;
      if (!mapa.has(h.fichaId)) mapa.set(h.fichaId, h.usuarioId);
    }

    const usuarioIds = [
      ...new Set(
        [...aprobadaPorFicha.values(), ...firmadaPorFicha.values()].filter(
          (id): id is string => !!id,
        ),
      ),
    ];
    const nombresPorId = new Map<string, string>();
    if (usuarioIds.length > 0) {
      const filas = await this.db
        .select({
          id: usuarios.id,
          nombres: usuarios.nombres,
          apellidos: usuarios.apellidos,
        })
        .from(usuarios)
        .where(inArray(usuarios.id, usuarioIds));
      for (const u of filas)
        nombresPorId.set(u.id, `${u.nombres} ${u.apellidos}`.trim());
    }

    return fichas.map((f) => {
      const aprobadaPor = aprobadaPorFicha.get(f.fichaId) ?? null;
      const firmadaPor = firmadaPorFicha.get(f.fichaId) ?? null;
      return {
        ...f,
        aprobadaPorNombre: aprobadaPor
          ? (nombresPorId.get(aprobadaPor) ?? null)
          : null,
        firmada: !!firmadaPor,
        firmadaPorNombre: firmadaPor
          ? (nombresPorId.get(firmadaPor) ?? null)
          : null,
      };
    });
  }

  /** El aprobador firmante marca una cadena ya aprobada como firmada por él:
   *  el próximo PDF exportado la lleva también bajo "Responsable de la
   *  revisión". No cambia `estado` — sigue 'aprobada'. */
  async firmarFinal(fichaId: string, usuarioId: string) {
    await this.exigirFirmaFinal(fichaId);
    const [ficha] = await this.db
      .select({ id: fichasMonitoreo.id, estado: fichasMonitoreo.estado })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');
    if (ficha.estado !== 'aprobada') {
      throw new BadRequestException(
        'Solo se pueden firmar cadenas ya aprobadas por gabinete.',
      );
    }
    await this.db
      .insert(historialFicha)
      .values({ fichaId, accion: 'firmada', usuarioId });
    return { firmada: true };
  }

  /** Deshace la firma final sobre una cadena (antes de exportarla) — borra
   *  el registro de `firmada`, no afecta `estado` ni la aprobación de gabinete. */
  async quitarFirmaFinal(fichaId: string) {
    await this.exigirFirmaFinal(fichaId);
    await this.db
      .delete(historialFicha)
      .where(
        and(
          eq(historialFicha.fichaId, fichaId),
          eq(historialFicha.accion, 'firmada'),
        ),
      );
    return { firmada: false };
  }

  /**
   * 422 si el programa de la ficha no tiene firma final en su preset. Una
   * ficha inexistente pasa: el método que llama responde su propio 404.
   */
  private async exigirFirmaFinal(fichaId: string) {
    const [fila] = await this.db
      .select({
        fichaId: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!fila) return;
    const preset = await presetDeProyecto(this.db, fila.proyectoId);
    if (!preset?.firmaFinal) {
      throw new UnprocessableEntityException(
        'El preset de este programa no tiene firma final de cadenas.',
      );
    }
  }

  /**
   * "Cadenas revisadas" del monitorista: sus fichas ya revisadas por gabinete,
   * tanto las aprobadas como las devueltas a corregir (con el motivo y quién la
   * revisó). Administrador/líder ven las de todo su programa.
   */
  async listarFichasRevisadasDeUsuario(
    usuarioId: string,
    rolNombre: string,
    usuarioProgramaId: string | null,
  ) {
    const condiciones = [
      inArray(fichasMonitoreo.estado, ['aprobada', 'observado']),
    ];
    const esSupervisor = ['administrador', 'lider_proyecto'].includes(
      rolNombre,
    );
    if (!esSupervisor) {
      condiciones.push(eq(fichasMonitoreo.creadoPor, usuarioId));
    } else if (rolNombre !== 'administrador' && usuarioProgramaId) {
      condiciones.push(eq(proyectos.programaId, usuarioProgramaId));
    }

    const fichas = await this.db
      .select({
        fichaId: fichasMonitoreo.id,
        estado: fichasMonitoreo.estado,
        fechaCampo: fichasMonitoreo.fechaCampo,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        codigoCadena: fichasMonitoreo.codigoCadena,
        proyectoId: fichasMonitoreo.proyectoId,
        proyectoCodigo: proyectos.codigo,
        proyectoNombre: proyectos.nombre,
        agenteNombre: nombreAgenteDeFicha,
        formularioDisenado: fichaConFormularioDisenado,
        updatedAt: fichasMonitoreo.updatedAt,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .where(and(...condiciones))
      .orderBy(desc(fichasMonitoreo.updatedAt))
      .limit(200);

    if (fichas.length === 0) return [];

    // Última acción de revisión por ficha (aprobada u observada) con su comentario.
    const historial = await this.db
      .select({
        fichaId: historialFicha.fichaId,
        accion: historialFicha.accion,
        comentario: historialFicha.comentario,
        fecha: historialFicha.fecha,
        revisorNombres: usuarios.nombres,
        revisorApellidos: usuarios.apellidos,
      })
      .from(historialFicha)
      .leftJoin(usuarios, eq(historialFicha.usuarioId, usuarios.id))
      .where(
        and(
          inArray(
            historialFicha.fichaId,
            fichas.map((f) => f.fichaId),
          ),
          inArray(historialFicha.accion, ['aprobada', 'observada']),
        ),
      )
      .orderBy(desc(historialFicha.fecha));

    const revisionPorFicha = new Map<string, (typeof historial)[number]>();
    for (const h of historial) {
      if (!revisionPorFicha.has(h.fichaId)) revisionPorFicha.set(h.fichaId, h);
    }

    return fichas.map((f) => {
      const rev = revisionPorFicha.get(f.fichaId);
      const nombre = [rev?.revisorNombres, rev?.revisorApellidos]
        .filter(Boolean)
        .join(' ')
        .trim();
      return {
        ...f,
        motivoObservacion:
          f.estado === 'observado' ? (rev?.comentario ?? null) : null,
        revisadaPor: nombre || null,
        revisadaEn: rev?.fecha ?? null,
      };
    });
  }

  /** Edición simple de los campos genéricos de una ficha desde la ventana de
   *  revisión del monitorista (allow-list, no toca datos_agente ni estado). */
  async actualizarCamposGenericosFicha(
    fichaId: string,
    dto: ActualizarCamposGenericosFichaDto,
  ) {
    const [fichaActual] = await this.assertFichaExiste(fichaId);
    if (['aprobada', 'anulado'].includes(fichaActual.estado)) {
      throw new BadRequestException(
        'No se puede editar una ficha aprobada o anulada.',
      );
    }

    const cambios: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    for (const [clave, valor] of Object.entries(dto)) {
      if (valor !== undefined) cambios[clave] = valor;
    }

    const [actualizada] = await this.db
      .update(fichasMonitoreo)
      .set(cambios)
      .where(eq(fichasMonitoreo.id, fichaId))
      .returning();

    // Completar campos desde la ventana de revisión también puede llevar la
    // ficha de Borrador a Pendiente (o devolverla a Borrador si se vacía algo).
    const estado = await this.recalcularEstadoFicha(fichaId);

    return estado && estado !== actualizada.estado
      ? { ...actualizada, estado }
      : actualizada;
  }

  /**
   * Elimina una firma ya capturada para permitir volver a capturarla en el
   * panel de firmas. Solo se permiten los roles `trabajador_evaluado` y
   * `cliente`: la firma del monitorista queda bloqueada una vez firmada porque
   * es la única obligatoria y quien avaló la ficha.
   */
  async eliminarFirmaCapturada(fichaId: string, rol: string) {
    await this.assertFichaExiste(fichaId);
    if (rol !== 'trabajador_evaluado' && rol !== 'cliente') {
      throw new BadRequestException(
        'Solo se pueden corregir las firmas del colaborador o del cliente/jefe SSOMAC.',
      );
    }

    await this.db
      .delete(fichaFirmas)
      .where(
        and(eq(fichaFirmas.fichaId, fichaId), eq(fichaFirmas.rolFirmante, rol)),
      );

    const estadoRecalculado = await this.recalcularEstadoFicha(fichaId, false);
    try {
      await this.cadenasCustodiaService.regenerarPdfDesdeFicha(fichaId);
    } catch {
      /* PDF opcional */
    }

    const resumen = await this.evaluarCompletitudFicha(fichaId);
    return {
      firmas: await this.listarFirmasFicha(fichaId),
      estado: estadoRecalculado ?? resumen.estado,
      listaParaPendiente: resumen.listaParaPendiente,
      camposFaltantes: resumen.camposFaltantes,
      firmasFaltantes: resumen.firmasFaltantes,
    };
  }

  async guardarFirmas(
    fichaId: string,
    dto: GuardarFirmasDto,
    usuarioId?: string | null,
  ) {
    const [fichaRow] = await this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        agenteId: fichasMonitoreo.agenteId,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        datosAgente: fichasMonitoreo.datosAgente,
        agenteNombre: nombreAgenteDeFicha,
        cadenaCustodiaId: fichasMonitoreo.cadenaCustodiaId,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!fichaRow) throw new NotFoundException('Ficha no encontrada');

    const datosAgente = { ...(fichaRow.datosAgente ?? {}) } as Record<
      string,
      unknown
    >;
    let monitoristaDefault =
      (datosAgente['monitorista'] as string | undefined) ?? null;

    if (dto.monitoristaPersonalId) {
      const [monAsignado] = await this.db
        .select({
          personalId: personal.id,
          nombres: personal.nombres,
          apellidos: personal.apellidos,
        })
        .from(proyectoPersonal)
        .innerJoin(personal, eq(proyectoPersonal.personalId, personal.id))
        .where(
          and(
            eq(proyectoPersonal.proyectoId, fichaRow.proyectoId),
            eq(proyectoPersonal.personalId, dto.monitoristaPersonalId),
            isNull(proyectoPersonal.fechaDesasignacion),
            ilike(proyectoPersonal.rolEnProyecto, '%monitorista%'),
          ),
        )
        .limit(1);

      if (!monAsignado) {
        throw new BadRequestException(
          'El monitorista seleccionado no está asignado a este proyecto.',
        );
      }

      datosAgente['monitoristaPersonalId'] = monAsignado.personalId;
      monitoristaDefault =
        `${monAsignado.apellidos}, ${monAsignado.nombres}`.trim();
      datosAgente['monitorista'] = monitoristaDefault;
    } else if (fichaRow.dniEvaluado) {
      const [monEvaluado] = await this.db
        .select({
          personalId: personal.id,
          nombres: personal.nombres,
          apellidos: personal.apellidos,
        })
        .from(proyectoPersonal)
        .innerJoin(personal, eq(proyectoPersonal.personalId, personal.id))
        .where(
          and(
            eq(proyectoPersonal.proyectoId, fichaRow.proyectoId),
            eq(personal.dni, fichaRow.dniEvaluado),
            isNull(proyectoPersonal.fechaDesasignacion),
            ilike(proyectoPersonal.rolEnProyecto, '%monitorista%'),
          ),
        )
        .limit(1);

      if (monEvaluado) {
        datosAgente['monitoristaPersonalId'] = monEvaluado.personalId;
        monitoristaDefault =
          `${monEvaluado.apellidos}, ${monEvaluado.nombres}`.trim();
        datosAgente['monitorista'] = monitoristaDefault;
      }
    }

    // Monitorista sin registro en `proyecto_personal` (usuario con rol
    // monitorista que no figura en el roster del proyecto): no hay `personalId`
    // que enlazar, pero la ficha igual tiene que registrar quién firmó, así que
    // se toma el nombre que viaja en la propia firma o, si no subió imagen (ya
    // no es obligatoria), el que el panel manda aparte en `nombreMonitorista`.
    if (!datosAgente['monitoristaPersonalId']) {
      const nombreFirmaMonitorista =
        dto.firmas
          .find((f) => f.rolFirmante === 'monitorista')
          ?.nombreFirmante?.trim() || dto.nombreMonitorista?.trim();
      if (nombreFirmaMonitorista) {
        monitoristaDefault = nombreFirmaMonitorista;
        datosAgente['monitorista'] = monitoristaDefault;
      }
    }

    const ahora = new Date().toISOString();
    const roles = new Set<string>();

    for (const entrada of dto.firmas) {
      if (roles.has(entrada.rolFirmante)) {
        throw new BadRequestException(
          `Firma duplicada para el rol ${entrada.rolFirmante}`,
        );
      }
      roles.add(entrada.rolFirmante);

      const url = guardarImagenFirmaPng(
        entrada.imagenBase64,
        fichaId,
        entrada.rolFirmante,
      );
      const nombreFirmante =
        entrada.nombreFirmante?.trim() ||
        (entrada.rolFirmante === 'trabajador_evaluado'
          ? fichaRow.nombreEvaluado
          : undefined) ||
        (entrada.rolFirmante === 'monitorista'
          ? monitoristaDefault
          : undefined) ||
        null;
      const dniFirmante =
        entrada.dniFirmante?.trim() ||
        (entrada.rolFirmante === 'trabajador_evaluado'
          ? fichaRow.dniEvaluado
          : null);

      await this.db
        .insert(fichaFirmas)
        .values({
          fichaId,
          rolFirmante: entrada.rolFirmante,
          nombreFirmante,
          dniFirmante,
          firmaImagenUrl: url,
          estadoFirma: 'capturada',
          firmadoEn: ahora,
        })
        .onConflictDoUpdate({
          target: [fichaFirmas.fichaId, fichaFirmas.rolFirmante],
          set: {
            nombreFirmante,
            dniFirmante,
            firmaImagenUrl: url,
            estadoFirma: 'capturada',
            firmadoEn: ahora,
          },
        });
    }

    await this.db
      .update(fichasMonitoreo)
      .set({ datosAgente, updatedAt: ahora })
      .where(eq(fichasMonitoreo.id, fichaId));

    // Ninguna firma es obligatoria (ver `resumenFirmasFicha`): la ficha está
    // completa cuando no le falta ningún campo, incluido el nombre del
    // monitorista. Se consulta la completitud real para no generar la cadena de
    // custodia ni el informe técnico de una ficha a medio llenar.
    const firmasCompletas = (await this.evaluarCompletitudFicha(fichaId))
      .listaParaPendiente;
    // Recalcula el estado: si la ficha ya quedó completa sube automáticamente a
    // Pendiente (Informes); si estaba en Informes y quedó incompleta al
    // editarla, vuelve a Borrador.
    // No se auto-promueve Borrador → Pendiente aquí: si la ficha queda completa,
    // el monitorista decide explícitamente (modal en el frontend) si la manda a
    // Informes o la deja en Borradores para revisarla. El regreso a Borrador por
    // campos incompletos sí ocurre siempre.
    const estadoRecalculado = await this.recalcularEstadoFicha(fichaId, false);

    // Si la ficha se completa y todavía no tiene
    // cadena de custodia (p. ej. nunca se dio clic en "Generar" desde el formulario),
    // se genera automáticamente para que el PDF quede disponible en Informes.
    try {
      if (firmasCompletas && !fichaRow.cadenaCustodiaId) {
        const cadena = await this.cadenasCustodiaService.generarDesdeFicha(
          fichaId,
          usuarioId ?? '',
        );
        await this.db
          .update(fichasMonitoreo)
          .set({ cadenaCustodiaId: cadena.id, updatedAt: ahora })
          .where(eq(fichasMonitoreo.id, fichaId));
      } else {
        // Regenera el PDF de la ficha con las firmas guardadas hasta el momento (completas
        // o parciales), para que "Generar"/"Guardar firmas" siempre refleje el estado real.
        await this.cadenasCustodiaService.regenerarPdfDesdeFicha(fichaId);
      }
    } catch {
      /* PDF opcional si no hay cadena (p. ej. sílice) */
    }

    // Sincroniza el Informe Técnico del agente sin esperar a que alguien dé clic en
    // "Generar"/"Actualizar": si ya existe un informe (y no está aprobado) se refresca
    // su última versión; si nunca se generó uno, se crea la primera versión automáticamente.
    if (firmasCompletas) {
      try {
        const sync =
          await this.informesService.sincronizarInformePendientePorFicha(
            fichaId,
          );
        if (!sync.actualizado && sync.motivo === 'sin_informe_generado') {
          let usuarioNombre = 'SIGMA — actualización automática';
          if (usuarioId) {
            const [u] = await this.db
              .select({
                nombres: schema.usuarios.nombres,
                apellidos: schema.usuarios.apellidos,
              })
              .from(schema.usuarios)
              .where(eq(schema.usuarios.id, usuarioId))
              .limit(1);
            if (u)
              usuarioNombre =
                `${u.nombres ?? ''} ${u.apellidos ?? ''}`.trim() ||
                usuarioNombre;
          }
          await this.informesService.generarInforme(
            { proyectoId: fichaRow.proyectoId, agenteId: fichaRow.agenteId },
            usuarioId ?? '',
            usuarioNombre,
          );
        }
      } catch {
        /* La sincronización del Informe Técnico no debe bloquear el guardado de firmas */
      }
    }

    // Informa al frontend si la ficha quedó completa (subió a Pendiente/Informes)
    // o si permanece en Borrador por campos/firmas faltantes, para que la UI
    // pueda avisar al usuario en vez de asumir siempre éxito total.
    const resumen = await this.evaluarCompletitudFicha(fichaId);
    return {
      firmas: await this.listarFirmasFicha(fichaId),
      estado: estadoRecalculado ?? resumen.estado,
      listaParaPendiente: resumen.listaParaPendiente,
      camposFaltantes: resumen.camposFaltantes,
      firmasFaltantes: resumen.firmasFaltantes,
    };
  }

  async marcarFirmasPendiente(fichaId: string, dto: FirmasPendienteDto) {
    const [fichaRow] = await this.db
      .select({
        id: fichasMonitoreo.id,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        datosAgente: fichasMonitoreo.datosAgente,
        agenteNombre: nombreAgenteDeFicha,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!fichaRow) throw new NotFoundException('Ficha no encontrada');

    const datosAgente = (fichaRow.datosAgente ?? {}) as Record<string, unknown>;
    const monitoristaNombre =
      dto.nombreMonitorista?.trim() ||
      (datosAgente['monitorista'] as string | undefined)?.trim() ||
      null;
    const clienteNombre =
      dto.nombreCliente?.trim() ||
      (datosAgente['cliente'] as string | undefined)?.trim() ||
      null;

    const plantillaPend = plantillaFichaCampoPorAgente(
      fichaRow.agenteNombre ?? '',
    );

    const pendientes: Array<{
      rolFirmante: 'trabajador_evaluado' | 'soma' | 'monitorista' | 'cliente';
      nombreFirmante: string | null;
      dniFirmante: string | null;
    }> = [];

    const colaboradorNoAplica = this.colaboradorNoAplicaEnFicha(
      plantillaPend,
      datosAgente,
    );
    if (colaboradorNoAplica) {
      pendientes.push({
        rolFirmante: 'trabajador_evaluado',
        nombreFirmante: 'NO APLICA',
        dniFirmante: null,
      });
    } else {
      pendientes.push({
        rolFirmante: 'trabajador_evaluado',
        nombreFirmante: fichaRow.nombreEvaluado,
        dniFirmante: fichaRow.dniEvaluado,
      });
    }

    if (plantillaPend === 'factores_disergonomicos') {
      pendientes.push({
        rolFirmante: 'monitorista',
        nombreFirmante: monitoristaNombre,
        dniFirmante: null,
      });
      pendientes.push({
        rolFirmante: 'cliente',
        nombreFirmante: clienteNombre,
        dniFirmante: null,
      });
    } else if (plantillaPend === 'sonometria') {
      // Sonometría firma con el rol 'cliente' (panel de firmas unificado), no con el
      // legacy 'soma'. Usar 'soma' aquí crearía una fila huérfana con nombre nulo que
      // no coincide con la fila real capturada, y el PDF podría mostrar esa fila vacía
      // en vez de la firma real de Jefe SSOMAC/Supervisor.
      pendientes.push({
        rolFirmante: 'cliente',
        nombreFirmante: clienteNombre,
        dniFirmante: null,
      });
      if (requiereFirmaMonitoristaEnFicha(plantillaPend, colaboradorNoAplica)) {
        pendientes.push({
          rolFirmante: 'monitorista',
          nombreFirmante: monitoristaNombre,
          dniFirmante: null,
        });
      }
    } else {
      pendientes.push({
        rolFirmante: 'soma',
        nombreFirmante: dto.nombreSoma?.trim() || null,
        dniFirmante: null,
      });
      if (requiereFirmaMonitoristaEnFicha(plantillaPend, colaboradorNoAplica)) {
        pendientes.push({
          rolFirmante: 'monitorista',
          nombreFirmante: monitoristaNombre,
          dniFirmante: null,
        });
      }
    }

    for (const p of pendientes) {
      await this.db
        .insert(fichaFirmas)
        .values({
          fichaId,
          rolFirmante: p.rolFirmante,
          nombreFirmante: p.nombreFirmante,
          dniFirmante: p.dniFirmante,
          firmaImagenUrl: null,
          estadoFirma: 'pendiente',
          firmadoEn: null,
        })
        .onConflictDoUpdate({
          target: [fichaFirmas.fichaId, fichaFirmas.rolFirmante],
          set: {
            nombreFirmante: p.nombreFirmante,
            dniFirmante: p.dniFirmante,
          },
        });
    }

    return this.listarFirmasFicha(fichaId);
  }

  async listarFirmasInforme(proyectoId: string, agenteId: string) {
    const fichas = await this.db
      .select({ id: fichasMonitoreo.id })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          eq(fichasMonitoreo.agenteId, agenteId),
        ),
      );

    if (!fichas.length) return [];

    const ids = fichas.map((f) => f.id);
    return this.db
      .select({
        fichaId: fichaFirmas.fichaId,
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        dniFirmante: fichaFirmas.dniFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
        estadoFirma: fichaFirmas.estadoFirma,
        firmadoEn: fichaFirmas.firmadoEn,
        fechaCampo: fichasMonitoreo.fechaCampo,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        datosAgente: fichasMonitoreo.datosAgente,
      })
      .from(fichaFirmas)
      .innerJoin(fichasMonitoreo, eq(fichaFirmas.fichaId, fichasMonitoreo.id))
      .where(
        and(
          inArray(fichaFirmas.fichaId, ids),
          eq(fichaFirmas.estadoFirma, 'capturada'),
        ),
      )
      .orderBy(desc(fichasMonitoreo.fechaCampo), fichaFirmas.rolFirmante);
  }

  private static readonly MAX_FOTOS_POR_FICHA = 10;

  async listarFotosFicha(fichaId: string) {
    await this.assertFichaExiste(fichaId);
    return this.db
      .select({
        id: fichaFotos.id,
        fichaId: fichaFotos.fichaId,
        fotoUrl: fichaFotos.fotoUrl,
        fotoNombre: fichaFotos.fotoNombre,
        orden: fichaFotos.orden,
        incluirInforme: fichaFotos.incluirInforme,
        createdAt: fichaFotos.createdAt,
      })
      .from(fichaFotos)
      .where(eq(fichaFotos.fichaId, fichaId))
      .orderBy(fichaFotos.orden, fichaFotos.createdAt);
  }

  async adjuntarFotoFicha(
    fichaId: string,
    archivo: Express.Multer.File,
    usuarioId?: string | null,
    fotoNombre?: string,
  ) {
    const [ficha] = await this.db
      .select({
        id: fichasMonitoreo.id,
        proyectoId: fichasMonitoreo.proyectoId,
        fechaCampo: fichasMonitoreo.fechaCampo,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    // `fotoNombre` identifica un slot único por ficha (Fotografía 1, Gráfico
    // histórico de ruido, etc.) — el frontend solo guarda un `File` a la vez
    // por campo, así que un re-upload debe REEMPLAZAR la foto anterior de ese
    // slot, no acumularla. Sin esto, `insertarImagenes` (que arma el Excel/PDF
    // exportado) siempre tomaba la primera coincidencia por nombre, así que
    // una foto vieja quedaba "pegada" para siempre en el export aunque el
    // monitorista subiera una corregida después.
    const nombreSlot = fotoNombre?.trim() || null;
    if (nombreSlot) {
      const anteriores = await this.db
        .select({ id: fichaFotos.id, fotoUrl: fichaFotos.fotoUrl })
        .from(fichaFotos)
        .where(
          and(
            eq(fichaFotos.fichaId, fichaId),
            eq(fichaFotos.fotoNombre, nombreSlot),
          ),
        );
      if (anteriores.length) {
        await this.db
          .delete(fichaFotos)
          .where(
            and(
              eq(fichaFotos.fichaId, fichaId),
              eq(fichaFotos.fotoNombre, nombreSlot),
            ),
          );
        // La cola transaccional de retención limpia los archivos tras comprobar
        // referencias compartidas y retenciones legales.
      }
    }

    const existentes = await this.db
      .select({ id: fichaFotos.id })
      .from(fichaFotos)
      .where(eq(fichaFotos.fichaId, fichaId));

    if (existentes.length >= MonitoreoService.MAX_FOTOS_POR_FICHA) {
      const rutaRechazada =
        archivo.path ??
        join(process.cwd(), 'uploads', 'monitoreo-fotos', archivo.filename);
      if (existsSync(rutaRechazada)) unlinkSync(rutaRechazada);
      throw new BadRequestException('Máximo 10 fotografías por ficha.');
    }

    const orden = existentes.length + 1;
    const fotoUrl = `/uploads/monitoreo-fotos/${archivo.filename}`;

    const [insertada] = await this.db
      .insert(fichaFotos)
      .values({
        fichaId,
        proyectoId: ficha.proyectoId,
        fechaCampo: ficha.fechaCampo,
        fotoUrl,
        fotoNombre: nombreSlot || archivo.originalname || null,
        orden,
        incluirInforme: true,
        subidoPor: usuarioId ?? null,
      })
      .returning({
        id: fichaFotos.id,
        fichaId: fichaFotos.fichaId,
        fotoUrl: fichaFotos.fotoUrl,
        fotoNombre: fichaFotos.fotoNombre,
        orden: fichaFotos.orden,
        incluirInforme: fichaFotos.incluirInforme,
        createdAt: fichaFotos.createdAt,
      });

    return insertada;
  }

  async actualizarFotoFicha(
    fichaId: string,
    fotoId: string,
    data: { fotoNombre?: string; incluirInforme?: boolean },
  ) {
    const [foto] = await this.db
      .select({ id: fichaFotos.id })
      .from(fichaFotos)
      .where(and(eq(fichaFotos.id, fotoId), eq(fichaFotos.fichaId, fichaId)))
      .limit(1);

    if (!foto) throw new NotFoundException('Fotografía no encontrada');

    const patch: Partial<typeof fichaFotos.$inferInsert> = {};
    if (data.fotoNombre !== undefined) {
      patch.fotoNombre = data.fotoNombre.trim() || null;
    }
    if (data.incluirInforme !== undefined) {
      patch.incluirInforme = data.incluirInforme;
    }

    const [actualizada] = await this.db
      .update(fichaFotos)
      .set(patch)
      .where(eq(fichaFotos.id, fotoId))
      .returning({
        id: fichaFotos.id,
        fichaId: fichaFotos.fichaId,
        fotoUrl: fichaFotos.fotoUrl,
        fotoNombre: fichaFotos.fotoNombre,
        orden: fichaFotos.orden,
        incluirInforme: fichaFotos.incluirInforme,
        createdAt: fichaFotos.createdAt,
      });

    return actualizada;
  }

  async eliminarFotoFicha(fichaId: string, fotoId: string) {
    const [foto] = await this.db
      .select({ id: fichaFotos.id, fotoUrl: fichaFotos.fotoUrl })
      .from(fichaFotos)
      .where(and(eq(fichaFotos.id, fotoId), eq(fichaFotos.fichaId, fichaId)))
      .limit(1);

    if (!foto) throw new NotFoundException('Fotografía no encontrada');

    // El trigger comprueba legal hold antes del borrado y encola el archivo.
    await this.db.delete(fichaFotos).where(eq(fichaFotos.id, fotoId));

    return { eliminada: true, id: fotoId };
  }

  /** El monitorista solo puede borrar sus propias fichas mientras sigan en
   *  borrador/observado (evita perder trabajo ajeno o una ficha ya aprobada).
   *  administrador, lider_proyecto y owner no tienen esa restricción. */
  async eliminarFicha(
    fichaId: string,
    usuarioId: string | null,
    rolNombre: string,
  ) {
    const [ficha] = await this.db
      .select({
        id: fichasMonitoreo.id,
        estado: fichasMonitoreo.estado,
        creadoPor: fichasMonitoreo.creadoPor,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const esSupervisor = ['administrador', 'lider_proyecto', 'owner'].includes(
      rolNombre,
    );
    if (!esSupervisor) {
      if (ficha.creadoPor !== usuarioId) {
        throw new ForbiddenException(
          'Solo puedes eliminar fichas que hayas creado tú.',
        );
      }
      if (!['borrador', 'observado'].includes(ficha.estado)) {
        throw new ForbiddenException(
          'Solo se pueden eliminar fichas en borrador u observadas. Esta ya fue aprobada.',
        );
      }
    }

    await this.db
      .delete(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId));
    return { eliminada: true, id: fichaId };
  }

  private async assertFichaExiste(fichaId: string) {
    const rows = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!rows.length) throw new NotFoundException('Ficha no encontrada');
    return rows;
  }

  async sincronizarOffline(fichas: CrearFichaDto[], usuarioId?: string | null) {
    const results: Awaited<ReturnType<typeof this.crearFicha>>[] = [];
    for (const dto of fichas) {
      const resuelta = await this.resolverPersonalParaSync(dto);
      const ficha = await this.crearFicha(
        { ...resuelta, pendienteOffline: true },
        usuarioId,
      );
      results.push(ficha);
    }
    return { sincronizadas: results.length, fichas: results };
  }

  private async resolverPersonalParaSync(
    dto: CrearFichaDto,
  ): Promise<CrearFichaDto> {
    const tipoReferencia = await this.obtenerTipoReferenciaAgente(dto.agenteId);
    if (tipoReferencia !== 'puesto') {
      return { ...dto, pendienteOffline: true };
    }
    if (!dto.dniEvaluado) {
      throw new BadRequestException(
        'DNI requerido para sincronizar ficha de trabajador',
      );
    }
    const encontrado = await this.buscarPersonalPorDni(
      dto.dniEvaluado,
      dto.proyectoId,
      dto.fechaCampo,
    );
    const nombreEvaluado = encontrado.nombreCompleto;
    if (!nombreEvaluado) {
      throw new BadRequestException(
        `El personal con DNI ${dto.dniEvaluado} no tiene nombre registrado`,
      );
    }
    return {
      ...dto,
      personalId: encontrado.id,
      nombreEvaluado,
      puestoEvaluado: encontrado.puestoReal ?? undefined,
      areaEvaluado: dto.areaEvaluado ?? encontrado.area ?? undefined,
      pendienteOffline: true,
    };
  }
}
