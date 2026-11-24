export interface JwtPayload {
  /** HU-20: metadatos y permisos del perfil vigente de la organización. */
  rolTenantId?: string;
  rolTenantEtiqueta?: string;
  permisosTenant?: boolean;
  sub: string; // usuario.id (UUID)
  email: string;
  /**
   * Rol DENTRO del programa activo, no el global. Desde la Fase 1 sale de
   * `usuario_programa_rol`, con `usuarios.rol_id` como respaldo (ver
   * `AuthService.resolverRolEnPrograma`). Cambiar de espacio reemite el token
   * con el rol del espacio nuevo: `POST /auth/cambiar-programa`.
   */
  rolNombre: string; // 'administrador' | 'lider_proyecto' | etc.
  rolId: string;
  /** Permisos del rol de arriba, también los del programa activo. */
  permisos: string[];
  programaId: string | null; // programa activo (null = owner sin espacio elegido)
  programaCodigo: string | null; // programas.codigo
  /**
   * `usuarios.permisos_version` al emitir el token. La estrategia JWT lo
   * compara con el de la base en cada petición: si no coincide, el token se
   * rechaza. Sin esto, un cambio de rol tardaba en notarse lo que dura el
   * token (JWT_EXPIRES_IN, 8 horas).
   *
   * Opcional a propósito: los tokens emitidos antes de la Fase 1 no lo traen y
   * se siguen aceptando para no echar a nadie a media jornada. Caducan solos.
   */
  permisosVersion?: number;
  /**
   * Id de la fila de `sesiones` (HU-19). La estrategia JWT rechaza el token si
   * esa sesión ya se cerró: logout, "cerrar en todos los dispositivos" o
   * contraseña restablecida. Opcional solo por los tokens de 8 h emitidos
   * antes de HU-19; esos los corta `usuarios.sesiones_revocadas_en`.
   */
  sid?: string;
  iat?: number;
  exp?: number;
}
