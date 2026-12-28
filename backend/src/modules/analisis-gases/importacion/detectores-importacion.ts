import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../db/schema';
import { equipos, tiposEquipo } from '../../../db/schema/equipos';
import { gasDetectores, gasLecturas } from '../../../db/schema/monitoreo';
import { auditoriaAcciones } from '../../../db/schema/auth';
import {
  filtroPrograma,
  programaIdParaNuevo,
} from '../../../common/programa-contexto';

import type {
  DetectorCatalogo,
  DetectorPendiente,
  EleccionDetector,
  OrigenLecturas,
  RevisionDetectores,
} from '../analisis-datos.contrato';
import { PARSERS, parserDeOrigen } from './parsers/analisis-datos-parsers';
import { serieDetector } from './parsers/analisis-datos-parseo-comun';

export type {
  DetectorCatalogo,
  DetectorPendiente,
  EleccionDetector,
  RevisionDetectores,
} from '../analisis-datos.contrato';
export { serieDetector } from './parsers/analisis-datos-parseo-comun';

export interface ArchivoDetector {
  nombreArchivo: string;
  leido: {
    origen: OrigenLecturas;
    serieEnArchivo?: boolean;
    filas: Array<{ equipo: string }>;
    eventosDetectores?: Array<{ equipo: string }>;
  } | null;
}
export interface DetectorNuevo {
  numeroSerie: string;
  origen: OrigenLecturas;
}
export interface AsignacionDetector {
  seriesConHistorial?: string[];
  indice: number;
  anterior: string | null;
  numeroSerie: string;
  nuevo: DetectorNuevo | null;
}

const normalizar = (s: string) => s.trim().toLocaleLowerCase('en');

export function claveDeSerie(serie: string): string {
  const normalizada = normalizar(serie);
  return normalizada.replace(/[\s-]+/g, '') || normalizada;
}
const claveDeSerieSql = (columna: typeof equipos.numeroSerie) =>
  sql`coalesce(nullif(regexp_replace(lower(btrim(${columna})), '[[:space:]-]+', '', 'g'), ''), lower(btrim(${columna})))`;

/** Un equipo del inventario sin marca, o con la del fabricante del archivo. */
export function marcaCompatible(
  marca: string | null,
  origen: OrigenLecturas,
): boolean {
  return !marca?.trim() || normalizar(marca).includes(origen);
}

/** Las claves de los fabricantes conocidos, para reconocer un detector en el inventario. */
const PATRON_MARCAS = PARSERS.map((p) => p.origen).join('|');

/** Identidades disponibles en el catálogo de detectores y el inventario del espacio. */
export class DetectoresImportacion {
  constructor(private readonly db: PostgresJsDatabase<typeof schema>) {}

  /** SS-21 / DEF-47: resolver inventario duplicado sin exigir el módulo Equipos. */
  async desactivarDuplicado(id: string, usuarioId: string | null) {
    if (!usuarioId?.trim())
      throw new UnauthorizedException(
        'Identifica al usuario antes de resolver el detector.',
      );
    const programaId = programaIdParaNuevo();
    return this.db.transaction(async (tx) => {
      const [inicial] = await tx
        .select()
        .from(equipos)
        .where(and(eq(equipos.id, id), eq(equipos.programaId, programaId)))
        .limit(1);
      if (!inicial)
        throw new NotFoundException(
          'El detector no está disponible en este espacio.',
        );
      // Orden común de bloqueo: dos peticiones no pueden desactivar ambos equipos.
      const grupo = await tx
        .select()
        .from(equipos)
        .where(
          and(
            eq(equipos.programaId, programaId),
            sql`${claveDeSerieSql(equipos.numeroSerie)} = ${claveDeSerie(inicial.numeroSerie)}`,
          ),
        )
        .orderBy(equipos.id)
        .for('update');
      const catalogo = await this.catalogo(tx);
      const detector = grupo.find(
        (d) => d.id === id && catalogo.some((c) => c.id === d.id),
      );
      if (!detector)
        throw new NotFoundException(
          'El detector no está disponible en este espacio.',
        );
      const activos = grupo.filter(
        (d) => d.activo && catalogo.some((c) => c.id === d.id),
      );
      const ambiguo = PARSERS.some(
        (p) =>
          marcaCompatible(detector.marca, p.origen) &&
          activos.filter((d) => marcaCompatible(d.marca, p.origen)).length > 1,
      );
      if (!detector.activo || !ambiguo)
        throw new ConflictException(
          'Solo se puede desactivar un duplicado activo; debe quedar otro detector compatible activo. Vuelve a revisar.',
        );
      await tx
        .update(equipos)
        .set({ activo: false, updatedAt: sql`now()` })
        .where(and(eq(equipos.id, id), eq(equipos.programaId, programaId)));
      await tx.insert(auditoriaAcciones).values({
        usuarioId,
        accion: 'gas_detector.desactivar_duplicado',
        tablaAfectada: 'equipos',
        registroId: id,
        datosAntes: {
          programaId,
          numeroSerie: detector.numeroSerie,
          activo: true,
        },
        datosDespues: {
          programaId,
          numeroSerie: detector.numeroSerie,
          activo: false,
          origen: 'SS-21/DEF-47',
        },
      });
      return { id, numeroSerie: detector.numeroSerie, activo: false };
    });
  }

