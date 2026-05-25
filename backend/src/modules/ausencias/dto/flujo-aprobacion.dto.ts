import { IsEnum, IsOptional, IsString, MaxLength, IsUUID, IsBoolean } from 'class-validator';

export class ValidarLiderDto {
  @IsBoolean()
  aprobar: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivoRechazo?: string;
}

export class AprobarRrhhDto {
  @IsBoolean()
  aprobar: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivoRechazo?: string;
}
