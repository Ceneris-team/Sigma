import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ActualizarOpcionCatalogoDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  valor?: string;

  @IsOptional()
  @IsInt()
  orden?: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
