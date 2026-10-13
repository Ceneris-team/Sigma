import { precachearFirmasMonitoristas } from './firmas-predefinidas';
import { nuevoId } from '@/lib/uuid';
import { getProgramaActivo } from '@/lib/programa-activo';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export const CACHE_KEYS = {
  agentes: 'campo_cache_v1_agentes',
  proyectos: 'campo_cache_v1_proyectos',
  tiposEquipo: 'campo_cache_v1_tipos_equipo',
  equipos: 'campo_cache_v1_equipos',
  equiposProyecto: 'campo_cache_v1_equipos_proyecto',
  personal: 'campo_cache_v1_personal',
  rosterProyecto: 'campo_cache_v1_roster_proyecto',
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

function espacioDeFicha(ficha: Record<string, unknown>): EspacioFichaOffline {
  const sync = ficha._sync as Partial<EspacioFichaOffline> | undefined;
  return { programa: sync?.programa ?? null, programaEsDemo: sync?.programaEsDemo ?? false };
}

/** El almacén offline es por dispositivo, pero cada espacio solo ve lo suyo:
 *  un demo, únicamente las fichas guardadas dentro de ese demo; SM/CV (o sin
 *  espacio activo), todo lo que no sea de un demo. */
function esDelEspacioActivo(ficha: Record<string, unknown>): boolean {
  const activo = espacioActivoOffline();
  const propio = espacioDeFicha(ficha);
  if (activo.programaEsDemo) return propio.programa === activo.programa;
  return !propio.programaEsDemo;
}

/** TODAS las fichas pendientes del dispositivo, de todos los espacios. Solo
 *  para escribir de vuelta al almacén sin perder las de otros espacios. */
function leerPendientesTodas(): Record<string, unknown>[] {
  return readJson<Record<string, unknown>[]>(CACHE_KEYS.pendientes) ?? [];
}

/** Fichas pendientes del espacio activo (ver `esDelEspacioActivo`). */
export function getFichasPendientes(): Record<string, unknown>[] {
  return leerPendientesTodas().filter(esDelEspacioActivo);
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

/** Guarda la ficha en localStorage. Devuelve `false` si la escritura falló
 *  (p. ej. cuota de almacenamiento excedida por firmas/fotos en base64), para
 *  que el caller pueda avisar al usuario en vez de asumir que se guardó. */
export function guardarFichaPendiente(ficha: Record<string, unknown>): boolean {
  const pendientes = leerPendientesTodas();
  pendientes.push(ficha);
  return writeJson(CACHE_KEYS.pendientes, pendientes);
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
 *  guardarlo en localStorage (los File no son serializables a JSON). */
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
  for (const campo of CAMPOS_FICHA_NO_PERMITIDOS) delete ficha[campo];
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

  ficha._sync = {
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
  };

  return ficha;
}

export interface ResumenFichaPendiente {
  id: string;
  tipoAgente: string;
  resumen: string;
  fechaCampo: string | null;
  guardadoEn: string;
}

/** Lista liviana de fichas guardadas solo en localStorage, para mostrar en UI
 *  (p. ej. tarjeta "Pendiente de sincronizar" en Firmas Pendientes). */
export function obtenerResumenFichasPendientes(): ResumenFichaPendiente[] {
  return getFichasPendientes().map((ficha, idx) => {
    const sync = (ficha._sync as Partial<ResumenFichaPendiente> & { id?: string }) ?? {};
    return {
      id: sync.id ?? `local-${idx}`,
      tipoAgente: sync.tipoAgente ?? 'Ficha de campo',
      resumen: sync.resumen ?? resumenDeFicha(ficha),
      fechaCampo: sync.fechaCampo ?? (ficha.fechaCampo as string | null) ?? null,
      guardadoEn: sync.guardadoEn ?? new Date().toISOString(),
    };
  });
}

export const EVENTO_FICHAS_SINCRONIZADAS = 'campo:fichas-sincronizadas';

let sincronizandoEnCurso = false;

type InfoSyncFicha = {
  endpoint?: string | null;
  accion?: string;
  firmas?: FirmaOfflineCapturada[];
  fotos?: FotoOfflineCapturada[];
};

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

/** Envía una ficha de endpoint especializado (sonometría, dosimetría, etc.) y,
 *  si se creó con éxito, marca su origen offline + sube firmas y fotos
 *  capturadas sin conexión. No lanza si esos pasos secundarios fallan: la
 *  ficha ya quedó guardada en BD, lo demás es best-effort. */
async function sincronizarFichaEspecializada(
  ficha: Record<string, unknown>,
  sync: InfoSyncFicha & { endpoint: string },
): Promise<void> {
  const payload = { ...ficha };
  delete payload._sync;
  payload.accion = sync.accion ?? 'borrador';
  delete payload.pendienteOffline;

  const res = await fetch(`${API_URL}${sync.endpoint}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await mensajeDeRespuestaError(res));

  let fichaIdCreada: string | undefined;
  try {
    const creada = await res.json();
    fichaIdCreada = creada?.fichaId;
  } catch {
    /* respuesta sin body json */
  }
  if (!fichaIdCreada) return;

  try {
    await fetch(`${API_URL}/monitoreo/fichas/${fichaIdCreada}/marcar-origen-offline`, {
      method: 'PATCH',
      credentials: 'include',
    });
  } catch {
    /* no crítico: el origen offline es solo informativo en la UI */
  }

  if (sync.firmas?.length) {
    try {
      await fetch(`${API_URL}/monitoreo/fichas/${fichaIdCreada}/firmas`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firmas: sync.firmas }),
      });
    } catch {
      /* la ficha ya se guardó; las firmas quedarán pendientes de captura manual en Firmas Pendientes */
    }
  }

  if (sync.fotos?.length) {
    for (const foto of sync.fotos) {
      try {
        const form = new FormData();
        form.append('foto', dataUrlABlob(foto.base64), foto.nombre);
        await fetch(`${API_URL}/monitoreo/fichas/${fichaIdCreada}/fotos`, {
          method: 'POST',
          credentials: 'include',
          body: form,
        });
      } catch {
        /* la ficha ya se guardó; la imagen deberá subirse manualmente desde el formulario */
      }
    }
  }
}

function idSyncDe(ficha: Record<string, unknown>): string | undefined {
  const sync = ficha._sync as { id?: string } | undefined;
  return sync?.id;
}

/** Busca, en localStorage, la ficha pendiente con este `_sync.id` (el mismo
 *  id mostrado en "Pendientes de sincronizar"). */
export function buscarFichaPendientePorId(id: string): Record<string, unknown> | null {
  return getFichasPendientes().find((f) => idSyncDe(f) === id) ?? null;
}

/** Aplica cambios a los campos de una ficha aún guardada solo en localStorage
 *  (revisión/edición antes de sincronizar). No toca `_sync` ni `pendienteOffline`. */
export function actualizarFichaPendiente(id: string, cambios: Record<string, unknown>): boolean {
  const pendientes = leerPendientesTodas();
  const idx = pendientes.findIndex((f) => idSyncDe(f) === id && esDelEspacioActivo(f));
  if (idx === -1) return false;
  pendientes[idx] = { ...pendientes[idx], ...cambios };
  return writeJson(CACHE_KEYS.pendientes, pendientes);
}

/** Elimina, del localStorage, la ficha pendiente con este `_sync.id` (sin
 *  intentar sincronizarla). Se usa cuando el usuario decide descartarla desde
 *  "Pendientes de sincronizar". Devuelve `false` si no se encontró. */
export function eliminarFichaPendientePorId(id: string): boolean {
  const pendientes = leerPendientesTodas();
  const restantes = pendientes.filter((f) => idSyncDe(f) !== id || !esDelEspacioActivo(f));
  if (restantes.length === pendientes.length) return false;
  return writeJson(CACHE_KEYS.pendientes, restantes);
}

/**
 * Sincroniza UNA sola ficha pendiente (identificada por su `_sync.id`), tras
 * la revisión manual del usuario en el modal de "Pendientes de sincronizar".
 * A diferencia de antes, el guardado offline ya NO se sincroniza solo al
 * recuperar conexión: requiere esta confirmación explícita por ficha.
 */
export async function sincronizarFichaPendientePorId(
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  const pendientes = leerPendientesTodas();
  const idx = pendientes.findIndex((f) => idSyncDe(f) === id && esDelEspacioActivo(f));
  if (idx === -1) return { ok: false, error: 'Esta ficha ya no está pendiente en este dispositivo.' };
  const ficha = pendientes[idx];

  const online = await pingApi();
  if (!online) return { ok: false, error: 'Sin conexión con el servidor. Inténtelo de nuevo en unos segundos.' };

  const sync = ficha._sync as InfoSyncFicha | undefined;
  try {
    if (sync?.endpoint) {
      await sincronizarFichaEspecializada(ficha, { ...sync, endpoint: sync.endpoint });
    } else {
      const res = await fetch(`${API_URL}/monitoreo/fichas/sync`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fichas: prepararFichasParaSync([ficha]) }),
      });
      if (!res.ok) throw new Error(await mensajeDeRespuestaError(res));
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Error al sincronizar la ficha.' };
  }

  const restantes = pendientes.filter((_, i) => i !== idx);
  writeJson(CACHE_KEYS.pendientes, restantes);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(EVENTO_FICHAS_SINCRONIZADAS, { detail: { sincronizadas: 1, fallidas: 0 } }),
    );
  }
  return { ok: true };
}

/**
 * Sincroniza todas las fichas pendientes guardadas offline de una vez (uso:
 * reintento masivo manual, no automático). Mantiene el comportamiento previo
 * de agrupar las genéricas en el endpoint batch. Las especializadas también
 * quedan marcadas con su origen offline.
 */
export async function sincronizarFichasPendientes(): Promise<{ sincronizadas: number; fallidas: number }> {
  if (sincronizandoEnCurso) return { sincronizadas: 0, fallidas: 0 };
  // Solo se sincroniza lo del espacio activo; lo de otros espacios se conserva
  // tal cual en el almacén.
  const todas = leerPendientesTodas();
  const pendientes = todas.filter(esDelEspacioActivo);
  if (!pendientes.length) return { sincronizadas: 0, fallidas: 0 };

  const ok = await pingApi();
  if (!ok) return { sincronizadas: 0, fallidas: 0 };

  sincronizandoEnCurso = true;
  let sincronizadas = 0;
  const otrosEspacios = todas.filter((f) => !esDelEspacioActivo(f));
  const restantes: Record<string, unknown>[] = [...otrosEspacios];
  const genericas: Record<string, unknown>[] = [];

  try {
    for (const ficha of pendientes) {
      const sync = ficha._sync as InfoSyncFicha | undefined;
      if (!sync?.endpoint) {
        genericas.push(ficha);
        continue;
      }
      try {
        await sincronizarFichaEspecializada(ficha, { ...sync, endpoint: sync.endpoint });
        sincronizadas++;
      } catch {
        restantes.push(ficha);
      }
    }

    if (genericas.length > 0) {
      try {
        const res = await fetch(`${API_URL}/monitoreo/fichas/sync`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fichas: prepararFichasParaSync(genericas) }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        sincronizadas += genericas.length;
      } catch {
        restantes.push(...genericas);
      }
    }

    writeJson(CACHE_KEYS.pendientes, restantes);
  } finally {
    sincronizandoEnCurso = false;
  }

  const fallidas = restantes.length - otrosEspacios.length;
  if (sincronizadas > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(EVENTO_FICHAS_SINCRONIZADAS, { detail: { sincronizadas, fallidas } }),
    );
  }

  return { sincronizadas, fallidas };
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

export function limpiarFichasPendientes(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(CACHE_KEYS.pendientes);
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
 * Inicia la sincronización automática global de fichas pendientes.
 * Devuelve una función de limpieza para cancelar el listener cuando no se necesite.
 */
export function iniciarSincronizacionAutomaticaGlobal(): () => void {
  if (typeof window === 'undefined') return () => {};

  const onConnectivityChange = (online: boolean) => {
    if (!online) return;
    void sincronizarFichasPendientes().catch(() => {
      // Silenciar errores; reintentos posteriores por conectividad
    });
  };

  const unsubscribe = subscribeConnectivity(onConnectivityChange);

  // Intento inmediato si ya hay conexión
  void (async () => {
    try {
      if (await pingApi()) {
        await sincronizarFichasPendientes();
      }
    } catch {
      /* no crítico */
    }
  })();

  return unsubscribe;
}
