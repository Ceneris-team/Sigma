// frontend/modules/espacios/types.ts
// Workspaces de nivel Owner (selector de espacios + panel de administración).
// No confundir con `Proyecto` (backend/src/modules/proyectos): esa entidad es
// el contrato de servicio operativo (cliente, sede, fechas, cronograma).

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
  | 'comercial'
  | 'emergencias'
  | 'metas_monitoreo'
  | 'horas_extra'
  | 'ausencias'
  | 'campo'
  | 'informes'
  | 'cadenas'
  | 'cadena_multiple'
  | 'cadenas_por_firmar'
  | 'mi_firma'
  | 'base_datos'
  | 'catalogos'
  | 'analisis_datos'
  | 'admin_monitoristas';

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
  | 'administrador_contrato';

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
   * Programa real en el backend (tabla `programas`: SM, CV, DEMO-…). Desde la
   * Fase 2 todo espacio sale de un programa, así que siempre viene. Es el
   * valor que viaja en el header `X-Programa` al entrar al espacio (ver
   * lib/programa-activo.ts).
   */
  programaCodigo?: string | null;
  /** 'SM' ⇒ exporta PDF; 'CV' ⇒ exporta Excel (+ PDF derivado). */
  presetFicha?: 'SM' | 'CV' | null;
  /** Entorno de prueba: isla de datos que replica la estructura de `plantillaCodigo`. */
  esDemo?: boolean;
  /** 'SM' | 'CV': plantilla del demo; decide qué dashboard se abre (/inicio o /inicioCV). */
  plantillaCodigo?: string | null;
}

/** Programas que un demo puede replicar. */
export type PlantillaDemo = 'SM' | 'CV';

export interface CrearEspacioInput {
  nombre: string;
  codigo: string;
  icono: IconoEspacio;
  modulos: string[];
  /** Todo espacio nuevo es un demo (POST /programas/demo); se conserva por compatibilidad. */
  tipo?: 'demo';
  /** Programa cuya estructura replica el demo (la UI siempre usa 'CV'). */
  plantilla: PlantillaDemo;
  /** Color del proyecto, "r, g, b"; se aplica al diseño de Cerro Verde. */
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
  apellidos: string;
  nombres: string;
  email: string;
  /** Omitir deja la ficha enlazada como está; vacío o null la desenlaza. */
  dni?: string | null;
}
