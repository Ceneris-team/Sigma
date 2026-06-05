import { IsDateString, IsInt, IsNotEmpty, IsOptional, Min } from 'class-validator';

/**
 * DTO para reprogramar bloques de ejecución de un proyecto con cronograma activado.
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
}
