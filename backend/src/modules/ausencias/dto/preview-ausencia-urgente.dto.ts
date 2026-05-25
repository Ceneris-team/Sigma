import { IsDateString, IsUUID } from 'class-validator';

/** HU-45 — simulación de impacto y reemplazos sin persistir ausencia. */
export class PreviewAusenciaUrgenteDto {
  @IsUUID('4')
  personalId: string;

  @IsDateString()
  fechaInicio: string;

  @IsDateString()
  fechaFin: string;
}
