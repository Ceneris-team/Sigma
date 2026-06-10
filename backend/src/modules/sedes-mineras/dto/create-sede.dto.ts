import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateSedeDto {
  @IsNotEmpty({ message: 'El nombre de la sede es obligatorio.' })
  @IsString()
  @MaxLength(200)
  nombre: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  ubicacion?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  headcount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  dias_traslado?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  dias_induccion?: number;
}
