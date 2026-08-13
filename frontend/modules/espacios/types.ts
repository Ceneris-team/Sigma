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
  /** Ficha de planilla enlazada. Sin ella el usuario no puede asignarse al
   *  equipo de un proyecto: Cronograma referencia `personal`, no `usuarios`. */
  personalId?: string | null;
  personalNombre?: string | null;
  personalDni?: string | null;
}

/** Trabajador de planilla ofrecido en el selector del alta de usuario. */
export interface PersonalVinculable {
  id: string;
  dni: string;
  nombre: string;
  cargo: string | null;
  /** Nombre de la cuenta que ya lo tiene enlazado, o null si está libre. */
  usuarioVinculado: string | null;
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
}

export interface CrearEspacioInput {
  nombre: string;
  codigo: string;
  icono: IconoEspacio;
  modulos: ModuloEspacioId[];
}

export interface CrearUsuarioEspacioInput {
  apellidos: string;
  nombres: string;
  email: string;
  contrasena: string;
  rol: RolUsuarioEspacio;
  fotoUrl?: string | null;
  /** `personal.id` a enlazar. Obligatorio cuando el rol es monitorista. */
  personalId?: string | null;
}

export interface EditarUsuarioEspacioInput {
  apellidos: string;
  nombres: string;
  email: string;
  /** Omitir deja el enlace de planilla como está; null lo quita. */
  personalId?: string | null;
}
