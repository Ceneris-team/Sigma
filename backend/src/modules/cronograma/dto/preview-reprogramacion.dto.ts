import { IsDateString, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';

/**
 * HU-49: DTO para previsualizar una reprogramación sin guardar nada.
 * Devuelve los bloques calculados y los conflictos detectados
 * con personal, equipos y ausencias vigentes.
 */
export class PreviewReprogramacionDto {
  @IsNotEmpty({ message: 'La fecha de inicio es obligatoria.' })
  @IsDateString({}, { message: 'La fecha de inicio debe tener formato YYYY-MM-DD.' })
  fecha_inicio: string;

  @IsNotEmpty({ message: 'La fecha de fin es obligatoria.' })
  @IsDateString({}, { message: 'La fecha de fin debe tener formato YYYY-MM-DD.' })
  fecha_fin: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  dias_traslado?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  dias_induccion?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  headcount?: number;

  @IsString()
  @MinLength(5)
  @MaxLength(500)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  motivo!: string;
}
