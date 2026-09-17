// frontend/modules/espacios/api.ts
// Implementación mock (localStorage) con la misma firma que tendría un
// cliente HTTP real, para que conectar el backend después sea un cambio
// acotado a este archivo.
import { MODULOS_DISPONIBLES, colorParaIndice } from './constants';
import { ESPACIOS_SEED } from './mock-data';
import {
  ESPACIO_A_PROGRAMA_CODIGO,
  actualizarPrograma,
  crearProgramaDemo,
  eliminarProgramaDemo,
  fetchPrograma,
  fetchProgramas,
  registrarProgramaDeEspacio,
  type Programa,
} from './programa-api';
import type {
  CrearEspacioInput,
  CrearUsuarioEspacioInput,
  EditarUsuarioEspacioInput,
  Espacio,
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

// v2: migra el store local para eliminar los usuarios/notificaciones ficticios
// que Cerro Verde traía en el seed anterior, PERO conservando lo que el usuario
// personalizó (imágenes de las tarjetas, espacios creados, etc.). Ver readStore.
const STORAGE_KEY = 'sigma:espacios:v2';
const LEGACY_STORAGE_KEY = 'sigma:espacios';
const LATENCY_MS = 200;
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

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

function delay<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), LATENCY_MS));
}

/**
 * Espacios cuyos usuarios provienen de la tabla real `usuarios` del backend,
 * con alcance por programa (usuarios.programa_id): San Martín (SM) y Cerro
 * Verde (CV). Devuelve el código de programa a usar con la API de usuarios,
 * o null para espacios creados solo en el navegador (siguen en localStorage).
 */
function programaUsuariosDe(espacioId: string): string | null {
  return ESPACIO_A_PROGRAMA_CODIGO[espacioId] ?? null;
}

/**
 * Rellena la portada desde el seed cuando el store guardado no trae ninguna.
 * Los stores creados antes de que las imágenes vivieran en `public/espacios/`
 * tienen `imagenUrl: null`, y como `readStore` da prioridad al localStorage
 * nunca llegarían a ver la portada nueva. No pisa una imagen que el usuario
 * haya subido a mano desde Configuración.
 */
function conPortadaDelSeed(espacios: Espacio[]): Espacio[] {
  return espacios.map((e) => {
    // Módulos retirados del catálogo (p. ej. 'asistencia', 'admin_cliente_sedes')
    // pueden seguir en stores viejos: se descartan al leer.
    const modulos = e.modulos.filter((m) => MODULOS_DISPONIBLES.some((d) => d.id === m));
    const base = modulos.length === e.modulos.length ? e : { ...e, modulos };
    if (base.imagenUrl) return base;
    const seed = ESPACIOS_SEED.find((s) => s.id === base.id);
    return seed?.imagenUrl ? { ...base, imagenUrl: seed.imagenUrl } : base;
  });
}

function readStore(): Espacio[] {
  if (typeof window === 'undefined') return ESPACIOS_SEED;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      return conPortadaDelSeed(JSON.parse(raw) as Espacio[]);
    } catch {
      return ESPACIOS_SEED;
    }
  }
  // Migración desde la versión anterior: conserva las personalizaciones del
  // usuario (imágenes de las tarjetas, espacios creados, estados de lectura…) y
  // solo descarta los usuarios/notificaciones ficticios que Cerro Verde traía en
  // el seed viejo.
  const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
  if (legacyRaw) {
    try {
      const legacy = JSON.parse(legacyRaw) as Espacio[];
      const migrado = conPortadaDelSeed(
        legacy.map((e) =>
          e.id === 'cerro-verde' ? { ...e, usuarios: [], notificaciones: [] } : e,
        ),
      );
      writeStore(migrado);
      return migrado;
    } catch {
      /* si el store viejo está corrupto, cae al seed limpio */
    }
  }
  writeStore(ESPACIOS_SEED);
  return ESPACIOS_SEED;
}

function writeStore(espacios: Espacio[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(espacios));
}

function generarId(nombre: string): string {
  const base = nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return `${base}-${Date.now().toString(36)}`;
}

/** Id local (clave del store y de la URL /espacios/:id) para un programa de la BD. */
function espacioIdParaPrograma(programa: Programa): string {
  const cableado = Object.entries(ESPACIO_A_PROGRAMA_CODIGO).find(([, c]) => c === programa.codigo);
  if (cableado) return cableado[0];
  const slug = programa.codigo.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return slug.startsWith('demo-') ? slug : `demo-${slug}`;
}

