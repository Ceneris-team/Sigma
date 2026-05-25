import { IsOptional, IsString, IsIn, MaxLength } from 'class-validator';

const OPERATIVIDADES = ['operativo', 'inoperativo', 'en_mantenimiento'] as const;
const UBICACIONES    = ['OFICINA', 'LABORATORIO', 'ALMACEN', 'PLANTA', 'CAMPO', 'CLIENTE', 'REMOTO'] as const;

export class ActualizarEstadoDto {
  @IsOptional()
  @IsString()
  @IsIn(OPERATIVIDADES)
  estadoOperatividad?: string;

  @IsOptional()
  @IsString()
  @IsIn(UBICACIONES)
  ubicacion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;
}
