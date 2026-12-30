import { prepararCalculosFicha } from './calculos-ficha.util';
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
  fichaArchivosEquipo,
  fichasMonitoreo,
  historialFicha,
} from '../../db/schema/monitoreo';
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
  proyectoEquipos,
  tiposEquipo,
} from '../../db/schema/equipos';
import { personal, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { GuardarFichaDosimetriaDto } from './dto/guardar-ficha-dosimetria.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { CadenasCustodiaService } from '../cadenas-custodia/cadenas-custodia.service';
import { resolverAreaPersonal } from '../personal/personal-areas.constants';
import {
  filtroPersonalCompartidoCampo,
  filtroProyectoCompartidoCampo,
} from './personal-compartido-campo.util';
import { CodigosFichaService } from './codigos-ficha.service';
import { resolverSuperintendencia } from './superintendencia-sap.util';
import { construirSnapshotVersion } from './snapshot-version.util';
import { proyectoUsaPlantillaExcel } from '../../common/preset-programa';
import { filtroPrograma } from '../../common/programa-contexto';
import { usarInventarioDelEspacioEnCampo } from '../../common/equipos-campo';

const AGENTE_DOSIMETRIA = 'Dosimetría';

@Injectable()
export class MonitoreoDosimetriaService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly cadenasService: CadenasCustodiaService,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  async generarCodigoCadena(
    proyectoId: string,
    agenteId?: string,
    datosCadena?: {
      superintendencia?: string | null;
      seg?: string | null;
      puestoTrabajo?: string | null;
      personalId?: string | null;
      fechaCampo?: string | null;
    },
  ): Promise<{ codigoCadena: string }> {
    let id = agenteId;
    if (!id) {
      const [agente] = await this.db
        .select({ id: agentesMonitoreo.id })
        .from(agentesMonitoreo)
        .innerJoin(
          proyectos,
          and(
            eq(proyectos.id, proyectoId),
            eq(proyectos.programaId, agentesMonitoreo.programaId),
            eq(proyectos.tenantId, agentesMonitoreo.tenantId),
          ),
        )
        .where(eq(agentesMonitoreo.nombre, AGENTE_DOSIMETRIA))
        .limit(1);
      if (!agente)
        throw new NotFoundException('Agente Dosimetría no configurado');
      id = agente.id;
    }

    const usaPlantillaExcel = await proyectoUsaPlantillaExcel(
      this.db,
      proyectoId,
    );

    if (usaPlantillaExcel) {
      const codigoCadena =
        await this.codigosFichaService.generarCodigoCadenaPorDia(
          proyectoId,
          id,
          'DOS',
          datosCadena,
        );
      return { codigoCadena };
    }

    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      id,
      AGENTE_DOSIMETRIA,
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
      .where(eq(agentesMonitoreo.nombre, AGENTE_DOSIMETRIA))
      .limit(1);
    if (!agente)
      throw new NotFoundException('Agente Dosimetría no configurado');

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

    // El código de evaluación NO se reserva aquí: `generarCodigoCadena` avanza un
    // contador atómico, así que pedirlo al abrir el formulario quemaba un
    // correlativo en cada carga y en cada cambio de proyecto, aunque la ficha
    // nunca llegara a guardarse. `guardarFicha` lo genera cuando el DTO llega sin
    // código, que es el único momento en que existe una ficha real que numerar.
    const hoy = new Date().toISOString().slice(0, 10);

    return {
      agente,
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

  async validarEquipo(
    equipoId: string,
    proyectoId: string,
    categoriaEsperada: 'dosimetro' | 'calibrador' | 'otro',
    estricto: boolean,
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
      .where(
        and(
          eq(equipos.id, equipoId),
          eq(equipos.activo, true),
          filtroPrograma(equipos.programaId),
        ),
      )
      .limit(1);

    if (!row) {
      throw new BadRequestException('Equipo no encontrado o inactivo.');
    }

    const tipoNorm = row.tipoNombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    let categoria: 'dosimetro' | 'calibrador' | 'otro' = 'otro';
    if (tipoNorm.includes('dosimet')) categoria = 'dosimetro';
    else if (tipoNorm.includes('calibr')) categoria = 'calibrador';

    if (categoriaEsperada !== 'otro' && categoria !== categoriaEsperada) {
      throw new BadRequestException(
        `El equipo ${row.numeroSerie} no es un ${categoriaEsperada === 'dosimetro' ? 'dosímetro' : 'calibrador'}.`,
      );
    }

    const errores: string[] = [];
    if (estricto && !usarInventarioDelEspacioEnCampo()) {
      // La calibración se devuelve con su estado real; no impide generar la ficha.
      const [asig] = await this.db
        .select({ id: proyectoEquipos.id })
        .from(proyectoEquipos)
        .where(
          and(
            eq(proyectoEquipos.proyectoId, proyectoId),
            eq(proyectoEquipos.equipoId, equipoId),
            isNull(proyectoEquipos.fechaDevolucion),
          ),
        )
        .limit(1);
      if (!asig) {
        errores.push(
          `El equipo ${row.numeroSerie} no está asignado al proyecto seleccionado.`,
        );
      }
    }

    if (errores.length) {
      throw new BadRequestException(errores.join(' '));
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
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    }
  }

  private validarGenerar(dto: GuardarFichaDosimetriaDto) {
    this.validarHoras(dto.horaInicio, dto.horaFin);
    const d0 = dto.datosAgente ?? {};
    if (!dto.equipoId && !d0['numeroSerieDosimetro']) {
      throw new BadRequestException(
        'Debe registrar el dosímetro para generar la cadena.',
      );
    }
    if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
      throw new BadRequestException(
        'DNI y nombre del trabajador son obligatorios para generar la cadena.',
      );
    }
    const d = dto.datosAgente ?? {};
    const req = (k: string, label: string) => {
      const v = d[k];
      if (v === undefined || v === null || v === '') {
        throw new BadRequestException(
          `${label} es obligatorio para generar la cadena.`,
        );
      }
    };
    req('respuesta', 'Respuesta (SLOW/FAST)');
    req('tasaCambio', 'Tasa de cambio');
    req('ponderacion', 'Ponderación');
    req('precalibracionDb', 'Pre-calibración dB(A)');
    req('postcalibracionDb', 'Post-calibración dB(A)');
    req('periodoEvaluacion', 'Periodo de evaluación');
    req('estrategiaMuestreo', 'Estrategia de muestreo');
    const tareas = d['tareasMonitoreo'];
    const tieneTareas =
      Array.isArray(tareas) &&
      (tareas as Record<string, unknown>[]).some(
        (t) => t['descripcion'] || t['fuente'],
      );
    if (!tieneTareas && !d['actividadesMedicion'] && !d['fuentesRuido']) {
      throw new BadRequestException(
        'Ingrese al menos una tarea de monitoreo para generar la cadena.',
      );
    }
    if (dto.limitePermisible == null && d['lmp'] == null) {
      throw new BadRequestException(
        'Límite máximo permisible (LMP) es obligatorio.',
      );
    }
    if (dto.valorTwa == null && dto.valorMax == null) {
      throw new BadRequestException(
        'Ingrese al menos TWA o L máx para generar el reporte.',
      );
    }
  }

  async guardar(dto: GuardarFichaDosimetriaDto, usuarioId?: string | null) {
    await validarTrabajadorEvaluadoSiPresente(this.db, {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId,
      dniEvaluado: dto.dniEvaluado,
      fechaCampo: dto.fechaCampo,
    });

    const esEdicionRevision = dto.accion === 'editar_revision';
    if (esEdicionRevision && !dto.fichaId) {
      throw new BadRequestException(
        'Para editar en revisión se requiere el id de la ficha.',
      );
    }
    const estricto = dto.accion === 'generar';
    if (estricto) this.validarGenerar(dto);
    // El monitorista de campo entrega su ~70% con "Pasar a revisión" (sin la
    // validación estricta de "generar"): la ficha pasa de 'borrador' (privada,
    // solo él la ve) a 'pendiente_oficina' (cola compartida en "Por completar").
    const pasandoARevision = dto.accion === 'pasar_revision';

    if (dto.equipoId) {
      await this.validarEquipo(
        dto.equipoId,
        dto.proyectoId,
        'dosimetro',
        estricto,
      );
    }
    if (dto.calibradorEquipoId) {
      await this.validarEquipo(
        dto.calibradorEquipoId,
        dto.proyectoId,
        'calibrador',
        estricto,
      );
    }

    // El código de cadena NUNCA se toma del DTO: el frontend actual no lo
    // envía, pero si algún cliente viejo/con estado obsoleto (otra pestaña,
    // un bundle cacheado) lo manda igual, aceptarlo permite que un código
    // inválido (p. ej. del formato de San Martín) pise el real de la ficha —
    // ya pasó una vez, ver HANDOFF más reciente. Si la ficha ya existe, se
    // reutiliza el código que ya tiene en BD (nunca se regenera al editar,
    // para no quemar un correlativo nuevo en cada guardado); si es nueva, se
    // genera aquí, siempre en el servidor.
    let codigoCadenaExistente: string | null = null;
    let datosAgenteCampoExistente: unknown = null;
    if (dto.fichaId) {
      const [fila] = await this.db
        .select({
          codigoCadena: fichasMonitoreo.codigoCadena,
          datosAgenteCampo: fichasMonitoreo.datosAgenteCampo,
        })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, dto.fichaId))
        .limit(1);
      if (!fila) throw new NotFoundException('Ficha no encontrada');
      codigoCadenaExistente = fila.codigoCadena;
      datosAgenteCampoExistente = fila.datosAgenteCampo;
    }
    // Red de seguridad para lo capturado sin conexión: si el navegador salió a
    // campo con una copia del roster anterior al autocompletado, la
    // superintendencia llega vacía y aquí se deduce desde el colaborador. Se
    // resuelve ANTES del código de cadena porque ese código la lleva dentro
    // como tercer segmento.
    const superintendenciaSap = await resolverSuperintendencia(
      this.db,
      dto.personalId,
      dto.datosAgente?.['superintendencia'],
    );

    const codigoCadena =
      codigoCadenaExistente?.trim() ||
      (
        await this.generarCodigoCadena(dto.proyectoId, dto.agenteId, {
          superintendencia: superintendenciaSap,
          // El 4º segmento del código es el SEG de la sección A, no el puesto
          // SAP (ver la tabla de evidencia en CodigosFichaService). El puesto
          // queda de respaldo para fichas viejas sin `seg` en datosAgente.
          seg:
            typeof dto.datosAgente?.['seg'] === 'string'
              ? dto.datosAgente['seg']
              : null,
          puestoTrabajo: dto.puestoEvaluado ?? null,
          personalId: dto.personalId ?? null,
          fechaCampo: dto.fechaCampo,
        })
      ).codigoCadena;

    // Independiente de si `generarCodigoCadena` se llegó a invocar arriba (se
    // salta cuando la ficha ya trae código propio): hace falta saber si el
    // proyecto usa plantilla Excel para decidir más abajo si corresponde generar
    // la cadena de custodia de San Martín.
    const usaPlantillaExcel = await proyectoUsaPlantillaExcel(
      this.db,
      dto.proyectoId,
    );

    const datosCapturados = {
      ...dto.datosAgente,
      // Se persiste la deducida: sin esto, una ficha sincronizada desde campo
      // saldría con SUPERINTENDENCIA en blanco en el PDF y el Excel.
      ...(superintendenciaSap ? { superintendencia: superintendenciaSap } : {}),
      codigoCadena,
      calibradorEquipoId: dto.calibradorEquipoId ?? null,
    };
    const { datosAgente, agenteVersionId } = await prepararCalculosFicha(
      this.db,
      {
        fichaId: dto.fichaId,
        agenteId: dto.agenteId,
        proyectoId: dto.proyectoId,
        datosAgente: datosCapturados,
      },
    );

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

    // Dosimetría es el único agente de San Martín que comparte este servicio con
    // Cerro Verde, y el estado `completa` significa cosas distintas en cada uno:
    // en CV es "reporte generado", pero en SM es **Pendiente en Informes**, y a
    // Informes solo manda el monitorista desde el panel de firmas ("Guardar en
    // Borradores" / "Enviar a Informes"). Promoverla acá, al pulsar "Guardar y
    // firmas", la sacaba de sus Borradores antes de que llegara a elegir.
    // Hasta 2026-08-24 el error quedaba tapado: la firma del monitorista era
    // obligatoria, así que `recalcularEstadoFicha` encontraba la ficha
    // incompleta y la devolvía a Borrador. Al volverse opcional la firma, la
    // ficha se quedaba en `completa` y desaparecía de Borradores.
    const promuevePorGenerar = estricto && usaPlantillaExcel;
    const estado: 'completa' | 'pendiente_oficina' | 'borrador' =
      promuevePorGenerar
        ? 'completa'
        : pasandoARevision
          ? 'pendiente_oficina'
          : 'borrador';
    // Se congela la primera vez que la cadena sale de 'borrador' (al pasarla a
    // revisión, o si alguien la genera de un tirón sin pasar por ese paso).
    // Una vez fijada, nunca se vuelve a tocar — es "lo que dejó campo".
    const primeraSalidaDeBorrador =
      (pasandoARevision || estricto) && !datosAgenteCampoExistente;
    const valoresFila = {
      // En edición de revisión el estado NO se toca: la ficha sigue donde estaba
      // (completa/observado/aprobada) y solo cambian los datos corregidos.
      ...(esEdicionRevision ? {} : { estado }),
      proyectoId: dto.proyectoId,
      personalId: dto.personalId ?? null,
      vinculacionTipo: 'trabajador' as const,
      datosAgente,
      agenteVersionId,
      equipoId: dto.equipoId ?? null,
      agenteId: dto.agenteId,
      fechaCampo: dto.fechaCampo,
      horaInicio: dto.horaInicio,
      horaFin: dto.horaFin,
      dniEvaluado: dto.dniEvaluado ?? null,
      nombreEvaluado: (dto.nombreEvaluado ?? '').trim() || null,
      puestoEvaluado: dto.puestoEvaluado ?? null,
      areaEvaluado: dto.areaEvaluado ?? null,
      valorMin: dto.valorMin?.toString() ?? null,
      valorMax: dto.valorMax?.toString() ?? null,
      valorPico: dto.valorPico?.toString() ?? null,
      valorTwa: dto.valorTwa?.toString() ?? null,
      unidad: 'dB(A)',
      limitePermisible:
        limiteNum != null && !Number.isNaN(limiteNum)
          ? String(limiteNum)
          : null,
      superaLimite,
      notasCampo: dto.notasCampo ?? null,
      codigoCadena,
      updatedAt: new Date().toISOString(),
    };
    // El snapshot de cada etapa lleva `datosAgente` MÁS las columnas de fila
    // que el formulario también rehidrata (fecha, horas, colaborador,
    // Min/Máx/Pico/TWA, notas). Sin ellas, "Versión de campo" mostraba en vivo
    // lo que oficina escribió después. Ver `snapshot-version-cv.util.ts`.
    const snapshotVersion = construirSnapshotVersion(datosAgente, valoresFila);
    const valores = {
      ...valoresFila,
      // Snapshot de "versión oficina": se congela cada vez que la cadena pasa
      // por "Generar reporte", sin importar si ediciones de revisión
      // posteriores del gabinete cambian datosAgente después.
      ...(estricto
        ? {
            datosAgenteOficina: snapshotVersion,
            completadoPor: usuarioId ?? null,
            fechaCompletado: new Date().toISOString(),
          }
        : {}),
      // Snapshot de "versión campo" (ver primeraSalidaDeBorrador arriba).
      ...(primeraSalidaDeBorrador ? { datosAgenteCampo: snapshotVersion } : {}),
    };

    let fichaId = dto.fichaId;
    let cadenaCustodiaIdExistente: string | null = null;
    let estadoFinal: string = estado;
    if (fichaId) {
      const [existente] = await this.db
        .select({
          id: fichasMonitoreo.id,
          cadenaCustodiaId: fichasMonitoreo.cadenaCustodiaId,
          estado: fichasMonitoreo.estado,
        })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, fichaId))
        .limit(1);
      if (!existente) throw new NotFoundException('Ficha no encontrada');
      cadenaCustodiaIdExistente = existente.cadenaCustodiaId;
      // Un "Guardar borrador" sobre una ficha que ya avanzó de estado (completa,
      // observado, aprobada...) no debe retrocederla en silencio y sacarla de la
      // bandeja de revisión: solo "Guardar y generar reporte" (estricto) vuelve a
      // promoverla. Sin esto, reabrir una ficha ya generada para agregar/corregir
      // algo y guardarla sin querer como borrador la volvía invisible para gabinete.
      const conservarEstadoActual =
        esEdicionRevision ||
        (!promuevePorGenerar && existente.estado !== 'borrador');
      if (conservarEstadoActual) estadoFinal = existente.estado;
      const valoresSinEstado: Partial<typeof valores> = { ...valores };
      delete valoresSinEstado.estado;
      await this.db
        .update(fichasMonitoreo)
        .set(conservarEstadoActual ? valoresSinEstado : valores)
        .where(eq(fichasMonitoreo.id, fichaId));
      if (esEdicionRevision) {
        await this.db.insert(historialFicha).values({
          fichaId,
          accion: 'editada',
          usuarioId: usuarioId ?? null,
          comentario: dto.comentarioEdicion?.trim() || null,
        });
      }
    } else {
      const [nueva] = await this.db
        .insert(fichasMonitoreo)
        .values({
          ...valores,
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

    // `cadenasCustodia` (con su propio PDF "ficha de campo") es exclusivo de
    // San Martín — Cerro Verde exporta con `DosimetriaExportService`/`DosimetriaPdfExportService`
    // a partir de `codigoCadena`, sin usar esta tabla en absoluto. Generarla para CV
    // no solo era trabajo desperdiciado: `CadenasCustodiaService.generarDesdeFicha`
    // usa `pdfService.generar()` (el motor de SM) para cualquier agente que no sea
    // Dosimetría, que revienta con el shape de datos de CV y tumbaba TODA la
    // respuesta de "Guardar y generar reporte" — el monitorista veía un error aunque
    // la ficha ya hubiera quedado `completa` en BD.
    let cadena: Awaited<
      ReturnType<CadenasCustodiaService['generarDesdeFicha']>
    > | null = null;
    if (!usaPlantillaExcel) {
      if (fichaId && cadenaCustodiaIdExistente) {
        await this.cadenasService.regenerarPdfDesdeFicha(fichaId);
        cadena = await this.cadenasService.obtener(cadenaCustodiaIdExistente);
      } else if (estricto && fichaId) {
        cadena = await this.cadenasService.generarDesdeFicha(
          fichaId,
          usuarioId ?? '',
        );
        await this.db
          .update(fichasMonitoreo)
          .set({
            cadenaCustodiaId: cadena.id,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(fichasMonitoreo.id, fichaId));
      }
    }

    return {
      fichaId,
      codigoCadena,
      estado: estadoFinal,
      cadena,
      siguientePaso: estricto
        ? 'firmas'
        : esEdicionRevision
          ? 'revision'
          : pasandoARevision
            ? 'pendiente_oficina'
            : 'borrador',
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

    const graficaUrl = generarGraficaExposicionSvg(
      puntos,
      limitePermisible,
      archivoId,
      'dB(A)',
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
