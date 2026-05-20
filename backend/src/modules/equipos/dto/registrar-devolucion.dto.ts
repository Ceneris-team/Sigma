import { IsEnum, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export enum EstadoDevolucion {
  DEVUELTO_OPERATIVO = 'devuelto_operativo',
  DEVUELTO_CON_OBSERVACIONES = 'devuelto_con_observaciones',
}

export class RegistrarDevolucionDto {
  @IsEnum(EstadoDevolucion, { message: 'El estado debe ser devuelto_operativo o devuelto_con_observaciones' })
  estadoDevolucion: EstadoDevolucion;

  @ValidateIf((o: RegistrarDevolucionDto) => o.estadoDevolucion === EstadoDevolucion.DEVUELTO_CON_OBSERVACIONES)
  @IsString({ message: 'La observación es requerida cuando hay observaciones' })
  @MaxLength(500, { message: 'La observación no puede superar 500 caracteres' })
  observacionDevolucion: string;

  @ValidateIf((o: RegistrarDevolucionDto) => o.estadoDevolucion === EstadoDevolucion.DEVUELTO_OPERATIVO)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacionDevolucionOperativo?: string;
}
