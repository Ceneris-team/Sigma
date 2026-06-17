import { IsDateString, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * DTO para reprogramar bloques de ejecución de un proyecto con cronograma activado.
 * HU-49: motivo obligatorio para trazabilidad.
 */
export class ActualizarCronogramaDto {
  @IsNotEmpty({ message: 'La fecha de inicio es obligatoria.' })
  @IsDateString({}, { message: 'La fecha de inicio debe tener formato YYYY-MM-DD.' })
  fecha_inicio: string;

  @IsNotEmpty({ message: 'La fecha de fin es obligatoria.' })
  @IsDateString({}, { message: 'La fecha de fin debe tener formato YYYY-MM-DD.' })
  fecha_fin: string;

  @IsOptional()
  @IsInt({ message: 'dias_traslado debe ser un número entero.' })
  @Min(0, { message: 'dias_traslado no puede ser negativo.' })
  dias_traslado?: number;

  @IsOptional()
  @IsInt({ message: 'dias_induccion debe ser un número entero.' })
  @Min(0, { message: 'dias_induccion no puede ser negativo.' })
  dias_induccion?: number;

  @IsOptional()
  @IsInt({ message: 'headcount debe ser un número entero.' })
  @Min(0, { message: 'headcount no puede ser negativo.' })
  headcount?: number;

  @IsString({ message: 'El motivo es obligatorio.' })
  @MinLength(5, { message: 'El motivo debe tener al menos 5 caracteres.' })
  @MaxLength(500, { message: 'El motivo no puede superar los 500 caracteres.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  motivo!: string;
}
