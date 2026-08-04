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
};

export type LoginResponse = {
  accessToken: string;
  tokenType: string;
  expiresIn: string;
  usuario: UsuarioAuth;
};
