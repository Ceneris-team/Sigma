import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ActualizarFotoFichaDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  fotoNombre?: string;

  @IsOptional()
  @IsBoolean()
  incluirInforme?: boolean;
}
