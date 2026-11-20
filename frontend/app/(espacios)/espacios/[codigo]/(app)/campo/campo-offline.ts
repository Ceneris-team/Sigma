import { precachearFirmasMonitoristas } from './firmas-predefinidas';
import { nuevoId } from '@/lib/uuid';
import { getProgramaActivo } from '@/lib/programa-activo';
import {
  eliminarOffline,
  guardarOffline,
  listarMetaOffline,
  listarOffline,
  migrarDesdeLocalStorage,
  obtenerOffline,
  solicitarPersistenciaOffline,
  suscribirCambiosOffline,
  type MetaRegistro,
} from '@/lib/offline/almacen-offline';
import { getApiUrl } from '@/lib/api-url';

const API_URL = getApiUrl();

export const CACHE_KEYS = {
  agentes: 'campo_cache_v1_agentes',
  proyectos: 'campo_cache_v1_proyectos',
  tiposEquipo: 'campo_cache_v1_tipos_equipo',
  equipos: 'campo_cache_v1_equipos',
  equiposProyecto: 'campo_cache_v1_equipos_proyecto',
  personal: 'campo_cache_v1_personal',
  rosterProyecto: 'campo_cache_v1_roster_proyecto',
  /** Cola vieja en localStorage (texto plano). Solo se lee para migrarla al
   *  almacén cifrado (ver `asegurarMigracion`); ya no se escribe. */
  pendientes: 'fichas_pendientes',
  firmasListado: 'campo_cache_v1_firmas_listado',
  equiposFuenteVibracion: 'campo_cache_v1_equipos_fuente_vibracion',
} as const;

export type PersonalCache = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  nombreCompleto?: string;
  puestoReal?: string | null;
  area?: string | null;
  subArea?: string | null;
  proyecto?: string | null;
  proyectoId?: string | null;
  codigoEquipo?: string | null;
};

function readJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    /* quota excedida / modo privado: la escritura no se realizó */
    return false;
  }
}

export function readCatalogoCache<T>(key: string): T | null {
  return readJson<T>(key);
}

export function writeCatalogoCache<T>(key: string, value: T): void {
  writeJson(key, value);
}

export function cachePersonal(p: PersonalCache): void {
  const map = readJson<Record<string, PersonalCache>>(CACHE_KEYS.personal) ?? {};
  map[p.dni] = p;
  writeJson(CACHE_KEYS.personal, map);
}

export function getPersonalCached(dni: string): PersonalCache | null {
  const map = readJson<Record<string, PersonalCache>>(CACHE_KEYS.personal);
  return map?.[dni] ?? null;
}

export type EquipoProyectoCache = {
  id: string;
  numeroSerie: string;
  marca: string | null;
  modelo: string | null;
  tipoEquipoId?: string;
  tipoNombre: string;
  estadoCalibracion: string;
  estadoOperatividad?: string;
  fechaProximaCalibracion?: string | null;
};

export function cacheEquiposProyecto(proyectoId: string, equipos: EquipoProyectoCache[]): void {
  const map = readJson<Record<string, EquipoProyectoCache[]>>(CACHE_KEYS.equiposProyecto) ?? {};
  map[proyectoId] = equipos;
  writeJson(CACHE_KEYS.equiposProyecto, map);
}

export function getEquiposProyectoCached(proyectoId: string): EquipoProyectoCache[] {
  const map = readJson<Record<string, EquipoProyectoCache[]>>(CACHE_KEYS.equiposProyecto);
  return map?.[proyectoId] ?? [];
}

/** Busca, en el caché local de equipos del proyecto, un equipo por número de serie. */
export function buscarEquipoCacheado(proyectoId: string, numeroSerie: string): EquipoProyectoCache | null {
  const serie = numeroSerie.trim().toLowerCase();
  if (!serie || !proyectoId) return null;
  const equipos = getEquiposProyectoCached(proyectoId);
  return equipos.find((e) => e.numeroSerie.trim().toLowerCase() === serie) ?? null;
}

/** URL de búsqueda de equipos del monitoreo filtrada por proyecto (obligatorio en fichas de campo). */
export function urlEquiposMonitoreo(proyectoId: string, params?: { q?: string }): string {
  const qs = new URLSearchParams({ proyecto_id: proyectoId });
  if (params?.q?.trim()) qs.set('q', params.q.trim());
  return `/monitoreo/equipos?${qs}`;
}

/** Filtra equipos del caché local del proyecto según lo escrito (serie, marca o modelo). */
export function filtrarEquiposProyectoLocal(proyectoId: string, q?: string, limit = 20): EquipoProyectoCache[] {
  if (!proyectoId) return [];
  const equipos = getEquiposProyectoCached(proyectoId);
  const needle = q?.trim().toLowerCase();
  if (!needle) return equipos.slice(0, limit);
  return equipos
    .filter((e) => {
      const serie = e.numeroSerie.toLowerCase();
      const marca = (e.marca ?? '').toLowerCase();
      const modelo = (e.modelo ?? '').toLowerCase();
      return serie.startsWith(needle) || serie.includes(needle) || marca.includes(needle) || modelo.includes(needle);
    })
    .slice(0, limit);
}

export type RosterPersonalProyecto = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  area?: string | null;
};

export type SugerenciaDniProyecto = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  nombreCompleto?: string;
};

/**
 * Catálogo de equipos fuente de vibración (usado por la ficha de Vibración
 * Cuerpo Completo). Solo trae equipos para proyectos de sede TARMA — otros
 * proyectos devuelven `equipos: []` desde el backend.
 */
export type EquipoFuenteVibracionCache = {
  id: string;
  equipo: string;
  marca: string | null;
  modelo: string | null;
  codigo: string | null;
  codigoCliente: string | null;
  fechaFabricacion: string | null;
  fechaFuncionamiento: string | null;
  frecuenciaMantenimiento: string | null;
  fechaUltimoMantenimiento: string | null;
  tipoEquipo: string | null;
  empresaAlquiler: string | null;
};