  async catalogo(db = this.db): Promise<DetectorCatalogo[]> {
    const inventario = await db
      .select({
        id: equipos.id,
        numeroSerie: equipos.numeroSerie,
        marca: equipos.marca,
        nombreModelo: equipos.nombreModelo,
        activo: equipos.activo,
      })
      .from(equipos)
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(
        and(
          filtroPrograma(equipos.programaId),
          filtroPrograma(tiposEquipo.programaId),
          sql`(${tiposEquipo.nombre} ~* ${`detector|gas|${PATRON_MARCAS}`} OR ${equipos.marca} ~* ${PATRON_MARCAS})`,
        ),
      )
      .orderBy(equipos.numeroSerie, equipos.id);
    const detectores = await db
      .select({
        id: gasDetectores.id,
        numeroSerie: gasDetectores.serie,
        marca: gasDetectores.marca,
        nombreModelo: gasDetectores.modelo,
      })
      .from(gasDetectores)
      .where(filtroPrograma(gasDetectores.programaId));

    // Una misma serie puede tener variantes de mayúsculas/espacios en el
    // inventario legado. Conservarlas para detectar ambigüedad, no elegir la primera.
    const catalogo: DetectorCatalogo[] = [...inventario];
    for (const detector of detectores) {
      const clave = claveDeSerie(detector.numeroSerie);
      const indices = catalogo.flatMap((e, i) =>
        claveDeSerie(e.numeroSerie) === clave ? [i] : [],
      );
      if (!indices.length) catalogo.push({ ...detector, activo: true });
      else
        for (const i of indices) {
          catalogo[i] = {
            ...catalogo[i],
            marca: catalogo[i].marca || detector.marca,
            nombreModelo: catalogo[i].nombreModelo || detector.nombreModelo,
          };
        }
    }
    return catalogo.sort((a, b) => a.numeroSerie.localeCompare(b.numeroSerie));
  }

  private solicitudes(archivos: ArchivoDetector[]) {
    const solicitudes = new Map<
      string,
      DetectorPendiente & { indices: number[] }
    >();
    archivos.forEach((a, indice) => {
      if (!a.leido) return;
      const registros = [
        ...a.leido.filas,
        ...(a.leido.eventosDetectores ?? []),
      ];
      if (!registros.length) return;
      const { origen } = a.leido;
      // Si el export no trae la serie (el CSV de Crowcon), cada archivo es un
      // detector por identificar; si la trae, se agrupa por serie entre archivos.
      const serieEnArchivo =
        a.leido.serieEnArchivo ?? parserDeOrigen(origen).serieEnArchivo;
      const series = serieEnArchivo
        ? [...new Set(registros.map((f) => serieDetector(f.equipo)))]
        : [null];
      for (const numeroSerie of series) {
        const clave = serieEnArchivo
          ? `${origen}:${numeroSerie}`
          : `archivo:${indice}`;
        const grupo =
          numeroSerie === null
            ? clave
            : `${origen}:${claveDeSerie(numeroSerie)}`;
        const solicitud = solicitudes.get(grupo) ?? {
          clave,
          origen,
          numeroSerie,
          archivos: [],
          indices: [],
        };
        if (!solicitud.indices.includes(indice)) {
          solicitud.archivos.push(a.nombreArchivo);
          solicitud.indices.push(indice);
        }
        solicitudes.set(grupo, solicitud);
      }
    });
    return [...solicitudes.values()];
  }

