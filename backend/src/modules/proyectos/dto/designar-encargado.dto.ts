import { IsOptional, IsUUID, ValidateIf } from 'class-validator';

export class DesignarEncargadoDto {
  /** UUID del personal asignado al proyecto, o null para quitar encargado. */
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsUUID('4', { message: 'personalId debe ser un UUID válido.' })
  @IsOptional()
  personalId?: string | null;
}
