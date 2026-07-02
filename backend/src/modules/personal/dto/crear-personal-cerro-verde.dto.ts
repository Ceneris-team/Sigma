import { IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class CrearPersonalCerroVerdeDto {
  @IsString()
  @Matches(/^\d{1,15}$/, { message: 'El DNI debe ser numérico' })
  dni: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombres: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  apellidos: string;

  /** Puesto */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cargo?: string;

  /** Área */
  @IsOptional()
  @IsString()
  @MaxLength(150)
  areaNombre?: string;

  /** Si viene, se asigna de inmediato a este proyecto de Cerro Verde. */
  @IsOptional()
  @IsUUID()
  proyectoId?: string;
}
