// frontend/modules/espacios/api.ts
// Cliente de los espacios contra el API real (Fase 2). Mantiene la firma que
// tenía el mock de localStorage, así que los componentes no cambian.
//
// La configuración (módulos, icono, color, portada, estado, preset) vive en la
// BD: tabla `programas` y tablas `programa_*`, servidas por
// GET/PATCH/PUT /configuracion-espacio. Las notificaciones del panel también
// (tabla `notificaciones_espacio`, 0096). En localStorage no queda nada.
import { apiFetch } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';
import { comprimirFotoPlantilla } from '@/modules/fichas-plantilla/fotos-plantilla';
import { espacioIdParaPrograma, type DemoCreado } from './programa-api';
import type {
  CrearEspacioInput,
  CrearUsuarioEspacioInput,
  EditarUsuarioEspacioInput,
  Espacio,
  EstadoEspacio,
  IconoEspacio,
  ModuloCatalogo,
  NotificacionEspacio,
  PresetFicha,
  RolUsuarioEspacio,
  UsuarioEspacio,
} from './types';
import { MODULO_FICHAS } from './types';
import {
  cambiarRolUsuarioReal,
  crearUsuarioReal,
  editarUsuarioReal,
  eliminarUsuarioReal,
  emitirInvitacionReal,
  fetchInvitacionesReales,
  gestionarInvitacionReal,
  fetchUsuariosReales,
  resetearContrasenaUsuarioReal,
} from './usuarios-api';

const API = getApiUrl();

// ── Lo que devuelve el backend ────────────────────────────────────────────

interface EspacioApi {
  id: string;
  iaHabilitada: boolean;
  normaGases: string | null;
  codigo: string;
  nombre: string;
  ubicacion: string | null;
  esDemo: boolean;
  plantillaCodigo: string | null;
  presetFicha: string | null;
  presetEtiqueta: string | null;
  motorExport: Espacio['motorExport'];
  firmaFinal: boolean;
  formatoCodigoProyecto: string;
  icono: string;
  colorRgb: string;
  imagenUrl: string | null;
  estado: EstadoEspacio;
  createdAt: string;
  responsable: string | null;
  modulosActivos: string[];
}

// ── localStorage: limpieza de lo que dejaron versiones anteriores ─────────

/**
 * Claves que ya no se leen: el mock de espacios y las notificaciones por
 * navegador. Los datos autoritativos son los de la BD; estas copias no se
 * importan, se borran una vez y se avisa por consola.
 */
const CLAVES_VIEJAS = ['sigma:espacios:v2', 'sigma:espacios', 'sigma:notificaciones-espacio'];

let mockLimpio = false;

