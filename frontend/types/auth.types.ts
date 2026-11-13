export type PermisosMap = Record<string, string[]>;

export type LoginDto = {
  email: string;
  password: string;
};

export type UsuarioRol = {
  nombre: string;
  etiqueta: string;
};

export type UsuarioPrograma = {
  codigo: string;
  nombre: string;
  /** Entorno de prueba aislado (ver backend programas.es_demo). */
  esDemo?: boolean;
  /** Código del programa cuya estructura replica el demo. */
  plantillaCodigo?: string | null;
  /** Motor del preset de ficha del programa (presets_ficha.motor_export): decide su dashboard. */
  motorExport?: 'pdf_descriptor' | 'excel_plantilla' | null;
};

export type UsuarioAuth = {
  id: string;
  nombres: string;
  apellidos: string;
  email: string;
  rol: UsuarioRol;
  /** Programa/espacio dueño del usuario. null en respuestas antiguas. */
  programa?: UsuarioPrograma | null;
  /** Firma propia (gabinetista, luego administrador de contrato), estampada
   *  en el PDF exportado de las cadenas que firma. null si no la registró. */
  firmaImagenUrl?: string | null;
  /**
   * Modo híbrido: monitorista o gabinetista que trabaja en los
   * dos frentes a la vez. Lo activa el líder/supervisor desde "Equipo de
   * trabajo"; llega fresco en cada `/auth/me`, no del JWT, para que el cambio
   * se vea al recargar sin volver a iniciar sesión.
   */
  hibrido?: boolean;
};

export type LoginResponse = {
  accessToken: string;
  tokenType: string;
  /** Segundos de vida del JWT de acceso (HU-19). Antes era "8h". */
  expiresIn: number | string;
  usuario: UsuarioAuth;
};