/** Tarjeta local nueva para un programa que aún no estaba en el navegador (p. ej. un demo creado en otro equipo). */
function espacioDesdePrograma(programa: Programa, existentes: Espacio[]): Espacio {
  const plantilla =
    existentes.find((e) => e.programaCodigo === programa.plantillaCodigo) ??
    ESPACIOS_SEED.find((e) => ESPACIO_A_PROGRAMA_CODIGO[e.id] === programa.plantillaCodigo);
  return {
    id: espacioIdParaPrograma(programa),
    nombre: programa.nombre,
    codigo: programa.codigo,
    icono: plantilla?.icono ?? 'corporate_fare',
    colorRgb: colorParaIndice(existentes.length),
    imagenUrl: null,
    ubicacion: programa.ubicacion,
    responsable: programa.responsable?.email ?? null,
    estado: programa.esDemo ? 'en_construccion' : 'activo',
    modulos: plantilla?.modulos ?? ['cronograma', 'personal'],
    usuarios: [],
    notificaciones: [],
    createdAt: new Date().toISOString(),
    programaCodigo: programa.codigo,
    esDemo: programa.esDemo,
    plantillaCodigo: programa.plantillaCodigo,
  };
}

/**
 * Sincroniza el store local con `GET /programas`: SM/CV se enlazan por su id
 * cableado y cada demo de la BD obtiene (o conserva) su tarjeta. Los datos
 * generales (nombre/código/ubicación) mandan desde la BD; lo visual (icono,
 * portada, módulos, color) se conserva del navegador.
 */
async function sincronizarConProgramas(espacios: Espacio[]): Promise<Espacio[]> {
  const programas = await fetchProgramas();
  if (programas.length === 0) return espacios;

  const resultado = [...espacios];
  let cambio = false;

  for (const programa of programas) {
    const id = espacioIdParaPrograma(programa);
    registrarProgramaDeEspacio(id, programa.codigo);

    const idx = resultado.findIndex((e) => e.id === id || e.programaCodigo === programa.codigo);
    if (idx === -1) {
      resultado.push(espacioDesdePrograma(programa, resultado));
      cambio = true;
      continue;
    }
    const actual = resultado[idx];
    if (
      actual.programaCodigo !== programa.codigo ||
      actual.esDemo !== programa.esDemo ||
      actual.plantillaCodigo !== programa.plantillaCodigo
    ) {
      resultado[idx] = {
        ...actual,
        programaCodigo: programa.codigo,
        esDemo: programa.esDemo,
        plantillaCodigo: programa.plantillaCodigo,
      };
      cambio = true;
    }
  }

  // Un demo borrado en la BD desaparece del navegador.
  const codigosVivos = new Set(programas.map((p) => p.codigo));
  const filtrado = resultado.filter(
    (e) => !e.esDemo || !e.programaCodigo || codigosVivos.has(e.programaCodigo),
  );
  if (filtrado.length !== resultado.length) cambio = true;

  if (cambio) writeStore(filtrado);
  return filtrado;
}

export async function fetchEspacios(): Promise<Espacio[]> {
  const sincronizados = await sincronizarConProgramas(readStore());
  return delay(sincronizados);
}

async function conDatosReales(espacio: Espacio): Promise<Espacio> {
  const codigoPrograma = ESPACIO_A_PROGRAMA_CODIGO[espacio.id];
  if (!codigoPrograma) return espacio;

  const programa = await fetchPrograma(codigoPrograma);
  if (!programa) return espacio;

  return {
    ...espacio,
    codigo: programa.codigo,
    nombre: programa.nombre,
    ubicacion: programa.ubicacion,
    responsable: programa.responsable?.email ?? null,
    programaCodigo: programa.codigo,
    esDemo: programa.esDemo,
    plantillaCodigo: programa.plantillaCodigo,
  };
}

export async function fetchEspacio(id: string): Promise<Espacio | null> {
  // Recarga directa de /espacios/demo-…: el mapa espacio→programa se puebla
  // al listar, así que se sincroniza antes de buscar.
  const espacios = ESPACIO_A_PROGRAMA_CODIGO[id]
    ? readStore()
    : await sincronizarConProgramas(readStore());
  const espacio = espacios.find((e) => e.id === id) ?? null;
  if (!espacio) return delay(null);
  return delay(await conDatosReales(espacio));
}

