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
