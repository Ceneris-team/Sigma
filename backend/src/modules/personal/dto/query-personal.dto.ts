import { IsEnum, IsIn, IsOptional, IsUUID } from 'class-validator';

export enum DisponibilidadPersonalEnum {
  disponible  = 'disponible',
  asignado    = 'asignado',
  gabinete    = 'gabinete',
  descanso    = 'descanso',
  vacaciones  = 'vacaciones',
  ausente     = 'ausente',
  inactivo    = 'inactivo',
}

export class QueryPersonalDto {
  @IsOptional()
  @IsEnum(DisponibilidadPersonalEnum, {
    message: `disponibilidad debe ser: ${Object.values(DisponibilidadPersonalEnum).join(', ')}`,
  })
  disponibilidad?: DisponibilidadPersonalEnum;

  /** UUID de la sede minera */
  @IsOptional()
  @IsUUID('4', { message: 'sedeId debe ser un UUID válido' })
  sedeId?: string;

  /** Si es 'true', devuelve personal inactivo (activo = false) en vez de activo */
  @IsOptional()
  @IsIn(['true', 'false'])
  soloInactivos?: string;
}