export function cacheEquiposFuenteVibracion(
  proyectoId: string,
  equipos: EquipoFuenteVibracionCache[],
): void {
  const map =
    readJson<Record<string, EquipoFuenteVibracionCache[]>>(
      CACHE_KEYS.equiposFuenteVibracion,
    ) ?? {};
  map[proyectoId] = equipos;
  writeJson(CACHE_KEYS.equiposFuenteVibracion, map);
}

export function getEquiposFuenteVibracionCached(
  proyectoId: string,
): EquipoFuenteVibracionCache[] {
  const map = readJson<Record<string, EquipoFuenteVibracionCache[]>>(
    CACHE_KEYS.equiposFuenteVibracion,
  );
  return map?.[proyectoId] ?? [];
}

/**
 * Precarga el catálogo TARMA de equipos fuente de vibración para un proyecto.
 * Llamar tras `precargarRosterProyecto` (o al abrir la ficha de VCC). El
 * backend devuelve lista vacía si el proyecto no es de sede TARMA — cachear
 * el vacío es válido: significa "para este proyecto no aplica este catálogo".
 */
export async function precargarEquiposFuenteVibracion(
  proyectoId: string,
  fetchEquiposFuente: () => Promise<{ sede: string; equipos: EquipoFuenteVibracionCache[] }>,
): Promise<void> {
  if (!proyectoId) return;
  try {
    const { equipos } = await fetchEquiposFuente();
    cacheEquiposFuenteVibracion(proyectoId, equipos ?? []);
  } catch {
    /* sin conexión: se conserva el caché existente */
  }
}

export function cacheRosterProyecto(proyectoId: string, roster: RosterPersonalProyecto[]): void {
  const map = readJson<Record<string, RosterPersonalProyecto[]>>(CACHE_KEYS.rosterProyecto) ?? {};
  map[proyectoId] = roster;
  writeJson(CACHE_KEYS.rosterProyecto, map);
}

export function getRosterProyectoCached(proyectoId: string): RosterPersonalProyecto[] {
  const map = readJson<Record<string, RosterPersonalProyecto[]>>(CACHE_KEYS.rosterProyecto);
  return map?.[proyectoId] ?? [];
}

/** DNIs del proyecto cuyo número empieza con el prefijo escrito. */
export function sugerenciasDniLocales(proyectoId: string, q: string, limit = 20): SugerenciaDniProyecto[] {
  const prefix = q.trim().replace(/\D/g, '');
  if (!proyectoId || !prefix) return [];
  return getRosterProyectoCached(proyectoId)
    .filter((p) => p.dni.startsWith(prefix))
    .slice(0, limit)
    .map((p) => ({
      ...p,
      nombreCompleto: `${p.nombres} ${p.apellidos}`.trim(),
    }));
}

/** Filtra personal del caché local asignado al proyecto por prefijo de DNI. */
export function filtrarPersonalProyectoLocal(proyectoId: string, q: string, limit = 20): PersonalCache[] {
  if (!proyectoId || !q.trim()) return [];
  const prefix = q.trim().replace(/\D/g, '');
  if (!prefix) return [];
  const map = readJson<Record<string, PersonalCache>>(CACHE_KEYS.personal) ?? {};
  return Object.values(map)
    .filter((p) => p.proyectoId === proyectoId && p.dni.startsWith(prefix))
    .slice(0, limit);
}

/**
 * Precarga en localStorage el roster de personal y equipos asignados a un proyecto,
 * para que las fichas de campo de cualquier agente de higiene puedan reconocer
 * trabajadores (por DNI) y equipos (por número de serie) de ese proyecto sin conexión.
 * Si falla (sin red), no hace nada y conserva el caché existente.
 *
 * Optimizaciones:
 * - Si el roster ya está cacheado para este proyecto, evita refetch innecesario al
 *   navegar entre agentes del mismo proyecto.
 * - Escribe el mapa de personal en un solo JSON.stringify en lugar del O(n²) anterior
 *   (leer-modificar-escribir por cada trabajador).
 * - Cede el hilo principal al navegador antes de la escritura pesada para que la UI
 *   no se congele mientras procesa proyectos con miles de trabajadores.
 */
export async function precargarRosterProyecto(
  proyectoId: string,
  fetchPersonal: () => Promise<RosterPersonalProyecto[]>,
  fetchEquipos: () => Promise<EquipoProyectoCache[]>,
): Promise<void> {
  if (!proyectoId) return;

  try {
    const [personal, equipos] = await Promise.all([fetchPersonal(), fetchEquipos()]);

    // Ceder el hilo principal para que la UI responda antes de escribir en localStorage
    await new Promise<void>((resolve) => {
      if (typeof requestIdleCallback !== 'undefined') {
        requestIdleCallback(() => resolve(), { timeout: 3000 });
      } else {
        setTimeout(resolve, 0);
      }
    });

    // Escribir roster y equipos (datos pequeños, sin riesgo de freeze)
    cacheRosterProyecto(proyectoId, personal);
    cacheEquiposProyecto(proyectoId, equipos);

    // Escribir mapa de personal: una sola lectura + construcción en memoria + una sola escritura
    // Evita el O(n²) anterior de leer-modificar-escribir por cada trabajador
    const personalMap = readJson<Record<string, PersonalCache>>(CACHE_KEYS.personal) ?? {};
    for (const p of personal) {
      personalMap[p.dni] = {
        id: p.id,
        dni: p.dni,
        nombres: p.nombres,
        apellidos: p.apellidos,
        cargo: p.cargo,
        nombreCompleto: `${p.nombres} ${p.apellidos}`.trim(),
        puestoReal: p.cargo,
        area: p.area ?? null,
        proyectoId,
      };
    }
    writeJson(CACHE_KEYS.personal, personalMap);

    // Precargar también el catálogo de equipos fuente de vibración (TARMA).
    // El endpoint devuelve `equipos: []` para proyectos que no son de sede
    // TARMA, así que cachear el vacío también es correcto — significa
    // "no aplica catálogo para este proyecto". Fuego-y-olvido: si falla la
    // red, se conserva el caché existente y VCC funciona sin autocompletar.
    void precargarCatalogoTarmaFireAndForget(proyectoId);
  } catch {
    /* sin conexión: se conserva el caché existente */
  }
}

