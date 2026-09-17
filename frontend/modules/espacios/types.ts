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

export type ModuloEspacioId =
  | 'cronograma'
  | 'personal'
  | 'equipos'
  | 'comercial'
  | 'emergencias'
  | 'metas_monitoreo'
  | 'asistencia'
  | 'admin_cliente_sedes';

export interface ModuloEspacio {
  id: ModuloEspacioId;
  etiqueta: string;
  icono: string;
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
  modulos: ModuloEspacioId[];
  usuarios: UsuarioEspacio[];
  notificaciones: NotificacionEspacio[];
  createdAt: string;
  /**
   * Programa real en el backend (tabla `programas`: SM, CV, DEMO-…). null en
   * espacios creados solo en el navegador. Es el valor que viaja en el header
   * `X-Programa` al entrar al espacio (ver lib/programa-activo.ts).
   */
  programaCodigo?: string | null;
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
  modulos: ModuloEspacioId[];
  /** 'demo' crea un programa de prueba en el backend (POST /programas/demo). */
  tipo?: 'real' | 'demo';
  /** Obligatorio cuando `tipo === 'demo'`. */
  plantilla?: PlantillaDemo;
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
