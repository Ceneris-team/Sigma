/**
 * Aislamiento multiprograma (San Martín / Cerro Verde) para acciones de revisión
 * sobre fichas de campo. `administrador` (o un usuario sin programa asignado)
 * no está restringido; el resto solo puede actuar sobre fichas de su propio programa.
 */
export function puedeActuarEnPrograma(
  rolNombre: string,
  usuarioProgramaId: string | null,
  fichaProgramaId: string | null,
): boolean {
  if (rolNombre === 'administrador' || usuarioProgramaId === null) return true;
  return usuarioProgramaId === fichaProgramaId;
}
