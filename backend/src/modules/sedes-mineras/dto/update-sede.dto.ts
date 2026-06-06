import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class UpdateSedeDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombre?: string;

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

  @IsOptional()
  @IsBoolean()
  activa?: boolean;
}
