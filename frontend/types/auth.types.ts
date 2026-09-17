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
  /** 'SM' | 'CV': programa cuya estructura replica el demo; decide su dashboard. */
  plantillaCodigo?: string | null;
};

export type UsuarioAuth = {
  id: string;
  nombres: string;
  apellidos: string;
  email: string;
  rol: UsuarioRol;
  /** Programa/espacio dueño del usuario (SM, CV…). null en respuestas antiguas. */
  programa?: UsuarioPrograma | null;
  /** Firma propia (gabinetista, luego administrador de contrato), estampada
   *  en el PDF de Cerro Verde exportado. null si no la registró. */
  firmaImagenUrl?: string | null;
  /**
   * Modo híbrido (Cerro Verde): monitorista o gabinetista que trabaja en los
   * dos frentes a la vez. Lo activa el líder/supervisor desde "Equipo de
   * trabajo"; llega fresco en cada `/auth/me`, no del JWT, para que el cambio
   * se vea al recargar sin volver a iniciar sesión.
   */
  hibrido?: boolean;
};

export type LoginResponse = {
  accessToken: string;
  tokenType: string;
  expiresIn: string;
  usuario: UsuarioAuth;
};
