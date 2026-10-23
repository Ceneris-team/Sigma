import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Consulta al asistente IA de "Análisis de datos" (CV): devuelve el análisis
 * estructurado de la serie (resumen, hallazgos, recomendaciones de
 * comunicación y decisión).
 */
export class ConsultarAsistenteGasDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  equipo: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  gas: string;

  @IsOptional()
  @IsString()
  @MaxLength(19)
  desde?: string;

  @IsOptional()
  @IsString()
  @MaxLength(19)
  hasta?: string;

  /** Ignora el análisis guardado y lo vuelve a pedir a la IA ("Volver a analizar"). */
  @IsOptional()
  @IsBoolean()
  refrescar?: boolean;

  /** Reabrir la serie: consultar lo guardado sin generar un análisis nuevo. */
  @IsOptional()
  @IsBoolean()
  soloCache?: boolean;
}
