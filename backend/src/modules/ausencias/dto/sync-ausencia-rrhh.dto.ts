// HU-10 — payload del webhook RRHH
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
} from 'class-validator';

export class SyncAusenciaRrhhDto {
  @ValidateIf((o: SyncAusenciaRrhhDto) => !o.dni)
  @IsUUID()
  personalId?: string;

  @ValidateIf((o: SyncAusenciaRrhhDto) => !o.personalId)
  @IsString()
  dni?: string;

  @IsOptional()
  @IsUUID()
  ausenciaId?: string;

  @IsOptional()
  @IsString()
  idExternoRrhh?: string;

  @IsEnum(['permiso', 'vacaciones', 'enfermedad', 'emergencia'])
  tipo!: 'permiso' | 'vacaciones' | 'enfermedad' | 'emergencia';

  @IsDateString()
  fechaInicio!: string;

  @IsDateString()
  fechaFin!: string;

  @IsEnum(['pendiente', 'aprobado_lider', 'pendiente_rrhh', 'aprobada', 'rechazada'])
  estado!:
    | 'pendiente'
    | 'aprobado_lider'
    | 'pendiente_rrhh'
    | 'aprobada'
    | 'rechazada';

  @IsOptional()
  @IsEnum(['upsert', 'cancelar'])
  accion?: 'upsert' | 'cancelar';

  @IsOptional()
  @IsString()
  motivo?: string;
}
