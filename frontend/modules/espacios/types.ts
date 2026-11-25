// frontend/modules/espacios/types.ts
// Workspaces de nivel Owner (selector de espacios + panel de administración).
// No confundir con `Proyecto` (backend/src/modules/proyectos): esa entidad es
// el contrato de servicio operativo (cliente, sede, fechas, cronograma).
import type { MotorExport } from '@/lib/modulos-rutas';

export type IconoEspacio =
  | 'corporate_fare'
  | 'landscape'
  | 'factory'
  | 'domain'
  | 'location_city'
  | 'park';

/**
 * Claves de módulo que el CÓDIGO nombra (p. ej. las barras laterales, para
 * decir qué ítem pertenece a qué módulo). No es el catálogo: el catálogo es
 * la tabla `modulos` (GET /configuracion-espacio/modulos, `ModuloCatalogo`),
 * y un módulo nuevo existe aunque no esté en esta unión.
 */
export type ModuloEspacioId =
  | 'inicio'
  | 'cronograma'
  | 'personal'
  | 'equipo_trabajo'
  | 'equipos'
  | 'metas_monitoreo'
  | 'campo'
  | 'informes'
  | 'cadenas'
  | 'cadena_multiple'
  | 'cadenas_por_firmar'
  | 'mi_firma'
  | 'base_datos'
  | 'catalogos'
  | 'analisis_datos'
  | 'subproyectos';

/**
 * Módulo que exige preset de ficha (formato PDF o Excel). El resto de lo de
 * fichas depende de él, así que un programa sin este módulo nace sin preset.
 */
export const MODULO_GASES = 'analisis_datos';
export const MODULO_FICHAS: ModuloEspacioId = 'campo';

/** Una fila del catálogo de módulos (tabla `modulos`), tal como la sirve el backend. */
export interface ModuloCatalogo {
  clave: string;
  etiqueta: string;
  descripcion: string | null;
  icono: string | null;
  orden: number;
  /** No se puede apagar (modulos.es_core). */
  esCore: boolean;
  /** Claves de los módulos que tienen que estar encendidos para encender este. */
  requiere: string[];
}

export type RolUsuarioEspacio =
  | 'monitorista'
  | 'gabinete'
  | 'administrador'
  | 'lider'
  | 'supervisor'
  | 'owner'
  | 'aprobador_firmante';

export type EstadoEspacio = 'activo' | 'completado' | 'inactivo' | 'en_construccion';

export interface UsuarioEspacio {
  id: string;
  /** Nombre a mostrar: "Apellidos, Nombres" (compuesto por el backend). */
  nombre: string;
  nombres: string;
  apellidos: string;
  email: string;
  fotoUrl: string | null;
  rol: RolUsuarioEspacio;
  activo?: boolean;
  /** Ficha de personal enlazada. Sin ella el usuario no puede asignarse al
   *  equipo de un proyecto: Cronograma referencia `personal`, no `usuarios`.
   *  En los monitoristas la crea el backend a partir del DNI. */
  personalId?: string | null;
  personalNombre?: string | null;
  personalDni?: string | null;
}

export interface NotificacionEspacio {
  id: string;
  titulo: string;
  mensaje: string;
  fecha: string; // ISO
  leida: boolean;
}

export interface Espacio {
  id: string;
  iaHabilitada: boolean;
  /** Norma con que nacen los límites de gases (HU-34); null = sin siembra. */
  normaGases: string | null;
  nombre: string;
  codigo: string;
  icono: IconoEspacio;
  colorRgb: string; // "r, g, b" para usar en rgba(...)
  imagenUrl: string | null;
  ubicacion: string | null;
  responsable: string | null;
  estado: EstadoEspacio;
  /** Claves encendidas en la BD, todas: también las que el código no conoce. */
  modulos: string[];
  usuarios: UsuarioEspacio[];
  notificaciones: NotificacionEspacio[];
  createdAt: string;
  /**
   * Programa real en el backend (tabla `programas`). Desde la Fase 2 todo
   * espacio sale de un programa, así que siempre viene. Es el valor que viaja
   * en el header `X-Programa` al entrar al espacio (ver lib/programa-activo.ts).
   */
  programaCodigo?: string | null;
  /** Clave del preset de ficha (presets_ficha.clave): un dato, el código no la compara. */
  presetFicha?: string | null;
  presetEtiqueta?: string | null;
  /** Motor del preset: decide la exportación y la familia de pantallas. */
  motorExport?: MotorExport | null;
  /** El preset tiene firma final del aprobador sobre las cadenas aprobadas. */
  firmaFinal?: boolean;
  /** Plantilla del código de subproyecto: '{CODIGO}-{####}'. */
  formatoCodigoProyecto?: string;
  /** Entorno de prueba: isla de datos que replica la estructura de `plantillaCodigo`. */
  esDemo?: boolean;
  /** Código del programa que replica el demo (hereda su preset). */
  plantillaCodigo?: string | null;
}

/** Una fila activa de `presets_ficha` (GET /configuracion-espacio/presets). */
export interface PresetFicha {
  clave: string;
  etiqueta: string;
  motorExport: MotorExport;
  firmaFinal: boolean;
  /** Código del programa del que se copian los catálogos; null = nace sin ellos. */
  programaBase: string | null;
}

export interface CrearEspacioInput {
  nombre: string;
  codigo: string;
  icono: IconoEspacio;
  modulos: string[];
  /**
   * 'programa': un programa real con su preset (POST /programas).
   * 'demo': una isla de prueba que replica otro programa (POST /programas/demo).
   */
  tipo: 'programa' | 'demo';
  /** Clave del preset de ficha; obligatoria solo si el programa enciende Fichas de campo. */
  presetFicha?: string;
  /** Código del programa que replica un demo. */
  plantilla?: string;
  /** Claves de agente elegidas; sin indicar, todos los del catálogo copiado. */
  agentes?: string[];
  /** Color del proyecto, "r, g, b". */
  colorRgb?: string;
}

export interface CrearUsuarioEspacioInput {
  apellidos: string;
  nombres: string;
  email: string;
  contrasena: string;
  rol: RolUsuarioEspacio;
  fotoUrl?: string | null;
  /** DNI de la persona. Obligatorio cuando el rol es monitorista: con él el
   *  backend resuelve o crea su ficha en `personal`. */
  dni?: string | null;
}

export interface EditarUsuarioEspacioInput {
  activo?: boolean;
  apellidos: string;
  nombres: string;
  email: string;
  /** Omitir deja la ficha enlazada como está; vacío o null la desenlaza. */
  dni?: string | null;
}
