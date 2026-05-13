export interface LoginDto {
  email: string;
  password: string;
}

export interface RolAuth {
  nombre: string;
  etiqueta: string;
}

export interface UsuarioAuth {
  id: string;
  nombres: string;
  apellidos: string;
  email: string;
  rol: RolAuth;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer' | string;
  expiresIn: string;
  usuario: UsuarioAuth;
}

export type PermisosMap = Record<string, string[]>;