export async function crearEspacio(input: CrearEspacioInput): Promise<Espacio> {
  const espacios = readStore();

  if (input.tipo === 'demo') {
    if (!input.plantilla) throw new Error('Elige el proyecto que el demo va a replicar.');
    // El programa nace en la BD (con su copia de catálogos) y aquí solo se
    // guarda la tarjeta. Si el backend falla, no queda tarjeta huérfana.
    const programa = await crearProgramaDemo({
      nombre: input.nombre,
      codigo: input.codigo,
      plantilla: input.plantilla,
    });
    const plantilla =
      espacios.find((e) => e.programaCodigo === input.plantilla) ??
      espacios.find((e) => ESPACIO_A_PROGRAMA_CODIGO[e.id] === input.plantilla);
    const nuevo: Espacio = {
      ...espacioDesdePrograma(programa, espacios),
      icono: input.icono,
      modulos: input.modulos.length ? input.modulos : (plantilla?.modulos ?? []),
    };
    registrarProgramaDeEspacio(nuevo.id, programa.codigo);
    writeStore([...espacios, nuevo]);
    return nuevo;
  }

  const nuevo: Espacio = {
    id: generarId(input.nombre),
    nombre: input.nombre,
    codigo: input.codigo,
    icono: input.icono,
    colorRgb: colorParaIndice(espacios.length),
    imagenUrl: null,
    ubicacion: null,
    responsable: null,
    estado: 'activo',
    modulos: input.modulos,
    usuarios: [],
    notificaciones: [],
    createdAt: new Date().toISOString(),
    programaCodigo: null,
    esDemo: false,
    plantillaCodigo: null,
  };
  const actualizado = [...espacios, nuevo];
  writeStore(actualizado);
  return delay(nuevo);
}

/**
 * San Martín y Cerro Verde son permanentes: nunca se eliminan. Todo lo demás
 * (demos de la BD y espacios de prueba creados solo en el navegador) sí.
 */
export function esEspacioEliminable(espacio: Espacio): boolean {
  if (espacio.esDemo) return true;
  const programa = espacio.programaCodigo ?? ESPACIO_A_PROGRAMA_CODIGO[espacio.id] ?? null;
  return programa === null;
}

/**
 * Elimina un espacio de prueba. Si es un demo de la BD, primero se borra allí
 * (con toda su isla de datos) y solo si el backend acepta cae la tarjeta
 * local; si es un espacio que solo existe en el navegador, basta con quitarlo
 * del store. SM y CV se rechazan aquí mismo.
 */
export async function eliminarEspacio(id: string): Promise<void> {
  const espacios = readStore();
  const espacio = espacios.find((e) => e.id === id);
  if (!espacio) throw new Error('Espacio no encontrado');
  if (!esEspacioEliminable(espacio)) {
    throw new Error(`${espacio.nombre} es un proyecto permanente y no puede eliminarse.`);
  }

  if (espacio.esDemo && espacio.programaCodigo) {
    await eliminarProgramaDemo(espacio.programaCodigo);
    delete ESPACIO_A_PROGRAMA_CODIGO[id];
  }
  writeStore(espacios.filter((e) => e.id !== id));
  await delay(undefined);
}

export async function actualizarEspacio(
  id: string,
  cambios: Partial<
    Pick<Espacio, 'imagenUrl' | 'ubicacion' | 'responsable' | 'nombre' | 'codigo' | 'modulos' | 'estado'>
  >,
): Promise<Espacio> {
  const espacios = readStore();
  const idx = espacios.findIndex((e) => e.id === id);
  if (idx === -1) throw new Error('Espacio no encontrado');

  const codigoPrograma = ESPACIO_A_PROGRAMA_CODIGO[id];
  if (codigoPrograma && (cambios.nombre !== undefined || cambios.codigo !== undefined)) {
    const programa = await actualizarPrograma(codigoPrograma, {
      nombre: cambios.nombre,
      codigo: cambios.codigo,
    });
    if (programa) {
      ESPACIO_A_PROGRAMA_CODIGO[id] = programa.codigo;
    }
  }

  const actualizado = { ...espacios[idx], ...cambios };
  const nuevos = [...espacios];
  nuevos[idx] = actualizado;
  writeStore(nuevos);
  return delay(await conDatosReales(actualizado));
}

export async function fetchUsuariosEspacio(id: string): Promise<UsuarioEspacio[]> {
  const programa = programaUsuariosDe(id);
  if (programa) return fetchUsuariosReales(programa);
  const espacio = await fetchEspacio(id);
  return espacio?.usuarios ?? [];
}

export async function crearUsuarioEspacio(
  espacioId: string,
  input: CrearUsuarioEspacioInput,
): Promise<UsuarioEspacio> {
  const programa = programaUsuariosDe(espacioId);
  if (programa) return crearUsuarioReal(input, programa);

  const espacios = readStore();
  const idx = espacios.findIndex((e) => e.id === espacioId);
  if (idx === -1) throw new Error('Espacio no encontrado');
  const nuevoUsuario: UsuarioEspacio = {
    id: `u-${Date.now().toString(36)}`,
    nombre: [input.apellidos, input.nombres].filter(Boolean).join(', '),
    nombres: input.nombres,
    apellidos: input.apellidos,
    email: input.email,
    fotoUrl: input.fotoUrl ?? null,
    rol: input.rol,
  };
  const nuevos = [...espacios];
  nuevos[idx] = { ...nuevos[idx], usuarios: [...nuevos[idx].usuarios, nuevoUsuario] };
  writeStore(nuevos);
  return delay(nuevoUsuario);
}

