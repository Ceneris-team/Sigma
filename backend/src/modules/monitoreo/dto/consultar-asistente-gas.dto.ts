import { Type } from 'class-transformer';
import { ArrayMaxSize, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';

class TurnoAsistenteDto {
  @IsIn(['usuario', 'asistente'])
  rol: 'usuario' | 'asistente';

  @IsString()
  @MaxLength(4000)
  texto: string;
}

/**
 * Consulta al asistente IA de "Análisis de datos" (CV). Sin `pregunta`
 * devuelve el análisis estructurado de la serie; con `pregunta`, una respuesta
 * libre que puede apoyarse en el `historial` del chat.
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

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  pregunta?: string;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => TurnoAsistenteDto)
  @ArrayMaxSize(12)
  historial?: TurnoAsistenteDto[];
}