async function precargarCatalogoTarmaFireAndForget(proyectoId: string): Promise<void> {
  try {
    const res = await fetch(
      `${API_URL}/monitoreo/vibracion-cuerpo-completo/equipos-fuente?proyecto_id=${encodeURIComponent(proyectoId)}`,
      { credentials: 'include' },
    );
    if (!res.ok) return;
    const data = (await res.json()) as { sede?: string; equipos?: EquipoFuenteVibracionCache[] };
    cacheEquiposFuenteVibracion(proyectoId, data.equipos ?? []);
  } catch {
    /* sin conexión: se conserva el caché existente */
  }
}

/** Espacio (programa) al que pertenece una ficha guardada offline. Se anota en
 *  `_sync` al guardarla; las fichas anteriores a este campo no lo traen y se
 *  consideran de la plataforma compartida (SM/CV), nunca de un demo. */
type EspacioFichaOffline = { programa: string | null; programaEsDemo: boolean };

function espacioActivoOffline(): EspacioFichaOffline {
  const activo = getProgramaActivo();
  return { programa: activo?.codigo ?? null, programaEsDemo: activo?.esDemo ?? false };
}

/** El almacén offline es por dispositivo, pero cada espacio solo ve lo suyo:
 *  un demo, únicamente las fichas guardadas dentro de ese demo; SM/CV (o sin
 *  espacio activo), todo lo que no sea de un demo. */
function esDelEspacioActivo(propio: EspacioFichaOffline): boolean {
  const activo = espacioActivoOffline();
  if (activo.programaEsDemo) return propio.programa === activo.programa;
  return !propio.programaEsDemo;
}

/**
 * HU-27 — opción B del criterio 2 (sync en segundo plano):
 *  - `revision`: el monitorista aún tiene que revisarla. NO se sube sola; se
 *    sincroniza a mano desde "Sincronización Offline" (comportamiento previo).
 *  - `lista`: el monitorista la dio por revisada. Se sube SOLA en cuanto vuelve
 *    la conexión, desde cualquier pantalla de la app.
 * En ambos casos llega al servidor como borrador (o con la acción original).
 */
export type EstadoEnvioFicha = 'revision' | 'lista';

/** Metadatos de sincronización que viajan con la ficha en el dispositivo. */
interface InfoSync {
  id: string;
  programa?: string | null;
  programaEsDemo?: boolean;
  endpoint?: string | null;
  tipoAgente?: string;
  resumen?: string;
  fechaCampo?: string | null;
  guardadoEn?: string;
  accion?: string;
  firmas?: FirmaOfflineCapturada[];
  fotos?: FotoOfflineCapturada[];
  // HU-27
  envio?: EstadoEnvioFicha;
  ultimoError?: string | null;
  /** Id de la ficha ya creada en el servidor: si la subida se cortó después de
   *  crearla, el reintento solo completa firmas/fotos en vez de recrearla. */
  fichaIdServidor?: string | null;
  firmasSubidas?: boolean;
  /** Índices de `fotos` que ya se subieron. */
  fotosSubidas?: number[];
}

type FichaOffline = Record<string, unknown> & { _sync: InfoSync };

/** Colección cifrada (IndexedDB) de las fichas de San Martín. Distinta de la
 *  de Cerro Verde (`modules/cerro-verde/cv-offline.ts`). */
const COLECCION = 'campo-sm-fichas';

function metaDe(sync: InfoSync): MetaRegistro {
  return {
    programa: sync.programa ?? null,
    programaEsDemo: sync.programaEsDemo ?? false,
    envio: sync.envio ?? 'revision',
    conError: !!sync.ultimoError,
  };
}

function espacioDeMeta(meta: MetaRegistro): EspacioFichaOffline {
  return {
    programa: typeof meta.programa === 'string' ? meta.programa : null,
    programaEsDemo: meta.programaEsDemo === true,
  };
}

/** Pasa la cola vieja de localStorage (texto plano) al almacén cifrado. */
function asegurarMigracion(): Promise<void> {
  return migrarDesdeLocalStorage<Record<string, unknown>>(CACHE_KEYS.pendientes, COLECCION, (ficha) => {
    const previo = (ficha._sync as Partial<InfoSync> | undefined) ?? {};
    const sync: InfoSync = { ...previo, id: previo.id ?? nuevoId(), envio: 'revision' };
    return { id: sync.id, valor: { ...ficha, _sync: sync }, meta: metaDe(sync) };
  });
}

async function leerEntradasDelEspacio(): Promise<FichaOffline[]> {
  await asegurarMigracion();
  const entradas = await listarOffline<FichaOffline>(COLECCION);
  return entradas.filter((e) => esDelEspacioActivo(espacioDeMeta(e.meta))).map((e) => e.valor);
}

async function leerFicha(id: string): Promise<FichaOffline | null> {
  await asegurarMigracion();
  const entrada = await obtenerOffline<FichaOffline>(COLECCION, id);
  if (!entrada || !esDelEspacioActivo(espacioDeMeta(entrada.meta))) return null;
  return entrada.valor;
}

function escribirFicha(ficha: FichaOffline): Promise<void> {
  return guardarOffline(COLECCION, ficha._sync.id, ficha, metaDe(ficha._sync));
}

/** Fichas pendientes del espacio activo (ver `esDelEspacioActivo`). */
export async function getFichasPendientes(): Promise<Record<string, unknown>[]> {
  return leerEntradasDelEspacio();
}

export interface ConteoPendientes {
  total: number;
  listas: number;
  conError: number;
}