export async function cambiarRolUsuario(
  espacioId: string,
  usuarioId: string,
  rol: RolUsuarioEspacio,
): Promise<UsuarioEspacio> {
  if (programaUsuariosDe(espacioId)) return cambiarRolUsuarioReal(usuarioId, rol);

  const espacios = readStore();
  const idx = espacios.findIndex((e) => e.id === espacioId);
  if (idx === -1) throw new Error('Espacio no encontrado');
  const usuarios = espacios[idx].usuarios.map((u) => (u.id === usuarioId ? { ...u, rol } : u));
  const usuarioActualizado = usuarios.find((u) => u.id === usuarioId);
  if (!usuarioActualizado) throw new Error('Usuario no encontrado');
  const nuevos = [...espacios];
  nuevos[idx] = { ...nuevos[idx], usuarios };
  writeStore(nuevos);
  return delay(usuarioActualizado);
}

export async function editarUsuarioEspacio(
  espacioId: string,
  usuarioId: string,
  input: EditarUsuarioEspacioInput,
): Promise<UsuarioEspacio> {
  if (programaUsuariosDe(espacioId)) return editarUsuarioReal(usuarioId, input);

  const espacios = readStore();
  const idx = espacios.findIndex((e) => e.id === espacioId);
  if (idx === -1) throw new Error('Espacio no encontrado');
  const usuarios = espacios[idx].usuarios.map((u) =>
    u.id === usuarioId
      ? {
          ...u,
          nombre: [input.apellidos, input.nombres].filter(Boolean).join(', '),
          nombres: input.nombres,
          apellidos: input.apellidos,
          email: input.email,
        }
      : u,
  );
  const usuarioActualizado = usuarios.find((u) => u.id === usuarioId);
  if (!usuarioActualizado) throw new Error('Usuario no encontrado');
  const nuevos = [...espacios];
  nuevos[idx] = { ...nuevos[idx], usuarios };
  writeStore(nuevos);
  return delay(usuarioActualizado);
}

export async function resetearContrasenaUsuario(
  espacioId: string,
  usuarioId: string,
  contrasena: string,
): Promise<UsuarioEspacio> {
  if (programaUsuariosDe(espacioId)) return resetearContrasenaUsuarioReal(usuarioId, contrasena);

  const espacios = readStore();
  const idx = espacios.findIndex((e) => e.id === espacioId);
  if (idx === -1) throw new Error('Espacio no encontrado');
  const usuarioActualizado = espacios[idx].usuarios.find((u) => u.id === usuarioId);
  if (!usuarioActualizado) throw new Error('Usuario no encontrado');
  return delay(usuarioActualizado);
}

export async function eliminarUsuarioEspacio(espacioId: string, usuarioId: string): Promise<void> {
  if (programaUsuariosDe(espacioId)) return eliminarUsuarioReal(usuarioId);

  const espacios = readStore();
  const idx = espacios.findIndex((e) => e.id === espacioId);
  if (idx === -1) throw new Error('Espacio no encontrado');
  const usuarios = espacios[idx].usuarios.filter((u) => u.id !== usuarioId);
  const nuevos = [...espacios];
  nuevos[idx] = { ...nuevos[idx], usuarios };
  writeStore(nuevos);
  return delay(undefined);
}

export async function agregarNotificacion(
  espacioId: string,
  notif: Omit<import('./types').NotificacionEspacio, 'id'>,
): Promise<void> {
  const espacios = readStore();
  const idx = espacios.findIndex((e) => e.id === espacioId);
  if (idx === -1) return;
  const nueva = {
    ...notif,
    id: `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
  };
  const nuevos = [...espacios];
  nuevos[idx] = { ...nuevos[idx], notificaciones: [nueva, ...nuevos[idx].notificaciones] };
  writeStore(nuevos);
  await delay(undefined);
}

export async function marcarNotificacionLeida(
  espacioId: string,
  notificacionId: string,
): Promise<void> {
  const espacios = readStore();
  const idx = espacios.findIndex((e) => e.id === espacioId);
  if (idx === -1) throw new Error('Espacio no encontrado');
  const notificaciones = espacios[idx].notificaciones.map((n) =>
    n.id === notificacionId ? { ...n, leida: true } : n,
  );
  const nuevos = [...espacios];
  nuevos[idx] = { ...nuevos[idx], notificaciones };
  writeStore(nuevos);
  await delay(undefined);
}