  async revisar(archivos: ArchivoDetector[]): Promise<RevisionDetectores> {
    const catalogo = await this.catalogo();
    return {
      catalogo,
      pendientes: this.solicitudes(archivos)
        .filter(
          (s) =>
            s.numeroSerie === null ||
            catalogo.filter(
              (e) =>
                claveDeSerie(e.numeroSerie) === claveDeSerie(s.numeroSerie!) &&
                e.activo &&
                marcaCompatible(e.marca, s.origen),
            ).length !== 1,
        )
        .map(({ clave, origen, numeroSerie, archivos }) => ({
          clave,
          origen,
          numeroSerie,
          archivos,
          ...(numeroSerie !== null &&
          catalogo.filter(
            (e) =>
              claveDeSerie(e.numeroSerie) === claveDeSerie(numeroSerie) &&
              e.activo &&
              marcaCompatible(e.marca, origen),
          ).length > 1
            ? { motivo: 'ambiguo' as const }
            : {}),
        })),
    };
  }

  /** Valida TODO el lote antes de permitir escrituras. La serie que trae el archivo nunca se reasigna. */
  async planificar(
    archivos: ArchivoDetector[],
    elecciones: EleccionDetector[],
  ): Promise<AsignacionDetector[]> {
    const solicitudes = this.solicitudes(archivos);
    const claves = new Set(solicitudes.map((s) => s.clave));
    if (
      new Set(elecciones.map((e) => e.clave)).size !== elecciones.length ||
      elecciones.some((e) => !claves.has(e.clave))
    )
      throw new BadRequestException(
        'La selección de detectores no corresponde a los archivos del lote.',
      );
    if (!solicitudes.length) return [];
    const catalogo = await this.catalogo();
    const plan: AsignacionDetector[] = [];
    const marcasNuevas = new Map<string, OrigenLecturas>();
    const seriesNuevas = new Map<string, string>();
    for (const s of solicitudes) {
      const eleccion = elecciones.find((e) => e.clave === s.clave);
      const parser = parserDeOrigen(s.origen);
      if (
        s.numeroSerie !== null &&
        (eleccion?.equipoId ||
          (eleccion?.numeroSerie && eleccion.numeroSerie !== s.numeroSerie))
      )
        throw new BadRequestException(
          `El identificador de ${parser.marca} se toma del archivo y no se puede reemplazar.`,
        );
      if (eleccion?.equipoId && (eleccion.numeroSerie || eleccion.registrar))
        throw new BadRequestException(
          'Selecciona un detector o registra su serie.',
        );
      let numeroSerie = s.numeroSerie;
      let existente: DetectorCatalogo | undefined;
      if (s.numeroSerie === null && eleccion?.equipoId) {
        existente = catalogo.find((e) => e.id === eleccion.equipoId);
        if (!existente)
          throw new BadRequestException(
            'El detector seleccionado no está disponible en el catálogo de este espacio.',
          );
        numeroSerie = existente.numeroSerie;
      } else {
        numeroSerie =
          numeroSerie ??
          (eleccion?.numeroSerie ? serieDetector(eleccion.numeroSerie) : null);
        if (numeroSerie) {
          const iguales = catalogo.filter(
            (e) => claveDeSerie(e.numeroSerie) === claveDeSerie(numeroSerie!),
          );
          existente =
            iguales.find(
              (e) => e.activo && marcaCompatible(e.marca, s.origen),
            ) ?? iguales[0];
        }
      }
      if (!numeroSerie)
        throw new ConflictException({
          code: 'DETECTOR_REQUERIDO',
          message: `Selecciona un detector o registra su serie para ${s.archivos.join(', ')}.`,
        });
      numeroSerie = serieDetector(numeroSerie);
      if (
        catalogo.filter(
          (e) =>
            claveDeSerie(e.numeroSerie) === claveDeSerie(numeroSerie!) &&
            e.activo &&
            marcaCompatible(e.marca, s.origen),
        ).length > 1
      ) {
        throw new ConflictException({
          code: 'DETECTOR_AMBIGUO',
          message: `Hay varios detectores activos con la serie ${numeroSerie}. Corrige las series duplicadas en el catálogo y vuelve a revisar los archivos.`,
        });
      }
      if (
        existente &&
        (!existente.activo || !marcaCompatible(existente.marca, s.origen))
      )
        throw new BadRequestException(
          `El detector ${numeroSerie} está inactivo o pertenece a otra marca.`,
        );
      if (!existente && !eleccion?.registrar)
        throw new ConflictException({
          code: 'DETECTOR_NO_REGISTRADO',
          message: `El detector ${numeroSerie} no existe en el catálogo. Confirma su registro para importar.`,
        });
      let seriesConHistorial: string[] | undefined;
      if (existente) {
        const vigente = serieDetector(existente.numeroSerie);
        const variantes = catalogo
          .filter(
            (e) =>
              !e.activo &&
              marcaCompatible(e.marca, s.origen) &&
              claveDeSerie(e.numeroSerie) === claveDeSerie(vigente),
          )
          .map((e) => serieDetector(e.numeroSerie))
          .filter((serie) => serie !== vigente);
        numeroSerie = vigente;
        if (variantes.length) {
          const historial = await this.db
            .selectDistinct({ equipo: gasLecturas.equipo })
            .from(gasLecturas)
            .where(
              and(
                filtroPrograma(gasLecturas.programaId),
                eq(gasLecturas.origen, s.origen),
                inArray(gasLecturas.equipo, [vigente, ...variantes]),
              ),
            );
          // Conservar el único historial del detector mantiene deduplicados los exports.
          if (historial.length === 1) numeroSerie = historial[0].equipo;
          if (historial.length > 1)
            seriesConHistorial = historial
              .map((h) => h.equipo)
              .filter((e) => e !== vigente)
              .sort();
        }
      } else {
        const claveSerie = claveDeSerie(numeroSerie);
        numeroSerie = seriesNuevas.get(claveSerie) ?? numeroSerie;
        seriesNuevas.set(claveSerie, numeroSerie);
      }
      const anteriorOrigen = marcasNuevas.get(claveDeSerie(numeroSerie));
      if (anteriorOrigen && anteriorOrigen !== s.origen)
        throw new BadRequestException(
          `La serie ${numeroSerie} no puede pertenecer a dos marcas.`,
        );
      marcasNuevas.set(claveDeSerie(numeroSerie), s.origen);
      for (const indice of s.indices)
        plan.push({
          indice,
          anterior: s.numeroSerie,
          ...(seriesConHistorial ? { seriesConHistorial } : {}),
          numeroSerie,
          nuevo: existente ? null : { numeroSerie, origen: s.origen },
        });
    }
    return plan;
  }