/** Conteo sin descifrar (solo lee la parte en claro): para badges. */
export async function contarFichasPendientes(): Promise<ConteoPendientes> {
  await asegurarMigracion();
  const metas = (await listarMetaOffline(COLECCION)).filter((m) => esDelEspacioActivo(espacioDeMeta(m.meta)));
  return {
    total: metas.length,
    listas: metas.filter((m) => m.meta.envio === 'lista').length,
    conError: metas.filter((m) => m.meta.conError === true).length,
  };
}

/** Suscribe a cualquier cambio de la cola (en esta y en otras pestañas). */
export function suscribirFichasPendientes(alCambiar: () => void): () => void {
  return suscribirCambiosOffline(COLECCION, alCambiar);
}

/**
 * Prepara fichas pendientes para enviar al endpoint de sync.
 * - Quita campos que el servidor resuelve por DNI (nombreEvaluado, puestoEvaluado, personalId).
 * - Mueve campos que solo aceptan endpoints especializados (calibradorEquipoId) a datosAgente,
 *   donde el backend los almacena de todas formas. Esto garantiza compatibilidad con fichas
 *   guardadas offline antes de esta corrección.
 */
export function prepararFichasParaSync(
  fichas: Record<string, unknown>[],
): Record<string, unknown>[] {
  const CAMPOS_A_MOVER_EN_DATOS_AGENTE = ['calibradorEquipoId'] as const;

  return fichas.map((ficha) => {
    const copia = { ...ficha };
    delete copia.nombreEvaluado;
    delete copia.puestoEvaluado;
    delete copia.personalId;
    delete copia._sync;
    if (!copia.dniEvaluado && !copia.vinculacionTipo) {
      copia.vinculacionTipo = 'punto_fisico';
    }

    for (const campo of CAMPOS_A_MOVER_EN_DATOS_AGENTE) {
      if (copia[campo] !== undefined) {
        copia.datosAgente = {
          ...(typeof copia.datosAgente === 'object' && copia.datosAgente !== null
            ? (copia.datosAgente as Record<string, unknown>)
            : {}),
          [campo]: copia[campo],
        };
        delete copia[campo];
      }
    }

    return copia;
  });
}

export type ResultadoGuardadoOffline = { ok: true; id: string } | { ok: false; error: string };

/**
 * Guarda la ficha cifrada en el dispositivo (IndexedDB). Si no se pudo, devuelve
 * el motivo para que el formulario avise: la ficha NO quedó guardada.
 *
 * `envioAutomatico`: el monitorista ya la revisó y quiere que se suba sola al
 * volver la conexión (estado `lista`). Por defecto queda `revision`.
 */
export async function guardarFichaPendiente(
  ficha: Record<string, unknown>,
  opciones: { envioAutomatico?: boolean } = {},
): Promise<ResultadoGuardadoOffline> {
  const base = (ficha._sync as InfoSync | undefined)?.id ? ficha : construirFichaOfflinePendiente(ficha);
  const sync: InfoSync = {
    ...(base._sync as InfoSync),
    envio: opciones.envioAutomatico ? 'lista' : 'revision',
  };
  const lista: FichaOffline = { ...base, _sync: sync };
  try {
    await escribirFicha(lista);
    void solicitarPersistenciaOffline();
    // Lista para envío y hay red (la API solo estaba caída un momento): subirla ya.
    if (sync.envio === 'lista') void sincronizarFichasListas().catch(() => {});
    return { ok: true, id: sync.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'No se pudo guardar la ficha en este dispositivo.' };
  }
}

/** Campos usados solo en el payload de guardado online que la API de creación
 *  de ficha (CrearFichaDto) no acepta (whitelist estricto). */
const CAMPOS_FICHA_NO_PERMITIDOS = ['accion', 'fichaId', 'codigoCadena'] as const;

/** Etiqueta legible por endpoint especializado, para mostrar en "Pendientes de sincronizar". */
const ETIQUETA_POR_ENDPOINT: Record<string, string> = {
  '/monitoreo/fichas/sonometria': 'Sonometría',
  '/monitoreo/fichas/dosimetria': 'Dosimetría',
  '/monitoreo/fichas/estres-termico-frio': 'Estrés Térmico por Frío',
  '/monitoreo/fichas/estres-termico-calor': 'Estrés Térmico por Calor',
  '/monitoreo/fichas/vibracion-mano-brazo': 'Vibración Mano-Brazo',
  '/monitoreo/fichas/vibracion-cuerpo-completo': 'Vibración Cuerpo Completo',
  '/monitoreo/fichas/biologicos': 'Biológicos',
  '/monitoreo/fichas/disergonomicos': 'F. Disergonómicos',
  '/monitoreo/fichas/psicosocial': 'F. Psicosociales',
  '/monitoreo/fichas/gases': 'Gases',
  '/monitoreo/fichas/iluminacion': 'Iluminación',
  '/monitoreo/fichas/radiacion-uv': 'Radiación UV',
  '/monitoreo/fichas/uso-pantallas': 'Uso de Pantallas',
  '/monitoreo/fichas/silice': 'Sílice',
  '/monitoreo/fichas/particulas-inhalables': 'Partículas Inhalables',
  '/monitoreo/fichas/particulas-respirables': 'Partículas Respirables',
  '/monitoreo/fichas/humos-metalicos': 'Humos Metálicos',
};

function resumenDeFicha(ficha: Record<string, unknown>): string {
  const datosAgente =
    typeof ficha.datosAgente === 'object' && ficha.datosAgente !== null
      ? (ficha.datosAgente as Record<string, unknown>)
      : {};
  const candidato =
    (ficha.puntoMonitoreo as string) ||
    (ficha.areaEvaluada as string) ||
    (datosAgente.areaEvaluada as string) ||
    (ficha.nombreEvaluado as string) ||
    (ficha.dniEvaluado as string) ||
    (ficha.puestoEvaluado as string);
  return typeof candidato === 'string' && candidato.trim() ? candidato.trim() : 'Ficha de campo';
}

