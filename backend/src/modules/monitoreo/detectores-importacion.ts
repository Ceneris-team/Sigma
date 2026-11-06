import { BadRequestException, ConflictException } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { equipos, tiposEquipo } from '../../db/schema/equipos';
import { auditoriaAcciones } from '../../db/schema/auth';
import { filtroPrograma, programaIdParaNuevo } from '../../common/programa-contexto';

type Origen = 'crowcon' | 'blackline';
export interface EleccionDetector {
  clave: string;
  equipoId?: string;
  numeroSerie?: string;
  registrar?: boolean;
}
export interface DetectorCatalogo {
  id: string;
  numeroSerie: string;
  marca: string | null;
  nombreModelo: string | null;
  activo: boolean;
}
export interface ArchivoDetector {
  nombreArchivo: string;
  leido: { esCsv: boolean; filas: Array<{ equipo: string }> } | null;
}
export interface DetectorPendiente {
  clave: string;
  origen: Origen;
  numeroSerie: string | null;
  archivos: string[];
}
export interface RevisionDetectores {
  catalogo: DetectorCatalogo[];
  pendientes: DetectorPendiente[];
}
export interface DetectorNuevo { numeroSerie: string; origen: Origen }
export interface AsignacionDetector {
  indice: number;
  anterior: string | null;
  numeroSerie: string;
  nuevo: DetectorNuevo | null;
}

const normalizar = (s: string) => s.trim().toLocaleLowerCase('en');
export function serieDetector(s: string): string {
  const serie = s.trim();
  if (!serie || serie.length > 60 || /[\u0000-\u001f\u007f]/.test(serie))
    throw new BadRequestException('La serie del detector debe tener entre 1 y 60 caracteres, sin caracteres de control.');
  return serie;
}
export function marcaCompatible(marca: string | null, origen: Origen): boolean {
  return !marca?.trim() || normalizar(marca).includes(origen);
}

/** Catálogo de inventario, con las mismas reglas de aislamiento que Equipos. */
export class DetectoresImportacion {
  constructor(private readonly db: PostgresJsDatabase<typeof schema>) {}

  async catalogo(db = this.db): Promise<DetectorCatalogo[]> {
    return db.select({ id: equipos.id, numeroSerie: equipos.numeroSerie, marca: equipos.marca,
      nombreModelo: equipos.nombreModelo, activo: equipos.activo })
      .from(equipos).innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(and(filtroPrograma(equipos.programaId), filtroPrograma(tiposEquipo.programaId),
        sql`(${tiposEquipo.nombre} ~* 'detector|gas|crowcon|blackline' OR ${equipos.marca} ~* 'crowcon|blackline')`))
      .orderBy(equipos.numeroSerie);
  }

  private solicitudes(archivos: ArchivoDetector[]) {
    const solicitudes = new Map<string, DetectorPendiente & { indices: number[] }>();
    archivos.forEach((a, indice) => {
      if (!a.leido || !a.leido.filas.length) return;
      const origen = a.leido.esCsv ? 'crowcon' : 'blackline';
      const series = a.leido.esCsv ? [null] : [...new Set(a.leido.filas.map((f) => serieDetector(f.equipo)))];
      for (const numeroSerie of series) {
        const clave = origen === 'crowcon' ? `archivo:${indice}` : `blackline:${numeroSerie}`;
        const solicitud = solicitudes.get(clave) ?? { clave, origen, numeroSerie, archivos: [], indices: [] };
        solicitud.archivos.push(a.nombreArchivo);
        solicitud.indices.push(indice);
        solicitudes.set(clave, solicitud);
      }
    });
    return [...solicitudes.values()];
  }

  async revisar(archivos: ArchivoDetector[]): Promise<RevisionDetectores> {
    const catalogo = await this.catalogo();
    return { catalogo, pendientes: this.solicitudes(archivos)
      .filter((s) => s.numeroSerie === null || !catalogo.some((e) =>
        normalizar(e.numeroSerie) === normalizar(s.numeroSerie!) && e.activo && marcaCompatible(e.marca, s.origen)))
      .map(({ indices: _indices, ...s }) => s) };
  }

