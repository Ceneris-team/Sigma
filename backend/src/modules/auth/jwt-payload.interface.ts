export interface JwtPayload {
  sub: string;        // usuario.id (UUID)
  email: string;
  rolNombre: string;  // 'administrador' | 'lider_proyecto' | etc.
  rolId: string;
  iat?: number;
  exp?: number;
}
