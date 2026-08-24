/** Fila del panel "Administrar monitoristas" (backend: MonitoristaAdminItem). */
export interface MonitoristaAdmin {
  id: string;
  nombres: string;
  apellidos: string;
  /** "Apellidos, Nombres". */
  nombreCompleto: string;
  email: string;
  activo: boolean;
  hibrido: boolean;
  personalId: string | null;
  dni: string | null;
  cargo: string | null;
  areaNombre: string | null;
  disponibilidad: string | null;
  /** Firma que el monitorista registró desde su panel de firmas. */
  firmaImagenUrl: string | null;
  /** Respaldo: imagen versionada en el servidor con su nombre en el archivo. */
  firmaPredefinidaUrl: string | null;
}

/** Alta desde el panel. El rol lo fija el backend (siempre `monitorista`), y con
 *  él el cargo de la ficha de personal (MONITORISTA): por eso no se piden. */
export interface CrearMonitoristaInput {
  nombres: string;
  apellidos: string;
  email: string;
  /** Contraseña inicial (mínimo 8 caracteres). */
  contrasena: string;
  /** Obligatorio: con él nace su ficha de personal. */
  dni: string;
}

export interface ActualizarMonitoristaInput {
  nombres: string;
  apellidos: string;
  email: string;
  /** Omitir = no tocar el enlace con la ficha de personal. */
  dni?: string | null;
  cargo?: string | null;
  areaNombre?: string | null;
  activo?: boolean;
}