/**
 * Convierte el payload de guardado de un formulario de ficha de campo (cualquier
 * agente de higiene) en un objeto válido para `guardarFichaPendiente` / sync:
 * quita campos que CrearFichaDto rechaza y marca `pendienteOffline: true`.
 *
 * Campos como `calibradorEquipoId` no existen en CrearFichaDto pero sí en los
 * endpoints especializados (dosimetría, silice, sonometría). Se mueven dentro de
 * `datosAgente` para que el sync genérico los conserve en la BD como JSONB.
 *
 * Si se indica `endpoint`, la ficha se sincronizará llamando directamente a ese
 * endpoint especializado (en vez del sync genérico), preservando código de cadena
 * y validaciones propias del agente.
 *
 * Si se indican `firmas` (capturadas en campo sin conexión), se guardan junto a la
 * ficha y se suben automáticamente al backend justo después de que la ficha se
 * cree en la sincronización (ver `sincronizarFichasPendientes`).
 */
export interface FirmaOfflineCapturada {
  rolFirmante: string;
  imagenBase64: string;
  nombreFirmante?: string;
  dniFirmante?: string;
}

export interface FotoOfflineCapturada {
  nombre: string;
  base64: string;
}

/** Convierte un File de input[type=file] a data URL base64, para poder
 *  guardarlo en el almacén offline (los File no son serializables a JSON). */
export function fileABase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function construirFichaOfflinePendiente(
  datos: Record<string, unknown>,
  endpoint?: string,
  firmas?: FirmaOfflineCapturada[],
  fotos?: FotoOfflineCapturada[],
): Record<string, unknown> {
  const ficha: Record<string, unknown> = { ...datos, pendienteOffline: true };
  const accionOriginal = typeof ficha.accion === 'string' ? ficha.accion : undefined;
  // `accion` se guarda aparte (en `_sync`) y se repone al subir. `fichaId` y
  // `codigoCadena` solo se quitan para el sync genérico (CrearFichaDto no los
  // acepta): los endpoints especializados SÍ, y con `fichaId` un borrador del
  // servidor editado sin conexión se ACTUALIZA en vez de duplicarse.
  delete ficha.accion;
  if (!endpoint) for (const campo of CAMPOS_FICHA_NO_PERMITIDOS) delete ficha[campo];
  if (!ficha.fichaId) delete ficha.fichaId;
  if (!ficha.codigoCadena) delete ficha.codigoCadena;
  if (!ficha.personalId) delete ficha.personalId;

  // Mover campos top-level que solo aceptan endpoints especializados al
  // interior de datosAgente. Solo aplica cuando la ficha se sincronizará por
  // el endpoint genérico (sin endpoint especializado): los endpoints
  // especializados sí aceptan estos campos en el nivel superior, así que
  // moverlos ahí los perdería al sincronizar.
  if (!endpoint) {
    const CAMPOS_A_MOVER_EN_DATOS_AGENTE = ['calibradorEquipoId'] as const;
    for (const campo of CAMPOS_A_MOVER_EN_DATOS_AGENTE) {
      if (ficha[campo] !== undefined) {
        ficha.datosAgente = {
          ...(typeof ficha.datosAgente === 'object' && ficha.datosAgente !== null
            ? (ficha.datosAgente as Record<string, unknown>)
            : {}),
          [campo]: ficha[campo],
        };
        delete ficha[campo];
      }
    }
  }

  const sync: InfoSync = {
    id: nuevoId(),
    // Espacio en el que se guardó: un demo solo ve sus propias fichas offline.
    ...espacioActivoOffline(),
    endpoint: endpoint ?? null,
    tipoAgente: endpoint ? ETIQUETA_POR_ENDPOINT[endpoint] ?? 'Ficha de campo' : 'Ficha de campo',
    resumen: resumenDeFicha(ficha),
    fechaCampo: (ficha.fechaCampo as string | undefined) ?? null,
    guardadoEn: new Date().toISOString(),
    accion: accionOriginal,
    firmas: firmas && firmas.length > 0 ? firmas : undefined,
    fotos: fotos && fotos.length > 0 ? fotos : undefined,
    envio: 'revision',
  };
  ficha._sync = sync;

  return ficha;
}

export interface ResumenFichaPendiente {
  id: string;
  tipoAgente: string;
  resumen: string;
  fechaCampo: string | null;
  guardadoEn: string;
  envio: EstadoEnvioFicha;
  ultimoError: string | null;
  /** La ficha ya existe en el servidor; solo faltan firmas o fotos. */
  creadaEnServidor: boolean;
}

/** Lista liviana de fichas guardadas en el dispositivo, para mostrar en UI
 *  (p. ej. tarjeta "Pendiente de sincronizar" en Firmas Pendientes). */
export async function obtenerResumenFichasPendientes(): Promise<ResumenFichaPendiente[]> {
  return (await leerEntradasDelEspacio()).map((ficha) => {
    const sync = ficha._sync;
    return {
      id: sync.id,
      tipoAgente: sync.tipoAgente ?? 'Ficha de campo',
      resumen: sync.resumen ?? resumenDeFicha(ficha),
      fechaCampo: sync.fechaCampo ?? (ficha.fechaCampo as string | null) ?? null,
      guardadoEn: sync.guardadoEn ?? new Date().toISOString(),
      envio: sync.envio ?? 'revision',
      ultimoError: sync.ultimoError ?? null,
      creadaEnServidor: !!sync.fichaIdServidor,
    };
  });
}

export const EVENTO_FICHAS_SINCRONIZADAS = 'campo:fichas-sincronizadas';
export const EVENTO_EDICION_DINAMICA_ENVIADA = 'campo:edicion-dinamica-enviada';
export type EdicionDinamicaEnviada = { intentoId: string; conflictoId?: string };

/** Extrae un mensaje legible del cuerpo de error de la API (NestJS suele
 *  devolver `{ message: string | string[] }`); si no puede, usa el status. */
async function mensajeDeRespuestaError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (Array.isArray(body?.message)) return body.message.join(' ');
    if (typeof body?.message === 'string') return body.message;
  } catch {
    /* respuesta sin body json */
  }
  return `Error HTTP ${res.status}`;
}

