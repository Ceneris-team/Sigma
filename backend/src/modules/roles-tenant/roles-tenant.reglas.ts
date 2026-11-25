import { BadRequestException, ConflictException } from '@nestjs/common';
export function permisosDelegables(
  elegidos: string[],
  disponibles: string[],
): string[] {
  if (!Array.isArray(elegidos) || elegidos.some((p) => typeof p !== 'string'))
    throw new BadRequestException('Permisos inválidos.');
  const base = new Set(disponibles);
  if (elegidos.some((p) => !base.has(p)))
    throw new BadRequestException(
      'Solo puedes elegir permisos de la plantilla funcional seleccionada.',
    );
  return [...new Set(elegidos)].sort();
}
export function exigirRolEditable(protegido: boolean) {
  if (protegido)
    throw new ConflictException(
      'El administrador base está protegido para conservar la administración del tenant.',
    );
}
