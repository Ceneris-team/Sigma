// frontend/modules/espacios/api.ts
// Cliente de los espacios contra el API real (Fase 2). Mantiene la firma que
// tenía el mock de localStorage, así que los componentes no cambian.
//
// La configuración (módulos, icono, color, portada, estado, preset) vive en la
// BD: tabla `programas` y tablas `programa_*`, servidas por
// GET/PATCH/PUT /configuracion-espacio. Lo único que sigue en el navegador son
// las notificaciones, que no son configuración (ver NOTIF_KEY).
import { apiFetch, getErrorMessage } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';
import { comprimirFotoCv } from '@/modules/cerro-verde/fotos-cv';
import {
  ESPACIO_A_PROGRAMA_CODIGO,
  espacioIdParaPrograma,
  registrarProgramaDeEspacio,
  type DemoCreado,
} from './programa-api';
import type {
  CrearEspacioInput,
  CrearUsuarioEspacioInput,
  EditarUsuarioEspacioInput,
  Espacio,
  EstadoEspacio,
  IconoEspacio,
  ModuloCatalogo,
  NotificacionEspacio,
  RolUsuarioEspacio,
  UsuarioEspacio,
} from './types';
import {
  cambiarRolUsuarioReal,
  crearUsuarioReal,
  editarUsuarioReal,
  eliminarUsuarioReal,
  fetchUsuariosReales,
  resetearContrasenaUsuarioReal,
} from './usuarios-api';

/** Espacios que nunca se eliminan: San Martín y Cerro Verde. */
const ESPACIOS_PERMANENTES = new Set(['san-martin', 'cerro-verde']);
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Lo que devuelve el backend ────────────────────────────────────────────

interface EspacioApi {
  id: string;
  codigo: string;
  nombre: string;
  ubicacion: string | null;
  esDemo: boolean;
  plantillaCodigo: string | null;
  presetFicha: 'SM' | 'CV' | null;
  icono: string;
  colorRgb: string;
  imagenUrl: string | null;
  estado: EstadoEspacio;
  createdAt: string;
  responsable: string | null;
  modulosActivos: string[];
}

// ── localStorage: limpieza del mock y notificaciones ──────────────────────

/** Claves del mock anterior. Ya no se leen como configuración: se borran. */
const CLAVES_MOCK = ['sigma:espacios:v2', 'sigma:espacios'];
/**
 * Notificaciones por espacio: { [espacioId]: NotificacionEspacio[] }. No son
 * configuración y nadie pidió llevarlas a la BD todavía, así que siguen siendo
 * por navegador, como antes, pero fuera del store de espacios.
 */
const NOTIF_KEY = 'sigma:notificaciones-espacio';
/** Ids de las notificaciones de ejemplo del seed del mock: no se rescatan. */
const NOTIF_DE_EJEMPLO = new Set(['n-1', 'n-2']);

type StoreNotificaciones = Record<string, NotificacionEspacio[]>;

let mockLimpio = false;

/**
 * Migración one-shot del mock: si quedan los stores viejos, NO se importan
 * (los datos autoritativos son los de la BD). Solo se rescatan sus
 * notificaciones a su propia clave y se borran. Se avisa por consola.
 */
function limpiarMockLocal(): void {
  if (mockLimpio || typeof window === 'undefined') return;
  mockLimpio = true;
  try {
    const presentes = CLAVES_MOCK.filter((k) => window.localStorage.getItem(k) !== null);
    if (!presentes.length) return;

    if (window.localStorage.getItem(NOTIF_KEY) === null) {
      const rescatadas: StoreNotificaciones = {};
      for (const clave of presentes) {
        try {
          const viejos = JSON.parse(window.localStorage.getItem(clave) ?? '[]') as Array<{
            id?: string;
            notificaciones?: NotificacionEspacio[];
          }>;
          for (const e of viejos) {
            const propias = (e.notificaciones ?? []).filter((n) => !NOTIF_DE_EJEMPLO.has(n.id));
            if (e.id && propias.length && !rescatadas[e.id]) rescatadas[e.id] = propias;
          }
        } catch {
          /* store corrupto: no hay nada que rescatar */
        }
      }
      if (Object.keys(rescatadas).length) {
        window.localStorage.setItem(NOTIF_KEY, JSON.stringify(rescatadas));
      }
    }

    for (const clave of presentes) window.localStorage.removeItem(clave);
    console.warn(
      `[espacios] Se borró la configuración local de espacios (${presentes.join(', ')}). ` +
        'Ya no se usa: módulos, portada, color y estado vienen de la base de datos. ' +
        'Las notificaciones se conservaron aparte.',
    );
  } catch {
    /* localStorage no disponible */
  }
}

