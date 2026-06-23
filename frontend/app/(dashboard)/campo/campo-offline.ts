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

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota / modo privado */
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

  // Evitar refetch si el roster ya está cacheado para este proyecto
  const rosterExistente = getRosterProyectoCached(proyectoId);
  if (rosterExistente.length > 0) return;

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
  } catch {
    /* sin conexión: se conserva el caché existente */
  }
}

export function getFichasPendientes(): Record<string, unknown>[] {
  return readJson<Record<string, unknown>[]>(CACHE_KEYS.pendientes) ?? [];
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

export function guardarFichaPendiente(ficha: Record<string, unknown>): void {
  const pendientes = getFichasPendientes();
  pendientes.push(ficha);
  writeJson(CACHE_KEYS.pendientes, pendientes);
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
 */
export function construirFichaOfflinePendiente(
  datos: Record<string, unknown>,
  endpoint?: string,
): Record<string, unknown> {
  const ficha: Record<string, unknown> = { ...datos, pendienteOffline: true };
  const accionOriginal = typeof ficha.accion === 'string' ? ficha.accion : undefined;
  for (const campo of CAMPOS_FICHA_NO_PERMITIDOS) delete ficha[campo];
  if (!ficha.personalId) delete ficha.personalId;

  // Mover campos top-level que solo aceptan endpoints especializados
  // al interior de datosAgente (donde el backend los almacena de todas formas)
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

  ficha._sync = {
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    endpoint: endpoint ?? null,
    tipoAgente: endpoint ? ETIQUETA_POR_ENDPOINT[endpoint] ?? 'Ficha de campo' : 'Ficha de campo',
    resumen: resumenDeFicha(ficha),
    fechaCampo: (ficha.fechaCampo as string | undefined) ?? null,
    guardadoEn: new Date().toISOString(),
    accion: accionOriginal,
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

/**
 * Sincroniza todas las fichas pendientes guardadas offline:
 * - Las marcadas con `_sync.endpoint` (formularios especializados: sonometría,
 *   dosimetría, etc.) se envían una por una a su endpoint propio, preservando
 *   código de cadena y validaciones del agente.
 * - Las fichas antiguas/genéricas sin `_sync.endpoint` (formulario genérico de
 *   campo) se agrupan y se envían por el endpoint batch `/monitoreo/fichas/sync`.
 * Al terminar, si se sincronizó al menos una ficha, dispara un evento global
 * (`EVENTO_FICHAS_SINCRONIZADAS`) para que la UI se actualice sin recargar.
 */
export async function sincronizarFichasPendientes(): Promise<{ sincronizadas: number; fallidas: number }> {
  if (sincronizandoEnCurso) return { sincronizadas: 0, fallidas: 0 };
  const pendientes = getFichasPendientes();
  if (!pendientes.length) return { sincronizadas: 0, fallidas: 0 };

  const ok = await pingApi();
  if (!ok) return { sincronizadas: 0, fallidas: 0 };

  sincronizandoEnCurso = true;
  let sincronizadas = 0;
  const restantes: Record<string, unknown>[] = [];
  const genericas: Record<string, unknown>[] = [];

  try {
    for (const ficha of pendientes) {
      const sync = ficha._sync as { endpoint?: string | null; accion?: string } | undefined;
      if (!sync?.endpoint) {
        genericas.push(ficha);
        continue;
      }
      const { _sync, ...payload } = ficha;
      payload.accion = sync.accion ?? 'borrador';
      delete payload.pendienteOffline;
      try {
        const res = await fetch(`${API_URL}${sync.endpoint}`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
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

  if (sincronizadas > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(EVENTO_FICHAS_SINCRONIZADAS, { detail: { sincronizadas, fallidas: restantes.length } }),
    );
  }

  return { sincronizadas, fallidas: restantes.length };
}

let watcherGlobalActivo = false;

/**
 * Inicia (una sola vez por sesión de navegador) un watcher global de
 * conectividad que sincroniza fichas pendientes en cuanto vuelve la conexión,
 * sin importar en qué página de campo esté el usuario. Pensado para montarse
 * en el layout del dashboard (vida útil = toda la sesión).
 */
export function iniciarSincronizacionAutomaticaGlobal(): () => void {
  if (watcherGlobalActivo) return () => {};
  watcherGlobalActivo = true;
  const unsubscribe = subscribeConnectivity((online) => {
    if (online) void sincronizarFichasPendientes();
  });
  return () => {
    watcherGlobalActivo = false;
    unsubscribe();
  };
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
