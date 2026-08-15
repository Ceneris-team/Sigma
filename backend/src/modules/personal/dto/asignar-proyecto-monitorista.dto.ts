import { IsOptional, IsUUID, ValidateIf } from 'class-validator';

/**
 * Cambio de proyecto de un monitorista desde Ver personal → Monitoristas.
 * `null` deja al monitorista sin proyecto (se cierra la asignación vigente).
 */
export class AsignarProyectoMonitoristaDto {
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsUUID('4', { message: 'proyectoId debe ser un UUID válido' })
  proyectoId?: string | null;
}
