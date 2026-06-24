import { IsBoolean, IsDateString, IsNumberString, IsOptional, IsString, MaxLength } from 'class-validator';

/** Allow-list de campos genéricos editables desde la revisión del monitorista
 *  (ventana emergente de "Capturadas"). No incluye campos específicos por
 *  agente (datos_agente), proyecto, equipo ni estado — esos se manejan por
 *  sus propios flujos existentes. */
export class ActualizarCamposGenericosFichaDto {
  @IsOptional()
  @IsDateString()
  fechaCampo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  horaInicio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  horaFin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  dniEvaluado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombreEvaluado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  puestoEvaluado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  areaEvaluado?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  puntoMonitoreo?: string;

  @IsOptional()
  @IsNumberString()
  valorMin?: string;

  @IsOptional()
  @IsNumberString()
  valorMax?: string;

  @IsOptional()
  @IsNumberString()
  valorPico?: string;

  @IsOptional()
  @IsNumberString()
  valorTwa?: string;

  @IsOptional()
  @IsNumberString()
  limitePermisible?: string;

  @IsOptional()
  @IsBoolean()
  superaLimite?: boolean;

  @IsOptional()
  @IsString()
  notasCampo?: string;
}
