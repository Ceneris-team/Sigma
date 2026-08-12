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
}

export interface EditarUsuarioEspacioInput {
  apellidos: string;
  nombres: string;
  email: string;
}