function dataUrlABlob(dataUrl: string): Blob {
  const [meta, base64] = dataUrl.split(',');
  const mime = /data:(.*?);base64/.exec(meta)?.[1] ?? 'image/jpeg';
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Nombre de archivo con la extensión de su tipo real. El backend decide el
 *  formato por la extensión (`Formato no permitido. Usa JPG, PNG o PDF.`) y la
 *  cola guarda la etiqueta del campo ("Foto 1"), que no la trae. */
function nombreArchivoFoto(nombre: string, blob: Blob): string {
  if (/\.(jpe?g|png|pdf)$/i.test(nombre)) return nombre;
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'application/pdf' ? 'pdf' : 'jpg';
  return `${nombre.replace(/[^\w.-]+/g, '_') || 'foto'}.${ext}`;
}

/** Campos que algunos formularios agregaban SOLO al guardar offline y que el
 *  DTO estricto del endpoint rechaza (400 "property X should not exist"). Se
 *  quitan al subir para que las fichas ya guardadas así en los dispositivos
 *  (migradas tal cual desde localStorage) también se puedan sincronizar. */
const CAMPOS_RECHAZADOS_POR_ENDPOINT: Record<string, readonly string[]> = {
  '/monitoreo/fichas/iluminacion': ['areaEvaluado'],
};

/** Fallo al subir una ficha. `permanente` = el servidor la rechazó por sus
 *  datos (400, 422…): reintentar sola no sirve, el monitorista tiene que
 *  corregirla. Si no, es un corte de red/servidor y se reintenta sola. */
class ErrorSubida extends Error {
  constructor(
    mensaje: string,
    readonly permanente: boolean,
  ) {
    super(mensaje);
  }
}

function esRechazoPermanente(status: number): boolean {
  // 401: sesión vencida (se arregla iniciando sesión); 408/429: pasajeros;
  // 409: la misma subida sigue en curso en el servidor (Idempotency-Key).
  return status >= 400 && status < 500 && ![401, 408, 409, 429].includes(status);
}

/** POST con `Idempotency-Key`: si el corte llegó después de que el servidor
 *  procesara la petición, el reintento recibe la misma respuesta en vez de
 *  crear otra ficha u otra foto. */
async function postIdempotente(path: string, clave: string, body: BodyInit, json: boolean, programa?: string | null): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Idempotency-Key': clave,
        ...(json ? { 'Content-Type': 'application/json' } : {}),
        ...(programa ? { 'X-Programa': programa } : {}),
      },
      body,
    });
  } catch {
    throw new ErrorSubida('Sin conexión con el servidor.', false);
  }
  if (!res.ok) {
    const mensaje =
      res.status === 401 ? 'La sesión venció: inicie sesión de nuevo para sincronizar.' : await mensajeDeRespuestaError(res);
    throw new ErrorSubida(mensaje, esRechazoPermanente(res.status));
  }
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Sube UNA ficha completa, por pasos, guardando el avance en el dispositivo
 * tras cada uno: (1) la ficha, (2) sus firmas, (3) cada foto. Si se corta a la
 * mitad, el siguiente intento retoma donde quedó. La ficha sale del dispositivo
 * SOLO cuando todo lo suyo está en el servidor: ya no se pierden fotos/firmas
 * por un fallo silencioso después de crear la ficha.
 */
async function subirFicha(ficha: FichaOffline): Promise<void> {
  const sync = ficha._sync;
  const id = sync.id;
  let fichaId = sync.fichaIdServidor ?? null;

  if (!fichaId) {
    if (sync.endpoint) {
      const payload: Record<string, unknown> = { ...ficha, accion: sync.accion ?? 'borrador' };
      delete payload._sync;
      delete payload.pendienteOffline;
      for (const campo of CAMPOS_RECHAZADOS_POR_ENDPOINT[sync.endpoint] ?? []) delete payload[campo];
      const clave = sync.endpoint === '/monitoreo/fichas/dinamica' && typeof payload.intentoEdicionId === 'string'
        ? payload.intentoEdicionId
        : `${id}:ficha`;
      const creada = (await postIdempotente(sync.endpoint, clave, JSON.stringify(payload), true, sync.programa)) as {
        fichaId?: string;
        id?: string;
        conflictoId?: string;
      } | null;
      if (creada?.conflictoId) {
        // El servidor ya registró la propuesta. Nunca se suben firmas o fotos sobre una edición rechazada.
        if (sync.firmas?.length || sync.fotos?.length) {
          throw new ErrorSubida('La ficha está en revisión por un conflicto. Sus adjuntos siguen en este dispositivo.', true);
        }
        await eliminarOffline(COLECCION, id);
        window.dispatchEvent(new CustomEvent<EdicionDinamicaEnviada>(EVENTO_EDICION_DINAMICA_ENVIADA, {
          detail: { intentoId: clave, conflictoId: creada.conflictoId },
        }));
        return;
      }
      fichaId = creada?.fichaId ?? creada?.id ?? null;
    } else {
      const res = (await postIdempotente(
        '/monitoreo/fichas/sync',
        `${id}:ficha`,
        JSON.stringify({ fichas: prepararFichasParaSync([ficha]) }),
        true,
        sync.programa,
      )) as { fichas?: { id?: string }[] } | null;
      fichaId = res?.fichas?.[0]?.id ?? null;
    }

    if (!fichaId) {
      // El servidor la aceptó pero no devolvió id: no hay dónde colgar firmas
      // ni fotos. Se da por subida (comportamiento previo).
      if (sync.firmas?.length || sync.fotos?.length) {
        console.warn('[offline] Ficha subida sin id de respuesta; firmas/fotos no se pudieron adjuntar', id);
      }
      await eliminarOffline(COLECCION, id);
      return;
    }
    sync.fichaIdServidor = fichaId;
    await escribirFicha(ficha);

    if (sync.endpoint) {
      try {
        await fetch(`${API_URL}/monitoreo/fichas/${fichaId}/marcar-origen-offline`, {
          method: 'PATCH',
          credentials: 'include',
          headers: sync.programa ? { 'X-Programa': sync.programa } : undefined,
        });
      } catch {
        /* no crítico: el origen offline es solo informativo en la UI */
      }
    }
  }

  if (sync.firmas?.length && !sync.firmasSubidas) {
    await postIdempotente(`/monitoreo/fichas/${fichaId}/firmas`, `${id}:firmas`, JSON.stringify({ firmas: sync.firmas }), true, sync.programa);
    sync.firmasSubidas = true;
    await escribirFicha(ficha);
  }

  const fotos = sync.fotos ?? [];
  const subidas = new Set(sync.fotosSubidas ?? []);
  for (const [i, foto] of fotos.entries()) {
    if (subidas.has(i)) continue;
    const form = new FormData();
    const blob = dataUrlABlob(foto.base64);
    form.append('foto', blob, nombreArchivoFoto(foto.nombre, blob));
    try {
      await postIdempotente(`/monitoreo/fichas/${fichaId}/fotos`, `${id}:foto:${i}`, form, false, sync.programa);
    } catch (e) {
      if (e instanceof ErrorSubida) {
        throw new ErrorSubida(`La ficha ya está en el servidor, pero falló la foto "${foto.nombre}": ${e.message}`, e.permanente);
      }
      throw e;
    }
    subidas.add(i);
    sync.fotosSubidas = [...subidas];
    await escribirFicha(ficha);
  }

  await eliminarOffline(COLECCION, id);
  if (sync.endpoint === '/monitoreo/fichas/dinamica' && typeof ficha.intentoEdicionId === 'string') {
    window.dispatchEvent(new CustomEvent<EdicionDinamicaEnviada>(EVENTO_EDICION_DINAMICA_ENVIADA, {
      detail: { intentoId: ficha.intentoEdicionId },
    }));
  }
}

