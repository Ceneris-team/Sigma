import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Justificación de una hora de la serie (equipo + gas) en "Análisis de datos" (CV). Texto vacío = borrar. */
export class GuardarJustificacionGasDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  equipo: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  gas: string;

  /** Inicio de la hora: `YYYY-MM-DDTHH:00:00`. */
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:00(:00)?$/)
  hora: string;

  @IsString()
  @MaxLength(2000)
  texto: string;
}
