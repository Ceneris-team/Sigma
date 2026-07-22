export interface JwtPayload {
  sub: string; // usuario.id (UUID)
  email: string;
  rolNombre: string; // 'administrador' | 'lider_proyecto' | etc.
  rolId: string;
  permisos: string[];
  programaId: string | null; // usuario.programaId (null = sin restricción de programa)
  programaCodigo: string | null; // 'SM' | 'CV' | etc.
  iat?: number;
  exp?: number;
}