/** Intenta subir una ficha y deja anotado el resultado en el dispositivo. */
async function intentarSubida(ficha: FichaOffline): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await subirFicha(ficha);
    return { ok: true };
  } catch (e) {
    const error = e instanceof Error ? e.message : 'Error al sincronizar la ficha.';
    const permanente = e instanceof ErrorSubida && e.permanente;
    // Un rechazo por datos vuelve a "revisión": la subida automática no lo
    // reintentaría con éxito y el monitorista tiene que corregir la ficha.
    ficha._sync.ultimoError = error;
    if (permanente) ficha._sync.envio = 'revision';
    try {
      await escribirFicha(ficha);
    } catch {
      /* el error se informa igual; la ficha sigue guardada con su estado previo */
    }
    return { ok: false, error };
  }
}

function avisarSincronizadas(sincronizadas: number, fallidas: number): void {
  if (sincronizadas > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENTO_FICHAS_SINCRONIZADAS, { detail: { sincronizadas, fallidas } }));
  }
}

/** Busca la ficha pendiente con este `_sync.id` (el mismo id mostrado en
 *  "Pendientes de sincronizar"). */
export async function buscarFichaPendientePorId(id: string): Promise<Record<string, unknown> | null> {
  return leerFicha(id);
}

/** Aplica cambios a los campos de una ficha aún guardada solo en el dispositivo
 *  (revisión/edición antes de sincronizar). No toca `_sync` ni `pendienteOffline`. */
export async function actualizarFichaPendiente(id: string, cambios: Record<string, unknown>): Promise<boolean> {
  const ficha = await leerFicha(id);
  if (!ficha) return false;
  const { _sync: _ignorado, ...resto } = cambios;
  void _ignorado;
  try {
    await escribirFicha({ ...ficha, ...resto, _sync: { ...ficha._sync, ultimoError: null } });
    return true;
  } catch {
    return false;
  }
}

/** Opción B: marca la ficha como revisada (se subirá sola al volver la
 *  conexión) o la devuelve a revisión (solo se sube a mano). */
export async function marcarFichaParaEnvio(id: string, envioAutomatico: boolean): Promise<boolean> {
  const ficha = await leerFicha(id);
  if (!ficha) return false;
  try {
    await escribirFicha({
      ...ficha,
      _sync: { ...ficha._sync, envio: envioAutomatico ? 'lista' : 'revision', ultimoError: envioAutomatico ? null : ficha._sync.ultimoError },
    });
  } catch {
    return false;
  }
  if (envioAutomatico) void sincronizarFichasListas();
  return true;
}

/** Elimina del dispositivo la ficha pendiente con este `_sync.id` (sin
 *  intentar sincronizarla). Se usa cuando el usuario decide descartarla desde
 *  "Pendientes de sincronizar". Devuelve `false` si no se encontró. */
export async function eliminarFichaPendientePorId(id: string): Promise<boolean> {
  const ficha = await leerFicha(id);
  if (!ficha) return false;
  await eliminarOffline(COLECCION, id);
  return true;
}

/** Ejecuta `tarea` con un candado compartido entre pestañas: dos pestañas
 *  abiertas no suben la misma ficha a la vez. Si otra ya está sincronizando,
 *  esta no hace nada. */
let sincronizandoEnEstaPestana = false;
async function conCandado<T>(tarea: () => Promise<T>, siOcupado: T): Promise<T> {
  if (sincronizandoEnEstaPestana) return siOcupado;
  sincronizandoEnEstaPestana = true;
  try {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!locks) return await tarea();
    return await locks.request('sigma-sync-campo-sm', { ifAvailable: true }, async (lock) =>
      lock ? tarea() : siOcupado,
    );
  } finally {
    sincronizandoEnEstaPestana = false;
  }
}

/**
 * Sincroniza UNA sola ficha pendiente (identificada por su `_sync.id`), tras
 * la revisión manual del usuario en el modal de "Pendientes de sincronizar".
 * Funciona con la ficha en cualquier estado (revisión o lista).
 */