function leerNotificaciones(): StoreNotificaciones {
  if (typeof window === 'undefined') return {};
  limpiarMockLocal();
  try {
    return JSON.parse(window.localStorage.getItem(NOTIF_KEY) ?? '{}') as StoreNotificaciones;
  } catch {
    return {};
  }
}

function escribirNotificaciones(store: StoreNotificaciones): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NOTIF_KEY, JSON.stringify(store));
  } catch {
    /* localStorage lleno o no disponible */
  }
}

// ── Mapeo programa ⇄ espacio ──────────────────────────────────────────────

/** Las portadas subidas las sirve el backend; las de /espacios/ son del frontend. */
function urlImagenParaMostrar(url: string | null): string | null {
  if (!url) return null;
  return url.startsWith('/uploads/') ? `${getApiUrl()}${url}` : url;
}

/** Inversa de `urlImagenParaMostrar`: el backend guarda la ruta relativa. */
function urlImagenParaGuardar(url: string): string {
  const base = `${getApiUrl()}/uploads/`;
  return url.startsWith(base) ? url.slice(getApiUrl().length) : url;
}

function aEspacio(p: EspacioApi, notificaciones: StoreNotificaciones): Espacio {
  const id = espacioIdParaPrograma(p.codigo, p.esDemo);
  registrarProgramaDeEspacio(id, p.codigo);
  return {
    id,
    nombre: p.nombre,
    codigo: p.codigo,
    icono: p.icono as IconoEspacio,
    colorRgb: p.colorRgb,
    imagenUrl: urlImagenParaMostrar(p.imagenUrl),
    ubicacion: p.ubicacion,
    responsable: p.responsable,
    estado: p.estado,
    // Todas, sin filtrar por lo que el código conozca: el panel las pinta con
    // el catálogo de la BD y un módulo nuevo no puede "desaparecer".
    modulos: p.modulosActivos,
    usuarios: [],
    notificaciones: notificaciones[id] ?? [],
    createdAt: p.createdAt,
    programaCodigo: p.codigo,
    esDemo: p.esDemo,
    plantillaCodigo: p.plantillaCodigo,
    presetFicha: p.presetFicha,
  };
}

/**
 * Código de programa de un espacio cuando aún no se conoce (recarga directa de
 * /espacios/minsur o /espacios/demo-…). Primero se prueba el código que
 * `espacioIdParaPrograma` habría producido: es lo único que puede hacer un
 * administrador de ese programa, que no lista los demás (`fetchEspacios` es
 * del owner). Si no, se listan todos.
 */
async function codigoDeEspacio(espacioId: string): Promise<string | null> {
  if (ESPACIO_A_PROGRAMA_CODIGO[espacioId]) return ESPACIO_A_PROGRAMA_CODIGO[espacioId];
  const candidatos = new Set([espacioId.toUpperCase(), espacioId.replace(/^demo-/, '').toUpperCase()]);
  for (const codigo of candidatos) {
    try {
      const p = await apiFetch<EspacioApi>(`/configuracion-espacio/${encodeURIComponent(codigo)}`);
      if (espacioIdParaPrograma(p.codigo, p.esDemo) === espacioId) {
        registrarProgramaDeEspacio(espacioId, p.codigo);
        return p.codigo;
      }
    } catch {
      /* no existe o no es suyo: siguiente candidato */
    }
  }
  await fetchEspacios();
  return ESPACIO_A_PROGRAMA_CODIGO[espacioId] ?? null;
}

async function codigoDeEspacioOError(espacioId: string): Promise<string> {
  const codigo = await codigoDeEspacio(espacioId);
  if (!codigo) throw new Error('Espacio no encontrado');
  return codigo;
}

// ── Resumen y subproyectos (sin cambios respecto al mock) ─────────────────

export interface ResumenEspacio {
  subproyectos: number;
  agentesHigiene: number;
}

/**
 * Vincula el espacio con su cliente real en el backend por nombre, hasta que
 * exista un campo explícito que los relacione (ver backend `obtenerResumenPorCliente`).
 */
