import { IsDateString, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';

export class GuardarHabilitacionDto {
  @IsUUID('4')
  @IsNotEmpty()
  tipoHabilitacionId: string;

  @IsDateString()
  fechaEmision: string;

  @IsOptional()
  @IsDateString()
  fechaVencimiento?: string;
}
