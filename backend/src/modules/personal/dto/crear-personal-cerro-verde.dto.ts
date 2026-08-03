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

  /** Código SAP del colaborador (usado, entre otras cosas, en el código de cadena de las fichas). */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  codSap?: string;

  /** Si viene, se asigna de inmediato a este proyecto de Cerro Verde. */
  @IsOptional()
  @IsUUID()
  proyectoId?: string;
}
