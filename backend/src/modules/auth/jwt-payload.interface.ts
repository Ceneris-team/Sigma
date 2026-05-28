export interface JwtPayload {
  sub: string;        // usuario.id (UUID)
  email: string;
  rolNombre: string;  // 'administrador' | 'lider_proyecto' | etc.
  rolId: string;
  permisos: string[];
  iat?: number;
  exp?: number;
}
