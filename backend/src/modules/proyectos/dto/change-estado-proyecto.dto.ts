import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

export const ESTADOS_PROYECTO = [
  'en_planificacion',
  'activo',
  'reprogramado',
  'completado',
  'cerrado',
] as const;

export type EstadoProyecto = typeof ESTADOS_PROYECTO[number];

/**
 * HU-49: DTO para cambiar el estado de un proyecto manualmente.
 * El motivo es obligatorio para cambios que impliquen
 * reprogramación, reactivación o cierre definitivo.
 */
export class ChangeEstadoProyectoDto {
  @IsIn(ESTADOS_PROYECTO as unknown as string[])
  estado!: EstadoProyecto;

  @IsString()
  @MinLength(5, { message: 'El motivo debe tener al menos 5 caracteres.' })
  @MaxLength(500, { message: 'El motivo no puede superar los 500 caracteres.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  motivo!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  observacion?: string;
}