  /** Valida TODO el lote antes de permitir escrituras. Blackline nunca se reasigna. */
  async planificar(archivos: ArchivoDetector[], elecciones: EleccionDetector[]): Promise<AsignacionDetector[]> {
    const solicitudes = this.solicitudes(archivos);
    const claves = new Set(solicitudes.map((s) => s.clave));
    if (new Set(elecciones.map((e) => e.clave)).size !== elecciones.length || elecciones.some((e) => !claves.has(e.clave)))
      throw new BadRequestException('La selección de detectores no corresponde a los archivos del lote.');
    if (!solicitudes.length) return [];
    const catalogo = await this.catalogo();
    const plan: AsignacionDetector[] = [];
    const marcasNuevas = new Map<string, Origen>();
    const seriesNuevas = new Map<string, string>();
    for (const s of solicitudes) {
      const eleccion = elecciones.find((e) => e.clave === s.clave);
      if (s.origen === 'blackline' && (eleccion?.equipoId || (eleccion?.numeroSerie && eleccion.numeroSerie !== s.numeroSerie)))
        throw new BadRequestException('El identificador de Blackline se toma del archivo y no se puede reemplazar.');
      if (eleccion?.equipoId && (eleccion.numeroSerie || eleccion.registrar))
        throw new BadRequestException('Selecciona un detector o registra su serie.');
      let numeroSerie = s.numeroSerie;
      let existente: DetectorCatalogo | undefined;
      if (s.origen === 'crowcon' && eleccion?.equipoId) {
        existente = catalogo.find((e) => e.id === eleccion.equipoId);
        if (!existente) throw new BadRequestException('El detector seleccionado no está disponible en el catálogo de este espacio.');
        numeroSerie = existente.numeroSerie;
      } else {
        numeroSerie = numeroSerie ?? (eleccion?.numeroSerie ? serieDetector(eleccion.numeroSerie) : null);
        if (numeroSerie) existente = catalogo.find((e) => normalizar(e.numeroSerie) === normalizar(numeroSerie!));
      }
      if (!numeroSerie) throw new ConflictException({ code: 'DETECTOR_REQUERIDO',
        message: `Selecciona un detector o registra su serie para ${s.archivos.join(', ')}.` });
      numeroSerie = serieDetector(numeroSerie);
      if (existente && (!existente.activo || !marcaCompatible(existente.marca, s.origen)))
        throw new BadRequestException(`El detector ${numeroSerie} está inactivo o pertenece a otra marca.`);
      if (!existente && !eleccion?.registrar) throw new ConflictException({ code: 'DETECTOR_NO_REGISTRADO',
        message: `El detector ${numeroSerie} no existe en el catálogo. Confirma su registro para importar.` });
      if (existente) numeroSerie = serieDetector(existente.numeroSerie);
      else {
        const claveSerie = normalizar(numeroSerie);
        numeroSerie = seriesNuevas.get(claveSerie) ?? numeroSerie;
        seriesNuevas.set(claveSerie, numeroSerie);
      }
      const anteriorOrigen = marcasNuevas.get(normalizar(numeroSerie));
      if (anteriorOrigen && anteriorOrigen !== s.origen)
        throw new BadRequestException(`La serie ${numeroSerie} no puede pertenecer a dos marcas.`);
      marcasNuevas.set(normalizar(numeroSerie), s.origen);
      for (const indice of s.indices) plan.push({ indice, anterior: s.numeroSerie, numeroSerie,
        nuevo: existente ? null : { numeroSerie, origen: s.origen } });
    }
    return plan;
  }