  /** Se ejecuta en la transacción que guarda las lecturas; cancelar no crea equipos. */
  async registrar(
    db: PostgresJsDatabase<typeof schema>,
    nuevos: DetectorNuevo[],
    usuarioId: string | null,
  ) {
    const unicos = [
      ...new Map(nuevos.map((n) => [claveDeSerie(n.numeroSerie), n])).values(),
    ].sort((a, b) => a.numeroSerie.localeCompare(b.numeroSerie));
    if (!unicos.length) return;
    const programaId = programaIdParaNuevo();
    // Serializa el alta por ámbito para evitar duplicados, también con envíos simultáneos.
    await db.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`detector-importacion:${programaId ?? 'compartido'}`}, 0))`,
    );
    const catalogo = await this.catalogo(db);
    for (const n of unicos) {
      const registrado = catalogo.find(
        (d) => claveDeSerie(d.numeroSerie) === claveDeSerie(n.numeroSerie),
      );
      if (registrado) {
        if (!registrado.activo || !marcaCompatible(registrado.marca, n.origen))
          throw new BadRequestException(
            `La serie ${n.numeroSerie} ya existe y no está disponible para ${n.origen}.`,
          );
        if (serieDetector(registrado.numeroSerie) !== n.numeroSerie)
          throw new ConflictException(
            `La serie ${registrado.numeroSerie} acaba de registrarse. Revisa los detectores y vuelve a importar para usar su identificador del catálogo.`,
          );
        continue;
      }
      const [existente] = await db
        .select()
        .from(equipos)
        .where(
          and(
            filtroPrograma(equipos.programaId),
            sql`${claveDeSerieSql(equipos.numeroSerie)} = ${claveDeSerie(n.numeroSerie)}`,
          ),
        );
      if (existente) {
        // No convertir silenciosamente otro instrumento del inventario en detector.
        throw new BadRequestException(
          `La serie ${n.numeroSerie} ya pertenece a otro equipo del catálogo.`,
        );
      }
      const buscarTipo = () =>
        db
          .select({ id: tiposEquipo.id })
          .from(tiposEquipo)
          .where(
            and(
              filtroPrograma(tiposEquipo.programaId),
              eq(tiposEquipo.nombre, 'Detector de gases'),
            ),
          )
          .limit(1);
      let [tipo] = await buscarTipo();
      if (!tipo) {
        await db.execute(sql`INSERT INTO tipos_equipo (nombre, programa_id)
          VALUES ('Detector de gases', ${programaId}) ON CONFLICT DO NOTHING`);
        [tipo] = await buscarTipo();
      }
      if (!tipo)
        throw new BadRequestException(
          'No se pudo registrar el tipo Detector de gases en el catálogo.',
        );
      const [nuevo] = await db
        .insert(equipos)
        .values({
          tipoEquipoId: tipo.id,
          programaId,
          numeroSerie: n.numeroSerie,
          marca: parserDeOrigen(n.origen).marca,
        })
        .returning();
      await db.insert(auditoriaAcciones).values({
        usuarioId,
        accion: 'equipo.crear_importacion',
        tablaAfectada: 'equipos',
        registroId: nuevo.id,
        datosDespues: {
          numeroSerie: n.numeroSerie,
          marca: nuevo.marca,
          programaId,
        },
      });
    }
  }
}

/** Multipart envía JSON: se valida también cuando el cliente evita la interfaz. */
export function leerEleccionesDetectores(valor: unknown): EleccionDetector[] {
  if (valor === undefined) return [];
  let datos: unknown;
  try {
    datos = typeof valor === 'string' ? JSON.parse(valor) : valor;
  } catch {
    throw new BadRequestException(
      'La selección de detectores debe ser un JSON válido.',
    );
  }
  if (!Array.isArray(datos) || datos.length > 1000)
    throw new BadRequestException(
      'La selección de detectores debe ser una lista.',
    );
  for (const elemento of datos as unknown[]) {
    const d = elemento as Record<string, unknown> | null;
    if (
      !d ||
      typeof d !== 'object' ||
      typeof d.clave !== 'string' ||
      !d.clave ||
      d.clave.length > 100 ||
      (d.equipoId !== undefined &&
        (typeof d.equipoId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            d.equipoId,
          ))) ||
      (d.numeroSerie !== undefined && typeof d.numeroSerie !== 'string') ||
      (d.registrar !== undefined && typeof d.registrar !== 'boolean') ||
      Object.keys(d).some(
        (k) => !['clave', 'equipoId', 'numeroSerie', 'registrar'].includes(k),
      )
    )
      throw new BadRequestException(
        'La selección de detectores tiene un formato inválido.',
      );
    if (d.numeroSerie !== undefined) serieDetector(d.numeroSerie);
  }
  return datos as EleccionDetector[];
}