export async function fetchResumenEspacio(
  nombreEspacio: string,
  programaCodigo?: string | null,
): Promise<ResumenEspacio> {
  const nombreCliente = nombreEspacio.replace(/^proyecto\s+/i, '').trim();
  try {
    // El selector no tiene espacio activo: se manda el programa de la tarjeta
    // para que un demo muestre el resumen de su isla.
    const res = await fetch(`${API}/proyectos/resumen-cliente?nombre=${encodeURIComponent(nombreCliente)}`, {
      headers: programaCodigo ? { 'X-Programa': programaCodigo } : undefined,
    });
    if (!res.ok) return { subproyectos: 0, agentesHigiene: 0 };
    return (await res.json()) as ResumenEspacio;
  } catch {
    return { subproyectos: 0, agentesHigiene: 0 };
  }
}

export interface SubproyectoEspacio {
  id: string;
  codigo: string;
  nombre: string;
  clienteRazonSocial: string;
  sedeNombre: string;
  fechaInicio: string;
  fechaFin: string | null;
  estado: string;
}

function normalizarNombre(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Lista los subproyectos (`proyectos` en backend) del espacio. "San Martín"
 * no es un cliente real: representa toda la plataforma, así que ve todos los
 * proyectos activos del sistema (mismo criterio que `obtenerResumenPorCliente`).
 * Los espacios con programa propio en BD (p. ej. Cerro Verde) listan por
 * `programa_id`; el resto se filtra por razón social del cliente.
 */
export async function fetchSubproyectosEspacio(
  espacioId: string,
  nombreEspacio: string,
): Promise<SubproyectoEspacio[]> {
  const nombreCliente = nombreEspacio.replace(/^proyecto\s+/i, '').trim();
  const codigoPrograma = ESPACIO_A_PROGRAMA_CODIGO[espacioId];
  const esPlataformaSanMartin = normalizarNombre(nombreCliente) === 'san martin';

  try {
    if (codigoPrograma && !esPlataformaSanMartin) {
      const res = await fetch(`${API}/proyectos/programa/${encodeURIComponent(codigoPrograma)}`);
      if (!res.ok) return [];
      const propios = (await res.json()) as Array<
        Omit<SubproyectoEspacio, 'codigo' | 'clienteRazonSocial'> & {
          codigo: string | null;
          clienteRazonSocial: string | null;
        }
      >;
      return propios.map((p) => ({
        ...p,
        codigo: p.codigo ?? '—',
        clienteRazonSocial: p.clienteRazonSocial ?? nombreCliente,
      }));
    }

    const res = await fetch(`${API}/proyectos`);
    if (!res.ok) return [];
    const todos = (await res.json()) as SubproyectoEspacio[];

    if (esPlataformaSanMartin) return todos;
    return todos.filter((p) => normalizarNombre(p.clienteRazonSocial) === normalizarNombre(nombreCliente));
  } catch {
    return [];
  }
}

// ── Espacios ──────────────────────────────────────────────────────────────

/**
 * Todos los programas activos como espacios. Si el API falla devuelve lista
 * vacía, como hacía el mock cuando no había programas: el selector muestra su
 * estado vacío en vez de romperse.
 */
export async function fetchEspacios(): Promise<Espacio[]> {
  limpiarMockLocal();
  try {
    const programas = await apiFetch<EspacioApi[]>('/configuracion-espacio');
    const notificaciones = leerNotificaciones();
    return programas.map((p) => aEspacio(p, notificaciones));
  } catch (err) {
    console.error('[espacios] No se pudieron cargar los espacios:', getErrorMessage(err, 'error desconocido'));
    return [];
  }
}

export async function fetchEspacio(id: string): Promise<Espacio | null> {
  const codigo = await codigoDeEspacio(id);
  if (!codigo) return null;
  try {
    const p = await apiFetch<EspacioApi>(`/configuracion-espacio/${encodeURIComponent(codigo)}`);
    return aEspacio(p, leerNotificaciones());
  } catch {
    return null;
  }
}

/**
 * Todo espacio nuevo sigue siendo un DEMO con programa propio en la BD (la
 * baja del entorno demo es de la Fase 3). Icono y módulos viajan en la misma
 * petición: si la elección de módulos rompe una dependencia, el backend
 * responde 422 y no se crea nada.
 */
export async function crearEspacio(input: CrearEspacioInput): Promise<Espacio> {
  if (!input.plantilla) throw new Error('Elige el proyecto que el demo va a replicar.');

  // Los módulos base (`inicio`) no se pueden apagar: se añaden siempre, el
  // formulario no tiene por qué marcarlos.
  const core = (await fetchCatalogoModulos()).filter((m) => m.esCore).map((m) => m.clave);
  // Por apiFetch (origen propio, /api) y no por `crearProgramaDemo` de
  // programa-api.ts, que apunta a NEXT_PUBLIC_API_URL ?? localhost:3001.
  const programa = await apiFetch<DemoCreado>('/programas/demo', {
    method: 'POST',
    body: {
      nombre: input.nombre,
      codigo: input.codigo,
      plantilla: input.plantilla,
      icono: input.icono,
      modulos: input.modulos.length ? [...new Set([...core, ...input.modulos])] : undefined,
    },
  });
  if (input.colorRgb) {
    await apiFetch(`/configuracion-espacio/${encodeURIComponent(programa.codigo)}`, {
      method: 'PATCH',
      body: { colorRgb: input.colorRgb },
    });
  }
  const espacio = await fetchEspacio(espacioIdParaPrograma(programa.codigo, true));
  if (!espacio) throw new Error('El demo se creó pero no se pudo leer su configuración. Recarga la página.');
  return espacio;
}

// ── Catálogo de módulos ───────────────────────────────────────────────────

let catalogoEnCurso: Promise<ModuloCatalogo[]> | null = null;

/**
 * Catálogo de módulos de la BD (tabla `modulos`), en su orden, con lo que
 * requiere cada uno. Es la única lista de módulos del frontend. Se pide una
 * vez por carga de página: solo cambia con una migración.
 */
export function fetchCatalogoModulos(): Promise<ModuloCatalogo[]> {
  catalogoEnCurso ??= apiFetch<ModuloCatalogo[]>('/configuracion-espacio/modulos').catch((err) => {
    catalogoEnCurso = null; // que el siguiente intento vuelva a pedirlo
    throw err;
  });
  return catalogoEnCurso;
}

/**
 * Enciende o apaga UN módulo. Solo viaja el que cambia: mandar la lista
 * entera apagaba cualquier módulo que faltara en ella. El backend responde
 * 422 con el motivo si rompe una dependencia («No se puede apagar Fichas de
 * campo: lo necesitan…») y no cambia nada.
 */
export async function cambiarModuloEspacio(id: string, clave: string, activo: boolean): Promise<Espacio> {
  const codigo = await codigoDeEspacioOError(id);
  const p = await apiFetch<EspacioApi>(
    `/configuracion-espacio/${encodeURIComponent(codigo)}/modulos/${encodeURIComponent(clave)}`,
    { method: 'PATCH', body: { activo } },
  );
  return { ...aEspacio(p, leerNotificaciones()), id };
}

/** San Martín y Cerro Verde son permanentes: solo los demos se eliminan. */
export function esEspacioEliminable(espacio: Espacio): boolean {
  return !ESPACIOS_PERMANENTES.has(espacio.id) && espacio.esDemo === true && !!espacio.programaCodigo;
}

/** Elimina un demo en la BD, con toda su isla de datos. SM y CV se rechazan aquí mismo. */
export async function eliminarEspacio(id: string): Promise<void> {
  const espacio = await fetchEspacio(id);
  if (!espacio) throw new Error('Espacio no encontrado');
  if (!esEspacioEliminable(espacio) || !espacio.programaCodigo) {
    throw new Error(`${espacio.nombre} es un proyecto permanente y no puede eliminarse.`);
  }

  await apiFetch(`/programas/${encodeURIComponent(espacio.programaCodigo)}`, { method: 'DELETE' });
  delete ESPACIO_A_PROGRAMA_CODIGO[id];
  const notificaciones = leerNotificaciones();
  if (notificaciones[id]) {
    delete notificaciones[id];
    escribirNotificaciones(notificaciones);
  }
}

/** Una portada recién elegida llega como data URI: se comprime y se sube como archivo. */
async function subirPortada(dataUri: string): Promise<string> {
  const blob = await (await fetch(dataUri)).blob();
  const original = new File([blob], 'portada', { type: blob.type || 'image/jpeg' });
  // Mismo compresor que las fotos de CV: el proxy de producción corta en 1 MB.
  const archivo = await comprimirFotoCv(original);
  const form = new FormData();
  form.append('file', archivo, archivo.name || 'portada.jpg');
  const { url } = await apiFetch<{ url: string }>('/uploads/portada-espacio', {
    method: 'POST',
    body: form,
    isFormData: true,
  });
  return url;
}

/**
 * Guarda cambios del espacio en la BD. `ubicacion`, `responsable` y `codigo`
 * se aceptan por compatibilidad de firma pero no se editan desde aquí; si
 * llegan con otro valor, se rechazan para no perderlos en silencio.
 */
export async function actualizarEspacio(
  id: string,
  cambios: Partial<
    Pick<Espacio, 'imagenUrl' | 'ubicacion' | 'responsable' | 'nombre' | 'codigo' | 'modulos' | 'estado'>
  >,
): Promise<Espacio> {
  if (cambios.ubicacion !== undefined || cambios.responsable !== undefined) {
    throw new Error('La ubicación y el responsable no se editan desde el panel del espacio.');
  }
  const codigo = await codigoDeEspacioOError(id);
  // El código es el identificador estable del programa: el backend responde
  // 422 si se intenta cambiar. Se corta aquí para no dejar a medias los
  // demás cambios de la misma llamada.
  if (cambios.codigo !== undefined && cambios.codigo.toUpperCase() !== codigo) {
    throw new Error('El código de un proyecto no se puede cambiar.');
  }

  const visuales: { imagenUrl?: string | null; estado?: EstadoEspacio } = {};
  if (cambios.estado !== undefined) visuales.estado = cambios.estado;
  if (cambios.imagenUrl !== undefined) {
    visuales.imagenUrl =
      cambios.imagenUrl === null
        ? null
        : cambios.imagenUrl.startsWith('data:')
          ? await subirPortada(cambios.imagenUrl)
          : urlImagenParaGuardar(cambios.imagenUrl);
  }
  if (Object.keys(visuales).length) {
    await apiFetch(`/configuracion-espacio/${encodeURIComponent(codigo)}`, { method: 'PATCH', body: visuales });
  }

  if (cambios.modulos !== undefined) {
    // CONJUNTO COMPLETO: lo que no venga se apaga. Para encender o apagar uno
    // solo está `cambiarModuloEspacio`, que no puede apagar nada por omisión.
    // 422 con el motivo (p. ej. qué módulos necesitan el que se quiso apagar).
    await apiFetch(`/configuracion-espacio/${encodeURIComponent(codigo)}/modulos`, {
      method: 'PUT',
      body: { activos: cambios.modulos },
    });
  }

  if (cambios.nombre !== undefined) {
    await apiFetch(`/programas/${encodeURIComponent(codigo)}`, {
      method: 'PATCH',
      body: { nombre: cambios.nombre },
    });
  }

  const p = await apiFetch<EspacioApi>(`/configuracion-espacio/${encodeURIComponent(codigo)}`);
  return { ...aEspacio(p, leerNotificaciones()), id };
}

// ── Usuarios: todos los espacios tienen programa, así que todo va al backend ─

export async function fetchUsuariosEspacio(id: string): Promise<UsuarioEspacio[]> {
  return fetchUsuariosReales(await codigoDeEspacioOError(id));
}

export async function crearUsuarioEspacio(
  espacioId: string,
  input: CrearUsuarioEspacioInput,
): Promise<UsuarioEspacio> {
  return crearUsuarioReal(input, await codigoDeEspacioOError(espacioId));
}

export async function cambiarRolUsuario(
  _espacioId: string,
  usuarioId: string,
  rol: RolUsuarioEspacio,
): Promise<UsuarioEspacio> {
  return cambiarRolUsuarioReal(usuarioId, rol);
}

export async function editarUsuarioEspacio(
  _espacioId: string,
  usuarioId: string,
  input: EditarUsuarioEspacioInput,
): Promise<UsuarioEspacio> {
  return editarUsuarioReal(usuarioId, input);
}

export async function resetearContrasenaUsuario(
  _espacioId: string,
  usuarioId: string,
  contrasena: string,
): Promise<UsuarioEspacio> {
  return resetearContrasenaUsuarioReal(usuarioId, contrasena);
}

export async function eliminarUsuarioEspacio(_espacioId: string, usuarioId: string): Promise<void> {
  return eliminarUsuarioReal(usuarioId);
}

// ── Notificaciones (por navegador, ver NOTIF_KEY) ─────────────────────────

export async function agregarNotificacion(
  espacioId: string,
  notif: Omit<NotificacionEspacio, 'id'>,
): Promise<void> {
  const store = leerNotificaciones();
  const nueva = {
    ...notif,
    id: `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
  };
  store[espacioId] = [nueva, ...(store[espacioId] ?? [])];
  escribirNotificaciones(store);
}

export async function marcarNotificacionLeida(
  espacioId: string,
  notificacionId: string,
): Promise<void> {
  const store = leerNotificaciones();
  store[espacioId] = (store[espacioId] ?? []).map((n) =>
    n.id === notificacionId ? { ...n, leida: true } : n,
  );
  escribirNotificaciones(store);
}