  /** Se ejecuta en la transacción que guarda las lecturas; cancelar no crea equipos. */
  async registrar(db: PostgresJsDatabase<typeof schema>, nuevos: DetectorNuevo[], usuarioId: string | null) {
    const unicos = [...new Map(nuevos.map((n) => [normalizar(n.numeroSerie), n])).values()]
      .sort((a, b) => a.numeroSerie.localeCompare(b.numeroSerie));
    if (!unicos.length) return;
    const programaId = programaIdParaNuevo();
    // Serializa el alta por ámbito para evitar duplicados, también con envíos simultáneos.
    await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`detector-importacion:${programaId ?? 'compartido'}`}, 0))`);
    for (const n of unicos) {
      const [existente] = await db.select().from(equipos).where(and(
        filtroPrograma(equipos.programaId), sql`lower(trim(${equipos.numeroSerie})) = ${normalizar(n.numeroSerie)}`));
      if (existente) {
        if (!existente.activo || !marcaCompatible(existente.marca, n.origen))
          throw new BadRequestException(`La serie ${n.numeroSerie} ya existe y no está disponible para ${n.origen}.`);
        if (existente.numeroSerie !== n.numeroSerie)
          throw new ConflictException(`La serie ${existente.numeroSerie} acaba de registrarse. Revisa los detectores y vuelve a importar para usar su identificador del catálogo.`);
        // No convertir silenciosamente otro instrumento del inventario en detector.
        const permitidos = await this.catalogo(db);
        if (!permitidos.some((e) => e.id === existente.id))
          throw new BadRequestException(`La serie ${n.numeroSerie} ya pertenece a otro equipo del catálogo.`);
        continue;
      }
      const buscarTipo = () => db.select({ id: tiposEquipo.id }).from(tiposEquipo).where(and(
        filtroPrograma(tiposEquipo.programaId), eq(tiposEquipo.nombre, 'Detector de gases'))).limit(1);
      let [tipo] = await buscarTipo();
      if (!tipo) {
        await db.execute(sql`INSERT INTO tipos_equipo (nombre, programa_id)
          VALUES ('Detector de gases', ${programaId}) ON CONFLICT DO NOTHING`);
        [tipo] = await buscarTipo();
      }
      if (!tipo) throw new BadRequestException('No se pudo registrar el tipo Detector de gases en el catálogo.');
      const [nuevo] = await db.insert(equipos).values({ tipoEquipoId: tipo.id, programaId,
        numeroSerie: n.numeroSerie, marca: n.origen === 'crowcon' ? 'Crowcon' : 'Blackline' }).returning();
      await db.insert(auditoriaAcciones).values({ usuarioId, accion: 'equipo.crear_importacion',
        tablaAfectada: 'equipos', registroId: nuevo.id,
        datosDespues: { numeroSerie: n.numeroSerie, marca: nuevo.marca, programaId } });
    }
  }
}

/** Multipart envía JSON: se valida también cuando el cliente evita la interfaz. */
export function leerEleccionesDetectores(valor: unknown): EleccionDetector[] {
  if (valor === undefined) return [];
  let datos: unknown;
  try { datos = typeof valor === 'string' ? JSON.parse(valor) : valor; }
  catch { throw new BadRequestException('La selección de detectores debe ser un JSON válido.'); }
  if (!Array.isArray(datos) || datos.length > 1000) throw new BadRequestException('La selección de detectores debe ser una lista.');
  for (const d of datos) {
    if (!d || typeof d !== 'object' || typeof d.clave !== 'string' || !d.clave || d.clave.length > 100 ||
      (d.equipoId !== undefined && (typeof d.equipoId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.equipoId))) ||
      (d.numeroSerie !== undefined && typeof d.numeroSerie !== 'string') ||
      (d.registrar !== undefined && typeof d.registrar !== 'boolean') ||
      Object.keys(d).some((k) => !['clave', 'equipoId', 'numeroSerie', 'registrar'].includes(k)))
      throw new BadRequestException('La selección de detectores tiene un formato inválido.');
    if (d.numeroSerie !== undefined) serieDetector(d.numeroSerie);
  }
  return datos as EleccionDetector[];
}
