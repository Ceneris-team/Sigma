import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsISO8601,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';
import {
  CANALES_NOTIFICACION,
  type CanalNotificacion,
} from '../../db/schema/notificaciones-tipos';

export class PlantillaDto {
  @IsString()
  @Length(1, 160)
  @Matches(/\S/)
  @Matches(/^[^\r\n]+$/)
  titulo: string;

  @IsString()
  @Length(1, 1000)
  @Matches(/\S/)
  mensaje: string;
}

class PlantillasDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => PlantillaDto)
  correo: PlantillaDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => PlantillaDto)
  push: PlantillaDto;
}

export class PreferenciaDto {
  @IsArray()
  @ArrayUnique()
  @IsIn(CANALES_NOTIFICACION, { each: true })
  canales: CanalNotificacion[];
}

export class ReglaDto extends PreferenciaDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  destinatarios: string[];

  @IsBoolean()
  autorFicha: boolean;

  @IsDefined()
  @ValidateNested()
  @Type(() => PlantillasDto)
  plantillas: PlantillasDto;
}

export class VencimientoEmoDto {
  @IsUUID()
  tenantId: string;

  @IsUUID()
  eventoId: string;

  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha: string;
}

export class ReboteCorreoDto {
  @IsUUID()
  envioId: string;
}