function limpiarMockLocal(): void {
  if (mockLimpio || typeof window === 'undefined') return;
  mockLimpio = true;
  try {
    const presentes = CLAVES_VIEJAS.filter((k) => window.localStorage.getItem(k) !== null);
    if (!presentes.length) return;
    for (const clave of presentes) window.localStorage.removeItem(clave);
    console.warn(
      `[espacios] Se borraron datos locales de espacios (${presentes.join(', ')}). ` +
        'Ya no se usan: configuración y notificaciones vienen de la base de datos.',
    );
  } catch {
    /* localStorage no disponible */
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

function aEspacio(p: EspacioApi, notificaciones: NotificacionEspacio[] = []): Espacio {
  const id = espacioIdParaPrograma(p.codigo);
  return {
    id,
    iaHabilitada: p.iaHabilitada,
    normaGases: p.normaGases ?? null,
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
    notificaciones,
    createdAt: p.createdAt,
    programaCodigo: p.codigo,
    esDemo: p.esDemo,
    plantillaCodigo: p.plantillaCodigo,
    presetFicha: p.presetFicha,
    presetEtiqueta: p.presetEtiqueta,
    motorExport: p.motorExport,
    firmaFinal: p.firmaFinal,
    formatoCodigoProyecto: p.formatoCodigoProyecto,
  };
}

/**
 * Código de programa de un espacio. Desde la Fase 3 el id del espacio ES su
 * código (el segmento de /espacios/[codigo]), así que no hay nada que buscar.
 */
async function codigoDeEspacio(espacioId: string): Promise<string | null> {
  return espacioId || null;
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

/**
 * Subproyectos (`proyectos` en el backend) del espacio: los del programa, por
 * su código. Ningún nombre de cliente cambia el criterio.
 */
export async function fetchSubproyectosEspacio(codigoPrograma: string): Promise<SubproyectoEspacio[]> {
  try {
    const propios = await apiFetch<
      Array<
        Omit<SubproyectoEspacio, 'codigo' | 'clienteRazonSocial'> & {
          codigo: string | null;
          clienteRazonSocial: string | null;
        }
      >
    >(`/proyectos/programa/${encodeURIComponent(codigoPrograma)}`);
    return propios.map((p) => ({
      ...p,
      codigo: p.codigo ?? '—',
      clienteRazonSocial: p.clienteRazonSocial ?? '',
    }));
  } catch {
    return [];
  }
}

export interface NuevoSubproyectoInput {
  nombre: string;
  /** Nombre de sede libre: el backend la busca o la crea. */
  sedeNombre: string;
  fechaInicio: string;
  fechaFin: string;
}

/** Crea un subproyecto del programa; el backend le pone el código de su plantilla. */
export async function crearSubproyectoEspacio(
  codigoPrograma: string,
  input: NuevoSubproyectoInput,
): Promise<SubproyectoEspacio> {
  return apiFetch<SubproyectoEspacio>(`/proyectos/programa/${encodeURIComponent(codigoPrograma)}`, {
    method: 'POST',
    body: input,
  });
}

// ── Espacios ──────────────────────────────────────────────────────────────

/** Todos los programas activos como espacios. Un fallo del API no equivale a una lista vacía. */
export async function fetchEspacios(): Promise<Espacio[]> {
  limpiarMockLocal();
  const programas = await apiFetch<EspacioApi[]>('/configuracion-espacio');
  // El selector no muestra notificaciones: se cargan al abrir el panel.
  return programas.map((p) => aEspacio(p));
}

export async function fetchEspacio(id: string): Promise<Espacio | null> {
  limpiarMockLocal();
  const codigo = await codigoDeEspacio(id);
  if (!codigo) return null;
  try {
    const [p, notificaciones] = await Promise.all([
      apiFetch<EspacioApi>(`/configuracion-espacio/${encodeURIComponent(codigo)}`),
      // Sin notificaciones el panel sigue funcionando: no tumban la carga.
      fetchNotificacionesDe(codigo).catch(() => []),
    ]);
    return aEspacio(p, notificaciones);
  } catch {
    return null;
  }
}

/**
 * Da de alta un espacio. Un programa real (POST /programas) lleva sus módulos,
 * agentes y, si enciende Fichas de campo, su preset de ficha en la misma
 * petición; un demo (POST /programas/demo) replica otro programa, preset
 * incluido. Si la elección de módulos rompe una dependencia, el backend
 * responde 422 y no se crea nada.
 */
export async function crearEspacio(input: CrearEspacioInput): Promise<Espacio> {
  if (input.tipo === 'programa' && input.modulos.includes(MODULO_FICHAS) && !input.presetFicha) {
    throw new Error('Fichas de campo necesita un formato de ficha: elige PDF o Excel.');
  }
  if (input.tipo === 'demo' && !input.plantilla) throw new Error('Elige el programa que el demo va a replicar.');

  // Los módulos base (`inicio`) no se pueden apagar: se añaden siempre, el
  // formulario no tiene por qué marcarlos.
  const core = (await fetchCatalogoModulos()).filter((m) => m.esCore).map((m) => m.clave);
  const modulos = input.modulos.length ? [...new Set([...core, ...input.modulos])] : undefined;
  const programa =
    input.tipo === 'programa'
      ? await apiFetch<DemoCreado>('/programas', {
          method: 'POST',
          body: {
            nombre: input.nombre,
            codigo: input.codigo,
            presetFicha: input.modulos.includes(MODULO_FICHAS) ? input.presetFicha : undefined,
            icono: input.icono,
            colorRgb: input.colorRgb,
            modulos,
            agentes: input.agentes,
          },
        })
      : await apiFetch<DemoCreado>('/programas/demo', {
          method: 'POST',
          body: { nombre: input.nombre, codigo: input.codigo, plantilla: input.plantilla, icono: input.icono, modulos },
        });
  if (input.tipo === 'demo' && input.colorRgb) {
    await apiFetch(`/configuracion-espacio/${encodeURIComponent(programa.codigo)}`, {
      method: 'PATCH',
      body: { colorRgb: input.colorRgb },
    });
  }
  const espacio = await fetchEspacio(espacioIdParaPrograma(programa.codigo));
  if (!espacio) throw new Error('El espacio se creó pero no se pudo leer su configuración. Recarga la página.');
  return espacio;
}

/**
 * Presets de ficha activos (tabla `presets_ficha`). Es la única lista: una
 * fila nueva en la BD aparece aquí sin desplegar.
 */
export function fetchPresetsFicha(): Promise<PresetFicha[]> {
  return apiFetch<PresetFicha[]>('/configuracion-espacio/presets');
}

/** Norma elegible para sembrar los límites de gases de un espacio (HU-34). */
export interface NormaGases {
  clave: string;
  etiqueta: string;
  gases: string[];
}

export function fetchNormasGases(): Promise<NormaGases[]> {
  return apiFetch<NormaGases[]>('/configuracion-espacio/normas-gases');
}

// ── Agentes de higiene del programa (programa_agentes, 0095) ────────────

export interface AgenteEspacio {
  agenteId: string;
  clave: string;
  nombre: string;
  /** Activo en el catálogo del programa (agentes_monitoreo.activo). */
  activoEnCatalogo: boolean;
  /** Elegido para el programa (programa_agentes.activo). */
  activo: boolean;
  orden: number;
}

export async function fetchAgentesEspacio(id: string): Promise<AgenteEspacio[]> {
  const codigo = await codigoDeEspacioOError(id);
  return apiFetch<AgenteEspacio[]>(`/configuracion-espacio/${encodeURIComponent(codigo)}/agentes`);
}

/** Fija qué agentes del catálogo del programa usa (por clave) y su orden. */
export async function fijarAgentesEspacio(
  id: string,
  agentes: Array<{ clave: string; activo: boolean; orden: number }>,
): Promise<AgenteEspacio[]> {
  const codigo = await codigoDeEspacioOError(id);
  return apiFetch<AgenteEspacio[]>(`/configuracion-espacio/${encodeURIComponent(codigo)}/agentes`, {
    method: 'PUT',
    body: { agentes },
  });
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
  return { ...aEspacio(p), id };
}

/** Los programas reales son permanentes: solo los demos se eliminan (el backend lo exige igual). */
export function esEspacioEliminable(espacio: Espacio): boolean {
  return espacio.esDemo === true && !!espacio.programaCodigo;
}

/** Elimina un demo en la BD, con toda su isla de datos. Un programa real se rechaza aquí mismo. */
export async function eliminarEspacio(id: string): Promise<void> {
  const espacio = await fetchEspacio(id);
  if (!espacio) throw new Error('Espacio no encontrado');
  if (!esEspacioEliminable(espacio) || !espacio.programaCodigo) {
    throw new Error(`${espacio.nombre} es un proyecto permanente y no puede eliminarse.`);
  }

  await apiFetch(`/programas/${encodeURIComponent(espacio.programaCodigo)}`, { method: 'DELETE' });
}

/** Una portada recién elegida llega como data URI: se comprime y se sube como archivo. */
async function subirPortada(dataUri: string): Promise<string> {
  const blob = await (await fetch(dataUri)).blob();
  const original = new File([blob], 'portada', { type: blob.type || 'image/jpeg' });
  // Mismo compresor que las fotos de las fichas: el proxy de producción corta en 1 MB.
  const archivo = await comprimirFotoPlantilla(original);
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
    Pick<
      Espacio,
      | 'colorRgb'
      | 'imagenUrl'
      | 'ubicacion'
      | 'responsable'
      | 'nombre'
      | 'codigo'
      | 'modulos'
      | 'estado'
      | 'presetFicha'
      | 'iaHabilitada'
      | 'normaGases'
    >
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

  const visuales: {
    colorRgb?: string;
    imagenUrl?: string | null;
    iaHabilitada?: boolean;
    normaGases?: string | null;
    estado?: EstadoEspacio;
    presetFicha?: string;
  } = {};
  if (cambios.colorRgb !== undefined) visuales.colorRgb = cambios.colorRgb;
  if (cambios.estado !== undefined) visuales.estado = cambios.estado;
  if (cambios.iaHabilitada !== undefined) visuales.iaHabilitada = cambios.iaHabilitada;
  if (cambios.normaGases !== undefined) visuales.normaGases = cambios.normaGases;
  // Preset: solo el owner; el backend responde 403/422 con el motivo. Al
  // cambiarlo, el backend reemplaza también el catálogo de agentes.
  if (cambios.presetFicha) visuales.presetFicha = cambios.presetFicha;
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
  return { ...aEspacio(p), id };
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

export async function invitarUsuarioEspacio(
  espacioId: string,
  input: Parameters<typeof emitirInvitacionReal>[0],
): Promise<void> {
  await emitirInvitacionReal(input, await codigoDeEspacioOError(espacioId));
}

export async function fetchInvitacionesEspacio(espacioId: string) {
  return fetchInvitacionesReales(await codigoDeEspacioOError(espacioId));
}

export async function gestionarInvitacionEspacio(
  espacioId: string,
  id: string,
  accion: 'reenviar' | 'revocar',
) {
  return gestionarInvitacionReal(await codigoDeEspacioOError(espacioId), id, accion);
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

// ── Notificaciones del panel (tabla notificaciones_espacio, 0096) ───────
//
// Las crea el backend, con un trigger al insertar una ficha: el frontend ya
// no las escribe. Aquí solo se leen y se marcan como leídas.

function fetchNotificacionesDe(codigo: string): Promise<NotificacionEspacio[]> {
  return apiFetch<NotificacionEspacio[]>(`/configuracion-espacio/${encodeURIComponent(codigo)}/notificaciones`);
}

/** La marca leída para todo el espacio (no por usuario). */
export async function marcarNotificacionLeida(espacioId: string, notificacionId: string): Promise<void> {
  const codigo = await codigoDeEspacioOError(espacioId);
  await apiFetch(
    `/configuracion-espacio/${encodeURIComponent(codigo)}/notificaciones/${encodeURIComponent(notificacionId)}/leida`,
    { method: 'PATCH' },
  );
}