export async function sincronizarFichaPendientePorId(id: string): Promise<{ ok: boolean; error?: string }> {
  const online = await pingApi();
  if (!online) return { ok: false, error: 'Sin conexión con el servidor. Inténtelo de nuevo en unos segundos.' };
  const resultado = await conCandado(
    async () => {
      const ficha = await leerFicha(id);
      if (!ficha) return { ok: false as const, error: 'Esta ficha ya no está pendiente en este dispositivo.' };
      return intentarSubida(ficha);
    },
    { ok: false as const, error: 'Ya hay una sincronización en curso. Espere unos segundos.' },
  );
  if (resultado.ok) avisarSincronizadas(1, 0);
  return resultado;
}

/**
 * Sincroniza las fichas pendientes del espacio activo, una por una
 * (secuencial: el backend asigna códigos por orden de llegada).
 *  - `soloListas: true` (subida automática): solo las marcadas `lista`.
 *  - sin opciones (botón "Sincronizar todas"): todas.
 * Las que fallan se quedan en el dispositivo con su error, así que es seguro
 * llamarla de más.
 */
export async function sincronizarFichasPendientes(
  opciones: { soloListas?: boolean } = {},
): Promise<{ sincronizadas: number; fallidas: number }> {
  const vacio = { sincronizadas: 0, fallidas: 0 };
  await asegurarMigracion();
  const conteo = await contarFichasPendientes();
  if ((opciones.soloListas ? conteo.listas : conteo.total) === 0) return vacio;
  if (!(await pingApi())) return vacio;

  const resultado = await conCandado(async () => {
    const pendientes = (await leerEntradasDelEspacio()).filter(
      (f) => !opciones.soloListas || f._sync.envio === 'lista',
    );
    let sincronizadas = 0;
    let fallidas = 0;
    for (const ficha of pendientes) {
      const r = await intentarSubida(ficha);
      if (r.ok) sincronizadas++;
      else fallidas++;
    }
    return { sincronizadas, fallidas };
  }, vacio);

  avisarSincronizadas(resultado.sincronizadas, resultado.fallidas);
  return resultado;
}

/** Subida automática (opción B): solo las fichas que el monitorista marcó
 *  como revisadas. */
export function sincronizarFichasListas(): Promise<{ sincronizadas: number; fallidas: number }> {
  return sincronizarFichasPendientes({ soloListas: true });
}

/**
 * Carga catálogos de proyectos/agentes para los formularios de ficha de campo.
 * Si las peticiones fallan (sin conexión), recurre al último catálogo cacheado
 * en localStorage para que el formulario siga siendo usable offline.
 * `offline: true` indica que se usó el catálogo cacheado (sin red).
 */
export async function cargarCatalogosCampo<P, A>(
  fetchProyectos: () => Promise<P[]>,
  fetchAgentes: () => Promise<A[]>,
): Promise<{ proyectos: P[]; agentes: A[]; offline: boolean }> {
  try {
    const [proyectos, agentes] = await Promise.all([fetchProyectos(), fetchAgentes()]);
    writeCatalogoCache(CACHE_KEYS.proyectos, proyectos);
    writeCatalogoCache(CACHE_KEYS.agentes, agentes);
    // Hay conexión: precachear las firmas predefinidas de monitoristas en
    // localStorage para que estén disponibles luego al capturar firmas sin
    // conexión (el selector de monitorista las lee del caché offline).
    void precachearFirmasMonitoristas();
    return { proyectos, agentes, offline: false };
  } catch (e) {
    const proyectos = readCatalogoCache<P[]>(CACHE_KEYS.proyectos) ?? [];
    const agentes = readCatalogoCache<A[]>(CACHE_KEYS.agentes) ?? [];
    if (proyectos.length) {
      return { proyectos, agentes, offline: true };
    }
    throw e;
  }
}

/** Comprueba conectividad real con la API (navigator.onLine no basta). */
export async function pingApi(): Promise<boolean> {
  if (typeof window === 'undefined' || !navigator.onLine) return false;
  try {
    const res = await fetch(`${API_URL}/monitoreo/agentes`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type ConnectivityListener = (online: boolean) => void;

export function subscribeConnectivity(listener: ConnectivityListener): () => void {
  let active = true;

  const refresh = async () => {
    const ok = await pingApi();
    if (active) listener(ok);
  };

  const onBrowserOnline = () => {
    void refresh();
  };
  const onBrowserOffline = () => {
    listener(false);
  };

  window.addEventListener('online', onBrowserOnline);
  window.addEventListener('offline', onBrowserOffline);
  void refresh();
  const interval = window.setInterval(() => {
    void refresh();
  }, 12000);

  return () => {
    active = false;
    window.removeEventListener('online', onBrowserOnline);
    window.removeEventListener('offline', onBrowserOffline);
    window.clearInterval(interval);
  };
}

/**
 * Sincronización automática global (HU-27, opción B): al recuperar la conexión
 * —y al abrir la app con conexión— sube SOLAS las fichas marcadas `lista`. Las
 * que siguen en revisión esperan a que el monitorista las sincronice a mano.
 * La monta `SincronizadorOffline` en el layout de la app, así corre en
 * cualquier pantalla. Devuelve la función de limpieza.
 */
export function iniciarSincronizacionAutomaticaGlobal(): () => void {
  if (typeof window === 'undefined') return () => {};

  // Con conexión, si una subida falló por el servidor (5xx, corte a mitad),
  // se reintenta como mucho cada REINTENTO_MS — no en cada sondeo de 12 s.
  const REINTENTO_MS = 2 * 60 * 1000;
  let estabaOnline = false;
  let ultimoIntento = 0;

  const intentar = () => {
    ultimoIntento = Date.now();
    void sincronizarFichasListas().catch(() => {
      /* se reintenta en la próxima reconexión o tras REINTENTO_MS */
    });
  };

  const unsubscribe = subscribeConnectivity((online) => {
    // Flanco offline→online (y primer sondeo con red): subir ya.
    if (online && !estabaOnline) intentar();
    else if (online && Date.now() - ultimoIntento > REINTENTO_MS) intentar();
    estabaOnline = online;
  });

  return unsubscribe;
}
